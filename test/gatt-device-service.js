const { test, hook } = require('brittle')
const env = require('bare-env')
const { BluetoothLEDevice, GattDeviceService, GattDeviceServicesResult, constants } = require('..')

const address = env.BARE_BLUETOOTH_TEST_ADDRESS
  ? BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  : null

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ABSENT = '00001234-0000-1000-8000-00805f9b34fb'

test('GattDeviceService and GattDeviceServicesResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattDeviceService(), /cannot be constructed directly/)
  t.exception.all(() => new GattDeviceServicesResult(), /cannot be constructed directly/)
})

let device = null

const unhook = hook('setup', { skip: address === null }, async (t) => {
  device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)

  t.ok(device instanceof BluetoothLEDevice, 'Windows knows the peripheral')

  if (device === null) throw new Error('Windows does not know the peripheral address')
})

test('discovery rejects invalid arguments', { skip: address === null }, async (t) => {
  await t.exception.all(device.getGattServicesAsync(null), TypeError)
  await t.exception.all(device.getGattServicesAsync(7), RangeError)
  await t.exception.all(device.getGattServicesForUuidAsync('180a'), TypeError)
  await t.exception.all(device.getGattServicesForUuidAsync(ABSENT, null), TypeError)
  await t.exception.all(device.getGattServicesForUuidAsync(ABSENT, 7), RangeError)
})

test('the first discovery connects the device', { skip: address === null }, async (t) => {
  const { CONNECTED } = constants.connectionStatus
  const startedConnected = device.connectionStatus === CONNECTED

  let resolveConnected

  const connected = new Promise((resolve) => {
    resolveConnected = resolve
  })

  const onconnectionstatuschanged = () => {
    if (device.connectionStatus === CONNECTED) resolveConnected(true)
  }

  device.on('connectionStatusChanged', onconnectionstatuschanged)

  await device.getGattServicesAsync(constants.cacheMode.UNCACHED)

  if (!startedConnected) {
    let timer
    const timeout = new Promise((resolve) => {
      timer = setTimeout(resolve, 5000, false)
    })

    t.ok(await Promise.race([connected, timeout]), "'connectionStatusChanged' to connected")

    clearTimeout(timer)
  }

  t.is(device.connectionStatus, CONNECTED)

  device.off('connectionStatusChanged', onconnectionstatuschanged)
})

test('getGattServicesAsync returns the services', { skip: address === null }, async (t) => {
  const result = await device.getGattServicesAsync()

  t.ok(result instanceof GattDeviceServicesResult)
  t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
  t.is(result.protocolError, undefined)
  t.ok(Object.isFrozen(result.services) && result.services === result.services)
  t.ok(result.services.length > 0)
  t.ok(result.services.every((s) => s instanceof GattDeviceService))
  t.ok(result.services.every((s) => UUID.test(s.uuid) && s.attributeHandle > 0))
})

test(
  'getGattServicesForUuidAsync finds a present service',
  { skip: address === null },
  async (t) => {
    const { services } = await device.getGattServicesAsync()
    const uuid = services[0].uuid

    const result = await device.getGattServicesForUuidAsync(uuid)

    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.ok(result.services.some((s) => s.uuid === uuid))
  }
)

test(
  'getGattServicesForUuidAsync finds no absent service',
  { skip: address === null },
  async (t) => {
    const result = await device.getGattServicesForUuidAsync(ABSENT, constants.cacheMode.UNCACHED)

    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.is(result.services.length, 0)
  }
)

test(
  'a destroyed service throws, and the next discovery returns a fresh one',
  { skip: address === null },
  async (t) => {
    const { services } = await device.getGattServicesAsync()
    const [service] = services
    const uuid = service.uuid

    service.destroy()
    service.destroy()

    t.exception(() => service.uuid, /GattDeviceService is destroyed/)
    t.exception(() => service.attributeHandle, /GattDeviceService is destroyed/)

    const fresh = await device.getGattServicesForUuidAsync(uuid, constants.cacheMode.CACHED)

    t.is(fresh.services[0].uuid, uuid, 'a new discovery returns a working service')

    fresh.services[0][Symbol.dispose]()

    t.exception(() => fresh.services[0].uuid, /GattDeviceService is destroyed/)
  }
)

test('discovery on a destroyed device rejects', { skip: address === null }, async (t) => {
  device.destroy()

  await t.exception(device.getGattServicesAsync(), /BluetoothLEDevice is destroyed/)
  await t.exception(device.getGattServicesForUuidAsync(ABSENT), /BluetoothLEDevice is destroyed/)
})

unhook('teardown', { skip: address === null }, () => {
  if (device) device.destroy()
})
