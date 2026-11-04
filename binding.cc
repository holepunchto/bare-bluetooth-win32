#include <assert.h>
#include <bare.h>
#include <chrono>
#include <cstring>
#include <format>
#include <js.h>
#include <jstl.h>
#include <memory>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <tuple>
#include <utility>
#include <vector>
#include <winrt/windows.devices.bluetooth.advertisement.h>
#include <winrt/windows.devices.bluetooth.h>
#include <winrt/windows.devices.radios.h>
#include <winrt/windows.foundation.collections.h>
#include <winrt/windows.foundation.h>
#include <winrt/windows.storage.streams.h>

using namespace winrt::Windows::Devices::Bluetooth;
using namespace winrt::Windows::Devices::Bluetooth::Advertisement;
using namespace winrt::Windows::Devices::Radios;
using namespace winrt::Windows::Foundation;
using namespace winrt::Windows::Storage::Streams;

struct bare_bluetooth_win32_adapter_result_t {
  int32_t hresult = 0;
  std::string message;

  BluetoothAdapter adapter{nullptr};
  std::string device_id;
  uint64_t bluetooth_address = 0;
  bool is_low_energy_supported = false;
  bool is_central_role_supported = false;
  bool is_peripheral_role_supported = false;
};

struct bare_bluetooth_win32_adapter_request_t {
  js_threadsafe_function_t *tsfn;
  js_deferred_teardown_t *teardown;
  IAsyncOperation<BluetoothAdapter> operation{nullptr};
  bool exiting = false;
};

static std::string
bare_bluetooth_win32__error_message(winrt::hresult_error const &error) {
  return std::format("{} (0x{:08X})", winrt::to_string(error.message()), uint32_t(error.code().value));
}

static std::string
bare_bluetooth_win32__uuid_to_string(winrt::guid const &uuid) {
  auto string = winrt::to_string(winrt::to_hstring(uuid));

  string.pop_back();
  string.erase(0, 1);

  return string;
}

static Buffer
bare_bluetooth_win32__buffer(std::span<uint8_t> bytes) {
  if (bytes.size() > UINT32_MAX) throw std::length_error("Byte array larger than 4 GiB");

  Buffer buffer(uint32_t(bytes.size()));
  buffer.Length(uint32_t(bytes.size()));
  if (!bytes.empty()) std::memcpy(buffer.data(), bytes.data(), bytes.size());

  return buffer;
}

struct bare_bluetooth_win32_adapter_t {
  BluetoothAdapter winrt_adapter;
};

static void
bare_bluetooth_win32_adapter__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_adapter_t *adapter) {
  delete adapter;
}

static js_object_t
bare_bluetooth_win32_adapter__to_js(js_env_t *env, bare_bluetooth_win32_adapter_result_t *result) {
  int err;

  js_object_t adapter;

  if (!result->adapter) {
    err = js_get_null(env, adapter);
    assert(err == 0);

    return adapter;
  }

  err = js_create_object(
    env,
    adapter,
    js_property_t("deviceId", result->device_id.c_str()),
    js_property_t("bluetoothAddress", js_biguint64_t(result->bluetooth_address)),
    js_property_t("isLowEnergySupported", result->is_low_energy_supported),
    js_property_t("isCentralRoleSupported", result->is_central_role_supported),
    js_property_t("isPeripheralRoleSupported", result->is_peripheral_role_supported)
  );
  assert(err == 0);

  js_external_t<bare_bluetooth_win32_adapter_t> adapter_wrapper;
  err = js_create_external<bare_bluetooth_win32_adapter__on_wrapper_finalize>(env, new bare_bluetooth_win32_adapter_t{result->adapter}, adapter_wrapper);
  assert(err == 0);

  err = js_set_property(env, adapter, "wrapper", adapter_wrapper);
  assert(err == 0);

  return adapter;
}

static void
bare_bluetooth_win32_adapter__on_result(js_env_t *env, js_function_t<void, js_object_t, js_object_t> callback, bare_bluetooth_win32_adapter_request_t *request, bare_bluetooth_win32_adapter_result_t *result) {
  int err;

  if (request->exiting) {
    delete result;
    return;
  }

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_object_t error;
  js_object_t adapter;

  if (result->hresult != 0) {
    err = js_create_error(env, result->message.c_str(), error);
    assert(err == 0);

    err = js_get_null(env, adapter);
    assert(err == 0);
  } else {
    err = js_get_null(env, error);
    assert(err == 0);

    adapter = bare_bluetooth_win32_adapter__to_js(env, result);
  }

  delete result;

  err = js_call_function(env, callback, error, adapter);
  assert(err == 0);

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_adapter__on_finalize(js_env_t *, bare_bluetooth_win32_adapter_request_t *request) {
  int err = js_finish_teardown_callback(request->teardown);
  assert(err == 0);

  delete request;
}

static void
bare_bluetooth_win32_adapter__on_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_adapter_request_t *request) {
  request->exiting = true;
  request->operation.Cancel();
}

