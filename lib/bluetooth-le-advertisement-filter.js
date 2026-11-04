const binding = require('../binding')
const BluetoothLEAdvertisement = require('./bluetooth-le-advertisement')
const { checkRecord, checkArray, checkInteger, checkBytes } = require('./check')

class BluetoothLEAdvertisementFilter {
  constructor() {
    this._wrapper = binding.filterInit()
    this._advertisement = null
  }

  static _from(wrapper) {
    const filter = Object.create(BluetoothLEAdvertisementFilter.prototype)
    filter._wrapper = wrapper
    filter._advertisement = null
    return filter
  }

  get advertisement() {
    if (this._advertisement === null) {
      this._advertisement = BluetoothLEAdvertisement._from(
        binding.filterAdvertisement(this._wrapper)
      )
    }

    return this._advertisement
  }

  set advertisement(advertisement) {
    if (!(advertisement instanceof BluetoothLEAdvertisement)) {
      throw new TypeError('advertisement must be a BluetoothLEAdvertisement')
    }

    binding.filterSetAdvertisement(this._wrapper, advertisement._wrapper)

    this._advertisement = advertisement
  }

  get bytePatterns() {
    return Object.freeze(binding.filterBytePatterns(this._wrapper).map(Object.freeze))
  }

  set bytePatterns(bytePatterns) {
    checkArray(bytePatterns, 'bytePatterns')

    const patterns = []

    for (let i = 0; i < bytePatterns.length; i++) {
      const name = `bytePatterns[${i}]`
      const pattern = bytePatterns[i]
      checkRecord(pattern, name)

      const { dataType, offset, data } = pattern
      checkInteger(dataType, 0, 0xff, `${name}.dataType`)
      checkInteger(offset, 0, 0x7fff, `${name}.offset`)
      checkBytes(data, `${name}.data`)

      patterns.push([dataType, offset, data])
    }

    binding.filterSetBytePatterns(this._wrapper, patterns)
  }
}

module.exports = BluetoothLEAdvertisementFilter
