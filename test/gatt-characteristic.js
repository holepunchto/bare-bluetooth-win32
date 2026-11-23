const { test, hook } = require('brittle')
const env = require('bare-env')
const Thread = require('bare-thread')
const {
  BluetoothLEDevice,
  GattCharacteristic,
  GattCharacteristicsResult,
  GattReadResult,
  GattWriteResult,
  constants
} = require('..')

const address = env.BARE_BLUETOOTH_TEST_ADDRESS
  ? BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  : null

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ABSENT = '00001234-0000-1000-8000-00805f9b34fb'
const SERVICE = 'a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const HELLO = 'a3f5c2d1-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const STORE = 'a3f5c2d2-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const INDICATE = 'a3f5c2d3-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const CCCD = constants.clientCharacteristicConfigurationDescriptorValue
const REFUSE = 'a3f5c2d4-4b7e-4c1a-9e2f-6d8b1c0e7f42'

test('GattCharacteristic cannot be constructed directly', (t) => {
  t.exception.all(() => new GattCharacteristic({}), /cannot be constructed directly/)
})

test('GattCharacteristicsResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattCharacteristicsResult(), /cannot be constructed directly/)
})

test('GattReadResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattReadResult(), /cannot be constructed directly/)
})

test('GattWriteResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattWriteResult(), /cannot be constructed directly/)
})

let device = null
let service = null

hook('setup', { skip: address === null }, async (t) => {
  device = await BluetoothLEDevice.fromBluetoothAddressAsync(address)

  t.ok(device instanceof BluetoothLEDevice, 'Windows knows the peripheral')

  if (device === null) throw new Error('Windows does not know the peripheral address')

  const { status, services } = await device.getGattServicesForUuidAsync(
    SERVICE,
    constants.cacheMode.UNCACHED
  )

  t.is(status, constants.gattCommunicationStatus.SUCCESS, 'the discovery reaches the peripheral')

  service = services.length > 0 ? services[0] : null

  t.ok(service, 'the test service')

  if (service === null) throw new Error('The peripheral does not run the test server')

  // A cached discovery first: in a fresh process an uncached one as the first
  // characteristic discovery never completed (spike 5). It also fills the cache
  // the exit test's thread reads.
  await service.getCharacteristicsAsync(constants.cacheMode.CACHED)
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
    t.is(result.protocolError, undefined)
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

test('readValueAsync rejects invalid arguments', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(STORE)

  await t.exception.all(characteristic.readValueAsync(null), TypeError)
  await t.exception.all(characteristic.readValueAsync(7), RangeError)
})

test(
  'writeValueWithResultAsync rejects a value that is not a Uint8Array',
  { skip: address === null },
  async (t) => {
    const characteristic = await characteristicFor(STORE)

    await t.exception.all(characteristic.writeValueWithResultAsync([1]), TypeError)
  }
)

test(
  'writeValueWithResultAsync rejects a write option that is not a number',
  { skip: address === null },
  async (t) => {
    const characteristic = await characteristicFor(STORE)

    await t.exception.all(
      characteristic.writeValueWithResultAsync(new Uint8Array(1), null),
      TypeError
    )
  }
)

test(
  'writeValueWithResultAsync rejects an unknown write option',
  { skip: address === null },
  async (t) => {
    const characteristic = await characteristicFor(STORE)

    await t.exception.all(
      characteristic.writeValueWithResultAsync(new Uint8Array(1), 7),
      RangeError
    )
  }
)

test('readValueAsync reads the value', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(HELLO)

  const result = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)

  t.ok(result instanceof GattReadResult)
  t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
  t.is(result.protocolError, undefined)
  t.ok(result.value instanceof Uint8Array && /^hello \d+$/.test(text(result.value)))
})

test('readValueAsync reads without a cache mode', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(HELLO)

  const result = await characteristic.readValueAsync()

  t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
  t.ok(/^hello \d+$/.test(text(result.value)))
})

test('a cached read answers from the last value read', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(HELLO)

  const uncached = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)
  const cached = await characteristic.readValueAsync(constants.cacheMode.CACHED)

  t.is(text(cached.value), text(uncached.value))
})

test('uncached reads reach the peripheral each time', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(HELLO)

  const first = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)
  const second = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)

  t.not(text(second.value), text(first.value))
})

test('writeValueWithResultAsync writes with response', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(STORE)
  const value = new Uint8Array([0x77, 0x01])

  const result = await characteristic.writeValueWithResultAsync(
    value,
    constants.writeOption.WRITE_WITH_RESPONSE
  )

  t.ok(result instanceof GattWriteResult)
  t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
  t.is(result.protocolError, undefined)
  t.alike((await characteristic.readValueAsync(constants.cacheMode.UNCACHED)).value, value)
})

