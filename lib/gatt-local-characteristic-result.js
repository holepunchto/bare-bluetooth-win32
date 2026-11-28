class GattLocalCharacteristicResult {
  constructor() {
    throw new TypeError('GattLocalCharacteristicResult cannot be constructed directly')
  }

  static _from(info) {
    const result = Object.create(GattLocalCharacteristicResult.prototype)
    result._error = info.error
    result._characteristic = info.characteristic
    return result
  }

  get error() {
    return this._error
  }

  get characteristic() {
    return this._characteristic
  }
}

module.exports = GattLocalCharacteristicResult
