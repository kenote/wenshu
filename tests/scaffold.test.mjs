import assert from 'node:assert/strict'
import test from 'node:test'

test('scaffold test runner executes without business fixtures', () => {
  assert.equal(2 + 2, 4)
})
