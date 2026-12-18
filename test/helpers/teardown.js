// The teardown fixture's slots, after the helper's EXITED (0).
const slot = {
  CASE: 1, // the work to start before Bare exits, one of `cases`
  STARTED: 2, // 1 once the work was started
  UNSETTLED: 3, // 1 if the work had not settled when Bare.exit() was called
  FAILED: 4 // 1 if the setup before the work failed
}

const SLOTS = 5

const cases = {
  ADAPTER_LOOKUP: 0,
  RADIO_LOOKUP: 1,
  RADIO_LISTENER: 2,
  WATCHER: 3,
  PROVIDER_CREATION: 4,
  CHARACTERISTIC_CREATION: 5,
  ADVERTISING: 6,
  CHARACTERISTIC_LISTENERS: 7,
  NOTIFICATION: 8,
  DESTROYED: 9,
  DEVICE_LOOKUP: 10,
  SERVICE_DISCOVERY: 11,
  CHARACTERISTIC_DISCOVERY: 12,
  READ: 13,
  WRITE: 14,
  CCCD_WRITE: 15,
  VALUE_CHANGED: 16,
  SESSION_LOOKUP: 17,
  SESSION: 18
}

module.exports = { slot, SLOTS, cases }
