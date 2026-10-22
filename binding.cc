#include <bare.h>
#include <js.h>
#include <winrt/base.h>

static js_value_t *
bare_bluetooth_win32_exports(js_env_t *env, js_value_t *exports) {
  return exports;
}

BARE_MODULE(bare_bluetooth_win32, bare_bluetooth_win32_exports)
