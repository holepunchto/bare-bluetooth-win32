/* global gc */
const { test, hook } = require('brittle')
const env = require('bare-env')
const { runFixture } = require('./helpers/thread')
const { slot, SLOTS, events, action, readParameters } = require('./helpers/local-characteristic')
const {
  BluetoothAdapter,
  GattServiceProvider,
  GattReadRequestedEventArgs,
  GattReadRequest,
  GattWriteRequestedEventArgs,
  GattWriteRequest
} = require('..')

const SERVICE = 'b4e6d3e0-5c8f-4d2b-af30-7e9c2d1f8053'
const READ = 'b4e6d3e1-5c8f-4d2b-af30-7e9c2d1f8053'

const isCI = !!env.CI

const unhook = hook('setup', { skip: isCI }, async (t) => {
  const adapter = await BluetoothAdapter.getDefaultAsync()

  t.ok(adapter !== null && adapter.isPeripheralRoleSupported, 'the adapter has the peripheral role')
})

test('GattReadRequestedEventArgs cannot be constructed directly', (t) => {
  t.exception.all(() => new GattReadRequestedEventArgs(), /cannot be constructed directly/)
})

test('GattReadRequest cannot be constructed directly', (t) => {
  t.exception.all(() => new GattReadRequest(), /cannot be constructed directly/)
})

test('GattWriteRequestedEventArgs cannot be constructed directly', (t) => {
  t.exception.all(() => new GattWriteRequestedEventArgs(), /cannot be constructed directly/)
})

test('GattWriteRequest cannot be constructed directly', (t) => {
  t.exception.all(() => new GattWriteRequest(), /cannot be constructed directly/)
})

test('the creation result and the service list give the same object', { skip: isCI }, async (t) => {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
    READ,
    readParameters()
  )
  const [listed] = serviceProvider.service.characteristics

  t.is(listed, characteristic)
})

test('destroy turns readRequested off for good', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic()

  characteristic.on('readRequested', () => {})
  characteristic.destroy()
  characteristic.on('readRequested', () => {})

  t.is(characteristic.listenerCount('readRequested'), 1, 'the late listener is inert')
})

test('destroy can be called more than once', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic()

  characteristic.on('readRequested', () => {})
  characteristic.destroy()

  t.execution(() => {
    characteristic.destroy()
    characteristic[Symbol.dispose]()
  })
})

test('Symbol.dispose destroys the characteristic', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic()

  characteristic.on('readRequested', () => {})
  characteristic[Symbol.dispose]()

  t.is(characteristic.listenerCount('readRequested'), 0)
})

test('after destroy, the getters stay readable', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic()

  characteristic.destroy()

  t.is(characteristic.uuid, READ)
  t.is(characteristic.characteristicProperties, readParameters().characteristicProperties)
})

test('a readRequested listener keeps its thread alive', { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(action.KEEP, 3000)

  t.ok(listened, 'the thread listened')
  t.absent(exitedOnItsOwn, 'still alive after 3 s')
})

