const binding = require('../binding')

class GattLocalCharacteristic {
  constructor() {
    throw new TypeError('GattLocalCharacteristic cannot be constructed directly')
  }

  static _from(wrapper, service) {
    const characteristic = Object.create(GattLocalCharacteristic.prototype)
    characteristic._wrapper = wrapper
    characteristic._service = service
    return characteristic
  }

  get uuid() {
    return binding.getLocalCharacteristicUuid(this._wrapper)
  }

  get characteristicProperties() {
    return binding.getLocalCharacteristicCharacteristicProperties(this._wrapper)
  }

  get readProtectionLevel() {
    return binding.getLocalCharacteristicReadProtectionLevel(this._wrapper)
  }

  get writeProtectionLevel() {
    return binding.getLocalCharacteristicWriteProtectionLevel(this._wrapper)
  }

  get staticValue() {
    return binding.getLocalCharacteristicStaticValue(this._wrapper)
  }
}

module.exports = GattLocalCharacteristic
