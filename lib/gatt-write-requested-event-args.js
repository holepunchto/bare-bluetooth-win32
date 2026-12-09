const GattRequestedEventArgs = require('./gatt-requested-event-args')

class GattWriteRequestedEventArgs extends GattRequestedEventArgs {
  constructor() {
    super()

    throw new TypeError('GattWriteRequestedEventArgs cannot be constructed directly')
  }

  static _from() {
    return GattRequestedEventArgs._from(GattWriteRequestedEventArgs)
  }
}

module.exports = GattWriteRequestedEventArgs
