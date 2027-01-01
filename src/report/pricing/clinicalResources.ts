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
export function primary(s:string) {
  if(!npc.test(s))return false
  // Preserve an explicit negative staging result. It must not suppress
  // evidence for a primary course or hide a later positive finding.
  const status=s.replace(/(?:未见|无|没有|未发现|排除了|已排除)(?:明确|明显)?(?:颈(?:部)?淋巴结(?:转移)?(?:和|及|或|、))?(?:远处转移|复发)(?!待排|不能排除)/g,' ')
    .replace(/\b(?:non[- ]metastatic|(?:without|no)(?: evidence of)? (?:(?:enlarged )?(?:cervical |regional )?(?:lymph )?nodes? (?:and|or) )?(?:distant )?(?:metastatic disease|metastases|recurrence))\b/gi,' ')
  return !/复发|远处转移|再照射|姑息|recurrent|recurrence|metastatic|distant metastases|palliative|re.?irradiation|\bM1\b|N[0-3]M1/i.test(status)
}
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
// A study interval describes exactly one clinical phase. It cannot
// establish the length of a trip, eligibility to fly or the price of care.
export const vatsResection=(s:string)=>/胸腔镜|\bVATS\b|thoracoscopic|video[- ]assisted thoracic/i.test(s)
  && /肺(?:叶|段|部)?切除|lobectomy|segmentectomy|lung resection/i.test(s)
  && !/机器人|开胸|中转|全肺切除|袖式|楔形|robot|open |pneumonectomy|sleeve|wedge/i.test(s)
export const whippleProcedure=(s:string)=>/胰十二指肠切除|Whipple|pancreat(?:ic)?oduodenectomy/i.test(s)
  && !/腹腔镜|laparoscop|全胰切除|total pancreatectomy/i.test(s)
export const breastConservationRT=(s:string)=>/保乳|保留乳房|breast[- ]conserv|lumpectomy/i.test(s)
  && /全乳放疗|全乳照射|术后放疗|whole[- ]breast (?:irradiation|radiation|radiotherapy)|adjuvant (?:radiotherapy|radiation)/i.test(s)
  && !/部分乳房照射|部分乳腺放疗|partial breast|re[- ]irradiat|再照射|术中放疗|intraoperative radiation/i.test(s)
