const test = require('brittle')
const { BluetoothAdapter, constants } = require('..')

test('Radio destroy cleans up stateChanged subscriptions', async (t) => {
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

  // Subscribe, unsubscribe, subscribe again: native follows the listener count.
  radio.on('stateChanged', onstatechanged)
  radio.off('stateChanged', onstatechanged)
  radio.on('stateChanged', onstatechanged)

  radio.destroy()
  radio.destroy() // a second destroy() does nothing

  t.is(radio.listenerCount('stateChanged'), 0, 'destroy() removes the stateChanged listeners')
  t.ok(
    Object.values(constants.radioState).includes(radio.state),
    'state is still readable after destroy()'
  )

  // A listener added after destroy() doesn't subscribe again.
  radio.on('stateChanged', onstatechanged)
  radio[Symbol.dispose]()
})
