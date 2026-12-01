/* global gc */
const { GattServiceProvider } = require('../..')
const { fixtureState } = require('../helpers/thread')
const { slot, action, advertisingParameters } = require('../helpers/advertising')

const state = fixtureState()

function collect(times) {
  gc()
  if (times > 1) setTimeout(collect, 20, times - 1)
}

GattServiceProvider.createAsync('b4e6d3e9-5c8f-4d2b-af30-7e9c2d1f8053').then(
  ({ serviceProvider }) => {
    const parameters = advertisingParameters()

    serviceProvider.startAdvertising(parameters)
    Atomics.store(state, slot.STARTED, 1)

    switch (Atomics.load(state, slot.ACTION)) {
      case action.STOP:
        serviceProvider.stopAdvertising()
        break

      case action.DESTROY:
        serviceProvider.destroy()
        break

      case action.FAILING_SECOND_START:
        try {
          serviceProvider.startAdvertising(parameters)
        } catch {}

        serviceProvider.stopAdvertising()
        break

      case action.COLLECT:
        collect(5) // the provider is unreachable: only its finalizer may let the thread exit
        return
    }

    globalThis.serviceProvider = serviceProvider // reachable: only stopping may let the thread exit
  }
)
