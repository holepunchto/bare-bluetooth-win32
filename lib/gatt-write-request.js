const binding = require('../binding')
const { checkInteger } = require('./check')
const { requestState, writeOption } = require('./constants')

class GattWriteRequest {
  constructor() {
    throw new TypeError('GattWriteRequest cannot be constructed directly')
  }

  static _from(characteristic, id, info) {
    const request = Object.create(GattWriteRequest.prototype)
    request._characteristic = characteristic
    request._id = id
    request._value = info.value
    request._offset = info.offset
    request._option = info.option
    request._state = info.state
    return request
  }

  // An ended request takes only a final state, Completed or Canceled: never
  // Pending, never -1.
  _setFinalState(state) {
    if (state === requestState.COMPLETED || state === requestState.CANCELED) this._state = state
  }

  get value() {
    return this._value
  }

  get offset() {
    return this._offset
  }

  get option() {
    return this._option
  }

  get state() {
    const state = binding.getLocalCharacteristicRequestState(
      this._characteristic._wrapper,
      this._id
    )

    if (state >= 0) this._state = state

    return this._state
  }

  respond() {
    let state

    try {
      state = binding.respondLocalCharacteristicWriteRequest(
        this._characteristic._wrapper,
        this._id
      )
    } catch (err) {
      if (err.state !== undefined) {
        // Refused after the claim: ended, in the state the error carries. An error
        // without one (already completed, or refused before the claim) leaves
        // the request as it was.
        this._setFinalState(err.state)
        delete err.state
        this._characteristic._answered(this)
      }

      throw err
    }

    this._setFinalState(state)
    this._characteristic._answered(this)
  }

  respondWithProtocolError(protocolError) {
    checkInteger(protocolError, 0, 255, 'protocolError')

    if (this._option === writeOption.WRITE_WITHOUT_RESPONSE) {
      throw new Error('A write without response expects no response')
    }

    let state

    try {
      state = binding.respondLocalCharacteristicWriteRequestWithProtocolError(
        this._characteristic._wrapper,
        this._id,
        protocolError
      )
    } catch (err) {
      if (err.state !== undefined) {
        this._setFinalState(err.state)
        delete err.state
        this._characteristic._answered(this)
      }

      throw err
    }

    this._setFinalState(state)
    this._characteristic._answered(this)
  }
}

module.exports = GattWriteRequest
