const binding = require('../binding')
const { checkBytes, checkInteger } = require('./check')
const { requestState } = require('./constants')

class GattReadRequest {
  constructor() {
    throw new TypeError('GattReadRequest cannot be constructed directly')
  }

  static _from(characteristic, id, info) {
    const request = Object.create(GattReadRequest.prototype)
    request._characteristic = characteristic
    request._id = id
    request._offset = info.offset
    request._length = info.length
    request._state = info.state
    return request
  }

  // An ended request takes only a final state, Completed or Canceled: never
  // Pending, never -1.
  _setFinalState(state) {
    if (state === requestState.COMPLETED || state === requestState.CANCELED) this._state = state
  }

  get offset() {
    return this._offset
  }

  get length() {
    return this._length
  }

  get state() {
    const state = binding.getLocalCharacteristicRequestState(
      this._characteristic._wrapper,
      this._id
    )

    if (state >= 0) this._state = state

    return this._state
  }

  respondWithValue(value) {
    checkBytes(value, 'value')

    let state

    try {
      state = binding.respondLocalCharacteristicReadRequestWithValue(
        this._characteristic._wrapper,
        this._id,
        value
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

    let state

    try {
      state = binding.respondLocalCharacteristicReadRequestWithProtocolError(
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

module.exports = GattReadRequest
