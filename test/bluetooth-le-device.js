const test = require('brittle')
const env = require('bare-env')
const { spawn } = require('bare-subprocess')
const { BluetoothLEDevice, constants } = require('..')

const address = env.BARE_BLUETOOTH_TEST_ADDRESS
  ? BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  : null

test('BluetoothLEDevice cannot be constructed directly', (t) => {
  t.exception.all(() => new BluetoothLEDevice({}), /cannot be constructed directly/)
})

test('BluetoothLEDevice.fromBluetoothAddressAsync rejects invalid arguments', async (t) => {
  await t.exception.all(BluetoothLEDevice.fromBluetoothAddressAsync(1), TypeError)
  await t.exception.all(BluetoothLEDevice.fromBluetoothAddressAsync(-1n), RangeError)
  await t.exception.all(BluetoothLEDevice.fromBluetoothAddressAsync(2n ** 64n), RangeError)
  await t.exception.all(BluetoothLEDevice.fromBluetoothAddressAsync(1n, null), TypeError)
  await t.exception.all(BluetoothLEDevice.fromBluetoothAddressAsync(1n, 3), RangeError)
})

test(
  'BluetoothLEDevice from a peripheral, then destroyed',
  { skip: address === null },
  async (t) => {
    const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)

    t.ok(device instanceof BluetoothLEDevice, 'Windows knows the peripheral')
    t.is(device.bluetoothAddress, address)
    t.ok(Object.values(constants.addressType).includes(device.bluetoothAddressType))
    t.is(typeof device.deviceId, 'string')
    t.is(typeof device.name, 'string')
    t.ok(Object.values(BluetoothLEDevice.CONNECTION_STATUS).includes(device.connectionStatus))

    const onconnectionstatuschanged = () => {}

    // Subscribe, unsubscribe, subscribe again: native follows the listener count.
    device.on('connectionStatusChanged', onconnectionstatuschanged)
    device.off('connectionStatusChanged', onconnectionstatuschanged)
    device.on('connectionStatusChanged', onconnectionstatuschanged)

    device.destroy()
    device.destroy()

    t.is(device.listenerCount('connectionStatusChanged'), 0)
    t.exception(() => device.connectionStatus, /BluetoothLEDevice is destroyed/)
    t.exception(() => device.name, /BluetoothLEDevice is destroyed/)
  }
)

test(
  'a device with a listener and no destroy() lets the process exit',
  { skip: address === null },
  async (t) => {
    const child = spawn(Bare.argv[0], [require.resolve('./fixtures/device-without-destroy.js')], {
      stdio: 'inherit'
    })

    const timeout = setTimeout(() => child.kill(), 15000)

    const code = await new Promise((resolve) => child.on('exit', resolve))

    clearTimeout(timeout)

    t.is(code, 0, 'exited on its own')
  }
)
