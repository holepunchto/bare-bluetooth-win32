const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

exports.checkBoolean = function checkBoolean(value, name) {
  if (typeof value !== 'boolean') throw new TypeError(`${name} must be a boolean`)
}

exports.checkRecord = function checkRecord(value, name) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object`)
  }
}

exports.checkArray = function checkArray(value, name) {
  if (!Array.isArray(value)) throw new TypeError(`${name} must be an array`)
}

exports.checkInteger = function checkInteger(value, min, max, name) {
  if (!Number.isInteger(value)) throw new TypeError(`${name} must be an integer`)
  if (value < min || value > max) throw new RangeError(`${name} must be from ${min} to ${max}`)
}

exports.checkBigUint64 = function checkBigUint64(value, name) {
  if (typeof value !== 'bigint') throw new TypeError(`${name} must be a bigint`)
  if (value < 0n || value > 0xffffffffffffffffn) {
    throw new RangeError(`${name} must be from 0 to 2^64 - 1`)
  }
}

exports.checkEnum = function checkEnum(value, constants, name) {
  if (!Number.isInteger(value)) throw new TypeError(`${name} must be an integer`)
  if (!Object.values(constants).includes(value)) {
    throw new RangeError(`${name} must be one of ${Object.values(constants).join(', ')}`)
  }
}

exports.checkUuid = function checkUuid(value, name) {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new TypeError(`${name} must be a full 128-bit UUID string`)
  }
}

// WinRT's buffers are 32-bit; a detached Uint8Array arrives as empty.
exports.checkBytes = function checkBytes(value, name) {
  if (!(value instanceof Uint8Array)) throw new TypeError(`${name} must be a Uint8Array`)
  if (value.byteLength > 0xffffffff) throw new RangeError(`${name} must be less than 4 GiB`)
}
