import {imrt,primary} from './clinicalResources.js'
import { z } from 'zod'
import { visible } from './projects.js'
import type { Evidence } from './catalog.js'
// A study describes enrollment, not national treatment activity. Never add sample sizes
// across papers (patients may overlap), infer efficacy, or rank countries by this table.
export const population = z.object({
  country: z.string(),
  method: z.string(),
  period: z.string(),
  count: z.number().int().positive(),
  scope: z.enum(['study', 'registry_sample']),
  url: z.string().url(),
  checkedAt: z.string(),
})
const npc = (s: string) =>
  /鼻咽癌|nasopharyngeal (?:carcinoma|cancer)|kan[ks]er nasofaring|câncer de nasofaringe/i.test(
    s,
  )
function cohort(
  pmid: string,
  doi: string,
  match: (s: string) => boolean,
  country: string,
  period: string,
  arms: [string, number][],
  scope: 'study' | 'registry_sample',
  verify: string[],
  zh: string,
  en: string,
) {
  return {
    url:
      'https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:' +
      pmid +
      '%20AND%20SRC:MED&resultType=core&format=json',
    pmid,
    doi,
    match,
    country,
    period,
    arms,
    scope,
    verify,
    zh,
    en,
  }
}
// Match the actual treatment scenario, not the dental department as a whole.
const fourImplants = (s: string) =>
  /\ball[ -]?on[ -]?(?:4|four)(?![a-z0-9])|(?:四|4)枚?植体.{0,8}固定|固定.{0,8}(?:四|4)枚?植体/i.test(s)
