const binding = require('../binding')

class BluetoothAdapter {
  constructor(info) {
    this.deviceId = info.deviceId
    this.bluetoothAddress = info.bluetoothAddress
    this.isLowEnergySupported = info.isLowEnergySupported
    this.isCentralRoleSupported = info.isCentralRoleSupported
    this.isPeripheralRoleSupported = info.isPeripheralRoleSupported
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
}

module.exports = BluetoothAdapter
