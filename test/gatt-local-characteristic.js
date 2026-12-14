/* global gc */
const { test, hook } = require('brittle')
const env = require('bare-env')
const { runFixture } = require('./helpers/thread')
const {
  slot,
  SLOTS,
  events,
  action,
  readParameters,
  notifyParameters
} = require('./helpers/local-characteristic')
const {
  BluetoothAdapter,
  GattServiceProvider,
  GattReadRequestedEventArgs,
  GattReadRequest,
  GattWriteRequestedEventArgs,
  GattWriteRequest,
  GattSubscribedClient,
  GattClientNotificationResult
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

const GattRequest = Object.getPrototypeOf(GattReadRequest)

test('the read and write requests share one base', (t) => {
  t.is(Object.getPrototypeOf(GattWriteRequest), GattRequest)
})

test('read args make a read request', (t) => {
  const read = GattRequest._from(
    null,
    1,
    { offset: 2, length: 3, state: 0 },
    GattReadRequestedEventArgs._from()
  )

  t.ok(read instanceof GattReadRequest)
  t.absent(read instanceof GattWriteRequest)
  t.is(read.offset, 2)
  t.is(read.length, 3)
})

test('write args make a write request', (t) => {
  const value = new Uint8Array([4])
  const write = GattRequest._from(
    null,
    5,
    { offset: 6, value, option: 7, state: 0 },
    GattWriteRequestedEventArgs._from()
  )

  t.ok(write instanceof GattWriteRequest)
  t.absent(write instanceof GattReadRequest)
  t.is(write.offset, 6)
  t.is(write.value, value)
  t.is(write.option, 7)
})

test('a request message names its event and makes its args', (t) => {
  const read = GattRequest._requested({ write: false })

  t.is(read.name, 'readRequested')
  t.ok(read.args instanceof GattReadRequestedEventArgs)

  const write = GattRequest._requested({ write: true })

  t.is(write.name, 'writeRequested')
  t.ok(write.args instanceof GattWriteRequestedEventArgs)
})

test('the request factory refuses other args', (t) => {
  for (const args of [null, undefined, {}]) {
    t.exception.all(
      () => GattRequest._from(null, 1, { offset: 0, length: 0, state: 0 }, args),
      TypeError
    )
  }
})

test('GattSubscribedClient cannot be constructed directly', (t) => {
  t.exception.all(() => new GattSubscribedClient(), /cannot be constructed directly/)
})

test('GattClientNotificationResult cannot be constructed directly', (t) => {
  t.exception.all(() => new GattClientNotificationResult(), /cannot be constructed directly/)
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
  const names = ['readRequested', 'writeRequested', 'subscribedClientsChanged']

  for (const name of names) characteristic.on(name, () => {})
  characteristic[Symbol.dispose]()

  for (const name of names) t.is(characteristic.listenerCount(name), 0, name)
})

test('after destroy, the getters stay readable', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic()

  characteristic.destroy()

  t.is(characteristic.uuid, READ)
  t.is(characteristic.characteristicProperties, readParameters().characteristicProperties)
  t.is(characteristic.subscribedClients.length, 0)
})

test('subscribedClients is a frozen empty array without a client', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic(notifyParameters())
  const clients = characteristic.subscribedClients

  t.is(clients.length, 0)
  t.ok(Object.isFrozen(clients))
})

test('notifyValueAsync with no client resolves an empty array', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic(notifyParameters())
  const results = await characteristic.notifyValueAsync(new Uint8Array([1]))

  t.is(results.length, 0)
  t.ok(Object.isFrozen(results))
})

test('a notification result without a client carries null', (t) => {
  for (const subscribedClient of [null, undefined]) {
    const result = GattClientNotificationResult._from({
      subscribedClient,
      status: 3,
      protocolError: 14,
      bytesSent: 7
    })

    t.ok(result instanceof GattClientNotificationResult)
    t.is(result.subscribedClient, null)
    t.is(result.status, 3)
    t.is(result.protocolError, 14)
    t.is(result.bytesSent, 7)
  }
})

test('a notification result refuses a given client of another type', (t) => {
  for (const subscribedClient of [null, {}, 0]) {
    t.exception.all(
      () => GattClientNotificationResult._from({ status: 0, bytesSent: 0 }, subscribedClient),
      TypeError
    )
  }
})

test('notifyValueAsync rejects a value that is not a Uint8Array', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic(notifyParameters())

  await t.exception.all(characteristic.notifyValueAsync([1]), TypeError)
})

test('notifyValueAsync rejects a client of another type', { skip: isCI }, async (t) => {
  const characteristic = await createCharacteristic(notifyParameters())

  for (const subscribedClient of [{}, null]) {
    await t.exception.all(
      characteristic.notifyValueAsync(new Uint8Array([1]), subscribedClient),
      TypeError
    )
  }
})

test('a readRequested listener keeps its thread alive', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(action.KEEP, 3000)

  t.ok(listened, 'the thread listened')
  t.absent(exited, 'still alive after 3 s')
})

test('removing the last readRequested listener lets its thread exit', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(action.REMOVE, 15000)

  t.ok(listened, 'the thread listened')
  t.ok(exited, 'exited on its own')
})

