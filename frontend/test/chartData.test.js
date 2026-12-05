import test from 'node:test'
import assert from 'node:assert/strict'
import { monthlyActivity, categoryShare, parsePriority } from '../src/services/chartData.js'

const now = new Date(2026, 2, 15) // Maret 2026

test('monthlyActivity counts this year only, January to the current month', () => {
  const rows = [
    { status: 'Selesai', created_at: new Date(2026, 0, 5), updated_at: new Date(2026, 2, 1) },
    { status: 'Diproses', created_at: new Date(2026, 2, 2), updated_at: new Date(2026, 2, 3) },
    { status: 'Selesai', created_at: new Date(2025, 2, 2), updated_at: new Date(2025, 2, 9) },
  ]
  assert.deepEqual(monthlyActivity(rows, now), [
    { month: 'Jan', created: 1, resolved: 0 },
    { month: 'Feb', created: 0, resolved: 0 },
    { month: 'Mar', created: 1, resolved: 1 },
  ])
})

test('categoryShare reads the category prefix, largest first', () => {
  const rows = [
    { deskripsi: '[Electrical | Prioritas: High] Lampu: mati' },
    { deskripsi: '[Electrical | Prioritas: Normal] Stop kontak: longgar' },
    { deskripsi: '[Plumbing | Prioritas: Normal] Keran: bocor' },
    { deskripsi: 'tanpa kategori' },
  ]
  assert.deepEqual(categoryShare(rows), [['Electrical', 50], ['Plumbing', 25], ['Other', 25]])
  assert.deepEqual(categoryShare([]), [])
})

test('parsePriority reads the form prefix, defaults to Normal', () => {
  assert.equal(parsePriority('[Electrical | Prioritas: Urgent] Lampu: mati'), 'Urgent')
  assert.equal(parsePriority('tanpa awalan Prioritas: High'), 'Normal')
  assert.equal(parsePriority(undefined), 'Normal')
})
