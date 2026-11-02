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

  get advertisementFilter() {
    return binding.watcherAdvertisementFilter(this._wrapper)
  }

  set advertisementFilter(filter) {
    const { localName, serviceUuids, flags, manufacturerData, dataSections, bytePatterns } =
      toFilter(filter)

    binding.watcherSetAdvertisementFilter(
      this._wrapper,
      localName,
      serviceUuids,
      flags,
      manufacturerData,
      dataSections,
      bytePatterns
    )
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function toFilter(filter) {
  object(filter, 'advertisementFilter')

  const { advertisement = {}, bytePatterns = [] } = filter

  object(advertisement, 'advertisementFilter.advertisement')

  const {
    localName = '',
    serviceUuids = [],
    flags = null,
    manufacturerData = [],
    dataSections = []
  } = advertisement

  if (typeof localName !== 'string') {
    throw new TypeError('advertisementFilter.advertisement.localName must be a string')
  }

  return {
    localName,
    serviceUuids: list(
      serviceUuids,
      'advertisementFilter.advertisement.serviceUuids',
      (uuid, name) => {
        if (typeof uuid !== 'string' || !UUID.test(uuid)) {
          throw new TypeError(`${name} must be a full 128-bit UUID string`)
        }

        return uuid.toLowerCase()
      }
    ),
    flags:
      flags === null
        ? undefined
        : integer(flags, 0, 0xffffffff, 'advertisementFilter.advertisement.flags'),
    manufacturerData: list(
      manufacturerData,
      'advertisementFilter.advertisement.manufacturerData',
      (entry, name) => {
        object(entry, name)

        return [
          integer(entry.companyId, 0, 0xffff, `${name}.companyId`),
          bytes(entry.data, `${name}.data`)
        ]
      }
    ),
    dataSections: list(
      dataSections,
      'advertisementFilter.advertisement.dataSections',
      (entry, name) => {
        object(entry, name)

        return [
          integer(entry.dataType, 0, 0xff, `${name}.dataType`),
          bytes(entry.data, `${name}.data`)
        ]
      }
    ),
    bytePatterns: list(bytePatterns, 'advertisementFilter.bytePatterns', (entry, name) => {
      object(entry, name)

      return [
        integer(entry.dataType, 0, 0xff, `${name}.dataType`),
        integer(entry.offset, 0, 0x7fff, `${name}.offset`),
        bytes(entry.data, `${name}.data`)
      ]
    })
  }
}

function object(value, name) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object`)
  }
}

function list(value, name, fn) {
  if (!Array.isArray(value)) throw new TypeError(`${name} must be an array`)

  const result = []

  // An indexed loop, not map(): map() skips the holes of a sparse array,
  // which would reach native unvalidated.
  for (let i = 0; i < value.length; i++) result.push(fn(value[i], `${name}[${i}]`))

  return result
}

function integer(value, min, max, name) {
  if (!Number.isInteger(value)) throw new TypeError(`${name} must be an integer`)
  if (value < min || value > max) throw new RangeError(`${name} must be from ${min} to ${max}`)

  return value
}

function bytes(value, name) {
  if (!(value instanceof Uint8Array)) throw new TypeError(`${name} must be a Uint8Array`)
  if (value.byteLength > 0xffffffff) throw new RangeError(`${name} must be at most 4 GiB`)

  return value
}
