import {
  serviceMethods,
  eligible,
  parseServices,
  serviceGroups,
  type Group,
} from './departmentFees.js'
import { oralCancer } from './serviceTopics.js'
import type { Tariff } from './catalog.js'

export const hip =
  /髋(?:关节)?(?:人工)?置换|人工(?:全)?髋|全髋|artroplastia total (?:da anca|do quadril)|penggantian (?:(?:sendi )?(?:pinggul|panggul) (?:total|penuh)|(?:total|penuh) (?:sendi )?(?:pinggul|panggul))|hip (?:joint )?(?:replacement|arthroplasty)|\bTHA\b/i
export const knee =
  /膝(?:关节)?(?:人工)?置换|人工(?:全)?膝|全膝|artroplastia total do joelho|penggantian (?:(?:sendi )?lutut (?:total|penuh)|(?:total|penuh) (?:sendi )?lutut)|knee (?:joint )?(?:replacement|arthroplasty)|\bTKA\b/i
export const spine =
  /腰椎|椎间孔镜|椎间盘镜|脊柱|椎管减压|椎间融合|lombar|lumbal|lumbar|spinal|discectomy|\b(?:PLIF|TLIF|OL[L]?IF|PELD|UBE)\b/i
export const cart =
  /CAR[\s‐‑–-]?T(?:细胞|\b)|嵌合抗原受体|阿基仑赛|瑞基奥仑赛|倍诺达|奕凯达|axicabtagene|relmacabtagene|(?<![a-z])(?:Carteyva|Yescarta|CNCT19|HICARA|(?:relma|axi|puzo)[- ]?cel)(?![a-z])/i
const dentalService =
  /牙科|口腔|牙弓|种植牙|种植体|单颌|(?:dentes?|dentári[ao]s?).{0,90}\bimplantes?\b|\bimplantes?\b.{0,70}(?:dentes?|dentári[ao]s?)|implantes? (?:dent[áa]rios?|convencionais)|implan gigi|gigi implan|植体固定|种植修复|牙列|全口缺牙|半口缺牙|\bdental\b|full[ -]arch|edentulous|all[ -]?on[ -]?[46]/i
// An oral tumour, even with a mention of reconstructive implants, is
// outside the scope of standard dental packages.
export const dental = {
  test: (text: string) => dentalService.test(text) && !oralCancer.test(text),
}
export const radiation =
  /鼻咽|头颈|前列腺癌|胰腺癌|肺癌|肝癌|乳腺癌|nasopharyngeal|head.{0,8}neck|(?:prostate|pancrea\w*|breast|lung|liver)[ _-](?:cancer|carcinoma)|放疗|放射治疗|质子|重离子|IMRT|radiotherapy|proton (?:beam|therapy)|(?:carbon|heavy)[ -]?ion/i
const lumbar =
  /腰椎|腰[段部]|lombar|lumbal|lumbar|L[1-5][-/–]|椎间孔镜|\b(?:PLIF|TLIF|OLLIF|PELD)\b/i
const fusion = /融合|fusion|fusão|fusi|\b(?:PLIF|TLIF|OLLIF)\b/i
const decompression =
  /减压|椎间孔镜|髓核摘除|微创|decompression|descompressão|dekompresi|penyahmampatan|discectomy|endoscop|PELD|UBE/i
