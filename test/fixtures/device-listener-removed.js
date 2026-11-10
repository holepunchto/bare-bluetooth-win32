const env = require('bare-env')
const { BluetoothLEDevice } = require('../..')

const exited = new Int32Array(Bare.Thread.self.data)

Bare.on('exit', () => Atomics.store(exited, 0, 1))

BluetoothLEDevice.fromBluetoothAddressAsync(BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)).then(
  (device) => {
    const onconnectionstatuschanged = () => {}

    device.on('connectionStatusChanged', onconnectionstatuschanged)
    device.off('connectionStatusChanged', onconnectionstatuschanged)
    globalThis.device = device // reachable: only the listener's removal may let the thread exit
  }
)
