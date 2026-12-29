import { publicDocument } from './publicDocument.js'
import { checkSource, wholeSources, type DocumentCheck } from './wholeSources.js'

// No patient data, request-derived URLs or automatic writes to the quote book.
await Promise.all(Object.entries<DocumentCheck>(wholeSources).map(async ([id,source])=>{
  const {url,kind,pages}=source
  try {
    const {doc,checkedAt,digest}=await publicDocument(url,pages)
    checkSource(source,doc)
    console.log(JSON.stringify({id,url,kind,checkedAt,digest,anchors:source.anchors.length}))
  } catch(error) {
    process.exitCode=1
    console.error(id,error instanceof Error ? error.message : 'Read failed')
  }
}))
