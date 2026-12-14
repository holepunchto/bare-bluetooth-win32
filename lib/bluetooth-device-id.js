const binding = require('../binding')

class BluetoothDeviceId {
  constructor() {
    throw new TypeError('BluetoothDeviceId cannot be constructed directly')
  }

  static _from(wrapper) {
    if (!wrapper) throw new TypeError('BluetoothDeviceId cannot be constructed directly')

    const deviceId = Object.create(BluetoothDeviceId.prototype)
    deviceId._wrapper = wrapper
    return deviceId
  }

  static fromId(id) {
    if (typeof id !== 'string') throw new TypeError('id must be a string')

    return BluetoothDeviceId._from(binding.getDeviceIdFromId(id))
  }

  get id() {
    return binding.getDeviceIdId(this._wrapper)
  }

  get isClassicDevice() {
    return binding.getDeviceIdIsClassicDevice(this._wrapper)
  }

  get isLowEnergyDevice() {
    return binding.getDeviceIdIsLowEnergyDevice(this._wrapper)
  }
}

module.exports = BluetoothDeviceId
