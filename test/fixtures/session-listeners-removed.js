const env = require('bare-env')
const { BluetoothLEDevice, GattSession } = require('../..')

const exited = new Int32Array(Bare.Thread.self.data)

Bare.on('exit', () => Atomics.store(exited, 0, 1))

BluetoothLEDevice.fromBluetoothAddressAsync(BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)).then(
  async (device) => {
    const session = await GattSession.fromDeviceIdAsync(device.bluetoothDeviceId)

    device.destroy()

    const onsessionstatuschanged = () => {}
    const onmaxpdusizechanged = () => {}

    session.on('sessionStatusChanged', onsessionstatuschanged)
    session.on('maxPduSizeChanged', onmaxpdusizechanged)
    session.off('sessionStatusChanged', onsessionstatuschanged)
    session.off('maxPduSizeChanged', onmaxpdusizechanged)

    globalThis.session = session
  }
)
