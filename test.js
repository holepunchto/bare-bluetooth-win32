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

test('Radio and BluetoothAdapter cannot be constructed directly', (t) => {
  t.exception.all(() => new Radio({}), /cannot be constructed directly/)
  t.exception.all(() => new BluetoothAdapter({}), /cannot be constructed directly/)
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

test('Radio stateChanged and destroy', async (t) => {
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

  const onstatechanged = () => {}

  radio.on('stateChanged', onstatechanged)
  radio.off('stateChanged', onstatechanged)
  radio.on('stateChanged', onstatechanged)

  radio.destroy()
  radio.destroy()

  t.is(radio.listenerCount('stateChanged'), 0)
  t.ok(Object.values(Radio.STATE).includes(radio.state))

  radio.on('stateChanged', onstatechanged)
  radio[Symbol.dispose]()
})
