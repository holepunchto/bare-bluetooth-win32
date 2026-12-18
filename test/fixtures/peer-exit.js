const { GattServiceProvider, GattLocalCharacteristicParameters, constants } = require('../..')
const { fixtureState } = require('../helpers/thread')
const { advertisingParameters } = require('../helpers/advertising')
const { EXIT_SERVICE, EXIT_READ, exitSlot } = require('../peer/uuids')

const state = fixtureState()

main().catch(() => {
  Atomics.store(state, exitSlot.FAILED, 1)
  Bare.exit()
})

async function main() {
  const { serviceProvider } = await GattServiceProvider.createAsync(EXIT_SERVICE)

  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = constants.characteristicProperties.READ

  const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
    EXIT_READ,
    parameters
  )

  characteristic.on('readRequested', async (args) => {
    const request = await args.getRequestAsync()
    if (request === null) return

    // Held: reachable until the thread is gone, never answered.
    globalThis.held = request
    Atomics.store(state, exitSlot.STATE, request.state)
    Atomics.store(state, exitSlot.HELD, 1)
    Bare.exit()
  })

  serviceProvider.startAdvertising(advertisingParameters())

  // Reachable until the thread is gone: a collected characteristic ends its requests.
  globalThis.kept = { serviceProvider, characteristic }
  Atomics.store(state, exitSlot.PUBLISHED, 1)
}
