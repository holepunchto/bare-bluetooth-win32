const binding = require('../binding')

class GattCharacteristic {
  constructor() {
    throw new TypeError('GattCharacteristic cannot be constructed directly')
  }

  static _from(wrapper) {
    const characteristic = Object.create(GattCharacteristic.prototype)
    characteristic._wrapper = wrapper
    return characteristic
  }

  get uuid() {
    return binding.getCharacteristicUuid(this._wrapper)
  }

  get attributeHandle() {
    return binding.getCharacteristicAttributeHandle(this._wrapper)
  }

  get characteristicProperties() {
    return binding.getCharacteristicCharacteristicProperties(this._wrapper)
  }
}

module.exports = GattCharacteristic