const implant = /种植|植体|implant|all[ -]?on[ -]?[46]/i
const single = /单颗|单牙|单枚|single[ -](?:tooth|implant)/i
export const methods = {
  ...serviceMethods,
  hip: ['全髋置换', 'Total hip replacement', hip],
  knee: ['全膝置换', 'Total knee replacement', knee],
  largeJoint: [
    '大关节置换每关节',
    'Large joint replacement per joint',
    new RegExp(hip.source + '|' + knee.source, 'i'),
  ],
  robotHip: ['机器人辅助全髋', 'Robotic hip replacement', hip],
  robotKnee: ['机器人辅助全膝', 'Robotic knee replacement', knee],
  decompression: ['腰椎减压', 'Lumbar decompression', decompression],
  fusion: ['腰椎减压融合内固定', 'Instrumented lumbar fusion', fusion],
  interbody: ['椎间融合', 'Interbody fusion', fusion],
  axi: ['阿基仑赛', 'Axicabtagene ciloleucel', cart],
  relma: ['瑞基奥仑赛', 'Relmacabtagene autoleucel', cart],
  implantSystem: ['种植系统参考', 'Implant system reference', implant],
  fixedArch: [
    '单颌固定桥',
    'Fixed implant arch',
    /半口|全口|无牙颌|单颌|全牙弓|全弓|(?:下颌|上颌).{0,6}(?:四|六|4|6)枚?植体|all[ -]?on[ -]?4|full[ -]arch/i,
  ],
  singleImplant: ['单颗常规种植服务调控目标', 'Single implant service target', single],
} as const
export type ProjectMethod = keyof typeof methods
export function applies(method: ProjectMethod, plan: string) {
  if (Object.hasOwn(serviceMethods, method))
    return eligible(method as keyof typeof serviceMethods, plan)
  if (
    method === 'fixedArch' &&
    (!/固定|all[ -]?on|fixed/i.test(plan) || /all[ -]?on[ -]?6|六枚|6枚/i.test(plan))
  )
    return false
  if (['fusion', 'decompression', 'interbody'].includes(method) && !lumbar.test(plan)) return false
  if ((method === 'singleImplant' || method === 'fixedArch') && !implant.test(plan)) return false
  if (
    method === 'axi' &&
    /瑞基奥仑赛|relmacabtagene/i.test(plan) &&
    !/阿基仑赛|axicabtagene/i.test(plan)
  )
    return false
  if (
    method === 'relma' &&
    /阿基仑赛|axicabtagene/i.test(plan) &&
    !/瑞基奥仑赛|relmacabtagene/i.test(plan)
  )
    return false
  return methods[method][2].test(plan)
}

function source(
  url: string,
  name: string,
  en: string,
  date: string,
  scope: string,
  scopeEn: string,
  required: ProjectMethod[],
  region = '',
) {
  return { url, name, en, date, scope, scopeEn, required, region }
}
const zju = (id: string, joint: 'hip' | 'knee', nights: number) => ({packageScope:'partial' as const,...source(
    'https://en.z2hospital.com/list/' + id + '.html',
    '浙大二院国际医疗',
    'ZJU-SAH Global Health',
    '',
    '单侧套餐含标准病房' + nights + '晚，不含假体及耗材升级，价格可调整',
    'Unilateral package with ' +
      nights +
      ' nights, excludes implant and upgrades, subject to change',
    [joint, joint === 'hip' ? 'robotHip' : 'robotKnee'],
  )})
const sg = (code: string, method: ProjectMethod, zh: string, en: string) =>
  source(
    'https://www.moh.gov.sg/managing-expenses/bills-and-fee-benchmarks/cost-financing/tosp-' +
      code.toLowerCase() +
      '-bill-information/',
    '新加坡卫生部',
    'Singapore MOH',
    method === 'interbody' ? '' : '2023',
    zh + '，公民私院住院历史账单中位数，非外籍报价',
    en + ', citizen private inpatient median, historical domestic bills only',
    [method],
    'southeast_asia',
  )
