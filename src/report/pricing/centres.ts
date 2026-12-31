import { SourceStore } from './refresh.js'
import { publicDocument } from './publicDocument.js'
import type { Evidence } from './catalog.js'

// Match the institution, city, specialty and population. Department counts
// must never be presented as a count for a single diagnosis.
export const volumes = {
  sysu: {
    name: '中山大学肿瘤防治中心',
    city: '广州',
    scope: '鼻咽癌年收治量（2025年资料）',
    url: 'https://www.sysu.edu.cn/news/info/1881/1383881.htm',
    specialty: /鼻咽癌|nasopharyngeal/i,
    title: '发布日期：2025-02-20',
    pattern: /中山大学肿瘤防治中心每年收治鼻咽癌超过([1-9]\d{2,4})例/g,
    format: (count: string) => '超过' + count + '例',
  },
  cicams: {
    name: '中国医学科学院肿瘤医院',
    city: '北京',
    scope: '放疗科年新患者（全部病种）',
    url: 'https://www.cicams.ac.cn/dzb/navigation/fangshe/detail/4024.html?_isa=1',
    specialty: /放射治疗|放疗|IMRT|radiotherapy/i,
    title: '放射治疗科科室简介_中国医学科学院肿瘤医院',
    pattern: /每年收治新病人约([1-9]\d{2,4})人，主要治疗的恶性肿瘤/g,
    format: (count: string) => '约' + count + '人',
  },
}
type Key = keyof typeof volumes
type Volume = NonNullable<Evidence['volumes']>[number]
export const centreIds = Object.keys(volumes) as Key[]
export function parseVolume(id: Key, html: string) {
  const source = volumes[id]
  const text = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]*>|\s|&nbsp;/g, '')
  if (!text.includes(source.title)) return null
  const counts = new Set(Array.from(text.matchAll(source.pattern), (m) => m[1]))
  return counts.size === 1 ? Number([...counts][0]) : null
}
async function load(id: Key): Promise<Volume | null> {
  const { doc, checkedAt, digest } = await publicDocument(volumes[id].url)
  const count = parseVolume(id, doc)
  return count ? { id, count, checkedAt, digest, url: volumes[id].url } : null
}
const store = new SourceStore<Volume>(undefined, undefined, undefined, (key, row) =>
  row.id === key && centreIds.includes(row.id) && row.url === volumes[row.id].url &&
  Number.isSafeInteger(row.count) && row.count > 0)

export async function lookupVolumes() {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return []
  const values = await Promise.all(centreIds.map((id) => store.get(id)))
  return values.filter((v) => v !== null)
}

export async function refreshVolumes(ids: Key[] = centreIds) {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return []
  const values = await Promise.all(ids.map((id) => store.refresh(id, () => load(id), (v) => String(v.count))))
  return values.filter((v) => v !== null)
}
