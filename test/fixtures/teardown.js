const env = require('bare-env')
const {
  BluetoothAdapter,
  BluetoothLEDevice,
  BluetoothLEAdvertisementWatcher,
  GattSession,
  GattServiceProvider,
  GattLocalCharacteristicParameters,
  constants
} = require('../..')
const { fixtureState } = require('../helpers/thread')
const { advertisingParameters } = require('../helpers/advertising')
const { slot, cases } = require('../helpers/teardown')

const state = fixtureState()

const address = env.BARE_BLUETOOTH_TEST_ADDRESS
  ? BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  : null

const SERVICE = 'b4e6d3ec-5c8f-4d2b-af30-7e9c2d1f8053'
const CHARACTERISTIC = 'b4e6d3ed-5c8f-4d2b-af30-7e9c2d1f8053'
const TEST_SERVICE = 'a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const HELLO = 'a3f5c2d1-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const STORE = 'a3f5c2d2-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const CCCD = constants.clientCharacteristicConfigurationDescriptorValue
const { READ, WRITE, NOTIFY } = constants.characteristicProperties

const start = {
  [cases.ADAPTER_LOOKUP]: () => ({ work: BluetoothAdapter.getDefaultAsync() }),

  [cases.RADIO_LOOKUP]: async () => {
    const adapter = await BluetoothAdapter.getDefaultAsync()

    return { work: adapter.getRadioAsync(), keep: adapter }
  },

  [cases.RADIO_LISTENER]: async () => {
    const adapter = await BluetoothAdapter.getDefaultAsync()
    const radio = await adapter.getRadioAsync()
    radio.on('stateChanged', ignore)

    return { work: null, keep: radio }
  },

  [cases.WATCHER]: () => {
    const watcher = new BluetoothLEAdvertisementWatcher()
    watcher.on('received', ignore)
    watcher.on('stopped', ignore)
    watcher.start()

    return { work: null, keep: watcher }
  },

  [cases.PROVIDER_CREATION]: () => ({ work: GattServiceProvider.createAsync(SERVICE) }),

  [cases.CHARACTERISTIC_CREATION]: async () => {
    const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)

    return {
      work: serviceProvider.service.createCharacteristicAsync(CHARACTERISTIC, parameters(READ)),
      keep: serviceProvider
    }
  },

  [cases.ADVERTISING]: async () => {
    const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
    serviceProvider.on('advertisementStatusChanged', ignore)
    serviceProvider.startAdvertising(advertisingParameters())

    return { work: null, keep: serviceProvider }
  },

  [cases.CHARACTERISTIC_LISTENERS]: async () => {
    const local = await localCharacteristic(READ | WRITE | NOTIFY)
    local.characteristic.on('readRequested', ignore)
    local.characteristic.on('writeRequested', ignore)
    local.characteristic.on('subscribedClientsChanged', ignore)

    return { work: null, keep: local }
  },

  [cases.NOTIFICATION]: async () => {
    const local = await localCharacteristic(NOTIFY)

    return { work: local.characteristic.notifyValueAsync(new Uint8Array([1])), keep: local }
  },

  [cases.DESTROYED]: async () => {
    const watcher = new BluetoothLEAdvertisementWatcher()
    watcher.on('received', ignore)
    watcher.start()

    const local = await localCharacteristic(READ | NOTIFY)
    local.characteristic.on('readRequested', ignore)
    local.serviceProvider.startAdvertising(advertisingParameters())

    watcher.destroy()
    local.characteristic.destroy()
    local.serviceProvider.destroy()

    return { work: null, keep: { watcher, local } }
  },

  [cases.DEVICE_LOOKUP]: () => ({ work: BluetoothLEDevice.fromBluetoothAddressAsync(address) }),

  [cases.SERVICE_DISCOVERY]: async () => {
    const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)
    device.on('connectionStatusChanged', ignore)

    return { work: device.getGattServicesAsync(constants.cacheMode.UNCACHED), keep: device }
  },

  [cases.CHARACTERISTIC_DISCOVERY]: async () => {
    const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)
    const service = await testService(device)

    return {
      work: service.getCharacteristicsAsync(constants.cacheMode.UNCACHED),
      keep: { device, service }
    }
  },

  [cases.READ]: async () => {
    const remote = await testCharacteristic(HELLO)

    return {
      work: remote.characteristic.readValueAsync(constants.cacheMode.UNCACHED),
      keep: remote
    }
  },

  [cases.WRITE]: async () => {
    const remote = await testCharacteristic(STORE)

    return {
      work: remote.characteristic.writeValueWithResultAsync(new Uint8Array([1])),
      keep: remote
    }
  },

  [cases.CCCD_WRITE]: async () => {
    const remote = await testCharacteristic(HELLO)

    return {
      work: remote.characteristic.writeClientCharacteristicConfigurationDescriptorWithResultAsync(
        CCCD.NONE
      ),
      keep: remote
    }
  },

  [cases.VALUE_CHANGED]: async () => {
    const remote = await testCharacteristic(HELLO)
    remote.characteristic.on('valueChanged', ignore)

    return {
      work: remote.characteristic.readValueAsync(constants.cacheMode.UNCACHED),
      keep: remote
    }
  },

  [cases.SESSION_LOOKUP]: async () => {
    const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)

    return { work: GattSession.fromDeviceIdAsync(device.bluetoothDeviceId), keep: device }
  },

  [cases.SESSION]: async () => {
    const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)
    const session = await GattSession.fromDeviceIdAsync(device.bluetoothDeviceId)
    session.on('sessionStatusChanged', ignore)
    session.on('maxPduSizeChanged', ignore)
    // Held at the exit as a request: it doesn't connect, the discovery below does.
    session.maintainConnection = true

    const { status, services } = await device.getGattServicesAsync(constants.cacheMode.UNCACHED)
    for (const service of services) service.destroy()

    if (status !== constants.gattCommunicationStatus.SUCCESS) {
      throw new Error('Service discovery failed: ' + status)
    }

    const deadline = Date.now() + 5000

    while (session.sessionStatus !== constants.sessionStatus.ACTIVE && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    if (session.sessionStatus !== constants.sessionStatus.ACTIVE) {
      throw new Error('The session did not become active')
    }

    return { work: null, keep: { device, session } }
  }
}

