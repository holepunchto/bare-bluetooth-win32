// Shared by test/peer/server.js (the first machine) and test/peer/client.js (the second).
exports.SERVICE = 'c7e1f4a0-2b3d-4e5f-8a6b-9c0d1e2f3a40'
exports.READ = 'c7e1f4a1-2b3d-4e5f-8a6b-9c0d1e2f3a40' // a read answered with READ_VALUE
exports.WRITE = 'c7e1f4a2-2b3d-4e5f-8a6b-9c0d1e2f3a40' // writes with and without response
exports.REFUSE = 'c7e1f4a3-2b3d-4e5f-8a6b-9c0d1e2f3a40' // a read and a write refused
exports.LONG = 'c7e1f4a4-2b3d-4e5f-8a6b-9c0d1e2f3a40' // a write longer than one packet
exports.MIXED = 'c7e1f4a5-2b3d-4e5f-8a6b-9c0d1e2f3a40' // a read and a write on one characteristic
exports.HELD = 'c7e1f4a6-2b3d-4e5f-8a6b-9c0d1e2f3a40' // a write held, then the characteristic destroyed
exports.DEADLINE = 'c7e1f4a7-2b3d-4e5f-8a6b-9c0d1e2f3a40' // a read nobody answers
exports.STATIC = 'c7e1f4a8-2b3d-4e5f-8a6b-9c0d1e2f3a40' // a static value, no listener
exports.NOTIFY = 'c7e1f4a9-2b3d-4e5f-8a6b-9c0d1e2f3a40'
exports.INDICATE = 'c7e1f4aa-2b3d-4e5f-8a6b-9c0d1e2f3a40'
exports.DONE = 'c7e1f4ab-2b3d-4e5f-8a6b-9c0d1e2f3a40' // the client's last write: the server may close

exports.EXIT_SERVICE = 'c7e1f4b0-2b3d-4e5f-8a6b-9c0d1e2f3a40' // published by a thread that exits
exports.EXIT_READ = 'c7e1f4b1-2b3d-4e5f-8a6b-9c0d1e2f3a40' // its read, held when the thread exits

exports.READ_VALUE = 'read'
exports.WITH_RESPONSE = 'with response'
exports.WITHOUT_RESPONSE = 'without response'
exports.MIXED_VALUE = 'mixed'
exports.STATIC_VALUE = 'static'
exports.HELD_VALUE = 'held'
exports.LONG_LENGTH = 300
exports.longValue = () => Uint8Array.from({ length: exports.LONG_LENGTH }, (_, i) => i % 251)
exports.VENDOR_ERROR = 0x80

// The exit fixture's slots, after the thread helper's EXITED (0).
exports.exitSlot = {
  PUBLISHED: 1, // 1 once its service is advertised
  HELD: 2, // 1 once it holds a read request
  STATE: 3, // that request's state when Bare.exit() was called
  FAILED: 4 // 1 if its setup failed
}

exports.EXIT_SLOTS = 5
