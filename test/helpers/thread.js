const Thread = require('bare-thread')

// Slot 0 of every fixture's shared state: 1 once the fixture's thread has exited.
const EXITED = 0

// In a test: runs `filename` on its own thread with `size` shared slots, which `setup`
// may fill first, and waits up to `ms` for it to exit on its own. A thread still
// running then is terminated.
async function runFixture(filename, { size = 1, setup = null, ms = 15000 } = {}) {
  const state = new Int32Array(new SharedArrayBuffer(size * Int32Array.BYTES_PER_ELEMENT))

  if (setup !== null) setup(state)

  const thread = new Thread(filename, { data: state.buffer })

  const deadline = Date.now() + ms

  while (Atomics.load(state, EXITED) === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100))
  }

  const exitedOnItsOwn = Atomics.load(state, EXITED) === 1

  if (!exitedOnItsOwn) thread.terminate()

  thread.join()

  return { state, exitedOnItsOwn }
}

// In a fixture: the state its test shares, marked as exited when the thread exits.
function fixtureState() {
  const state = new Int32Array(Bare.Thread.self.data)

  Bare.on('exit', () => Atomics.store(state, EXITED, 1))

  return state
}

module.exports = { EXITED, runFixture, fixtureState }
