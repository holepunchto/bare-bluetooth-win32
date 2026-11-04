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
    filter.bytePatterns = [
      { dataType: MANUFACTURER_SPECIFIC_DATA, offset: 0, data: Uint8Array.of(0x4c, 0x00) }
    ]
    t.alike(filter.bytePatterns, [
      { dataType: MANUFACTURER_SPECIFIC_DATA, offset: 0, data: Uint8Array.of(0x4c, 0x00) }
    ])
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

test('BluetoothLEAdvertisement and BluetoothLEAdvertisementFilter hot calls', (t) => {
  let filter
  for (let i = 0; i < 10000; i++) {
    filter = new BluetoothLEAdvertisementFilter()
    filter.advertisement = new BluetoothLEAdvertisement()
    filter.advertisement.flags = i % 2 ? 6 : null
  }

  t.is(filter.advertisement.flags, 6)
})
