import { verifyPrices } from './chargeCatalog.js'
import { pathways, matchesSchedule } from './pathways.js'
import { publicDocument } from './publicDocument.js'
import { sources } from './benchmarks.js'

// Read only the reviewed URLs. No clinical request, report or user identifier
// is ever sent to a source. A changed figure requires review, never auto-import.
await Promise.all(Object.entries({...sources,...pathways}).map(async ([id, source]) => {
  try {
    const {doc, digest, checkedAt} = await publicDocument(source.url,'pages' in source ? source.pages : undefined)
    if (id in pathways ? !matchesSchedule(source,doc) : !source.verify.test(doc.replace(/<[^>]*>/g,'').replace(/\s+/g,''))) throw Error('Source or unit changed')
    verifyPrices(id,doc)
    console.log(JSON.stringify({id, checkedAt, digest}))
  } catch (error) {
    process.exitCode = 1
    console.error(id, error instanceof Error ? error.message : 'Read failed')
  }
}))
