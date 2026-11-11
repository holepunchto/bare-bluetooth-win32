const test = require('brittle')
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

test('GATT services of a peripheral', { skip: address === null }, async (t) => {
  const device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)

  t.ok(device instanceof BluetoothLEDevice, 'Windows knows the peripheral')

  t.teardown(() => device.destroy())

  await t.exception.all(device.getGattServicesAsync(null), TypeError)
  await t.exception.all(device.getGattServicesAsync(7), RangeError)
  await t.exception.all(device.getGattServicesForUuidAsync('180a'), TypeError)
  await t.exception.all(device.getGattServicesForUuidAsync(ABSENT, null), TypeError)
  await t.exception.all(device.getGattServicesForUuidAsync(ABSENT, 7), RangeError)

  const { CONNECTED } = constants.connectionStatus
  const startedConnected = device.connectionStatus === CONNECTED

  const connected = new Promise((resolve) => {
    device.on('connectionStatusChanged', () => {
      if (device.connectionStatus === CONNECTED) resolve(true)
    })
  })

  const result = await device.getGattServicesAsync(constants.cacheMode.UNCACHED)

  t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
  t.is(result.protocolError, null)
  t.ok(result instanceof GattDeviceServicesResult)
  t.ok(Object.isFrozen(result.services) && result.services === result.services)
  t.ok(result.services.length > 0)
  t.ok(result.services.every((s) => s instanceof GattDeviceService))
  t.ok(result.services.every((s) => UUID.test(s.uuid) && s.attributeHandle > 0))

  if (!startedConnected) {
    let timer
    const timeout = new Promise((resolve) => {
      timer = setTimeout(resolve, 5000, false)
    })

    t.ok(await Promise.race([connected, timeout]), "'connectionStatusChanged' to connected")

    clearTimeout(timer)
  }

  t.is(device.connectionStatus, CONNECTED)

  const [service] = result.services
  const uuid = service.uuid

  const hit = await device.getGattServicesForUuidAsync(uuid)

  t.is(hit.status, constants.gattCommunicationStatus.SUCCESS)
  t.ok(hit.services.some((s) => s.uuid === uuid))

  const miss = await device.getGattServicesForUuidAsync(ABSENT, constants.cacheMode.UNCACHED)

  t.is(miss.status, constants.gattCommunicationStatus.SUCCESS)
  t.is(miss.services.length, 0)

  service.destroy()
  service.destroy()

  t.exception(() => service.uuid, /GattDeviceService is destroyed/)
  t.exception(() => service.attributeHandle, /GattDeviceService is destroyed/)

  const fresh = await device.getGattServicesForUuidAsync(uuid, constants.cacheMode.CACHED)

  t.is(fresh.services[0].uuid, uuid, 'a new discovery returns a working service')

  fresh.services[0][Symbol.dispose]()

  t.exception(() => fresh.services[0].uuid, /GattDeviceService is destroyed/)

  device.destroy()

  await t.exception(device.getGattServicesAsync(), /BluetoothLEDevice is destroyed/)
  await t.exception(device.getGattServicesForUuidAsync(ABSENT), /BluetoothLEDevice is destroyed/)
})