main()

async function main() {
  let started

  try {
    started = await start[Atomics.load(state, slot.CASE)]()
  } catch (err) {
    console.error('The setup failed:', err.message)
    Atomics.store(state, slot.FAILED, 1)
    Bare.exit()
    return
  }

  // Reachable until the thread is gone: nothing may be collected before the exit.
  globalThis.kept = started.keep

  let settled = false

  if (started.work) {
    started.work.then(
      () => (settled = true),
      () => (settled = true)
    )

    await Promise.resolve()
  }

  Atomics.store(state, slot.STARTED, 1)
  Atomics.store(state, slot.UNSETTLED, started.work && !settled ? 1 : 0)

  Bare.exit()
}

async function localCharacteristic(properties) {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
    CHARACTERISTIC,
    parameters(properties)
  )

  return { serviceProvider, characteristic }
}

function parameters(properties) {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = properties
  return parameters
}

async function testService(device) {
  const { services } = await device.getGattServicesForUuidAsync(TEST_SERVICE)

  if (services.length === 0) throw new Error('The peripheral does not run the test server')

  return services[0]
}

// A cached discovery: the setup must complete, and in a fresh process an
// uncached one as the first characteristic discovery never completed.
async function testCharacteristic(uuid) {
  const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)
  const service = await testService(device)
  const { characteristics } = await service.getCharacteristicsForUuidAsync(
    uuid,
    constants.cacheMode.CACHED
  )

  if (characteristics.length === 0) throw new Error('The test server lacks ' + uuid)

  return { device, service, characteristic: characteristics[0] }
}

function ignore() {}
