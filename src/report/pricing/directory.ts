import { visible, annualExpiry } from './projects.js'
import { publicDocument } from './publicDocument.js'
import { sources, type SourceId } from './catalog.js'
const root = 'https://en.z2hospital.com'
export const packageIndex = root + '/list/15536a0c7bec46ec825cf022e479db52.html'
type JointId = 'zjuHip' | 'zjuKnee'
// Both the department index and the offer must state the same year-end.
export function validPackageTerm(expiry: string | undefined, today: string) {
  return !!expiry && /^20[2-9]\d-12-31$/.test(expiry) && expiry >= today
}
export function approvedUrl(id: SourceId, url: string) {
  return (
    url === sources[id].url ||
    ((id === 'zjuHip' || id === 'zjuKnee') && url !== packageIndex &&
      url !== sources[id === 'zjuHip' ? 'zjuKnee' : 'zjuHip'].url &&
      /^https:\/\/en\.z2hospital\.com\/list\/[a-f0-9]{32}\.html$/.test(url))
  )
}
export function packageEntry(id: JointId, index: string) {
  const title = id === 'zjuHip' ? 'Total Hip Replacement' : 'Total Knee Replacement'
  const urls = new Set<string>()
  const clean = index.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  for (const [, href, html] of clean.matchAll(
    /<a\b[^>]*?\shref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
  )) {
    if (visible(html) !== title) continue
    const path = href.startsWith(root + '//')
      ? href.slice(root.length + 1)
      : href.startsWith(root + '/')
        ? href.slice(root.length)
        : href
    if (!approvedUrl(id, root + path)) return null
    urls.add(root + path)
  }
  const content = visible(clean)
  const prices = Array.from(
    content.matchAll(new RegExp(title + ' [￥¥]([0-9,]+) ~ [￥¥]?([0-9,]+)', 'g')),
  )
  const expiry = annualExpiry(content.replace(/Package prices are valid/g, 'Prices are valid'))
  if (urls.size !== 1 || prices.length !== 1 || !expiry) return null
  return {
    url: [...urls][0],
    expiry,
    amounts: prices[0].slice(1).map((x) => Number(x.replace(/,/g, ''))),
  }
}
export async function resolvePackage(id: JointId, get = publicDocument) {
  const index = await get(packageIndex)
  const entry = packageEntry(id, index.doc)
  if (!entry) return null
  const response = await get(entry.url)
  return { ...entry, ...response }
}
