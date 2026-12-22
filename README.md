> [!IMPORTANT]
> This module is experimental. The API is subject to change and may break at any time.

# bare-bluetooth-win32

WinRT bindings for Bare. Exposes the Windows Bluetooth LE APIs from `Windows.Devices.Bluetooth`, one to one, for use by `bare-bluetooth`.

```
npm i bare-bluetooth-win32
```

## Usage

```js
const {
  BluetoothLEAdvertisementFilter,
  BluetoothLEAdvertisementWatcher,
  BluetoothLEDevice,
  constants
} = require('bare-bluetooth-win32')

const SERVICE_UUID = '0000180d-0000-1000-8000-00805f9b34fb'

const filter = new BluetoothLEAdvertisementFilter()
filter.advertisement.serviceUuids = [SERVICE_UUID]

const watcher = new BluetoothLEAdvertisementWatcher(filter)

watcher.on('received', async (advertisementReceived) => {
  watcher.destroy()

  const device = await BluetoothLEDevice.fromBluetoothAddressAsync(
    advertisementReceived.bluetoothAddress
  )
  if (device === null) return

  const { status, services } = await device.getGattServicesForUuidAsync(
    SERVICE_UUID,
    constants.cacheMode.UNCACHED
  )

  if (status === constants.gattCommunicationStatus.SUCCESS) {
    for (const service of services) {
      const { characteristics } = await service.getCharacteristicsAsync(
        constants.cacheMode.UNCACHED
      )

      for (const characteristic of characteristics) {
        if (characteristic.characteristicProperties & constants.characteristicProperties.READ) {
          const read = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)
          if (read.status === constants.gattCommunicationStatus.SUCCESS) {
            console.log(characteristic.uuid, read.value)
          }
        }
      }

      service.destroy()
    }
  }

  device.destroy()
})

watcher.start()
```

## API

See the [`bare-bluetooth-win32` reference](https://docs.pears.com/reference/bare/modules/bare-bluetooth-win32).

## Building

Requires Windows 10 version 2004 (build 19041) or later, and Visual Studio with the C++ workload and the Windows SDK 10.0.19041.0 or later, which includes the C++/WinRT headers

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

The device tests that need a connectable peripheral run when `BARE_BLUETOOTH_TEST_ADDRESS` holds its address in hex, and are skipped otherwise. The peripheral is a second Windows machine running the test peripheral. Both machines need a checkout of this repository, built as in Building above: the published package leaves the tests out. On the second machine:

```console
bare test/peer/peripheral.js
```

Windows changes the address it advertises from every few minutes; on the first machine, `bare test/peer/address.js` prints the current one, 12 hex digits. In `cmd.exe`, with the digits it printed:

```console
set BARE_BLUETOOTH_TEST_ADDRESS=a1b2c3d4e5f6
npm test
```

The two-machine suite tests this addon as a GATT server, with a client on a second Windows machine (both with a checkout, as above): reads, writes, refusals, a long write, held requests, notifications and indications, and a thread that exits with a request it holds. It isn't part of `npm test`. On the first machine:

```console
bare test/peer/server.js
```

and once it says it is advertising, on the second:

```console
bare test/peer/client.js
```

Both must pass.

The teardown tests start each kind of WinRT work on its own thread and exit Bare right away: the thread must exit on its own and the test process survive. For the cases that start an operation, the test also checks that JS hadn't seen it settle when Bare exited (it may have ended natively already); the two-machine suite holds a request through the exit. Only the adapter case runs without a radio; the others need one, and the remote cases the peripheral.

## License

Apache-2.0
