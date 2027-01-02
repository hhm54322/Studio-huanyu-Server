import {population} from './cohorts.js'
import { projects, methods, parseProject, type ProjectId, type ProjectMethod } from './projects.js'
import { z } from 'zod'
import { exchangeSchema } from './exchange.js'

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
  ah: {
    url: 'https://www.ahslyy.com.cn/upload/cn/file/2026-03/1773707306556.pdf',
    name: '安徽省医保局（安徽省立医院公示）',
    en: 'Anhui HSA via Anhui Provincial Hospital',
    date: '2026-04-01',
    scope: '皖医保发〔2025〕18 号附件四，公示基本项，非国际部套餐',
    scopeEn: 'Anhui notice 18 of 2025, Annex 4. Public base fees only',
    required: ['imrt', 'proton', 'carbon'],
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
  sz: {
    url: 'https://www.sz.gov.cn/ztfw/ylws/wyk_183937/content/post_10484350.html',
    name: '深圳市中西医结合医院',
    en: 'Shenzhen Hospital of Integrated Traditional Chinese and Western Medicine',
    date: '2023-03-15',
    scope: '公立医院历史服务价，固定重建按半口计，材料和加收另核，非门诊套餐',
    scopeEn:
      'historical public service fees, reconstruction per arch, materials and add-ons separate, not a package',
  },
  sh: {
    url: 'https://www.shanghai.gov.cn/cmsres/ef/ef836a60eb3d46f1bd7c013b56108b0d/3765fd9c9855d9fc52b69f3779239743.pdf',
    name: '上海市医保局',
    en: 'Shanghai Healthcare Security Administration',
    date: '2023-03-29',
    scope: '公立机构历史服务价格上限，附件一第5、6页，材料和加收另核，非套餐',
    scopeEn:
      'historical public service ceilings, pp. 5–6, materials and add-ons separate, not a package',
  },
  ...projects,
} as const
export type SourceId = keyof typeof sources
// Preserve identifiers in old reports. Superseded endpoints are probed separately.
export const retiredPrices: SourceId[] = ['la', 'qd', 'nice', 'spire', 'hustExam']
const allIds = Object.keys(sources) as SourceId[]
export const sourceIds = allIds.filter((id) => !retiredPrices.includes(id))
export const tariff = z.object({
  source: z.enum(allIds as [SourceId, ...SourceId[]]),
  method: z.enum([
    'imrt',
    'proton',
    'carbon',
    'archPlacement',
    'fixedReconstruction',
    'basicScreen', // decode only, the historical university tariff was withdrawn from selection
    ...(Object.keys(methods) as ProjectMethod[]),
  ]),
  code: z.string(),
  currency: z.enum(['CNY', 'JPY', 'SGD', 'USD', 'GBP']),
  unit: z.enum(['session', 'course', 'case', 'piece']),
  amount: z.number().positive(),
  next: z.number().positive().optional(),
  maxUnits: z.number().positive().optional(),
  cap: z.number().positive().optional(),
})
export type Tariff = z.infer<typeof tariff>
export const evidence = z.object({
  // Computed from the final bill only. Public projections, model prompts
  // and reusable narrative drafts never contain this private ledger.
  assessment:z.object({
    version:z.literal(1),basis:z.enum(['order','schedule','tariff','ceiling','published-reference','observed','illustration','mixed','subtotal']),
    fingerprint:z.string().regex(/^[0-9a-f]{64}$/),service:z.enum(['visit','assessment','treatment','unspecified']),
    channel:z.enum(['ordinary','premium','insurance','unspecified']),
    planning:z.object({
      role:z.enum(['conditional-self-pay','historical-example']),scope:z.string(),record:z.string(),
      currency:z.enum(['CNY','USD']),amount:z.tuple([z.number().positive(),z.number().positive()]),
      unit:z.literal('course'),quantity:z.literal(1),source:z.string(),authority:z.string(),duration:z.number().int().positive().optional(),
      conditional:z.object({source:z.string(),digest:z.string(),terms:z.string(),scope:z.string(),receipt:z.string(),
        product:z.number().positive(),services:z.tuple([z.number(),z.number()]),duration:z.number().int().positive(),
        amount:z.tuple([z.number(),z.number()])}).optional(),
    }).optional(),
    rows:z.array(z.object({
      index:z.number().int().nonnegative(),identity:z.string(),role:z.enum(['order','schedule','tariff','ceiling','published-reference','observed','illustration','unpriced']),
      source:z.string().optional(),digest:z.string().optional(),
    })),
    checks:z.array(z.object({
      index:z.number().int(),source:z.string(),method:z.string(),unit:z.string(),reason:z.string(),
      count:z.number().optional(),finding:z.string().optional(),digest:z.string().optional(),
    })),
    historic:z.array(z.object({kind:z.string(),sources:z.array(z.string()),resolution:z.string(),candidates:z.array(z.string()).optional()})),
  }).optional(),
  exchange: exchangeSchema.optional(),
  primaryReceipts:z.array(z.object({
    index:z.number().int().nonnegative(),item:z.string(),id:z.string(),unit:z.string(),
    checkedAt:z.string(),digest:z.string(),url:z.string(),cny:z.tuple([z.number().positive(),z.number().positive()]),
  })).optional(),
  // Projected from one dated clinic roster. Never reuse this price on a later read.
  screeningExample:z.enum(['female','male']).optional(),
  visitExample:z.object({ listing:z.string(),department:z.string(),west:z.boolean(),date:z.string() }).optional(),
  // Re-resolve both channels against the same department on each read.
  consultationPair:z.object({
    listing:z.string().min(1),department:z.string().min(1).max(60),
  }).optional(),
  budgetBasis: z.object({
    kind:z.enum(['posted','self-pay','partial','partner']),
    source:z.string().optional(), checkedAt:z.string().optional(), digest:z.string().optional(),
    // Kept on the private report, alongside the other source receipts.
    // A distribution for one hospital stay must not become an offered price.
    basis:z.enum(['tariff','inpatient-mean','inpatient-iqr','estimate']).optional(),
    url:z.string().url().optional(), period:z.string().optional(), sample:z.number().int().positive().optional(),
    median:z.number().positive().optional(),
    lines:z.array(z.object({
      code:z.string(), rate:z.number().positive(),quantity:z.tuple([z.number().positive(),z.number().positive()]),
      // Receipts are private. Keep each unit and its page, plus the link
      // back to the patient-visible group. A cap is not a second charge.
      item:z.string().optional(),unit:z.string().optional(),sku:z.string().optional(),
      url:z.string().url().optional(),checkedAt:z.string().optional(),digest:z.string().optional(),
      factor:z.number().positive().max(1).optional(),
    })).optional(),
    terms:z.array(z.object({url:z.string().url(),checkedAt:z.string(),digest:z.string()})).optional(),
    // Optional services discussed outside the estimate have evidence but
    // no quantity in the selected order and are never included in a sum.
    related:z.array(z.object({
      code:z.string(),rate:z.number().positive(),unit:z.string(),sku:z.string(),
      url:z.string().url(),checkedAt:z.string(),digest:z.string(),
    })).optional(),
    clinicalSources:z.array(z.string().url()).optional(),
    quantitySource:z.object({url:z.string().url(),digest:z.string(),checkedAt:z.string()}).optional(),
  }).optional(),
  studySamples: z.array(population).optional(),
  optionalPrices: z.array(z.object({
    original:z.object({
      item:z.string(), note:z.string(),
      billing:z.enum(['separate','conditional','upgrade']).optional(),
    }).optional(),
    source:z.string(), url:z.string().url(), date:z.string().optional(), checkedAt:z.string().optional(),
    digest:z.string().optional(),
    item:z.string(), unit:z.string(), cny:z.tuple([z.number(),z.number()]),
  })).max(16).optional(),
  scenarios: z.array(z.object({
    source:z.string(), date:z.string(), url:z.string().url(), item:z.string(), unit:z.string(),
    quantity:z.number().int().positive(), cny:z.tuple([z.number(),z.number()]),
  })).optional(),
  status: z.enum(['matched', 'no_match', 'unavailable', 'partial', 'disabled']),
  records: z.array(
    z.object({
      id: tariff.shape.source,
      url: z.string().url(),
      issuer: z.string(),
      scope: z.string(),
      date: z.string(),
      validThrough: z.string().optional(),
      checkedAt: z.string(),
      digest: z.string(),
      items: z.array(tariff),
    }),
  ),
  volumes: z
    .array(
      z.object({
        id: z.enum(['sysu', 'cicams']),
        count: z.number().int().positive(),
        checkedAt: z.string(),
        digest: z.string(),
        url: z.string().url(),
      }),
    )
    .optional(),
  references: z
    .array(
      z.object({
        id: z.string(),
        url: z.string().url(),
        checkedAt: z.string(),
        digest: z.string(),
        summary: z.string(),
        summaryEn: z.string(),
        departmentProof: z.object({
          url:z.string().url(), digest:z.string().regex(/^[a-f0-9]{64}$/i), checkedAt:z.string().datetime(),
        }).optional(),
        priceStatement:z.string().min(20).max(1900).optional(),
        drugNotice:z.object({
          product:z.literal('relma-cel'),scope:z.literal('international-infusion-drug'),
          effective:z.string().date(),cny:z.number().int().positive(),
        }).strict().optional(),
        courseOffer: z.object({
          eligibility:z.string().optional(),
          reviewDays:z.tuple([z.number().int().positive(),z.number().int().positive()]).optional(),
          payment:z.object({
            url:z.string().url(),digest:z.string().regex(/^[a-f0-9]{64}$/),checkedAt:z.string().datetime(),
          }).strict().optional(),
          pathways:z.array(z.object({
            disease:z.enum(['ball','dlbcl','myeloma','fl','mcl']), url:z.string().url(),
            digest:z.string().regex(/^[a-f0-9]{64}$/), checkedAt:z.string().datetime(),
          }).strict()).optional(),
          published: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
          total: z.tuple([z.number().int().positive(), z.number().int().positive()]),
          product: z.tuple([z.number().int().positive(), z.number().int().positive()]),
          admissions: z.number().int().positive(),
          deposit: z.number().int().positive(),
          journey: z.boolean(),
        }).strict().optional(),
        visitRates: z.array(z.object({
          date: z.string().date(), cny: z.number().int().positive(),
          // Historical scheduling evidence may not identify the precise clinic.
          clinic: z.string().min(1).max(100).optional(),
        })).optional(),
        visitPairs:z.array(z.object({
          department:z.string().min(1).max(60),
          regular:z.array(z.object({date:z.string().date(),cny:z.number().int().positive(),clinic:z.string()})).min(1),
          international:z.array(z.object({date:z.string().date(),cny:z.number().int().positive(),clinic:z.string()})).min(1),
        })).optional(),
        visitSheets: z.array(z.object({
          profile: z.string().url(),
          profileDigest: z.string().regex(/^[a-f\d]{64}$/i),
          url: z.string().url(),
          digest: z.string().regex(/^[a-f\d]{64}$/i),
          checkedAt: z.string(),
        })).max(4).optional(),
        stagingDays: z.tuple([z.number().int().positive(), z.number().int().positive()]).optional(),
        planningDays: z.tuple([z.number().int().positive(), z.number().int().positive()]).optional(),
      }),
    )
    .optional(),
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
  if (Object.hasOwn(projects, id)) return parseProject(id as ProjectId, doc)
  const t = doc.replace(/<[^>]*>/g, '').replace(/\s|&nbsp;|\u200b/g, '')
  const items: Tariff[] = []
  if (id === 'sh' || id === 'sz') {
    // Validate publication, code, service name, billing unit and amount together.
    // Add-on rows have suffixed codes and cannot satisfy the base item matcher.
    const sh = id === 'sh'
    if (
      sh
        ? !t.includes(
            '口腔种植类医疗服务价格项目序号编码项目名称项目内涵除外内容计价单位价格标准（元）',
          )
        : !t.includes('深圳市中西医结合医院信息提供日期：2023-03-15')
    )
      return []
    const lines = sh
      ? ([
          ['330609015', '种植体植入费（全牙弓）', '例8889上下颌分别', 8889],
          ['310523010', '种植牙冠修复置入费（固定咬合重建）', '件9988即刻修复置入加收', 9988],
        ] as const)
      : ([
          [
            '331800002',
            '种植体植入（全牙弓）',
            '例上下颌分别进行桥式修复的，分别计价收费9300自费',
            9300,
          ],
          ['331800005', '种植牙冠修复置入（固定咬合重建）', '件“件”为半口9980自费', 9980],
        ] as const)
    lines.forEach(([code, name, suffix, amount], index) => {
      const parts = t.split(code + name)
      if (parts.length !== 2 || !parts[1].slice(0, 240).split(/\d{9}/)[0].includes(suffix)) return
      items.push({
        source: id,
        method: index ? 'fixedReconstruction' : 'archPlacement',
        code,
        unit: index ? 'piece' : 'case',
        currency: 'CNY',
        amount,
      })
    })
  } else if (id === 'ah') {
    if (
      !t.includes('皖医保发〔2025〕18号') ||
      !t.includes('安徽省医疗保障局文件') ||
      !t.includes('本通知自2026年4月1日起执行') ||
      !t.includes('附件4整合后放射治疗类医疗服务价格项目表')
    )
      return []
    if (
      /013401030030000外照射治疗（光子线-调强）.{1,220}基本物耗。次15002治疗费013401030030001/.test(
        t,
      )
    )
      items.push({
        source: id,
        method: 'imrt',
        code: '013401030030000',
        currency: 'CNY',
        unit: 'session',
        amount: 1500,
      })
    for (const [method, code, name, amount, next, cap] of [
      ['proton', '013401030050000', '质子', 35000, 15000, 170000],
      ['carbon', '013401030060000', '重离子', 49500, 16500, 198000],
    ] as const) {
      const start = code + '外照射治疗（' + name + '放疗）'
      const fields = t.split(start)
      if (
        fields.length === 2 &&
        fields[1]
          .slice(0, 250)
          .includes(
            '基本物耗。次' +
              amount +
              '第二次及以后照射治疗按' +
              next +
              '元计费，同一适应症每疗程最高收费不超过' +
              cap +
              '元。3治疗费',
          )
      )
        items.push({
          source: id,
          method,
          code,
          currency: 'CNY',
          unit: 'session',
          amount,
          next,
          cap,
        })
    }
  } else if (id === 'bj') {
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
    if (id !== 'cd' && id !== 'la' && id !== 'yy') return []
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
  return items.filter((x) => items.filter((y) => x.code === y.code).length === 1)
}
