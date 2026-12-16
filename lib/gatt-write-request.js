const binding = require('../binding')
const GattRequest = require('./gatt-request')
const GattWriteRequestedEventArgs = require('./gatt-write-requested-event-args')
const { checkInteger } = require('./check')
const { writeOption } = require('./constants')

class GattWriteRequest extends GattRequest {
  static _event = 'writeRequested'
  static _EventArgs = GattWriteRequestedEventArgs
  static _subscribeEvent = binding.subscribeLocalCharacteristicWriteRequested
  static _unsubscribeEvent = binding.unsubscribeLocalCharacteristicWriteRequested

  static _init(request, info) {
    request._value = info.value
    request._option = info.option
  }

  get value() {
    return this._value
  }

  get option() {
    return this._option
  }

  respond() {
    this._characteristic._answer(this, binding.respondLocalCharacteristicWriteRequest)
  }

  respondWithProtocolError(protocolError) {
    checkInteger(protocolError, 0, 255, 'protocolError')

    if (this._option === writeOption.WRITE_WITHOUT_RESPONSE) {
      throw new Error('A write without response expects no response')
    }

    this._characteristic._answer(
      this,
      binding.respondLocalCharacteristicWriteRequestWithProtocolError,
      protocolError
    )
  }
}

module.exports = GattWriteRequest
