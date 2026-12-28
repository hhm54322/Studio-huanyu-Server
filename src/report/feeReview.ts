import { estimate } from './aningBudget.js'

// Retain every field that already passed validation. Only the failed field(s)
// are eligible to change, even if the provider returns another full object.
export function mergeRepair(
  original: Record<string, unknown>,
  keys: string[],
  patch: unknown,
  allowed: object = estimate.shape,
) {
  const out = { ...original }
  if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
    for (const key of keys)
      if (Object.hasOwn(allowed, key) && Object.hasOwn(patch, key))
        out[key] = (patch as Record<string, unknown>)[key]
  }
  return out
}
