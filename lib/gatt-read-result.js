class GattReadResult {
  constructor() {
    throw new TypeError('GattReadResult cannot be constructed directly')
  }

  static _from(info) {
    const result = Object.create(GattReadResult.prototype)
    result._status = info.status
    result._value = info.value
    result._protocolError = info.protocolError
    return result
  }

  get status() {
    return this._status
  }

  get value() {
    return this._value
  }

  get protocolError() {
    return this._protocolError
  }
}

module.exports = GattReadResult
