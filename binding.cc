#include <assert.h>
#include <bare.h>
#include <chrono>
#include <cstring>
#include <format>
#include <js.h>
#include <jstl.h>
#include <jstl/std.h>
#include <memory>
#include <mutex>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <tuple>
#include <type_traits>
#include <unordered_map>
#include <utility>
#include <vector>
#include <winrt/windows.devices.bluetooth.advertisement.h>
#include <winrt/windows.devices.bluetooth.genericattributeprofile.h>
#include <winrt/windows.devices.bluetooth.h>
#include <winrt/windows.devices.radios.h>
#include <winrt/windows.foundation.collections.h>
#include <winrt/windows.foundation.h>
#include <winrt/windows.storage.streams.h>
#include <winrt/windows.system.threading.h>

using namespace winrt::Windows::Devices::Bluetooth;
using namespace winrt::Windows::Devices::Bluetooth::Advertisement;
using namespace winrt::Windows::Devices::Bluetooth::GenericAttributeProfile;
using namespace winrt::Windows::Devices::Radios;
using namespace winrt::Windows::Foundation;
using namespace winrt::Windows::Foundation::Collections;
using namespace winrt::Windows::Storage::Streams;
using namespace winrt::Windows::System::Threading;

static std::string
bare_bluetooth_win32__error_message(winrt::hresult_error const &error) {
  return std::format("{} (0x{:08X})", winrt::to_string(error.message()), uint32_t(error.code().value));
}

[[noreturn]] static void
bare_bluetooth_win32__throw(js_env_t *env, winrt::hresult_error const &error) {
  int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
  assert(err == 0);

  throw js_pending_exception;
}

static std::string
bare_bluetooth_win32__uuid_to_string(winrt::guid const &uuid) {
  auto string = winrt::to_string(winrt::to_hstring(uuid));

  string.pop_back();
  string.erase(0, 1);

  return string;
}

static std::optional<uint32_t>
bare_bluetooth_win32__protocol_error(IReference<uint8_t> const &protocol_error) {
  if (protocol_error) return protocol_error.Value();

  return std::nullopt;
}

static Buffer
bare_bluetooth_win32__buffer(std::span<uint8_t> bytes) {
  if (bytes.size() > UINT32_MAX) throw std::length_error("Byte array of 4 GiB or larger");

  Buffer buffer(uint32_t(bytes.size()));
  buffer.Length(uint32_t(bytes.size()));
  if (!bytes.empty()) std::memcpy(buffer.data(), bytes.data(), bytes.size());

  return buffer;
}

template <typename T>
struct bare_bluetooth_win32_async_request_t {
  js_threadsafe_function_t *tsfn;
  js_deferred_teardown_t *teardown;
  IAsyncOperation<T> operation{nullptr};
  bool exiting = false;
};

template <typename T>
struct bare_bluetooth_win32_async_result_t {
  int32_t hresult = 0;
  std::string message;
  T value{nullptr};
};

template <typename T, js_object_t (*to_js)(js_env_t *, T const &)>
static void
bare_bluetooth_win32__async_on_result(js_env_t *env, js_function_t<void, js_object_t, js_object_t> callback, bare_bluetooth_win32_async_request_t<T> *request, bare_bluetooth_win32_async_result_t<T> *result) {
  int err;

  if (request->exiting) {
    delete result;
    return;
  }

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_object_t error;
  js_object_t value;

  if (result->hresult == 0) {
    try {
      value = to_js(env, result->value);
    } catch (winrt::hresult_error const &e) {
      result->hresult = e.code().value;
      result->message = bare_bluetooth_win32__error_message(e);
    }
  }

  if (result->hresult != 0) {
    err = js_create_error(env, result->message.c_str(), error);
    assert(err == 0);

    err = js_get_null(env, value);
    assert(err == 0);
  } else {
    err = js_get_null(env, error);
    assert(err == 0);
  }

  delete result;

  err = js_call_function(env, callback, error, value);
  assert(err == 0);

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

template <typename T>
static void
bare_bluetooth_win32__async_on_finalize(js_env_t *, bare_bluetooth_win32_async_request_t<T> *request) {
  int err = js_finish_teardown_callback(request->teardown);
  assert(err == 0);

  delete request;
}

template <typename T>
static void
bare_bluetooth_win32__async_on_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_async_request_t<T> *request) {
  request->exiting = true;

  try {
    request->operation.Cancel();
  } catch (winrt::hresult_error const &) {
  }
}

template <typename T>
static void
bare_bluetooth_win32__async_on_completed(bare_bluetooth_win32_async_request_t<T> *request, IAsyncOperation<T> const &operation, AsyncStatus status) {
  int err;

  auto *result = new bare_bluetooth_win32_async_result_t<T>();

  try {
    if (status == AsyncStatus::Completed) {
      result->value = operation.GetResults();
    } else if (status == AsyncStatus::Canceled) {
      throw winrt::hresult_canceled();
    } else {
      throw winrt::hresult_error(operation.ErrorCode());
    }
  } catch (winrt::hresult_error const &error) {
    result->hresult = error.code().value;
    result->message = bare_bluetooth_win32__error_message(error);
  }

  err = js_call_threadsafe_function(request->tsfn, result, js_threadsafe_function_blocking);
  if (err < 0) delete result;

  err = js_release_threadsafe_function(request->tsfn);
  assert(err == 0);
}

template <typename T, js_object_t (*to_js)(js_env_t *, T const &), typename F>
static void
bare_bluetooth_win32__async(js_env_t *env, js_function_t<void, js_object_t, js_object_t> callback, F start) {
  int err;

  auto *request = new bare_bluetooth_win32_async_request_t<T>();

  try {
    request->operation = start();
  } catch (winrt::hresult_error const &error) {
    delete request;

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return;
  }

  err = js_create_threadsafe_function<bare_bluetooth_win32__async_on_result<T, to_js>, bare_bluetooth_win32__async_on_finalize<T>, bare_bluetooth_win32_async_request_t<T>, bare_bluetooth_win32_async_result_t<T>>(env, callback, 0, 1, request, request->tsfn);
  assert(err == 0);

  err = js_add_teardown_callback<bare_bluetooth_win32__async_on_teardown<T>>(env, request, request->teardown);
  assert(err == 0);

  try {
    request->operation.Completed([request](IAsyncOperation<T> const &operation, AsyncStatus status) {
      bare_bluetooth_win32__async_on_completed(request, operation, status);
    });
  } catch (winrt::hresult_error const &error) {
    err = js_release_threadsafe_function(request->tsfn);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

struct bare_bluetooth_win32_adapter_t {
  BluetoothAdapter winrt_adapter;
};

static void
bare_bluetooth_win32_adapter__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_adapter_t *adapter) {
  delete adapter;
}

static js_object_t
bare_bluetooth_win32_adapter__to_js(js_env_t *env, BluetoothAdapter const &handle) {
  int err;

  js_object_t adapter;

  if (!handle) {
    err = js_get_null(env, adapter);
    assert(err == 0);

    return adapter;
  }

  err = js_create_object(
    env,
    adapter,
    js_property_t("deviceId", winrt::to_string(handle.DeviceId()).c_str()),
    js_property_t("bluetoothAddress", js_biguint64_t(handle.BluetoothAddress())),
    js_property_t("isLowEnergySupported", bool(handle.IsLowEnergySupported())),
    js_property_t("isCentralRoleSupported", bool(handle.IsCentralRoleSupported())),
    js_property_t("isPeripheralRoleSupported", bool(handle.IsPeripheralRoleSupported()))
  );
  assert(err == 0);

  js_external_t<bare_bluetooth_win32_adapter_t> adapter_wrapper;
  err = js_create_external<bare_bluetooth_win32_adapter__on_wrapper_finalize>(env, new bare_bluetooth_win32_adapter_t{handle}, adapter_wrapper);
  assert(err == 0);

  err = js_set_property(env, adapter, "wrapper", adapter_wrapper);
  assert(err == 0);

  return adapter;
}

static void
bare_bluetooth_win32_adapter_get_default(js_env_t *env, js_receiver_t, js_function_t<void, js_object_t, js_object_t> callback) {
  bare_bluetooth_win32__async<BluetoothAdapter, bare_bluetooth_win32_adapter__to_js>(env, callback, [] {
    return BluetoothAdapter::GetDefaultAsync();
  });
}

struct bare_bluetooth_win32_radio_t {
  Radio winrt_radio;
  Radio::StateChanged_revoker state_changed_revoker;
  js_ref_t *ctx = nullptr;
  js_threadsafe_function_t *tsfn = nullptr;
  js_deferred_teardown_t *teardown = nullptr;
  int owners = 1;
  bool closed = false;
};

static void
bare_bluetooth_win32_radio__close_events(bare_bluetooth_win32_radio_t *radio) {
  int err;

  if (radio->closed) return;

  radio->closed = true;

  if (radio->tsfn == nullptr) return;

  radio->state_changed_revoker.revoke();

  err = js_release_threadsafe_function(radio->tsfn);
  assert(err == 0);
}

static void
bare_bluetooth_win32_radio__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_radio_t *radio) {
  bare_bluetooth_win32_radio__close_events(radio);

  if (--radio->owners == 0) delete radio;
}

static js_object_t
bare_bluetooth_win32_radio__to_js(js_env_t *env, Radio const &handle) {
  int err;

  js_object_t radio;

  if (!handle) {
    err = js_get_null(env, radio);
    assert(err == 0);

    return radio;
  }

  err = js_create_object(env, radio);
  assert(err == 0);

  js_external_t<bare_bluetooth_win32_radio_t> radio_wrapper;
  err = js_create_external<bare_bluetooth_win32_radio__on_wrapper_finalize>(env, new bare_bluetooth_win32_radio_t{handle}, radio_wrapper);
  assert(err == 0);

  err = js_set_property(env, radio, "wrapper", radio_wrapper);
  assert(err == 0);

  return radio;
}

static void
bare_bluetooth_win32_adapter_get_radio(js_env_t *env, js_receiver_t, bare_bluetooth_win32_adapter_t *adapter, js_function_t<void, js_object_t, js_object_t> callback) {
  bare_bluetooth_win32__async<Radio, bare_bluetooth_win32_radio__to_js>(env, callback, [adapter] {
    return adapter->winrt_adapter.GetRadioAsync();
  });
}

