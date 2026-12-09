const EventEmitter = require('bare-events')
const binding = require('../binding')
const GattLocalService = require('./gatt-local-service')
const GattServiceProviderResult = require('./gatt-service-provider-result')
const GattServiceProviderAdvertisingParameters = require('./gatt-service-provider-advertising-parameters')
const { checkUuid } = require('./check')

class GattServiceProvider extends EventEmitter {
  constructor(info) {
    super()

    if (!info || !info.wrapper) {
      throw new TypeError('GattServiceProvider cannot be constructed directly')
    }

    this._wrapper = info.wrapper
    this._service = null
    this._destroyed = false
  }

  static _from(wrapper) {
    return new GattServiceProvider({ wrapper })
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
          info.serviceProvider === null || info.serviceProvider === undefined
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

  get advertisementStatus() {
    return binding.getServiceProviderAdvertisementStatus(this._wrapper)
  }

  startAdvertising(parameters) {
    if (
      parameters !== undefined &&
      !(parameters instanceof GattServiceProviderAdvertisingParameters)
    ) {
      throw new TypeError('parameters must be a GattServiceProviderAdvertisingParameters')
    }

    this._throwIfDestroyed()

    binding.startServiceProviderAdvertising(
      this._wrapper,
      this,
      this._onadvertisementstatuschanged,
      parameters === undefined ? undefined : parameters._wrapper
    )
  }

  stopAdvertising() {
    this._throwIfDestroyed()

    binding.stopServiceProviderAdvertising(this._wrapper)
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true

    binding.destroyServiceProvider(this._wrapper)

    this.removeAllListeners('advertisementStatusChanged')
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _throwIfDestroyed() {
    if (this._destroyed) throw new Error('GattServiceProvider is destroyed')
  }

  _onadvertisementstatuschanged(advertisementStatusChanged) {
    this.emit('advertisementStatusChanged', advertisementStatusChanged)
  }
}

module.exports = GattServiceProvider
