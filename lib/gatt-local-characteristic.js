const EventEmitter = require('bare-events')
const binding = require('../binding')
const GattReadRequestedEventArgs = require('./gatt-read-requested-event-args')
const GattReadRequest = require('./gatt-read-request')
const GattWriteRequestedEventArgs = require('./gatt-write-requested-event-args')
const GattWriteRequest = require('./gatt-write-request')
const GattSubscribedClient = require('./gatt-subscribed-client')
const GattClientNotificationResult = require('./gatt-client-notification-result')
const { checkBytes } = require('./check')

const REQUESTED = 0
const READY = 1
const NULL = 2
const FAILED = 3
const ENDED = 4
const CLIENTS_CHANGED = 5

const events = new Map([
  [
    'readRequested',
    {
      subscribe: binding.subscribeLocalCharacteristicReadRequested,
      unsubscribe: binding.unsubscribeLocalCharacteristicReadRequested,
      EventArgs: GattReadRequestedEventArgs
    }
  ],
  [
    'writeRequested',
    {
      subscribe: binding.subscribeLocalCharacteristicWriteRequested,
      unsubscribe: binding.unsubscribeLocalCharacteristicWriteRequested,
      EventArgs: GattWriteRequestedEventArgs
    }
  ],
  [
    'subscribedClientsChanged',
    {
      subscribe: binding.subscribeLocalCharacteristicSubscribedClientsChanged,
      unsubscribe: binding.unsubscribeLocalCharacteristicSubscribedClientsChanged
    }
  ]
])

class GattLocalCharacteristic extends EventEmitter {
  constructor(info) {
    super()

    if (!info || !info.wrapper) {
      throw new TypeError('GattLocalCharacteristic cannot be constructed directly')
    }

    this._wrapper = info.wrapper
    this._service = info.service
    this._pending = new Map()
    this._requests = new Map()
    this._leased = false
    this._destroyed = false
  }

  static _from(wrapper, service) {
    return new GattLocalCharacteristic({ wrapper, service })
  }

  get uuid() {
    return binding.getLocalCharacteristicUuid(this._wrapper)
  }

  get characteristicProperties() {
    return binding.getLocalCharacteristicCharacteristicProperties(this._wrapper)
  }

  get readProtectionLevel() {
    return binding.getLocalCharacteristicReadProtectionLevel(this._wrapper)
  }

  get writeProtectionLevel() {
    return binding.getLocalCharacteristicWriteProtectionLevel(this._wrapper)
  }

  get staticValue() {
    return binding.getLocalCharacteristicStaticValue(this._wrapper)
  }

  get subscribedClients() {
    return Object.freeze(
      binding
        .getLocalCharacteristicSubscribedClients(this._wrapper)
        .map((wrapper) => GattSubscribedClient._from(wrapper))
    )
  }

