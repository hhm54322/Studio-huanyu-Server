// Evidence describes a procedure family, NOT a prescription or an individual quote.
// New topics are registered here, independently of scoring and point values.
const npc = /鼻咽|nasopharyn|nasofaring/i
export const imrt = /IMRT|调强|intensity.modulated/i
const arch = /半口|全口|全牙弓|全弓|单颌|全颌|full.arch|all[ -]?on|arcada (?:total|completa)/i
const load = /即刻负重|即刻加载|immediate(?:ly)?[ -]load|carga imediata|pembebanan segera/i
export const loadedArch = (s: string) =>
  arch.test(s) &&
  load.test(s) &&
  !/不(?:做|考虑|建议|采用)?即刻|without immediate|delayed loading|延期负重|延迟负重|单颗|single tooth/i.test(
    s,
  )
export const primary = (s: string) =>
  npc.test(s) &&
  !/复发|远处转移|再照射|姑息|recurrent|metastatic|palliative|re.?irradiation/i.test(s)
const xml = (id: string) =>
  'https://www.ebi.ac.uk/europepmc/webservices/rest/PMC' + id + '/fullTextXML'
export function paperURL(id: string) {
  if (!/^\d{5,10}$/.test(id)) throw Error('Invalid article identifier')
  return (
    'https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:' +
    id +
    '%20AND%20SRC:MED&resultType=core&format=json'
  )
}
export const clinicalResources = {
  lungMdtCN: {
    url: paperURL('37288699'),
    pmid: '37288699',
    doi: '10.1111/ajco.13972',
    match: (s: string) => /肺癌|肺腺癌|lung cancer|NSCLC/i.test(s),
    verify: ['Chineselungcancerpatients', 'Chinesetertiarycancerhospital', 'whetherthepatientshadreceivedanMDT'],
    facts: ['consultationStudy'],
    zh: '中国肿瘤医院肺癌多学科诊疗研究，记录联合评估实践，不能据此确定个人治疗或疗效。',
    en: 'A Chinese cancer hospital study documents multidisciplinary lung cancer assessment. It does not select treatment or predict personal outcomes.',
  },
  lymphomaCellCN: {
    url: paperURL('39481140'),
    pmid: '39481140',
    doi: '10.1016/j.retram.2024.103477',
    match: (s: string) =>
      /CAR[ ‐‑–-]?T|嵌合抗原受体/i.test(s) && /淋巴瘤|lymphoma|linfoma/i.test(s),
    verify: ['21relapsedorrefractory', 'CAR-T', 'acrossfourChinesehospitals'],
    facts: ['clinicalFamily', 'institution'],
    zh: '四家中国医院的回顾研究记录了21名复发或难治性伯基特淋巴瘤患者的CAR-T应用。仅说明技术经验，不能推断其他亚型的适应证或效果。',
    en: 'Four Chinese hospitals reported CAR-T experience in 21 patients with relapsed or refractory Burkitt lymphoma. This does not establish eligibility or outcomes in other subtypes.',
  },
  archImmediateCN: {
    url: paperURL('31067003'),
    pmid: '31067003',
    doi: '10.1111/cid.12784',
    match: loadedArch,
    verify: [
      'PekingUniversitySchoolandHospitalofStomatologyBeijing,China',
      'full-archrestorationunderimmediateloadingprotocol',
      '114patients',
    ],
    facts: ['clinicalFamily', 'institution'],
    zh: '北京大学口腔医院团队研究了114名全牙弓即刻负重修复患者。仅支持该技术类别，不区分具体植体数量。',
    en: 'A Peking University dental team studied 114 patients with immediate full-arch loading. Evidence for the technique family, not a specific implant count.',
  },
  archRecall: {
    url: xml('10092257'),
    doi: '10.1111/cid.13134',
    match: (s: string) =>
      loadedArch(s) && !/all[ -]?on[ -]?(?:[5789]|1\d)|[五七八九5789][枚颗]/i.test(s),
    verify: [
      '4or6implants',
      'recallvisitsforclinicalandprostheticre‐evaluationwerescheduledat1,3,6,and12months',
    ],
    timing: { kinds: ['cadence'], accepts: loadedArch },
    facts: ['followup'],
    zh: '一项四或六植体全弓修复研究安排术后第1、3、6、12个月复诊。仅为研究流程示例，不代表个人复诊安排或来华次数。',
    en: 'A full-arch study with four or six implants scheduled recall visits at months 1, 3, 6 and 12. A study example, not a personal appointment or trip count.',
  },
  imrtCentreCN: {
    url: xml('4624640'),
    doi: '10.1371/journal.pone.0141332',
    match: (s: string) => primary(s) && imrt.test(s),
    verify: [
      'treatedusingradicalIMRT',
      'treatedatSunYat-senUniversityCancerCenter(SYSUCC)between',
      'nasopharyngealcarcinoma',
    ],
    facts: ['institution'],
    zh: '中山大学肿瘤防治中心鼻咽癌队列记录了根治性调强放疗应用。历史临床记录不能确认当下接诊安排。',
    en: 'The Sun Yat-sen University Cancer Center cohort documents radical IMRT for nasopharyngeal carcinoma. Historical application, not current admission confirmation.',
  },
  npcInpatientCN: {
    url: paperURL('41876190'),
    pmid: '41876190',
    doi: '10.3760/cma.j.cn112338-20250721-00509',
    match: primary,
    verify: [
      'newlydiagnosedNPCpatients',
      'SouthernChina',
      '788NPCpatients',
      'hospitalizationexpenditurepercasewas146289(125083,178056)yuan',
    ],
    facts: ['inpatient'],
    zh: '华南某肿瘤医院2019至2023年788名初诊鼻咽癌患者住院支出中位数146289元。按2023年价格调整，非国际自费全程报价。',
    en: 'Among 788 newly diagnosed patients with nasopharyngeal cancer in southern China in 2019–2023, median inpatient expenditure was CNY 146,289 in 2023 prices. Not an international treatment quote.',
  },
} as const
export function clinicalResource(id: string) {
  return Object.hasOwn(clinicalResources, id)
    ? clinicalResources[id as keyof typeof clinicalResources]
    : undefined
}

// Normalize treatment terms once for retrieval, package and scope matching.
export function methodMatches(method: string, standard: string) {
  switch (method) {
    case 'imrt':
      return imrt.test(standard)
    case 'proton':
      return /质子|proton/i.test(standard)
    case 'carbon':
      return /重离子|碳离子|carbon.ion/i.test(standard)
    case 'archPlacement':
    case 'fixedReconstruction':
      return arch.test(standard) && /种植|植体|implant|all[ -]?on/i.test(standard)
    default:
      return undefined
  }
}
