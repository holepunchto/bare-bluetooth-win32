// The first machine's half of the two-machine suite: a GATT server for test/peer/client.js.
//   bare test/peer/server.js      here, then the client on the second machine
// The client writes DONE last; the server closes after it.
const { test, hook } = require('brittle')
const env = require('bare-env')
const { runFixture } = require('../helpers/thread')
const {
  GattServiceProvider,
  GattLocalCharacteristicParameters,
  GattReadRequest,
  GattWriteRequest,
  GattSubscribedClient,
  constants
} = require('../..')
const { advertisingParameters } = require('../helpers/advertising')
const uuids = require('./uuids')

const isCI = !!env.CI

const { READ, WRITE, WRITE_WITHOUT_RESPONSE, NOTIFY, INDICATE } = constants.characteristicProperties
const { PENDING, COMPLETED } = constants.requestState
const { SUCCESS } = constants.gattCommunicationStatus
const writeOption = constants.writeOption
const CLIENT_MS = 5 * 60 * 1000 // for the client to be started on the second machine
const CASE_MS = 60 * 1000
const DEADLINE_MS = 30 * 1000 // the request deadline is 10 s
const DEADLINE_MIN_MS = 5 * 1000 // an immediate answer is not the deadline
const WAIT_MS = 20 * 1000 // for one change the client makes

let serviceProvider = null
const characteristics = {}
const seen = {}

const unhook = hook('setup', { skip: isCI }, async (t) => {
  ;({ serviceProvider } = await GattServiceProvider.createAsync(uuids.SERVICE))

  t.ok(serviceProvider, 'the service provider')

  for (const [name, properties, staticValue] of [
    ['READ', READ],
    ['WRITE', WRITE | WRITE_WITHOUT_RESPONSE],
    ['REFUSE', READ | WRITE],
    ['LONG', WRITE],
    ['MIXED', READ | WRITE],
    ['HELD', WRITE],
    ['DEADLINE', READ],
    ['STATIC', READ, bytes(uuids.STATIC_VALUE)],
    ['NOTIFY', NOTIFY],
    ['INDICATE', INDICATE],
    ['DONE', WRITE]
  ]) {
    const parameters = new GattLocalCharacteristicParameters()
    parameters.characteristicProperties = properties
    if (staticValue) parameters.staticValue = staticValue

    const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
      uuids[name],
      parameters
    )

    characteristics[name] = characteristic
  }

  seen.read = requests(characteristics.READ, 'readRequested', 1, (request) => {
    request.respondWithValue(bytes(uuids.READ_VALUE))
    return answered(request, () => request.respondWithValue(bytes('again')))
  })

  const writes = byOption(characteristics.WRITE, (request) => {
    request.respond()
    return { ...answered(request, () => request.respond()), value: text(request.value) }
  })

  seen.withResponse = writes[writeOption.WRITE_WITH_RESPONSE]
  seen.withoutResponse = writes[writeOption.WRITE_WITHOUT_RESPONSE]

  seen.refusedRead = requests(characteristics.REFUSE, 'readRequested', 1, (request) => {
    request.respondWithProtocolError(uuids.VENDOR_ERROR)
    return { state: request.state }
  })

  seen.refusedWrite = requests(characteristics.REFUSE, 'writeRequested', 1, (request) => {
    request.respondWithProtocolError(uuids.VENDOR_ERROR)
    return { state: request.state }
  })

  seen.long = assembled(characteristics.LONG, uuids.LONG_LENGTH)

  seen.mixed = Promise.all([
    requests(characteristics.MIXED, 'readRequested', 1, (request) => {
      request.respondWithValue(bytes(uuids.MIXED_VALUE))
      return { request }
    }),
    requests(characteristics.MIXED, 'writeRequested', 1, (request) => {
      request.respond()
      return { request, value: text(request.value) }
    })
  ])

  // Held: never answered here; destroy() and the deadline end them.
  seen.held = requests(characteristics.HELD, 'writeRequested', 1, (request) => ({ request }))
  seen.deadline = requests(characteristics.DEADLINE, 'readRequested', 1, (request) => ({
    initial: request.state,
    at: Date.now()
  }))

  seen.done = requests(characteristics.DONE, 'writeRequested', 1, (request) => {
    request.respond()
    return { value: text(request.value) }
  })

  // Each test awaits its own case: one that fails first is reported there, not
  // as an unhandled rejection.
  for (const observation of Object.values(seen)) observation.catch(ignore)

  serviceProvider.startAdvertising(advertisingParameters())

  t.comment('advertising; start test/peer/client.js on the second machine now')
})

