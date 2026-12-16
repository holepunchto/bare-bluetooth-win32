const binding = require('../binding')

class GattSubscribedClient {
  constructor() {
    throw new TypeError('GattSubscribedClient cannot be constructed directly')
  }

  static _from(wrapper) {
    if (!wrapper) throw new TypeError('GattSubscribedClient cannot be constructed directly')

    const client = Object.create(GattSubscribedClient.prototype)
    client._wrapper = wrapper
    return client
  }

  get maxNotificationSize() {
    return binding.getSubscribedClientMaxNotificationSize(this._wrapper)
  }
}

module.exports = GattSubscribedClient
