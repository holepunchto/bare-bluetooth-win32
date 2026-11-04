const test = require('brittle')
const { BluetoothLEAdvertisement, constants } = require('..')

const { GENERAL_DISCOVERABLE_MODE, CLASSIC_NOT_SUPPORTED } = constants.advertisementFlags
const { SERVICE_DATA_16BIT_UUIDS, MANUFACTURER_SPECIFIC_DATA } = constants.advertisementDataType

test('BluetoothLEAdvertisement properties', (t) => {
  const advertisement = new BluetoothLEAdvertisement()

  t.test('localName', (t) => {
    advertisement.localName = 'LP'
    t.is(advertisement.localName, 'LP')
  })

  t.test('flags, with the top bit, and cleared', (t) => {
    advertisement.flags = GENERAL_DISCOVERABLE_MODE | CLASSIC_NOT_SUPPORTED
    t.is(advertisement.flags, GENERAL_DISCOVERABLE_MODE | CLASSIC_NOT_SUPPORTED)

    advertisement.flags = 0xffffffff
    t.is(advertisement.flags, 0xffffffff)

    advertisement.flags = null
    t.is(advertisement.flags, null)
  })

  t.test('serviceUuids, lowercased', (t) => {
    advertisement.serviceUuids = ['0000A501-0000-1000-8000-00805F9B34FB']
    t.alike(advertisement.serviceUuids, ['0000a501-0000-1000-8000-00805f9b34fb'])
  })

  t.test('manufacturerData, replaced and copied', (t) => {
    advertisement.manufacturerData = [
      { companyId: 0x0006, data: Uint8Array.of(1) },
      { companyId: 0x0075, data: Uint8Array.of(2) }
    ]

    const data = Uint8Array.of(0x10, 0x05)
    advertisement.manufacturerData = [{ companyId: 0x004c, data }]

    data[0] = 0xff
    advertisement.manufacturerData[0].data[1] = 0xff

    t.alike(advertisement.manufacturerData, [
      { companyId: 0x004c, data: Uint8Array.of(0x10, 0x05) }
    ])
  })

  t.test('dataSections', (t) => {
    advertisement.dataSections = [
      { dataType: SERVICE_DATA_16BIT_UUIDS, data: Uint8Array.of(0xf1, 0xfc, 0x01) }
    ]
    t.alike(advertisement.dataSections, [
      { dataType: SERVICE_DATA_16BIT_UUIDS, data: Uint8Array.of(0xf1, 0xfc, 0x01) }
    ])
  })

  t.test('a list read is frozen, entries too', (t) => {
    t.exception.all(() => advertisement.serviceUuids.push('x'), TypeError)
    t.exception.all(() => {
      'use strict'
      advertisement.manufacturerData[0].companyId = 6
    }, TypeError)
  })
})

test('BluetoothLEAdvertisement queries', (t) => {
  const advertisement = new BluetoothLEAdvertisement()

  advertisement.manufacturerData = [
    { companyId: 0x0006, data: Uint8Array.of(1) },
    { companyId: 0x004c, data: Uint8Array.of(2) }
  ]
  advertisement.dataSections = [
    { dataType: SERVICE_DATA_16BIT_UUIDS, data: Uint8Array.of(3) },
    { dataType: MANUFACTURER_SPECIFIC_DATA, data: Uint8Array.of(4) }
  ]

  t.alike(advertisement.getManufacturerDataByCompanyId(0x004c), [
    { companyId: 0x004c, data: Uint8Array.of(2) }
  ])
  t.alike(advertisement.getSectionsByType(SERVICE_DATA_16BIT_UUIDS), [
    { dataType: SERVICE_DATA_16BIT_UUIDS, data: Uint8Array.of(3) }
  ])
})

test('BluetoothLEAdvertisement validation', (t) => {
  const advertisement = new BluetoothLEAdvertisement()

  advertisement.serviceUuids = ['0000a501-0000-1000-8000-00805f9b34fb']

  t.test('malformed UUID', (t) =>
    t.exception.all(() => {
      advertisement.serviceUuids = ['a501']
    }, TypeError)
  )
  t.test('number out of range', (t) =>
    t.exception.all(() => {
      advertisement.dataSections = [{ dataType: 256, data: new Uint8Array() }]
    }, RangeError)
  )
  t.test('a rejected list keeps the previous one', (t) =>
    t.alike(advertisement.serviceUuids, ['0000a501-0000-1000-8000-00805f9b34fb'])
  )
})
