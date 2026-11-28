/* global gc */
const { test, hook } = require('brittle')
const env = require('bare-env')
const Thread = require('bare-thread')
const {
  BluetoothAdapter,
  GattServiceProvider,
  GattServiceProviderResult,
  GattServiceProviderAdvertisingParameters,
  GattLocalService,
  GattLocalCharacteristicParameters,
  GattLocalCharacteristic,
  GattLocalCharacteristicResult,
  constants
} = require('..')

const SERVICE = 'b4e6d3e0-5c8f-4d2b-af30-7e9c2d1f8053'
const READ = 'b4e6d3e1-5c8f-4d2b-af30-7e9c2d1f8053'
const WRITE = 'b4e6d3e2-5c8f-4d2b-af30-7e9c2d1f8053'

const { advertisementStatus, characteristicProperties, protectionLevel } = constants

const isCI = !!env.CI

hook('setup', { skip: isCI }, async (t) => {
  const adapter = await BluetoothAdapter.getDefaultAsync()

  t.ok(adapter !== null && adapter.isPeripheralRoleSupported, 'the adapter has the peripheral role')
})

test('GattServiceProvider cannot be constructed directly', (t) => {
  t.exception.all(() => new GattServiceProvider(), /cannot be constructed directly/)
})

test('GattServiceProviderResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattServiceProviderResult(), /cannot be constructed directly/)
})

test('GattLocalService cannot be constructed directly', (t) => {
  t.exception.all(() => new GattLocalService(), /cannot be constructed directly/)
})

test('GattLocalCharacteristicResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattLocalCharacteristicResult(), /cannot be constructed directly/)
})

test('GattLocalCharacteristic cannot be constructed directly', (t) => {
  t.exception.all(() => new GattLocalCharacteristic(), /cannot be constructed directly/)
})

test('createAsync rejects invalid arguments', async (t) => {
  await t.exception.all(GattServiceProvider.createAsync('180d'), TypeError)
  await t.exception.all(GattServiceProvider.createAsync(), TypeError)
})

test('GattLocalCharacteristicParameters starts from WinRT defaults', (t) => {
  const parameters = new GattLocalCharacteristicParameters()

  t.is(parameters.characteristicProperties, characteristicProperties.NONE)
  t.is(parameters.readProtectionLevel, protectionLevel.PLAIN)
  t.is(parameters.writeProtectionLevel, protectionLevel.PLAIN)
  t.is(parameters.staticValue, null)

  parameters.characteristicProperties =
    characteristicProperties.READ | characteristicProperties.NOTIFY
  parameters.readProtectionLevel = protectionLevel.AUTHENTICATION_REQUIRED
  parameters.writeProtectionLevel = protectionLevel.ENCRYPTION_REQUIRED

  t.is(
    parameters.characteristicProperties,
    characteristicProperties.READ | characteristicProperties.NOTIFY
  )
  t.is(parameters.readProtectionLevel, protectionLevel.AUTHENTICATION_REQUIRED)
  t.is(parameters.writeProtectionLevel, protectionLevel.ENCRYPTION_REQUIRED)
})

test('GattLocalCharacteristicParameters rejects an invalid characteristicProperties', (t) => {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = characteristicProperties.READ

  t.exception.all(() => {
    parameters.characteristicProperties = -1
  }, RangeError)

  t.is(parameters.characteristicProperties, characteristicProperties.READ)
})

test('GattLocalCharacteristicParameters rejects an invalid readProtectionLevel', (t) => {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.readProtectionLevel = protectionLevel.ENCRYPTION_REQUIRED

  t.exception.all(() => {
    parameters.readProtectionLevel = 9
  }, RangeError)

  t.is(parameters.readProtectionLevel, protectionLevel.ENCRYPTION_REQUIRED)
})

test('GattLocalCharacteristicParameters rejects an invalid writeProtectionLevel', (t) => {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.writeProtectionLevel = protectionLevel.AUTHENTICATION_REQUIRED

  t.exception.all(() => {
    parameters.writeProtectionLevel = '0'
  }, TypeError)

  t.is(parameters.writeProtectionLevel, protectionLevel.AUTHENTICATION_REQUIRED)
})