test('a read answered with a value', { skip: isCI, timeout: CLIENT_MS }, async (t) => {
  const [read] = await seen.read

  t.ok(read.request instanceof GattReadRequest)
  t.is(read.request.offset, 0)
  t.is(read.state, COMPLETED)
  t.ok(read.again, 'a second answer refused')
})

test('a write with response', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const write = await seen.withResponse

  t.is(write.value, uuids.WITH_RESPONSE)
  t.is(write.state, COMPLETED)
  t.ok(write.again, 'a second answer refused')
})

test('a write without response arrives', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const write = await seen.withoutResponse

  t.is(write.value, uuids.WITHOUT_RESPONSE)
})

test('a read refused with a protocol error', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const [read] = await seen.refusedRead

  t.ok(read.request instanceof GattReadRequest)
  t.is(read.state, COMPLETED)
})

test('a write refused with a protocol error', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const [write] = await seen.refusedWrite

  t.ok(write.request instanceof GattWriteRequest)
  t.is(write.state, COMPLETED)
})

test('a long write arrives whole', { skip: isCI, timeout: CASE_MS }, async (t) => {
  t.alike(await seen.long, uuids.longValue())
})

test(
  'a read and a write on one characteristic reach their own classes',
  { skip: isCI, timeout: CASE_MS },
  async (t) => {
    const [[read], [write]] = await seen.mixed

    t.ok(read.request instanceof GattReadRequest)
    t.ok(write.request instanceof GattWriteRequest)
    t.is(write.value, uuids.MIXED_VALUE)
  }
)

test('destroy() answers a held write', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const [{ request }] = await seen.held

  t.is(request.state, PENDING, 'held')

  characteristics.HELD.destroy()

  t.is(request.state, COMPLETED)
  t.alike(request.value, bytes(uuids.HELD_VALUE), 'the value stays readable')
  t.exception(() => request.respond(), 'no answer after destroy()')
})

test('the deadline answers a held read', { skip: isCI, timeout: CASE_MS }, async (t) => {
  const [{ request, initial, at }] = await seen.deadline

  const ended = await until(() => request.state !== PENDING, DEADLINE_MS)
  const ms = Date.now() - at

  t.is(initial, PENDING, 'held')
  t.ok(ended, 'ended')
  t.is(request.state, COMPLETED)
  t.ok(ms >= DEADLINE_MIN_MS && ms < DEADLINE_MS, `ended after ${ms} ms`)
})

test(
  'notifications: broadcast, targeted, at and past the limit',
  { skip: isCI, timeout: CASE_MS },
  async (t) => {
    t.plan(12)

    const notify = characteristics.NOTIFY
    // subscribedClients is a new snapshot on each read: the send below uses the
    // one the wait saw, as the client may leave between two reads.
    let clients = []

    const subscribed = await until(() => {
      clients = notify.subscribedClients
      return clients.length === 1
    }, WAIT_MS)

    t.ok(subscribed, 'a client subscribed')
    if (!subscribed) return

    const [client] = clients
    const max = client.maxNotificationSize

    t.ok(client instanceof GattSubscribedClient)
    t.ok(max >= 20, `maxNotificationSize ${max}`)

    const broadcast = await notify.notifyValueAsync(bytes('A1'))

    t.is(broadcast.length, 1, 'one result per client')
    if (broadcast.length !== 1) return

    t.is(broadcast[0].status, SUCCESS)
    t.is(broadcast[0].bytesSent, 2)

    const targeted = await notify.notifyValueAsync(bytes('A2'), client)

    t.is(targeted.subscribedClient, client, "the result holds the caller's client")
    t.is(targeted.status, SUCCESS)

    const [atLimit] = await notify.notifyValueAsync(new Uint8Array(max).fill(0x4c))
    const [pastLimit] = await notify.notifyValueAsync(new Uint8Array(max + 10).fill(0x50))

    t.is(atLimit.bytesSent, max, 'at the limit: all of it sent')
    t.is(pastLimit.bytesSent, max, 'past the limit: cut to maxNotificationSize')

    t.ok(await until(() => notify.subscribedClients.length === 0, WAIT_MS), 'it unsubscribed')

    await t.exception(notify.notifyValueAsync(bytes('A3'), client), 'a client that unsubscribed')
  }
)

