// The test peripheral for the device tests: run it on a second Windows machine and leave it
// running (Ctrl+C stops it), then on the first, with BARE_BLUETOOTH_TEST_ADDRESS set to the
// address test/peer/address.js prints, run npm test.
//   bare test/peer/peripheral.js
// One service, a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42, advertised as connectable:
//   a3f5c2d1  read, notify                          read "hello N"; while subscribed, "tick N" every second
//   a3f5c2d2  read, write, write without response   stores the last value written; a read returns it
//   a3f5c2d3  indicate                              while subscribed, "tock N" every second
//   a3f5c2d4  read, write                           every read and write refused with a protocol error
const { GattServiceProvider, GattLocalCharacteristicParameters, constants } = require('../..')
const { advertisingParameters } = require('../helpers/advertising')

const SERVICE = 'a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const HELLO = 'a3f5c2d1-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const STORE = 'a3f5c2d2-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const INDICATE = 'a3f5c2d3-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const REFUSE = 'a3f5c2d4-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const TICK_MS = 1000

const properties = constants.characteristicProperties
const started = Date.now()

// Kept reachable for the whole run: a characteristic only its own listeners
// refer to is collected, and its requests then fail.
const kept = []

main()

async function main() {
  const { serviceProvider, error } = await GattServiceProvider.createAsync(SERVICE)

  if (serviceProvider === null) {
    throw new Error('GattServiceProvider.createAsync failed: error ' + error)
  }

  const hello = await create(serviceProvider, HELLO, properties.READ | properties.NOTIFY)
  const store = await create(
    serviceProvider,
    STORE,
    properties.READ | properties.WRITE | properties.WRITE_WITHOUT_RESPONSE
  )
  const indicate = await create(serviceProvider, INDICATE, properties.INDICATE)
  const refuse = await create(serviceProvider, REFUSE, properties.READ | properties.WRITE)

  kept.push(serviceProvider, hello, store, indicate, refuse)

  let reads = 0
  let stored = new Uint8Array(0)

  answer(hello, 'd1', 'readRequested', (request) => {
    request.respondWithValue(bytes('hello ' + ++reads))
    log('d1 read ' + reads)
  })

  answer(store, 'd2', 'writeRequested', (request) => {
    stored = request.value
    request.respond()
    log('d2 write ' + hex(stored))
  })

  answer(store, 'd2', 'readRequested', (request) => {
    request.respondWithValue(stored)
    log('d2 read ' + hex(stored))
  })

  answer(refuse, 'd4', 'readRequested', (request) => {
    request.respondWithProtocolError(constants.gattProtocolError.READ_NOT_PERMITTED)
    log('d4 read refused')
  })

  answer(refuse, 'd4', 'writeRequested', (request) => {
    request.respondWithProtocolError(constants.gattProtocolError.WRITE_NOT_PERMITTED)
    log('d4 write refused')
  })

  hello.on('subscribedClientsChanged', () => {
    log('d1 subscribed clients: ' + hello.subscribedClients.length)
  })

  indicate.on('subscribedClientsChanged', () => {
    log('d3 subscribed clients: ' + indicate.subscribedClients.length)
  })

  let ticks = 0

  setInterval(() => {
    ticks++

    if (hello.subscribedClients.length > 0) {
      hello.notifyValueAsync(bytes('tick ' + ticks)).then(
        (results) => log(`d1 tick ${ticks} to ${results.length} client(s)`),
        (err) => log('d1 tick: ' + err.message)
      )
    }

    if (indicate.subscribedClients.length > 0) {
      indicate.notifyValueAsync(bytes('tock ' + ticks)).then(
        (results) => log(`d3 tock ${ticks}: status ${results.map((r) => r.status).join(', ')}`),
        (err) => log('d3 tock: ' + err.message)
      )
    }
  }, TICK_MS)

  serviceProvider.on('advertisementStatusChanged', ({ status, error }) => {
    log(`advertisement status ${status} (error ${error})`)
  })

  serviceProvider.startAdvertising(advertisingParameters())

  log('advertising service ' + SERVICE + ' (characteristics d1-d4); Ctrl+C to stop')
}

function answer(characteristic, name, event, respond) {
  characteristic.on(event, async (args) => {
    try {
      const request = await args.getRequestAsync()
      if (request !== null) respond(request)
    } catch (err) {
      log(`${name} ${event}: ${err.message}`)
    }
  })
}

async function create(serviceProvider, uuid, characteristicProperties) {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = characteristicProperties

  const { characteristic, error } = await serviceProvider.service.createCharacteristicAsync(
    uuid,
    parameters
  )

  if (characteristic === null) throw new Error('createCharacteristicAsync failed: error ' + error)

  return characteristic
}

function bytes(string) {
  return Uint8Array.from(string, (c) => c.charCodeAt(0))
}

function hex(bytes) {
  if (bytes.length === 0) return '(empty)'

  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function log(line) {
  console.log(`[${String(Date.now() - started).padStart(7)} ms] ${line}`)
}
