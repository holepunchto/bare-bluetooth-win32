const test = require('brittle')
const {
  BluetoothAdapter,
  Radio,
  BluetoothLEAdvertisementWatcher,
  BluetoothAddressType,
  BluetoothLEAdvertisementType,
  BluetoothLEAdvertisementFlags
} = require('.')

test('addon loads', (t) => {
  const binding = require('./binding')

  t.is(typeof binding, 'object')
})

test('package loads', (t) => {
  t.execution(() => require('.'))
})

test('BluetoothAdapter.getDefaultAsync', async (t) => {
  const adapter = await BluetoothAdapter.getDefaultAsync()

  if (adapter === null) {
    t.pass('no Bluetooth adapter on this machine')
    return
  }

  t.is(typeof adapter.deviceId, 'string')
  t.is(typeof adapter.bluetoothAddress, 'bigint')
  t.is(typeof adapter.isLowEnergySupported, 'boolean')
  t.is(typeof adapter.isCentralRoleSupported, 'boolean')
  t.is(typeof adapter.isPeripheralRoleSupported, 'boolean')
})

test('Radio and BluetoothAdapter cannot be constructed directly', (t) => {
  t.exception.all(() => new Radio({}), /cannot be constructed directly/)
  t.exception.all(() => new BluetoothAdapter({}), /cannot be constructed directly/)
})

test('BluetoothAdapter.getRadioAsync', async (t) => {
  const adapter = await BluetoothAdapter.getDefaultAsync()

  if (adapter === null) {
    t.pass('no Bluetooth adapter on this machine')
    return
  }

  const radio = await adapter.getRadioAsync()

  if (radio === null) {
    t.pass('no radio for this adapter')
    return
  }

  t.ok(radio instanceof Radio)
  t.ok(Object.values(Radio.STATE).includes(radio.state))
})

test('Radio stateChanged and destroy', async (t) => {
  const adapter = await BluetoothAdapter.getDefaultAsync()

  if (adapter === null) {
    t.pass('no Bluetooth adapter on this machine')
    return
  }

  const radio = await adapter.getRadioAsync()

  if (radio === null) {
    t.pass('no radio for this adapter')
    return
  }

  const onstatechanged = () => {}

  radio.on('stateChanged', onstatechanged)
  radio.off('stateChanged', onstatechanged)
  radio.on('stateChanged', onstatechanged)

  radio.destroy()
  radio.destroy()

  t.is(radio.listenerCount('stateChanged'), 0)
  t.ok(Object.values(Radio.STATE).includes(radio.state))

  radio.on('stateChanged', onstatechanged)
  radio[Symbol.dispose]()
})

test('BluetoothLEAdvertisementWatcher status and scanningMode', (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)
  t.is(watcher.scanningMode, BluetoothLEAdvertisementWatcher.SCANNING_MODE.PASSIVE)

  watcher.scanningMode = BluetoothLEAdvertisementWatcher.SCANNING_MODE.ACTIVE

  t.is(watcher.scanningMode, BluetoothLEAdvertisementWatcher.SCANNING_MODE.ACTIVE)
})

function tryStart(t, watcher) {
  try {
    watcher.start()
  } catch (err) {
    if (!/\(0x[0-9A-F]{8}\)$/.test(err.message)) throw err

    t.comment(err.message)
    t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)

    return false
  }

  return true
}

test('BluetoothLEAdvertisementWatcher start, stop and stopped', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { CREATED, STOPPED, ABORTED } = BluetoothLEAdvertisementWatcher.STATUS

  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!tryStart(t, watcher)) return

  while (watcher.status === CREATED) await new Promise((resolve) => setTimeout(resolve, 1))

  watcher.stop()

  const error = await stopped

  t.is(typeof error, 'number')
  t.ok(watcher.status === STOPPED || watcher.status === ABORTED)
})

test('BluetoothLEAdvertisementWatcher start while stopping throws', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { CREATED, STOPPING } = BluetoothLEAdvertisementWatcher.STATUS

  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!tryStart(t, watcher)) return

  while (watcher.status === CREATED) await new Promise((resolve) => setTimeout(resolve, 1))

  watcher.stop()

  if (watcher.status === STOPPING) t.exception(() => watcher.start(), /stopping/)
  else t.comment('already stopped')

  t.is(typeof (await stopped), 'number')
})

test('BluetoothLEAdvertisementWatcher received', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { CREATED } = BluetoothLEAdvertisementWatcher.STATUS

  const received = new Promise((resolve) => watcher.once('received', resolve))
  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!tryStart(t, watcher)) return

  let timer
  const event = await Promise.race([
    received,
    new Promise((resolve) => (timer = setTimeout(resolve, 5000, null)))
  ])
  clearTimeout(timer)

  while (watcher.status === CREATED) await new Promise((resolve) => setTimeout(resolve, 1))

  watcher.stop()

  await stopped

  if (event === null) {
    t.comment('no advertisement in 5 s')
    t.pass()
    return
  }

  t.is(typeof event.bluetoothAddress, 'bigint')
  t.is(typeof event.bluetoothAddressType, 'number')
  t.is(typeof event.rawSignalStrengthInDBm, 'number')
  t.is(typeof event.advertisementType, 'number')
  t.ok(Math.abs(event.timestamp - Date.now()) < 60000)

  t.ok(event.transmitPowerLevelInDBm === null || typeof event.transmitPowerLevelInDBm === 'number')

  for (const name of [
    'isAnonymous',
    'isConnectable',
    'isScannable',
    'isDirected',
    'isScanResponse'
  ]) {
    t.is(typeof event[name], 'boolean', name)
  }

  const { advertisement } = event

  t.is(typeof advertisement.localName, 'string')
  t.ok(Array.isArray(advertisement.serviceUuids))
  t.ok(
    advertisement.serviceUuids.every((uuid) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid)
    )
  )
  t.ok(advertisement.flags === null || typeof advertisement.flags === 'number')
})

test('BluetoothAddressType, BluetoothLEAdvertisementType and BluetoothLEAdvertisementFlags', (t) => {
  t.alike(BluetoothAddressType, { PUBLIC: 0, RANDOM: 1, UNSPECIFIED: 2 })

  t.alike(BluetoothLEAdvertisementType, {
    CONNECTABLE_UNDIRECTED: 0,
    CONNECTABLE_DIRECTED: 1,
    SCANNABLE_UNDIRECTED: 2,
    NON_CONNECTABLE_UNDIRECTED: 3,
    SCAN_RESPONSE: 4,
    EXTENDED: 5
  })

  t.alike(BluetoothLEAdvertisementFlags, {
    NONE: 0,
    LIMITED_DISCOVERABLE_MODE: 1,
    GENERAL_DISCOVERABLE_MODE: 2,
    CLASSIC_NOT_SUPPORTED: 4,
    DUAL_MODE_CONTROLLER_CAPABLE: 8,
    DUAL_MODE_HOST_CAPABLE: 16
  })
})

test('BluetoothLEAdvertisementWatcher destroy', (t) => {
  const watcher = new BluetoothLEAdvertisementWatcher()

  watcher.destroy()
  watcher.destroy()

  t.exception(() => watcher.start(), /destroyed/)
  t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)

  watcher[Symbol.dispose]()
})
