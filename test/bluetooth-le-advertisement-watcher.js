const test = require('brittle')
const { BluetoothLEAdvertisementWatcher, BluetoothLEAdvertisementFilter, constants } = require('..')

test('BluetoothLEAdvertisementWatcher defaults', (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)
  t.is(watcher.scanningMode, BluetoothLEAdvertisementWatcher.SCANNING_MODE.PASSIVE)
})

test('BluetoothLEAdvertisementWatcher scanningMode getter and setter', (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  watcher.scanningMode = BluetoothLEAdvertisementWatcher.SCANNING_MODE.ACTIVE

  t.is(watcher.scanningMode, BluetoothLEAdvertisementWatcher.SCANNING_MODE.ACTIVE)
})

async function startWatcher(t, watcher) {
  let onstopped
  const stopped = new Promise((resolve) => watcher.once('stopped', (onstopped = resolve)))

  try {
    watcher.start()
  } catch (err) {
    watcher.off('stopped', onstopped)

    if (!/\(0x[0-9A-F]{8}\)$/.test(err.message)) throw err

    t.comment(err.message)
    t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)

    return null
  }

  while (watcher.status === BluetoothLEAdvertisementWatcher.STATUS.CREATED) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }

  return { stopped }
}

test('BluetoothLEAdvertisementWatcher start, stop and stopped', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { STOPPED, ABORTED } = BluetoothLEAdvertisementWatcher.STATUS

  const started = await startWatcher(t, watcher)
  if (started === null) return

  watcher.stop()

  const error = await started.stopped

  t.is(typeof error, 'number')
  t.ok(watcher.status === STOPPED || watcher.status === ABORTED)
})

test('BluetoothLEAdvertisementWatcher start while stopping throws', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { STOPPING } = BluetoothLEAdvertisementWatcher.STATUS

  const started = await startWatcher(t, watcher)
  if (started === null) return

  watcher.stop()

  if (watcher.status === STOPPING) t.exception(() => watcher.start(), /stopping/)
  else t.comment('already stopped')

  t.is(typeof (await started.stopped), 'number')
})

test('BluetoothLEAdvertisementWatcher start before stopped throws', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { STARTED, STOPPING } = BluetoothLEAdvertisementWatcher.STATUS

  const started = await startWatcher(t, watcher)
  if (started === null) return

  watcher.stop()

  const deadline = Date.now() + 2000
  while ((watcher.status === STARTED || watcher.status === STOPPING) && Date.now() < deadline) {
    // no await: the queued 'stopped' must not run yet
  }

  t.exception(() => watcher.start(), /stopping/)
  t.is(typeof (await started.stopped), 'number')
})

test('BluetoothLEAdvertisementWatcher received', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const received = new Promise((resolve) => watcher.once('received', resolve))
  const started = await startWatcher(t, watcher)
  if (started === null) return

  let timer
  const event = await Promise.race([
    received,
    new Promise((resolve) => (timer = setTimeout(resolve, 5000, null)))
  ])
  clearTimeout(timer)

  watcher.stop()

  await started.stopped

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

  t.test('advertisement.dataSections', (t) => {
    t.ok(Array.isArray(advertisement.dataSections))

    if (advertisement.dataSections.length === 0) t.comment('no data sections in this advertisement')

    for (const { dataType, data } of advertisement.dataSections) {
      t.ok(Number.isInteger(dataType) && dataType >= 0 && dataType <= 255)
      t.ok(data instanceof Uint8Array)
    }
  })

  t.test('advertisement.flags matches its FLAGS section', (t) => {
    const section = advertisement.dataSections.find(
      ({ dataType }) => dataType === constants.advertisementDataType.FLAGS
    )

    t.is(section && section.data.length > 0 ? section.data[0] : null, advertisement.flags)
  })
})

test('BluetoothLEAdvertisementWatcher advertisementFilter', (t) => {
  t.test('from the constructor', (t) => {
    const filter = new BluetoothLEAdvertisementFilter()

    using watcher = new BluetoothLEAdvertisementWatcher(filter)

    t.is(watcher.advertisementFilter, filter)
  })

  t.test('assigned, and a rejected assignment keeps it', (t) => {
    using watcher = new BluetoothLEAdvertisementWatcher()

    const filter = new BluetoothLEAdvertisementFilter()
    watcher.advertisementFilter = filter

    t.is(watcher.advertisementFilter, filter)

    t.exception.all(() => {
      watcher.advertisementFilter = {}
    }, TypeError)
    t.is(watcher.advertisementFilter, filter)
  })

  t.test('the default one, changed through the getter', (t) => {
    using watcher = new BluetoothLEAdvertisementWatcher()

    watcher.advertisementFilter.advertisement.localName = 'LP'

    t.is(watcher.advertisementFilter.advertisement.localName, 'LP')
  })

  t.test('not a filter', (t) => {
    t.exception.all(() => new BluetoothLEAdvertisementWatcher({}), TypeError)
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