test('indications', { skip: isCI, timeout: CASE_MS }, async (t) => {
  t.plan(5)

  const indicate = characteristics.INDICATE

  const subscribed = await until(() => indicate.subscribedClients.length === 1, WAIT_MS)

  t.ok(subscribed, 'a client subscribed')
  if (!subscribed) return

  const results = await indicate.notifyValueAsync(bytes('B1'))

  t.is(results.length, 1, 'one result per client')
  if (results.length !== 1) return

  const [result] = results

  t.is(result.status, SUCCESS)
  t.is(result.bytesSent, 2)

  t.ok(await until(() => indicate.subscribedClients.length === 0, WAIT_MS), 'it unsubscribed')
})

test('Bare.exit() with a read request held', { skip: isCI, timeout: CLIENT_MS }, async (t) => {
  const { state, exitedOnItsOwn } = await runFixture(require.resolve('../fixtures/peer-exit'), {
    size: uuids.EXIT_SLOTS,
    ms: CASE_MS * 2
  })

  t.is(Atomics.load(state, uuids.exitSlot.FAILED), 0, 'the setup succeeded')
  t.is(Atomics.load(state, uuids.exitSlot.PUBLISHED), 1, 'its service was advertised')
  t.is(Atomics.load(state, uuids.exitSlot.HELD), 1, 'it held the read')
  t.is(Atomics.load(state, uuids.exitSlot.STATE), PENDING, 'PENDING at Bare.exit()')
  t.ok(exitedOnItsOwn, 'the thread exited on its own')
})

test('the client finished', { skip: isCI, timeout: CLIENT_MS }, async (t) => {
  const [done] = await seen.done

  t.is(done.value, 'done')
})

unhook('teardown', { skip: isCI }, () => {
  for (const characteristic of Object.values(characteristics)) characteristic.destroy()
  if (serviceProvider) serviceProvider.destroy()
})

// The first n requests of `event`, each acquired and passed to `answer`, whose
// result (with the request) is collected; resolves with all n.
function requests(characteristic, event, n, answer) {
  return new Promise((resolve, reject) => {
    const results = []

    characteristic.on(event, async (args) => {
      try {
        const request = await args.getRequestAsync()
        if (request === null) throw new Error(`${event} on ${characteristic.uuid}: no request`)
        if (results.length === n) return

        results.push({ request, ...answer(request) })
        if (results.length === n) resolve(results)
      } catch (err) {
        reject(err)
      }
    })
  })
}

// The first write of each option, passed to `answer` and observed on its own:
// one promise per option, so a missing one fails its own test.
function byOption(characteristic, answer) {
  const waiting = new Map()
  const observations = {}

  for (const option of [writeOption.WRITE_WITH_RESPONSE, writeOption.WRITE_WITHOUT_RESPONSE]) {
    observations[option] = new Promise((resolve, reject) =>
      waiting.set(option, { resolve, reject })
    )
  }

  characteristic.on('writeRequested', async (args) => {
    try {
      const request = await args.getRequestAsync()
      if (request === null) throw new Error(`writeRequested on ${characteristic.uuid}: no request`)

      const observer = waiting.get(request.option)
      if (observer === undefined) return

      waiting.delete(request.option)

      try {
        observer.resolve({ request, ...answer(request) })
      } catch (err) {
        observer.reject(err)
      }
    } catch (err) {
      for (const observer of waiting.values()) observer.reject(err)
    }
  })

  return observations
}

function answered(request, again) {
  return { state: request.state, again: refused(again) }
}

// A long write may arrive in pieces: each byte must arrive once, at its offset.
function assembled(characteristic, length) {
  return new Promise((resolve, reject) => {
    const value = new Uint8Array(length)
    const covered = new Uint8Array(length)
    let received = 0

    characteristic.on('writeRequested', async (args) => {
      try {
        const request = await args.getRequestAsync()
        if (request === null) throw new Error('the long write: no request')

        const { offset, value: piece } = request
        if (offset + piece.length > length) {
          throw new Error(`the long write: ${offset + piece.length} bytes, past ${length}`)
        }

        for (let i = offset; i < offset + piece.length; i++) {
          if (covered[i]) throw new Error(`the long write: byte ${i} twice`)
          covered[i] = 1
        }

        value.set(piece, offset)
        received += piece.length
        request.respond()

        if (received === length) resolve(value)
      } catch (err) {
        reject(err)
      }
    })
  })
}

function refused(fn) {
  try {
    fn()
    return false
  } catch {
    return true
  }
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

function ignore() {}
