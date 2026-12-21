import type { z } from 'zod'
import type { aningSchema } from '../aningSchema.js'
import type { Evidence } from './catalog.js'
import { departmental, dentalDirectory } from './departmentProfiles.js'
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
export function teamEvidence(h: Hospital, e: Evidence, zh: boolean) {
  const city = h.city.replace(/市$/, '')
  const people: Hospital['doctors'] = []
  const refs =
    e.references?.filter((ref) => {
      const id = monitorIds.find((k) => k === ref.id)
      return id && approvedReference(id, ref.url) && !e.flags.includes('missing_reference:' + id)
    }) ?? []
  for (const r of refs) {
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
    h.doctors = [...visible, ...h.doctors].slice(0, 5)
    h.contacts = visible.map((d) => d.role)
  }
  if (h.name === dentalPartner.name && city === dentalPartner.city) {
    const directory = refs.filter((r) => Object.hasOwn(dentalDirectory, r.id))
    if (people.length) {
      h.profile = zh
        ? '鼎植深圳门店公开资料 · 由门店确认当前出诊、具体治疗项目和材料费用。'
        : 'Dingzhi Shenzhen branch profiles. Confirm availability, treatment and materials directly with the clinic.'
    } else if (directory.length) {
      const people = directory
        .map((r) => (zh ? r.summary : r.summaryEn).split(' · ')[1])
        .filter(Boolean)
      h.profile = zh
        ? '平台另列深圳牙科医生 ' + people.join('、') + '。未确认在该合作机构执业，详见资料附页。'
        : 'Separate Shenzhen directory: ' +
          people.join(', ') +
          '. Practice at this partner clinic is unconfirmed.'
    }
  }
  // A checked rate is always labelled by the source, never inferred as the candidate hospital's own price.
  const first = (source: string, method: string) =>
    e.records.find((r) => r.id === source)?.items.find((i) => i.method === method)
  const hip = first('zjuHip', 'hip'),
    knee = first('zjuKnee', 'knee')
  const visit = first('bjVisit', 'visit')
  const screen = first('hustExam', 'basicScreen')
  if (h.name === '浙江大学医学院附属第二医院' && city === '杭州' && !!hip !== !!knee) {
    h.feeLabel = zh ? '常规单侧套餐参考' : 'Standard unilateral package'
    h.fee =
      'CNY ' +
      (hip ?? knee)!.amount.toLocaleString('en-US') +
      (zh ? '，不含假体' : ' excl. implant')
  } else if (
    screen &&
    refs.some((r) => r.id === 'btHealth') &&
    h.name === departmental.btHealth.org[0]
  ) {
    h.feeLabel = zh ? '外院基础体检历史参考' : 'Other hospital, historical'
    h.fee = zh ? '华中科大医院 ' + screen.amount + ' 元' : 'HUST Hospital CNY ' + screen.amount
  } else if (city === '北京' && visit) {
    h.feeLabel = zh ? '北京三级普通门诊参考' : 'Beijing standard outpatient'
    h.fee = zh ? visit.amount + ' 元，国际部另询' : 'CNY ' + visit.amount + ', not international'
  }
}

export function profileNames() {
  return Object.values(names).flatMap(([, , cn, en]) => [cn, en])
}
