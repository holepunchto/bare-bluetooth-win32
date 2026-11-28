/* global gc */
const { GattServiceProvider, GattServiceProviderAdvertisingParameters } = require('../..')

// [0] = 1 once the thread exits; [1] = what to do once startAdvertising returned: 0 keep, 1 stop,
// 2 destroy, 3 drop the provider and collect it, 4 a failing second start then stop;
// [2] = 1 once start returned.
const state = new Int32Array(Bare.Thread.self.data)

Bare.on('exit', () => Atomics.store(state, 0, 1))

function collect(times) {
  gc()
  if (times > 1) setTimeout(collect, 20, times - 1)
}

GattServiceProvider.createAsync('b4e6d3e9-5c8f-4d2b-af30-7e9c2d1f8053').then(
  ({ serviceProvider }) => {
    const parameters = new GattServiceProviderAdvertisingParameters()
    parameters.isConnectable = true
    parameters.isDiscoverable = true

    serviceProvider.startAdvertising(parameters)
    Atomics.store(state, 2, 1)

    const then = Atomics.load(state, 1)

    if (then === 1) serviceProvider.stopAdvertising()
    if (then === 2) serviceProvider.destroy()

    if (then === 4) {
      try {
        serviceProvider.startAdvertising(parameters)
      } catch {}

      serviceProvider.stopAdvertising()
    }

    if (then === 3) {
      collect(5) // the provider is unreachable: only its finalizer may let the thread exit
      return
    }

    globalThis.serviceProvider = serviceProvider // reachable: only stopping may let the thread exit
  }
)