export const cohorts = {
  archChina: cohort(
    '24179962', '10.11607/ijp.3602', fourImplants, 'CN', '2008–2011',
    [['All-on-4', 69]], 'study',
    ['edentulousChinesepatients', '69consecutivepatients', 'April2008andDecember2011', 'All-on-Four'],
    '中国全牙弓即刻种植研究纳入69人（2008–2011），涵盖上下颌。',
    'Chinese All-on-Four study, 69 patients, both jaws represented (2008–2011).',
  ),
  archUS: cohort(
    '23890014', '10.1111/jopr.12089', fourImplants, 'US', '2005–2011',
    [['All-on-4', 152]], 'study',
    ['FortWashington,PA', 'Onehundredfifty-twopatients', 'May2005untilDecember2011', 'All-on-Four'],
    '美国单中心全牙弓种植研究纳入152人（2005–2011），涵盖上下颌。',
    'US single-practice All-on-Four study, 152 patients, both jaws represented (2005–2011).',
  ),
  archJapan: cohort(
    '38534497', '10.3390/bioengineering11030223', fourImplants, 'JP', '2005–2020',
    [['All-on-4', 561]], 'study',
    ['Tokyo104-0061,Japan', '561patientswith2364implants', 'all-on-fourconcept', 'boththemaxillaandmandible'],
    '日本东京全牙弓即刻负重回顾研究纳入561人（2005–2020），涵盖上下颌。',
    'Tokyo retrospective All-on-Four study, 561 patients, both jaws represented (2005–2020).',
  ),
  npcChina: cohort(
    '36221292',
    '10.2147/cmar.s347864',
    npc,
    'CN',
    '2008–2012',
    [['IMRT', 2607]],
    'study',
    [
      'nasopharyngealcarcinoma',
      'fullcourseofIMRTbetween2008and2012',
      '2607patientswithNPCtreatedwithIMRT',
      'China',
    ],
    '中国鼻咽癌调强放疗研究纳入2,607人（2008–2012），仅为研究样本，不是全国治疗总量。',
    'China NPC IMRT study, 2,607 participants in 2008–2012. Study sample only, not a national total.',
  ),
  npcUS: cohort(
    '34143193',
    '10.1001/jamanetworkopen.2021.13205',
    npc,
    'US',
    '2016–2019',
    [
      ['IMPT', 28],
      ['IMRT', 49],
    ],
    'study',
    [
      'NewYork',
      '2016,toDecember31,2019',
      '28(36.4%)weretreatedwithIMPTand49(63.6%)weretreatedwithIMRT',
    ],
    '美国单中心鼻咽癌研究（2016–2019）中质子调强28人、光子调强49人，仅为研究样本。',
    'US single-center NPC study, 2016–2019. Study samples of 28 IMPT and 49 IMRT patients, not national totals.',
  ),
  npcJapanTrial: cohort(
    '32221802','10.1007/s10147-020-01665-2',npc,'JP','2011–2014',
    [['IMRT + chemotherapy',75]],'study',
    ['JCOG1015','Japan','stagesII-IVB','Between2011and2014,75patientswereenrolledfrom12institutions','3-yearoverallsurvival(OS)forthe75patientswas88%'],
    '日本 JCOG1015 Ⅱ期研究，12家机构75名Ⅱ至ⅣB期患者，分段调强放疗联合化疗。研究报告3年总生存率88%，不代表个人预后。',
    'Japan JCOG1015 phase II, 75 patients (stages II–IVB), 12 centres. Adaptive IMRT with chemotherapy. Study-specific 3-year overall survival 88%, not an individual prognosis.',
  ),
  npcJapan: cohort(
    '31505652',
    '10.1093/jjco/hyz042',
    npc,
    'JP',
    '2012–2014',
    [['IMRT', 348]],
    'registry_sample',
    [
      'Japan',
      'between2012and2014',
      '508patientswithNPC',
      '87hospitals,348(69%)underwentIMRT',
    ],
    '日本87家医院鼻咽癌登记研究（2012–2014）中348人接受调强放疗，仅为登记研究样本。',
    'Japan NPC registry study, 2012–2014. 348 IMRT cases across 87 hospitals, not a national total.',
  ),
}
type Key = keyof typeof cohorts
export function cohortMatches(id: Key, intent: string, standard: string) {
  const {match} = cohorts[id]
  return match(match === fourImplants ? standard : intent)
}
// Population comparisons can span modalities, clinical scoring cannot.
export function studyMatchesTreatment(id:Key,intent:string,standard:string){
  if(!cohortMatches(id,intent,standard))return false
  const {arms}=cohorts[id]
  if(arms.some(([method])=>method==='IMRT'))return primary(intent+' '+standard)&&imrt.test(standard)
  return cohorts[id].match(standard)
}
export function isCohort(id: string): id is Key {
  return Object.hasOwn(cohorts, id)
}
export function readStudy(id: Key, doc: string) {
  const meta = cohorts[id]
  const data = JSON.parse(doc)
  const paper = data?.resultList?.result?.[0]
  if (
    data.hitCount !== 1 ||
    paper?.pmid !== meta.pmid ||
    paper?.doi !== meta.doi ||
    paper?.isRetracted === 'Y'
  )
    return null
  const text =
    visible(paper.abstractText ?? '').replace(/\s/g, '') +
    JSON.stringify(paper.authorList ?? {}).replace(/\s/g, '')
  if (!meta.verify.every((s) => text.includes(s))) return null
  return {
    url: 'https://doi.org/' + meta.doi,
    summary: meta.zh,
    summaryEn: meta.en,
  }
}
export function populationReferences(e: Evidence, intent: string, standard = intent) {
  return (e.references ?? []).flatMap((r) => {
    if (!isCohort(r.id)) return []
    const m = cohorts[r.id]
    if (
      !cohortMatches(r.id, intent, standard) ||
      r.url !== 'https://doi.org/' + m.doi ||
      e.flags.includes('missing_reference:' + r.id)
    )
      return []
    return m.arms.map(([method, count]) => ({
      country: m.country,
      scope: m.scope,
      method,
      period: m.period,
      count,
      url: r.url,
      checkedAt: r.checkedAt,
    }))
  })
}
