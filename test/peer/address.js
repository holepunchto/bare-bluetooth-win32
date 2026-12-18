// Prints the test peripheral's current address (12 hex digits) for BARE_BLUETOOTH_TEST_ADDRESS;
// Windows changes the address it advertises from every few minutes. Exits 1 if
// test/peer/peripheral.js isn't found within 30 s.
//   bare test/peer/address.js
const { BluetoothLEAdvertisementWatcher } = require('../..')

const SERVICE = 'a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const SCAN_MS = 30000

const watcher = new BluetoothLEAdvertisementWatcher()
watcher.advertisementFilter.advertisement.serviceUuids = [SERVICE]

const timer = setTimeout(() => {
  console.error('The test peripheral was not found; is test/peer/peripheral.js running?')
  watcher.destroy()
  Bare.exitCode = 1
}, SCAN_MS)

watcher.once('received', (received) => {
  clearTimeout(timer)
  console.log(received.bluetoothAddress.toString(16).padStart(12, '0'))
  watcher.destroy()
})

watcher.start()