static int32_t
bare_bluetooth_win32_radio_state(js_env_t *env, js_receiver_t, bare_bluetooth_win32_radio_t *radio) {
  try {
    return int32_t(radio->winrt_radio.State());
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static void
bare_bluetooth_win32_radio__on_state_changed(js_env_t *env, js_function_t<void, js_receiver_t> function, bare_bluetooth_win32_radio_t *radio, void *) {
  int err;

  if (radio->closed) return;

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, radio->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) js_call_function(env, function, js_receiver_t(receiver));

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_radio__on_events_finalize(js_env_t *env, bare_bluetooth_win32_radio_t *radio) {
  int err;

  err = js_delete_reference(env, radio->ctx);
  assert(err == 0);

  err = js_finish_teardown_callback(radio->teardown);
  assert(err == 0);

  if (--radio->owners == 0) delete radio;
}

static void
bare_bluetooth_win32_radio__on_events_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_radio_t *radio) {
  bare_bluetooth_win32_radio__close_events(radio);
}

static void
bare_bluetooth_win32_radio_subscribe(js_env_t *env, js_receiver_t, bare_bluetooth_win32_radio_t *radio, js_object_t ctx, js_function_t<void, js_receiver_t> on_state_changed) {
  int err;

  if (radio->closed) return;

  if (radio->tsfn == nullptr) {
    err = js_create_reference(env, static_cast<js_value_t *>(ctx), 0, &radio->ctx);
    assert(err == 0);

    err = js_create_threadsafe_function<bare_bluetooth_win32_radio__on_state_changed, bare_bluetooth_win32_radio__on_events_finalize, bare_bluetooth_win32_radio_t, void>(env, on_state_changed, 0, 1, radio, radio->tsfn);
    assert(err == 0);

    radio->owners++;

    err = js_add_teardown_callback<bare_bluetooth_win32_radio__on_events_teardown>(env, radio, radio->teardown);
    assert(err == 0);
  } else {
    err = js_ref_threadsafe_function(env, radio->tsfn);
    assert(err == 0);
  }

  err = js_acquire_threadsafe_function(radio->tsfn);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> claim(radio->tsfn, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  try {
    radio->state_changed_revoker = radio->winrt_radio.StateChanged(winrt::auto_revoke, [claim](Radio const &, IInspectable const &) {
      js_call_threadsafe_function(claim.get(), js_threadsafe_function_blocking);
    });
  } catch (winrt::hresult_error const &error) {
    err = js_unref_threadsafe_function(env, radio->tsfn);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_radio_unsubscribe(js_env_t *env, js_receiver_t, bare_bluetooth_win32_radio_t *radio) {
  int err;

  if (radio->closed || radio->tsfn == nullptr) return;

  radio->state_changed_revoker.revoke();

  err = js_unref_threadsafe_function(env, radio->tsfn);
  assert(err == 0);
}

static void
bare_bluetooth_win32_radio_destroy(js_env_t *, js_receiver_t, bare_bluetooth_win32_radio_t *radio) {
  bare_bluetooth_win32_radio__close_events(radio);
}

struct bare_bluetooth_win32_device_t {
  BluetoothLEDevice handle;
  BluetoothLEDevice::ConnectionStatusChanged_revoker connection_status_changed_revoker;
  js_ref_t *ctx = nullptr;
  js_threadsafe_function_t *tsfn = nullptr;
  js_deferred_teardown_t *teardown = nullptr;
  int owners = 1;
  bool closed = false;
};

static void
bare_bluetooth_win32_device__close(bare_bluetooth_win32_device_t *device) {
  int err;

  if (device->closed) return;

  device->closed = true;

  device->connection_status_changed_revoker.revoke();

  try {
    device->handle.Close();
  } catch (winrt::hresult_error const &) {
  }

  device->handle = nullptr;

  if (device->tsfn == nullptr) return;

  err = js_release_threadsafe_function(device->tsfn);
  assert(err == 0);
}

static bool
bare_bluetooth_win32_device__throw_if_closed(js_env_t *env, bare_bluetooth_win32_device_t *device) {
  if (!device->closed) return false;

  int err = js_throw_error(env, nullptr, "BluetoothLEDevice is destroyed");
  assert(err == 0);

  return true;
}

static void
bare_bluetooth_win32_device__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_device_t *device) {
  bare_bluetooth_win32_device__close(device);

  if (--device->owners == 0) delete device;
}

static js_object_t
bare_bluetooth_win32_device__to_js(js_env_t *env, BluetoothLEDevice const &handle) {
  int err;

  js_object_t device;

  if (!handle) {
    err = js_get_null(env, device);
    assert(err == 0);

    return device;
  }

  err = js_create_object(env, device);
  assert(err == 0);

  js_external_t<bare_bluetooth_win32_device_t> device_wrapper;
  err = js_create_external<bare_bluetooth_win32_device__on_wrapper_finalize>(env, new bare_bluetooth_win32_device_t{handle}, device_wrapper);
  assert(err == 0);

  err = js_set_property(env, device, "wrapper", device_wrapper);
  assert(err == 0);

  return device;
}

static void
bare_bluetooth_win32_device_get_from_bluetooth_address(js_env_t *env, js_receiver_t, js_biguint64_t address, std::optional<int32_t> address_type, js_function_t<void, js_object_t, js_object_t> callback) {
  bare_bluetooth_win32__async<BluetoothLEDevice, bare_bluetooth_win32_device__to_js>(env, callback, [address, address_type] {
    if (address_type) return BluetoothLEDevice::FromBluetoothAddressAsync(uint64_t(address), BluetoothAddressType(*address_type));

    return BluetoothLEDevice::FromBluetoothAddressAsync(uint64_t(address));
  });
}

static std::string
bare_bluetooth_win32_device_get_id(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) throw js_pending_exception;

  try {
    return winrt::to_string(device->handle.DeviceId());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static std::string
bare_bluetooth_win32_device_get_name(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) throw js_pending_exception;

  try {
    return winrt::to_string(device->handle.Name());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static js_biguint64_t
bare_bluetooth_win32_device_get_bluetooth_address(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) return 0;

  try {
    return device->handle.BluetoothAddress();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static int32_t
bare_bluetooth_win32_device_get_bluetooth_address_type(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) return 0;

  try {
    return int32_t(device->handle.BluetoothAddressType());
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static int32_t
bare_bluetooth_win32_device_get_connection_status(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) return 0;

  try {
    return int32_t(device->handle.ConnectionStatus());
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static void
bare_bluetooth_win32_device__on_connection_status_changed(js_env_t *env, js_function_t<void, js_receiver_t> function, bare_bluetooth_win32_device_t *device, void *) {
  int err;

  if (device->closed) return;

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, device->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) js_call_function(env, function, js_receiver_t(receiver));

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_device__on_events_finalize(js_env_t *env, bare_bluetooth_win32_device_t *device) {
  int err;

  err = js_delete_reference(env, device->ctx);
  assert(err == 0);

  err = js_finish_teardown_callback(device->teardown);
  assert(err == 0);

  if (--device->owners == 0) delete device;
}

static void
bare_bluetooth_win32_device__on_events_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_device_t *device) {
  bare_bluetooth_win32_device__close(device);
}

static void
bare_bluetooth_win32_device_subscribe(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device, js_object_t ctx, js_function_t<void, js_receiver_t> on_connection_status_changed) {
  int err;

  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) return;

  if (device->tsfn == nullptr) {
    err = js_create_reference(env, static_cast<js_value_t *>(ctx), 0, &device->ctx);
    assert(err == 0);

    err = js_create_threadsafe_function<bare_bluetooth_win32_device__on_connection_status_changed, bare_bluetooth_win32_device__on_events_finalize, bare_bluetooth_win32_device_t, void>(env, on_connection_status_changed, 0, 1, device, device->tsfn);
    assert(err == 0);

    device->owners++;

    err = js_add_teardown_callback<bare_bluetooth_win32_device__on_events_teardown>(env, device, device->teardown);
    assert(err == 0);
  } else {
    err = js_ref_threadsafe_function(env, device->tsfn);
    assert(err == 0);
  }

  err = js_acquire_threadsafe_function(device->tsfn);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> claim(device->tsfn, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  try {
    device->connection_status_changed_revoker = device->handle.ConnectionStatusChanged(winrt::auto_revoke, [claim](BluetoothLEDevice const &, IInspectable const &) {
      js_call_threadsafe_function(claim.get(), js_threadsafe_function_blocking);
    });
  } catch (winrt::hresult_error const &error) {
    err = js_unref_threadsafe_function(env, device->tsfn);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_device_unsubscribe(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  if (device->closed || device->tsfn == nullptr) return;

  device->connection_status_changed_revoker.revoke();

  int err = js_unref_threadsafe_function(env, device->tsfn);
  assert(err == 0);
}

static void
bare_bluetooth_win32_device_destroy(js_env_t *, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  bare_bluetooth_win32_device__close(device);
}

struct bare_bluetooth_win32_service_t {
  GattDeviceService handle;
  bool closed = false;
};

static void
bare_bluetooth_win32_service__close(bare_bluetooth_win32_service_t *service) {
  if (service->closed) return;

  service->closed = true;

  try {
    service->handle.Close();
  } catch (winrt::hresult_error const &) {
  }

  service->handle = nullptr;
}

static bool
bare_bluetooth_win32_service__throw_if_closed(js_env_t *env, bare_bluetooth_win32_service_t *service) {
  if (!service->closed) return false;

  int err = js_throw_error(env, nullptr, "GattDeviceService is destroyed");
  assert(err == 0);

  return true;
}

static void
bare_bluetooth_win32_service__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_service_t *service) {
  delete service;
}

static js_object_t
bare_bluetooth_win32_services_result__to_js(js_env_t *env, GattDeviceServicesResult const &handle) {
  int err;

  std::vector<js_external_t<bare_bluetooth_win32_service_t>> services;

  for (auto const &service : handle.Services()) {
    js_external_t<bare_bluetooth_win32_service_t> wrapper;
    err = js_create_external<bare_bluetooth_win32_service__on_wrapper_finalize>(env, new bare_bluetooth_win32_service_t{service}, wrapper);
    assert(err == 0);

    services.push_back(wrapper);
  }

  js_object_t result;
  err = js_create_object(
    env,
    result,
    js_property_t("status", int32_t(handle.Status())),
    js_property_t("protocolError", bare_bluetooth_win32__protocol_error(handle.ProtocolError())),
    js_property_t("services", std::move(services))
  );
  assert(err == 0);

  return result;
}

static void
bare_bluetooth_win32_device_get_gatt_services(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device, std::optional<int32_t> cache_mode, js_function_t<void, js_object_t, js_object_t> callback) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) return;

  auto handle = device->handle;

  bare_bluetooth_win32__async<GattDeviceServicesResult, bare_bluetooth_win32_services_result__to_js>(env, callback, [handle, cache_mode] {
    if (cache_mode) return handle.GetGattServicesAsync(BluetoothCacheMode(*cache_mode));

    return handle.GetGattServicesAsync();
  });
}

static void
bare_bluetooth_win32_device_get_gatt_services_for_uuid(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device, std::string uuid, std::optional<int32_t> cache_mode, js_function_t<void, js_object_t, js_object_t> callback) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) return;

  auto handle = device->handle;
  auto service_uuid = winrt::guid(uuid);

  bare_bluetooth_win32__async<GattDeviceServicesResult, bare_bluetooth_win32_services_result__to_js>(env, callback, [handle, service_uuid, cache_mode] {
    if (cache_mode) return handle.GetGattServicesForUuidAsync(service_uuid, BluetoothCacheMode(*cache_mode));

    return handle.GetGattServicesForUuidAsync(service_uuid);
  });
}

static std::string
bare_bluetooth_win32_service_get_uuid(js_env_t *env, js_receiver_t, bare_bluetooth_win32_service_t *service) {
  if (bare_bluetooth_win32_service__throw_if_closed(env, service)) throw js_pending_exception;

  try {
    return bare_bluetooth_win32__uuid_to_string(service->handle.Uuid());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static uint32_t
bare_bluetooth_win32_service_get_attribute_handle(js_env_t *env, js_receiver_t, bare_bluetooth_win32_service_t *service) {
  if (bare_bluetooth_win32_service__throw_if_closed(env, service)) return 0;

  try {
    return service->handle.AttributeHandle();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static void
bare_bluetooth_win32_service_destroy(js_env_t *, js_receiver_t, bare_bluetooth_win32_service_t *service) {
  bare_bluetooth_win32_service__close(service);
}

struct bare_bluetooth_win32_device_id_t {
  BluetoothDeviceId handle;
};

static void
bare_bluetooth_win32_device_id__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_device_id_t *device_id) {
  delete device_id;
}

static js_external_t<bare_bluetooth_win32_device_id_t>
bare_bluetooth_win32_device_id__to_js(js_env_t *env, BluetoothDeviceId const &handle) {
  js_external_t<bare_bluetooth_win32_device_id_t> wrapper;

  int err = js_create_external<bare_bluetooth_win32_device_id__on_wrapper_finalize>(env, new bare_bluetooth_win32_device_id_t{handle}, wrapper);
  assert(err == 0);

  return wrapper;
}

static js_external_t<bare_bluetooth_win32_device_id_t>
bare_bluetooth_win32_device_get_bluetooth_device_id(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_t *device) {
  if (bare_bluetooth_win32_device__throw_if_closed(env, device)) throw js_pending_exception;

  try {
    return bare_bluetooth_win32_device_id__to_js(env, device->handle.BluetoothDeviceId());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static js_external_t<bare_bluetooth_win32_device_id_t>
bare_bluetooth_win32_device_id_get_from_id(js_env_t *env, js_receiver_t, std::string id) {
  try {
    return bare_bluetooth_win32_device_id__to_js(env, BluetoothDeviceId::FromId(winrt::to_hstring(id)));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static std::string
bare_bluetooth_win32_device_id_get_id(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_id_t *device_id) {
  try {
    return winrt::to_string(device_id->handle.Id());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static bool
bare_bluetooth_win32_device_id_get_is_classic_device(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_id_t *device_id) {
  try {
    return device_id->handle.IsClassicDevice();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return false;
  }
}

static bool
bare_bluetooth_win32_device_id_get_is_low_energy_device(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_id_t *device_id) {
  try {
    return device_id->handle.IsLowEnergyDevice();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return false;
  }
}

struct bare_bluetooth_win32_session_t {
  GattSession handle;
  GattSession::SessionStatusChanged_revoker session_status_changed_revoker;
  GattSession::MaxPduSizeChanged_revoker max_pdu_size_changed_revoker;
  js_ref_t *ctx = nullptr;
  js_threadsafe_function_t *tsfn_session_status_changed = nullptr;
  js_threadsafe_function_t *tsfn_max_pdu_size_changed = nullptr;
  js_deferred_teardown_t *teardown = nullptr;
  int owners = 1;
  int events = 0;
  bool closed = false;
};

struct bare_bluetooth_win32_session_status_changed_t {
  int32_t status;
  int32_t error;
};

static void
bare_bluetooth_win32_session__close(bare_bluetooth_win32_session_t *session) {
  int err;

  if (session->closed) return;

  session->closed = true;

  session->session_status_changed_revoker.revoke();
  session->max_pdu_size_changed_revoker.revoke();

  try {
    session->handle.Close();
  } catch (winrt::hresult_error const &) {
  }

  session->handle = nullptr;

  if (session->tsfn_session_status_changed) {
    err = js_release_threadsafe_function(session->tsfn_session_status_changed);
    assert(err == 0);
  }

  if (session->tsfn_max_pdu_size_changed) {
    err = js_release_threadsafe_function(session->tsfn_max_pdu_size_changed);
    assert(err == 0);
  }
}

static bool
bare_bluetooth_win32_session__throw_if_closed(js_env_t *env, bare_bluetooth_win32_session_t *session) {
  if (!session->closed) return false;

  int err = js_throw_error(env, nullptr, "GattSession is destroyed");
  assert(err == 0);

  return true;
}

static void
bare_bluetooth_win32_session__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_session_t *session) {
  bare_bluetooth_win32_session__close(session);

  assert(session->owners > 0);

  if (--session->owners == 0) delete session;
}

static js_object_t
bare_bluetooth_win32_session__to_js(js_env_t *env, GattSession const &handle) {
  int err;

  js_object_t session;

  if (!handle) {
    err = js_get_null(env, session);
    assert(err == 0);

    return session;
  }

  err = js_create_object(env, session);
  assert(err == 0);

  js_external_t<bare_bluetooth_win32_session_t> session_wrapper;
  err = js_create_external<bare_bluetooth_win32_session__on_wrapper_finalize>(env, new bare_bluetooth_win32_session_t{handle}, session_wrapper);
  assert(err == 0);

  err = js_set_property(env, session, "wrapper", session_wrapper);
  assert(err == 0);

  return session;
}

static void
bare_bluetooth_win32_session_get_from_device_id(js_env_t *env, js_receiver_t, bare_bluetooth_win32_device_id_t *device_id, js_function_t<void, js_object_t, js_object_t> callback) {
  auto handle = device_id->handle;

  bare_bluetooth_win32__async<GattSession, bare_bluetooth_win32_session__to_js>(env, callback, [handle] {
    return GattSession::FromDeviceIdAsync(handle);
  });
}

static js_external_t<bare_bluetooth_win32_device_id_t>
bare_bluetooth_win32_session_get_device_id(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) throw js_pending_exception;

  try {
    return bare_bluetooth_win32_device_id__to_js(env, session->handle.DeviceId());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static bool
bare_bluetooth_win32_session_get_can_maintain_connection(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) return false;

  try {
    return session->handle.CanMaintainConnection();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return false;
  }
}

static bool
bare_bluetooth_win32_session_get_maintain_connection(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) return false;

  try {
    return session->handle.MaintainConnection();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return false;
  }
}

static void
bare_bluetooth_win32_session_set_maintain_connection(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session, bool maintain_connection) {
  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) return;

  try {
    session->handle.MaintainConnection(maintain_connection);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static int32_t
bare_bluetooth_win32_session_get_session_status(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) return 0;

  try {
    return int32_t(session->handle.SessionStatus());
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static uint32_t
bare_bluetooth_win32_session_get_max_pdu_size(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) return 0;

  try {
    return session->handle.MaxPduSize();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static void
bare_bluetooth_win32_session__on_session_status_changed(
  js_env_t *env,
  js_function_t<void, js_receiver_t, int32_t, int32_t> function,
  bare_bluetooth_win32_session_t *session,
  bare_bluetooth_win32_session_status_changed_t *event
) {
  int err;

  auto [status, error] = *event;

  delete event;

  if (session->closed) return;

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, session->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) js_call_function(env, function, js_receiver_t(receiver), status, error);

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_session__on_max_pdu_size_changed(js_env_t *env, js_function_t<void, js_receiver_t> function, bare_bluetooth_win32_session_t *session, void *) {
  int err;

  if (session->closed) return;

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, session->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) js_call_function(env, function, js_receiver_t(receiver));

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_session__on_events_finalize(js_env_t *env, bare_bluetooth_win32_session_t *session) {
  int err;

  assert(session->events > 0);
  assert(session->owners > 0);

  if (--session->events == 0) {
    err = js_delete_reference(env, session->ctx);
    assert(err == 0);

    err = js_finish_teardown_callback(session->teardown);
    assert(err == 0);
  }

  if (--session->owners == 0) delete session;
}

static void
bare_bluetooth_win32_session__on_events_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_session_t *session) {
  bare_bluetooth_win32_session__close(session);
}

static void
bare_bluetooth_win32_session__create_ctx(js_env_t *env, bare_bluetooth_win32_session_t *session, js_object_t ctx) {
  int err;

  err = js_create_reference(env, static_cast<js_value_t *>(ctx), 0, &session->ctx);
  assert(err == 0);

  err = js_add_teardown_callback<bare_bluetooth_win32_session__on_events_teardown>(env, session, session->teardown);
  assert(err == 0);
}

static void
bare_bluetooth_win32_session_subscribe_session_status_changed(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session, js_object_t ctx, js_function_t<void, js_receiver_t, int32_t, int32_t> on_session_status_changed) {
  int err;

  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) return;

  if (session->tsfn_session_status_changed == nullptr) {
    if (session->events == 0) bare_bluetooth_win32_session__create_ctx(env, session, ctx);

    err = js_create_threadsafe_function<
      bare_bluetooth_win32_session__on_session_status_changed,
      bare_bluetooth_win32_session__on_events_finalize,
      bare_bluetooth_win32_session_t,
      bare_bluetooth_win32_session_status_changed_t>(env, on_session_status_changed, 0, 1, session, session->tsfn_session_status_changed);
    assert(err == 0);

    session->owners++;
    session->events++;
  } else {
    err = js_ref_threadsafe_function(env, session->tsfn_session_status_changed);
    assert(err == 0);
  }

  err = js_acquire_threadsafe_function(session->tsfn_session_status_changed);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> claim(session->tsfn_session_status_changed, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  try {
    session->session_status_changed_revoker = session->handle.SessionStatusChanged(winrt::auto_revoke, [claim](GattSession const &, GattSessionStatusChangedEventArgs const &args) {
      int32_t status, error;

      try {
        status = int32_t(args.Status());
        error = int32_t(args.Error());
      } catch (winrt::hresult_error const &) {
        return;
      }

      auto *event = new bare_bluetooth_win32_session_status_changed_t{status, error};

      int err = js_call_threadsafe_function(claim.get(), event, js_threadsafe_function_blocking);
      if (err < 0) delete event;
    });
  } catch (winrt::hresult_error const &error) {
    err = js_unref_threadsafe_function(env, session->tsfn_session_status_changed);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_session_subscribe_max_pdu_size_changed(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session, js_object_t ctx, js_function_t<void, js_receiver_t> on_max_pdu_size_changed) {
  int err;

  if (bare_bluetooth_win32_session__throw_if_closed(env, session)) return;

  if (session->tsfn_max_pdu_size_changed == nullptr) {
    if (session->events == 0) bare_bluetooth_win32_session__create_ctx(env, session, ctx);

    err = js_create_threadsafe_function<
      bare_bluetooth_win32_session__on_max_pdu_size_changed,
      bare_bluetooth_win32_session__on_events_finalize,
      bare_bluetooth_win32_session_t,
      void>(env, on_max_pdu_size_changed, 0, 1, session, session->tsfn_max_pdu_size_changed);
    assert(err == 0);

    session->owners++;
    session->events++;
  } else {
    err = js_ref_threadsafe_function(env, session->tsfn_max_pdu_size_changed);
    assert(err == 0);
  }

  err = js_acquire_threadsafe_function(session->tsfn_max_pdu_size_changed);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> claim(session->tsfn_max_pdu_size_changed, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  try {
    session->max_pdu_size_changed_revoker = session->handle.MaxPduSizeChanged(winrt::auto_revoke, [claim](GattSession const &, IInspectable const &) {
      js_call_threadsafe_function(claim.get(), js_threadsafe_function_blocking);
    });
  } catch (winrt::hresult_error const &error) {
    err = js_unref_threadsafe_function(env, session->tsfn_max_pdu_size_changed);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_session_unsubscribe_session_status_changed(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  if (session->closed || session->tsfn_session_status_changed == nullptr) return;

  session->session_status_changed_revoker.revoke();

  int err = js_unref_threadsafe_function(env, session->tsfn_session_status_changed);
  assert(err == 0);
}

static void
bare_bluetooth_win32_session_unsubscribe_max_pdu_size_changed(js_env_t *env, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  if (session->closed || session->tsfn_max_pdu_size_changed == nullptr) return;

  session->max_pdu_size_changed_revoker.revoke();

  int err = js_unref_threadsafe_function(env, session->tsfn_max_pdu_size_changed);
  assert(err == 0);
}

static void
bare_bluetooth_win32_session_destroy(js_env_t *, js_receiver_t, bare_bluetooth_win32_session_t *session) {
  bare_bluetooth_win32_session__close(session);
}

struct bare_bluetooth_win32_characteristic_t {
  GattCharacteristic handle;
  GattCharacteristic::ValueChanged_revoker value_changed_revoker;
  js_ref_t *ctx = nullptr;
  js_threadsafe_function_t *tsfn = nullptr;
  js_deferred_teardown_t *teardown = nullptr;
  int owners = 1;
  bool closed = false;
};

struct bare_bluetooth_win32_characteristic_value_changed_t {
  std::vector<uint8_t> characteristic_value;
  double timestamp = 0;
};

static void
bare_bluetooth_win32_characteristic__close_events(bare_bluetooth_win32_characteristic_t *characteristic) {
  int err;

  if (characteristic->closed) return;

  characteristic->closed = true;

  if (characteristic->tsfn == nullptr) return;

  characteristic->value_changed_revoker.revoke();

  err = js_release_threadsafe_function(characteristic->tsfn);
  assert(err == 0);
}

static void
bare_bluetooth_win32_characteristic__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_characteristic_t *characteristic) {
  bare_bluetooth_win32_characteristic__close_events(characteristic);

  assert(characteristic->owners > 0);

  if (--characteristic->owners == 0) delete characteristic;
}

static js_object_t
bare_bluetooth_win32_characteristics_result__to_js(js_env_t *env, GattCharacteristicsResult const &handle) {
  int err;

  std::vector<js_external_t<bare_bluetooth_win32_characteristic_t>> characteristics;

  for (auto const &characteristic : handle.Characteristics()) {
    js_external_t<bare_bluetooth_win32_characteristic_t> wrapper;
    err = js_create_external<bare_bluetooth_win32_characteristic__on_wrapper_finalize>(env, new bare_bluetooth_win32_characteristic_t{characteristic}, wrapper);
    assert(err == 0);

    characteristics.push_back(wrapper);
  }

  js_object_t result;
  err = js_create_object(
    env,
    result,
    js_property_t("status", int32_t(handle.Status())),
    js_property_t("protocolError", bare_bluetooth_win32__protocol_error(handle.ProtocolError())),
    js_property_t("characteristics", std::move(characteristics))
  );
  assert(err == 0);

  return result;
}

static void
bare_bluetooth_win32_service_get_characteristics(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_service_t *service,
  std::optional<int32_t> cache_mode,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  if (bare_bluetooth_win32_service__throw_if_closed(env, service)) return;

  auto handle = service->handle;

  bare_bluetooth_win32__async<GattCharacteristicsResult, bare_bluetooth_win32_characteristics_result__to_js>(env, callback, [handle, cache_mode] {
    if (cache_mode) return handle.GetCharacteristicsAsync(BluetoothCacheMode(*cache_mode));

    return handle.GetCharacteristicsAsync();
  });
}

static void
bare_bluetooth_win32_service_get_characteristics_for_uuid(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_service_t *service,
  std::string uuid,
  std::optional<int32_t> cache_mode,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  if (bare_bluetooth_win32_service__throw_if_closed(env, service)) return;

  auto handle = service->handle;
  auto characteristic_uuid = winrt::guid(uuid);

  bare_bluetooth_win32__async<GattCharacteristicsResult, bare_bluetooth_win32_characteristics_result__to_js>(env, callback, [handle, characteristic_uuid, cache_mode] {
    if (cache_mode) return handle.GetCharacteristicsForUuidAsync(characteristic_uuid, BluetoothCacheMode(*cache_mode));

    return handle.GetCharacteristicsForUuidAsync(characteristic_uuid);
  });
}

static std::string
bare_bluetooth_win32_characteristic_get_uuid(js_env_t *env, js_receiver_t, bare_bluetooth_win32_characteristic_t *characteristic) {
  try {
    return bare_bluetooth_win32__uuid_to_string(characteristic->handle.Uuid());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static uint32_t
bare_bluetooth_win32_characteristic_get_attribute_handle(js_env_t *env, js_receiver_t, bare_bluetooth_win32_characteristic_t *characteristic) {
  try {
    return characteristic->handle.AttributeHandle();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static uint32_t
bare_bluetooth_win32_characteristic_get_characteristic_properties(js_env_t *env, js_receiver_t, bare_bluetooth_win32_characteristic_t *characteristic) {
  try {
    return uint32_t(characteristic->handle.CharacteristicProperties());
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static js_typedarray_t<uint8_t>
bare_bluetooth_win32__bytes(js_env_t *env, IBuffer const &buffer) {
  int err;

  uint32_t length = buffer ? buffer.Length() : 0;

  uint8_t *view;
  js_typedarray_t<uint8_t> data;
  err = js_create_typedarray(env, length, view, data);
  assert(err == 0);

  if (length > 0) std::memcpy(view, buffer.data(), length);

  return data;
}

static js_handle_t
bare_bluetooth_win32__bytes_or_null(js_env_t *env, IBuffer const &buffer) {
  if (!buffer) {
    js_value_t *value;
    int err = js_get_null(env, &value);
    assert(err == 0);

    return js_handle_t(value);
  }

  return js_handle_t(static_cast<js_value_t *>(bare_bluetooth_win32__bytes(env, buffer)));
}

static js_object_t
bare_bluetooth_win32_read_result__to_js(js_env_t *env, GattReadResult const &handle) {
  js_object_t result;
  int err = js_create_object(
    env,
    result,
    js_property_t("status", int32_t(handle.Status())),
    js_property_t("value", bare_bluetooth_win32__bytes(env, handle.Value())),
    js_property_t("protocolError", bare_bluetooth_win32__protocol_error(handle.ProtocolError()))
  );
  assert(err == 0);

  return result;
}

static js_object_t
bare_bluetooth_win32_write_result__to_js(js_env_t *env, GattWriteResult const &handle) {
  js_object_t result;
  int err = js_create_object(
    env,
    result,
    js_property_t("status", int32_t(handle.Status())),
    js_property_t("protocolError", bare_bluetooth_win32__protocol_error(handle.ProtocolError()))
  );
  assert(err == 0);

  return result;
}

static void
bare_bluetooth_win32_characteristic_read_value(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_characteristic_t *characteristic,
  std::optional<int32_t> cache_mode,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  auto handle = characteristic->handle;

  bare_bluetooth_win32__async<GattReadResult, bare_bluetooth_win32_read_result__to_js>(env, callback, [handle, cache_mode] {
    if (cache_mode) return handle.ReadValueAsync(BluetoothCacheMode(*cache_mode));

    return handle.ReadValueAsync();
  });
}

static void
bare_bluetooth_win32_characteristic_write_value_with_result(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_characteristic_t *characteristic,
  std::span<uint8_t> value,
  std::optional<int32_t> write_option,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  auto handle = characteristic->handle;

  bare_bluetooth_win32__async<GattWriteResult, bare_bluetooth_win32_write_result__to_js>(env, callback, [handle, value, write_option] {
    auto buffer = bare_bluetooth_win32__buffer(value);

    if (write_option) return handle.WriteValueWithResultAsync(buffer, GattWriteOption(*write_option));

    return handle.WriteValueWithResultAsync(buffer);
  });
}

static void
bare_bluetooth_win32_characteristic_write_client_characteristic_configuration_descriptor_with_result(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_characteristic_t *characteristic,
  int32_t value,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  auto handle = characteristic->handle;

  bare_bluetooth_win32__async<GattWriteResult, bare_bluetooth_win32_write_result__to_js>(env, callback, [handle, value] {
    return handle.WriteClientCharacteristicConfigurationDescriptorWithResultAsync(GattClientCharacteristicConfigurationDescriptorValue(value));
  });
}

static void
bare_bluetooth_win32_characteristic__on_value_changed(
  js_env_t *env,
  js_function_t<void, js_receiver_t, js_object_t> function,
  bare_bluetooth_win32_characteristic_t *characteristic,
  bare_bluetooth_win32_characteristic_value_changed_t *event
) {
  int err;

  if (characteristic->closed) {
    delete event;
    return;
  }

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, characteristic->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) {
    js_typedarray_t<uint8_t> characteristic_value;
    err = js_create_typedarray(env, event->characteristic_value, characteristic_value);
    assert(err == 0);

    js_object_t value_changed;
    err = js_create_object(
      env,
      value_changed,
      js_property_t("characteristicValue", characteristic_value),
      js_property_t("timestamp", event->timestamp)
    );
    assert(err == 0);

    js_call_function(env, function, js_receiver_t(receiver), value_changed);
  }

  delete event;

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_characteristic__on_events_finalize(js_env_t *env, bare_bluetooth_win32_characteristic_t *characteristic) {
  int err;

  err = js_delete_reference(env, characteristic->ctx);
  assert(err == 0);

  err = js_finish_teardown_callback(characteristic->teardown);
  assert(err == 0);

  assert(characteristic->owners > 0);

  if (--characteristic->owners == 0) delete characteristic;
}

static void
bare_bluetooth_win32_characteristic__on_events_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_characteristic_t *characteristic) {
  bare_bluetooth_win32_characteristic__close_events(characteristic);
}

static void
bare_bluetooth_win32_characteristic_subscribe(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_characteristic_t *characteristic,
  js_object_t ctx,
  js_function_t<void, js_receiver_t, js_object_t> on_value_changed
) {
  int err;

  if (characteristic->closed) return;

  if (characteristic->tsfn == nullptr) {
    err = js_create_reference(env, static_cast<js_value_t *>(ctx), 0, &characteristic->ctx);
    assert(err == 0);

    err = js_create_threadsafe_function<
      bare_bluetooth_win32_characteristic__on_value_changed,
      bare_bluetooth_win32_characteristic__on_events_finalize,
      bare_bluetooth_win32_characteristic_t,
      bare_bluetooth_win32_characteristic_value_changed_t>(env, on_value_changed, 0, 1, characteristic, characteristic->tsfn);
    assert(err == 0);

    characteristic->owners++;

    err = js_add_teardown_callback<bare_bluetooth_win32_characteristic__on_events_teardown>(env, characteristic, characteristic->teardown);
    assert(err == 0);
  } else {
    err = js_ref_threadsafe_function(env, characteristic->tsfn);
    assert(err == 0);
  }

  err = js_acquire_threadsafe_function(characteristic->tsfn);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> claim(characteristic->tsfn, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  try {
    characteristic->value_changed_revoker = characteristic->handle.ValueChanged(winrt::auto_revoke, [claim](GattCharacteristic const &, GattValueChangedEventArgs const &args) {
      auto event = std::make_unique<bare_bluetooth_win32_characteristic_value_changed_t>();

      try {
        auto buffer = args.CharacteristicValue();

        event->characteristic_value.resize(buffer ? buffer.Length() : 0);
        if (!event->characteristic_value.empty()) std::memcpy(event->characteristic_value.data(), buffer.data(), event->characteristic_value.size());

        event->timestamp = double(std::chrono::duration_cast<std::chrono::milliseconds>(winrt::clock::to_sys(args.Timestamp()).time_since_epoch()).count());
      } catch (winrt::hresult_error const &) {
        return;
      }

      int err = js_call_threadsafe_function(claim.get(), event.get(), js_threadsafe_function_blocking);
      if (err == 0) event.release();
    });
  } catch (winrt::hresult_error const &error) {
    err = js_unref_threadsafe_function(env, characteristic->tsfn);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_characteristic_unsubscribe(js_env_t *env, js_receiver_t, bare_bluetooth_win32_characteristic_t *characteristic) {
  if (characteristic->closed || characteristic->tsfn == nullptr) return;

  characteristic->value_changed_revoker.revoke();

  int err = js_unref_threadsafe_function(env, characteristic->tsfn);
  assert(err == 0);
}

static void
bare_bluetooth_win32_characteristic_destroy(js_env_t *, js_receiver_t, bare_bluetooth_win32_characteristic_t *characteristic) {
  bare_bluetooth_win32_characteristic__close_events(characteristic);
}

struct bare_bluetooth_win32_service_provider_t {
  GattServiceProvider handle;
  GattServiceProvider::AdvertisementStatusChanged_revoker advertisement_status_changed_revoker;
  js_ref_t *ctx = nullptr;
  js_threadsafe_function_t *tsfn = nullptr;
  js_deferred_teardown_t *teardown = nullptr;
  int owners = 1;
  bool closed = false;
  bool registered = false;
  bool advertising = false;
};

struct bare_bluetooth_win32_service_provider_status_changed_t {
  int32_t status;
  int32_t error;
};

static void
bare_bluetooth_win32_service_provider__close_events(bare_bluetooth_win32_service_provider_t *provider) {
  if (provider->closed) return;

  provider->closed = true;

  if (provider->advertising) {
    provider->advertising = false;

    try {
      provider->handle.StopAdvertising();
    } catch (winrt::hresult_error const &) {
    }
  }

  if (provider->tsfn == nullptr) return;

  provider->advertisement_status_changed_revoker.revoke();

  int err = js_release_threadsafe_function(provider->tsfn);
  assert(err == 0);
}

static void
bare_bluetooth_win32_service_provider__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_service_provider_t *provider) {
  bare_bluetooth_win32_service_provider__close_events(provider);

  assert(provider->owners > 0);

  if (--provider->owners == 0) delete provider;
}

static js_object_t
bare_bluetooth_win32_service_provider_result__to_js(js_env_t *env, GattServiceProviderResult const &handle) {
  int err;

  auto provider = handle.ServiceProvider();

  std::optional<js_external_t<bare_bluetooth_win32_service_provider_t>> provider_value;
  if (provider) {
    js_external_t<bare_bluetooth_win32_service_provider_t> wrapper;
    err = js_create_external<bare_bluetooth_win32_service_provider__on_wrapper_finalize>(env, new bare_bluetooth_win32_service_provider_t{provider}, wrapper);
    assert(err == 0);

    provider_value = wrapper;
  }

  js_object_t result;
  err = js_create_object(
    env,
    result,
    js_property_t("error", int32_t(handle.Error())),
    js_property_t("serviceProvider", provider_value)
  );
  assert(err == 0);

  return result;
}

static void
bare_bluetooth_win32_service_provider_create(
  js_env_t *env,
  js_receiver_t,
  std::string service_uuid,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  auto uuid = winrt::guid(service_uuid);

  bare_bluetooth_win32__async<GattServiceProviderResult, bare_bluetooth_win32_service_provider_result__to_js>(env, callback, [uuid] {
    return GattServiceProvider::CreateAsync(uuid);
  });
}

static void
bare_bluetooth_win32_service_provider__on_status_changed(
  js_env_t *env,
  js_function_t<void, js_receiver_t, js_object_t> function,
  bare_bluetooth_win32_service_provider_t *provider,
  bare_bluetooth_win32_service_provider_status_changed_t *event
) {
  if (provider->closed) {
    delete event;
    return;
  }

  js_handle_scope_t *scope;
  int err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, provider->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) {
    js_object_t status_changed;
    err = js_create_object(
      env,
      status_changed,
      js_property_t("status", event->status),
      js_property_t("error", event->error)
    );
    assert(err == 0);

    js_call_function(env, function, js_receiver_t(receiver), status_changed);
  }

  delete event;

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_service_provider__on_events_finalize(js_env_t *env, bare_bluetooth_win32_service_provider_t *provider) {
  int err;

  err = js_delete_reference(env, provider->ctx);
  assert(err == 0);

  err = js_finish_teardown_callback(provider->teardown);
  assert(err == 0);

  assert(provider->owners > 0);

  if (--provider->owners == 0) delete provider;
}

static void
bare_bluetooth_win32_service_provider__on_events_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_service_provider_t *provider) {
  bare_bluetooth_win32_service_provider__close_events(provider);
}

static bool
bare_bluetooth_win32_service_provider__open_events(
  js_env_t *env,
  bare_bluetooth_win32_service_provider_t *provider,
  js_object_t ctx,
  js_function_t<void, js_receiver_t, js_object_t> on_status_changed
) {
  if (provider->registered) return true;

  int err;

  if (provider->tsfn == nullptr) {
    err = js_create_reference(env, static_cast<js_value_t *>(ctx), 0, &provider->ctx);
    assert(err == 0);

    err = js_create_threadsafe_function<
      bare_bluetooth_win32_service_provider__on_status_changed,
      bare_bluetooth_win32_service_provider__on_events_finalize,
      bare_bluetooth_win32_service_provider_t,
      bare_bluetooth_win32_service_provider_status_changed_t>(env, on_status_changed, 0, 1, provider, provider->tsfn);
    assert(err == 0);

    provider->owners++;

    err = js_add_teardown_callback<bare_bluetooth_win32_service_provider__on_events_teardown>(env, provider, provider->teardown);
    assert(err == 0);

    err = js_unref_threadsafe_function(env, provider->tsfn);
    assert(err == 0);
  }

  err = js_acquire_threadsafe_function(provider->tsfn);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> claim(provider->tsfn, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  try {
    provider->advertisement_status_changed_revoker = provider->handle.AdvertisementStatusChanged(winrt::auto_revoke, [claim](GattServiceProvider const &, GattServiceProviderAdvertisementStatusChangedEventArgs const &args) {
      auto event = std::make_unique<bare_bluetooth_win32_service_provider_status_changed_t>();

      try {
        event->status = int32_t(args.Status());
        event->error = int32_t(args.Error());
      } catch (winrt::hresult_error const &) {
        return;
      }

      int err = js_call_threadsafe_function(claim.get(), event.get(), js_threadsafe_function_blocking);
      if (err == 0) event.release();
    });
  } catch (winrt::hresult_error const &error) {
    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return false;
  }

  provider->registered = true;

  return true;
}

struct bare_bluetooth_win32_advertising_parameters_t {
  GattServiceProviderAdvertisingParameters handle;
};

static void
bare_bluetooth_win32_service_provider_start_advertising(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_service_provider_t *provider,
  js_object_t ctx,
  js_function_t<void, js_receiver_t, js_object_t> on_status_changed,
  std::optional<bare_bluetooth_win32_advertising_parameters_t *> parameters
) {
  if (provider->closed) return;

  if (!bare_bluetooth_win32_service_provider__open_events(env, provider, ctx, on_status_changed)) return;

  int err;

  try {
    if (parameters) provider->handle.StartAdvertising((*parameters)->handle);
    else provider->handle.StartAdvertising();
  } catch (winrt::hresult_error const &error) {
    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return;
  }

  if (!provider->advertising) {
    provider->advertising = true;

    err = js_ref_threadsafe_function(env, provider->tsfn);
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_service_provider_stop_advertising(js_env_t *env, js_receiver_t, bare_bluetooth_win32_service_provider_t *provider) {
  if (provider->closed) return;

  int err;

  try {
    provider->handle.StopAdvertising();
  } catch (winrt::hresult_error const &error) {
    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return;
  }

  if (provider->advertising) {
    provider->advertising = false;

    err = js_unref_threadsafe_function(env, provider->tsfn);
    assert(err == 0);
  }
}

static int32_t
bare_bluetooth_win32_service_provider_get_advertisement_status(js_env_t *env, js_receiver_t, bare_bluetooth_win32_service_provider_t *provider) {
  try {
    return int32_t(provider->handle.AdvertisementStatus());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_service_provider_destroy(js_env_t *, js_receiver_t, bare_bluetooth_win32_service_provider_t *provider) {
  bare_bluetooth_win32_service_provider__close_events(provider);
}

static void
bare_bluetooth_win32_advertising_parameters__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_advertising_parameters_t *parameters) {
  delete parameters;
}

static js_external_t<bare_bluetooth_win32_advertising_parameters_t>
bare_bluetooth_win32_advertising_parameters_init(js_env_t *env, js_receiver_t) {
  js_external_t<bare_bluetooth_win32_advertising_parameters_t> wrapper;

  try {
    int err = js_create_external<bare_bluetooth_win32_advertising_parameters__on_wrapper_finalize>(env, new bare_bluetooth_win32_advertising_parameters_t{GattServiceProviderAdvertisingParameters()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static bool
bare_bluetooth_win32_advertising_parameters_get_is_connectable(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertising_parameters_t *parameters) {
  try {
    return parameters->handle.IsConnectable();
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_advertising_parameters_set_is_connectable(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertising_parameters_t *parameters, bool is_connectable) {
  try {
    parameters->handle.IsConnectable(is_connectable);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static bool
bare_bluetooth_win32_advertising_parameters_get_is_discoverable(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertising_parameters_t *parameters) {
  try {
    return parameters->handle.IsDiscoverable();
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_advertising_parameters_set_is_discoverable(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertising_parameters_t *parameters, bool is_discoverable) {
  try {
    parameters->handle.IsDiscoverable(is_discoverable);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static js_handle_t
bare_bluetooth_win32_advertising_parameters_get_service_data(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertising_parameters_t *parameters) {
  try {
    return bare_bluetooth_win32__bytes_or_null(env, parameters->handle.ServiceData());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_advertising_parameters_set_service_data(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertising_parameters_t *parameters, std::optional<std::span<uint8_t>> service_data) {
  try {
    if (service_data) parameters->handle.ServiceData(bare_bluetooth_win32__buffer(*service_data));
    else parameters->handle.ServiceData(nullptr);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

struct bare_bluetooth_win32_local_service_t {
  GattLocalService handle;
};

static void
bare_bluetooth_win32_local_service__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_local_service_t *service) {
  delete service;
}

static js_external_t<bare_bluetooth_win32_local_service_t>
bare_bluetooth_win32_service_provider_get_service(js_env_t *env, js_receiver_t, bare_bluetooth_win32_service_provider_t *provider) {
  int err;

  GattLocalService service{nullptr};

  try {
    service = provider->handle.Service();
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  js_external_t<bare_bluetooth_win32_local_service_t> wrapper;
  err = js_create_external<bare_bluetooth_win32_local_service__on_wrapper_finalize>(env, new bare_bluetooth_win32_local_service_t{service}, wrapper);
  assert(err == 0);

  return wrapper;
}

static std::string
bare_bluetooth_win32_local_service_get_uuid(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_service_t *service) {
  try {
    return bare_bluetooth_win32__uuid_to_string(service->handle.Uuid());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

struct bare_bluetooth_win32_request_t {
  Deferral deferral{nullptr};
  IAsyncInfo operation{nullptr};
  bool write = false;
  GattReadRequest read_request{nullptr};
  GattWriteRequest write_request{nullptr};
  GattReadRequest::StateChanged_revoker read_state_changed_revoker;
  GattWriteRequest::StateChanged_revoker write_state_changed_revoker;
  ThreadPoolTimer deadline{nullptr};
  bool with_response = false;
  int32_t state = -1;
  bool delivered = false;
};

// Whether an answer goes back to the client: for a read, and for a write sent
// with response.
static bool
bare_bluetooth_win32_request__responds(bare_bluetooth_win32_request_t const &request) {
  return !request.write || request.with_response;
}

using bare_bluetooth_win32_pending_requests_t = std::unordered_map<uint64_t, std::shared_ptr<bare_bluetooth_win32_request_t>>;
using bare_bluetooth_win32_ended_requests_t = std::unordered_map<uint64_t, int32_t>;
using bare_bluetooth_win32_request_states_t = std::vector<std::pair<uint64_t, int32_t>>;

struct bare_bluetooth_win32_requests_t {
  std::mutex lock;
  bare_bluetooth_win32_pending_requests_t pending;
  // A delivered request that the deadline or a cancel ended, and whose ENDED
  // message JS hasn't handled yet: its final state (first the outcome the
  // ending path intends, then what it recorded). destroy() reports these too.
  // Only the state: the ending path has claimed the request and finishes it
  // itself; destroy() and the getter need only the outcome, and never wait for
  // or touch the request.
  bare_bluetooth_win32_ended_requests_t ended;
  uint64_t next_id = 1;
  bool closed = false;
};

static std::shared_ptr<bare_bluetooth_win32_request_t>
bare_bluetooth_win32_requests__claim(bare_bluetooth_win32_requests_t &requests, uint64_t id) {
  std::lock_guard guard(requests.lock);

  auto it = requests.pending.find(id);
  if (it == requests.pending.end()) return nullptr;

  auto request = it->second;
  requests.pending.erase(it);

  return request;
}

// WinRT's state of a request, or -1 if WinRT can't say (or there is no request).
template <typename Request>
static int32_t
bare_bluetooth_win32_request__read_state(Request const &request) {
  if (!request) return -1;

  try {
    return int32_t(request.State());
  } catch (winrt::hresult_error const &) {
    return -1;
  }
}

static int32_t
bare_bluetooth_win32_request__read_state(GattReadRequest const &read_request, GattWriteRequest const &write_request) {
  if (read_request) return bare_bluetooth_win32_request__read_state(read_request);

  return bare_bluetooth_win32_request__read_state(write_request);
}

// The state a request ended in: WinRT's when it reads Completed or Canceled;
// otherwise Completed if our answer went out, Canceled if none did. Never -1,
// never Pending (a refused answer on a live connection still reads Pending). A
// write without response sends nothing for WinRT to confirm: Completed when the
// app's respond() was accepted, Canceled for every other ending.
static int32_t
bare_bluetooth_win32_request__final_state(bare_bluetooth_win32_request_t &request, bool answered) {
  if (bare_bluetooth_win32_request__responds(request)) {
    int32_t state = bare_bluetooth_win32_request__read_state(request.read_request, request.write_request);

    if (state == int32_t(GattRequestState::Completed) || state == int32_t(GattRequestState::Canceled)) return state;
  }

  return int32_t(answered ? GattRequestState::Completed : GattRequestState::Canceled);
}

static void
bare_bluetooth_win32_request__finish(bare_bluetooth_win32_request_t &request, bool answered) {
  request.read_state_changed_revoker.revoke();
  request.write_state_changed_revoker.revoke();

  if (request.deadline) {
    try {
      request.deadline.Cancel();
    } catch (winrt::hresult_error const &) {
    }
  }

  if (request.operation) {
    try {
      if (request.operation.Status() == AsyncStatus::Started) request.operation.Cancel();
    } catch (winrt::hresult_error const &) {
    }
  }

  // The state as the request ends: once the deferral completes, WinRT may turn
  // it to Canceled (seen for a read answered with a value), although the
  // client got its answer.
  request.state = bare_bluetooth_win32_request__final_state(request, answered);

  try {
    request.deferral.Complete();
  } catch (winrt::hresult_error const &) {
  }
}

// Ending without an answer from JS: UnlikelyError if the request exists (before
// GetRequestAsync returned there is nothing to answer on) and expects an answer
// (a write without response doesn't), then finish.
static void
bare_bluetooth_win32_request__abandon(bare_bluetooth_win32_request_t &request) {
  bool answered = false;

  try {
    if (request.read_request) {
      request.read_request.RespondWithProtocolError(GattProtocolError::UnlikelyError());
      answered = true;
    } else if (request.write_request && request.with_response) {
      request.write_request.RespondWithProtocolError(GattProtocolError::UnlikelyError());
      answered = true;
    }
  } catch (winrt::hresult_error const &) {
  }

  bare_bluetooth_win32_request__finish(request, answered);
}

// Closing ends every pending request and takes the unreported endings with it:
// each id JS may still hold gets its final state, without waiting for a thread
// still ending one (its record holds the intended outcome).
static bare_bluetooth_win32_request_states_t
bare_bluetooth_win32_requests__abandon_all(bare_bluetooth_win32_requests_t &requests) {
  bare_bluetooth_win32_pending_requests_t pending;
  bare_bluetooth_win32_ended_requests_t ended;

  {
    std::lock_guard guard(requests.lock);

    requests.closed = true;
    pending.swap(requests.pending);
    ended.swap(requests.ended);
  }

  bare_bluetooth_win32_request_states_t states(ended.begin(), ended.end());

  for (auto &[id, request] : pending) {
    bare_bluetooth_win32_request__abandon(*request);
    states.emplace_back(id, request->state);
  }

  return states;
}

enum bare_bluetooth_win32_request_message_kind_t : int32_t {
  bare_bluetooth_win32_request_requested = 0,
  bare_bluetooth_win32_request_ready = 1,
  bare_bluetooth_win32_request_null = 2,
  bare_bluetooth_win32_request_failed = 3,
  bare_bluetooth_win32_request_ended = 4,
  bare_bluetooth_win32_request_clients_changed = 5,
};

struct bare_bluetooth_win32_request_message_t {
  int32_t kind;
  uint64_t id;
  bool write = false;
  uint32_t offset = 0;
  uint32_t length = 0;
  int32_t option = 0;
  std::vector<uint8_t> value;
  int32_t state = -1;
  std::string error;
};

struct bare_bluetooth_win32_local_characteristic_t {
  GattLocalCharacteristic handle;
  GattLocalCharacteristic::ReadRequested_revoker read_requested_revoker;
  GattLocalCharacteristic::WriteRequested_revoker write_requested_revoker;
  GattLocalCharacteristic::SubscribedClientsChanged_revoker subscribed_clients_changed_revoker;
  int subscriptions = 0;
  std::shared_ptr<bare_bluetooth_win32_requests_t> requests = std::make_shared<bare_bluetooth_win32_requests_t>();
  js_ref_t *ctx = nullptr;
  js_threadsafe_function_t *tsfn = nullptr;
  js_deferred_teardown_t *teardown = nullptr;
  int owners = 1;
  bool closed = false;
};

static bare_bluetooth_win32_request_states_t
bare_bluetooth_win32_local_characteristic__close_events(bare_bluetooth_win32_local_characteristic_t *characteristic) {
  if (characteristic->closed) return {};

  int err;

  characteristic->closed = true;

  characteristic->read_requested_revoker.revoke();
  characteristic->write_requested_revoker.revoke();
  characteristic->subscribed_clients_changed_revoker.revoke();

  auto ended = bare_bluetooth_win32_requests__abandon_all(*characteristic->requests);

  if (characteristic->tsfn != nullptr) {
    err = js_release_threadsafe_function(characteristic->tsfn);
    assert(err == 0);
  }

  return ended;
}

static void
bare_bluetooth_win32_local_characteristic__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  bare_bluetooth_win32_local_characteristic__close_events(characteristic);

  assert(characteristic->owners > 0);

  if (--characteristic->owners == 0) delete characteristic;
}

static js_external_t<bare_bluetooth_win32_local_characteristic_t>
bare_bluetooth_win32_local_characteristic__to_js(js_env_t *env, GattLocalCharacteristic const &handle) {
  js_external_t<bare_bluetooth_win32_local_characteristic_t> wrapper;
  int err = js_create_external<bare_bluetooth_win32_local_characteristic__on_wrapper_finalize>(env, new bare_bluetooth_win32_local_characteristic_t{handle}, wrapper);
  assert(err == 0);

  return wrapper;
}

static std::vector<js_external_t<bare_bluetooth_win32_local_characteristic_t>>
bare_bluetooth_win32_local_service_get_characteristics(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_service_t *service) {
  std::vector<js_external_t<bare_bluetooth_win32_local_characteristic_t>> characteristics;

  try {
    for (auto const &characteristic : service->handle.Characteristics()) {
      characteristics.push_back(bare_bluetooth_win32_local_characteristic__to_js(env, characteristic));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return characteristics;
}

static js_object_t
bare_bluetooth_win32_local_characteristic_result__to_js(js_env_t *env, GattLocalCharacteristicResult const &handle) {
  auto characteristic = handle.Characteristic();

  std::optional<js_external_t<bare_bluetooth_win32_local_characteristic_t>> characteristic_value;
  if (characteristic) {
    characteristic_value = bare_bluetooth_win32_local_characteristic__to_js(env, characteristic);
  }

  js_object_t result;
  int err = js_create_object(
    env,
    result,
    js_property_t("error", int32_t(handle.Error())),
    js_property_t("characteristic", characteristic_value)
  );
  assert(err == 0);

  return result;
}

struct bare_bluetooth_win32_local_characteristic_parameters_t {
  GattLocalCharacteristicParameters handle;
};

static void
bare_bluetooth_win32_local_characteristic_parameters__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_local_characteristic_parameters_t *parameters) {
  delete parameters;
}

static js_external_t<bare_bluetooth_win32_local_characteristic_parameters_t>
bare_bluetooth_win32_local_characteristic_parameters_init(js_env_t *env, js_receiver_t) {
  js_external_t<bare_bluetooth_win32_local_characteristic_parameters_t> wrapper;

  try {
    int err = js_create_external<bare_bluetooth_win32_local_characteristic_parameters__on_wrapper_finalize>(env, new bare_bluetooth_win32_local_characteristic_parameters_t{GattLocalCharacteristicParameters()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static uint32_t
bare_bluetooth_win32_local_characteristic_parameters_get_characteristic_properties(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters) {
  try {
    return uint32_t(parameters->handle.CharacteristicProperties());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_local_characteristic_parameters_set_characteristic_properties(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters, uint32_t characteristic_properties) {
  try {
    parameters->handle.CharacteristicProperties(GattCharacteristicProperties(characteristic_properties));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static int32_t
bare_bluetooth_win32_local_characteristic_parameters_get_read_protection_level(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters) {
  try {
    return int32_t(parameters->handle.ReadProtectionLevel());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_local_characteristic_parameters_set_read_protection_level(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters, int32_t protection_level) {
  try {
    parameters->handle.ReadProtectionLevel(GattProtectionLevel(protection_level));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static int32_t
bare_bluetooth_win32_local_characteristic_parameters_get_write_protection_level(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters) {
  try {
    return int32_t(parameters->handle.WriteProtectionLevel());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_local_characteristic_parameters_set_write_protection_level(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters, int32_t protection_level) {
  try {
    parameters->handle.WriteProtectionLevel(GattProtectionLevel(protection_level));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static js_handle_t
bare_bluetooth_win32_local_characteristic_parameters_get_static_value(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters) {
  try {
    return bare_bluetooth_win32__bytes_or_null(env, parameters->handle.StaticValue());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_local_characteristic_parameters_set_static_value(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_parameters_t *parameters, std::optional<std::span<uint8_t>> static_value) {
  try {
    if (static_value) parameters->handle.StaticValue(bare_bluetooth_win32__buffer(*static_value));
    else parameters->handle.StaticValue(nullptr);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_local_service_create_characteristic(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_service_t *service,
  std::string characteristic_uuid,
  bare_bluetooth_win32_local_characteristic_parameters_t *parameters,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  auto handle = service->handle;
  auto uuid = winrt::guid(characteristic_uuid);
  auto parameters_handle = parameters->handle;

  bare_bluetooth_win32__async<GattLocalCharacteristicResult, bare_bluetooth_win32_local_characteristic_result__to_js>(env, callback, [handle, uuid, parameters_handle] {
    return handle.CreateCharacteristicAsync(uuid, parameters_handle);
  });
}

// Windows cancels an unanswered request after about 20 s; the deadline answers
// it well before that.
static constexpr int64_t bare_bluetooth_win32__request_deadline_ms = 10000;

static bool
bare_bluetooth_win32_local_characteristic__post(std::shared_ptr<js_threadsafe_function_t> const &claim, std::unique_ptr<bare_bluetooth_win32_request_message_t> message) {
  int err = js_call_threadsafe_function(claim.get(), message.get(), js_threadsafe_function_blocking);
  if (err != 0) return false;

  message.release();
  return true;
}

static std::unique_ptr<bare_bluetooth_win32_request_message_t>
bare_bluetooth_win32_request__message(int32_t kind, uint64_t id, std::string error = {}) {
  auto message = std::make_unique<bare_bluetooth_win32_request_message_t>();
  message->kind = kind;
  message->id = id;
  message->error = std::move(error);
  return message;
}

// A terminal path that JS hasn't caused: claim, end (answering UnlikelyError
// only when answer is set: a canceled request isn't answered) and tell JS how
// it ended, with the request's state once ended.
static void
bare_bluetooth_win32_local_characteristic__end(
  std::shared_ptr<bare_bluetooth_win32_requests_t> const &requests,
  std::shared_ptr<js_threadsafe_function_t> const &claim,
  uint64_t id,
  int32_t kind,
  std::string error,
  bool answer = true
) {
  std::shared_ptr<bare_bluetooth_win32_request_t> request;
  bool recorded = false;

  {
    std::lock_guard guard(requests->lock);

    auto it = requests->pending.find(id);
    if (it == requests->pending.end()) return;

    request = it->second;
    requests->pending.erase(it);

    // A request JS holds keeps a record from the claim on, so destroy() or the
    // state getter never find it gone before its ENDED message arrives.
    if (kind == bare_bluetooth_win32_request_ended && request->delivered) {
      requests->ended[id] = int32_t(answer && bare_bluetooth_win32_request__responds(*request) ? GattRequestState::Completed : GattRequestState::Canceled);
      recorded = true;
    }
  }

  if (kind == bare_bluetooth_win32_request_ended && answer) bare_bluetooth_win32_request__abandon(*request);
  else bare_bluetooth_win32_request__finish(*request, false);

  if (recorded) {
    std::lock_guard guard(requests->lock);

    auto it = requests->ended.find(id);
    if (it != requests->ended.end()) it->second = request->state;
  }

  auto message = bare_bluetooth_win32_request__message(kind, id, std::move(error));
  message->state = request->state;

  if (!bare_bluetooth_win32_local_characteristic__post(claim, std::move(message)) && recorded) {
    std::lock_guard guard(requests->lock);

    requests->ended.erase(id);
  }
}

static void
bare_bluetooth_win32_local_characteristic__on_request_message(
  js_env_t *env,
  js_function_t<void, js_receiver_t, int32_t, uint64_t, js_handle_t> function,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  bare_bluetooth_win32_request_message_t *message
) {
  if (message->kind == bare_bluetooth_win32_request_ended) {
    std::lock_guard guard(characteristic->requests->lock);

    characteristic->requests->ended.erase(message->id);
  }

  if (characteristic->closed) {
    delete message;
    return;
  }

  int err;

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, characteristic->ctx, &receiver);
  assert(err == 0);

  if (receiver == nullptr) {
    if (message->kind == bare_bluetooth_win32_request_requested) {
      auto request = bare_bluetooth_win32_requests__claim(*characteristic->requests, message->id);
      if (request) bare_bluetooth_win32_request__abandon(*request);
    }
  } else {
    js_value_t *info;

    switch (message->kind) {
    case bare_bluetooth_win32_request_requested: {
      js_object_t requested;
      err = js_create_object(env, requested, js_property_t("write", message->write));
      assert(err == 0);

      info = static_cast<js_value_t *>(requested);
      break;
    }

    case bare_bluetooth_win32_request_ready: {
      if (message->write) {
        js_typedarray_t<uint8_t> value;
        err = js_create_typedarray(env, message->value, value);
        assert(err == 0);

        js_object_t request;
        err = js_create_object(
          env,
          request,
          js_property_t("offset", message->offset),
          js_property_t("value", value),
          js_property_t("option", message->option),
          js_property_t("state", message->state)
        );
        assert(err == 0);

        info = static_cast<js_value_t *>(request);
        break;
      }

      js_object_t request;
      err = js_create_object(
        env,
        request,
        js_property_t("offset", message->offset),
        js_property_t("length", message->length),
        js_property_t("state", message->state)
      );
      assert(err == 0);

      info = static_cast<js_value_t *>(request);
      break;
    }

    case bare_bluetooth_win32_request_failed:
    case bare_bluetooth_win32_request_ended: {
      js_value_t *error;
      err = js_create_string_utf8(env, reinterpret_cast<utf8_t const *>(message->error.data()), message->error.size(), &error);
      assert(err == 0);

      js_object_t ended;
      err = js_create_object(env, ended, js_property_t("error", js_handle_t(error)), js_property_t("state", message->state));
      assert(err == 0);

      info = static_cast<js_value_t *>(ended);
      break;
    }

    case bare_bluetooth_win32_request_clients_changed:
    default:
      err = js_get_undefined(env, &info);
      assert(err == 0);
    }

    js_call_function(env, function, js_receiver_t(receiver), message->kind, message->id, js_handle_t(info));
  }

  delete message;

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_local_characteristic__on_events_finalize(js_env_t *env, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  int err;

  err = js_delete_reference(env, characteristic->ctx);
  assert(err == 0);

  err = js_finish_teardown_callback(characteristic->teardown);
  assert(err == 0);

  assert(characteristic->owners > 0);

  if (--characteristic->owners == 0) delete characteristic;
}

static void
bare_bluetooth_win32_local_characteristic__on_events_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  bare_bluetooth_win32_local_characteristic__close_events(characteristic);
}

// GetRequestAsync returned: file the request, watch its state, tell JS. A null
// request, a failure, or fields that can't be read end it here. A write's
// option, value and response policy are read once here, and a live write
// without response is shown as Pending, whatever WinRT reports.
template <typename Request>
static void
bare_bluetooth_win32_local_characteristic__on_request_ready(
  std::shared_ptr<bare_bluetooth_win32_requests_t> const &requests,
  std::shared_ptr<js_threadsafe_function_t> const &claim,
  uint64_t id,
  IAsyncOperation<Request> const &operation,
  AsyncStatus status
) {
  constexpr bool write = std::is_same_v<Request, GattWriteRequest>;

  Request request{nullptr};

  try {
    if (status == AsyncStatus::Canceled) throw winrt::hresult_canceled();
    if (status != AsyncStatus::Completed) throw winrt::hresult_error(operation.ErrorCode());

    request = operation.GetResults();
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_local_characteristic__end(requests, claim, id, bare_bluetooth_win32_request_failed, bare_bluetooth_win32__error_message(error));
    return;
  }

  if (!request) {
    bare_bluetooth_win32_local_characteristic__end(requests, claim, id, bare_bluetooth_win32_request_null, {});
    return;
  }

  auto ready = bare_bluetooth_win32_request__message(bare_bluetooth_win32_request_ready, id);
  ready->write = write;

  typename Request::StateChanged_revoker revoker;
  bool with_response = false;
  int32_t state = -1;

  try {
    if constexpr (write) {
      auto option = request.Option();

      ready->option = int32_t(option);
      with_response = option == GattWriteOption::WriteWithResponse;
    }

    revoker = request.StateChanged(winrt::auto_revoke, [requests, claim, id](Request const &, GattRequestStateChangedEventArgs const &args) {
      // An event whose state can't be read is taken as the cancel it most likely is.
      try {
        if (args.State() != GattRequestState::Canceled) return;
      } catch (winrt::hresult_error const &) {
      }

      bare_bluetooth_win32_local_characteristic__end(requests, claim, id, bare_bluetooth_win32_request_ended, "The request was canceled", false);
    });

    ready->offset = request.Offset();
    state = int32_t(request.State());

    if constexpr (write) {
      auto buffer = request.Value();

      ready->value.resize(buffer ? buffer.Length() : 0);
      if (!ready->value.empty()) std::memcpy(ready->value.data(), buffer.data(), ready->value.size());
    } else {
      ready->length = request.Length();
    }
  } catch (winrt::hresult_error const &error) {
    revoker.revoke();

    auto pending = bare_bluetooth_win32_requests__claim(*requests, id);
    if (!pending) return;

    if constexpr (write) {
      pending->write_request = request;
      pending->with_response = with_response;
    } else {
      pending->read_request = request;
    }

    bare_bluetooth_win32_request__abandon(*pending);
    bare_bluetooth_win32_local_characteristic__post(claim, bare_bluetooth_win32_request__message(bare_bluetooth_win32_request_ended, id, bare_bluetooth_win32__error_message(error)));
    return;
  }

  // Canceled before the handler was attached: the handler won't see it, and JS
  // must not get it as ready. Any later cancel reaches the handler.
  if (state == int32_t(GattRequestState::Canceled)) {
    revoker.revoke();
    bare_bluetooth_win32_local_characteristic__end(requests, claim, id, bare_bluetooth_win32_request_ended, "The request was canceled", false);
    return;
  }

  ready->state = write && !with_response ? int32_t(GattRequestState::Pending) : state;

  std::shared_ptr<bare_bluetooth_win32_request_t> undelivered;

  {
    std::lock_guard guard(requests->lock);

    auto it = requests->pending.find(id);
    if (it == requests->pending.end()) return;

    if constexpr (write) {
      it->second->write_request = request;
      it->second->write_state_changed_revoker = std::move(revoker);
      it->second->with_response = with_response;
    } else {
      it->second->read_request = request;
      it->second->read_state_changed_revoker = std::move(revoker);
    }

    if (bare_bluetooth_win32_local_characteristic__post(claim, std::move(ready))) {
      it->second->delivered = true;
    } else {
      undelivered = it->second;
      requests->pending.erase(it);
    }
  }

  if (undelivered) bare_bluetooth_win32_request__abandon(*undelivered);
}

template <typename Args>
static void
bare_bluetooth_win32_local_characteristic__on_requested(
  std::shared_ptr<bare_bluetooth_win32_requests_t> const &requests,
  std::shared_ptr<js_threadsafe_function_t> const &claim,
  Args const &args
) {
  constexpr bool write = std::is_same_v<Args, GattWriteRequestedEventArgs>;

  auto request = std::make_shared<bare_bluetooth_win32_request_t>();
  request->write = write;
  uint64_t id = 0;

  try {
    request->deferral = args.GetDeferral();
  } catch (winrt::hresult_error const &) {
    return;
  }

  decltype(args.GetRequestAsync()) operation{nullptr};

  try {
    operation = args.GetRequestAsync();
    request->operation = operation;
  } catch (winrt::hresult_error const &) {
    bare_bluetooth_win32_request__finish(*request, false);
    return;
  }

  bool filed = false;

  {
    std::lock_guard guard(requests->lock);

    if (!requests->closed) {
      id = requests->next_id++;
      requests->pending.emplace(id, request);

      auto requested = bare_bluetooth_win32_request__message(bare_bluetooth_win32_request_requested, id);
      requested->write = write;

      filed = bare_bluetooth_win32_local_characteristic__post(claim, std::move(requested));
      if (!filed) requests->pending.erase(id);
    }
  }

  if (!filed) {
    bare_bluetooth_win32_request__finish(*request, false);
    return;
  }

  ThreadPoolTimer deadline{nullptr};

  try {
    deadline = ThreadPoolTimer::CreateTimer(
      [requests, claim, id](ThreadPoolTimer const &) {
        bare_bluetooth_win32_local_characteristic__end(requests, claim, id, bare_bluetooth_win32_request_ended, "The request was not answered in time");
      },
      std::chrono::milliseconds(bare_bluetooth_win32__request_deadline_ms)
    );
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_local_characteristic__end(requests, claim, id, bare_bluetooth_win32_request_ended, bare_bluetooth_win32__error_message(error));
    return;
  }

  bool attached = false;

  {
    std::lock_guard guard(requests->lock);

    auto it = requests->pending.find(id);
    if (it != requests->pending.end()) {
      it->second->deadline = deadline;
      attached = true;
    }
  }

  if (!attached) {
    try {
      deadline.Cancel();
    } catch (winrt::hresult_error const &) {
    }

    return;
  }

  try {
    operation.Completed([requests, claim, id](auto const &operation, AsyncStatus status) {
      bare_bluetooth_win32_local_characteristic__on_request_ready(requests, claim, id, operation, status);
    });
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_local_characteristic__end(requests, claim, id, bare_bluetooth_win32_request_failed, bare_bluetooth_win32__error_message(error));
  }
}

enum bare_bluetooth_win32_local_characteristic_event_t {
  bare_bluetooth_win32_local_characteristic_read_event,
  bare_bluetooth_win32_local_characteristic_write_event,
  bare_bluetooth_win32_local_characteristic_clients_event,
};

// Reads, writes and client changes share one channel: it holds the loop while
// any of them has a subscription, so removing one keeps it for the others.
static void
bare_bluetooth_win32_local_characteristic__subscribe(
  js_env_t *env,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  js_object_t ctx,
  js_function_t<void, js_receiver_t, int32_t, uint64_t, js_handle_t> on_request,
  bare_bluetooth_win32_local_characteristic_event_t event
) {
  if (characteristic->closed) return;

  switch (event) {
  case bare_bluetooth_win32_local_characteristic_read_event:
    if (characteristic->read_requested_revoker) return;
    break;
  case bare_bluetooth_win32_local_characteristic_write_event:
    if (characteristic->write_requested_revoker) return;
    break;
  case bare_bluetooth_win32_local_characteristic_clients_event:
    if (characteristic->subscribed_clients_changed_revoker) return;
    break;
  }

  int err;

  if (characteristic->tsfn == nullptr) {
    err = js_create_reference(env, static_cast<js_value_t *>(ctx), 0, &characteristic->ctx);
    assert(err == 0);

    err = js_create_threadsafe_function<
      bare_bluetooth_win32_local_characteristic__on_request_message,
      bare_bluetooth_win32_local_characteristic__on_events_finalize,
      bare_bluetooth_win32_local_characteristic_t,
      bare_bluetooth_win32_request_message_t>(env, on_request, 0, 1, characteristic, characteristic->tsfn);
    assert(err == 0);

    characteristic->owners++;

    err = js_add_teardown_callback<bare_bluetooth_win32_local_characteristic__on_events_teardown>(env, characteristic, characteristic->teardown);
    assert(err == 0);
  } else if (characteristic->subscriptions == 0) {
    err = js_ref_threadsafe_function(env, characteristic->tsfn);
    assert(err == 0);
  }

  characteristic->subscriptions++;

  err = js_acquire_threadsafe_function(characteristic->tsfn);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> claim(characteristic->tsfn, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  auto requests = characteristic->requests;

  try {
    switch (event) {
    case bare_bluetooth_win32_local_characteristic_read_event:
      characteristic->read_requested_revoker = characteristic->handle.ReadRequested(winrt::auto_revoke, [requests, claim](GattLocalCharacteristic const &, GattReadRequestedEventArgs const &args) {
        bare_bluetooth_win32_local_characteristic__on_requested(requests, claim, args);
      });
      break;
    case bare_bluetooth_win32_local_characteristic_write_event:
      characteristic->write_requested_revoker = characteristic->handle.WriteRequested(winrt::auto_revoke, [requests, claim](GattLocalCharacteristic const &, GattWriteRequestedEventArgs const &args) {
        bare_bluetooth_win32_local_characteristic__on_requested(requests, claim, args);
      });
      break;
    case bare_bluetooth_win32_local_characteristic_clients_event:
      characteristic->subscribed_clients_changed_revoker = characteristic->handle.SubscribedClientsChanged(winrt::auto_revoke, [claim](GattLocalCharacteristic const &, winrt::Windows::Foundation::IInspectable const &) {
        bare_bluetooth_win32_local_characteristic__post(claim, bare_bluetooth_win32_request__message(bare_bluetooth_win32_request_clients_changed, 0));
      });
      break;
    }
  } catch (winrt::hresult_error const &error) {
    if (--characteristic->subscriptions == 0) {
      err = js_unref_threadsafe_function(env, characteristic->tsfn);
      assert(err == 0);
    }

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_local_characteristic__unsubscribe(js_env_t *env, bare_bluetooth_win32_local_characteristic_t *characteristic, bare_bluetooth_win32_local_characteristic_event_t event) {
  if (characteristic->closed || characteristic->tsfn == nullptr) return;

  switch (event) {
  case bare_bluetooth_win32_local_characteristic_read_event:
    if (!characteristic->read_requested_revoker) return;
    characteristic->read_requested_revoker.revoke();
    break;
  case bare_bluetooth_win32_local_characteristic_write_event:
    if (!characteristic->write_requested_revoker) return;
    characteristic->write_requested_revoker.revoke();
    break;
  case bare_bluetooth_win32_local_characteristic_clients_event:
    if (!characteristic->subscribed_clients_changed_revoker) return;
    characteristic->subscribed_clients_changed_revoker.revoke();
    break;
  }

  if (--characteristic->subscriptions == 0) {
    int err = js_unref_threadsafe_function(env, characteristic->tsfn);
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_local_characteristic_subscribe_read_requested(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  js_object_t ctx,
  js_function_t<void, js_receiver_t, int32_t, uint64_t, js_handle_t> on_request
) {
  bare_bluetooth_win32_local_characteristic__subscribe(env, characteristic, ctx, on_request, bare_bluetooth_win32_local_characteristic_read_event);
}

static void
bare_bluetooth_win32_local_characteristic_unsubscribe_read_requested(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  bare_bluetooth_win32_local_characteristic__unsubscribe(env, characteristic, bare_bluetooth_win32_local_characteristic_read_event);
}

static void
bare_bluetooth_win32_local_characteristic_subscribe_write_requested(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  js_object_t ctx,
  js_function_t<void, js_receiver_t, int32_t, uint64_t, js_handle_t> on_request
) {
  bare_bluetooth_win32_local_characteristic__subscribe(env, characteristic, ctx, on_request, bare_bluetooth_win32_local_characteristic_write_event);
}

static void
bare_bluetooth_win32_local_characteristic_unsubscribe_write_requested(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  bare_bluetooth_win32_local_characteristic__unsubscribe(env, characteristic, bare_bluetooth_win32_local_characteristic_write_event);
}

// destroy() returns the final state of every request JS may still hold, keyed
// by id: the ones it ends now and the endings JS hasn't been told about yet.
static js_object_t
bare_bluetooth_win32_local_characteristic_destroy(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  int err;

  auto ended = bare_bluetooth_win32_local_characteristic__close_events(characteristic);

  js_object_t states;
  err = js_create_object(env, states);
  assert(err == 0);

  for (auto &[id, state] : ended) {
    err = js_set_property(env, states, std::to_string(id).c_str(), state);
    assert(err == 0);
  }

  return states;
}

// While requests are being acquired, JS holds the characteristic strongly through
// its weak receiver reference, so a waiting promise always gets its outcome.
static void
bare_bluetooth_win32_local_characteristic_lease(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic, bool leased) {
  if (characteristic->ctx == nullptr) return;

  int err;

  uint32_t count;
  if (leased) err = js_reference_ref(env, characteristic->ctx, &count);
  else err = js_reference_unref(env, characteristic->ctx, &count);
  assert(err == 0);
}

static void
bare_bluetooth_win32_local_characteristic_abandon_request(js_env_t *, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic, uint64_t id) {
  auto request = bare_bluetooth_win32_requests__claim(*characteristic->requests, id);
  if (request) bare_bluetooth_win32_request__abandon(*request);
}

// A collected GattReadRequest ends its request natively: the finalizer holds
// the shared table and the id, never the characteristic, claims first like
// every other ending, and never calls into JS.
struct bare_bluetooth_win32_request_watch_t {
  std::shared_ptr<bare_bluetooth_win32_requests_t> requests;
  uint64_t id;
};

static void
bare_bluetooth_win32_request__on_collected(js_env_t *, bare_bluetooth_win32_request_watch_t *watch) {
  auto request = bare_bluetooth_win32_requests__claim(*watch->requests, watch->id);
  if (request) bare_bluetooth_win32_request__abandon(*request);

  delete watch;
}

static void
bare_bluetooth_win32_local_characteristic_watch_request(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic, js_object_t request, uint64_t id) {
  int err = js_add_finalizer<bare_bluetooth_win32_request__on_collected>(env, request, new bare_bluetooth_win32_request_watch_t{characteristic->requests, id});
  assert(err == 0);
}

// The request's state: live while it is pending, its final state while its
// ENDED message is on its way, -1 once JS has it (or WinRT can't say while
// pending: JS keeps the state it knows). A live write without response reads
// Pending without asking WinRT. Never throws. For an ended request it returns
// the recorded outcome, first the one the ending path intends, then the one it
// captured before completing the deferral, without asking WinRT again: once the
// deferral is completed, WinRT can report Canceled even for a request that was
// answered.
static int32_t
bare_bluetooth_win32_local_characteristic_get_request_state(js_env_t *, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic, uint64_t id) {
  GattReadRequest read_request{nullptr};
  GattWriteRequest write_request{nullptr};

  {
    std::lock_guard guard(characteristic->requests->lock);

    auto it = characteristic->requests->pending.find(id);
    if (it != characteristic->requests->pending.end()) {
      if (!bare_bluetooth_win32_request__responds(*it->second)) return int32_t(GattRequestState::Pending);

      read_request = it->second->read_request;
      write_request = it->second->write_request;
    } else {
      auto ended = characteristic->requests->ended.find(id);
      if (ended != characteristic->requests->ended.end()) return ended->second;
    }
  }

  return bare_bluetooth_win32_request__read_state(read_request, write_request);
}

// An answer claims a request of its own kind only: one of the other kind is
// left as it is, and a protocol error for a write without response claims
// nothing (it stays answerable with respond()).
static std::shared_ptr<bare_bluetooth_win32_request_t>
bare_bluetooth_win32_local_characteristic__claim_request(js_env_t *env, bare_bluetooth_win32_local_characteristic_t *characteristic, uint64_t id, bool write, bool protocol_error = false) {
  char const *refusal = nullptr;

  {
    std::lock_guard guard(characteristic->requests->lock);

    auto it = characteristic->requests->pending.find(id);
    if (it != characteristic->requests->pending.end()) {
      if (it->second->write != write) refusal = "The request is of the other kind";
      else if (protocol_error && !bare_bluetooth_win32_request__responds(*it->second)) refusal = "A write without response expects no response";
    }
  }

  if (refusal) {
    int err = js_throw_error(env, nullptr, refusal);
    assert(err == 0);

    return nullptr;
  }

  auto request = bare_bluetooth_win32_requests__claim(*characteristic->requests, id);

  if (!request || !(write ? bool(request->write_request) : bool(request->read_request))) {
    if (request) bare_bluetooth_win32_request__finish(*request, false);

    int err = js_throw_error(env, nullptr, "The request is already completed");
    assert(err == 0);

    return nullptr;
  }

  return request;
}

// An answer WinRT refused after the claim: the request has ended, and the error
// carries the state it ended in, for JS to keep.
static void
bare_bluetooth_win32_request__throw_refused(js_env_t *env, bare_bluetooth_win32_request_t &request, winrt::hresult_error const &error) {
  int err;

  js_object_t exception;
  err = js_create_error(env, bare_bluetooth_win32__error_message(error), exception);
  assert(err == 0);

  err = js_set_property(env, exception, "state", request.state);
  assert(err == 0);

  err = js_throw(env, static_cast<js_value_t *>(exception));
  assert(err == 0);
}

static int32_t
bare_bluetooth_win32_local_characteristic_respond_read_request_with_value(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  uint64_t id,
  std::span<uint8_t> value
) {
  auto request = bare_bluetooth_win32_local_characteristic__claim_request(env, characteristic, id, false);
  if (!request) return 0;

  try {
    request->read_request.RespondWithValue(bare_bluetooth_win32__buffer(value));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_request__finish(*request, false);
    bare_bluetooth_win32_request__throw_refused(env, *request, error);

    return 0;
  }

  bare_bluetooth_win32_request__finish(*request, true);

  return request->state;
}

static int32_t
bare_bluetooth_win32_local_characteristic_respond_read_request_with_protocol_error(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  uint64_t id,
  uint32_t protocol_error
) {
  auto request = bare_bluetooth_win32_local_characteristic__claim_request(env, characteristic, id, false);
  if (!request) return 0;

  try {
    request->read_request.RespondWithProtocolError(uint8_t(protocol_error));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_request__finish(*request, false);
    bare_bluetooth_win32_request__throw_refused(env, *request, error);

    return 0;
  }

  bare_bluetooth_win32_request__finish(*request, true);

  return request->state;
}

// respond() ends a write: WinRT's Respond for a write with response (one without
// response has no answer to send), then the deferral either way. A refused
// answer carries its state, as for reads.
static int32_t
bare_bluetooth_win32_local_characteristic_respond_write_request(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic, uint64_t id) {
  auto request = bare_bluetooth_win32_local_characteristic__claim_request(env, characteristic, id, true);
  if (!request) return 0;

  try {
    if (request->with_response) request->write_request.Respond();
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_request__finish(*request, false);
    bare_bluetooth_win32_request__throw_refused(env, *request, error);

    return 0;
  }

  bare_bluetooth_win32_request__finish(*request, true);

  return request->state;
}

static int32_t
bare_bluetooth_win32_local_characteristic_respond_write_request_with_protocol_error(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  uint64_t id,
  uint32_t protocol_error
) {
  auto request = bare_bluetooth_win32_local_characteristic__claim_request(env, characteristic, id, true, true);
  if (!request) return 0;

  try {
    request->write_request.RespondWithProtocolError(uint8_t(protocol_error));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_request__finish(*request, false);
    bare_bluetooth_win32_request__throw_refused(env, *request, error);

    return 0;
  }

  bare_bluetooth_win32_request__finish(*request, true);

  return request->state;
}

static void
bare_bluetooth_win32_local_characteristic_subscribe_subscribed_clients_changed(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  js_object_t ctx,
  js_function_t<void, js_receiver_t, int32_t, uint64_t, js_handle_t> on_request
) {
  bare_bluetooth_win32_local_characteristic__subscribe(env, characteristic, ctx, on_request, bare_bluetooth_win32_local_characteristic_clients_event);
}

static void
bare_bluetooth_win32_local_characteristic_unsubscribe_subscribed_clients_changed(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  bare_bluetooth_win32_local_characteristic__unsubscribe(env, characteristic, bare_bluetooth_win32_local_characteristic_clients_event);
}

struct bare_bluetooth_win32_subscribed_client_t {
  GattSubscribedClient handle;
};

static void
bare_bluetooth_win32_subscribed_client__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_subscribed_client_t *client) {
  delete client;
}

static js_external_t<bare_bluetooth_win32_subscribed_client_t>
bare_bluetooth_win32_subscribed_client__to_js(js_env_t *env, GattSubscribedClient const &handle) {
  js_external_t<bare_bluetooth_win32_subscribed_client_t> wrapper;
  int err = js_create_external<bare_bluetooth_win32_subscribed_client__on_wrapper_finalize>(env, new bare_bluetooth_win32_subscribed_client_t{handle}, wrapper);
  assert(err == 0);

  return wrapper;
}

static std::vector<js_external_t<bare_bluetooth_win32_subscribed_client_t>>
bare_bluetooth_win32_local_characteristic_get_subscribed_clients(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  std::vector<js_external_t<bare_bluetooth_win32_subscribed_client_t>> clients;

  try {
    for (auto const &client : characteristic->handle.SubscribedClients()) {
      clients.push_back(bare_bluetooth_win32_subscribed_client__to_js(env, client));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return clients;
}

static uint32_t
bare_bluetooth_win32_subscribed_client_get_max_notification_size(js_env_t *env, js_receiver_t, bare_bluetooth_win32_subscribed_client_t *client) {
  try {
    return client->handle.MaxNotificationSize();
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static js_object_t
bare_bluetooth_win32_client_notification_result__to_js(js_env_t *env, GattClientNotificationResult const &handle) {
  auto client = handle.SubscribedClient();

  std::optional<js_external_t<bare_bluetooth_win32_subscribed_client_t>> client_value;
  if (client) {
    client_value = bare_bluetooth_win32_subscribed_client__to_js(env, client);
  }

  js_object_t result;
  int err = js_create_object(
    env,
    result,
    js_property_t("subscribedClient", client_value),
    js_property_t("status", int32_t(handle.Status())),
    js_property_t("protocolError", bare_bluetooth_win32__protocol_error(handle.ProtocolError())),
    js_property_t("bytesSent", uint32_t(handle.BytesSent()))
  );
  assert(err == 0);

  return result;
}

static js_object_t
bare_bluetooth_win32_client_notification_result_for_client__to_js(js_env_t *env, GattClientNotificationResult const &handle) {
  js_object_t result;
  int err = js_create_object(
    env,
    result,
    js_property_t("status", int32_t(handle.Status())),
    js_property_t("protocolError", bare_bluetooth_win32__protocol_error(handle.ProtocolError())),
    js_property_t("bytesSent", uint32_t(handle.BytesSent()))
  );
  assert(err == 0);

  return result;
}

static js_object_t
bare_bluetooth_win32_client_notification_results__to_js(js_env_t *env, IVectorView<GattClientNotificationResult> const &handle) {
  std::vector<js_object_t> results;

  if (handle) {
    for (auto const &result : handle) {
      results.push_back(bare_bluetooth_win32_client_notification_result__to_js(env, result));
    }
  }

  js_object_t object;
  int err = js_create_object(env, object, js_property_t("results", std::move(results)));
  assert(err == 0);

  return object;
}

static void
bare_bluetooth_win32_local_characteristic_notify_value(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  std::span<uint8_t> value,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  auto handle = characteristic->handle;

  bare_bluetooth_win32__async<IVectorView<GattClientNotificationResult>, bare_bluetooth_win32_client_notification_results__to_js>(env, callback, [handle, value] {
    return handle.NotifyValueAsync(bare_bluetooth_win32__buffer(value));
  });
}

static void
bare_bluetooth_win32_local_characteristic_notify_value_for_client(
  js_env_t *env,
  js_receiver_t,
  bare_bluetooth_win32_local_characteristic_t *characteristic,
  std::span<uint8_t> value,
  bare_bluetooth_win32_subscribed_client_t *client,
  js_function_t<void, js_object_t, js_object_t> callback
) {
  auto handle = characteristic->handle;
  auto subscribed_client = client->handle;

  bare_bluetooth_win32__async<GattClientNotificationResult, bare_bluetooth_win32_client_notification_result_for_client__to_js>(env, callback, [handle, value, subscribed_client] {
    return handle.NotifyValueAsync(bare_bluetooth_win32__buffer(value), subscribed_client);
  });
}

// The characteristic's COM identity: JS keeps one object per characteristic.
static js_biguint64_t
bare_bluetooth_win32_local_characteristic_get_identity(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  try {
    return js_biguint64_t(uint64_t(reinterpret_cast<uintptr_t>(winrt::get_abi(characteristic->handle.as<winrt::Windows::Foundation::IUnknown>()))));
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static std::string
bare_bluetooth_win32_local_characteristic_get_uuid(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  try {
    return bare_bluetooth_win32__uuid_to_string(characteristic->handle.Uuid());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static uint32_t
bare_bluetooth_win32_local_characteristic_get_characteristic_properties(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  try {
    return uint32_t(characteristic->handle.CharacteristicProperties());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static int32_t
bare_bluetooth_win32_local_characteristic_get_read_protection_level(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  try {
    return int32_t(characteristic->handle.ReadProtectionLevel());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static int32_t
bare_bluetooth_win32_local_characteristic_get_write_protection_level(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  try {
    return int32_t(characteristic->handle.WriteProtectionLevel());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static js_handle_t
bare_bluetooth_win32_local_characteristic_get_static_value(js_env_t *env, js_receiver_t, bare_bluetooth_win32_local_characteristic_t *characteristic) {
  try {
    return bare_bluetooth_win32__bytes_or_null(env, characteristic->handle.StaticValue());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static js_object_t
bare_bluetooth_win32__manufacturer_data(js_env_t *env, BluetoothLEManufacturerData const &entry) {
  int err;

  js_object_t object;
  err = js_create_object(env, object, js_property_t("companyId", int32_t(entry.CompanyId())), js_property_t("data", bare_bluetooth_win32__bytes(env, entry.Data())));
  assert(err == 0);

  return object;
}

static js_object_t
bare_bluetooth_win32__data_section(js_env_t *env, BluetoothLEAdvertisementDataSection const &section) {
  int err;

  js_object_t object;
  err = js_create_object(env, object, js_property_t("dataType", int32_t(section.DataType())), js_property_t("data", bare_bluetooth_win32__bytes(env, section.Data())));
  assert(err == 0);

  return object;
}

static js_object_t
bare_bluetooth_win32__byte_pattern(js_env_t *env, BluetoothLEAdvertisementBytePattern const &pattern) {
  int err;

  js_object_t object;
  err = js_create_object(
    env,
    object,
    js_property_t("dataType", int32_t(pattern.DataType())),
    js_property_t("offset", int32_t(pattern.Offset())),
    js_property_t("data", bare_bluetooth_win32__bytes(env, pattern.Data()))
  );
  assert(err == 0);

  return object;
}

struct bare_bluetooth_win32_advertisement_t {
  BluetoothLEAdvertisement handle;
};

static void
bare_bluetooth_win32_advertisement__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_advertisement_t *advertisement) {
  delete advertisement;
}

struct bare_bluetooth_win32_filter_t {
  BluetoothLEAdvertisementFilter handle;
};

static void
bare_bluetooth_win32_filter__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_filter_t *filter) {
  delete filter;
}

static js_external_t<bare_bluetooth_win32_advertisement_t>
bare_bluetooth_win32_advertisement_init(js_env_t *env, js_receiver_t) {
  js_external_t<bare_bluetooth_win32_advertisement_t> wrapper;

  try {
    int err = js_create_external<bare_bluetooth_win32_advertisement__on_wrapper_finalize>(env, new bare_bluetooth_win32_advertisement_t{BluetoothLEAdvertisement()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static std::string
bare_bluetooth_win32_advertisement_get_local_name(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  try {
    return winrt::to_string(advertisement->handle.LocalName());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }
}

static void
bare_bluetooth_win32_advertisement_set_local_name(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, std::string local_name) {
  try {
    advertisement->handle.LocalName(winrt::to_hstring(local_name));
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static uint32_t
bare_bluetooth_win32_advertisement_get_flags(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  try {
    auto flags = advertisement->handle.Flags();

    if (flags) return uint32_t(flags.Value());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return 0;
}

static void
bare_bluetooth_win32_advertisement_set_flags(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, uint32_t flags) {
  try {
    if (flags) advertisement->handle.Flags(BluetoothLEAdvertisementFlags(flags));
    else advertisement->handle.Flags(nullptr);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<std::string>
bare_bluetooth_win32_advertisement_get_service_uuids(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  std::vector<std::string> result;

  try {
    for (auto const &uuid : advertisement->handle.ServiceUuids()) {
      result.push_back(bare_bluetooth_win32__uuid_to_string(uuid));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return result;
}

static void
bare_bluetooth_win32_advertisement_set_service_uuids(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, std::vector<std::string> service_uuids) {
  try {
    std::vector<winrt::guid> uuids;

    for (auto const &uuid : service_uuids) {
      uuids.push_back(winrt::guid(uuid));
    }

    advertisement->handle.ServiceUuids().ReplaceAll(uuids);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_advertisement_get_manufacturer_data(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  std::vector<js_object_t> result;

  try {
    for (auto const &entry : advertisement->handle.ManufacturerData()) {
      result.push_back(bare_bluetooth_win32__manufacturer_data(env, entry));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return result;
}

static void
bare_bluetooth_win32_advertisement_set_manufacturer_data(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, std::vector<std::tuple<uint32_t, std::span<uint8_t>>> manufacturer_data) {
  try {
    std::vector<BluetoothLEManufacturerData> entries;

    for (auto const &[company_id, data] : manufacturer_data) {
      entries.push_back(BluetoothLEManufacturerData(uint16_t(company_id), bare_bluetooth_win32__buffer(data)));
    }

    advertisement->handle.ManufacturerData().ReplaceAll(entries);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_advertisement_get_data_sections(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  std::vector<js_object_t> result;

  try {
    for (auto const &section : advertisement->handle.DataSections()) {
      result.push_back(bare_bluetooth_win32__data_section(env, section));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return result;
}

static void
bare_bluetooth_win32_advertisement_set_data_sections(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, std::vector<std::tuple<uint32_t, std::span<uint8_t>>> data_sections) {
  try {
    std::vector<BluetoothLEAdvertisementDataSection> sections;

    for (auto const &[data_type, data] : data_sections) {
      sections.push_back(BluetoothLEAdvertisementDataSection(uint8_t(data_type), bare_bluetooth_win32__buffer(data)));
    }

    advertisement->handle.DataSections().ReplaceAll(sections);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_advertisement_get_manufacturer_data_by_company_id(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, uint32_t company_id) {
  std::vector<js_object_t> result;

  try {
    for (auto const &entry : advertisement->handle.GetManufacturerDataByCompanyId(uint16_t(company_id))) {
      result.push_back(bare_bluetooth_win32__manufacturer_data(env, entry));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return result;
}

static std::vector<js_object_t>
bare_bluetooth_win32_advertisement_get_sections_by_type(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, uint32_t data_type) {
  std::vector<js_object_t> result;

  try {
    for (auto const &section : advertisement->handle.GetSectionsByType(uint8_t(data_type))) {
      result.push_back(bare_bluetooth_win32__data_section(env, section));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return result;
}

static js_external_t<bare_bluetooth_win32_filter_t>
bare_bluetooth_win32_filter_init(js_env_t *env, js_receiver_t) {
  js_external_t<bare_bluetooth_win32_filter_t> wrapper;

  try {
    int err = js_create_external<bare_bluetooth_win32_filter__on_wrapper_finalize>(env, new bare_bluetooth_win32_filter_t{BluetoothLEAdvertisementFilter()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static js_external_t<bare_bluetooth_win32_advertisement_t>
bare_bluetooth_win32_filter_get_advertisement(js_env_t *env, js_receiver_t, bare_bluetooth_win32_filter_t *filter) {
  js_external_t<bare_bluetooth_win32_advertisement_t> wrapper;

  try {
    int err = js_create_external<bare_bluetooth_win32_advertisement__on_wrapper_finalize>(env, new bare_bluetooth_win32_advertisement_t{filter->handle.Advertisement()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static void
bare_bluetooth_win32_filter_set_advertisement(js_env_t *env, js_receiver_t, bare_bluetooth_win32_filter_t *filter, bare_bluetooth_win32_advertisement_t *advertisement) {
  try {
    filter->handle.Advertisement(advertisement->handle);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_filter_get_byte_patterns(js_env_t *env, js_receiver_t, bare_bluetooth_win32_filter_t *filter) {
  std::vector<js_object_t> result;

  try {
    for (auto const &pattern : filter->handle.BytePatterns()) {
      result.push_back(bare_bluetooth_win32__byte_pattern(env, pattern));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return result;
}

static void
bare_bluetooth_win32_filter_set_byte_patterns(js_env_t *env, js_receiver_t, bare_bluetooth_win32_filter_t *filter, std::vector<std::tuple<uint32_t, int32_t, std::span<uint8_t>>> byte_patterns) {
  try {
    std::vector<BluetoothLEAdvertisementBytePattern> patterns;

    for (auto const &[data_type, offset, data] : byte_patterns) {
      patterns.push_back(BluetoothLEAdvertisementBytePattern(uint8_t(data_type), int16_t(offset), bare_bluetooth_win32__buffer(data)));
    }

    filter->handle.BytePatterns().ReplaceAll(patterns);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

struct bare_bluetooth_win32_watcher_data_section_t {
  uint8_t data_type;
  std::vector<uint8_t> data;
};

struct bare_bluetooth_win32_watcher_received_t {
  uint64_t bluetooth_address = 0;
  int32_t bluetooth_address_type = 0;
  int32_t raw_signal_strength_in_dbm = 0;
  int32_t advertisement_type = 0;
  double timestamp = 0;
  std::optional<int32_t> transmit_power_level_in_dbm;
  bool is_anonymous = false;
  bool is_connectable = false;
  bool is_scannable = false;
  bool is_directed = false;
  bool is_scan_response = false;
  std::string local_name;
  std::vector<std::string> service_uuids;
  std::optional<int32_t> flags;
  std::vector<bare_bluetooth_win32_watcher_data_section_t> data_sections;
};

struct bare_bluetooth_win32_watcher_stopped_t {
  int32_t error;
};

struct bare_bluetooth_win32_watcher_t {
  BluetoothLEAdvertisementWatcher winrt_watcher;
  BluetoothLEAdvertisementWatcher::Received_revoker received_revoker;
  BluetoothLEAdvertisementWatcher::Stopped_revoker stopped_revoker;
  js_ref_t *ctx = nullptr;
  js_threadsafe_function_t *tsfn_received = nullptr;
  js_threadsafe_function_t *tsfn_stopped = nullptr;
  js_deferred_teardown_t *teardown = nullptr;
  int owners = 0;
  int events = 0;
  bool started = false;
  bool closed = false;
};

static void
bare_bluetooth_win32_watcher__close_events(bare_bluetooth_win32_watcher_t *watcher) {
  int err;

  if (watcher->closed) return;

  watcher->closed = true;

  watcher->received_revoker.revoke();
  watcher->stopped_revoker.revoke();

  try {
    watcher->winrt_watcher.Stop();
  } catch (winrt::hresult_error const &) {
  }

  err = js_release_threadsafe_function(watcher->tsfn_received);
  assert(err == 0);

  err = js_release_threadsafe_function(watcher->tsfn_stopped);
  assert(err == 0);
}

static void
bare_bluetooth_win32_watcher__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_watcher_t *watcher) {
  bare_bluetooth_win32_watcher__close_events(watcher);

  assert(watcher->owners > 0);

  if (--watcher->owners == 0) delete watcher;
}

static void
bare_bluetooth_win32_watcher__on_received(js_env_t *env, js_function_t<void, js_receiver_t, js_object_t> function, bare_bluetooth_win32_watcher_t *watcher, bare_bluetooth_win32_watcher_received_t *event) {
  int err;

  if (watcher->closed) {
    delete event;
    return;
  }

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, watcher->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) {
    std::vector<js_object_t> data_sections;

    for (auto const &section : event->data_sections) {
      js_typedarray_t<uint8_t> data;
      err = js_create_typedarray(env, section.data, data);
      assert(err == 0);

      js_object_t data_section;
      err = js_create_object(
        env,
        data_section,
        js_property_t("dataType", int32_t(section.data_type)),
        js_property_t("data", data)
      );
      assert(err == 0);

      data_sections.push_back(data_section);
    }

    js_object_t advertisement;
    err = js_create_object(
      env,
      advertisement,
      js_property_t("localName", event->local_name),
      js_property_t("serviceUuids", std::move(event->service_uuids)),
      js_property_t("flags", event->flags.value_or(0)),
      js_property_t("dataSections", std::move(data_sections))
    );
    assert(err == 0);

    js_object_t received;
    err = js_create_object(
      env,
      received,
      js_property_t("bluetoothAddress", js_biguint64_t(event->bluetooth_address)),
      js_property_t("bluetoothAddressType", event->bluetooth_address_type),
      js_property_t("rawSignalStrengthInDBm", event->raw_signal_strength_in_dbm),
      js_property_t("advertisementType", event->advertisement_type),
      js_property_t("timestamp", event->timestamp),
      js_property_t("transmitPowerLevelInDBm", event->transmit_power_level_in_dbm),
      js_property_t("isAnonymous", event->is_anonymous),
      js_property_t("isConnectable", event->is_connectable),
      js_property_t("isScannable", event->is_scannable),
      js_property_t("isDirected", event->is_directed),
      js_property_t("isScanResponse", event->is_scan_response),
      js_property_t("advertisement", advertisement)
    );
    assert(err == 0);

    js_call_function(env, function, js_receiver_t(receiver), received);
  }

  delete event;

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_watcher__on_stopped(js_env_t *env, js_function_t<void, js_receiver_t, int32_t> function, bare_bluetooth_win32_watcher_t *watcher, bare_bluetooth_win32_watcher_stopped_t *event) {
  int err;

  int32_t error = event->error;

  delete event;

  if (watcher->closed) return;

  if (watcher->started) {
    auto status = BluetoothLEAdvertisementWatcherStatus::Stopped;

    try {
      status = watcher->winrt_watcher.Status();
    } catch (winrt::hresult_error const &) {
    }

    if (status != BluetoothLEAdvertisementWatcherStatus::Started) {
      err = js_unref_threadsafe_function(env, watcher->tsfn_stopped);
      assert(err == 0);

      watcher->started = false;
    }
  }

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_value_t *receiver;
  err = js_get_reference_value(env, watcher->ctx, &receiver);
  assert(err == 0);

  if (receiver != nullptr) js_call_function(env, function, js_receiver_t(receiver), error);

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_watcher__on_events_finalize(js_env_t *env, bare_bluetooth_win32_watcher_t *watcher) {
  int err;

  assert(watcher->events > 0);
  assert(watcher->owners > 0);

  if (--watcher->events == 0) {
    err = js_delete_reference(env, watcher->ctx);
    assert(err == 0);

    err = js_finish_teardown_callback(watcher->teardown);
    assert(err == 0);
  }

  if (--watcher->owners == 0) delete watcher;
}

static void
bare_bluetooth_win32_watcher__on_events_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_watcher_t *watcher) {
  bare_bluetooth_win32_watcher__close_events(watcher);
}

static js_external_t<bare_bluetooth_win32_watcher_t>
bare_bluetooth_win32_watcher_init(js_env_t *env, js_receiver_t, js_object_t ctx, js_function_t<void, js_receiver_t, js_object_t> on_received, js_function_t<void, js_receiver_t, int32_t> on_stopped, std::optional<bare_bluetooth_win32_filter_t *> filter) {
  int err;

  js_external_t<bare_bluetooth_win32_watcher_t> wrapper;

  BluetoothLEAdvertisementWatcher winrt_watcher{nullptr};

  try {
    if (filter) winrt_watcher = BluetoothLEAdvertisementWatcher((*filter)->handle);
    else winrt_watcher = BluetoothLEAdvertisementWatcher();
  } catch (winrt::hresult_error const &error) {
    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return wrapper;
  }

  auto *watcher = new bare_bluetooth_win32_watcher_t{winrt_watcher};

  err = js_create_reference(env, static_cast<js_value_t *>(ctx), 0, &watcher->ctx);
  assert(err == 0);

  err = js_create_threadsafe_function<bare_bluetooth_win32_watcher__on_received, bare_bluetooth_win32_watcher__on_events_finalize, bare_bluetooth_win32_watcher_t, bare_bluetooth_win32_watcher_received_t>(env, on_received, 0, 1, watcher, watcher->tsfn_received);
  assert(err == 0);

  watcher->owners++;
  watcher->events++;

  err = js_unref_threadsafe_function(env, watcher->tsfn_received);
  assert(err == 0);

  err = js_create_threadsafe_function<bare_bluetooth_win32_watcher__on_stopped, bare_bluetooth_win32_watcher__on_events_finalize, bare_bluetooth_win32_watcher_t, bare_bluetooth_win32_watcher_stopped_t>(env, on_stopped, 0, 1, watcher, watcher->tsfn_stopped);
  assert(err == 0);

  watcher->owners++;
  watcher->events++;

  err = js_unref_threadsafe_function(env, watcher->tsfn_stopped);
  assert(err == 0);

  err = js_add_teardown_callback<bare_bluetooth_win32_watcher__on_events_teardown>(env, watcher, watcher->teardown);
  assert(err == 0);

  err = js_acquire_threadsafe_function(watcher->tsfn_received);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> received_claim(watcher->tsfn_received, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  err = js_acquire_threadsafe_function(watcher->tsfn_stopped);
  assert(err == 0);

  std::shared_ptr<js_threadsafe_function_t> stopped_claim(watcher->tsfn_stopped, [](js_threadsafe_function_t *tsfn) {
    int err = js_release_threadsafe_function(tsfn);
    assert(err == 0);
  });

  try {
    watcher->received_revoker = watcher->winrt_watcher.Received(winrt::auto_revoke, [received_claim](BluetoothLEAdvertisementWatcher const &, BluetoothLEAdvertisementReceivedEventArgs const &args) {
      auto event = std::make_unique<bare_bluetooth_win32_watcher_received_t>();

      try {
        event->bluetooth_address = args.BluetoothAddress();
        event->bluetooth_address_type = int32_t(args.BluetoothAddressType());
        event->raw_signal_strength_in_dbm = int32_t(args.RawSignalStrengthInDBm());
        event->advertisement_type = int32_t(args.AdvertisementType());
        event->timestamp = double(std::chrono::duration_cast<std::chrono::milliseconds>(winrt::clock::to_sys(args.Timestamp()).time_since_epoch()).count());

        auto transmit_power_level_in_dbm = args.TransmitPowerLevelInDBm();
        if (transmit_power_level_in_dbm) event->transmit_power_level_in_dbm = int32_t(transmit_power_level_in_dbm.Value());

        event->is_anonymous = args.IsAnonymous();
        event->is_connectable = args.IsConnectable();
        event->is_scannable = args.IsScannable();
        event->is_directed = args.IsDirected();
        event->is_scan_response = args.IsScanResponse();

        auto advertisement = args.Advertisement();

        event->local_name = winrt::to_string(advertisement.LocalName());

        for (auto const &uuid : advertisement.ServiceUuids()) {
          event->service_uuids.push_back(bare_bluetooth_win32__uuid_to_string(uuid));
        }

        auto flags = advertisement.Flags();
        if (flags) event->flags = int32_t(flags.Value());

        for (auto const &section : advertisement.DataSections()) {
          auto buffer = section.Data();

          std::vector<uint8_t> data(buffer ? buffer.Length() : 0);
          if (!data.empty()) std::memcpy(data.data(), buffer.data(), data.size());

          event->data_sections.push_back({section.DataType(), std::move(data)});
        }
      } catch (winrt::hresult_error const &) {
        return;
      }

      int err = js_call_threadsafe_function(received_claim.get(), event.get(), js_threadsafe_function_nonblocking);
      if (err == 0) event.release();
    });

    watcher->stopped_revoker = watcher->winrt_watcher.Stopped(winrt::auto_revoke, [stopped_claim](BluetoothLEAdvertisementWatcher const &, BluetoothLEAdvertisementWatcherStoppedEventArgs const &args) {
      int32_t error;

      try {
        error = int32_t(args.Error());
      } catch (winrt::hresult_error const &) {
        return;
      }

      auto *event = new bare_bluetooth_win32_watcher_stopped_t{error};

      int err = js_call_threadsafe_function(stopped_claim.get(), event, js_threadsafe_function_blocking);
      if (err < 0) delete event;
    });
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32_watcher__close_events(watcher);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return wrapper;
  }

  err = js_create_external<bare_bluetooth_win32_watcher__on_wrapper_finalize>(env, watcher, wrapper);
  assert(err == 0);

  watcher->owners++;

  return wrapper;
}

static void
bare_bluetooth_win32_watcher_start(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher) {
  int err;

  if (watcher->closed) {
    err = js_throw_error(env, nullptr, "BluetoothLEAdvertisementWatcher is destroyed");
    assert(err == 0);

    return;
  }

  try {
    auto status = watcher->winrt_watcher.Status();

    if (status == BluetoothLEAdvertisementWatcherStatus::Stopping || (watcher->started && (status == BluetoothLEAdvertisementWatcherStatus::Stopped || status == BluetoothLEAdvertisementWatcherStatus::Aborted))) {
      err = js_throw_error(env, nullptr, "BluetoothLEAdvertisementWatcher is stopping, start() again after 'stopped'");
      assert(err == 0);

      return;
    }

    watcher->winrt_watcher.Start();
  } catch (winrt::hresult_error const &error) {
    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return;
  }

  if (!watcher->started) {
    err = js_ref_threadsafe_function(env, watcher->tsfn_stopped);
    assert(err == 0);

    watcher->started = true;
  }
}

static void
bare_bluetooth_win32_watcher_stop(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher) {
  if (watcher->closed) return;

  try {
    watcher->winrt_watcher.Stop();
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static int32_t
bare_bluetooth_win32_watcher_status(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher) {
  try {
    return int32_t(watcher->winrt_watcher.Status());
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static int32_t
bare_bluetooth_win32_watcher_scanning_mode(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher) {
  try {
    return int32_t(watcher->winrt_watcher.ScanningMode());
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return 0;
  }
}

static void
bare_bluetooth_win32_watcher_set_scanning_mode(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher, int32_t mode) {
  try {
    watcher->winrt_watcher.ScanningMode(BluetoothLEScanningMode(mode));
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static js_external_t<bare_bluetooth_win32_filter_t>
bare_bluetooth_win32_watcher_get_advertisement_filter(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher) {
  js_external_t<bare_bluetooth_win32_filter_t> wrapper;

  try {
    int err = js_create_external<bare_bluetooth_win32_filter__on_wrapper_finalize>(env, new bare_bluetooth_win32_filter_t{watcher->winrt_watcher.AdvertisementFilter()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static void
bare_bluetooth_win32_watcher_set_advertisement_filter(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher, bare_bluetooth_win32_filter_t *filter) {
  try {
    watcher->winrt_watcher.AdvertisementFilter(filter->handle);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static void
bare_bluetooth_win32_watcher_destroy(js_env_t *, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher) {
  bare_bluetooth_win32_watcher__close_events(watcher);
}

static js_value_t *
bare_bluetooth_win32_exports(js_env_t *env, js_value_t *exports) {
  int err;

#define V(name, fn) \
  err = js_set_property<fn>(env, exports, name); \
  assert(err == 0);

  V("adapterGetDefault", bare_bluetooth_win32_adapter_get_default)
  V("adapterGetRadio", bare_bluetooth_win32_adapter_get_radio)
  V("radioState", bare_bluetooth_win32_radio_state)
  V("radioSubscribe", bare_bluetooth_win32_radio_subscribe)
  V("radioUnsubscribe", bare_bluetooth_win32_radio_unsubscribe)
  V("radioDestroy", bare_bluetooth_win32_radio_destroy)
  V("getDeviceFromBluetoothAddress", bare_bluetooth_win32_device_get_from_bluetooth_address)
  V("getDeviceId", bare_bluetooth_win32_device_get_id)
  V("getDeviceName", bare_bluetooth_win32_device_get_name)
  V("getDeviceBluetoothAddress", bare_bluetooth_win32_device_get_bluetooth_address)
  V("getDeviceBluetoothAddressType", bare_bluetooth_win32_device_get_bluetooth_address_type)
  V("getDeviceConnectionStatus", bare_bluetooth_win32_device_get_connection_status)
  V("subscribeDevice", bare_bluetooth_win32_device_subscribe)
  V("unsubscribeDevice", bare_bluetooth_win32_device_unsubscribe)
  V("destroyDevice", bare_bluetooth_win32_device_destroy)
  V("getDeviceGattServices", bare_bluetooth_win32_device_get_gatt_services)
  V("getDeviceGattServicesForUuid", bare_bluetooth_win32_device_get_gatt_services_for_uuid)
  V("getServiceUuid", bare_bluetooth_win32_service_get_uuid)
  V("getServiceAttributeHandle", bare_bluetooth_win32_service_get_attribute_handle)
  V("destroyService", bare_bluetooth_win32_service_destroy)
  V("getDeviceBluetoothDeviceId", bare_bluetooth_win32_device_get_bluetooth_device_id)
  V("getDeviceIdFromId", bare_bluetooth_win32_device_id_get_from_id)
  V("getDeviceIdId", bare_bluetooth_win32_device_id_get_id)
  V("getDeviceIdIsClassicDevice", bare_bluetooth_win32_device_id_get_is_classic_device)
  V("getDeviceIdIsLowEnergyDevice", bare_bluetooth_win32_device_id_get_is_low_energy_device)
  V("getSessionFromDeviceId", bare_bluetooth_win32_session_get_from_device_id)
  V("getSessionDeviceId", bare_bluetooth_win32_session_get_device_id)
  V("getSessionCanMaintainConnection", bare_bluetooth_win32_session_get_can_maintain_connection)
  V("getSessionMaintainConnection", bare_bluetooth_win32_session_get_maintain_connection)
  V("setSessionMaintainConnection", bare_bluetooth_win32_session_set_maintain_connection)
  V("getSessionSessionStatus", bare_bluetooth_win32_session_get_session_status)
  V("getSessionMaxPduSize", bare_bluetooth_win32_session_get_max_pdu_size)
  V("subscribeSessionSessionStatusChanged", bare_bluetooth_win32_session_subscribe_session_status_changed)
  V("unsubscribeSessionSessionStatusChanged", bare_bluetooth_win32_session_unsubscribe_session_status_changed)
  V("subscribeSessionMaxPduSizeChanged", bare_bluetooth_win32_session_subscribe_max_pdu_size_changed)
  V("unsubscribeSessionMaxPduSizeChanged", bare_bluetooth_win32_session_unsubscribe_max_pdu_size_changed)
  V("destroySession", bare_bluetooth_win32_session_destroy)
  V("getServiceCharacteristics", bare_bluetooth_win32_service_get_characteristics)
  V("getServiceCharacteristicsForUuid", bare_bluetooth_win32_service_get_characteristics_for_uuid)
  V("getCharacteristicUuid", bare_bluetooth_win32_characteristic_get_uuid)
  V("getCharacteristicAttributeHandle", bare_bluetooth_win32_characteristic_get_attribute_handle)
  V("getCharacteristicCharacteristicProperties", bare_bluetooth_win32_characteristic_get_characteristic_properties)
  V("readCharacteristicValue", bare_bluetooth_win32_characteristic_read_value)
  V("writeCharacteristicValueWithResult", bare_bluetooth_win32_characteristic_write_value_with_result)
  V("writeCharacteristicClientCharacteristicConfigurationDescriptorWithResult", bare_bluetooth_win32_characteristic_write_client_characteristic_configuration_descriptor_with_result)
  V("subscribeCharacteristic", bare_bluetooth_win32_characteristic_subscribe)
  V("unsubscribeCharacteristic", bare_bluetooth_win32_characteristic_unsubscribe)
  V("destroyCharacteristic", bare_bluetooth_win32_characteristic_destroy)
  V("createServiceProvider", bare_bluetooth_win32_service_provider_create)
  V("getServiceProviderService", bare_bluetooth_win32_service_provider_get_service)
  V("startServiceProviderAdvertising", bare_bluetooth_win32_service_provider_start_advertising)
  V("stopServiceProviderAdvertising", bare_bluetooth_win32_service_provider_stop_advertising)
  V("getServiceProviderAdvertisementStatus", bare_bluetooth_win32_service_provider_get_advertisement_status)
  V("destroyServiceProvider", bare_bluetooth_win32_service_provider_destroy)
  V("initAdvertisingParameters", bare_bluetooth_win32_advertising_parameters_init)
  V("getAdvertisingParametersIsConnectable", bare_bluetooth_win32_advertising_parameters_get_is_connectable)
  V("setAdvertisingParametersIsConnectable", bare_bluetooth_win32_advertising_parameters_set_is_connectable)
  V("getAdvertisingParametersIsDiscoverable", bare_bluetooth_win32_advertising_parameters_get_is_discoverable)
  V("setAdvertisingParametersIsDiscoverable", bare_bluetooth_win32_advertising_parameters_set_is_discoverable)
  V("getAdvertisingParametersServiceData", bare_bluetooth_win32_advertising_parameters_get_service_data)
  V("setAdvertisingParametersServiceData", bare_bluetooth_win32_advertising_parameters_set_service_data)
  V("getLocalServiceUuid", bare_bluetooth_win32_local_service_get_uuid)
  V("getLocalServiceCharacteristics", bare_bluetooth_win32_local_service_get_characteristics)
  V("createLocalServiceCharacteristic", bare_bluetooth_win32_local_service_create_characteristic)
  V("initLocalCharacteristicParameters", bare_bluetooth_win32_local_characteristic_parameters_init)
  V("getLocalCharacteristicParametersCharacteristicProperties", bare_bluetooth_win32_local_characteristic_parameters_get_characteristic_properties)
  V("setLocalCharacteristicParametersCharacteristicProperties", bare_bluetooth_win32_local_characteristic_parameters_set_characteristic_properties)
  V("getLocalCharacteristicParametersReadProtectionLevel", bare_bluetooth_win32_local_characteristic_parameters_get_read_protection_level)
  V("setLocalCharacteristicParametersReadProtectionLevel", bare_bluetooth_win32_local_characteristic_parameters_set_read_protection_level)
  V("getLocalCharacteristicParametersWriteProtectionLevel", bare_bluetooth_win32_local_characteristic_parameters_get_write_protection_level)
  V("setLocalCharacteristicParametersWriteProtectionLevel", bare_bluetooth_win32_local_characteristic_parameters_set_write_protection_level)
  V("getLocalCharacteristicParametersStaticValue", bare_bluetooth_win32_local_characteristic_parameters_get_static_value)
  V("setLocalCharacteristicParametersStaticValue", bare_bluetooth_win32_local_characteristic_parameters_set_static_value)
  V("getLocalCharacteristicUuid", bare_bluetooth_win32_local_characteristic_get_uuid)
  V("getLocalCharacteristicCharacteristicProperties", bare_bluetooth_win32_local_characteristic_get_characteristic_properties)
  V("getLocalCharacteristicReadProtectionLevel", bare_bluetooth_win32_local_characteristic_get_read_protection_level)
  V("getLocalCharacteristicWriteProtectionLevel", bare_bluetooth_win32_local_characteristic_get_write_protection_level)
  V("getLocalCharacteristicStaticValue", bare_bluetooth_win32_local_characteristic_get_static_value)
  V("subscribeLocalCharacteristicReadRequested", bare_bluetooth_win32_local_characteristic_subscribe_read_requested)
  V("unsubscribeLocalCharacteristicReadRequested", bare_bluetooth_win32_local_characteristic_unsubscribe_read_requested)
  V("destroyLocalCharacteristic", bare_bluetooth_win32_local_characteristic_destroy)
  V("abandonLocalCharacteristicRequest", bare_bluetooth_win32_local_characteristic_abandon_request)
  V("respondLocalCharacteristicReadRequestWithValue", bare_bluetooth_win32_local_characteristic_respond_read_request_with_value)
  V("respondLocalCharacteristicReadRequestWithProtocolError", bare_bluetooth_win32_local_characteristic_respond_read_request_with_protocol_error)
  V("getLocalCharacteristicRequestState", bare_bluetooth_win32_local_characteristic_get_request_state)
  V("watchLocalCharacteristicRequest", bare_bluetooth_win32_local_characteristic_watch_request)
  V("getLocalCharacteristicIdentity", bare_bluetooth_win32_local_characteristic_get_identity)
  V("leaseLocalCharacteristic", bare_bluetooth_win32_local_characteristic_lease)
  V("subscribeLocalCharacteristicWriteRequested", bare_bluetooth_win32_local_characteristic_subscribe_write_requested)
  V("unsubscribeLocalCharacteristicWriteRequested", bare_bluetooth_win32_local_characteristic_unsubscribe_write_requested)
  V("respondLocalCharacteristicWriteRequest", bare_bluetooth_win32_local_characteristic_respond_write_request)
  V("respondLocalCharacteristicWriteRequestWithProtocolError", bare_bluetooth_win32_local_characteristic_respond_write_request_with_protocol_error)
  V("subscribeLocalCharacteristicSubscribedClientsChanged", bare_bluetooth_win32_local_characteristic_subscribe_subscribed_clients_changed)
  V("unsubscribeLocalCharacteristicSubscribedClientsChanged", bare_bluetooth_win32_local_characteristic_unsubscribe_subscribed_clients_changed)
  V("getLocalCharacteristicSubscribedClients", bare_bluetooth_win32_local_characteristic_get_subscribed_clients)
  V("getSubscribedClientMaxNotificationSize", bare_bluetooth_win32_subscribed_client_get_max_notification_size)
  V("notifyLocalCharacteristicValue", bare_bluetooth_win32_local_characteristic_notify_value)
  V("notifyLocalCharacteristicValueForClient", bare_bluetooth_win32_local_characteristic_notify_value_for_client)
  V("watcherInit", bare_bluetooth_win32_watcher_init)
  V("watcherStart", bare_bluetooth_win32_watcher_start)
  V("watcherStop", bare_bluetooth_win32_watcher_stop)
  V("watcherStatus", bare_bluetooth_win32_watcher_status)
  V("watcherScanningMode", bare_bluetooth_win32_watcher_scanning_mode)
  V("watcherSetScanningMode", bare_bluetooth_win32_watcher_set_scanning_mode)
  V("getWatcherAdvertisementFilter", bare_bluetooth_win32_watcher_get_advertisement_filter)
  V("setWatcherAdvertisementFilter", bare_bluetooth_win32_watcher_set_advertisement_filter)
  V("watcherDestroy", bare_bluetooth_win32_watcher_destroy)
  V("initAdvertisement", bare_bluetooth_win32_advertisement_init)
  V("getAdvertisementLocalName", bare_bluetooth_win32_advertisement_get_local_name)
  V("setAdvertisementLocalName", bare_bluetooth_win32_advertisement_set_local_name)
  V("getAdvertisementFlags", bare_bluetooth_win32_advertisement_get_flags)
  V("setAdvertisementFlags", bare_bluetooth_win32_advertisement_set_flags)
  V("getAdvertisementServiceUuids", bare_bluetooth_win32_advertisement_get_service_uuids)
  V("setAdvertisementServiceUuids", bare_bluetooth_win32_advertisement_set_service_uuids)
  V("getAdvertisementManufacturerData", bare_bluetooth_win32_advertisement_get_manufacturer_data)
  V("setAdvertisementManufacturerData", bare_bluetooth_win32_advertisement_set_manufacturer_data)
  V("getAdvertisementDataSections", bare_bluetooth_win32_advertisement_get_data_sections)
  V("setAdvertisementDataSections", bare_bluetooth_win32_advertisement_set_data_sections)
  V("getAdvertisementManufacturerDataByCompanyId", bare_bluetooth_win32_advertisement_get_manufacturer_data_by_company_id)
  V("getAdvertisementSectionsByType", bare_bluetooth_win32_advertisement_get_sections_by_type)
  V("initFilter", bare_bluetooth_win32_filter_init)
  V("getFilterAdvertisement", bare_bluetooth_win32_filter_get_advertisement)
  V("setFilterAdvertisement", bare_bluetooth_win32_filter_set_advertisement)
  V("getFilterBytePatterns", bare_bluetooth_win32_filter_get_byte_patterns)
  V("setFilterBytePatterns", bare_bluetooth_win32_filter_set_byte_patterns)
#undef V

#define V(name, n) \
  err = js_set_property(env, exports, name, int32_t(n)); \
  assert(err == 0);

  V("RADIO_STATE_UNKNOWN", RadioState::Unknown)
  V("RADIO_STATE_ON", RadioState::On)
  V("RADIO_STATE_OFF", RadioState::Off)
  V("RADIO_STATE_DISABLED", RadioState::Disabled)
  V("CONNECTION_STATUS_DISCONNECTED", BluetoothConnectionStatus::Disconnected)
  V("CONNECTION_STATUS_CONNECTED", BluetoothConnectionStatus::Connected)
  V("GATT_COMMUNICATION_STATUS_SUCCESS", GattCommunicationStatus::Success)
  V("GATT_COMMUNICATION_STATUS_UNREACHABLE", GattCommunicationStatus::Unreachable)
  V("GATT_COMMUNICATION_STATUS_PROTOCOL_ERROR", GattCommunicationStatus::ProtocolError)
  V("GATT_COMMUNICATION_STATUS_ACCESS_DENIED", GattCommunicationStatus::AccessDenied)
  V("CACHE_MODE_CACHED", BluetoothCacheMode::Cached)
  V("CACHE_MODE_UNCACHED", BluetoothCacheMode::Uncached)
  V("SESSION_STATUS_CLOSED", GattSessionStatus::Closed)
  V("SESSION_STATUS_ACTIVE", GattSessionStatus::Active)
  V("BLUETOOTH_ERROR_SUCCESS", BluetoothError::Success)
  V("BLUETOOTH_ERROR_RADIO_NOT_AVAILABLE", BluetoothError::RadioNotAvailable)
  V("BLUETOOTH_ERROR_RESOURCE_IN_USE", BluetoothError::ResourceInUse)
  V("BLUETOOTH_ERROR_DEVICE_NOT_CONNECTED", BluetoothError::DeviceNotConnected)
  V("BLUETOOTH_ERROR_OTHER_ERROR", BluetoothError::OtherError)
  V("BLUETOOTH_ERROR_DISABLED_BY_POLICY", BluetoothError::DisabledByPolicy)
  V("BLUETOOTH_ERROR_NOT_SUPPORTED", BluetoothError::NotSupported)
  V("BLUETOOTH_ERROR_DISABLED_BY_USER", BluetoothError::DisabledByUser)
  V("BLUETOOTH_ERROR_CONSENT_REQUIRED", BluetoothError::ConsentRequired)
  V("BLUETOOTH_ERROR_TRANSPORT_NOT_SUPPORTED", BluetoothError::TransportNotSupported)
  V("CHARACTERISTIC_PROPERTIES_NONE", GattCharacteristicProperties::None)
  V("CHARACTERISTIC_PROPERTIES_BROADCAST", GattCharacteristicProperties::Broadcast)
  V("CHARACTERISTIC_PROPERTIES_READ", GattCharacteristicProperties::Read)
  V("CHARACTERISTIC_PROPERTIES_WRITE_WITHOUT_RESPONSE", GattCharacteristicProperties::WriteWithoutResponse)
  V("CHARACTERISTIC_PROPERTIES_WRITE", GattCharacteristicProperties::Write)
  V("CHARACTERISTIC_PROPERTIES_NOTIFY", GattCharacteristicProperties::Notify)
  V("CHARACTERISTIC_PROPERTIES_INDICATE", GattCharacteristicProperties::Indicate)
  V("CHARACTERISTIC_PROPERTIES_AUTHENTICATED_SIGNED_WRITES", GattCharacteristicProperties::AuthenticatedSignedWrites)
  V("CHARACTERISTIC_PROPERTIES_EXTENDED_PROPERTIES", GattCharacteristicProperties::ExtendedProperties)
  V("CHARACTERISTIC_PROPERTIES_RELIABLE_WRITES", GattCharacteristicProperties::ReliableWrites)
  V("CHARACTERISTIC_PROPERTIES_WRITABLE_AUXILIARIES", GattCharacteristicProperties::WritableAuxiliaries)
  V("WRITE_OPTION_WRITE_WITH_RESPONSE", GattWriteOption::WriteWithResponse)
  V("WRITE_OPTION_WRITE_WITHOUT_RESPONSE", GattWriteOption::WriteWithoutResponse)
  V("CLIENT_CHARACTERISTIC_CONFIGURATION_DESCRIPTOR_VALUE_NONE", GattClientCharacteristicConfigurationDescriptorValue::None)
  V("CLIENT_CHARACTERISTIC_CONFIGURATION_DESCRIPTOR_VALUE_NOTIFY", GattClientCharacteristicConfigurationDescriptorValue::Notify)
  V("CLIENT_CHARACTERISTIC_CONFIGURATION_DESCRIPTOR_VALUE_INDICATE", GattClientCharacteristicConfigurationDescriptorValue::Indicate)
  V("PROTECTION_LEVEL_PLAIN", GattProtectionLevel::Plain)
  V("PROTECTION_LEVEL_AUTHENTICATION_REQUIRED", GattProtectionLevel::AuthenticationRequired)
  V("PROTECTION_LEVEL_ENCRYPTION_REQUIRED", GattProtectionLevel::EncryptionRequired)
  V("PROTECTION_LEVEL_ENCRYPTION_AND_AUTHENTICATION_REQUIRED", GattProtectionLevel::EncryptionAndAuthenticationRequired)
  V("REQUEST_STATE_PENDING", GattRequestState::Pending)
  V("REQUEST_STATE_COMPLETED", GattRequestState::Completed)
  V("REQUEST_STATE_CANCELED", GattRequestState::Canceled)
  V("REQUEST_MESSAGE_REQUESTED", bare_bluetooth_win32_request_requested)
  V("REQUEST_MESSAGE_READY", bare_bluetooth_win32_request_ready)
  V("REQUEST_MESSAGE_NULL", bare_bluetooth_win32_request_null)
  V("REQUEST_MESSAGE_FAILED", bare_bluetooth_win32_request_failed)
  V("REQUEST_MESSAGE_ENDED", bare_bluetooth_win32_request_ended)
  V("REQUEST_MESSAGE_CLIENTS_CHANGED", bare_bluetooth_win32_request_clients_changed)
  V("ADVERTISEMENT_STATUS_CREATED", GattServiceProviderAdvertisementStatus::Created)
  V("ADVERTISEMENT_STATUS_STOPPED", GattServiceProviderAdvertisementStatus::Stopped)
  V("ADVERTISEMENT_STATUS_STARTED", GattServiceProviderAdvertisementStatus::Started)
  V("ADVERTISEMENT_STATUS_ABORTED", GattServiceProviderAdvertisementStatus::Aborted)
  V("ADVERTISEMENT_STATUS_STARTED_WITHOUT_ALL_ADVERTISEMENT_DATA", GattServiceProviderAdvertisementStatus::StartedWithoutAllAdvertisementData)
  V("WATCHER_STATUS_CREATED", BluetoothLEAdvertisementWatcherStatus::Created)
  V("WATCHER_STATUS_STARTED", BluetoothLEAdvertisementWatcherStatus::Started)
  V("WATCHER_STATUS_STOPPING", BluetoothLEAdvertisementWatcherStatus::Stopping)
  V("WATCHER_STATUS_STOPPED", BluetoothLEAdvertisementWatcherStatus::Stopped)
  V("WATCHER_STATUS_ABORTED", BluetoothLEAdvertisementWatcherStatus::Aborted)
  V("SCANNING_MODE_PASSIVE", BluetoothLEScanningMode::Passive)
  V("SCANNING_MODE_ACTIVE", BluetoothLEScanningMode::Active)
  V("SCANNING_MODE_NONE", BluetoothLEScanningMode::None)
  V("ADDRESS_TYPE_PUBLIC", BluetoothAddressType::Public)
  V("ADDRESS_TYPE_RANDOM", BluetoothAddressType::Random)
  V("ADDRESS_TYPE_UNSPECIFIED", BluetoothAddressType::Unspecified)
  V("ADVERTISEMENT_TYPE_CONNECTABLE_UNDIRECTED", BluetoothLEAdvertisementType::ConnectableUndirected)
  V("ADVERTISEMENT_TYPE_CONNECTABLE_DIRECTED", BluetoothLEAdvertisementType::ConnectableDirected)
  V("ADVERTISEMENT_TYPE_SCANNABLE_UNDIRECTED", BluetoothLEAdvertisementType::ScannableUndirected)
  V("ADVERTISEMENT_TYPE_NON_CONNECTABLE_UNDIRECTED", BluetoothLEAdvertisementType::NonConnectableUndirected)
  V("ADVERTISEMENT_TYPE_SCAN_RESPONSE", BluetoothLEAdvertisementType::ScanResponse)
  V("ADVERTISEMENT_TYPE_EXTENDED", BluetoothLEAdvertisementType::Extended)
  V("ADVERTISEMENT_FLAGS_NONE", BluetoothLEAdvertisementFlags::None)
  V("ADVERTISEMENT_FLAGS_LIMITED_DISCOVERABLE_MODE", BluetoothLEAdvertisementFlags::LimitedDiscoverableMode)
  V("ADVERTISEMENT_FLAGS_GENERAL_DISCOVERABLE_MODE", BluetoothLEAdvertisementFlags::GeneralDiscoverableMode)
  V("ADVERTISEMENT_FLAGS_CLASSIC_NOT_SUPPORTED", BluetoothLEAdvertisementFlags::ClassicNotSupported)
  V("ADVERTISEMENT_FLAGS_DUAL_MODE_CONTROLLER_CAPABLE", BluetoothLEAdvertisementFlags::DualModeControllerCapable)
  V("ADVERTISEMENT_FLAGS_DUAL_MODE_HOST_CAPABLE", BluetoothLEAdvertisementFlags::DualModeHostCapable)
  try {
    V("ADVERTISEMENT_DATA_TYPE_FLAGS", BluetoothLEAdvertisementDataTypes::Flags())
    V("ADVERTISEMENT_DATA_TYPE_INCOMPLETE_SERVICE_16BIT_UUIDS", BluetoothLEAdvertisementDataTypes::IncompleteService16BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_COMPLETE_SERVICE_16BIT_UUIDS", BluetoothLEAdvertisementDataTypes::CompleteService16BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_INCOMPLETE_SERVICE_32BIT_UUIDS", BluetoothLEAdvertisementDataTypes::IncompleteService32BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_COMPLETE_SERVICE_32BIT_UUIDS", BluetoothLEAdvertisementDataTypes::CompleteService32BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_INCOMPLETE_SERVICE_128BIT_UUIDS", BluetoothLEAdvertisementDataTypes::IncompleteService128BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_COMPLETE_SERVICE_128BIT_UUIDS", BluetoothLEAdvertisementDataTypes::CompleteService128BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_SHORTENED_LOCAL_NAME", BluetoothLEAdvertisementDataTypes::ShortenedLocalName())
    V("ADVERTISEMENT_DATA_TYPE_COMPLETE_LOCAL_NAME", BluetoothLEAdvertisementDataTypes::CompleteLocalName())
    V("ADVERTISEMENT_DATA_TYPE_TX_POWER_LEVEL", BluetoothLEAdvertisementDataTypes::TxPowerLevel())
    V("ADVERTISEMENT_DATA_TYPE_PERIPHERAL_CONNECTION_INTERVAL_RANGE", BluetoothLEAdvertisementDataTypes::PeripheralConnectionIntervalRange())
    V("ADVERTISEMENT_DATA_TYPE_SERVICE_SOLICITATION_16BIT_UUIDS", BluetoothLEAdvertisementDataTypes::ServiceSolicitation16BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_SERVICE_SOLICITATION_32BIT_UUIDS", BluetoothLEAdvertisementDataTypes::ServiceSolicitation32BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_SERVICE_SOLICITATION_128BIT_UUIDS", BluetoothLEAdvertisementDataTypes::ServiceSolicitation128BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_SERVICE_DATA_16BIT_UUIDS", BluetoothLEAdvertisementDataTypes::ServiceData16BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_SERVICE_DATA_32BIT_UUIDS", BluetoothLEAdvertisementDataTypes::ServiceData32BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_SERVICE_DATA_128BIT_UUIDS", BluetoothLEAdvertisementDataTypes::ServiceData128BitUuids())
    V("ADVERTISEMENT_DATA_TYPE_PUBLIC_TARGET_ADDRESS", BluetoothLEAdvertisementDataTypes::PublicTargetAddress())
    V("ADVERTISEMENT_DATA_TYPE_RANDOM_TARGET_ADDRESS", BluetoothLEAdvertisementDataTypes::RandomTargetAddress())
    V("ADVERTISEMENT_DATA_TYPE_APPEARANCE", BluetoothLEAdvertisementDataTypes::Appearance())
    V("ADVERTISEMENT_DATA_TYPE_ADVERTISING_INTERVAL", BluetoothLEAdvertisementDataTypes::AdvertisingInterval())
    V("ADVERTISEMENT_DATA_TYPE_MANUFACTURER_SPECIFIC_DATA", BluetoothLEAdvertisementDataTypes::ManufacturerSpecificData())
    V("GATT_PROTOCOL_ERROR_INVALID_HANDLE", GattProtocolError::InvalidHandle())
    V("GATT_PROTOCOL_ERROR_READ_NOT_PERMITTED", GattProtocolError::ReadNotPermitted())
    V("GATT_PROTOCOL_ERROR_WRITE_NOT_PERMITTED", GattProtocolError::WriteNotPermitted())
    V("GATT_PROTOCOL_ERROR_INVALID_PDU", GattProtocolError::InvalidPdu())
    V("GATT_PROTOCOL_ERROR_INSUFFICIENT_AUTHENTICATION", GattProtocolError::InsufficientAuthentication())
    V("GATT_PROTOCOL_ERROR_REQUEST_NOT_SUPPORTED", GattProtocolError::RequestNotSupported())
    V("GATT_PROTOCOL_ERROR_INVALID_OFFSET", GattProtocolError::InvalidOffset())
    V("GATT_PROTOCOL_ERROR_INSUFFICIENT_AUTHORIZATION", GattProtocolError::InsufficientAuthorization())
    V("GATT_PROTOCOL_ERROR_PREPARE_QUEUE_FULL", GattProtocolError::PrepareQueueFull())
    V("GATT_PROTOCOL_ERROR_ATTRIBUTE_NOT_FOUND", GattProtocolError::AttributeNotFound())
    V("GATT_PROTOCOL_ERROR_ATTRIBUTE_NOT_LONG", GattProtocolError::AttributeNotLong())
    V("GATT_PROTOCOL_ERROR_INSUFFICIENT_ENCRYPTION_KEY_SIZE", GattProtocolError::InsufficientEncryptionKeySize())
    V("GATT_PROTOCOL_ERROR_INVALID_ATTRIBUTE_VALUE_LENGTH", GattProtocolError::InvalidAttributeValueLength())
    V("GATT_PROTOCOL_ERROR_UNLIKELY_ERROR", GattProtocolError::UnlikelyError())
    V("GATT_PROTOCOL_ERROR_INSUFFICIENT_ENCRYPTION", GattProtocolError::InsufficientEncryption())
    V("GATT_PROTOCOL_ERROR_UNSUPPORTED_GROUP_TYPE", GattProtocolError::UnsupportedGroupType())
    V("GATT_PROTOCOL_ERROR_INSUFFICIENT_RESOURCES", GattProtocolError::InsufficientResources())
  } catch (winrt::hresult_error const &error) {
    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return nullptr;
  }
#undef V

  return exports;
}

BARE_MODULE(bare_bluetooth_win32, bare_bluetooth_win32_exports)
