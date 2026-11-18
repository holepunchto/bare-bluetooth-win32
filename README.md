> [!IMPORTANT]
> This module is experimental. The API is subject to change and may break at any time.

# bare-bluetooth-win32

WinRT bindings for Bare. Exposes the Windows Bluetooth LE APIs from `Windows.Devices.Bluetooth`, one to one, for use by `bare-bluetooth`.

```
npm i bare-bluetooth-win32
```

## Status

`BluetoothAdapter`, `Radio`, `BluetoothLEDevice`, `GattDeviceService`, `GattDeviceServicesResult`, `GattCharacteristic`, `GattCharacteristicsResult`, `GattReadResult`, `GattWriteResult`, `BluetoothDeviceId`, `GattSession`, `BluetoothLEAdvertisementWatcher`, `BluetoothLEAdvertisementFilter` and `BluetoothLEAdvertisement`.

## Device

```js
const { BluetoothLEDevice } = require('bare-bluetooth-win32')

const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address) // null if Windows doesn't know it
device.on('connectionStatusChanged', () => console.log(device.connectionStatus))
device.destroy()
```

- Creating a device doesn't connect to it: Windows brings the link up with the first GATT operation.
- Windows may find a device in its cache while the peripheral is absent.
- `name` is the advertised name until Windows has connected, then the device's own.
- A `connectionStatusChanged` listener keeps the process alive until it is removed or the device is destroyed.
- Destroy a device when done with it; its getters throw afterwards.

## GATT services

```js
const { constants } = require('bare-bluetooth-win32')

const result = await device.getGattServicesAsync(constants.cacheMode.UNCACHED) // or getGattServicesForUuidAsync(uuid)
if (result.status === constants.gattCommunicationStatus.SUCCESS) {
  for (const service of result.services) console.log(service.uuid, service.attributeHandle)
}
```

- The result is a `GattDeviceServicesResult` read once when the call completes: `status`, `protocolError` (a number, or `undefined` when nothing was refused) and `services` (a frozen array). A status other than `SUCCESS` resolves; only a failed call rejects.
- Discovery is a GATT operation and may bring the link up. `service.destroy()` closes the WinRT service and releases it; it doesn't control the link.
- Separate discoveries may return the same WinRT service: destroying one can close it for a result from another discovery. GATT operations on that one then fail with "The object has been closed"; its `uuid` and `attributeHandle` still read.

Measured on Windows 11 with an iPad as the peripheral: the link dropped about 9 s after the last GATT operation even with the device and its services open, and a discovery after `destroy()` returned a fresh working service.

## GATT characteristics

```js
const result = await service.getCharacteristicsAsync(constants.cacheMode.UNCACHED) // or getCharacteristicsForUuidAsync(uuid)
for (const characteristic of result.characteristics) {
  const canRead =
    (characteristic.characteristicProperties & constants.characteristicProperties.READ) !== 0
  console.log(characteristic.uuid, characteristic.attributeHandle, canRead)
}
```

- The result is a `GattCharacteristicsResult`, read once as the services result: `status`, `protocolError` and `characteristics` (a frozen array).
- `characteristicProperties` is WinRT's flags: test them against `constants.characteristicProperties`.
- WinRT's characteristic isn't closable: there's no `destroy()`. After its service is destroyed its getters still read.

```js
const read = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)
if (read.status === constants.gattCommunicationStatus.SUCCESS) console.log(read.value)

const write = await characteristic.writeValueWithResultAsync(
  new Uint8Array([1, 2, 3]),
  constants.writeOption.WRITE_WITHOUT_RESPONSE
)
if (write.protocolError === constants.gattProtocolError.WRITE_NOT_PERMITTED)
  console.log('not writable')
```

- `readValueAsync(cacheMode)` resolves to a `GattReadResult`: `status`, `value` (a `Uint8Array`, empty when nothing was read) and `protocolError`. `UNCACHED` reads from the peripheral; `CACHED`, or no cache mode, may answer with the last value Windows has for it, read or notified.
- `writeValueWithResultAsync(value, writeOption)` takes a `Uint8Array` and resolves to a `GattWriteResult`: `status` and `protocolError`. Without a write option the write went with response, measured on a characteristic that allows both. A write without response isn't acknowledged by the peripheral: `SUCCESS` means Windows sent it (measured: `SUCCESS` with an undefined `protocolError` where the peripheral refuses writes), and a read right after it may reach the peripheral first.
- A peripheral's refusal is a result, not a rejection: `status` is `PROTOCOL_ERROR` and `protocolError` the ATT error code, which `constants.gattProtocolError` names.
- After its service is destroyed, reads and writes reject with "The object has been closed".

