const binding = require('../binding')
const GattLocalCharacteristic = require('./gatt-local-characteristic')
const GattLocalCharacteristicResult = require('./gatt-local-characteristic-result')
const GattLocalCharacteristicParameters = require('./gatt-local-characteristic-parameters')
const { checkUuid } = require('./check')

class GattLocalService {
  constructor() {
    throw new TypeError('GattLocalService cannot be constructed directly')
  }

  static _from(wrapper, provider) {
    const service = Object.create(GattLocalService.prototype)
    service._wrapper = wrapper
    service._provider = provider
    return service
  }

  get uuid() {
    return binding.getLocalServiceUuid(this._wrapper)
  }

  get characteristics() {
    return Object.freeze(
      binding
        .getLocalServiceCharacteristics(this._wrapper)
        .map((wrapper) => GattLocalCharacteristic._from(wrapper, this))
    )
  }

  createCharacteristicAsync(uuid, parameters) {
    return new Promise((resolve, reject) => {
      checkUuid(uuid, 'uuid')

      if (!(parameters instanceof GattLocalCharacteristicParameters)) {
        throw new TypeError('parameters must be a GattLocalCharacteristicParameters')
      }

      binding.createLocalServiceCharacteristic(
        this._wrapper,
        uuid,
        parameters._wrapper,
        (err, info) => {
          this._oncharacteristic(err, info, resolve, reject)
        }
      )
    })
  }

  _oncharacteristic(err, info, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    const characteristic =
      info.characteristic === undefined
        ? null
        : GattLocalCharacteristic._from(info.characteristic, this)

    resolve(GattLocalCharacteristicResult._from({ error: info.error, characteristic }))
  }
}

module.exports = GattLocalService
