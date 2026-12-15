const binding = require('../binding')
const { requestState } = require('./constants')

class GattRequest {
  constructor() {
    throw new TypeError(`${new.target.name} cannot be constructed directly`)
  }

  static get _kinds() {
    return [require('./gatt-read-request'), require('./gatt-write-request')]
  }

  static _subscribe(characteristic, name) {
    const Request = GattRequest._kinds.find((kind) => kind._event === name)
    if (Request === undefined) return

    Request._subscribeEvent(characteristic._wrapper, characteristic, characteristic._onrequest)
  }

  static _unsubscribe(characteristic, name) {
    const Request = GattRequest._kinds.find((kind) => kind._event === name)
    if (Request === undefined) return

    Request._unsubscribeEvent(characteristic._wrapper)
  }

  static _removeAllListeners(characteristic) {
    for (const Request of GattRequest._kinds) characteristic.removeAllListeners(Request._event)
  }

  static _requested(info) {
    const [Read, Write] = GattRequest._kinds
    const Request = info.write ? Write : Read

    return { name: Request._event, Request, args: Request._EventArgs._from() }
  }

  static _from(characteristic, id, info, Request) {
    const request = Object.create(Request.prototype)
    request._characteristic = characteristic
    request._id = id
    request._offset = info.offset
    request._state = info.state
    Request._init(request, info)
    return request
  }

  // An ended request takes only a final state, Completed or Canceled: never
  // Pending, never -1.
  _setFinalState(state) {
    if (state === requestState.COMPLETED || state === requestState.CANCELED) this._state = state
  }

  get offset() {
    return this._offset
  }

  get state() {
    const state = binding.getLocalCharacteristicRequestState(
      this._characteristic._wrapper,
      this._id
    )

    if (state >= 0) this._state = state

    return this._state
  }
}

module.exports = GattRequest
