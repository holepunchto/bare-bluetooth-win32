const EventEmitter = require('bare-events')
const binding = require('../binding')
const constants = require('./constants')
const GattReadResult = require('./gatt-read-result')
const GattWriteResult = require('./gatt-write-result')
const { checkBytes, checkEnum } = require('./check')

class GattCharacteristic extends EventEmitter {
  constructor(info) {
    super()

    if (!info || !info.wrapper) {
      throw new TypeError('GattCharacteristic cannot be constructed directly')
    }

    this._wrapper = info.wrapper
    this._destroyed = false

    this.on('newListener', this._onnewlistener).on('removeListener', this._onremovelistener)
  }

  static _from(wrapper) {
    return new GattCharacteristic({ wrapper })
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

  writeClientCharacteristicConfigurationDescriptorWithResultAsync(value) {
    return new Promise((resolve, reject) => {
      checkEnum(value, constants.clientCharacteristicConfigurationDescriptorValue, 'value')

      binding.writeCharacteristicClientCharacteristicConfigurationDescriptorWithResult(
        this._wrapper,
        value,
        (err, info) => {
          this._onwrite(err, info, resolve, reject)
        }
      )
    })
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true

    binding.destroyCharacteristic(this._wrapper)

    this.removeAllListeners('valueChanged')
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _onnewlistener(name) {
    if (name !== 'valueChanged' || this.listenerCount(name) !== 0 || this._destroyed) return

    binding.subscribeCharacteristic(this._wrapper, this, this._onvaluechanged)
  }

  _onremovelistener(name) {
    if (name !== 'valueChanged' || this.listenerCount(name) !== 0 || this._destroyed) return

    binding.unsubscribeCharacteristic(this._wrapper)
  }

  _onvaluechanged(valueChanged) {
    this.emit('valueChanged', valueChanged)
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
