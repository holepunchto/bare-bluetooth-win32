#include <assert.h>
#include <bare.h>
#include <js.h>
#include <jstl.h>
#include <string>
#include <winrt/windows.devices.bluetooth.h>
#include <winrt/windows.foundation.h>

using namespace winrt::Windows::Devices::Bluetooth;
using namespace winrt::Windows::Foundation;

struct bare_bluetooth_win32_adapter_result_t {
  int32_t hresult = 0;
  std::string message;

  bool found = false;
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

class bare_bluetooth_win32_js_object_t {
public:
  bare_bluetooth_win32_js_object_t(js_env_t *env) : env_(env) {
    int err = js_create_object(env_, object_);
    assert(err == 0);
  }

  template <typename T>
  void
  set(const char *name, T value) {
    int err = js_set_property(env_, object_, name, value);
    assert(err == 0);
  }

  js_object_t
  object() const {
    return object_;
  }

  static js_object_t
  null(js_env_t *env) {
    js_object_t value;

    int err = js_get_null(env, value);
    assert(err == 0);

    return value;
  }

private:
  js_env_t *const env_;
  js_object_t object_;
};

static js_object_t
bare_bluetooth_win32_adapter__to_js(js_env_t *env, bare_bluetooth_win32_adapter_result_t *result) {
  if (!result->found) return bare_bluetooth_win32_js_object_t::null(env);

  bare_bluetooth_win32_js_object_t adapter(env);

  adapter.set("deviceId", result->device_id);
  adapter.set("bluetoothAddress", js_biguint64_t(result->bluetooth_address));
  adapter.set("isLowEnergySupported", result->is_low_energy_supported);
  adapter.set("isCentralRoleSupported", result->is_central_role_supported);
  adapter.set("isPeripheralRoleSupported", result->is_peripheral_role_supported);

  return adapter.object();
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
    err = js_create_error(env, result->hresult, result->message, error);
    assert(err == 0);

    adapter = bare_bluetooth_win32_js_object_t::null(env);
  } else {
    error = bare_bluetooth_win32_js_object_t::null(env);
    adapter = bare_bluetooth_win32_adapter__to_js(env, result);
  }

  delete result;

  js_call_function(env, callback, error, adapter);

  err = js_close_handle_scope(env, scope);
  assert(err == 0);
}

static void
bare_bluetooth_win32_adapter__on_finalize(js_env_t *, bare_bluetooth_win32_adapter_request_t *request) {
  int err = js_finish_deferred_teardown_callback(request->teardown);
  assert(err == 0);

  delete request;
}

static void
bare_bluetooth_win32_adapter__on_teardown(js_deferred_teardown_t *, void *data) {
  auto *request = static_cast<bare_bluetooth_win32_adapter_request_t *>(data);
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
      result->found = true;
      result->device_id = winrt::to_string(adapter.DeviceId());
      result->bluetooth_address = adapter.BluetoothAddress();
      result->is_low_energy_supported = adapter.IsLowEnergySupported();
      result->is_central_role_supported = adapter.IsCentralRoleSupported();
      result->is_peripheral_role_supported = adapter.IsPeripheralRoleSupported();
    }
  } catch (winrt::hresult_error const &error) {
    result->hresult = error.code().value;
    result->message = winrt::to_string(error.message());
  }

  err = js_call_threadsafe_function(request->tsfn, result, js_threadsafe_function_blocking);
  if (err < 0) delete result;

  err = js_release_threadsafe_function(request->tsfn, js_threadsafe_function_release);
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

    err = js_throw_error(env, nullptr, winrt::to_string(error.message()).c_str());
    assert(err == 0);

    return;
  }

  err = js_create_threadsafe_function<bare_bluetooth_win32_adapter__on_result, bare_bluetooth_win32_adapter__on_finalize, bare_bluetooth_win32_adapter_request_t, bare_bluetooth_win32_adapter_result_t>(env, callback, 0, 1, request, request->tsfn);
  assert(err == 0);

  err = js_add_deferred_teardown_callback(env, bare_bluetooth_win32_adapter__on_teardown, request, &request->teardown);
  assert(err == 0);

  request->operation.Completed([request](IAsyncOperation<BluetoothAdapter> const &operation, AsyncStatus) {
    bare_bluetooth_win32_adapter__on_completed(request, operation);
  });
}

static js_value_t *
bare_bluetooth_win32_exports(js_env_t *env, js_value_t *exports) {
  int err;
#define V(name, fn) \
  err = js_set_property<fn>(env, exports, name); \
  assert(err == 0);

  V("adapterGetDefault", bare_bluetooth_win32_adapter_get_default)
#undef V

  return exports;
}

BARE_MODULE(bare_bluetooth_win32, bare_bluetooth_win32_exports)
