// The second machine's half of the two-machine suite: the client of test/peer/server.js, started
// once the server says it is advertising.
//   bare test/peer/client.js
const { test, hook } = require('brittle')
const env = require('bare-env')
const { BluetoothLEAdvertisementWatcher, BluetoothLEDevice, constants } = require('../..')
const uuids = require('./uuids')

const isCI = !!env.CI

const { SUCCESS, PROTOCOL_ERROR } = constants.gattCommunicationStatus
const { UNLIKELY_ERROR } = constants.gattProtocolError
const { WRITE_WITH_RESPONSE, WRITE_WITHOUT_RESPONSE } = constants.writeOption
const UNCACHED = constants.cacheMode.UNCACHED
const CCCD = constants.clientCharacteristicConfigurationDescriptorValue
const SCAN_MS = 60 * 1000
const CASE_MS = 60 * 1000
const DEADLINE_MS = 30 * 1000 // the server's request deadline is 10 s
const DEADLINE_MIN_MS = 5 * 1000 // an immediate error is not the deadline
const WAIT_MS = 20 * 1000 // for what the server sends
const DISCOVERY_ATTEMPTS = 3
const DISCOVERY_RETRY_MS = 2000

let device = null
let service = null
const characteristics = {}

const unhook = hook('setup', { skip: isCI, timeout: SCAN_MS + CASE_MS }, async (t) => {
  const address = await scan(uuids.SERVICE, SCAN_MS)

  t.ok(address !== null, 'the server found by its service')
  if (address === null) throw new Error('No server advertising the test service was found')

  device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)
  if (device === null) throw new Error('The server was found but could not be opened')

  const status = await discoverService()

  t.is(status, SUCCESS, 'the service discovered')

  if (service === null) throw new Error('The server was found but its service was not discovered')

  for (const name of [
    'READ',
    'WRITE',
    'REFUSE',
    'LONG',
    'MIXED',
    'HELD',
    'DEADLINE',
    'STATIC',
    'NOTIFY',
    'INDICATE',
    'DONE'
  ]) {
    const { characteristics: found } = await service.getCharacteristicsForUuidAsync(
      uuids[name],
      UNCACHED
    )

    characteristics[name] = found[0]
  }

  t.ok(
    Object.values(characteristics).every((c) => c !== undefined),
    'all its characteristics'
  )
})

test('a read answered with a value', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.READ.readValueAsync(UNCACHED)

  t.is(result.status, SUCCESS)
  t.is(text(result.value), uuids.READ_VALUE)
})

test(
  'the static value, with no listener on the server',
  { skip: isCI, timeout: CASE_MS },
  async (t) => {
    const result = await characteristics.STATIC.readValueAsync(UNCACHED)

    t.is(result.status, SUCCESS)
    t.is(text(result.value), uuids.STATIC_VALUE)
  }
)

test('a write with response', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.WRITE.writeValueWithResultAsync(
    bytes(uuids.WITH_RESPONSE),
    WRITE_WITH_RESPONSE
  )

  t.is(result.status, SUCCESS)
  t.is(result.protocolError, undefined)
})

test('a write without response', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.WRITE.writeValueWithResultAsync(
    bytes(uuids.WITHOUT_RESPONSE),
    WRITE_WITHOUT_RESPONSE
  )

  t.is(result.status, SUCCESS, 'sent (the server checks it arrived)')
})

test('a read refused with a protocol error', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.REFUSE.readValueAsync(UNCACHED)

  t.is(result.status, PROTOCOL_ERROR)
  t.is(result.protocolError, uuids.VENDOR_ERROR)
})

test('a write refused with a protocol error', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.REFUSE.writeValueWithResultAsync(bytes('refuse me'))

  t.is(result.status, PROTOCOL_ERROR)
  t.is(result.protocolError, uuids.VENDOR_ERROR)
})

test('a long write', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.LONG.writeValueWithResultAsync(uuids.longValue())

  t.is(result.status, SUCCESS)
})

test('a read and a write on one characteristic', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const read = await characteristics.MIXED.readValueAsync(UNCACHED)
  const write = await characteristics.MIXED.writeValueWithResultAsync(bytes(uuids.MIXED_VALUE))

  t.is(text(read.value), uuids.MIXED_VALUE)
  t.is(write.status, SUCCESS)
})

test('a held write, ended by destroy()', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.HELD.writeValueWithResultAsync(bytes(uuids.HELD_VALUE))

  t.is(result.status, PROTOCOL_ERROR)
  t.is(result.protocolError, UNLIKELY_ERROR)
})

test(
  'a read nobody answers, ended by the deadline',
  { skip: isCI, timeout: CASE_MS },
  async (t) => {
    const start = Date.now()
    const result = await characteristics.DEADLINE.readValueAsync(UNCACHED)
    const ms = Date.now() - start

    t.is(result.status, PROTOCOL_ERROR)
    t.is(result.protocolError, UNLIKELY_ERROR)
    t.ok(ms >= DEADLINE_MIN_MS && ms < DEADLINE_MS, `after ${ms} ms`)
  }
)

