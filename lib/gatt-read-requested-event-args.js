const GattRequestedEventArgs = require('./gatt-requested-event-args')

class GattReadRequestedEventArgs extends GattRequestedEventArgs {
  constructor() {
    super()

    throw new TypeError('GattReadRequestedEventArgs cannot be constructed directly')
  }

  static _from() {
    return GattRequestedEventArgs._from(GattReadRequestedEventArgs)
  }
}

module.exports = GattReadRequestedEventArgs
