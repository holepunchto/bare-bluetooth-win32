const binding = require('../binding')
const constants = require('./constants')
const GattReadResult = require('./gatt-read-result')
const GattWriteResult = require('./gatt-write-result')
const { checkBytes, checkEnum } = require('./check')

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

  readValueAsync(cacheMode) {
    return new Promise((resolve, reject) => {
      if (cacheMode !== undefined) checkEnum(cacheMode, constants.cacheMode, 'cacheMode')

      binding.readCharacteristicValue(this._wrapper, cacheMode, (err, info) => {
        this._onread(err, info, resolve, reject)
      })
    })
  }

  writeValueWithResultAsync(value, writeOption) {
    return new Promise((resolve, reject) => {
      checkBytes(value, 'value')

      if (writeOption !== undefined) checkEnum(writeOption, constants.writeOption, 'writeOption')

      binding.writeCharacteristicValueWithResult(this._wrapper, value, writeOption, (err, info) => {
        this._onwrite(err, info, resolve, reject)
      })
    })
  }

  _onread(err, info, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    resolve(GattReadResult._from(info))
  }

  _onwrite(err, info, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    resolve(GattWriteResult._from(info))
  }
}

module.exports = GattCharacteristic
