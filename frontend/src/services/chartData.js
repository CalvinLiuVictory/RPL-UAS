const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function monthlyActivity(complaints, now = new Date()) {
  const rows = MONTHS.slice(0, now.getMonth() + 1).map(month => ({ month, created: 0, resolved: 0 }))
  const count = (value, key) => {
    const date = new Date(value)
    if (date.getFullYear() === now.getFullYear() && rows[date.getMonth()]) rows[date.getMonth()][key] += 1
  }
  for (const item of complaints) {
    count(item.created_at, 'created')
    // shortcut: no resolved_at column, so updated_at stands in; add the column if finished tickets get edited later
    if (item.status === 'Selesai') count(item.updated_at, 'resolved')
  }
  return rows
}

export function parsePriority(deskripsi) {
  return deskripsi?.match(/^\[[^\]]*\|\s*Prioritas:\s*([^\]]+)\]/)?.[1].trim() || 'Normal'
}

// New rows carry kategori/prioritas columns; older rows only have the "[Category | Prioritas: X] ..." prefix in deskripsi
export function categoryOf(item) {
  return item.kategori || item.deskripsi?.match(/^\[([^|\]]+)\|/)?.[1].trim() || 'Other'
}

export function priorityOf(item) {
  return item.prioritas || parsePriority(item.deskripsi)
}

export function categoryShare(complaints) {
  const totals = {}
  for (const item of complaints) {
    const category = categoryOf(item)
    totals[category] = (totals[category] || 0) + 1
  }
  return Object.entries(totals)
    .sort((a, b) => b[1] - a[1])
    .map(([label, total]) => [label, Math.round((total / complaints.length) * 100)])
}