test('destroying the characteristic lets its thread exit', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(action.DESTROY, 15000)

  t.ok(listened, 'the thread listened')
  t.ok(exited, 'exited on its own')
})

test("a collected characteristic's finalizer lets its thread exit", { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(action.COLLECT, 15000)

  t.ok(listened, 'the thread listened')
  t.ok(exited, 'exited on its own')
})

test('a listener added again after removal keeps its thread alive', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(action.ADD_AGAIN, 3000)

  t.ok(listened, 'the thread listened')
  t.absent(exited, 'still alive after 3 s')
})

test(
  'a listener added after removeAllListeners() keeps its thread alive',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.ADD_AFTER_REMOVE_ALL, 3000)

    t.ok(listened, 'the thread listened')
    t.absent(exited, 'still alive after 3 s')
  }
)

test('a writeRequested listener keeps its thread alive', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(action.KEEP, 3000, events.WRITE)

  t.ok(listened, 'the thread listened')
  t.absent(exited, 'still alive after 3 s')
})

test(
  'removing the last writeRequested listener lets its thread exit',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.REMOVE, 15000, events.WRITE)

    t.ok(listened, 'the thread listened')
    t.ok(exited, 'exited on its own')
  }
)

test(
  "destroying the characteristic lets a writeRequested listener's thread exit",
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.DESTROY, 15000, events.WRITE)

    t.ok(listened, 'the thread listened')
    t.ok(exited, 'exited on its own')
  }
)

test(
  "a collected characteristic's finalizer lets a writeRequested listener's thread exit",
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.COLLECT, 15000, events.WRITE)

    t.ok(listened, 'the thread listened')
    t.ok(exited, 'exited on its own')
  }
)

test(
  'a writeRequested listener added after removeAllListeners() keeps its thread alive',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(
      action.ADD_AFTER_REMOVE_ALL,
      3000,
      events.WRITE
    )

    t.ok(listened, 'the thread listened')
    t.absent(exited, 'still alive after 3 s')
  }
)

test(
  'removing the read listener keeps the thread alive for the write listener',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.REMOVE_READ, 3000, events.BOTH)

    t.ok(listened, 'the thread listened')
    t.absent(exited, 'still alive after 3 s')
  }
)

test(
  'removing the write listener keeps the thread alive for the read listener',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.REMOVE_WRITE, 3000, events.BOTH)

    t.ok(listened, 'the thread listened')
    t.absent(exited, 'still alive after 3 s')
  }
)

test('removing both listeners, read first, lets the thread exit', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(
    action.REMOVE_READ_THEN_WRITE,
    15000,
    events.BOTH
  )

  t.ok(listened, 'the thread listened')
  t.ok(exited, 'exited on its own')
})

test('removing both listeners, write first, lets the thread exit', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(
    action.REMOVE_WRITE_THEN_READ,
    15000,
    events.BOTH
  )

  t.ok(listened, 'the thread listened')
  t.ok(exited, 'exited on its own')
})

test('a subscribedClientsChanged listener keeps its thread alive', { skip: isCI }, async (t) => {
  const { listened, exited } = await runListenerThread(action.KEEP, 3000, events.CLIENTS)

  t.ok(listened, 'the thread listened')
  t.absent(exited, 'still alive after 3 s')
})

test(
  'removing the last subscribedClientsChanged listener lets its thread exit',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.REMOVE, 15000, events.CLIENTS)

    t.ok(listened, 'the thread listened')
    t.ok(exited, 'exited on its own')
  }
)

test(
  "destroying the characteristic lets a subscribedClientsChanged listener's thread exit",
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.DESTROY, 15000, events.CLIENTS)

    t.ok(listened, 'the thread listened')
    t.ok(exited, 'exited on its own')
  }
)

test(
  "a collected characteristic's finalizer lets a subscribedClientsChanged listener's thread exit",
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(action.COLLECT, 15000, events.CLIENTS)

    t.ok(listened, 'the thread listened')
    t.ok(exited, 'exited on its own')
  }
)

test(
  'a subscribedClientsChanged listener added after removeAllListeners() keeps its thread alive',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(
      action.ADD_AFTER_REMOVE_ALL,
      3000,
      events.CLIENTS
    )

    t.ok(listened, 'the thread listened')
    t.absent(exited, 'still alive after 3 s')
  }
)

test(
  'removing the read listener keeps the thread alive for the subscribedClientsChanged listener',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(
      action.REMOVE_READ,
      3000,
      events.READ_CLIENTS
    )

    t.ok(listened, 'the thread listened')
    t.absent(exited, 'still alive after 3 s')
  }
)

test(
  'removing the subscribedClientsChanged listener keeps the thread alive for the read listener',
  { skip: isCI },
  async (t) => {
    const { listened, exited } = await runListenerThread(
      action.REMOVE_CLIENTS,
      3000,
      events.READ_CLIENTS
    )

    t.ok(listened, 'the thread listened')
    t.absent(exited, 'still alive after 3 s')
  }
)

unhook()

async function createCharacteristic(parameters = readParameters()) {
  const { serviceProvider } = await GattServiceProvider.createAsync(SERVICE)
  const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
    READ,
    parameters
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

  return { listened: Atomics.load(state, slot.LISTENED) === 1, exited: exitedOnItsOwn }
}