export const projects = {
  bjVisit: source(
    'https://www.beijing.gov.cn/zhengce/zhengcefagui/202606/W020260625406676685807.pdf',
    '北京市医保局',
    'Beijing Municipal Medical Insurance Bureau',
    '2026-07-11',
    '北京公立三级医院普通门诊诊查费上限，含首诊建档、问诊查体、阅读已有检查结果和病历书写。另开的检查另计，不适用于国际部或特需。',
    'Beijing public tertiary hospital, general visit ceiling. Intake, exam, review of existing results and record entry included. New tests, international and premium clinics excluded.',
    serviceGroups.bjVisit,
  ),
  hustExam: source(
    'https://hospital.hust.edu.cn/info/1044/1520.htm',
    '华中科技大学医院',
    'HUST Hospital',
    '2023-08-01',
    '校医院基础体检历史套餐，非高端体检报价',
    'Historical university hospital basic package, not premium screening',
    [],
  ),
  linshu: source(
    'https://www.linshu.gov.cn/info/4791/236904.htm',
    '临沭县人民医院',
    'Linshu County People’s Hospital',
    '2026-06-01',
    '县医院分项单价，非推荐医院或国际部报价，附加项另计',
    'Individual services at this county hospital only. Excludes add-ons and international care',
    serviceGroups.linshu,
  ),
  nkOps: source(
    'https://www.nkjx.gov.cn/nkqxxgk/c116371/202604/090a87ba56444dd8a3f41592708dbc7f.shtml',
    '南康区第一人民医院公示',
    'Nankang First Hospital notice',
    '2026-04-01',
    '在昌省直医院手术基础项，附件1、6、10。加收另核，非住院全程价',
    'Provincial base surgery fees, annexes 1, 6 and 10. Excludes add-ons and admission',
    serviceGroups.nkOps,
  ),
  zjuHip: zju('1d84cead4ebc45a1b80351dba0856b75', 'hip', 5),
  zjuKnee: zju('68225d8d3a664a8686086d09bfb13362', 'knee', 4),
  nk: source(
    'https://www.nkjx.gov.cn/nkqxxgk/c116371/202604/090a87ba56444dd8a3f41592708dbc7f.shtml',
    '南康区第一人民医院公示',
    'Nankang First Hospital notice',
    '2026-04-01',
    '附件8在昌省直常规手术指导价。关节按每关节，腰椎按次，含常规内镜，减压与融合互斥，非套餐',
    'Annex 8, provincial operation only. Per joint or per spine procedure including routine endoscopy. Spinal fees mutually exclusive',
    ['decompression', 'fusion', 'largeJoint'],
  ),
  whAxi: source(
    'https://jrj.wuhan.gov.cn/ztzl_57/xyrd/bxy/202508/t20250821_2636124.shtml',
    '武汉市地方金融管理部门转载',
    'Wuhan government, republished article',
    '2025-08-21',
    '报道中的历史单针价格，非医院现价或疗程总额',
    'Historical per-dose figure reported in the press, not a current hospital or course price',
    ['axi'],
  ),
  shRelma: source(
    'https://desk.sh.gov.cn/pdfpt/gzdt/20261117/3ea50126cabe4b6cb7afa48950a52a4e.html',
    '上海市企业出海综合服务平台',
    'Shanghai municipal platform',
    '2026-11-17',
    '医保调整前每支定价，不代表国际自费现价',
    'List price per vial before insurance changes, not a current international cash price',
    ['relma'],
  ),
  qd: source(
    'https://qd3y.cn/purchasing_detail.aspx?id=6663',
    '青岛市第三人民医院',
    'Qingdao Third People’s Hospital',
    '2025-05-26',
    '琴岛通历史药品零售价，后续目录须另核，不含检查、住院等费用',
    'Historical Qindaotong drug retail prices only, excludes workup and admission. Recheck current listing',
    ['axi', 'relma'],
  ),
  fj: source(
    'https://ybj.fujian.gov.cn/zfxxgkzl/fdzdgknr/qtyzdgkzfxx/202506/P020250625307811106779.pdf',
    '福建省医保局',
    'Fujian HSA',
    '2025-06-25',
    '在榕省属三甲公立医院，6个月内同一适应症合并计费',
    'Provincial tier III-A public hospitals in Fuzhou, same indication within six months',
    [],
  ),
  hb: source(
    'https://ybj.huaibei.gov.cn/zcwj/zcjd/57681275.html',
    '淮北市医保局',
    'Huaibei HSA',
    '2023-08-03',
    '历史参考，种植系统为奥齿泰、登腾每套约价，非全弓套餐。单颗项目按三级公立服务及药品计，不含耗材、植骨',
    'Historical Osstem/Dentium approximate system price, not an arch package. Single-tooth tier III service excludes materials and grafts',
    ['implantSystem', 'singleImplant'],
  ),
  summit: source(
    'https://summitks.com/patients-visitors/pricing/',
    '美国 Summit Surgical',
    'Summit Surgical USA',
    '',
    '自费套餐，融合指单节段 TransKambin OLLIF，包含范围另核',
    'Direct pay bundles, fusion refers to one-level TransKambin OLLIF. Confirm inclusions',
    ['hip', 'knee', 'interbody'],
    'north_america',
  ),
  oss: source(
    'https://osshealth.com/inpatient-surgery',
    '美国 OSS Health',
    'OSS Health USA',
    '',
    '住院手术参考，减压限单节段，融合含内固定术式，范围另核',
    'Inpatient surgery, single-level decompression or instrumented fusion. Confirm inclusions',
    ['decompression', 'fusion'],
    'north_america',
  ),
  ramsay: source(
    'https://www.ramsayhealth.co.uk/treatments/orthopaedics/pricing-guide',
    '英国 Ramsay',
    'Ramsay UK',
    '',
    '私院指导价，需重询',
    'Private guide prices, reconfirm',
    ['hip', 'knee'],
    'europe',
  ),
  hje: source(
    'https://hje.org.uk/treatments/knee-replacement-surgery/',
    '英国圣约翰与圣伊丽莎白医院',
    'St John & St Elizabeth Hospital UK',
    '',
    '开放手术指导价，不含咨询、检查及另收的医师和麻醉师费用',
    'Open technique guide, excludes consultations, diagnostics and separately billed professional fees',
    ['knee'],
    'europe',
  ),
  spire: source(
    'https://www.spirehealthcare.com/spire-st-anthonys-hospital/treatments/a-z/knee-replacement/',
    '英国 Spire St Anthony’s',
    'Spire St Anthony’s UK',
    '',
    '含初诊的自费起价，无上限承诺',
    'Starting price including consultation, no ceiling',
    ['knee'],
    'europe',
  ),
  smc: source(
    'https://scottishmedicines.org.uk/media/8728/axicabtagene-yescarta-resubmission-final-oct-2024-for-website.pdf',
    '苏格兰药品委员会',
    'Scottish Medicines Consortium',
    '2024-11-11',
    'SMC2695 大 B 细胞淋巴瘤评估中的药物标价，不含折扣或配套治疗，不是自费总价',
    'SMC2695 large B-cell lymphoma appraisal. Drug list price only, excluding discounts and other care',
    ['axi'],
    'europe',
  ),
  nice: source(
    'https://www.nice.org.uk/guidance/ta872/resources/axicabtagene-ciloleucel-for-treating-diffuse-large-bcell-lymphoma-and-primary-mediastinal-large-bcell-lymphoma-after-2-or-more-systemic-therapies-pdf-82613669792965',
    '英国 NICE',
    'NICE UK',
    '2023-02-28',
    'TA872 历史单袋药品目录价，非 NHS 折后实付及全程价格，仅限文件列明的淋巴瘤情境',
    'TA872 lymphoma appraisal, historic drug list price per bag before NHS discount, not total care',
    ['axi'],
    'europe',
  ),
  victoria: source(
    'https://www.newvictoria.co.uk/prices-and-payments/back-surgery-prices',
    '英国 New Victoria 医院',
    'New Victoria Hospital UK',
    '',
    '1至2节段脊柱减压参考价，需按手术范围复询',
    'Guide price for spinal decompression, one or two levels',
    ['decompression'],
    'europe',
  ),
  toothi: source(
    'https://toothi.co.uk/full-arch-dental-implants/',
    '英国伦敦 Toothi',
    'Toothi London',
    '',
    '单颌固定种植桥含终修复及 CBCT，需核附加项目',
    'Per arch including final zirconia bridge and CBCT, verify extras',
    ['fixedArch'],
    'europe',
  ),
  sgHip: sg('SB839H', 'hip', '初次全髋', 'Primary hip'),
  sgKnee: sg('SB810K', 'knee', '初次单侧全膝', 'Unilateral primary knee'),
  sgFusion: sg(
    'SB730S',
    'interbody',
    '非颈椎单节段含内固定，年份未标注',
    'Non-cervical single segment with instrumentation, period unspecified',
  ),
}
export type ProjectId = keyof typeof projects
export function visible(doc: string) {
  return doc
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    // A numeric inequality such as P<0.001 in a trial abstract is text.
    // It must not swallow the outcome up to the next HTML element.
    .replace(/<(?:\/?[a-zA-Z]|[!?])[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&pound;|&#163;|&#xA3;/gi, '£')
    .replace(/&(?:ndash|#8211);/g, '–')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}
// Accept a renewed annual notice on the same hospital page only when
// its identity, exclusions, package, nights and prices still validate.
export function annualExpiry(text: string) {
  const hits = Array.from(
    text.matchAll(/Prices are valid until December 31(?:st)?, (20[2-9]\d)\b/g),
  )
  if (hits.length !== 1) return undefined
  return hits[0][1] + '-12-31'
}
export function parseProject(id: ProjectId, doc: string): Tariff[] {
  const text = visible(doc)
  const compact = text.replace(/\s/g, '')
  const result: Tariff[] = []
  function add(
    method: Tariff['method'],
    code: string,
    amount: number,
    currency: Tariff['currency'] = 'CNY',
    unit: Tariff['unit'] = 'case',
  ) {
    if (Number.isFinite(amount) && amount > 0)
      result.push({ method, source: id, code, amount, currency, unit })
  }
  function amount(pattern: RegExp) {
    const hits = [...text.matchAll(new RegExp(pattern.source, 'gi'))]
    return hits.length === 1 ? Number(hits[0][1].replace(/,/g, '')) : NaN
  }
  if (Object.hasOwn(serviceGroups, id)) {
    for (const row of parseServices(id as Group, compact)) add(row.method, row.code, row.amount)
    return result
  }
  switch (id) {
    case 'zjuHip':
    case 'zjuKnee': {
      const isHip = id === 'zjuHip'
      if (
        !text.startsWith(isHip ? 'Total Hip Replacement' : 'Total Knee Replacement') ||
        !annualExpiry(text) ||
        !text.includes((isHip ? 'Five' : 'Four') + ' nights of hospital stay in a standard room') ||
        !text.includes('The package price excludes the implant but includes standard consumables')
      )
        return []
      add(
        isHip ? 'hip' : 'knee',
        'Standard',
        amount(/Standard: (\d{2},\d{3}) CNY \(Excludes implant\)/),
      )
      add(
        isHip ? 'robotHip' : 'robotKnee',
        'Robot',
        amount(
          /Robot[‑-]Assisted: (\d{2},\d{3}) CNY \(Includes robotic activation fee, excludes implant\)/,
        ),
      )
      if (result.length !== 2 || result[1].amount <= result[0].amount) return []
      break
    }
    case 'nk': {
      const sections = compact.split('附件8规范整合后的骨骼肌肉系统类医疗服务价格项目表使用说明')
      if (sections.length !== 2 || !compact.includes('价格政策自2026年4月1日起执行')) return []
      const parts = sections[1].split('附件9废止现行的骨骼肌肉系统类医疗服务价格项目表')
      if (
        parts.length !== 2 ||
        !parts[0].includes('计价单位在昌省直医院价格（元）计价说明') ||
        !parts[0].includes('椎间盘镜、关节镜等常规内镜下手术已包含在价格构成中')
      )
        return []
      for (const [method, code, label, other] of [
        ['decompression', '013315000160000', '腰椎椎管减压费', '腰椎椎管减压融合内固定费'],
        ['fusion', '013315000180000', '腰椎椎管减压融合内固定费', '腰椎椎管减压费'],
      ] as const) {
        const row = parts[0].split('手术费' + code + label + '（常规）')
        if (row.length !== 2) continue
        const price = row[1]
          .split('手术费')[0]
          .match(/物质资源消耗。次(\d{4})1\.跨胸腰节段只收取一次费用。2\.不与“(.+?)”同时收取。/)
        if (price?.[2] === other) add(method, code, Number(price[1]))
      }
      if (
        parts[0].includes('腕关节、髋关节、膝关节、踝关节') &&
        /手术费013315000880000人工关节置换费（大关节）通过手术[^0-9]{1,200}物质资源消耗。每关节3900乙类/.test(
          parts[0],
        )
      )
        add('largeJoint', '013315000880000', 3900)
      break
    }
    case 'fj': {
      if (
        !compact.includes(
          '福建省外照射治疗（重离子放疗）医疗服务价格项目及在榕省属公立医院价格表',
        ) ||
        !compact.includes('省属三甲公立医院价格（元）')
      )
        return []
      const hit = compact.match(
        /013401030060000外照射治疗（重离子放疗）.{1,360}物耗[.。]次第二次起按(\d{5})元\/次，每疗程最高不超过(\d{6})元；6个月内同一适应症再次治疗费用纳入同一疗程收费管理。(\d{5})(?!\d)/,
      )
      if (hit)
        result.push({
          source: id,
          method: 'carbon',
          currency: 'CNY',
          code: '013401030060000',
          unit: 'session',
          amount: +hit[3],
          next: +hit[1],
          cap: +hit[2],
        })
      break
    }
    case 'whAxi':
      if (compact.includes('2025-08-21') && compact.includes('医保药品目录'))
        add(
          'axi',
          '2025',
          amount(/(\d{3})万元／针的复星凯特阿基仑赛注射液/) * 10000,
          'CNY',
          'piece',
        )
      break
    case 'shRelma':
      if (
        compact.includes('时间：2026-11-17') &&
        compact.includes('药明巨诺的瑞基奥仑赛注射液（CAR-T）')
      )
        add('relma', '2026', amount(/进医保前，其定价为(\d{3})万元\/支/) * 10000, 'CNY', 'piece')
      break
    case 'hje':
      if (
        text.includes('St John & St Elizabeth Hospital') &&
        text.includes(
          'guide price excludes consultation fees, diagnostic tests, and professional fees',
        )
      )
        add(
          'knee',
          'Open',
          amount(
            /Total knee replacement \(open technique\) £(\d{2},\d{3})\* Total knee replacement \(minimally invasive technique\)/,
          ),
          'GBP',
        )
      break
    case 'smc': {
      const price = compact.match(
        /Table9\.1ListpriceofmedicineunderreviewCostsfromDictionaryofMedicinesandDevicesBrowseron05July2024\.Costsdonottakeanypatientaccessschemesintoconsideration\.MedicineDoseregimenCostpercourse\(£\)Axicabtageneciloleucel.{10,280}≥100kg(\d{3},\d{3})--15of18--/,
      )
      if (
        price &&
        compact.includes('Published11November2024') &&
        compact.includes('SMC2695') &&
        compact.includes('diffuselargeB-cell')
      )
        add('axi', 'SMC2695', Number(price[1].replace(',', '')), 'GBP', 'piece')
      break
    }
    case 'qd':
      if (!compact.includes('药品价格公示（2025年5月26日）药品名称规格剂型生产厂家零售价'))
        return []
      add(
        'axi',
        '68mL',
        amount(/（琴岛通）阿基仑赛注射液 约68mL 注射剂 复星凯特生物科技有限公司 (\d{7})(?= )/),
        'CNY',
        'piece',
      )
      add(
        'relma',
        '5mL',
        amount(/（琴岛通）瑞基奥仑赛注射液 约5mL 注射剂 苏州药明巨诺生物科技有限公司 (\d{7})(?= )/),
        'CNY',
        'piece',
      )
      break
    case 'hb':
      if (!compact.includes('发布日期：2023-08-03') || !compact.includes('淮北市医疗保障局'))
        return []
      if (
        compact.includes(
          '三级、二级、一级公立医院单颗牙常规种植调控目标分别为3700元、3330元、2960元',
        )
      )
        add('singleImplant', 'III', 3700)
      if (compact.includes('常用的奥齿泰、登腾种植体系统从市场均价2000元降至770元左右'))
        add('implantSystem', 'Osstem/Dentium', 770, 'CNY', 'piece')
      break
    case 'summit':
      if (!text.includes('Direct Pay Bundle Pricing')) return []
      add('hip', '27130', amount(/Total Hip Replacement 27130 \$(\d{2},\d{3})\.00/), 'USD')
      add('knee', '27447', amount(/Total Knee Replacement 27447 \$(\d{2},\d{3})\.00/), 'USD')
      add(
        'interbody',
        '22558',
        amount(/Lumbar Fusion, TransKambin OLLIF [–-] 1 Level 22558 \$(\d{2},\d{3})\.00/),
        'USD',
      )
      break
    case 'oss':
      if (!text.includes('Inpatient Surgery') || !text.includes('OSS Health')) return []
      add(
        'decompression',
        '1 level',
        amount(/Lumbar Decompression \| Single Level [–-] \$(\d{2},\d{3})\b/),
        'USD',
      )
      add(
        'fusion',
        'Instrument',
        amount(/Lumbar Decompression\/Fusion Instrument [–-] \$(\d{2},\d{3})\b/),
        'USD',
      )
      break
    case 'nice':
      if (
        text.includes('Published: 28 February 2023') &&
        text.includes('www.nice.org.uk/guidance/ta872') &&
        text.includes('available to the NHS with a discount')
      )
        add(
          'axi',
          'TA872',
          amount(
            /list price for axicabtagene ciloleucel is £(\d{3},\d{3}) per single infusion bag/,
          ),
          'GBP',
          'piece',
        )
      break
    case 'victoria':
      if (text.includes('New Victoria Hospital') && text.includes('Our Guide Prices'))
        add(
          'decompression',
          'V2560',
          amount(
            /Spinal Decompression for Trapped Nerves \(1 or 2 levels\) \(V2560\) £(\d,\d{3}) /,
          ),
          'GBP',
        )
      break
    case 'toothi':
      if (
        text.includes('All-on-4') &&
        text.includes('final zirconia bridge and CBCT scan included')
      )
        add(
          'fixedArch',
          'Arch',
          amount(
            /at Toothi London, Edgware: £(\d{2},\d{3}) per arch or £[\d,]+ for a full mouth, final zirconia bridge and CBCT scan included/,
          ),
          'GBP',
        )
      break
    case 'ramsay':
      if (!text.includes('Ramsay Health Care UK')) return []
      add('hip', 'Guide', amount(/Total hip replacement Guide Price: £(\d{2},\d{3})\b/), 'GBP')
      add('knee', 'Guide', amount(/Total knee replacement Guide Price: £(\d{2},\d{3})\b/), 'GBP')
      break
    case 'spire': {
      if (!/St Anthony/i.test(text) || !text.includes('Knee replacement')) return []
      const fee = amount(/Initial consultation \[2\] £(\d{3}) /)
      const surgery = amount(/Treatment price \[3\] from £(\d{2},\d{3}) /)
      const total = amount(/Aftercare \[4\] Included Price \[1\] from £(\d{2},\d{3}) /)
      if (total === fee + surgery) add('knee', 'From', total, 'GBP')
      break
    }
    default: {
      const [code, method, label] =
        id === 'sgKnee'
          ? ([
              'SB810K',
              'knee',
              'Knee, Various Lesions, Primary Total Joint Replacement (Unilateral)',
            ] as const)
          : id === 'sgHip'
            ? (['SB839H', 'hip', 'Hip, Various Lesions, Primary Total Joint Replacement'] as const)
            : ([
                'SB730S',
                'interbody',
                'Spine (Excluding Cervical Spine), Various Lesions, Interbody Fusion (Single Segment)',
              ] as const)
      if (
        !text.startsWith(code + ' - ' + label) ||
        !text.includes('TOSP Code: ' + code) ||
        !text.includes('actual transacted fees for Singapore Citizens') ||
        !text.includes('median bill') ||
        (id !== 'sgFusion' && !text.includes('1 January 2023 to 31 December 2023'))
      )
        return []
      const line =
        text.split('Hospital Bill (Overall)')[1]?.split('Hospital Bill (by Hospital)')[0] || ''
      const rows = [
        ...line.matchAll(
          /Private Hospitals (?:Clinics [\d$, -]+ )?Inpatient \$([\d,]+) \$([\d,]+) - \$([\d,]+) /g,
        ),
      ]
      if (rows.length !== 1) return []
      const [mid, low, high] = rows[0].slice(1).map((n) => Number(n.replace(/,/g, '')))
      if (low <= mid && mid <= high) add(method, code, mid, 'SGD')
    }
  }
  return result
}
