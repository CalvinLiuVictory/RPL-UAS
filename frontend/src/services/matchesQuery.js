// Search box helper: matches the values of a row (nested too), never its field names
export function matchesQuery(row, query) {
  const needle = (query || '').toLowerCase()
  if (!needle) return true
  const hasValue = (value) => {
    if (value === null || value === undefined) return false
    if (typeof value === 'object') return Object.values(value).some(hasValue)
    return String(value).toLowerCase().includes(needle)
  }
  return hasValue(row)
}
