const EventEmitter = require('bare-events')
const binding = require('../binding')

class BluetoothLEAdvertisementWatcher extends EventEmitter {
  static STATUS = {
    CREATED: binding.WATCHER_STATUS_CREATED,
    STARTED: binding.WATCHER_STATUS_STARTED,
    STOPPING: binding.WATCHER_STATUS_STOPPING,
    STOPPED: binding.WATCHER_STATUS_STOPPED,
    ABORTED: binding.WATCHER_STATUS_ABORTED
  }

  static SCANNING_MODE = {
    PASSIVE: binding.SCANNING_MODE_PASSIVE,
    ACTIVE: binding.SCANNING_MODE_ACTIVE,
    NONE: binding.SCANNING_MODE_NONE
  }

  constructor() {
    super()

    this._wrapper = binding.watcherInit(this, this._onreceived, this._onstopped)
    this._destroyed = false
  }

  get status() {
    return binding.watcherStatus(this._wrapper)
  }

  get scanningMode() {
    return binding.watcherScanningMode(this._wrapper)
  }

  set scanningMode(mode) {
    binding.watcherSetScanningMode(this._wrapper, mode)
  }

  start() {
    binding.watcherStart(this._wrapper)
  }

  stop() {
    binding.watcherStop(this._wrapper)
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true

    binding.watcherDestroy(this._wrapper)

    this.removeAllListeners('received')
    this.removeAllListeners('stopped')
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _onreceived(event) {
    this.emit('received', event)
  }

  _onstopped(error) {
    this.emit('stopped', error)
  }
}

module.exports = BluetoothLEAdvertisementWatcher
