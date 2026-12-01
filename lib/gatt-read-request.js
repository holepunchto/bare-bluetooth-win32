const binding = require('../binding')
const { checkBytes, checkInteger } = require('./check')

const ALREADY_COMPLETED = 'The request is already completed'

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

  _end(state) {
    if (state >= 0) this._state = state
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
      if (err.message === ALREADY_COMPLETED) this._characteristic._lost(this)
      else this._characteristic._answered(this)
      throw err
    }

    this._state = state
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
      if (err.message === ALREADY_COMPLETED) this._characteristic._lost(this)
      else this._characteristic._answered(this)
      throw err
    }

    this._state = state
    this._characteristic._answered(this)
  }
}

module.exports = GattReadRequest
