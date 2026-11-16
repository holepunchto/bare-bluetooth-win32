const EventEmitter = require('bare-events')
const binding = require('../binding')
const constants = require('./constants')
const GattDeviceServicesResult = require('./gatt-device-services-result')
const BluetoothDeviceId = require('./bluetooth-device-id')
const { checkBigUint64, checkEnum, checkUuid } = require('./check')

class BluetoothLEDevice extends EventEmitter {
  constructor(info) {
    super()

    if (!info || !info.wrapper) {
      throw new TypeError('BluetoothLEDevice cannot be constructed directly')
    }

    this._wrapper = info.wrapper
    this._bluetoothDeviceId = null
    this._destroyed = false

    this.on('newListener', this._onnewlistener).on('removeListener', this._onremovelistener)
  }

  static fromBluetoothAddressAsync(address, addressType) {
    return new Promise((resolve, reject) => {
      checkBigUint64(address, 'address')

      if (addressType !== undefined) checkEnum(addressType, constants.addressType, 'addressType')

      binding.getDeviceFromBluetoothAddress(address, addressType, (err, info) => {
        if (err) {
          reject(err)
        } else if (info === null) {
          resolve(null)
        } else {
          resolve(new BluetoothLEDevice(info))
        }
      })
    })
  }

  get deviceId() {
    this._throwIfDestroyed()

    return binding.getDeviceId(this._wrapper)
  }

  get name() {
    this._throwIfDestroyed()

    return binding.getDeviceName(this._wrapper)
  }

  get bluetoothAddress() {
    this._throwIfDestroyed()

    return binding.getDeviceBluetoothAddress(this._wrapper)
  }

  get bluetoothAddressType() {
    this._throwIfDestroyed()

    return binding.getDeviceBluetoothAddressType(this._wrapper)
  }

  get connectionStatus() {
    this._throwIfDestroyed()

    return binding.getDeviceConnectionStatus(this._wrapper)
  }

  get bluetoothDeviceId() {
    this._throwIfDestroyed()

    if (this._bluetoothDeviceId === null) {
      this._bluetoothDeviceId = BluetoothDeviceId._from(
        binding.getDeviceBluetoothDeviceId(this._wrapper)
      )
    }

    return this._bluetoothDeviceId
  }

  getGattServicesAsync(cacheMode) {
    return new Promise((resolve, reject) => {
      if (cacheMode !== undefined) checkEnum(cacheMode, constants.cacheMode, 'cacheMode')

      this._throwIfDestroyed()

      binding.getDeviceGattServices(this._wrapper, cacheMode, (err, info) => {
        this._onservices(err, info, resolve, reject)
      })
    })
  }

  getGattServicesForUuidAsync(uuid, cacheMode) {
    return new Promise((resolve, reject) => {
      checkUuid(uuid, 'uuid')

      if (cacheMode !== undefined) checkEnum(cacheMode, constants.cacheMode, 'cacheMode')

      this._throwIfDestroyed()

      binding.getDeviceGattServicesForUuid(this._wrapper, uuid, cacheMode, (err, info) => {
        this._onservices(err, info, resolve, reject)
      })
    })
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true
    this._bluetoothDeviceId = null

    binding.destroyDevice(this._wrapper)

    this.removeAllListeners('connectionStatusChanged')
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _throwIfDestroyed() {
    if (this._destroyed) throw new Error('BluetoothLEDevice is destroyed')
  }

  _onservices(err, info, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    resolve(GattDeviceServicesResult._from(info))
  }

  _onnewlistener(name) {
    if (name !== 'connectionStatusChanged' || this.listenerCount(name) !== 0 || this._destroyed) {
      return
    }

    binding.subscribeDevice(this._wrapper, this, this._onconnectionstatuschanged)
  }

  _onremovelistener(name) {
    if (name !== 'connectionStatusChanged' || this.listenerCount(name) !== 0 || this._destroyed) {
      return
    }

    binding.unsubscribeDevice(this._wrapper)
  }

  _onconnectionstatuschanged() {
    this.emit('connectionStatusChanged')
  }
}

module.exports = BluetoothLEDevice
