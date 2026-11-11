const GattDeviceService = require('./gatt-device-service')

class GattDeviceServicesResult {
  constructor() {
    throw new TypeError('GattDeviceServicesResult cannot be constructed directly')
  }

  static _from(info) {
    const result = Object.create(GattDeviceServicesResult.prototype)
    result._status = info.status
    result._protocolError = info.protocolError
    result._services = Object.freeze(
      info.services.map((wrapper) => GattDeviceService._from(wrapper))
    )
    return result
  }

  get status() {
    return this._status
  }

  get protocolError() {
    return this._protocolError
  }

  get services() {
    return this._services
  }
}

module.exports = GattDeviceServicesResult