## GATT session

```js
const { BluetoothDeviceId, GattSession, constants } = require('bare-bluetooth-win32')

const session = await GattSession.fromDeviceIdAsync(device.bluetoothDeviceId) // or BluetoothDeviceId.fromId(id)
session.on('sessionStatusChanged', ({ status, error }) => {
  console.log(status === constants.sessionStatus.ACTIVE, error) // error: constants.bluetoothError
})
session.on('maxPduSizeChanged', () => console.log(session.maxPduSize))
session.maintainConnection = true
```

- `fromDeviceIdAsync` resolves `null` when Windows has no session for the id. After `destroy()` the session's getters and setter throw.
- `device.bluetoothDeviceId` returns the same `BluetoothDeviceId` on every read, and so does `session.deviceId` (each its own object). An id stays valid after its device or session is destroyed; it has no `destroy()`.
- `maintainConnection` sets WinRT's property of that name: it asks Windows to keep the session's link, it doesn't connect. Session status and `maxPduSize` follow the link: a GATT operation (such as a discovery) brings it up.
- Each event keeps the process alive while it has listeners; remove them or `destroy()` the session when done.

Measured on Windows 11 with an iPad and a Windows 11 PC as peripherals: `maintainConnection = true` didn't bring the link up, and the link still dropped while it was set (after about 9 s idle with the iPad, about 20 s with the PC).

## Advertisement filter

`BluetoothLEAdvertisementFilter` and `BluetoothLEAdvertisement` are WinRT's classes. Windows drops every advertisement that doesn't match the watcher's filter before it reaches `'received'`.

```js
const {
  BluetoothLEAdvertisementWatcher,
  BluetoothLEAdvertisementFilter,
  constants
} = require('bare-bluetooth-win32')

const filter = new BluetoothLEAdvertisementFilter()

filter.advertisement.localName = 'LP' // names starting with 'LP'; '' (the default) = no name filter
filter.advertisement.manufacturerData = [{ companyId: 0x004c, data: new Uint8Array() }] // data excludes the company id
filter.bytePatterns = [
  {
    dataType: constants.advertisementDataType.MANUFACTURER_SPECIFIC_DATA,
    offset: 0, // into the section payload
    data: Uint8Array.of(0x4c, 0x00)
  }
]

const watcher = new BluetoothLEAdvertisementWatcher(filter)
```

- `watcher.advertisementFilter` is the filter the watcher holds, not a copy: changing it changes the watcher's filter. Windows reads the filter when a scan starts, so a change takes effect at the next `start()`.
- `flags` reads `0` when the advertisement has none; setting `0`, `null` or `undefined` clears them. A received advertisement's `transmitPowerLevelInDBm` is `undefined` when it carries none.
- Unlike WinRT, the lists (`serviceUuids`, `manufacturerData`, `dataSections`, `bytePatterns`) aren't live `IVector`s and their entries aren't WinRT objects: a list reads as a frozen array of frozen records, and you assign a new array to change it. WinRT's `BluetoothLEManufacturerData`, `BluetoothLEAdvertisementDataSection` and `BluetoothLEAdvertisementBytePattern` classes aren't exposed. `getManufacturerDataByCompanyId()` and `getSectionsByType()` return the matching entries.
- `'received'` delivers a plain snapshot of the advertisement, copied on Windows' thread, not a `BluetoothLEAdvertisement`.

Measured on Windows 11:

- Measured combinations are AND: several service UUIDs, several byte patterns, and a name together with flags. Other combinations weren't measured.
- The filter applies to each packet, not to the device. A device's name often comes in a scan response without its service UUIDs, so a UUID filter drops the name.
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

The device tests that need a connectable peripheral run when `BARE_BLUETOOTH_TEST_ADDRESS` holds its address in hex, and are skipped otherwise. The characteristic tests expect the peripheral to run the test GATT server (service `a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42`).

## License

Apache-2.0
