const test = require('brittle')

test('addon loads', (t) => {
  const binding = require('./binding')
  t.is(typeof binding, 'object')
})

test('package loads', (t) => {
  t.execution(() => require('.'))
})
