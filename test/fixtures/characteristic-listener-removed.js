const env = require('bare-env')
const { BluetoothLEDevice, constants } = require('../..')
const { fixtureState } = require('../helpers/thread')

const SERVICE = 'a3f5c2d0-4b7e-4c1a-9e2f-6d8b1c0e7f42'
const HELLO = 'a3f5c2d1-4b7e-4c1a-9e2f-6d8b1c0e7f42'

const FAILED_STEP = 1 // slot: the step that failed, 0 if none (as in the test)

const state = fixtureState()

async function main() {
  const device = await BluetoothLEDevice.fromBluetoothAddressAsync(
    BigInt('0x' + env.BARE_BLUETOOTH_TEST_ADDRESS)
  )
  if (device === null) return Atomics.store(state, FAILED_STEP, 1)

  const { services } = await device.getGattServicesForUuidAsync(SERVICE, constants.cacheMode.CACHED)
  if (services.length === 0) return Atomics.store(state, FAILED_STEP, 2)

  const { status, characteristics } = await services[0].getCharacteristicsForUuidAsync(
    HELLO,
    constants.cacheMode.CACHED
  )
  if (characteristics.length === 0) return Atomics.store(state, FAILED_STEP, 100 + status)

  const [characteristic] = characteristics
  const onvaluechanged = () => {}

  characteristic.on('valueChanged', onvaluechanged)
  characteristic.off('valueChanged', onvaluechanged)
  globalThis.characteristic = characteristic // reachable: only the listener's removal may let the thread exit

  services[0].destroy()
  device.destroy()
}

main().catch(() => Atomics.store(state, FAILED_STEP, 9))
