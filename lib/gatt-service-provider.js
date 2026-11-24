const binding = require('../binding')
const GattLocalService = require('./gatt-local-service')
const GattServiceProviderResult = require('./gatt-service-provider-result')
const { checkUuid } = require('./check')

class GattServiceProvider {
  constructor() {
    throw new TypeError('GattServiceProvider cannot be constructed directly')
  }

  static _from(wrapper) {
    const provider = Object.create(GattServiceProvider.prototype)
    provider._wrapper = wrapper
    provider._service = null
    return provider
  }

  static createAsync(serviceUuid) {
    return new Promise((resolve, reject) => {
      checkUuid(serviceUuid, 'serviceUuid')

      binding.createServiceProvider(serviceUuid, (err, info) => {
        if (err) {
          reject(err)
          return
        }

        const serviceProvider =
          info.serviceProvider === undefined
            ? null
            : GattServiceProvider._from(info.serviceProvider)

        resolve(GattServiceProviderResult._from({ error: info.error, serviceProvider }))
      })
    })
  }

  get service() {
    if (this._service === null) {
      this._service = GattLocalService._from(binding.getServiceProviderService(this._wrapper), this)
    }

    return this._service
  }
}

module.exports = GattServiceProvider
