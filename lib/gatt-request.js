const binding = require('../binding')
const GattReadRequestedEventArgs = require('./gatt-read-requested-event-args')
const GattWriteRequestedEventArgs = require('./gatt-write-requested-event-args')
const { requestState } = require('./constants')

class GattRequest {
  static _events = new Map([
    [
      'readRequested',
      {
        subscribe: binding.subscribeLocalCharacteristicReadRequested,
        unsubscribe: binding.unsubscribeLocalCharacteristicReadRequested,
        EventArgs: GattReadRequestedEventArgs,
        get Request() {
          return require('./gatt-read-request')
        }
      }
    ],
    [
      'writeRequested',
      {
        subscribe: binding.subscribeLocalCharacteristicWriteRequested,
        unsubscribe: binding.unsubscribeLocalCharacteristicWriteRequested,
        EventArgs: GattWriteRequestedEventArgs,
        get Request() {
          return require('./gatt-write-request')
        }
      }
    ]
  ])

  constructor() {
    throw new TypeError(`${new.target.name} cannot be constructed directly`)
  }

  static _from(characteristic, id, info, args) {
    const event = [...GattRequest._events.values()].find((event) => args instanceof event.EventArgs)

    if (event === undefined) {
      throw new TypeError(
        'args must be a GattReadRequestedEventArgs or a GattWriteRequestedEventArgs'
      )
    }

    const Request = event.Request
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
