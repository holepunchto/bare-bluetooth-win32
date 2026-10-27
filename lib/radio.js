const binding = require('../binding')

class Radio {
  static STATE = {
    UNKNOWN: binding.RADIO_STATE_UNKNOWN,
    ON: binding.RADIO_STATE_ON,
    OFF: binding.RADIO_STATE_OFF,
    DISABLED: binding.RADIO_STATE_DISABLED
  }

  constructor(info) {
    if (!info || !info.wrapper) throw new TypeError('Radio cannot be constructed directly')

    this._wrapper = info.wrapper
  }

  get state() {
    return binding.radioState(this._wrapper)
  }
}

module.exports = Radio