test('writeValueWithResultAsync writes without response', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(STORE)
  const value = new Uint8Array([0x6e, 0x02])

  const result = await characteristic.writeValueWithResultAsync(
    value,
    constants.writeOption.WRITE_WITHOUT_RESPONSE
  )

  t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
  t.alike(await readUntil(characteristic, value), value)
})

test(
  'writeValueWithResultAsync writes without a write option',
  { skip: address === null },
  async (t) => {
    const characteristic = await characteristicFor(STORE)
    const value = new Uint8Array([0x6f, 0x03])

    const result = await characteristic.writeValueWithResultAsync(value)

    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.alike((await characteristic.readValueAsync(constants.cacheMode.UNCACHED)).value, value)
  }
)

test(
  "a write without response doesn't surface the peripheral's protocol error",
  { skip: address === null },
  async (t) => {
    const characteristic = await characteristicFor(REFUSE)

    const result = await characteristic.writeValueWithResultAsync(
      new Uint8Array([1]),
      constants.writeOption.WRITE_WITHOUT_RESPONSE
    )

    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.is(result.protocolError, undefined)
  }
)

test('a refused read resolves with the protocol error', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(REFUSE)

  const result = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)

  t.is(result.status, constants.gattCommunicationStatus.PROTOCOL_ERROR)
  t.is(result.protocolError, constants.gattProtocolError.READ_NOT_PERMITTED)
  t.is(result.value.byteLength, 0)
})

test('a refused write resolves with the protocol error', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(REFUSE)

  for (const writeOption of [undefined, constants.writeOption.WRITE_WITH_RESPONSE]) {
    const result = await characteristic.writeValueWithResultAsync(new Uint8Array([1]), writeOption)

    t.is(result.status, constants.gattCommunicationStatus.PROTOCOL_ERROR)
    t.is(result.protocolError, constants.gattProtocolError.WRITE_NOT_PERMITTED)
  }
})

test('the CCCD write rejects invalid arguments', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(HELLO)

  await t.exception.all(
    characteristic.writeClientCharacteristicConfigurationDescriptorWithResultAsync(),
    TypeError
  )
  await t.exception.all(
    characteristic.writeClientCharacteristicConfigurationDescriptorWithResultAsync(7),
    RangeError
  )
})

test('notifications arrive after the CCCD write NOTIFY', { skip: address === null }, async (t) => {
  t.plan(7)

  const characteristic = await characteristicFor(HELLO)
  const next = nextValueChanged(characteristic)

  try {
    const result = await writeCccd(characteristic, CCCD.NOTIFY)
    const valueChanged = await within(next, 5000)

    t.ok(result instanceof GattWriteResult)
    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.is(result.protocolError, undefined)
    t.ok(valueChanged, 'a notification within 5 s')

    if (valueChanged) {
      t.ok(valueChanged.characteristicValue instanceof Uint8Array)
      t.ok(/^tick \d+$/.test(text(valueChanged.characteristicValue)))
      t.ok(Math.abs(valueChanged.timestamp - Date.now()) < 60000, 'Unix-epoch milliseconds')
    }
  } finally {
    await writeCccd(characteristic, CCCD.NONE)
    characteristic.destroy()
  }
})

test('indications arrive after the CCCD write INDICATE', { skip: address === null }, async (t) => {
  t.plan(3)

  const characteristic = await characteristicFor(INDICATE)
  const next = nextValueChanged(characteristic)

  try {
    const result = await writeCccd(characteristic, CCCD.INDICATE)
    const valueChanged = await within(next, 5000)

    t.is(result.status, constants.gattCommunicationStatus.SUCCESS)
    t.ok(valueChanged, 'an indication within 5 s')

    if (valueChanged) t.ok(/^tock \d+$/.test(text(valueChanged.characteristicValue)))
  } finally {
    await writeCccd(characteristic, CCCD.NONE)
    characteristic.destroy()
  }
})

test('the CCCD write NONE stops the notifications', { skip: address === null }, async (t) => {
  const characteristic = await characteristicFor(HELLO)

  let count = 0
  const next = nextValueChanged(characteristic)
  characteristic.on('valueChanged', () => count++)

  try {
    await writeCccd(characteristic, CCCD.NOTIFY)
    await within(next, 5000)
  } finally {
    await writeCccd(characteristic, CCCD.NONE)
  }

  await sleep(500)

  const after = count
  await sleep(2500)

  characteristic.destroy()

  t.ok(after > 0, 'notified before NONE')
  t.is(count, after, 'nothing after NONE')
})

