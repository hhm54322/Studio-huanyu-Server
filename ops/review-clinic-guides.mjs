// Run with node --import tsx ops/review-clinic-guides.mjs [--write]
// A publication is all-or-nothing. Never refresh dates on unavailable pages.
import {writeFile} from 'node:fs/promises'
import {guideIds,inspectGuides,publishedGuides} from '../src/report/pricing/clinicPublication.ts'
const write=process.argv.includes('--write')
const result=await inspectGuides()
const failed=guideIds.filter(id=>!result[id]?.digest)
if(failed.length){
  const retry=await inspectGuides(failed.filter(id=>!result[id]))
  Object.assign(result,retry)
}
const ordered=Object.fromEntries(guideIds.map(id=>[id,result[id]]))
const rows=publishedGuides(guideIds,ordered)
for(const id of guideIds){
  const row=rows.find(x=>x.id===id)
  console.log(id,row ? [row.checkedAt,row.digest,row.url].join(' ') : result[id]?'content rejected':'unreachable')
}
if(rows.length!==guideIds.length)process.exitCode=1
else if(write){
  await writeFile(new URL('../src/report/pricing/clinicReview.ts',import.meta.url),
    '// Original pages checked by ops/review-clinic-guides.mjs. No tariffs or appointment data.\n'+
    'export const reviewedGuides = '+JSON.stringify(ordered,null,2)+' as const\n')
}
