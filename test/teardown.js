/* global gc */

const { test } = require('brittle')
const env = require('bare-env')
const { runFixture } = require('./helpers/thread')
const { slot, SLOTS, cases } = require('./helpers/teardown')
const {
  BluetoothLEDevice,
  BluetoothLEAdvertisementFilter,
  BluetoothLEAdvertisement,
  BluetoothLEAdvertisementWatcher,
  GattSession,
  GattServiceProvider,
  GattLocalCharacteristicParameters,
  constants
} = require('..')
const { advertisingParameters } = require('./helpers/advertising')

const isCI = !!env.CI

const address = env.BARE_BLUETOOTH_TEST_ADDRESS
  ? BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  : null

const SILENT_SERVICE = 'b4e6d3f0-5c8f-4d2b-af30-7e9c2d1f8053'
const CHURN_SERVICE = 'b4e6d3ee-5c8f-4d2b-af30-7e9c2d1f8053'
const CHURN_CHARACTERISTIC = 'b4e6d3ef-5c8f-4d2b-af30-7e9c2d1f8053'
const TEST_SERVICE = 'a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const HELLO = 'a3f5c2d1-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const CHURN_ROUNDS = 50
const REMOTE_CHURN_ROUNDS = 15
const QUIET_MS = 3000
const CHURN_MS = 60000
const SCAN_MS = 30000

test('Bare.exit() right after an adapter lookup started', async (t) => {
  await exitAfter(t, cases.ADAPTER_LOOKUP, { pending: true })
})

test('Bare.exit() right after a radio lookup started', { skip: isCI }, async (t) => {
  await exitAfter(t, cases.RADIO_LOOKUP, { pending: true })
})

test('Bare.exit() with a radio state listener', { skip: isCI }, async (t) => {
  await exitAfter(t, cases.RADIO_LISTENER, { pending: false })
})

test('Bare.exit() with a started watcher and its listeners', { skip: isCI }, async (t) => {
  await exitAfter(t, cases.WATCHER, { pending: false })
})

test('Bare.exit() right after a provider creation started', { skip: isCI }, async (t) => {
  await exitAfter(t, cases.PROVIDER_CREATION, { pending: true })
})

test(
  'Bare.exit() right after a local characteristic creation started',
  { skip: isCI },
  async (t) => {
    await exitAfter(t, cases.CHARACTERISTIC_CREATION, { pending: true })
  }
)

test('Bare.exit() with an advertising provider', { skip: isCI }, async (t) => {
  await exitAfter(t, cases.ADVERTISING, { pending: false })
})

test(
  'Bare.exit() with a local characteristic and its three listeners',
  { skip: isCI },
  async (t) => {
    await exitAfter(t, cases.CHARACTERISTIC_LISTENERS, { pending: false })
  }
)

test('Bare.exit() right after a notification started', { skip: isCI }, async (t) => {
  await exitAfter(t, cases.NOTIFICATION, { pending: true })
})

test('Bare.exit() right after destroying live objects', { skip: isCI }, async (t) => {
  await exitAfter(t, cases.DESTROYED, { pending: false })
})

test('Bare.exit() right after a device lookup started', { skip: address === null }, async (t) => {
  await exitAfter(t, cases.DEVICE_LOOKUP, { pending: true })
})

test(
  'Bare.exit() right after an uncached service discovery started',
  { skip: address === null },
  async (t) => {
    await exitAfter(t, cases.SERVICE_DISCOVERY, { pending: true })
  }
)

test(
  'Bare.exit() right after an uncached characteristic discovery started',
  { skip: address === null },
  async (t) => {
    await exitAfter(t, cases.CHARACTERISTIC_DISCOVERY, { pending: true })
  }
)

test('Bare.exit() right after a read started', { skip: address === null }, async (t) => {
  await exitAfter(t, cases.READ, { pending: true })
})

test('Bare.exit() right after a write started', { skip: address === null }, async (t) => {
  await exitAfter(t, cases.WRITE, { pending: true })
})

test(
  'Bare.exit() right after a descriptor write started',
  { skip: address === null },
  async (t) => {
    await exitAfter(t, cases.CCCD_WRITE, { pending: true })
  }
)

test(
  'Bare.exit() with a valueChanged listener and a read started',
  { skip: address === null },
  async (t) => {
    await exitAfter(t, cases.VALUE_CHANGED, { pending: true })
  }
)

test('Bare.exit() right after a session lookup started', { skip: address === null }, async (t) => {
  await exitAfter(t, cases.SESSION_LOOKUP, { pending: true })
})

test(
  'Bare.exit() with an active session and its listeners',
  { skip: address === null, timeout: 35000 },
  async (t) => {
    await exitAfter(t, cases.SESSION, { pending: false, ms: 25000 })
  }
)

