const EventEmitter = require('bare-events')
const binding = require('../binding')
const BluetoothDeviceId = require('./bluetooth-device-id')
const { checkBoolean } = require('./check')

class GattSession extends EventEmitter {
  constructor(info) {
    super()

    if (!info || !info.wrapper) throw new TypeError('GattSession cannot be constructed directly')

    this._wrapper = info.wrapper
    this._deviceId = null
    this._destroyed = false

    this.on('newListener', this._onnewlistener).on('removeListener', this._onremovelistener)
  }

  static fromDeviceIdAsync(deviceId) {
    return new Promise((resolve, reject) => {
      if (!(deviceId instanceof BluetoothDeviceId)) {
        throw new TypeError('deviceId must be a BluetoothDeviceId')
      }

      binding.getSessionFromDeviceId(deviceId._wrapper, (err, info) => {
        if (err) {
          reject(err)
        } else if (info === null) {
          resolve(null)
        } else {
          resolve(new GattSession(info))
        }
      })
    })
  }

  get deviceId() {
    this._throwIfDestroyed()

    if (this._deviceId === null) {
      this._deviceId = BluetoothDeviceId._from(binding.getSessionDeviceId(this._wrapper))
    }

    return this._deviceId
  }

  get canMaintainConnection() {
    this._throwIfDestroyed()

    return binding.getSessionCanMaintainConnection(this._wrapper)
  }

  get maintainConnection() {
    this._throwIfDestroyed()

    return binding.getSessionMaintainConnection(this._wrapper)
  }

  set maintainConnection(value) {
    checkBoolean(value, 'maintainConnection')

    this._throwIfDestroyed()

    binding.setSessionMaintainConnection(this._wrapper, value)
  }

  get sessionStatus() {
    this._throwIfDestroyed()

    return binding.getSessionSessionStatus(this._wrapper)
  }

  get maxPduSize() {
    this._throwIfDestroyed()

    return binding.getSessionMaxPduSize(this._wrapper)
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true
    this._deviceId = null

    binding.destroySession(this._wrapper)

    this.removeAllListeners('sessionStatusChanged')
    this.removeAllListeners('maxPduSizeChanged')
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _throwIfDestroyed() {
    if (this._destroyed) throw new Error('GattSession is destroyed')
  }

  _onnewlistener(name) {
    if (this.listenerCount(name) !== 0 || this._destroyed) return

    if (name === 'sessionStatusChanged') {
      binding.subscribeSessionSessionStatusChanged(
        this._wrapper,
        this,
        this._onsessionstatuschanged
      )
    } else if (name === 'maxPduSizeChanged') {
      binding.subscribeSessionMaxPduSizeChanged(this._wrapper, this, this._onmaxpdusizechanged)
    }
  }

  _onremovelistener(name) {
    if (this.listenerCount(name) !== 0 || this._destroyed) return

    if (name === 'sessionStatusChanged') {
      binding.unsubscribeSessionSessionStatusChanged(this._wrapper)
    } else if (name === 'maxPduSizeChanged') {
      binding.unsubscribeSessionMaxPduSizeChanged(this._wrapper)
    }
  }

  _onsessionstatuschanged(status, error) {
    this.emit('sessionStatusChanged', { status, error })
  }

  _onmaxpdusizechanged() {
    this.emit('maxPduSizeChanged')
  }
}

module.exports = GattSession