  notifyValueAsync(value, subscribedClient) {
    return new Promise((resolve, reject) => {
      checkBytes(value, 'value')

      if (subscribedClient === undefined) {
        binding.notifyLocalCharacteristicValue(this._wrapper, value, (err, info) => {
          this._onnotified(err, info, resolve, reject)
        })
        return
      }

      if (!(subscribedClient instanceof GattSubscribedClient)) {
        throw new TypeError('subscribedClient must be a GattSubscribedClient')
      }

      binding.notifyLocalCharacteristicValueForClient(
        this._wrapper,
        value,
        subscribedClient._wrapper,
        (err, info) => {
          this._onnotifiedclient(err, info, subscribedClient, resolve, reject)
        }
      )
    })
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true

    const states = binding.destroyLocalCharacteristic(this._wrapper)

    for (const args of this._pending.values()) {
      if (args !== null) args._settle(new Error('GattLocalCharacteristic is destroyed'), null)
    }

    this._pending.clear()
    this._lease()

    for (const [id, ref] of this._requests) {
      const request = ref.deref()
      const state = states[id]
      if (request !== undefined && state !== undefined) request._setFinalState(state)
    }

    this._requests.clear()

    for (const name of events.keys()) this.removeAllListeners(name)
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _newListener(name) {
    const event = events.get(name)
    if (event === undefined || this.listenerCount(name) !== 0 || this._destroyed) return

    event.subscribe(this._wrapper, this, this._onrequest)
  }

  _removeListener(name) {
    const event = events.get(name)
    if (event === undefined || this.listenerCount(name) !== 0 || this._destroyed) return

    event.unsubscribe(this._wrapper)
  }

  _onrequest(kind, id, info) {
    if (kind === CLIENTS_CHANGED) {
      this.emit('subscribedClientsChanged')
      return
    }

    if (kind === REQUESTED) {
      const name = info.write ? 'writeRequested' : 'readRequested'
      const args = events.get(name).EventArgs._from()

      // Installed before user code runs: a listener may destroy the characteristic.
      this._pending.set(id, args)
      this._lease()

      let listened = false

      try {
        listened = this.emit(name, args)
      } catch (err) {
        this._unwanted(id, args, err)
        throw err
      }

      if (!listened) this._unwanted(id, args, null)

      return
    }

    if (this._pending.has(id)) {
      const args = this._pending.get(id)

      this._pending.delete(id)
      this._lease()

      if (kind === READY) {
        if (args === null) {
          binding.abandonLocalCharacteristicRequest(this._wrapper, id)
          return
        }

        const Request =
          args instanceof GattWriteRequestedEventArgs ? GattWriteRequest : GattReadRequest
        const request = Request._from(this, id, info)

        // A collected request object ends its request natively; entries left by
        // collected ones are swept as new requests arrive.
        binding.watchLocalCharacteristicRequest(this._wrapper, request, id)

        for (const [key, ref] of this._requests) {
          if (ref.deref() === undefined) this._requests.delete(key)
        }

        this._requests.set(id, new WeakRef(request))

        args._settle(null, request)
      } else if (args !== null) {
        if (kind === NULL) args._settle(null, null)
        else if (kind === FAILED || kind === ENDED) args._settle(new Error(info.error), null)
      }

      return
    }

    // A request JS already holds has ended (deadline, cancel); one that ended
    // before getRequestAsync() resolved was settled above.
    if (kind === ENDED) {
      const request = this._requests.get(id)?.deref()

      this._requests.delete(id)

      if (request !== undefined) request._setFinalState(info.state)
    }
  }

  _lease() {
    const leased = this._pending.size > 0

    if (leased === this._leased) return
    this._leased = leased

    binding.leaseLocalCharacteristic(this._wrapper, leased)
  }

  // No listener, or a listener that threw: the request is ended once it
  // exists (a read or a write with response is answered UNLIKELY_ERROR); a
  // retained promise settles.
  _unwanted(id, args, err) {
    if (!this._pending.has(id)) return

    this._pending.set(id, null)

    args._settle(err || new Error('No listener answered the request'), null)
  }

  _answer(request, respond, ...args) {
    let state

    try {
      state = respond(this._wrapper, request._id, ...args)
    } catch (err) {
      if (err.state !== undefined) {
        request._setFinalState(err.state)
        delete err.state
        this._requests.delete(request._id)
      }

      throw err
    }

    request._setFinalState(state)
    this._requests.delete(request._id)
  }

  _onnotified(err, info, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    resolve(
      Object.freeze(
        info.results.map((result) =>
          GattClientNotificationResult._from(
            result,
            result.subscribedClient === null || result.subscribedClient === undefined
              ? null
              : GattSubscribedClient._from(result.subscribedClient)
          )
        )
      )
    )
  }

  _onnotifiedclient(err, info, subscribedClient, resolve, reject) {
    if (err) {
      reject(err)
      return
    }

    resolve(GattClientNotificationResult._from(info, subscribedClient))
  }
}

module.exports = GattLocalCharacteristic