test('GattLocalCharacteristicParameters rejects an invalid staticValue', (t) => {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.staticValue = new Uint8Array([1, 2, 3])

  t.exception.all(() => {
    parameters.staticValue = [1]
  }, TypeError)

  t.alike(parameters.staticValue, new Uint8Array([1, 2, 3]))
})

test('GattLocalCharacteristicParameters copies the static value in and out', (t) => {
  const parameters = new GattLocalCharacteristicParameters()
  const value = new Uint8Array([1, 2, 3])

  parameters.staticValue = value
  value[0] = 9

  // Each read is a copy: changing it changes nothing stored.
  parameters.staticValue[1] = 9

  t.alike(parameters.staticValue, new Uint8Array([1, 2, 3]))

  parameters.staticValue = null

  t.is(parameters.staticValue, null)
})

test('createAsync creates a provider and its service', { skip: isCI }, async (t) => {
  const result = await GattServiceProvider.createAsync(SERVICE)

  t.ok(result instanceof GattServiceProviderResult)
  t.is(result.error, constants.bluetoothError.SUCCESS)
  t.ok(result.serviceProvider instanceof GattServiceProvider)
  t.ok(result.serviceProvider.service instanceof GattLocalService)
  t.is(result.serviceProvider.service, result.serviceProvider.service)
  t.is(result.serviceProvider.service.uuid, SERVICE)
  t.is(result.serviceProvider.service.characteristics.length, 0)
})

test('createCharacteristicAsync rejects an invalid UUID', { skip: isCI }, async (t) => {
  const service = await createService()

  await t.exception.all(
    service.createCharacteristicAsync('2a00', parametersFor(characteristicProperties.READ)),
    TypeError
  )
})

test('createCharacteristicAsync rejects parameters of another type', { skip: isCI }, async (t) => {
  const service = await createService()

  await t.exception.all(
    service.createCharacteristicAsync(READ, { characteristicProperties: 2 }),
    TypeError
  )
})

test('createCharacteristicAsync creates what the parameters say', { skip: isCI }, async (t) => {
  const service = await createService()

  const result = await service.createCharacteristicAsync(
    WRITE,
    parametersFor(characteristicProperties.WRITE | characteristicProperties.NOTIFY, {
      readProtectionLevel: protectionLevel.AUTHENTICATION_REQUIRED,
      writeProtectionLevel: protectionLevel.ENCRYPTION_REQUIRED
    })
  )
  const { characteristic } = result

  t.ok(result instanceof GattLocalCharacteristicResult)
  t.is(result.error, constants.bluetoothError.SUCCESS)
  t.ok(characteristic instanceof GattLocalCharacteristic)
  t.is(characteristic.uuid, WRITE)
  t.is(
    characteristic.characteristicProperties,
    characteristicProperties.WRITE | characteristicProperties.NOTIFY
  )
  t.is(characteristic.readProtectionLevel, protectionLevel.AUTHENTICATION_REQUIRED)
  t.is(characteristic.writeProtectionLevel, protectionLevel.ENCRYPTION_REQUIRED)
  t.is(characteristic.staticValue, null)
})

test('a static value reads back', { skip: isCI }, async (t) => {
  const service = await createService()

  const { characteristic } = await service.createCharacteristicAsync(
    READ,
    parametersFor(characteristicProperties.READ, { staticValue: new Uint8Array([1, 2, 3]) })
  )

  // Each read is a copy: changing it changes nothing stored.
  characteristic.staticValue[0] = 9

  t.alike(characteristic.staticValue, new Uint8Array([1, 2, 3]))
})

test('the service reads its characteristics when asked', { skip: isCI }, async (t) => {
  const service = await createService()
  const before = service.characteristics

  await service.createCharacteristicAsync(READ, parametersFor(characteristicProperties.READ))
  await service.createCharacteristicAsync(WRITE, parametersFor(characteristicProperties.WRITE))

  const after = service.characteristics

  t.is(before.length, 0)
  t.ok(Object.isFrozen(after))
  t.ok(after.every((c) => c instanceof GattLocalCharacteristic))
  t.alike(
    after.map((c) => c.uuid),
    [READ, WRITE]
  )
})

