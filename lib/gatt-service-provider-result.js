class GattServiceProviderResult {
  constructor() {
    throw new TypeError('GattServiceProviderResult cannot be constructed directly')
  }

  static _from(info) {
    const result = Object.create(GattServiceProviderResult.prototype)
    result._error = info.error
    result._serviceProvider =
      info.serviceProvider === null || info.serviceProvider === undefined
        ? null
        : require('./gatt-service-provider')._from(info.serviceProvider)
    return result
  }

  get error() {
    return this._error
  }

  get serviceProvider() {
    return this._serviceProvider
  }
}

module.exports = GattServiceProviderResult
