const EventEmitter = require('bare-events')
const binding = require('../binding')
const GattReadRequestedEventArgs = require('./gatt-read-requested-event-args')
const GattReadRequest = require('./gatt-read-request')

const REQUESTED = 0
const READY = 1
const NULL = 2
const FAILED = 3
const ENDED = 4

const unanswered = new FinalizationRegistry(({ wrapper, id, requests }) => {
  requests.delete(id)
  binding.abandonLocalCharacteristicRequest(wrapper, id)
})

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

    this.on('newListener', this._onnewlistener).on('removeListener', this._onremovelistener)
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
      if (request !== undefined) this._ended(request, states[String(id)] ?? -1)
    }

    this._requests.clear()

    this.removeAllListeners('readRequested')
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _onnewlistener(name) {
    if (name !== 'readRequested' || this.listenerCount(name) !== 0 || this._destroyed) return

    binding.subscribeLocalCharacteristicReadRequested(this._wrapper, this, this._onrequest)
  }

  _onremovelistener(name) {
    if (name !== 'readRequested' || this.listenerCount(name) !== 0 || this._destroyed) return

    binding.unsubscribeLocalCharacteristicReadRequested(this._wrapper)
  }

  _onrequest(kind, id, info) {
    if (kind === REQUESTED) {
      const args = GattReadRequestedEventArgs._from()

      // Installed before user code runs: a listener may destroy the characteristic.
      this._pending.set(id, args)
      this._lease()

      let listened = false

      try {
        listened = this.emit('readRequested', args)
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

        const request = GattReadRequest._from(this, id, info)

        unanswered.register(
          request,
          { wrapper: this._wrapper, id, requests: this._requests },
          request
        )
        this._requests.set(id, new WeakRef(request))

        args._settle(null, request)
      } else if (args !== null) {
        if (kind === NULL) args._settle(null, null)
        else if (kind === FAILED || kind === ENDED) args._settle(new Error(info.error), null)
      }

      return
    }

    if (kind === ENDED) {
      const request = this._requests.get(id)?.deref()

      this._requests.delete(id)

      if (request !== undefined) this._ended(request, info.state)
    }
  }

  _lease() {
    const leased = this._pending.size > 0

    if (leased === this._leased) return
    this._leased = leased

    binding.leaseLocalCharacteristic(this._wrapper, leased)
  }

  // No listener, or a listener that threw: the request is ended once it
  // exists (so it can be answered UNLIKELY_ERROR); a retained promise settles.
  _unwanted(id, args, err) {
    if (!this._pending.has(id)) return

    this._pending.set(id, null)

    args._settle(err || new Error('No listener answered the request'), null)
  }

  _ended(request, state) {
    unanswered.unregister(request)
    request._end(state)
  }

  // A winning answer: native has ended the request and nothing else will.
  _answered(request) {
    unanswered.unregister(request)
    this._requests.delete(request._id)
  }

  // A losing answer: the request had already ended; its ended message may still
  // be on its way, so it stays tracked for the final state.
  _lost(request) {
    unanswered.unregister(request)
  }
}

module.exports = GattLocalCharacteristic
