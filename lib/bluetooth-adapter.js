const binding = require('../binding')
const Radio = require('./radio')

class BluetoothAdapter {
  constructor(info) {
    if (!info || !info.wrapper) {
      throw new TypeError('BluetoothAdapter cannot be constructed directly')
    }

    this.deviceId = info.deviceId
    this.bluetoothAddress = info.bluetoothAddress
    this.isLowEnergySupported = info.isLowEnergySupported
    this.isCentralRoleSupported = info.isCentralRoleSupported
    this.isPeripheralRoleSupported = info.isPeripheralRoleSupported

    this._wrapper = info.wrapper
  }

  static getDefaultAsync() {
    return new Promise((resolve, reject) => {
      binding.adapterGetDefault((err, info) => {
        if (err) {
          reject(err)
        } else if (info === null) {
          resolve(null)
        } else {
          resolve(new BluetoothAdapter(info))
        }
      })
    })
  }

  getRadioAsync() {
    return new Promise((resolve, reject) => {
      binding.adapterGetRadio(this._wrapper, (err, info) => {
        if (err) {
          reject(err)
        } else if (info === null) {
          resolve(null)
        } else {
          resolve(new Radio(info))
        }
      })
    })
  }
}

module.exports = BluetoothAdapter
