// Recover only complete, independently parsed JSON objects. A truncated price
// or a fragment from a different response must never enter the budget.
type Fields = Record<string, unknown>
type FetchGroup = (shape: Fields, context: Fields) => Promise<string | null | undefined>
const scopeKeys = new Set([
  'disease',
  'standard',
  'alternative',
  'course',
  'imrtSessions',
  'medical',
  'standardNote',
])
const secondaryKeys = new Set(['alternativeBasis', 'alternativeCny', 'alternativeNote', 'extras', 'living'])
export async function recoverBudget(shape: Fields, previous: Fields, get: FetchGroup) {
  const assembled: Fields = {}
  const requested = Object.keys(shape)
  const batches = [
    requested.filter((k) => scopeKeys.has(k)),
    requested.filter((k) => secondaryKeys.has(k)),
    requested.filter((k) => !scopeKeys.has(k) && !secondaryKeys.has(k)),
  ].filter((part) => part.length)
  if (batches.length < 2) return
  for (const fields of batches) {
    const context = Object.fromEntries(
      Object.entries({ ...previous, ...assembled }).filter(
        ([k]) => !fields.includes(k) && (scopeKeys.has(k) || ['alternativeNote', 'extras'].includes(k)),
      ),
    )
    const content = await get(Object.fromEntries(fields.map((k) => [k, shape[k]])), context)
    if (!content) return
    let parsed
    try {
      parsed = JSON.parse(content.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''))
    } catch {
      return
    }
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') return
    for (const key of fields) if (Object.hasOwn(parsed, key)) assembled[key] = parsed[key]
    if (fields.includes('medical') && !Array.isArray(assembled.medical)) return
  }
  return JSON.stringify(assembled)
}

// Decode a fully closed object against the exact contract for THIS request.
// A case or separator difference is harmless. A collision between two
// spellings is ambiguous, so leave that field for scoped repair.
const canonicalKey = (key: string) => key.trim().replace(/[_ -]/g, '').toLowerCase()
function object(value: unknown): value is Fields {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function matchShape(value: unknown, shape: unknown, depth: number): unknown {
  if (depth > 4) return value
  if (Array.isArray(shape) && Array.isArray(value) && object(shape[0]))
    return value.map(row => matchShape(row, shape[0], depth + 1))
  if (!object(shape) || !object(value)) return value
  const names = new Map(Object.keys(shape).map(k => [canonicalKey(k), k]))
  const found = new Set<string>()
  const result: Fields = Object.create(null)
  for (const [key, raw] of Object.entries(value)) {
    const field = names.get(canonicalKey(key))
    if (!field) {
      if (!['__proto__', 'constructor', 'prototype'].includes(key)) result[key] = raw
      continue
    }
    if (found.has(field)) {
      delete result[field]
      continue
    }
    found.add(field)
    result[field] = matchShape(raw, shape[field], depth + 1)
  }
  return result
}

export function sectionFields(value: unknown, shape: Fields, wrappers: readonly string[]): Fields {
  if (!object(value)) return {}
  const entries = Object.entries(value)
  const [key, content] = entries[0] ?? []
  const wrapper = entries.length === 1 && object(content) &&
    wrappers.some(name => canonicalKey(name) === canonicalKey(key)) &&
    !Object.hasOwn(shape, key)
  const fields = matchShape(wrapper ? content : value, shape, 0)
  return object(fields) ? fields : {}
}
