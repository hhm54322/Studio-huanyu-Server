import '../report/pricing/verifyBenchmarks.js'
import { refreshAll } from '../report/pricing/retrieve.js'
import { centreIds } from '../report/pricing/centres.js'
import { dataDir } from '../report/pricing/refresh.js'
const { fees, counts, refs } = await refreshAll()
for (const r of fees.records)
  console.log(
    r.id,
    r.checkedAt,
    r.items.map((i) => i.method + ' ' + i.currency + ' ' + i.amount).join(', '),
  )
for (const r of counts) console.log(r.id, r.checkedAt, r.count)
for (const r of refs.references) console.log(r.id, r.checkedAt, r.summary)
console.log(fees.status, fees.missing, refs.flags, dataDir())
if (fees.status !== 'matched' || counts.length !== centreIds.length || refs.flags.length)
  process.exitCode = 1
