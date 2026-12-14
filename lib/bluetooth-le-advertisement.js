const binding = require('../binding')
const { checkRecord, checkArray, checkInteger, checkUuid, checkBytes } = require('./check')

class BluetoothLEAdvertisement {
  constructor() {
    this._wrapper = binding.initAdvertisement()
  }

  static _from(wrapper) {
    if (!wrapper) throw new TypeError('BluetoothLEAdvertisement cannot be constructed directly')

    const advertisement = Object.create(BluetoothLEAdvertisement.prototype)
    advertisement._wrapper = wrapper
    return advertisement
  }

  get localName() {
    return binding.getAdvertisementLocalName(this._wrapper)
  }

  set localName(localName) {
    if (typeof localName !== 'string') throw new TypeError('localName must be a string')

    binding.setAdvertisementLocalName(this._wrapper, localName)
  }

  get flags() {
    return binding.getAdvertisementFlags(this._wrapper)
  }

  set flags(flags) {
    if (flags === undefined) flags = 0
    else if (!Number.isInteger(flags)) {
      throw new TypeError('flags must be an integer or undefined')
    }

    checkInteger(flags, 0, 0xffffffff, 'flags')

    binding.setAdvertisementFlags(this._wrapper, flags)
  }

  get serviceUuids() {
    return Object.freeze(binding.getAdvertisementServiceUuids(this._wrapper))
  }

  set serviceUuids(serviceUuids) {
    checkArray(serviceUuids, 'serviceUuids')

    const uuids = Array.from(serviceUuids, (uuid, i) => {
      checkUuid(uuid, `serviceUuids[${i}]`)

      return uuid
    })

    binding.setAdvertisementServiceUuids(this._wrapper, uuids)
  }

  get manufacturerData() {
    return Object.freeze(binding.getAdvertisementManufacturerData(this._wrapper).map(Object.freeze))
  }

  set manufacturerData(manufacturerData) {
    checkArray(manufacturerData, 'manufacturerData')

    const entries = Array.from(manufacturerData, (entry, i) => {
      const name = `manufacturerData[${i}]`
      checkRecord(entry, name)

      const { companyId, data } = entry
      checkInteger(companyId, 0, 0xffff, `${name}.companyId`)
      checkBytes(data, `${name}.data`)

      return [companyId, data]
    })

    binding.setAdvertisementManufacturerData(this._wrapper, entries)
  }

  get dataSections() {
    return Object.freeze(binding.getAdvertisementDataSections(this._wrapper).map(Object.freeze))
  }

  set dataSections(dataSections) {
    checkArray(dataSections, 'dataSections')

    const sections = Array.from(dataSections, (section, i) => {
      const name = `dataSections[${i}]`
      checkRecord(section, name)

      const { dataType, data } = section
      checkInteger(dataType, 0, 0xff, `${name}.dataType`)
      checkBytes(data, `${name}.data`)

      return [dataType, data]
    })

    binding.setAdvertisementDataSections(this._wrapper, sections)
  }

  getManufacturerDataByCompanyId(companyId) {
    checkInteger(companyId, 0, 0xffff, 'companyId')

    return Object.freeze(
      binding
        .getAdvertisementManufacturerDataByCompanyId(this._wrapper, companyId)
        .map(Object.freeze)
    )
  }

  getSectionsByType(dataType) {
    checkInteger(dataType, 0, 0xff, 'dataType')

    return Object.freeze(
      binding.getAdvertisementSectionsByType(this._wrapper, dataType).map(Object.freeze)
    )
  }
}

module.exports = BluetoothLEAdvertisement
