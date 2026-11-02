> [!IMPORTANT]
> This module is experimental. The API is subject to change and may break at any time.

# bare-bluetooth-win32

WinRT bindings for Bare. Exposes the Windows Bluetooth LE APIs from `Windows.Devices.Bluetooth`, one to one, for use by `bare-bluetooth`.

```
npm i bare-bluetooth-win32
```

## Status

`BluetoothAdapter`, `Radio` and `BluetoothLEAdvertisementWatcher`.

## Advertisement filter

`watcher.advertisementFilter` is WinRT's `AdvertisementFilter` as a plain object. Windows drops every advertisement that doesn't match before it reaches `'received'`.

```js
watcher.advertisementFilter = {
  advertisement: {
    localName: '', // '' = no name filter; otherwise matches names starting with it
    serviceUuids: [], // full 128-bit UUID strings
    flags: null,
    manufacturerData: [{ companyId: 0x004c, data: new Uint8Array() }], // data excludes the company id
    dataSections: [] // { dataType, data }, data is the section payload
  },
  bytePatterns: [{ dataType: 0xff, offset: 0, data: Uint8Array.of(0x4c, 0x00) }] // offset into the section payload
}
```

Measured on Windows 11:

- Measured combinations are AND: several service UUIDs, several byte patterns, and a name together with flags. Other combinations weren't measured.
- The filter applies to each packet, not to the device. A device's name often comes in a scan response without its service UUIDs, so a UUID filter drops the name.
- Assign it before `start()` or after `'stopped'`: assigning during a scan throws (Windows would keep the old filter until the next scan).
- Reading it returns a copy; missing parts in an assignment mean empty, and `{}` clears the filter.
- A byte pattern's offset plus its length must be at most 29; Windows checks it in `start()`, which then throws.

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
