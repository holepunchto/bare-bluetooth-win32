const env = require('bare-env')
const { BluetoothLEDevice } = require('../..')

BluetoothLEDevice.fromBluetoothAddressAsync(BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)).then(
  (device) => {
    device.on('connectionStatusChanged', () => {})
  }
)
