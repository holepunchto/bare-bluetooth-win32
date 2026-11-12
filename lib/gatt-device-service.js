const binding = require('../binding')

class GattDeviceService {
  constructor() {
    throw new TypeError('GattDeviceService cannot be constructed directly')
  }

  static _from(wrapper) {
    const service = Object.create(GattDeviceService.prototype)
    service._wrapper = wrapper
    service._destroyed = false
    return service
  }

  get uuid() {
    this._throwIfDestroyed()

    return binding.getServiceUuid(this._wrapper)
  }

  get attributeHandle() {
    this._throwIfDestroyed()

    return binding.getServiceAttributeHandle(this._wrapper)
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true

    binding.destroyService(this._wrapper)
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _throwIfDestroyed() {
    if (this._destroyed) throw new Error('GattDeviceService is destroyed')
  }
}

module.exports = GattDeviceService