test(
  'a retained service or characteristic keeps its provider',
  { skip: isCI || typeof gc !== 'function' },
  async (t) => {
    const service = await retained('service')
    const characteristic = await retained('characteristic')
    const nothing = await retained(null)

    await settle()

    t.ok(service.provider.deref(), 'the service keeps its provider')
    t.ok(characteristic.provider.deref(), 'the characteristic keeps its provider')
    t.is(nothing.provider.deref(), undefined, 'an unreferenced provider is collected')

    const { error } = await service.kept.createCharacteristicAsync(
      WRITE,
      parametersFor(characteristicProperties.WRITE)
    )

    t.is(error, constants.bluetoothError.SUCCESS)
    t.is(characteristic.kept.uuid, READ)
  }
)

test('GattServiceProviderAdvertisingParameters starts from WinRT defaults', (t) => {
  const parameters = new GattServiceProviderAdvertisingParameters()

  t.is(parameters.isConnectable, false)
  t.is(parameters.isDiscoverable, false)
  t.is(parameters.serviceData, null)

  parameters.isConnectable = true

  t.is(parameters.isConnectable, true)
  t.is(parameters.isDiscoverable, false)

  parameters.isDiscoverable = true

  t.is(parameters.isDiscoverable, true)
})

test('GattServiceProviderAdvertisingParameters rejects an invalid isConnectable', (t) => {
  const parameters = new GattServiceProviderAdvertisingParameters()
  parameters.isConnectable = true

  t.exception.all(() => {
    parameters.isConnectable = 1
  }, TypeError)

  t.is(parameters.isConnectable, true)
})

test('GattServiceProviderAdvertisingParameters rejects an invalid isDiscoverable', (t) => {
  const parameters = new GattServiceProviderAdvertisingParameters()
  parameters.isDiscoverable = true

  t.exception.all(() => {
    parameters.isDiscoverable = 'yes'
  }, TypeError)

  t.is(parameters.isDiscoverable, true)
})

test('GattServiceProviderAdvertisingParameters rejects an invalid serviceData', (t) => {
  const parameters = new GattServiceProviderAdvertisingParameters()
  parameters.serviceData = new Uint8Array([0xab, 0xcd])

  t.exception.all(() => {
    parameters.serviceData = [1]
  }, TypeError)

  t.alike(parameters.serviceData, new Uint8Array([0xab, 0xcd]))
})

test('GattServiceProviderAdvertisingParameters copies the service data in and out', (t) => {
  const parameters = new GattServiceProviderAdvertisingParameters()
  const data = new Uint8Array([0xab, 0xcd])

  parameters.serviceData = data
  data[0] = 0

  // Each read is a copy: changing it changes nothing stored.
  parameters.serviceData[1] = 0

  t.alike(parameters.serviceData, new Uint8Array([0xab, 0xcd]))

  parameters.serviceData = null

  t.is(parameters.serviceData, null)
})

test('startAdvertising rejects invalid parameters', { skip: isCI }, async (t) => {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  t.teardown(() => serviceProvider.destroy())

  t.exception.all(() => serviceProvider.startAdvertising({ isConnectable: true }), TypeError)
})

test('advertising starts, with the status event', { skip: isCI }, async (t) => {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  t.teardown(() => serviceProvider.destroy())

  const running = new Promise((resolve) => {
    serviceProvider.on('advertisementStatusChanged', (changed) => {
      if (isRunning(changed.status)) resolve(changed)
    })
  })

  serviceProvider.startAdvertising(advertisingParameters())

  const changed = await within(running, 5000)

  t.ok(changed, 'a running status within 5 s')
  t.is(changed?.error, constants.bluetoothError.SUCCESS)
  t.ok(isRunning(serviceProvider.advertisementStatus))

  serviceProvider.stopAdvertising()
})

test('starting twice, or stopping when not started, throws', { skip: isCI }, async (t) => {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  t.teardown(() => serviceProvider.destroy())

  t.exception(() => serviceProvider.stopAdvertising(), /\(0x8000000E\)$/)

  serviceProvider.startAdvertising(advertisingParameters())

  t.exception(() => serviceProvider.startAdvertising(advertisingParameters()), /\(0x8000000E\)$/)

  serviceProvider.stopAdvertising()
})

test(
  'without parameters, startAdvertising uses the overload without them',
  { skip: isCI },
  async (t) => {
    const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
    t.teardown(() => serviceProvider.destroy())

    serviceProvider.startAdvertising()

    t.exception(() => serviceProvider.startAdvertising(), /\(0x8000000E\)$/)

    serviceProvider.stopAdvertising()
  }
)

