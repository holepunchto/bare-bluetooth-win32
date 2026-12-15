const binding = require('../binding')
const GattRequest = require('./gatt-request')
const GattReadRequestedEventArgs = require('./gatt-read-requested-event-args')
const { checkBytes, checkInteger } = require('./check')

class GattReadRequest extends GattRequest {
  static _event = 'readRequested'
  static _EventArgs = GattReadRequestedEventArgs
  static _subscribeEvent = binding.subscribeLocalCharacteristicReadRequested
  static _unsubscribeEvent = binding.unsubscribeLocalCharacteristicReadRequested

  static _init(request, info) {
    request._length = info.length
  }

  get length() {
    return this._length
  }

  respondWithValue(value) {
    checkBytes(value, 'value')

    this._characteristic._answer(
      this,
      binding.respondLocalCharacteristicReadRequestWithValue,
      value
    )
  }

  respondWithProtocolError(protocolError) {
    checkInteger(protocolError, 0, 255, 'protocolError')

    this._characteristic._answer(
      this,
      binding.respondLocalCharacteristicReadRequestWithProtocolError,
      protocolError
    )
  }
}

module.exports = GattReadRequest
