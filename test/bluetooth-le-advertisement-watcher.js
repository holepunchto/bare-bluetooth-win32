const test = require('brittle')
const { BluetoothLEAdvertisementWatcher, constants } = require('..')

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
  try {
    watcher.start()
  } catch (err) {
    if (!/\(0x[0-9A-F]{8}\)$/.test(err.message)) throw err

    t.comment(err.message)
    t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)

    return false
  }

  while (watcher.status === BluetoothLEAdvertisementWatcher.STATUS.CREATED) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }

  return true
}

test('BluetoothLEAdvertisementWatcher start, stop and stopped', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { STOPPED, ABORTED } = BluetoothLEAdvertisementWatcher.STATUS

  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!(await startWatcher(t, watcher))) return

  watcher.stop()

  const error = await stopped

  t.is(typeof error, 'number')
  t.ok(watcher.status === STOPPED || watcher.status === ABORTED)
})

test('BluetoothLEAdvertisementWatcher start while stopping throws', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { STOPPING } = BluetoothLEAdvertisementWatcher.STATUS

  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!(await startWatcher(t, watcher))) return

  watcher.stop()

  if (watcher.status === STOPPING) t.exception(() => watcher.start(), /stopping/)
  else t.comment('already stopped')

  t.is(typeof (await stopped), 'number')
})

test('BluetoothLEAdvertisementWatcher start before stopped throws', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const { STARTED, STOPPING } = BluetoothLEAdvertisementWatcher.STATUS

  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!(await startWatcher(t, watcher))) return

  watcher.stop()

  const deadline = Date.now() + 2000
  while ((watcher.status === STARTED || watcher.status === STOPPING) && Date.now() < deadline) {
    // no await: the queued 'stopped' must not run yet
  }

  t.exception(() => watcher.start(), /stopping/)
  t.is(typeof (await stopped), 'number')
})

test('BluetoothLEAdvertisementWatcher received', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const received = new Promise((resolve) => watcher.once('received', resolve))
  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!(await startWatcher(t, watcher))) return

  let timer
  const event = await Promise.race([
    received,
    new Promise((resolve) => (timer = setTimeout(resolve, 5000, null)))
  ])
  clearTimeout(timer)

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

const EMPTY = {
  advertisement: {
    localName: '',
    serviceUuids: [],
    flags: null,
    manufacturerData: [],
    dataSections: []
  },
  bytePatterns: []
}

const { GENERAL_DISCOVERABLE_MODE, CLASSIC_NOT_SUPPORTED } = constants.advertisementFlags
const { SERVICE_DATA_16BIT_UUIDS, MANUFACTURER_SPECIFIC_DATA } = constants.advertisementDataType

function full() {
  return {
    advertisement: {
      localName: 'LP',
      serviceUuids: ['0000A501-0000-1000-8000-00805F9B34FB'],
      flags: GENERAL_DISCOVERABLE_MODE | CLASSIC_NOT_SUPPORTED,
      manufacturerData: [{ companyId: 0x004c, data: Uint8Array.of(0x10, 0x05) }],
      dataSections: [{ dataType: SERVICE_DATA_16BIT_UUIDS, data: Uint8Array.of(0xf1, 0xfc, 0x01) }]
    },
    bytePatterns: [
      { dataType: MANUFACTURER_SPECIFIC_DATA, offset: 0, data: Uint8Array.of(0x4c, 0x00) }
    ]
  }
}

test('BluetoothLEAdvertisementWatcher advertisementFilter round-trip', (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  watcher.advertisementFilter = full()

  const { advertisement, bytePatterns } = watcher.advertisementFilter

  t.test('localName', (t) => t.is(advertisement.localName, 'LP'))
  t.test('serviceUuids, lowercased', (t) =>
    t.alike(advertisement.serviceUuids, ['0000a501-0000-1000-8000-00805f9b34fb'])
  )
  t.test('flags', (t) =>
    t.is(advertisement.flags, GENERAL_DISCOVERABLE_MODE | CLASSIC_NOT_SUPPORTED)
  )
  t.test('manufacturerData', (t) =>
    t.alike(advertisement.manufacturerData, [
      { companyId: 0x004c, data: Uint8Array.of(0x10, 0x05) }
    ])
  )
  t.test('dataSections', (t) =>
    t.alike(advertisement.dataSections, [
      { dataType: SERVICE_DATA_16BIT_UUIDS, data: Uint8Array.of(0xf1, 0xfc, 0x01) }
    ])
  )
  t.test('bytePatterns', (t) =>
    t.alike(bytePatterns, [
      { dataType: MANUFACTURER_SPECIFIC_DATA, offset: 0, data: Uint8Array.of(0x4c, 0x00) }
    ])
  )
  t.test('flags with the top bit set', (t) => {
    watcher.advertisementFilter = { advertisement: { flags: 0xffffffff } }
    t.is(watcher.advertisementFilter.advertisement.flags, 0xffffffff)
  })
})

test('BluetoothLEAdvertisementWatcher advertisementFilter partial set and reset', (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  watcher.advertisementFilter = full()
  watcher.advertisementFilter = { advertisement: { localName: 'L' } }

  t.alike(watcher.advertisementFilter, {
    ...EMPTY,
    advertisement: { ...EMPTY.advertisement, localName: 'L' }
  })

  watcher.advertisementFilter = {}

  t.alike(watcher.advertisementFilter, EMPTY)
})

test('BluetoothLEAdvertisementWatcher advertisementFilter validation', (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  watcher.advertisementFilter = full()
  const before = watcher.advertisementFilter

  const set = (filter) => () => {
    watcher.advertisementFilter = filter
  }

  t.test('malformed UUID', (t) =>
    t.exception.all(set({ advertisement: { serviceUuids: ['a501'] } }), TypeError)
  )
  t.test('number out of range', (t) =>
    t.exception.all(
      set({ advertisement: { dataSections: [{ dataType: 256, data: new Uint8Array() }] } }),
      RangeError
    )
  )
  t.test('data not a Uint8Array', (t) =>
    t.exception.all(set({ bytePatterns: [{ dataType: 0xff, offset: 0, data: [1] }] }), TypeError)
  )
  t.test('a rejected assignment keeps the previous filter', (t) =>
    t.alike(watcher.advertisementFilter, before)
  )
})

test('BluetoothLEAdvertisementWatcher advertisementFilter during a scan throws', async (t) => {
  using watcher = new BluetoothLEAdvertisementWatcher()

  const stopped = new Promise((resolve) => watcher.once('stopped', resolve))

  if (!(await startWatcher(t, watcher))) return

  t.exception(() => {
    watcher.advertisementFilter = {}
  }, /scanning/)

  watcher.stop()

  await stopped

  watcher.advertisementFilter = full()

  t.is(watcher.advertisementFilter.advertisement.localName, 'LP')
})

test('BluetoothLEAdvertisementWatcher destroy', (t) => {
  const watcher = new BluetoothLEAdvertisementWatcher()

  watcher.destroy()
  watcher.destroy()

  t.exception(() => watcher.start(), /destroyed/)
  t.is(watcher.status, BluetoothLEAdvertisementWatcher.STATUS.CREATED)

  watcher[Symbol.dispose]()
})
