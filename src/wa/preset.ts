import { randomUUID } from 'node:crypto'
import { schema, type Settings } from './routing.js'

// An explicit import for this campaign only. Never overwrite an operator's
// saved rules on startup, or mark new phone numbers as verified.
export const campaign = [
  { name: 'lumi', phone: '19157049725', routes: ['/dental', '/dental-implant'] },
  { name: 'stellar', phone: '19402523632', routes: ['/dental', '/dental-implant'] },
  { name: 'Iris 1', phone: '16056029265', routes: [] },
  { name: 'Iris 2', phone: '16059748015', routes: [] },
]
export function campaignSettings(s: Settings): Settings {
  const numbers = campaign.map(({ name, phone, routes }) => {
    const old = s.numbers.find(n => n.phone === phone)
    return { id: randomUUID(), status: 'paused', confirmed: false, weight: 1, note: '', message: '',
      ...old, name, phone, routes }
  })
  const others = s.numbers.filter(n => !campaign.some(c => c.phone === n.phone))
  return schema.parse({ ...s, mode: 'weighted', fixed: null, numbers: [...numbers, ...others] })
}