test(
  'removing the last listener writes nothing, and a new listener subscribes again',
  { skip: address === null },
  async (t) => {
    t.plan(1)

    const characteristic = await characteristicFor(HELLO)
    const onvaluechanged = () => {}

    try {
      characteristic.on('valueChanged', onvaluechanged)
      await writeCccd(characteristic, CCCD.NOTIFY)
      await within(nextValueChanged(characteristic), 5000)

      characteristic.off('valueChanged', onvaluechanged)

      const again = await within(nextValueChanged(characteristic), 5000)

      t.ok(again, 'a value after the new listener, with no second CCCD write')
    } finally {
      await writeCccd(characteristic, CCCD.NONE)
      characteristic.destroy()
    }
  }
)

test(
  'destroy turns valueChanged off for good, and everything else keeps working',
  { skip: address === null },
  async (t) => {
    const characteristic = await characteristicFor(HELLO)
    const { uuid, attributeHandle } = characteristic

    let late = 0
    let none = null

    try {
      const first = nextValueChanged(characteristic)
      await writeCccd(characteristic, CCCD.NOTIFY)
      await within(first, 5000)

      characteristic.destroy()
      characteristic.destroy()
      characteristic[Symbol.dispose]()
      characteristic.on('valueChanged', () => late++)

      await sleep(2500) // the peripheral keeps notifying every second

      none = await writeCccd(characteristic, CCCD.NONE)
    } finally {
      if (none === null) await writeCccd(characteristic, CCCD.NONE)
    }

    const read = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)

    t.is(late, 0, 'nothing after destroy, with the peripheral still notifying')
    t.is(none.status, constants.gattCommunicationStatus.SUCCESS)
    t.is(read.status, constants.gattCommunicationStatus.SUCCESS)
    t.is(characteristic.uuid, uuid)
    t.is(characteristic.attributeHandle, attributeHandle)
  }
)

test(
  'after its service is destroyed a characteristic still reads its getters, and its operations reject',
  { skip: address === null },
  async (t) => {
    const characteristic = await characteristicFor(STORE)
    const { uuid, attributeHandle, characteristicProperties } = characteristic

    service.destroy()

    t.is(characteristic.uuid, uuid)
    t.is(characteristic.attributeHandle, attributeHandle)
    t.is(characteristic.characteristicProperties, characteristicProperties)
    await t.exception(characteristic.readValueAsync(), /\(0x80000013\)$/)
    await t.exception(
      characteristic.writeValueWithResultAsync(new Uint8Array([1])),
      /\(0x80000013\)$/
    )
    await t.exception(writeCccd(characteristic, CCCD.NONE), /\(0x80000013\)$/)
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

test('removing the last listener lets its thread exit', { skip: address === null }, async (t) => {
  service.destroy()
  device.destroy()

  const state = new Int32Array(new SharedArrayBuffer(8))

  const thread = new Thread(require.resolve('./fixtures/characteristic-listener-removed.js'), {
    data: state.buffer
  })

  const deadline = Date.now() + 15000

  while (Atomics.load(state, 0) === 0 && Date.now() < deadline) {
    await sleep(100)
  }

  const exitedOnItsOwn = Atomics.load(state, 0) === 1

  if (!exitedOnItsOwn) thread.terminate()

  thread.join()

  t.is(Atomics.load(state, 1), 0, 'the thread reached its characteristic')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

hook('teardown', { skip: address === null }, () => {
  if (service) service.destroy()
  if (device) device.destroy()
})

async function characteristicFor(uuid) {
  const { characteristics } = await service.getCharacteristicsForUuidAsync(uuid)

  return characteristics[0]
}

function text(value) {
  return String.fromCharCode(...value)
}

function within(promise, ms) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms, null)
  })

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function nextValueChanged(characteristic) {
  return new Promise((resolve) => characteristic.once('valueChanged', resolve))
}

function writeCccd(characteristic, value) {
  return characteristic.writeClientCharacteristicConfigurationDescriptorWithResultAsync(value)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// A write without response isn't acknowledged: a read right after it can reach the peripheral
// first. Read until the value is there, for at most a second.
async function readUntil(characteristic, value) {
  const expected = text(value)

  let result
  for (let i = 0; i < 20; i++) {
    result = await characteristic.readValueAsync(constants.cacheMode.UNCACHED)
    if (text(result.value) === expected) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  return result.value
}
