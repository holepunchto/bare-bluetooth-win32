const test = require('brittle')
const env = require('bare-env')
const Thread = require('bare-thread')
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
  'a device with a listener and no destroy() lets its thread exit',
  { skip: address === null },
  async (t) => {
    const exited = new Int32Array(new SharedArrayBuffer(4))

    const thread = new Thread(require.resolve('./fixtures/device-without-destroy.js'), {
      data: exited.buffer
    })

    const deadline = Date.now() + 15000

    while (Atomics.load(exited, 0) === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }

    const exitedOnItsOwn = Atomics.load(exited, 0) === 1

    if (!exitedOnItsOwn) thread.terminate()

    thread.join()

    t.ok(exitedOnItsOwn, 'exited on its own')
  }
)
