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
    service._characteristics = new Map()
    return service
  }

  get uuid() {
    return binding.getLocalServiceUuid(this._wrapper)
  }

  get characteristics() {
    return Object.freeze(
      binding
        .getLocalServiceCharacteristics(this._wrapper)
        .map((wrapper) => this._characteristicFor(wrapper))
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

  // One object per characteristic (its COM identity), so one subscription
  // and one request table answer each request. Weak, so unused ones go.
  _characteristicFor(wrapper) {
    const identity = binding.getLocalCharacteristicIdentity(wrapper)
    const known = this._characteristics.get(identity)?.deref()

    if (known !== undefined) return known

    const characteristic = GattLocalCharacteristic._from(wrapper, this)

    this._characteristics.set(identity, new WeakRef(characteristic))

    return characteristic
  }

  _oncharacteristic(err, info, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    const characteristic =
      info.characteristic === null || info.characteristic === undefined
        ? null
        : this._characteristicFor(info.characteristic)

    resolve(GattLocalCharacteristicResult._from({ error: info.error, characteristic }))
  }
}

module.exports = GattLocalService