test('removing the last readRequested listener lets its thread exit', { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(action.REMOVE, 15000)

  t.ok(listened, 'the thread listened')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

test('destroying the characteristic lets its thread exit', { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(action.DESTROY, 15000)

  t.ok(listened, 'the thread listened')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

test("a collected characteristic's finalizer lets its thread exit", { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(action.COLLECT, 15000)

  t.ok(listened, 'the thread listened')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

test('a listener added again after removal keeps its thread alive', { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(action.ADD_AGAIN, 3000)

  t.ok(listened, 'the thread listened')
  t.absent(exitedOnItsOwn, 'still alive after 3 s')
})

test(
  'a listener added after removeAllListeners() keeps its thread alive',
  { skip: isCI },
  async (t) => {
    const { listened, exitedOnItsOwn } = await runListenerThread(action.ADD_AFTER_REMOVE_ALL, 3000)

    t.ok(listened, 'the thread listened')
    t.absent(exitedOnItsOwn, 'still alive after 3 s')
  }
)

test('a writeRequested listener keeps its thread alive', { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(action.KEEP, 3000, events.WRITE)

  t.ok(listened, 'the thread listened')
  t.absent(exitedOnItsOwn, 'still alive after 3 s')
})

test(
  'removing the last writeRequested listener lets its thread exit',
  { skip: isCI },
  async (t) => {
    const { listened, exitedOnItsOwn } = await runListenerThread(action.REMOVE, 15000, events.WRITE)

    t.ok(listened, 'the thread listened')
    t.ok(exitedOnItsOwn, 'exited on its own')
  }
)

test(
  "destroying the characteristic lets a writeRequested listener's thread exit",
  { skip: isCI },
  async (t) => {
    const { listened, exitedOnItsOwn } = await runListenerThread(
      action.DESTROY,
      15000,
      events.WRITE
    )

    t.ok(listened, 'the thread listened')
    t.ok(exitedOnItsOwn, 'exited on its own')
  }
)

test(
  "a collected characteristic's finalizer lets a writeRequested listener's thread exit",
  { skip: isCI },
  async (t) => {
    const { listened, exitedOnItsOwn } = await runListenerThread(
      action.COLLECT,
      15000,
      events.WRITE
    )

    t.ok(listened, 'the thread listened')
    t.ok(exitedOnItsOwn, 'exited on its own')
  }
)

test(
  'a writeRequested listener added after removeAllListeners() keeps its thread alive',
  { skip: isCI },
  async (t) => {
    const { listened, exitedOnItsOwn } = await runListenerThread(
      action.ADD_AFTER_REMOVE_ALL,
      3000,
      events.WRITE
    )

    t.ok(listened, 'the thread listened')
    t.absent(exitedOnItsOwn, 'still alive after 3 s')
  }
)

test(
  'removing the read listener keeps the thread alive for the write listener',
  { skip: isCI },
  async (t) => {
    const { listened, exitedOnItsOwn } = await runListenerThread(
      action.REMOVE_READ,
      3000,
      events.BOTH
    )

    t.ok(listened, 'the thread listened')
    t.absent(exitedOnItsOwn, 'still alive after 3 s')
  }
)

test(
  'removing the write listener keeps the thread alive for the read listener',
  { skip: isCI },
  async (t) => {
    const { listened, exitedOnItsOwn } = await runListenerThread(
      action.REMOVE_WRITE,
      3000,
      events.BOTH
    )

    t.ok(listened, 'the thread listened')
    t.absent(exitedOnItsOwn, 'still alive after 3 s')
  }
)

test('removing both listeners, read first, lets the thread exit', { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(
    action.REMOVE_READ_THEN_WRITE,
    15000,
    events.BOTH
  )

  t.ok(listened, 'the thread listened')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

test('removing both listeners, write first, lets the thread exit', { skip: isCI }, async (t) => {
  const { listened, exitedOnItsOwn } = await runListenerThread(
    action.REMOVE_WRITE_THEN_READ,
    15000,
    events.BOTH
  )

  t.ok(listened, 'the thread listened')
  t.ok(exitedOnItsOwn, 'exited on its own')
})

unhook()

async function createCharacteristic() {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
    READ,
    readParameters()
  )

  return characteristic
}

async function runListenerThread(afterListening, ms, eventsListened = events.READ) {
  const { state, exitedOnItsOwn } = await runFixture(
    require.resolve('./fixtures/local-characteristic-listener.js'),
    {
      size: SLOTS,
      setup: (shared) => {
        Atomics.store(shared, slot.ACTION, afterListening)
        Atomics.store(shared, slot.EVENTS, eventsListened)
      },
      ms
    }
  )

  return { listened: Atomics.load(state, slot.LISTENED) === 1, exitedOnItsOwn }
}
