const { GattServiceProviderAdvertisingParameters } = require('../..')

// The advertising fixture's slots, after the helper's EXITED (0).
const slot = {
  ACTION: 1, // what the fixture does once startAdvertising returned, one of `action`
  STARTED: 2 // 1 once startAdvertising returned
}

const SLOTS = 3

const action = {
  KEEP: 0, // keep advertising, the provider reachable
  STOP: 1, // stop advertising, the provider reachable
  DESTROY: 2, // destroy the provider, still reachable
  COLLECT: 3, // drop the provider and collect it
  FAILING_SECOND_START: 4 // start again (WinRT rejects it), then stop
}

function advertisingParameters() {
  const parameters = new GattServiceProviderAdvertisingParameters()
  parameters.isConnectable = true
  parameters.isDiscoverable = true
  return parameters
}

module.exports = { slot, SLOTS, action, advertisingParameters }
