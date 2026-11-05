const test = require('brittle')
const { BluetoothLEAdvertisement, BluetoothLEAdvertisementFilter, constants } = require('..')

const { MANUFACTURER_SPECIFIC_DATA } = constants.advertisementDataType

test('BluetoothLEAdvertisementFilter', (t) => {
  const filter = new BluetoothLEAdvertisementFilter()

  t.test('advertisement stays the same object', (t) => {
    t.is(filter.advertisement, filter.advertisement)
  })

  t.test('an assigned advertisement comes back', (t) => {
    const advertisement = new BluetoothLEAdvertisement()
    advertisement.localName = 'LP'

    filter.advertisement = advertisement

    t.is(filter.advertisement, advertisement)
    t.is(filter.advertisement.localName, 'LP')
  })

  t.test('bytePatterns', (t) => {
    const bytePatterns = [
      { dataType: MANUFACTURER_SPECIFIC_DATA, offset: 0, data: Uint8Array.of(0x4c, 0x00) }
    ]
    filter.bytePatterns = bytePatterns
    t.alike(filter.bytePatterns, bytePatterns)
  })
})

test('BluetoothLEAdvertisementFilter validation', (t) => {
  const filter = new BluetoothLEAdvertisementFilter()

  t.test('data not a Uint8Array', (t) =>
    t.exception.all(() => {
      filter.bytePatterns = [{ dataType: 0xff, offset: 0, data: [1] }]
    }, TypeError)
  )

  t.test('not an advertisement', (t) =>
    t.exception.all(() => {
      filter.advertisement = {}
    }, TypeError)
  )
})
