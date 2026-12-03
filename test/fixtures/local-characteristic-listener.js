/* global gc */
const { GattServiceProvider } = require('../..')
const { fixtureState } = require('../helpers/thread')
const { slot, action, readParameters } = require('../helpers/local-characteristic')

const state = fixtureState()

function collect(times) {
  gc()
  if (times > 1) setTimeout(collect, 20, times - 1)
}

async function main() {
  const { serviceProvider } = await GattServiceProvider.createAsync(
    'b4e6d3ea-5c8f-4d2b-af30-7e9c2d1f8053'
  )
  const { characteristic } = await serviceProvider.service.createCharacteristicAsync(
    'b4e6d3eb-5c8f-4d2b-af30-7e9c2d1f8053',
    readParameters()
  )

  const onreadrequested = () => {}

  characteristic.on('readRequested', onreadrequested)
  Atomics.store(state, slot.LISTENED, 1)

  switch (Atomics.load(state, slot.ACTION)) {
    case action.REMOVE:
      characteristic.off('readRequested', onreadrequested)
      break

    case action.DESTROY:
      characteristic.destroy()
      break

    case action.ADD_AGAIN:
      characteristic.off('readRequested', onreadrequested)
      characteristic.on('readRequested', onreadrequested)
      break

    case action.ADD_AFTER_REMOVE_ALL:
      characteristic.removeAllListeners()
      characteristic.on('readRequested', onreadrequested)
      break

    case action.COLLECT:
      collect(5) // nothing is reachable: only the characteristic's finalizer may let the thread exit
      return
  }

  globalThis.characteristic = characteristic // reachable: only the listener may keep the thread
}

main()
