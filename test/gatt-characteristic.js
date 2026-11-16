const { test, hook } = require('brittle')
const env = require('bare-env')
const {
  BluetoothLEDevice,
  GattCharacteristic,
  GattCharacteristicsResult,
  constants
} = require('..')

const address = env.BARE_BLUETOOTH_TEST_ADDRESS
  ? BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  : null

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ABSENT = '00001234-0000-1000-8000-00805f9b34fb'

test('GattCharacteristic cannot be constructed directly', (t) => {
  t.exception.all(() => new GattCharacteristic(), /cannot be constructed directly/)
})

test('GattCharacteristicsResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattCharacteristicsResult(), /cannot be constructed directly/)
})

let device = null
let service = null

hook('setup', { skip: address === null }, async (t) => {
  device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)

  t.ok(device instanceof BluetoothLEDevice, 'Windows knows the peripheral')

  if (device === null) throw new Error('Windows does not know the peripheral address')

  const { status, services } = await device.getGattServicesAsync(constants.cacheMode.UNCACHED)

  t.is(status, constants.gattCommunicationStatus.SUCCESS, 'the discovery reaches the peripheral')

  for (const candidate of services) {
    const { characteristics } = await candidate.getCharacteristicsAsync()

    if (characteristics.length > 0) {
      service = candidate
      break
    }
  }

  t.ok(service, 'a service with characteristics')

  if (service === null) throw new Error('The peripheral has no service with characteristics')
})

test(
  'characteristic discovery rejects invalid arguments',
  { skip: address === null },
  async (t) => {
    await t.exception.all(service.getCharacteristicsAsync(null), TypeError)
    await t.exception.all(service.getCharacteristicsAsync(7), RangeError)
    await t.exception.all(service.getCharacteristicsForUuidAsync('2a00'), TypeError)
    await t.exception.all(service.getCharacteristicsForUuidAsync(ABSENT, null), TypeError)
    await t.exception.all(service.getCharacteristicsForUuidAsync(ABSENT, 7), RangeError)
  }
)

test(
  'getCharacteristicsAsync returns the characteristics',
  { skip: address === null },
  async (t) => {
    const result = await service.getCharacteristicsAsync(constants.cacheMode.UNCACHED)

    const known = Object.values(constants.characteristicProperties).reduce(
      (all, flag) => all | flag
    )

    t.ok(result instanceof GattCharacteristicsResult)
    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.is(result.protocolError, null)
    t.ok(
      Object.isFrozen(result.characteristics) && result.characteristics === result.characteristics
    )
    t.ok(result.characteristics.length > 0)
    t.ok(result.characteristics.every((c) => c instanceof GattCharacteristic))
    t.ok(result.characteristics.every((c) => UUID.test(c.uuid) && c.attributeHandle > 0))
    t.ok(
      result.characteristics.every(
        (c) =>
          Number.isInteger(c.characteristicProperties) &&
          (c.characteristicProperties & ~known) === 0
      )
    )
    t.ok(
      result.characteristics.some(
        (c) => c.characteristicProperties !== constants.characteristicProperties.NONE
      )
    )
  }
)

test(
  'getCharacteristicsForUuidAsync finds a present characteristic',
  { skip: address === null },
  async (t) => {
    const { characteristics } = await service.getCharacteristicsAsync(constants.cacheMode.CACHED)
    const uuid = characteristics[0].uuid

    const result = await service.getCharacteristicsForUuidAsync(uuid)

    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.ok(result.characteristics.length > 0 && result.characteristics.every((c) => c.uuid === uuid))
  }
)

test(
  'getCharacteristicsForUuidAsync finds no absent characteristic',
  { skip: address === null },
  async (t) => {
    const result = await service.getCharacteristicsForUuidAsync(
      ABSENT,
      constants.cacheMode.UNCACHED
    )

    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.is(result.characteristics.length, 0)
  }
)

test(
  "a characteristic's getters still read after its service is destroyed",
  { skip: address === null },
  async (t) => {
    const { characteristics } = await service.getCharacteristicsAsync()
    const [characteristic] = characteristics
    const { uuid, attributeHandle, characteristicProperties } = characteristic

    service.destroy()

    t.is(characteristic.uuid, uuid)
    t.is(characteristic.attributeHandle, attributeHandle)
    t.is(characteristic.characteristicProperties, characteristicProperties)
  }
)

test('discovery on a destroyed service rejects', { skip: address === null }, async (t) => {
  service.destroy()

  await t.exception(service.getCharacteristicsAsync(), /GattDeviceService is destroyed/)
  await t.exception(
    service.getCharacteristicsForUuidAsync(ABSENT),
    /GattDeviceService is destroyed/
  )
})

hook('teardown', { skip: address === null }, () => {
  if (service) service.destroy()
  if (device) device.destroy()
})
