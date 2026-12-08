// The part both event args share: getRequestAsync(); the deferral stays native.
// The outcome is kept until asked for, so a rejection nobody asked for is never
// unhandled.
class GattRequestedEventArgs {
  static _from(Class) {
    const args = Object.create(Class.prototype)
    args._settled = false
    args._error = null
    args._request = null
    args._promise = null
    args._resolve = null
    args._reject = null
    return args
  }

  getRequestAsync() {
    if (this._promise === null) {
      this._promise = new Promise((resolve, reject) => {
        if (!this._settled) {
          this._resolve = resolve
          this._reject = reject
        } else if (this._error !== null) {
          reject(this._error)
        } else {
          resolve(this._request)
        }
      })
    }

    return this._promise
  }

  _settle(error, request) {
    if (this._settled) return
    this._settled = true
    this._error = error
    this._request = request

    if (this._resolve === null) return

    if (error !== null) this._reject(error)
    else this._resolve(request)
  }
}

module.exports = GattRequestedEventArgs
