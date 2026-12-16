const binding = require('../binding')
const constants = require('./constants')
const GattCharacteristicsResult = require('./gatt-characteristics-result')
const { checkEnum, checkUuid } = require('./check')

class GattDeviceService {
  constructor() {
    throw new TypeError('GattDeviceService cannot be constructed directly')
  }

  static _from(wrapper) {
    if (!wrapper) throw new TypeError('GattDeviceService cannot be constructed directly')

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

  getCharacteristicsAsync(cacheMode) {
    return new Promise((resolve, reject) => {
      if (cacheMode !== undefined) checkEnum(cacheMode, constants.cacheMode, 'cacheMode')

      this._throwIfDestroyed()

      binding.getServiceCharacteristics(this._wrapper, cacheMode, (err, info) => {
        this._oncharacteristics(err, info, resolve, reject)
      })
    })
  }

  getCharacteristicsForUuidAsync(uuid, cacheMode) {
    return new Promise((resolve, reject) => {
      checkUuid(uuid, 'uuid')

      if (cacheMode !== undefined) checkEnum(cacheMode, constants.cacheMode, 'cacheMode')

      this._throwIfDestroyed()

      binding.getServiceCharacteristicsForUuid(this._wrapper, uuid, cacheMode, (err, info) => {
        this._oncharacteristics(err, info, resolve, reject)
      })
    })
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

  _oncharacteristics(err, info, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    resolve(GattCharacteristicsResult._from(info))
  }
}

module.exports = GattDeviceService
