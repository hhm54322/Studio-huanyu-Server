import { sourceIds } from '../report/pricing/catalog.js'
import { retrieve } from '../report/pricing/retrieve.js'
const e = await retrieve(sourceIds)
for (const r of e.records)
  console.log(
    r.id,
    r.checkedAt,
    r.items.map((i) => i.method + ' ' + i.amount).join(', '),
  )
console.log(e.status, e.missing)
if (e.status !== 'matched') process.exitCode = 1
