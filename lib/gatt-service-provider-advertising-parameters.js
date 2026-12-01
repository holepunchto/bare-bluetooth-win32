const binding = require('../binding')
const { checkBoolean, checkBytes } = require('./check')

class GattServiceProviderAdvertisingParameters {
  constructor() {
    this._wrapper = binding.initAdvertisingParameters()
  }

  get isConnectable() {
    return binding.getAdvertisingParametersIsConnectable(this._wrapper)
  }

  set isConnectable(isConnectable) {
    checkBoolean(isConnectable, 'isConnectable')

    binding.setAdvertisingParametersIsConnectable(this._wrapper, isConnectable)
  }

  get isDiscoverable() {
    return binding.getAdvertisingParametersIsDiscoverable(this._wrapper)
  }

  set isDiscoverable(isDiscoverable) {
    checkBoolean(isDiscoverable, 'isDiscoverable')

    binding.setAdvertisingParametersIsDiscoverable(this._wrapper, isDiscoverable)
  }

  get serviceData() {
    return binding.getAdvertisingParametersServiceData(this._wrapper)
  }

  set serviceData(serviceData) {
    if (serviceData !== null) checkBytes(serviceData, 'serviceData')

    binding.setAdvertisingParametersServiceData(
      this._wrapper,
      serviceData === null ? undefined : serviceData
    )
  }
}

module.exports = GattServiceProviderAdvertisingParameters
