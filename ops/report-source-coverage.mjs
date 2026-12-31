// Run from the backend root after build. Import the release's own approved catalog.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const mod = (name) => import(pathToFileURL(resolve('dist/report/pricing', name + '.js')))
const { sourceIds, sources } = await mod('catalog')
const { approvedUrl } = await mod('directory')
const { complete, plausible, valid } = await mod('retrieve')
const { monitorIds, approvedReference } = await mod('references')
const { centreIds, volumes } = await mod('centres')
const { refreshInterval, SourceStore } = await mod('refresh')
const { comparisonSources } = await mod('comparisonVisit')
const { officeSheets } = await mod('providerSheet')
const { courseSources, courseBulletinCopy } = await mod('courseSources')
const { consultationDepartments, internationalVisits } = await mod('internationalVisits')
const { clinicalResources } = await mod('clinicalResources')
const { clinicalServices } = await mod('serviceEvidence')
const { technology } = await mod('technology')
const { cohorts } = await mod('cohorts')
const ids = [...sourceIds, ...monitorIds, ...centreIds]
const rt = 'bj cd yy ah fj qst osaka shParticle nhsa protonTime sgProton sdProton'
// Follow the actual catalogues. A new source outside these groups must still
// show up in unmapped until its purpose is established.
const group = (catalogue) => Object.keys(catalogue).join(' ')
const scopes = [
  ['国际专科诊查费', group(internationalVisits), '按院区、科室和出诊日期核对，一次诊查不含补充检查'],
  ['境外专科初诊比较', group(comparisonSources), '只比较同类自费服务，区分复诊与第二诊疗意见'],
  ['科室和就医入口', group(consultationDepartments), '专科分诊资料不代表国际门诊收费或号源'],
  ['门诊项目与眼科检查', group(officeSheets), '分别核对普通门诊、检查与国际医疗服务'],
  ['放疗参考与疗程', group(courseSources) + ' npcExternalTime', '区分指导上限、治疗分次和在院总费用'],
  ['国际患者细胞治疗', 'shSinoCourse', '按机构、适应证、收费范围及发布日期核对'],
  ['出行与停留', 'oncologyArrival consultationArrival consultationStay', '行程示例不代表实际预约或住院安排'],
  ['全牙弓修复安排', 'archTime implantLoadingTime', '治疗阶段和负重时间不能推导套餐价格'],
  ['临床研究资料', group(clinicalResources), '只支持研究所含病种与治疗阶段'],
  ['医院诊疗项目', group(clinicalServices), '开展某项技术不代表可直接接诊或提供整项报价'],
  ['技术与机构资料', group(technology), '按机构和具体技术区分适用范围'],
  ['研究队列', group(cohorts), '按研究人群和观察期理解结果，不推算个人效果'],
  [
    '深圳牙科医生与牙周、影像',
    'hyChe dzLuohu dzFumin dzOrtho hyWan hyJiang hyHuang hyLi hyZheng linshu',
    '平台名录与鼎植门店资料分开，排期须另核',
  ],
  ['心脏肿瘤', 'tedaCardiac nkOps', '手术基础项不包括住院和耗材，研究经历不等于接诊'],
  ['内分泌与代谢', 'btEndo linshu bjVisit', '化验按方法与单位核对，普通门诊不代表国际部费用'],
  ['健康体检', 'btHealth btScreen', '同院整套目录分列，已含检查不得重复计费'],
  ['心血管内外科', 'btCardiac btHeartClinic nkOps linshu bjVisit', '搭桥基础费不含其他入院费用'],
  ['神经外科', 'ttNeuro btNeuro nkOps bjVisit', '常规、复杂切除分列，儿童加收不得计入基本项'],
  [
    '肝胆胰、消化道肿瘤',
    'pkuDigestive pkuHepatic nkOps linshu bjVisit',
    '切除基础费和内镜检查不能推算全程价',
  ],
  ['泌尿与血液肿瘤', 'pkuUrology pkuLymph btHeme linshu bjVisit', '专科名录与单项费用分列'],
  [
    '乳腺及肺癌常规诊疗',
    'pkuMammary pkuPulmonary linshu bjVisit',
    '手术项目与放疗分开，不能合计为报价',
  ],
  ['未明确诊断', 'btGeneral bjVisit', '全科初评不作确诊'],
  [
    '全髋置换及机器人辅助',
    'zjuHip nk tjuJoint jointSupply summit ramsay sgHip',
    '套餐不含假体及升级耗材，缺同范围国际自费全程价',
  ],
  [
    '全膝置换及机器人辅助',
    'zjuKnee nk tjuJoint jointSupply summit ramsay hje sgKnee',
    '套餐不含假体及升级耗材，缺同范围国际自费全程价',
  ],
  [
    '腰椎内镜及减压',
    'nk tjuSpine pkuSpine qmuEndoscopy cnTeld cnPeld spineSupply oss victoria',
    '减压单项与研究住院均费分列，缺国际部全程价',
  ],
  [
    '腰椎融合',
    'nk tjuSpine pkuSpine spineSupply cnMisFusion summit oss ukFusion sgFusion',
    '需区分节段和内固定材料，缺同范围国际自费全程价',
  ],
  [
    '血液肿瘤 CAR-T',
    'whAxi shRelma smc shJiahui shRelmaIntl cnTrialNhl shInternational hnHeme cartTime cartPolicy nkHeme sgDrug usCourse',
    '药品、试验住院费与商业治疗分开，缺现行制剂和住院分项报价',
  ],
  [
    '单颗种植',
    'hb xmuDental dentalSupply dentalTime sgImplant',
    '服务调控目标、耗材和含冠历史费用不能相加',
  ],
  [
    '单颌四植体固定修复',
    'sz sh toothi xmuDental dentalTime dentalSupply usArch sgArch',
    '全牙弓服务和境外套餐分列，缺国内合作院方当前整包价',
  ],
  [
    '单颌六植体固定修复',
    'sz sh jlFixedSix xmuDental dentalTime dentalSupply',
    '国内历史示例，缺当前整包价，不能换算为四植体',
  ],
  ...[
    ['鼻咽癌', 'shHeadNeck pkuHead sysu cicams sysuNpc'],
    ['头颈肿瘤（含口咽）', 'shHeadNeck pkuHead cnOropharynx'],
    ['前列腺癌', 'shBreastPelvic pkuAbdomen'],
    ['乳腺癌', 'shBreastPelvic pkuBreast'],
    ['肺癌', 'shLung pkuThorax ukLung usLung'],
    ['胰腺癌', 'shPancreas pkuAbdomen'],
  ].map(([label, extra]) => [
    label + '质子与重离子',
    rt + ' ' + extra,
    '通用照射收费与专科资料分列，缺该病种个体疗程、适用性和配套费用',
  ]),
  ['境外目录监测', 'nhsIndex cmsSchema', '仅目录日期与文件规范，缺实时等待统计及全国医院现金价'],
]
const currencies = {
  JPY: 'qst osaka',
  GBP: 'ramsay hje smc victoria toothi',
  USD: 'summit oss',
  SGD: 'sgHip sgKnee sgFusion',
}
const unit = (id, method) => {
  if (['qst', 'osaka'].includes(id)) return 'course'
  if (['imrt', 'proton', 'carbon'].includes(method)) return 'session'
  if (['axi', 'relma', 'implantSystem', 'fixedReconstruction'].includes(method)) return 'piece'
  return 'case'
}
export function inspect(id, state, start, now) {
  const row = state?.lastGood
  if (!row || row.id !== id || !/^[a-f0-9]{64}$/.test(row.digest))
    return { error: '缺记录或来源标识不符' }
  if (!['ok', 'changed', 'recovered'].includes(state.status)) return { error: '最近抓取失败' }
  const checked = Date.parse(row.checkedAt)
  if (!(checked >= start && checked <= now && now - checked < refreshInterval + 3600000))
    return { error: '未在本轮更新或已超时' }
  const result = { url: row.url, checkedAt: row.checkedAt, status: state.status }
  if (sourceIds.includes(id)) {
    const day = new Date(now + 28800000).toISOString().slice(0, 10)
    if (!approvedUrl(id, row.url)) return { error: '收费来源不符' }
    if (['zjuHip', 'zjuKnee'].includes(id) && !/^\d{4}-\d{2}-\d{2}$/.test(row.validThrough))
      return { error: '套餐缺有效期' }
    if (!valid(id, day, row.validThrough)) return { error: '收费依据已过期或尚未生效' }
    if (!Array.isArray(row.items) || !complete(id, row) || !plausible(row))
      return { error: '术式缺失或价格异常' }
    const currency =
      Object.keys(currencies).find((k) => currencies[k].split(' ').includes(id)) ?? 'CNY'
    if (
      row.items.some(
        (i) =>
          i.currency !== currency ||
          i.unit !== unit(id, i.method) ||
          !Number.isFinite(i.amount) ||
          i.amount <= 0,
      )
    )
      return { error: '币种、计费单位或金额异常' }
    if (row.validThrough && Date.parse(row.validThrough) - Date.parse(day) <= 14 * 86400000)
      result.expiring = row.validThrough
    if (sources[id].url !== row.url) result.alternate = '院方目录换址'
  } else if (monitorIds.includes(id)) {
    if (!approvedReference(id, row.url) || !row.summary || !row.summaryEn)
      return { error: '参考来源或摘要不符' }
    if (row.url === courseBulletinCopy.url ||
        ['www.dt.gov.cn', 'www.jxxf.gov.cn'].includes(new URL(row.url).hostname))
      result.alternate = '替代政府资料'
  } else if (!centreIds.includes(id) || row.url !== volumes[id].url || !(row.count > 0))
    return { error: '机构统计异常' }
  return result
}
export async function audit(dir, now = Date.now()) {
  const store = new SourceStore(() => dir, () => now)
  const read = (id) => JSON.parse(readFileSync(resolve(dir, id + '.json'), 'utf8'))
  const cycle = read('scheduler')
  const start = Date.parse(cycle.startedAt),
    end = Date.parse(cycle.finishedAt)
  if (!(start <= end && end <= now && cycle.intervalMs === refreshInterval))
    throw Error('调度记录无效')
  const checks = {}
  for (const id of ids) {
    try {
      const state = read(id)
      checks[id] = inspect(id, state, start, now)
      if (!checks[id].error && JSON.stringify(await store.get(id)) !== JSON.stringify(state.lastGood))
        checks[id] = { error: '记录未发布或核对期间发生变化' }
    } catch {
      checks[id] = { error: '无法读取或解析记录' }
    }
  }
  const covered = new Set()
  const projects = scopes.map(([name, list, limitation]) => {
    const required = list.split(' ')
    for (const id of required) {
      if (!ids.includes(id)) throw Error('项目清单与来源目录不一致 ' + id)
      covered.add(id)
    }
    const notes = (key) =>
      required.filter((id) => checks[id][key]).map((id) => id + ' ' + checks[id][key])
    return {
      name,
      required,
      errors: notes('error'),
      expiring: notes('expiring'),
      alternate: notes('alternate'),
      limitation,
    }
  })
  const unmapped = ids.filter((id) => !covered.has(id))
  const failed = ids.filter((id) => checks[id].error)
  return { cycle, asOf: new Date(now).toISOString(), checks, projects, unmapped, failed }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, asOf] = process.argv.slice(2)
  if (!dir) throw Error('需要公开来源审计目录')
  const report = await audit(dir, asOf ? Date.parse(asOf) : Date.now())
  console.log(JSON.stringify(report, null, 2))
  if (report.unmapped.length || report.failed.length) process.exitCode = 1
}
