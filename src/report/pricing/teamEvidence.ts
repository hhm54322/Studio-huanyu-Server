import type { z } from 'zod'
import type { aningSchema } from '../aningSchema.js'
import type { Evidence } from './catalog.js'
import { matchesReference } from './references.js'
import { departmental } from './departmentProfiles.js'
import { approvedReference, monitorIds } from './references.js'
import { dentalPartner } from '../dentalKnowledge.js'
type Hospital = z.infer<typeof aningSchema>['team']['hospitals'][number]
type Person = [string, string, string, string, string, string]
const names: Record<string, Person> = {
  tjuJoint: ['天津市天津医院', '天津', '刘军', 'Liu Jun', '髋膝置换', 'Joint replacement'],
  tjuSpine: [
    '天津市天津医院',
    '天津',
    '徐宝山',
    'Xu Baoshan',
    '微创脊柱外科',
    'Minimally invasive spine surgery',
  ],
  pkuSpine: [
    '北京大学人民医院',
    '北京',
    'Liu Haiying',
    'Liu Haiying',
    '脊柱外科名录',
    'Spine surgery directory',
  ],
  nkHeme: [
    '天津市第一中心医院',
    '天津',
    '吕海容',
    'Lyu Hairong',
    '血液科，CAR-T 研究方向',
    'Haematology and CAR-T research',
  ],
  pkuHead: [
    '北京大学肿瘤医院',
    '北京',
    '孙艳',
    'Sun Yan',
    '头颈肿瘤放疗评估',
    'Head and neck radiation assessment',
  ],
  pkuBreast: [
    '北京大学肿瘤医院',
    '北京',
    '铁剑',
    'Tie Jian',
    '乳腺放疗评估',
    'Breast radiation assessment',
  ],
  pkuThorax: [
    '北京大学肿瘤医院',
    '北京',
    '余荣',
    'Yu Rong',
    '胸部放疗评估',
    'Thoracic radiation assessment',
  ],
  pkuAbdomen: [
    '北京大学肿瘤医院',
    '北京',
    '耿建昊',
    'Geng Jianhao',
    '腹盆部肿瘤放疗评估',
    'Abdominal and pelvic radiation assessment',
  ],
  shBreastPelvic: [
    '上海市质子重离子医院',
    '上海',
    '章青',
    'Zhang Qing',
    '乳腺及前列腺肿瘤研究',
    'Breast and prostate research',
  ],
}
for (const [key, p] of Object.entries(departmental)) {
  names[key] = [p.org[0], p.org[1], p.name, p.enName, p.subject, p.enSubject]
}
export function teamEvidence(h: Hospital, e: Evidence, zh: boolean, specific = false, requestedService?:string) {
  const city = h.city.replace(/市$/, '')
  const people: Hospital['doctors'] = []
  const refs =
    e.references?.filter((ref) => {
      const id = monitorIds.find((k) => k === ref.id)
      return id && approvedReference(id, ref.url) && !e.flags.includes('missing_reference:' + id)
    }) ?? []
  for (const r of refs) {
    if (r.id === 'btGeneral' && specific) continue
    if (requestedService && !matchesReference(r.id, requestedService)) continue
    const person = names[r.id]
    if (!person) continue
    const [org, location, cn, en, subject, subjectEn] = person
    if (org !== h.name || city !== location || !r.summary.includes(cn) || !r.summaryEn.includes(en))
      continue
    people.push({
      role: zh ? cn + '（公开资料）' : en + ' (public profile)',
      department: zh ? subject : subjectEn,
      duty: zh
        ? '可就该专业方向向医院咨询，未确认接诊。'
        : 'Ask the hospital about this specialty. Availability unconfirmed.',
      why: zh
        ? '依据及核对日期见费用与资料附页。'
        : 'Source and review date are in the references.',
    })
  }
  if (people.length) {
    const visible = people.slice(0, 2)
    // The service selected for this visit must stay first. A public profile
    // from the same hospital can describe a different clinical practice.
    const first = h.doctors[0]
    const selected = first?.department && first.department === first.role &&
      first.department === h.profile && first.department === h.level
    h.doctors = (selected ? [...h.doctors, ...visible] : [...visible, ...h.doctors]).slice(0, 5)
    h.contacts = visible.map((d) => d.role)
  }
  if (h.name === dentalPartner.name && city === dentalPartner.city) {
    if (people.length) {
      h.profile = zh
        ? '鼎植深圳门店公开资料 · 由门店确认当前出诊、具体治疗项目和材料费用。'
        : 'Dingzhi Shenzhen branch profiles. Confirm availability, treatment and materials directly with the clinic.'
    }
  }
  // A department profile establishes specialty fit, never a hospital quote.
}

export function profileNames() {
  return Object.values(names).flatMap(([, , cn, en]) => [cn, en])
}
// The suffix has a deterministic translation and the proper noun must
// remain exactly as published. Do not send a directory name to a writer.
const directoryNames=new Set(Object.values(names).map(([, , ,en])=>en+' (public profile)'))
export const isDirectoryName=(s:string)=>directoryNames.has(s)
