/* global gc */
const { GattServiceProvider } = require('../..')
const { fixtureState } = require('../helpers/thread')
const { slot, events, action, readWriteParameters } = require('../helpers/local-characteristic')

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
    readWriteParameters()
  )

  const onrequested = () => {}

  const listened = {
    [events.READ]: ['readRequested'],
    [events.WRITE]: ['writeRequested'],
    [events.BOTH]: ['readRequested', 'writeRequested'],
    [events.CLIENTS]: ['subscribedClientsChanged'],
    [events.READ_CLIENTS]: ['readRequested', 'subscribedClientsChanged']
  }[Atomics.load(state, slot.EVENTS)]

  for (const name of listened) characteristic.on(name, onrequested)
  Atomics.store(state, slot.LISTENED, 1)

  switch (Atomics.load(state, slot.ACTION)) {
    case action.REMOVE:
      for (const name of listened) characteristic.off(name, onrequested)
      break

    case action.DESTROY:
      characteristic.destroy()
      break

    case action.ADD_AGAIN:
      for (const name of listened) characteristic.off(name, onrequested)
      for (const name of listened) characteristic.on(name, onrequested)
      break

    case action.ADD_AFTER_REMOVE_ALL:
      characteristic.removeAllListeners()
      for (const name of listened) characteristic.on(name, onrequested)
      break

    case action.REMOVE_READ:
      characteristic.off('readRequested', onrequested)
      break

    case action.REMOVE_READ_THEN_WRITE:
      characteristic.off('readRequested', onrequested)
      characteristic.off('writeRequested', onrequested)
      break

    case action.REMOVE_WRITE:
      characteristic.off('writeRequested', onrequested)
      break

    case action.REMOVE_CLIENTS:
      characteristic.off('subscribedClientsChanged', onrequested)
      break

    case action.REMOVE_WRITE_THEN_READ:
      characteristic.off('writeRequested', onrequested)
      characteristic.off('readRequested', onrequested)
      break

    case action.COLLECT:
      collect(5) // nothing is reachable: only the characteristic's finalizer may let the thread exit
      return
  }

  globalThis.characteristic = characteristic // reachable: only the listener may keep the thread
}

main()