export const phaseStudies={
  cnLungStay:{
    url:paperURL('42597497'),pmid:'42597497',doi:'10.62347/qepx4181',
    match:vatsResection,verify:['201patients','pulmonarylobectomyorsegmentectomy','postoperativehospitalization(5.63vs.6.76days','China'],
    timing:{kinds:['phase'],accepts:vatsResection},facts:['clinicalFamily','assessment'],
    zh:'2026 年中国一项 201 人研究中，单孔和多孔胸腔镜肺叶或肺段切除术后住院时间分别为 5.63 天和 6.76 天。',
    en:'A 2026 Chinese study of 201 patients reported postoperative stays of 5.63 and 6.76 days after single-port and multiport thoracoscopic lobectomy or segmentectomy, respectively.',
  },
  cnPancreasStay:{
    url:paperURL('38428441'),pmid:'38428441',doi:'10.1016/s2468-1253(24)00005-0',
    match:whippleProcedure,verify:['threehigh-volumehospitalsinChina','afterRPDthanafterOPD','median11·0days','vs13·5days'],
    timing:{kinds:['phase'],accepts:whippleProcedure},facts:['clinicalFamily','assessment'],
    zh:'2024 年中国多中心试验中，胰十二指肠切除术后住院中位时间为机器人组 11 天、开腹组 13.5 天。',
    en:'In a 2024 Chinese multicentre trial, the median postoperative hospital stay was 11 days after robotic pancreaticoduodenectomy and 13.5 days after open surgery.',
  },
  cnBreastRadiation:{
    url:paperURL('32780661'),pmid:'32780661',doi:'10.1200/jco.20.01024',
    match:breastConservationRT,verify:['4Chineseinstitutions','breast-conservingsurgery','3.5-weekschedule','6-weekschedule','whole-breastirradiation'],
    timing:{kinds:['phase'],accepts:breastConservationRT},facts:['clinicalFamily','assessment'],
    zh:'2020 年中国多中心研究比较了保乳术后两种全乳放疗安排，含瘤床加量，疗程分别为 3.5 周和 6 周。',
    en:'A 2020 Chinese multicentre trial compared two schedules of whole-breast radiation with a tumour-bed boost after breast conservation, lasting 3.5 weeks and 6 weeks.',
  },
} as const
// Published patient outcomes must never supply a fee, guarantee or score.
export const outcomeStudies = {
  npcEarlyImrt: {
    url:paperURL('31730020'),pmid:'31730020',doi:'10.1186/s40880-019-0415-3',
    match:(s:string)=>npc.test(s)&&imrt.test(s),
    verify:['SunYat-senUniversityCancerCenter','329stageINPCpatientstreatedwithIMRT',
      '5-yearoverallsurvival','100%vs.99.1%'],
    facts:[],
    zh:'中山大学肿瘤防治中心 2019 年发表的研究中，329 名初诊Ⅰ期鼻咽癌患者接受调强放疗，5 年总生存率为 99.1%。这是该组患者的随访结果，个人预后还要结合分期复核和治疗反应判断。',
    en:'A 2019 study from Sun Yat-sen University Cancer Center reported 99.1% five-year overall survival among 329 newly diagnosed stage I patients treated with IMRT. Your outlook depends on confirmed staging and response to treatment.',
  },
} as const
// The sentinel-node cohort gives a postoperative mean, not time to discharge
// for another procedure or a trip length. The full paper, not its abstract,
// identifies the group, eligibility criteria and units in Table 1.
export const conservationAdmission = {
  url:'https://www.srant.com/CN/article/downloadArticleFile.do?attachType=PDF&id=1045',
  doi:'10.3969/j.issn.2095-378X.2025.01.014',
  pages:[1,2,3],
  verify:[
    '珠海市第五人民医院普外科','保乳联合前哨淋巴结活检手术与改良根治术在早期乳腺癌治疗中的应用价值分析',
    '观察组采用保乳联合前哨淋巴结活检手术','观察组患者年龄36～74岁','第一次手术治疗','患者为女性',
    '排除标准','活检提示前哨淋巴结阳性','表1两组围手术期有关指标比较','组别对照组观察组t值P值例数5050',
    '术后住院时间/d13.92±3.779.66±2.62',
  ],
  match:(s:string)=>/保乳|保留乳房|breast[- ]conserv|lumpectomy/i.test(s) &&
    /前哨(?:淋巴结|淋巴)?活检|sentinel (?:lymph )?node biopsy|\bSLNB\b/i.test(s),
  facts:[],
  zh:'珠海一项 2025 年发表的研究中，50 名早期乳腺癌患者接受保乳手术和前哨淋巴结活检，术后平均住院约 10 天。研究未纳入前哨淋巴结阳性的患者。',
  en:'In a 2025 Zhuhai study, 50 women with early breast cancer and negative sentinel nodes stayed about 10 days on average after lumpectomy and node biopsy.',
} as const
export const boneRadiationTopic=(s:string)=>
  /骨转移|转移至.{0,8}骨|肋骨.{0,5}转移|bone metastas|osseous metastas|rib metastas|metasta\w* to (?:the )?(?:rib|bone)/i.test(s) &&
  /放疗|放射治疗|照射|radiotherapy|radiation|irradiation/i.test(s)
export const boneSchedules={
  url:paperURL('38788923'),pmid:'38788923',doi:'10.1016/j.prro.2024.04.018',
  match:boneRadiationTopic,verify:['bonemetastases','conventionalRT','2000cGy/5fx,2400cGy/6fx','3000cGy/10fx'],
  facts:[],
  zh:'2024 年 ASTRO 指南列出多种缓解症状的常规放疗安排。仅用其中五次照射作为费用示例，部位、既往照射和患者情况须由放疗科评估。',
  en:'The 2024 ASTRO guideline describes several conventional schedules for symptomatic bone metastases. Five sessions illustrate costs only. The radiation team must assess the site, prior radiation and individual circumstances.',
} as const
export const clinicalResources = {
  boneSchedules,
  cnBreastStay:conservationAdmission,
  ...outcomeStudies,
  ...phaseStudies,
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
