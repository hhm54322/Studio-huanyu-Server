import { departmental } from './departmentProfiles.js'
import { shanghaiHospital } from './centreIdentity.js'
import type { Evidence } from './catalog.js'

// Match only evidence in this request. Never infer availability, a price or a
// personal recommendation from a hospital listing or a historical case.
const providers: [string, string, string[]][] = [
  ['浙江大学医学院附属第二医院', '杭州', ['zjuHip', 'zjuKnee']],
  ['天津市天津医院', '天津', ['tjuJoint', 'tjuSpine']],
  ['北京大学人民医院', '北京', ['pkuSpine']],
  ['齐齐哈尔医学院附属第二医院', '齐齐哈尔', ['qmuEndoscopy']],
  [shanghaiHospital, '上海', ['shInternational']],
  ['嘉会国际肿瘤中心', '上海', ['shJiahui']],
  ['天津市第一中心医院', '天津', ['nkHeme']],
  ['海南医科大学第二附属医院', '海口', ['hnHeme']],
  ['上海市质子重离子医院', '上海', ['shParticle', 'shBreastPelvic', 'shLung', 'shPancreas']],
  ['北京大学肿瘤医院', '北京', ['pkuAbdomen', 'pkuHead', 'pkuThorax', 'pkuBreast']],
]
export function evidencedProviders(e: Pick<Evidence, 'records' | 'references'>) {
  const profiles = new Map(e.references?.map((r) => [r.id, r.summary]))
  for (const r of e.records) {
    if (r.id === 'zjuHip' || r.id === 'zjuKnee')
      profiles.set(
        r.id,
        '国际医疗 · 单侧全' +
          (r.id === 'zjuHip' ? '髋' : '膝') +
          '置换，常规或机器人辅助。假体另计。',
      )
  }
  const result = new Map<string, { name: string; city: string; service: string }>()
  const record = (name: string, city: string, service: string) => {
    const current = result.get(name)
    if (!current) result.set(name, { name, city, service })
    else if (current.city === city) current.service += '。' + service
  }
  for (const [name, city, keys] of providers) {
    const service = keys.flatMap((k) => (profiles.has(k) ? [profiles.get(k)!] : [])).join('。')
    if (service) record(name, city, service)
  }
  for (const [key, p] of Object.entries(departmental)) {
    if (!profiles.has(key) || key === 'btGeneral') continue
    record(p.org[0], p.org[1], profiles.get(key)!)
  }
  if (!result.size && profiles.has('btGeneral'))
    record(departmental.btGeneral.org[0], departmental.btGeneral.org[1], profiles.get('btGeneral')!)
  return [...result.values()].slice(0, 3)
}
