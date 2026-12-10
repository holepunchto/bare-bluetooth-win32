class GattClientNotificationResult {
  constructor() {
    throw new TypeError('GattClientNotificationResult cannot be constructed directly')
  }

  static _from(info, subscribedClient) {
    const result = Object.create(GattClientNotificationResult.prototype)
    result._subscribedClient = subscribedClient
    result._status = info.status
    result._protocolError = info.protocolError
    result._bytesSent = info.bytesSent
    return result
  }

  get subscribedClient() {
    return this._subscribedClient
  }

  get status() {
    return this._status
  }

  get protocolError() {
    return this._protocolError
  }

  get bytesSent() {
    return this._bytesSent
  }
}

module.exports = GattClientNotificationResult
