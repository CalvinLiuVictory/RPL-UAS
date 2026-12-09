import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesQuery } from '../src/services/matchesQuery.js'

const row = { id: 'REQ-7', status: 'Diproses', reporter: 'Budi Mahasiswa', raw: { perangkat: { nama_perangkat: 'Proyektor Epson' } } }

test('matchesQuery finds values, nested ones too, ignoring case', () => {
  assert.equal(matchesQuery(row, 'proyektor'), true)
  assert.equal(matchesQuery(row, 'BUDI'), true)
  assert.equal(matchesQuery(row, 'req-7'), true)
})

test('matchesQuery ignores field names', () => {
  assert.equal(matchesQuery(row, 'status'), false)
  assert.equal(matchesQuery(row, 'nama_perangkat'), false)
  assert.equal(matchesQuery(row, 'reporter'), false)
})

test('matchesQuery treats an empty query as match-all', () => {
  assert.equal(matchesQuery(row, ''), true)
  assert.equal(matchesQuery(row, undefined), true)
})
