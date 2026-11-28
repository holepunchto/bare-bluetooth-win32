const binding = require('../binding')
const constants = require('./constants')
const { checkBytes, checkEnum, checkInteger } = require('./check')

class GattLocalCharacteristicParameters {
  constructor() {
    this._wrapper = binding.initLocalCharacteristicParameters()
  }

  get characteristicProperties() {
    return binding.getLocalCharacteristicParametersCharacteristicProperties(this._wrapper)
  }

  set characteristicProperties(characteristicProperties) {
    checkInteger(characteristicProperties, 0, 0xffffffff, 'characteristicProperties')

    binding.setLocalCharacteristicParametersCharacteristicProperties(
      this._wrapper,
      characteristicProperties
    )
  }

  get readProtectionLevel() {
    return binding.getLocalCharacteristicParametersReadProtectionLevel(this._wrapper)
  }

  set readProtectionLevel(readProtectionLevel) {
    checkEnum(readProtectionLevel, constants.protectionLevel, 'readProtectionLevel')

    binding.setLocalCharacteristicParametersReadProtectionLevel(this._wrapper, readProtectionLevel)
  }

  get writeProtectionLevel() {
    return binding.getLocalCharacteristicParametersWriteProtectionLevel(this._wrapper)
  }

  set writeProtectionLevel(writeProtectionLevel) {
    checkEnum(writeProtectionLevel, constants.protectionLevel, 'writeProtectionLevel')

    binding.setLocalCharacteristicParametersWriteProtectionLevel(
      this._wrapper,
      writeProtectionLevel
    )
  }

  get staticValue() {
    return binding.getLocalCharacteristicParametersStaticValue(this._wrapper)
  }

  set staticValue(staticValue) {
    if (staticValue !== null) checkBytes(staticValue, 'staticValue')

    binding.setLocalCharacteristicParametersStaticValue(
      this._wrapper,
      staticValue === null ? undefined : staticValue
    )
  }
}

module.exports = GattLocalCharacteristicParameters
