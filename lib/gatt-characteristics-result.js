const GattCharacteristic = require('./gatt-characteristic')

class GattCharacteristicsResult {
  constructor() {
    throw new TypeError('GattCharacteristicsResult cannot be constructed directly')
  }

  static _from(info) {
    const result = Object.create(GattCharacteristicsResult.prototype)
    result._status = info.status
    result._protocolError = info.protocolError
    result._characteristics = Object.freeze(
      info.characteristics.map((wrapper) => GattCharacteristic._from(wrapper))
    )
    return result
  }

  get status() {
    return this._status
  }

  get protocolError() {
    return this._protocolError
  }

  get characteristics() {
    return this._characteristics
  }
}

module.exports = GattCharacteristicsResult