test('a destroyed provider reports no more advertisement status', { skip: isCI }, async (t) => {
  const { serviceProvider } = await GattServiceProvider.createAsync(SILENT_SERVICE)

  const status = new Promise((resolve) =>
    serviceProvider.once('advertisementStatusChanged', resolve)
  )
  serviceProvider.startAdvertising(advertisingParameters())

  const changed = await within(status, 5000)
  serviceProvider.destroy()

  t.ok(changed, 'a status change while advertising')

  let late = 0
  serviceProvider.on('advertisementStatusChanged', () => late++)

  await sleep(QUIET_MS)

  t.is(late, 0, 'no status change after destroy()')
})

test(
  'a destroyed watcher reports no more advertisements',
  { skip: address === null, timeout: SCAN_MS + QUIET_MS + 10000 },
  async (t) => {
    const watcher = new BluetoothLEAdvertisementWatcher()
    watcher.advertisementFilter.advertisement.serviceUuids = [TEST_SERVICE]

    const received = new Promise((resolve) => watcher.once('received', resolve))
    watcher.start()

    const advertised = await within(received, SCAN_MS)
    watcher.destroy()

    t.ok(advertised, "the peripheral's advertisement")

    let late = 0
    watcher.on('received', () => late++)

    await sleep(QUIET_MS)

    t.is(late, 0, 'no advertisement after destroy()')
  }
)

test(
  'repeated create, then destroy or collect in turn',
  { skip: isCI, timeout: CHURN_MS },
  async (t) => {
    await t.execution(async () => {
      await churn()
      await settle()
    })
  }
)

test(
  'repeated remote create, then destroy or collect in turn',
  { skip: address === null, timeout: CHURN_MS },
  async (t) => {
    const rounds = await churnRemote()

    await settle()

    t.is(rounds, REMOTE_CHURN_ROUNDS, 'every round completed')
  }
)

async function exitAfter(t, which, { pending, ms }) {
  const { state, exitedOnItsOwn } = await runFixture(require.resolve('./fixtures/teardown'), {
    size: SLOTS,
    ms,
    setup: (state) => Atomics.store(state, slot.CASE, which)
  })

  t.is(Atomics.load(state, slot.FAILED), 0, 'the setup succeeded')
  t.is(Atomics.load(state, slot.STARTED), 1, 'the work started')
  t.is(Atomics.load(state, slot.UNSETTLED), pending ? 1 : 0, 'unsettled at Bare.exit()')
  t.ok(exitedOnItsOwn, 'the thread exited on its own')
}

async function churn() {
  for (let i = 0; i < CHURN_ROUNDS; i++) {
    const watcher = new BluetoothLEAdvertisementWatcher()
    watcher.on('received', ignore)
    watcher.start()

    const filter = new BluetoothLEAdvertisementFilter()
    filter.advertisement = new BluetoothLEAdvertisement()

    const { serviceProvider } = await GattServiceProvider.createAsync(CHURN_SERVICE)
    const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
      CHURN_CHARACTERISTIC,
      notifyParameters()
    )
    characteristic.on('readRequested', ignore)
    characteristic.on('writeRequested', ignore)
    characteristic.on('subscribedClientsChanged', ignore)
    serviceProvider.startAdvertising(advertisingParameters())

    // Even rounds destroy their objects; odd rounds drop them for the finalizers.
    if (i % 2 === 0) {
      watcher.destroy()
      characteristic.destroy()
      serviceProvider.destroy()
    }

    if (i % 10 === 0) gc()
  }
}

async function churnRemote() {
  let rounds = 0

  for (let i = 0; i < REMOTE_CHURN_ROUNDS; i++) {
    // Even rounds destroy their objects; odd rounds drop them, listeners attached,
    // for the finalizers.
    if (!(await remoteRound(i % 2 === 0))) break

    if (i % 2 === 1) await settle()

    rounds++
  }

  return rounds
}

async function remoteRound(destroy) {
  const owned = []
  let completed = false

  try {
    const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)
    if (device === null) return false
    owned.push(device)
    device.on('connectionStatusChanged', ignore)

    const session = await GattSession.fromDeviceIdAsync(device.bluetoothDeviceId)
    if (session === null) return false
    owned.push(session)
    session.on('sessionStatusChanged', ignore)

    const { services } = await device.getGattServicesForUuidAsync(TEST_SERVICE)
    if (services.length === 0) return false
    owned.push(services[0])

    const { characteristics } = await services[0].getCharacteristicsForUuidAsync(
      HELLO,
      constants.cacheMode.CACHED
    )
    if (characteristics.length === 0) return false

    const characteristic = characteristics[0]
    owned.push(characteristic)
    characteristic.on('valueChanged', ignore)

    if (destroy) {
      characteristic.destroy()
      services[0].destroy()
      session.destroy()
      device.destroy()
    }

    completed = true
    return true
  } finally {
    if (!completed) for (const object of owned.reverse()) object.destroy()
  }
}

async function settle() {
  for (let i = 0; i < 5; i++) {
    gc()
    await sleep(20)
  }
}

function notifyParameters() {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = constants.characteristicProperties.NOTIFY
  return parameters
}

function within(promise, ms) {
  let timer
  return Promise.race([
    promise.then(() => true),
    new Promise((resolve) => (timer = setTimeout(resolve, ms, false)))
  ]).finally(() => clearTimeout(timer))
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function ignore() {}
