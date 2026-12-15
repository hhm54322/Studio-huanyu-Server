import { z } from 'zod'

// Only reviewed, versioned sources may supply a number. Never follow a URL from the patient or model.
export const sources = {
  bj: {
    url: 'https://www.beijing.gov.cn/zhengce/zhengcefagui/202606/W020260625406676685807.pdf',
    name: '北京市医保局',
    en: 'Beijing',
    date: '2026-07-11',
    scope: '公立医疗机构，常规分割基本项',
    scopeEn: 'public institutions, standard fractionation',
  },
  cd: {
    url: 'https://sfj.changde.gov.cn/zwgk/public/6617353/3228415751.html',
    name: '常德市医保局',
    en: 'Changde',
    date: '2025-08-01',
    scope: '市一类',
    scopeEn: 'municipal class I',
  },
  yy: {
    url: 'https://www.yiyang.gov.cn/yiyang/36458/36471/content_2110441.html',
    name: '益阳市医保局',
    en: 'Yiyang',
    date: '2025-08-01',
    scope: '一类',
    scopeEn: 'class I',
  },
  la: {
    url: 'https://ybj.luan.gov.cn/public/6608631/10753774.html',
    name: '六安市医保局',
    en: 'Lu’an',
    date: '2026-04-01',
    scope: '省属三级',
    scopeEn: 'provincial tier III',
  },
  qst: {
    url: 'https://www.qst.go.jp/site/hospital-en/abroad.html',
    name: '日本 QST 医院',
    en: 'QST Hospital Japan',
    date: '2026-05-27',
    scope: '未参加日本公保的海外患者，含税，住院、检查、复诊和协调另计',
    scopeEn:
      'overseas patients without Japanese public insurance, tax included, excludes admission, tests, follow-up and coordination',
  },
  osaka: {
    url: 'https://www.osaka-himak.or.jp/en/patient/payment/',
    name: '大阪重离子中心',
    en: 'Osaka Heavy Ion Therapy Center',
    date: '2024-08',
    scope: '海外患者，含税，其他医疗费及协调另计，历史价需复询',
    scopeEn:
      'overseas patients, tax included, other care and coordination excluded, historical price',
  },
} as const
export type SourceId = keyof typeof sources
export const sourceIds = Object.keys(sources) as SourceId[]
export const tariff = z.object({
  source: z.enum(['bj', 'cd', 'la', 'yy', 'qst', 'osaka']),
  method: z.enum(['imrt', 'proton', 'carbon']),
  code: z.string(),
  currency: z.enum(['CNY', 'JPY']),
  unit: z.enum(['session', 'course']),
  amount: z.number().positive(),
  next: z.number().positive().optional(),
  maxUnits: z.number().positive().optional(),
  cap: z.number().positive().optional(),
})
export type Tariff = z.infer<typeof tariff>
export const evidence = z.object({
  status: z.enum(['matched', 'no_match', 'unavailable', 'partial', 'disabled']),
  records: z.array(
    z.object({
      id: tariff.shape.source,
      url: z.string().url(),
      issuer: z.string(),
      scope: z.string(),
      date: z.string(),
      checkedAt: z.string(),
      digest: z.string(),
      items: z.array(tariff),
    }),
  ),
  flags: z.array(z.string()),
  missing: z.array(tariff.shape.source),
})
export type Evidence = z.infer<typeof evidence>
const htmlChecks = {
  cd: { header: '计价说明市一类价格（元）', imrt: 1860, proton: 35000 },
  yy: { header: '计价说明一类价格（元）', imrt: 1674, proton: 31500 },
  la: { header: '计价单位省属三级（元）', imrt: 1500, proton: 35000 },
}
// A changed tariff or a shifted column needs human review, not automatic acceptance.
export function readTariffs(id: SourceId, doc: string): Tariff[] {
  const t = doc.replace(/<[^>]*>/g, '').replace(/\s|&nbsp;|\u200b/g, '')
  const items: Tariff[] = []
  if (id === 'bj') {
    if (
      /LADZ0003外照射治疗（光子线-调强）.{1,250}物耗。次19001\.每疗程最高收费24次，第25次及以上不再计费/.test(
        t,
      )
    )
      items.push({
        source: id,
        method: 'imrt',
        currency: 'CNY',
        code: 'LADZ0003',
        unit: 'session',
        amount: 1900,
        maxUnits: 24,
      })
    if (
      /LADZ0005外照射治疗（质子放疗）.{1,250}物耗。次35000第二次治疗起每次按15000元计收，同一适应症每疗程最高收费不超过170000元/.test(
        t,
      )
    )
      items.push({
        source: id,
        method: 'proton',
        currency: 'CNY',
        code: 'LADZ0005',
        unit: 'session',
        amount: 35000,
        next: 15000,
        cap: 170000,
      })
  } else if (id === 'qst' || id === 'osaka') {
    const qst = id === 'qst'
    const matched = qst
      ? t.includes('2026年5月27日更新') &&
        t.includes('privatepatientpayment5.786millionyen(taxincluded)') &&
        t.includes('33yenpermedicalfeepoint')
      : t.includes(
          'Costsofheavyiontherapyis5.28millionyen,whichthepricewithconsumptiontaxincluded.',
        ) && t.includes('AsofAugust2024')
    if (matched)
      items.push({
        source: id,
        method: 'carbon',
        currency: 'JPY',
        code: 'CIRT',
        unit: 'course',
        amount: qst ? 5786000 : 5280000,
      })
  } else {
    const meta = htmlChecks[id]
    if (
      !t.includes(meta.header) ||
      !t.includes(id === 'la' ? '2026年4月1日起执行' : '2025年8月1日起执行')
    )
      return []
    for (const [row] of doc.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
      const c = Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), (m) =>
        m[1].replace(/<[^>]*>|\s|&nbsp;|,/g, ''),
      )
      if (c[5] !== '次') continue
      const amount = Number(c[id === 'la' ? 6 : 7])
      if (
        c[1] === '013401030030000' &&
        c[2] === '外照射治疗（光子线-调强）' &&
        amount === meta.imrt &&
        (id === 'la' ? !c[10] : !c[6])
      )
        items.push({
          source: id,
          method: 'imrt',
          currency: 'CNY',
          code: c[1],
          unit: 'session',
          amount,
        })
      const note = c[id === 'la' ? 10 : 6] || ''
      if (
        c[1] === '013401030050000' &&
        c[2] === '外照射治疗（质子放疗）' &&
        amount === meta.proton &&
        /15000元.{0,24}每疗程最高(?:收费)?不超过170000元/.test(note)
      )
        items.push({
          source: id,
          method: 'proton',
          currency: 'CNY',
          code: c[1],
          unit: 'session',
          amount,
          next: 15000,
          cap: 170000,
        })
    }
  }
  return items.filter(
    (x) => items.filter((y) => x.code === y.code).length === 1,
  )
}
