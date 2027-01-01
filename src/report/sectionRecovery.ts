// Recover only complete, independently parsed JSON objects. A truncated price
// or a fragment from a different response must never enter the budget.
type Fields = Record<string, unknown>
type FetchGroup = (shape: Fields, context: Fields) => Promise<string | null | undefined>

// Accept a complete JSON object, including an API that serialised the
// object twice. No completion of missing brackets, digits or verdicts.
export function sectionObject(raw: string | null | undefined): Fields | undefined {
  if (typeof raw !== 'string') return
  const clean = raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')
  try {
    let value: unknown = JSON.parse(clean)
    if (typeof value === 'string') value = JSON.parse(value)
    if (object(value)) return value
  } catch { /* Keep incomplete responses out of structured facts. */ }
}

// Unwrap exactly one payload at a time. Error statuses, sibling responses
// and competing envelopes cannot be interpreted as a review or price.
export function unwrapSection(value: Fields, wrappers: readonly string[]): Fields {
  let body=value
  for(let i=0;i<3;i++){
    const content=Object.entries(body).filter(([key,v])=>{
      const k=canonicalKey(key)
      return !(k==='success' && v===true || k==='code' && (v===200 || v===0) ||
        k==='status' && typeof v==='string' && /^(?:ok|success)$/i.test(v.trim()))
    })
    if(content.length!==1)break
    const [key,nested]=content[0]
    if(!object(nested) || !wrappers.some(k=>canonicalKey(k)===canonicalKey(key)))break
    body=nested
  }
  return body
}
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
    const parsed=sectionObject(content)
    if (!parsed) {
      // Retain only previously completed fields. The ordinary schema will
      // request the absent groups and re-check the complete bill, including
      // its stage, units, exclusions and patient history.
      return Array.isArray(assembled.medical) && assembled.medical.length &&
        typeof assembled.standard==='string' && assembled.standard.trim()
        ? JSON.stringify(assembled) : undefined
    }
    const normalized=sectionFields(parsed,shape,['budget','requiredShape','result','data'])
    for (const key of fields) if (Object.hasOwn(normalized, key)) assembled[key] = normalized[key]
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
  const names=new Set(Object.keys(shape).map(canonicalKey))
  const body=unwrapSection(value,wrappers.filter(key=>!names.has(canonicalKey(key))))
  if (body.success === false || typeof body.status==='string' && /^(?:fail(?:ed|ure)?|error|incomplete)$/i.test(body.status.trim()))return {}
  const fields = matchShape(body, shape, 0)
  return object(fields) ? fields : {}
}
