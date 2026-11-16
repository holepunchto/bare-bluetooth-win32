const { test, hook } = require('brittle')
const env = require('bare-env')
const Thread = require('bare-thread')
const { BluetoothLEDevice, BluetoothDeviceId, GattSession, constants } = require('..')

const address = env.BARE_BLUETOOTH_TEST_ADDRESS
  ? BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  : null

function within(promise, ms) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms, null)
  })

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

test('BluetoothDeviceId cannot be constructed directly', (t) => {
  t.exception.all(() => new BluetoothDeviceId(), /cannot be constructed directly/)
})

test('GattSession cannot be constructed directly', (t) => {
  t.exception.all(() => new GattSession({}), /cannot be constructed directly/)
})

test('BluetoothDeviceId.fromId checks its argument', (t) => {
  t.exception.all(() => BluetoothDeviceId.fromId(7), TypeError)
  t.exception(() => BluetoothDeviceId.fromId('not a device id'), /\(0x80070057\)$/)
})

test('GattSession.fromDeviceIdAsync rejects anything but a BluetoothDeviceId', async (t) => {
  await t.exception.all(GattSession.fromDeviceIdAsync('BluetoothLE#BluetoothLE'), TypeError)
  await t.exception.all(GattSession.fromDeviceIdAsync({ _wrapper: {} }), TypeError)
})

let device = null

hook('setup', { skip: address === null }, async (t) => {
  device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)

  t.ok(device instanceof BluetoothLEDevice, 'Windows knows the peripheral')

  if (device === null) throw new Error('Windows does not know the peripheral address')
})

test('device.bluetoothDeviceId', { skip: address === null }, (t) => {
  const deviceId = device.bluetoothDeviceId

  t.ok(deviceId instanceof BluetoothDeviceId)
  t.is(device.bluetoothDeviceId, deviceId, 'the same id on every read')
  t.is(deviceId.id, device.deviceId)
  t.is(deviceId.isLowEnergyDevice, true)
  t.is(deviceId.isClassicDevice, false)
})

test('BluetoothDeviceId.fromId', { skip: address === null }, (t) => {
  const deviceId = BluetoothDeviceId.fromId(device.deviceId)

  t.ok(deviceId instanceof BluetoothDeviceId)
  t.is(deviceId.id, device.deviceId)
})

test(
  'GattSession.fromDeviceIdAsync returns a session for the device',
  { skip: address === null },
  async (t) => {
    const session = await GattSession.fromDeviceIdAsync(device.bluetoothDeviceId)
    t.teardown(() => session.destroy())

    t.ok(session instanceof GattSession)
    t.is(session.deviceId, session.deviceId, 'the same id on every read')
    t.is(session.deviceId.id, device.deviceId)
    t.is(typeof session.canMaintainConnection, 'boolean')
    t.is(session.maintainConnection, false)
    t.ok(Object.values(constants.sessionStatus).includes(session.sessionStatus))
    t.ok(session.maxPduSize >= 23, 'at least the BLE minimum of 23')
  }
)

test('session.maintainConnection getter and setter', { skip: address === null }, async (t) => {
  const session = await GattSession.fromDeviceIdAsync(BluetoothDeviceId.fromId(device.deviceId))
  t.teardown(() => session.destroy())

  session.maintainConnection = true
  t.is(session.maintainConnection, true)

  t.exception.all(() => {
    session.maintainConnection = 1
  }, TypeError)
  t.is(session.maintainConnection, true, 'a rejected value changes nothing')

  session.maintainConnection = false
  t.is(session.maintainConnection, false)
})

test('a discovery brings the session up', { skip: address === null }, async (t) => {
  t.plan(4)

  const { ACTIVE } = constants.sessionStatus

  const session = await GattSession.fromDeviceIdAsync(device.bluetoothDeviceId)
  t.teardown(() => session.destroy())

  const startedActive = session.sessionStatus === ACTIVE
  const startedPduSize = session.maxPduSize

  const active = new Promise((resolve) => {
    session.on('sessionStatusChanged', (event) => {
      if (event.status === ACTIVE) resolve(event)
    })
  })

  const pduSizeChanged = new Promise((resolve) => {
    session.on('maxPduSizeChanged', (...args) => resolve(args))
  })

  const { status, services } = await device.getGattServicesAsync(constants.cacheMode.UNCACHED)

  t.is(status, constants.gattCommunicationStatus.SUCCESS, 'the discovery reaches the peripheral')

  for (const service of services) service.destroy()

  t.alike(
    startedActive ? null : await within(active, 5000),
    startedActive ? null : { status: ACTIVE, error: constants.bluetoothError.SUCCESS },
    "'sessionStatusChanged' to active if the session came up"
  )

  t.is(session.sessionStatus, ACTIVE)

  const pduSizeIsNew = session.maxPduSize !== startedPduSize

  t.alike(
    pduSizeIsNew ? await within(pduSizeChanged, 5000) : null,
    pduSizeIsNew ? [] : null,
    "'maxPduSizeChanged' with no arguments if the size changed"
  )
})

test('a destroyed session throws, its id does not', { skip: address === null }, async (t) => {
  const session = await GattSession.fromDeviceIdAsync(device.bluetoothDeviceId)
  const deviceId = session.deviceId
  const noop = () => {}

  // Subscribe, unsubscribe, subscribe again on each channel, as the device's.
  session.on('sessionStatusChanged', noop)
  session.off('sessionStatusChanged', noop)
  session.on('sessionStatusChanged', noop)

  session.on('maxPduSizeChanged', noop)
  session.off('maxPduSizeChanged', noop)
  session.on('maxPduSizeChanged', noop)

  session.destroy()
  session.destroy()

  t.is(session.listenerCount('sessionStatusChanged'), 0)
  t.is(session.listenerCount('maxPduSizeChanged'), 0)
  t.exception(() => session.deviceId, /GattSession is destroyed/)
  t.exception(() => session.sessionStatus, /GattSession is destroyed/)
  t.exception(() => {
    session.maintainConnection = true
  }, /GattSession is destroyed/)
  t.is(deviceId.id, device.deviceId)

  const disposed = await GattSession.fromDeviceIdAsync(deviceId)

  disposed[Symbol.dispose]()

  t.exception(() => disposed.maxPduSize, /GattSession is destroyed/)
})

test(
  'removing the last listener of each event lets its thread exit',
  { skip: address === null },
  async (t) => {
    const exited = new Int32Array(new SharedArrayBuffer(4))

    const thread = new Thread(require.resolve('./fixtures/session-listeners-removed.js'), {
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

test('a destroyed device throws, its id does not', { skip: address === null }, (t) => {
  const deviceId = device.bluetoothDeviceId
  const id = device.deviceId

  device.destroy()

  t.exception(() => device.bluetoothDeviceId, /BluetoothLEDevice is destroyed/)
  t.is(deviceId.id, id)
})

hook('teardown', { skip: address === null }, () => {
  if (device) device.destroy()
})
