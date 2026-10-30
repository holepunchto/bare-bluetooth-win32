const test = require('brittle')
const { BluetoothAdapter, Radio } = require('..')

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
