const test = require('brittle')
const { BluetoothLEAdvertisementWatcher } = require('..')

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

  const { advertisement } = event

  t.test('bluetoothAddress', (t) => t.is(typeof event.bluetoothAddress, 'bigint'))
  t.test('bluetoothAddressType', (t) => t.is(typeof event.bluetoothAddressType, 'number'))
  t.test('rawSignalStrengthInDBm', (t) => t.is(typeof event.rawSignalStrengthInDBm, 'number'))
  t.test('advertisementType', (t) => t.is(typeof event.advertisementType, 'number'))
  t.test('timestamp', (t) => t.ok(Math.abs(event.timestamp - Date.now()) < 60000))
  t.test('transmitPowerLevelInDBm', (t) =>
    t.ok(
      event.transmitPowerLevelInDBm === null || typeof event.transmitPowerLevelInDBm === 'number'
    )
  )
  t.test('isAnonymous', (t) => t.is(typeof event.isAnonymous, 'boolean'))
  t.test('isConnectable', (t) => t.is(typeof event.isConnectable, 'boolean'))
  t.test('isScannable', (t) => t.is(typeof event.isScannable, 'boolean'))
  t.test('isDirected', (t) => t.is(typeof event.isDirected, 'boolean'))
  t.test('isScanResponse', (t) => t.is(typeof event.isScanResponse, 'boolean'))
  t.test('advertisement.localName', (t) => t.is(typeof advertisement.localName, 'string'))
  t.test('advertisement.serviceUuids', (t) => {
    t.ok(Array.isArray(advertisement.serviceUuids))
    t.ok(
      advertisement.serviceUuids.every((uuid) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid)
      )
    )
  })
  t.test('advertisement.flags', (t) =>
    t.ok(advertisement.flags === null || typeof advertisement.flags === 'number')
  )
})

test('BluetoothLEAdvertisementWatcher destroy', (t) => {
  const watcher = new BluetoothLEAdvertisementWatcher()

  watcher.destroy()
  watcher.destroy()

  t.exception(() => watcher.start(), /destroyed/)
  t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)

  watcher[Symbol.dispose]()
})