test('advertising starts again after a stop', { skip: isCI }, async (t) => {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  t.teardown(() => serviceProvider.destroy())

  serviceProvider.startAdvertising(advertisingParameters())
  serviceProvider.stopAdvertising()
  serviceProvider.startAdvertising(advertisingParameters())

  t.exception(() => serviceProvider.startAdvertising(advertisingParameters()), /\(0x8000000E\)$/)

  serviceProvider.stopAdvertising()
})

test(
  'destroy drops the listeners, and the provider rejects starting again',
  { skip: isCI },
  async (t) => {
    const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)

    serviceProvider.startAdvertising(advertisingParameters())
    serviceProvider.on('advertisementStatusChanged', () => {})

    serviceProvider.destroy()
    serviceProvider.destroy()
    serviceProvider[Symbol.dispose]()

    t.is(serviceProvider.listenerCount('advertisementStatusChanged'), 0)
    t.exception(() => serviceProvider.startAdvertising(), /GattServiceProvider is destroyed/)
    t.exception(() => serviceProvider.stopAdvertising(), /GattServiceProvider is destroyed/)
    t.ok(serviceProvider.service instanceof GattLocalService)
  }
)

test('advertising keeps its thread alive', { skip: isCI }, async (t) => {
  const { started, exitedOnItsOwn } = await runAdvertisingThread(0, 3000)

  t.ok(started, 'start returned')
  t.absent(exitedOnItsOwn, 'still alive after 3 s')
})

test('stopping advertising lets its thread exit', { skip: isCI }, async (t) => {
  const { started, exitedOnItsOwn } = await runAdvertisingThread(1, 15000)

  t.ok(started, 'start returned')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

test(
  'a failing second start takes no second hold: one stop lets the thread exit',
  { skip: isCI },
  async (t) => {
    const { started, exitedOnItsOwn } = await runAdvertisingThread(4, 15000)

    t.ok(started, 'start returned')
    t.ok(exitedOnItsOwn, 'exited on its own')
  }
)

test(
  "a collected provider's finalizer lets its thread exit",
  { skip: isCI || typeof gc !== 'function' },
  async (t) => {
    const { started, exitedOnItsOwn } = await runAdvertisingThread(3, 15000)

    t.ok(started, 'start returned')
    t.ok(exitedOnItsOwn, 'exited on its own')
  }
)

test('destroying the provider lets its thread exit', { skip: isCI }, async (t) => {
  const { started, exitedOnItsOwn } = await runAdvertisingThread(2, 15000)

  t.ok(started, 'start returned')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

function parametersFor(properties, extra = {}) {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = properties
  Object.assign(parameters, extra)
  return parameters
}

async function createService() {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)

  return serviceProvider.service
}

async function retained(keep) {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
    READ,
    parametersFor(characteristicProperties.READ)
  )

  const kept =
    keep === 'service' ? serviceProvider.service : keep === 'characteristic' ? characteristic : null

  return { kept, provider: new WeakRef(serviceProvider) }
}

async function settle() {
  for (let i = 0; i < 10; i++) {
    gc()
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

function advertisingParameters() {
  const parameters = new GattServiceProviderAdvertisingParameters()
  parameters.isConnectable = true
  parameters.isDiscoverable = true
  return parameters
}

function isRunning(status) {
  return (
    status === advertisementStatus.STARTED ||
    status === advertisementStatus.STARTED_WITHOUT_ALL_ADVERTISEMENT_DATA
  )
}

function within(promise, ms) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms, null)
  })

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runAdvertisingThread(then, ms) {
  const state = new Int32Array(new SharedArrayBuffer(12))
  Atomics.store(state, 1, then)

  const thread = new Thread(require.resolve('./fixtures/service-provider-advertising.js'), {
    data: state.buffer
  })

  const deadline = Date.now() + ms

  while (Atomics.load(state, 0) === 0 && Date.now() < deadline) await sleep(100)

  const exitedOnItsOwn = Atomics.load(state, 0) === 1

  if (!exitedOnItsOwn) thread.terminate()

  thread.join()

  return { started: Atomics.load(state, 2) === 1, exitedOnItsOwn }
}
