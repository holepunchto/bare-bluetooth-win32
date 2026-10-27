const test = require('brittle')
const { BluetoothAdapter } = require('.')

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