test(
  'notifications: broadcast, targeted, at and past the limit',
  { skip: isCI, timeout: CASE_MS },
  async (t) => {
    t.plan(8)

    const values = collect(characteristics.NOTIFY)

    const subscribed =
      await characteristics.NOTIFY.writeClientCharacteristicConfigurationDescriptorWithResultAsync(
        CCCD.NOTIFY
      )

    t.is(subscribed.status, SUCCESS)

    try {
      t.ok(await until(() => values.length >= 4, WAIT_MS), 'four notifications')
      t.is(values.length, 4)

      const [broadcast, targeted, atLimit = [], pastLimit = []] = values

      t.is(broadcast && text(broadcast), 'A1')
      t.is(targeted && text(targeted), 'A2')
      t.ok(
        atLimit.length >= 20 && atLimit.every((b) => b === 0x4c),
        `at the limit: ${atLimit.length} bytes`
      )
      t.ok(
        pastLimit.length === atLimit.length && pastLimit.every((b) => b === 0x50),
        'past the limit: cut to the limit'
      )
    } finally {
      const unsubscribed =
        await characteristics.NOTIFY.writeClientCharacteristicConfigurationDescriptorWithResultAsync(
          CCCD.NONE
        )

      t.is(unsubscribed.status, SUCCESS)
    }
  }
)

test('indications', { skip: isCI, timeout: CASE_MS }, async (t) => {
  t.plan(4)

  const values = collect(characteristics.INDICATE)

  const subscribed =
    await characteristics.INDICATE.writeClientCharacteristicConfigurationDescriptorWithResultAsync(
      CCCD.INDICATE
    )

  t.is(subscribed.status, SUCCESS)

  try {
    t.ok(await until(() => values.length >= 1, WAIT_MS), 'an indication')
    t.is(values.length > 0 && text(values[0]), 'B1')
  } finally {
    const unsubscribed =
      await characteristics.INDICATE.writeClientCharacteristicConfigurationDescriptorWithResultAsync(
        CCCD.NONE
      )

    t.is(unsubscribed.status, SUCCESS)
  }
})

test('a read held by a thread that exits', { skip: isCI, timeout: CASE_MS * 3 }, async (t) => {
  t.plan(3)

  const exitService = await discover(uuids.EXIT_SERVICE, CASE_MS)

  t.ok(exitService, 'the thread published its service')
  if (exitService === null) return

  let read = null

  try {
    const { characteristics: found } = await exitService.getCharacteristicsForUuidAsync(
      uuids.EXIT_READ,
      UNCACHED
    )
    read = found[0]

    const result = await read.readValueAsync(UNCACHED)

    t.is(result.status, PROTOCOL_ERROR)
    t.is(result.protocolError, UNLIKELY_ERROR, 'the read ended with UNLIKELY_ERROR')
  } finally {
    if (read) read.destroy()
    exitService.destroy()
  }
})

test('done', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const result = await characteristics.DONE.writeValueWithResultAsync(bytes('done'))

  t.is(result.status, SUCCESS)
})

unhook('teardown', { skip: isCI }, () => {
  for (const characteristic of Object.values(characteristics)) {
    if (characteristic) characteristic.destroy()
  }
  if (service) service.destroy()
  if (device) device.destroy()
})

// The address of the first advertisement for `uuid`, or null after `ms`.
async function scan(uuid, ms) {
  const watcher = new BluetoothLEAdvertisementWatcher()
  watcher.advertisementFilter.advertisement.serviceUuids = [uuid]

  const found = new Promise((resolve) =>
    watcher.once('received', (r) => resolve(r.bluetoothAddress))
  )
  watcher.start()

  let timer
  const address = await Promise.race([
    found,
    new Promise((resolve) => (timer = setTimeout(resolve, ms, null)))
  ])

  clearTimeout(timer)
  watcher.destroy()

  return address
}

async function discoverService() {
  let status

  for (let attempt = 0; attempt < DISCOVERY_ATTEMPTS; attempt++) {
    const result = await device.getGattServicesForUuidAsync(uuids.SERVICE, UNCACHED)
    status = result.status

    if (result.services.length > 0) {
      service = result.services[0]
      return status
    }

    if (attempt < DISCOVERY_ATTEMPTS - 1) await sleep(DISCOVERY_RETRY_MS)
  }

  return status
}

// The server publishes the exit service later: ask again until it is there.
async function discover(uuid, ms) {
  const end = Date.now() + ms

  while (Date.now() < end) {
    const { services } = await device.getGattServicesForUuidAsync(uuid, UNCACHED)
    if (services.length > 0) return services[0]

    await sleep(1000)
  }

  return null
}

function collect(characteristic) {
  const values = []
  characteristic.on('valueChanged', (changed) => values.push(changed.characteristicValue))
  return values
}

// Whether `done` became true within `ms`.
async function until(done, ms) {
  const end = Date.now() + ms

  while (!done()) {
    if (Date.now() >= end) return false
    await sleep(50)
  }

  return true
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function bytes(string) {
  return Uint8Array.from(string, (c) => c.charCodeAt(0))
}

function text(value) {
  return String.fromCharCode(...value)
}
