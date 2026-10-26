const EventEmitter = require('bare-events')
const binding = require('../binding')

class Radio extends EventEmitter {
  static STATE = {
    UNKNOWN: binding.RADIO_STATE_UNKNOWN,
    ON: binding.RADIO_STATE_ON,
    OFF: binding.RADIO_STATE_OFF,
    DISABLED: binding.RADIO_STATE_DISABLED
  }

  constructor(info) {
    super()

    if (!info || !info.wrapper) throw new TypeError('Radio cannot be constructed directly')

    this._wrapper = info.wrapper
    this._destroyed = false

    this.on('newListener', this._onnewlistener).on('removeListener', this._onremovelistener)
  }

  get state() {
    return binding.radioState(this._wrapper)
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true

    binding.radioDestroy(this._wrapper)

    this.removeAllListeners('stateChanged')
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _onnewlistener(name) {
    if (name !== 'stateChanged' || this.listenerCount(name) !== 0 || this._destroyed) return

    binding.radioSubscribe(this._wrapper, this._onstatechanged.bind(this))
  }

  _onremovelistener(name) {
    if (name !== 'stateChanged' || this.listenerCount(name) !== 0 || this._destroyed) return

    binding.radioUnsubscribe(this._wrapper)
  }

  _onstatechanged() {
    this.emit('stateChanged')
  }
}

module.exports = Radio
