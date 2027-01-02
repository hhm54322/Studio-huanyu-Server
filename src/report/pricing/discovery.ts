// Only vocabulary from the public catalogue leaves this process. A search hit is
// an audit lead, never a fee, an appointment, or evidence of patient eligibility.
import { mkdir, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { dataDir, SourceStore } from './refresh.js'
import { publicDocument } from './publicDocument.js'
import { methods, applies, cart, dental } from './projects.js'
import { imrt, paperURL } from './clinicalResources.js'
const topics = new Map<string, [string, (s: string) => boolean]>()
for (const id of Object.keys(methods) as (keyof typeof methods)[]) {
  topics.set(id, [methods[id][1], (s) => applies(id, s)])
}
topics.set('imrt', ['intensity modulated radiotherapy', (s) => imrt.test(s)])
topics.set('proton', ['proton therapy', (s) => /质子|proton/i.test(s)])
topics.set('carbon', ['carbon ion radiotherapy', (s) => /重离子|carbon.ion/i.test(s)])
topics.set('cellTherapy', ['CAR-T', (s) => cart.test(s)])
topics.set('oralImplant', [
  'dental implants',
  (s) => dental.test(s) && /种植|植体|implan|all[ -]?on/i.test(s),
])
topics.set('cataract', ['cataract surgery', (s) => /白内障|cataract|katarak|catarata/i.test(s)])
export function topicFor(standard: string) {
  return [...topics].reverse().find(([, [, test]]) => test(standard))?.[0]
}
const dir = () => join(dataDir(), 'literature')
const store = new SourceStore<{ checkedAt: string; digest: string; pmids: string[] }>(dir)
export async function candidates(id: string, get = publicDocument) {
  const term = topics.get(id)?.[0]
  if (!term) return null
  const query = 'SRC:MED AND AFF:"China" AND TITLE_ABS:"' + term + '" AND HAS_ABSTRACT:Y'
  const result = await get(
    'https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=' +
      encodeURIComponent(query) +
      '&resultType=core&pageSize=10&format=json',
  )
  const list = JSON.parse(result.doc).resultList?.result
  if (!Array.isArray(list)) return null
  const pmids: string[] = []
  for (const r of list) {
    if (
      !/^\d{5,10}$/.test(r?.pmid) ||
      !/^10\.\d+\//.test(r.doi) ||
      r.isRetracted === 'Y' ||
      /review|meta.analysis|protocol|retract/i.test(r.title) ||
      !/patients/i.test(r.abstractText) ||
      !r.abstractText.toLowerCase().includes(term.toLowerCase())
    )
      continue
    const check = JSON.parse((await get(paperURL(r.pmid))).doc)
    const found = check.resultList?.result?.[0]
    if (
      check.hitCount === 1 &&
      found?.pmid === r.pmid &&
      found.doi === r.doi &&
      found.isRetracted !== 'Y' &&
      found.abstractText === r.abstractText &&
      !pmids.includes(r.pmid)
    )
      pmids.push(r.pmid)
    if (pmids.length === 2) break
  }
  return { pmids, checkedAt: result.checkedAt, digest: result.digest }
}
// This marker contains only a catalogue ID. Network work is scheduled independently.
export async function queueDiscovery(standard: string) {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return
  const id = topics.has(standard) ? standard : topicFor(standard)
  if (!id) return
  await mkdir(dir(), { recursive: true, mode: 0o700 })
  await writeFile(join(dir(), id + '.topic'), '1', { mode: 0o600 })
}
export async function refreshDiscovery() {
  const files: string[] = await readdir(dir()).catch(() => [])
  for (const id of topics.keys()) {
    if (files.includes(id + '.topic'))
      await store.refresh(
        id,
        () => candidates(id),
        (r) => r.pmids.join(','),
      )
  }
}
