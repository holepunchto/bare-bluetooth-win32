const { GattLocalCharacteristicParameters, constants } = require('../..')

// The listener fixture's slots, after the helper's EXITED (0).
const slot = {
  ACTION: 1, // what the fixture does once it listened, one of `action`
  LISTENED: 2, // 1 once its listeners were added
  EVENTS: 3 // which events it listens to, one of `events`
}

const SLOTS = 4

const events = {
  READ: 0,
  WRITE: 1,
  BOTH: 2,
  CLIENTS: 3,
  READ_CLIENTS: 4
}

const action = {
  KEEP: 0, // keep the listener, the characteristic reachable
  REMOVE: 1, // remove the listener, the characteristic reachable
  DESTROY: 2, // destroy the characteristic, still reachable
  COLLECT: 3, // drop everything and collect it
  ADD_AGAIN: 4, // remove the listener and add it again
  ADD_AFTER_REMOVE_ALL: 5, // removeAllListeners(), then add the listener again
  REMOVE_READ: 6, // with two events: remove the read listener only
  REMOVE_READ_THEN_WRITE: 7, // with both events: remove the read listener, then the write one
  REMOVE_WRITE_THEN_READ: 8, // with both events: remove the write listener, then the read one
  REMOVE_WRITE: 9, // with both events: remove the write listener only
  REMOVE_CLIENTS: 10 // with reads and clients: remove the clients listener only
}

function readParameters() {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties = constants.characteristicProperties.READ
  return parameters
}

function readWriteParameters() {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties =
    constants.characteristicProperties.READ | constants.characteristicProperties.WRITE
  return parameters
}

function notifyParameters() {
  const parameters = new GattLocalCharacteristicParameters()
  parameters.characteristicProperties =
    constants.characteristicProperties.READ | constants.characteristicProperties.NOTIFY
  return parameters
}

module.exports = {
  slot,
  SLOTS,
  events,
  action,
  readParameters,
  readWriteParameters,
  notifyParameters
}
