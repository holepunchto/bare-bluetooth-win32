const binding = require('../binding')
const { checkRecord, checkArray, checkInteger, checkUuid, checkBytes } = require('./check')

class BluetoothLEAdvertisement {
  constructor() {
    this._wrapper = binding.advertisementInit()
  }

  // Wraps a WinRT advertisement that already exists (the one a filter
  // holds). Not the constructor: a public constructor that took a wrapper
  // could be handed anything, and jstl doesn't check what it gets.
  static _from(wrapper) {
    const advertisement = Object.create(BluetoothLEAdvertisement.prototype)
    advertisement._wrapper = wrapper
    return advertisement
  }

  get localName() {
    return binding.advertisementLocalName(this._wrapper)
  }

  set localName(localName) {
    if (typeof localName !== 'string') throw new TypeError('localName must be a string')

    binding.advertisementSetLocalName(this._wrapper, localName)
  }

  // null when absent; assigning null clears it.
  get flags() {
    return binding.advertisementFlags(this._wrapper)
  }

  set flags(flags) {
    if (flags !== null) {
      if (!Number.isInteger(flags)) throw new TypeError('flags must be an integer or null')

      checkInteger(flags, 0, 0xffffffff, 'flags')
    }

    binding.advertisementSetFlags(this._wrapper, flags)
  }

  get serviceUuids() {
    return Object.freeze(binding.advertisementServiceUuids(this._wrapper))
  }

  set serviceUuids(serviceUuids) {
    checkArray(serviceUuids, 'serviceUuids')

    const uuids = []

    for (let i = 0; i < serviceUuids.length; i++) {
      const uuid = serviceUuids[i]
      checkUuid(uuid, `serviceUuids[${i}]`)
      uuids.push(uuid)
    }

    binding.advertisementSetServiceUuids(this._wrapper, uuids)
  }

  get manufacturerData() {
    return Object.freeze(binding.advertisementManufacturerData(this._wrapper).map(Object.freeze))
  }

  // Records cross as small arrays, which jstl reads as tuples.
  set manufacturerData(manufacturerData) {
    checkArray(manufacturerData, 'manufacturerData')

    const entries = []

    for (let i = 0; i < manufacturerData.length; i++) {
      const name = `manufacturerData[${i}]`
      const entry = manufacturerData[i]
      checkRecord(entry, name)

      const { companyId, data } = entry
      checkInteger(companyId, 0, 0xffff, `${name}.companyId`)
      checkBytes(data, `${name}.data`)

      entries.push([companyId, data])
    }

    binding.advertisementSetManufacturerData(this._wrapper, entries)
  }

  get dataSections() {
    return Object.freeze(binding.advertisementDataSections(this._wrapper).map(Object.freeze))
  }

  set dataSections(dataSections) {
    checkArray(dataSections, 'dataSections')

    const sections = []

    for (let i = 0; i < dataSections.length; i++) {
      const name = `dataSections[${i}]`
      const section = dataSections[i]
      checkRecord(section, name)

      const { dataType, data } = section
      checkInteger(dataType, 0, 0xff, `${name}.dataType`)
      checkBytes(data, `${name}.data`)

      sections.push([dataType, data])
    }

    binding.advertisementSetDataSections(this._wrapper, sections)
  }

  getManufacturerDataByCompanyId(companyId) {
    checkInteger(companyId, 0, 0xffff, 'companyId')

    return Object.freeze(
      binding
        .advertisementGetManufacturerDataByCompanyId(this._wrapper, companyId)
        .map(Object.freeze)
    )
  }

  getSectionsByType(dataType) {
    checkInteger(dataType, 0, 0xff, 'dataType')

    return Object.freeze(
      binding.advertisementGetSectionsByType(this._wrapper, dataType).map(Object.freeze)
    )
  }
}

module.exports = BluetoothLEAdvertisement
