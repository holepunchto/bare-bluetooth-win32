const binding = require('../binding')
const BluetoothLEAdvertisement = require('./bluetooth-le-advertisement')
const { checkRecord, checkArray, checkInteger, checkBytes } = require('./check')

class BluetoothLEAdvertisementFilter {
  constructor() {
    this._wrapper = binding.initFilter()
    this._advertisement = null
  }

  static _from(wrapper) {
    if (!wrapper) {
      throw new TypeError('BluetoothLEAdvertisementFilter cannot be constructed directly')
    }

    const filter = Object.create(BluetoothLEAdvertisementFilter.prototype)
    filter._wrapper = wrapper
    filter._advertisement = null
    return filter
  }

  get advertisement() {
    if (this._advertisement === null) {
      this._advertisement = BluetoothLEAdvertisement._from(
        binding.getFilterAdvertisement(this._wrapper)
      )
    }

    return this._advertisement
  }

  set advertisement(advertisement) {
    if (!(advertisement instanceof BluetoothLEAdvertisement)) {
      throw new TypeError('advertisement must be a BluetoothLEAdvertisement')
    }

    binding.setFilterAdvertisement(this._wrapper, advertisement._wrapper)

    this._advertisement = advertisement
  }

  get bytePatterns() {
    return Object.freeze(binding.getFilterBytePatterns(this._wrapper).map(Object.freeze))
  }

  set bytePatterns(bytePatterns) {
    checkArray(bytePatterns, 'bytePatterns')

    const patterns = Array.from(bytePatterns, (pattern, i) => {
      const name = `bytePatterns[${i}]`
      checkRecord(pattern, name)

      const { dataType, offset, data } = pattern
      checkInteger(dataType, 0, 0xff, `${name}.dataType`)
      checkInteger(offset, 0, 0x7fff, `${name}.offset`)
      checkBytes(data, `${name}.data`)

      return [dataType, offset, data]
    })

    binding.setFilterBytePatterns(this._wrapper, patterns)
  }
}

module.exports = BluetoothLEAdvertisementFilter
