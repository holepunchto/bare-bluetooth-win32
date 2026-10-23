const test = require('brittle')
const { BluetoothAdapter, Radio } = require('.')

test('addon loads', (t) => {
  const binding = require('./binding')

  t.is(typeof binding, 'object')
})

test('package loads', (t) => {
  t.execution(() => require('.'))
})

test('BluetoothAdapter.getDefaultAsync', async (t) => {
  const adapter = await BluetoothAdapter.getDefaultAsync()

  if (adapter === null) {
    t.pass('no Bluetooth adapter on this machine')
    return
  }

  t.is(typeof adapter.deviceId, 'string')
  t.is(typeof adapter.bluetoothAddress, 'bigint')
  t.is(typeof adapter.isLowEnergySupported, 'boolean')
  t.is(typeof adapter.isCentralRoleSupported, 'boolean')
  t.is(typeof adapter.isPeripheralRoleSupported, 'boolean')
})

test('Radio.STATE', (t) => {
  t.alike(Radio.STATE, { UNKNOWN: 0, ON: 1, OFF: 2, DISABLED: 3 })
})

test('BluetoothAdapter.getRadioAsync', async (t) => {
  const adapter = await BluetoothAdapter.getDefaultAsync()

  if (adapter === null) {
    t.pass('no Bluetooth adapter on this machine')
    return
  }

  const radio = await adapter.getRadioAsync()

  if (radio === null) {
    t.pass('no radio for this adapter')
    return
  }

  t.ok(radio instanceof Radio)
  t.ok(Object.values(Radio.STATE).includes(radio.state))
})
