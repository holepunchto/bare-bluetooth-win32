> [!IMPORTANT]
> This module is experimental. The API is subject to change and may break at any time.

# bare-bluetooth-win32

WinRT bindings for Bare. Exposes the Windows Bluetooth LE APIs from `Windows.Devices.Bluetooth`, one to one, for use by `bare-bluetooth`.

```
npm i bare-bluetooth-win32
```

## Status

`BluetoothAdapter`, `Radio` and `BluetoothLEAdvertisementWatcher`, with its `'received'` advertisement data in progress (#3).

## Building

Requires Windows 10 version 2004 (build 19041) or later, and Visual Studio with the C++ workload and the Windows SDK 10.0.19041.0 or later, which includes the C++/WinRT headers.

```console
npm i
bare-make generate
bare-make build
bare-make install
```

## Testing

```console
npm test
```

## License

Apache-2.0
