const { GattLocalCharacteristicParameters, constants } = require('../..')

// The listener fixture's slots, after the helper's EXITED (0).
const slot = {
  ACTION: 1, // what the fixture does once it listened, one of `action`
  LISTENED: 2 // 1 once the readRequested listener was added
}

const SLOTS = 3

const action = {
  KEEP: 0, // keep the listener, the characteristic reachable
  REMOVE: 1, // remove the listener, the characteristic reachable
  DESTROY: 2, // destroy the characteristic, still reachable
  COLLECT: 3, // drop everything and collect it
  ADD_AGAIN: 4, // remove the listener and add it again
  ADD_AFTER_REMOVE_ALL: 5 // removeAllListeners(), then add the listener again
}

function readParameters() {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = constants.characteristicProperties.READ
  return parameters
}

module.exports = { slot, SLOTS, action, readParameters }