static void
bare_bluetooth_win32_adapter__on_completed(bare_bluetooth_win32_adapter_request_t *request, IAsyncOperation<BluetoothAdapter> const &operation) {
  int err;

  auto *result = new bare_bluetooth_win32_adapter_result_t();

  try {
    BluetoothAdapter adapter = operation.GetResults();

    if (adapter) {
      result->adapter = adapter;
      result->device_id = winrt::to_string(adapter.DeviceId());
      result->bluetooth_address = adapter.BluetoothAddress();
      result->is_low_energy_supported = adapter.IsLowEnergySupported();
      result->is_central_role_supported = adapter.IsCentralRoleSupported();
      result->is_peripheral_role_supported = adapter.IsPeripheralRoleSupported();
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

static void
bare_bluetooth_win32_adapter_get_default(js_env_t *env, js_receiver_t, js_function_t<void, js_object_t, js_object_t> callback) {
  int err;

  auto *request = new bare_bluetooth_win32_adapter_request_t();

  try {
    request->operation = BluetoothAdapter::GetDefaultAsync();
  } catch (winrt::hresult_error const &error) {
    delete request;

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return;
  }

  err = js_create_threadsafe_function<bare_bluetooth_win32_adapter__on_result, bare_bluetooth_win32_adapter__on_finalize, bare_bluetooth_win32_adapter_request_t, bare_bluetooth_win32_adapter_result_t>(env, callback, 0, 1, request, request->tsfn);
  assert(err == 0);

  err = js_add_teardown_callback<bare_bluetooth_win32_adapter__on_teardown>(env, request, request->teardown);
  assert(err == 0);

  try {
    request->operation.Completed([request](IAsyncOperation<BluetoothAdapter> const &operation, AsyncStatus) {
      bare_bluetooth_win32_adapter__on_completed(request, operation);
    });
  } catch (winrt::hresult_error const &error) {
    err = js_release_threadsafe_function(request->tsfn);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

struct bare_bluetooth_win32_radio_result_t {
  int32_t hresult = 0;
  std::string message;

  Radio radio{nullptr};
};

struct bare_bluetooth_win32_radio_request_t {
  js_threadsafe_function_t *tsfn;
  js_deferred_teardown_t *teardown;
  IAsyncOperation<Radio> operation{nullptr};
  bool exiting = false;
};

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
bare_bluetooth_win32_radio__to_js(js_env_t *env, bare_bluetooth_win32_radio_result_t *result) {
  int err;

  js_object_t radio;

  if (!result->radio) {
    err = js_get_null(env, radio);
    assert(err == 0);

    return radio;
  }

  err = js_create_object(env, radio);
  assert(err == 0);

  js_external_t<bare_bluetooth_win32_radio_t> radio_wrapper;
  err = js_create_external<bare_bluetooth_win32_radio__on_wrapper_finalize>(env, new bare_bluetooth_win32_radio_t{result->radio}, radio_wrapper);
  assert(err == 0);

  err = js_set_property(env, radio, "wrapper", radio_wrapper);
  assert(err == 0);

  return radio;
}

static void
bare_bluetooth_win32_radio__on_result(js_env_t *env, js_function_t<void, js_object_t, js_object_t> callback, bare_bluetooth_win32_radio_request_t *request, bare_bluetooth_win32_radio_result_t *result) {
  int err;

  if (request->exiting) {
    delete result;
    return;
  }

  js_handle_scope_t *scope;
  err = js_open_handle_scope(env, &scope);
  assert(err == 0);

  js_object_t error;
  js_object_t radio;

  if (result->hresult != 0) {
    err = js_create_error(env, result->message.c_str(), error);
    assert(err == 0);

    err = js_get_null(env, radio);
    assert(err == 0);
  } else {
    err = js_get_null(env, error);
    assert(err == 0);

    radio = bare_bluetooth_win32_radio__to_js(env, result);
  }

  delete result;

  err = js_call_function(env, callback, error, radio);
  assert(err == 0);

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_radio__on_finalize(js_env_t *, bare_bluetooth_win32_radio_request_t *request) {
  int err = js_finish_teardown_callback(request->teardown);
  assert(err == 0);

  delete request;
}

static void
bare_bluetooth_win32_radio__on_teardown(js_deferred_teardown_t *, bare_bluetooth_win32_radio_request_t *request) {
  request->exiting = true;
  request->operation.Cancel();
}

static void
bare_bluetooth_win32_radio__on_completed(bare_bluetooth_win32_radio_request_t *request, IAsyncOperation<Radio> const &operation) {
  int err;

  auto *result = new bare_bluetooth_win32_radio_result_t();

  try {
    result->radio = operation.GetResults();
  } catch (winrt::hresult_error const &error) {
    result->hresult = error.code().value;
    result->message = bare_bluetooth_win32__error_message(error);
  }

  err = js_call_threadsafe_function(request->tsfn, result, js_threadsafe_function_blocking);
  if (err < 0) delete result;

  err = js_release_threadsafe_function(request->tsfn);
  assert(err == 0);
}

static void
bare_bluetooth_win32_adapter_get_radio(js_env_t *env, js_receiver_t, bare_bluetooth_win32_adapter_t *adapter, js_function_t<void, js_object_t, js_object_t> callback) {
  int err;

  auto *request = new bare_bluetooth_win32_radio_request_t();

  try {
    request->operation = adapter->winrt_adapter.GetRadioAsync();
  } catch (winrt::hresult_error const &error) {
    delete request;

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);

    return;
  }

  err = js_create_threadsafe_function<bare_bluetooth_win32_radio__on_result, bare_bluetooth_win32_radio__on_finalize, bare_bluetooth_win32_radio_request_t, bare_bluetooth_win32_radio_result_t>(env, callback, 0, 1, request, request->tsfn);
  assert(err == 0);

  err = js_add_teardown_callback<bare_bluetooth_win32_radio__on_teardown>(env, request, request->teardown);
  assert(err == 0);

  try {
    request->operation.Completed([request](IAsyncOperation<Radio> const &operation, AsyncStatus) {
      bare_bluetooth_win32_radio__on_completed(request, operation);
    });
  } catch (winrt::hresult_error const &error) {
    err = js_release_threadsafe_function(request->tsfn);
    assert(err == 0);

    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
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
  BluetoothLEAdvertisement winrt_advertisement;
};

static void
bare_bluetooth_win32_advertisement__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_advertisement_t *advertisement) {
  delete advertisement;
}

struct bare_bluetooth_win32_filter_t {
  BluetoothLEAdvertisementFilter winrt_filter;
};

static void
bare_bluetooth_win32_filter__on_wrapper_finalize(js_env_t *, bare_bluetooth_win32_filter_t *filter) {
  delete filter;
}

[[noreturn]] static void
bare_bluetooth_win32__throw(js_env_t *env, winrt::hresult_error const &error) {
  int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
  assert(err == 0);

  throw js_pending_exception;
}

static js_handle_t
bare_bluetooth_win32_advertisement_init(js_env_t *env, js_receiver_t) {
  int err;

  js_external_t<bare_bluetooth_win32_advertisement_t> wrapper;

  try {
    err = js_create_external<bare_bluetooth_win32_advertisement__on_wrapper_finalize>(env, new bare_bluetooth_win32_advertisement_t{BluetoothLEAdvertisement()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static std::string
bare_bluetooth_win32_advertisement_local_name(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  try {
    return winrt::to_string(advertisement->winrt_advertisement.LocalName());
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return {};
}

static void
bare_bluetooth_win32_advertisement_set_local_name(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, std::string local_name) {
  try {
    advertisement->winrt_advertisement.LocalName(winrt::to_hstring(local_name));
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static js_handle_t
bare_bluetooth_win32_advertisement_flags(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  int err;

  js_value_t *result = nullptr;

  try {
    auto flags = advertisement->winrt_advertisement.Flags();

    if (flags) err = js_create_uint32(env, uint32_t(flags.Value()), &result);
    else err = js_get_null(env, &result);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return js_handle_t(result);
}

static void
bare_bluetooth_win32_advertisement_set_flags(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, js_handle_t flags) {
  int err;

  bool is_null;
  err = js_is_null(env, static_cast<js_value_t *>(flags), &is_null);
  assert(err == 0);

  uint32_t value = 0;
  if (!is_null) {
    err = js_get_value_uint32(env, static_cast<js_value_t *>(flags), &value);
    assert(err == 0);
  }

  try {
    if (!is_null) advertisement->winrt_advertisement.Flags(BluetoothLEAdvertisementFlags(value));
    else advertisement->winrt_advertisement.Flags(nullptr);
  } catch (winrt::hresult_error const &error) {
    err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<std::string>
bare_bluetooth_win32_advertisement_service_uuids(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  std::vector<std::string> result;

  try {
    for (auto const &uuid : advertisement->winrt_advertisement.ServiceUuids()) {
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

    advertisement->winrt_advertisement.ServiceUuids().ReplaceAll(uuids);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_advertisement_manufacturer_data(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  std::vector<js_object_t> result;

  try {
    for (auto const &entry : advertisement->winrt_advertisement.ManufacturerData()) {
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

    advertisement->winrt_advertisement.ManufacturerData().ReplaceAll(entries);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_advertisement_data_sections(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement) {
  std::vector<js_object_t> result;

  try {
    for (auto const &section : advertisement->winrt_advertisement.DataSections()) {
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

    advertisement->winrt_advertisement.DataSections().ReplaceAll(sections);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_advertisement_get_manufacturer_data_by_company_id(js_env_t *env, js_receiver_t, bare_bluetooth_win32_advertisement_t *advertisement, uint32_t company_id) {
  std::vector<js_object_t> result;

  try {
    for (auto const &entry : advertisement->winrt_advertisement.GetManufacturerDataByCompanyId(uint16_t(company_id))) {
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
    for (auto const &section : advertisement->winrt_advertisement.GetSectionsByType(uint8_t(data_type))) {
      result.push_back(bare_bluetooth_win32__data_section(env, section));
    }
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return result;
}

static js_handle_t
bare_bluetooth_win32_filter_init(js_env_t *env, js_receiver_t) {
  int err;

  js_external_t<bare_bluetooth_win32_filter_t> wrapper;

  try {
    err = js_create_external<bare_bluetooth_win32_filter__on_wrapper_finalize>(env, new bare_bluetooth_win32_filter_t{BluetoothLEAdvertisementFilter()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static js_handle_t
bare_bluetooth_win32_filter_advertisement(js_env_t *env, js_receiver_t, bare_bluetooth_win32_filter_t *filter) {
  int err;

  js_external_t<bare_bluetooth_win32_advertisement_t> wrapper;

  try {
    err = js_create_external<bare_bluetooth_win32_advertisement__on_wrapper_finalize>(env, new bare_bluetooth_win32_advertisement_t{filter->winrt_filter.Advertisement()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static void
bare_bluetooth_win32_filter_set_advertisement(js_env_t *env, js_receiver_t, bare_bluetooth_win32_filter_t *filter, bare_bluetooth_win32_advertisement_t *advertisement) {
  try {
    filter->winrt_filter.Advertisement(advertisement->winrt_advertisement);
  } catch (winrt::hresult_error const &error) {
    int err = js_throw_error(env, nullptr, bare_bluetooth_win32__error_message(error).c_str());
    assert(err == 0);
  }
}

static std::vector<js_object_t>
bare_bluetooth_win32_filter_byte_patterns(js_env_t *env, js_receiver_t, bare_bluetooth_win32_filter_t *filter) {
  std::vector<js_object_t> result;

  try {
    for (auto const &pattern : filter->winrt_filter.BytePatterns()) {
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

    filter->winrt_filter.BytePatterns().ReplaceAll(patterns);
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
    js_value_t *flags;
    if (event->flags) err = js_create_int32(env, *event->flags, &flags);
    else err = js_get_null(env, &flags);
    assert(err == 0);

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
      js_property_t("flags", js_handle_t(flags)),
      js_property_t("dataSections", std::move(data_sections))
    );
    assert(err == 0);

    js_value_t *transmit_power_level_in_dbm;
    if (event->transmit_power_level_in_dbm) err = js_create_int32(env, *event->transmit_power_level_in_dbm, &transmit_power_level_in_dbm);
    else err = js_get_null(env, &transmit_power_level_in_dbm);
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
      js_property_t("transmitPowerLevelInDBm", js_handle_t(transmit_power_level_in_dbm)),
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

static js_handle_t
bare_bluetooth_win32_watcher_init(js_env_t *env, js_receiver_t, js_object_t ctx, js_function_t<void, js_receiver_t, js_object_t> on_received, js_function_t<void, js_receiver_t, int32_t> on_stopped, std::optional<bare_bluetooth_win32_filter_t *> filter) {
  int err;

  js_external_t<bare_bluetooth_win32_watcher_t> wrapper;

  BluetoothLEAdvertisementWatcher winrt_watcher{nullptr};

  try {
    if (filter) winrt_watcher = BluetoothLEAdvertisementWatcher((*filter)->winrt_filter);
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
      auto *event = new bare_bluetooth_win32_watcher_stopped_t{int32_t(args.Error())};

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

static js_handle_t
bare_bluetooth_win32_watcher_advertisement_filter(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher) {
  int err;

  js_external_t<bare_bluetooth_win32_filter_t> wrapper;

  try {
    err = js_create_external<bare_bluetooth_win32_filter__on_wrapper_finalize>(env, new bare_bluetooth_win32_filter_t{watcher->winrt_watcher.AdvertisementFilter()}, wrapper);
    assert(err == 0);
  } catch (winrt::hresult_error const &error) {
    bare_bluetooth_win32__throw(env, error);
  }

  return wrapper;
}

static void
bare_bluetooth_win32_watcher_set_advertisement_filter(js_env_t *env, js_receiver_t, bare_bluetooth_win32_watcher_t *watcher, bare_bluetooth_win32_filter_t *filter) {
  try {
    watcher->winrt_watcher.AdvertisementFilter(filter->winrt_filter);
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
  V("watcherInit", bare_bluetooth_win32_watcher_init)
  V("watcherStart", bare_bluetooth_win32_watcher_start)
  V("watcherStop", bare_bluetooth_win32_watcher_stop)
  V("watcherStatus", bare_bluetooth_win32_watcher_status)
  V("watcherScanningMode", bare_bluetooth_win32_watcher_scanning_mode)
  V("watcherSetScanningMode", bare_bluetooth_win32_watcher_set_scanning_mode)
  V("watcherAdvertisementFilter", bare_bluetooth_win32_watcher_advertisement_filter)
  V("watcherSetAdvertisementFilter", bare_bluetooth_win32_watcher_set_advertisement_filter)
  V("watcherDestroy", bare_bluetooth_win32_watcher_destroy)
  V("advertisementInit", bare_bluetooth_win32_advertisement_init)
  V("advertisementLocalName", bare_bluetooth_win32_advertisement_local_name)
  V("advertisementSetLocalName", bare_bluetooth_win32_advertisement_set_local_name)
  V("advertisementFlags", bare_bluetooth_win32_advertisement_flags)
  V("advertisementSetFlags", bare_bluetooth_win32_advertisement_set_flags)
  V("advertisementServiceUuids", bare_bluetooth_win32_advertisement_service_uuids)
  V("advertisementSetServiceUuids", bare_bluetooth_win32_advertisement_set_service_uuids)
  V("advertisementManufacturerData", bare_bluetooth_win32_advertisement_manufacturer_data)
  V("advertisementSetManufacturerData", bare_bluetooth_win32_advertisement_set_manufacturer_data)
  V("advertisementDataSections", bare_bluetooth_win32_advertisement_data_sections)
  V("advertisementSetDataSections", bare_bluetooth_win32_advertisement_set_data_sections)
  V("advertisementGetManufacturerDataByCompanyId", bare_bluetooth_win32_advertisement_get_manufacturer_data_by_company_id)
  V("advertisementGetSectionsByType", bare_bluetooth_win32_advertisement_get_sections_by_type)
  V("filterInit", bare_bluetooth_win32_filter_init)
  V("filterAdvertisement", bare_bluetooth_win32_filter_advertisement)
  V("filterSetAdvertisement", bare_bluetooth_win32_filter_set_advertisement)
  V("filterBytePatterns", bare_bluetooth_win32_filter_byte_patterns)
  V("filterSetBytePatterns", bare_bluetooth_win32_filter_set_byte_patterns)
#undef V

#define V(name, n) \
  err = js_set_property(env, exports, name, int32_t(n)); \
  assert(err == 0);

  V("RADIO_STATE_UNKNOWN", RadioState::Unknown)
  V("RADIO_STATE_ON", RadioState::On)
  V("RADIO_STATE_OFF", RadioState::Off)
  V("RADIO_STATE_DISABLED", RadioState::Disabled)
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
#undef V

  return exports;
}

BARE_MODULE(bare_bluetooth_win32, bare_bluetooth_win32_exports)
