// The source table and unit must agree before a component can enter a report.
// The model never supplies a row, URL, fee code or amount.
export const serviceMethods = {
  visit: [
    '北京三级医院普通门诊医事服务费/次',
    'Beijing tertiary general outpatient visit',
    /门诊|初诊|面诊|专科评估|复诊|outpatient|consultation|clinic visit|specialist visit|konsultasi|rawat jalan|pesakit luar|consulta(?:s)?\b|ambulatorial/i,
  ],
  basicScreen: [
    '基础体检历史套餐',
    'Historical basic checkup',
    /体检|健康筛查|check[ -]?up|health screening|pemeriksaan (?:kesehatan|kesihatan)|saringan kesihatan/i,
  ],
  heartMass: [
    '心脏肿瘤切除/次',
    'Cardiac tumour removal per procedure',
    /心脏肿瘤切除|心脏肿物切除|(?:cardiac|heart) (?:mass|tumou?r) (?:excision|removal|resection)|(?:pengangkatan|pembuangan|reseksi) tumou?r jantung|(?:remoção|ressecção) de tumou?r cardíaco/i,
  ],
  bypass: [
    '冠状动脉旁路移植/次',
    'Coronary bypass per procedure',
    /冠(?:状动)?脉(?:旁路移植|搭桥)|CABG|coronary (?:artery )?bypass/i,
  ],
  cranial: [
    '颅内病变切除（常规）/次',
    'Standard intracranial lesion removal per procedure',
    /常规颅内病变切除|颅内病变切除(?:费)?[（(]常规[）)]|(?:standard|routine) (?:and complex )?intracranial lesion removal|(?:pengangkatan|pembuangan|reseksi) lesi intrakran(?:ial|ium) biasa|ressecção de lesão intracraniana simples/i,
  ],
  cranialComplex: [
    '颅内病变切除（复杂）/次',
    'Complex intracranial lesion removal per procedure',
    /复杂颅内病变切除|颅内病变切除(?:费)?[（(]复杂[）)]|complex intracranial lesion removal|(?:pengangkatan|pembuangan|reseksi) lesi intrakran(?:ial|ium) (?:biasa dan )?kompleks|ressecção de lesão intracraniana (?:simples e )?complexa/i,
  ],
  whipple: [
    '胰十二指肠切除/次',
    'Pancreaticoduodenectomy per procedure',
    /胰十二指肠切除|pancreaticoduodenectomy|Whipple/i,
  ],
  liverSegment: [
    '肝段解剖性切除/次',
    'Anatomical liver segmentectomy per procedure',
    /肝段解剖性切除|解剖性肝段切除|anatomical liver segmentectomy/i,
  ],
  stomachPartial: [
    '胃部分切除/次',
    'Partial gastrectomy per procedure',
    /胃部分切除|部分胃切除|partial gastrectomy/i,
  ],
  colonPartial: [
    '结肠部分切除/次',
    'Partial colectomy per procedure',
    /结肠部分切除|部分结肠切除|partial colectomy/i,
  ],
  aOneC: [
    '糖化血红蛋白（色谱法）/项',
    'HbA1c by chromatography per test',
    /糖化血红蛋白|HbA1c|glycated h[ae]+moglobin/i,
  ],
  tshLab: [
    '血清促甲状腺激素（化学发光）/项',
    'TSH by chemiluminescence per test',
    /促甲状腺激素|\bTSH\b|thyroid.stimulating hormone/i,
  ],
  cbcLab: [
    '血细胞五分类/项',
    'Five-part CBC per test',
    /血常规|血细胞分析|(?:complete )?blood count|hemograma|hitung darah lengkap|kiraan darah penuh|\bCBC\b/i,
  ],
  ecgLab: [
    '常规心电图（科室）/次',
    'Routine departmental ECG per test',
    /常规心电图|静息心电图|resting ECG|routine ECG/i,
  ],
  breastOp: [
    '乳腺癌根治术/次',
    'Radical mastectomy per procedure',
    /乳腺癌根治术|radical mastectomy|mastectomia radical|mastektomi radikal/i,
  ],
  lungOp: [
    '肺叶切除（常规）/单侧',
    'Standard pulmonary lobectomy per side',
    /肺叶切除|pulmonary lobectomy|lung lobectomy|lobectomia pulmonar|lobektomi paru/i,
  ],
  marrow: [
    '骨髓穿刺/次',
    'Bone marrow aspiration per procedure',
    /骨髓穿刺|bone marrow aspiration|aspiração de medula óssea|aspirasi sumsum tulang/i,
  ],
  gastro: [
    '电子胃镜/次',
    'Electronic gastroscopy per examination',
    /电子胃镜|electronic gastroscopy|gastroscopia eletrônica|gastroskopi elektronik/i,
  ],
  colonScope: [
    '电子结肠镜/次',
    'Electronic colonoscopy per examination',
    /电子结肠镜|electronic colonoscopy|colonoscopia eletrônica|kolonoskopi elektronik/i,
  ],
  dentalFilm: [
    '牙片/部位',
    'Dental X-ray per site',
    /牙片|根尖片|radiografia dentária|periapical|dental x[ -]?ray/i,
  ],
  dentalPano: [
    '口腔曲面体层成像/部位',
    'Panoramic dental imaging per site',
    /牙科全景片|口腔全景|曲面体层|panoramic (?:dental|x.ray)|\bOPG\b/i,
  ],
  gumExam: [
    '全口牙周系统检查/次',
    'Full-mouth periodontal exam per visit',
    /全口牙周|牙周系统检查|full.mouth periodontal/i,
  ],
  rootPrep: [
    '根管预备/根管',
    'Root canal preparation per canal',
    /根管预备|root canal preparation/i,
  ],
} as const
type Method = keyof typeof serviceMethods
type Op = [number, string, string, RegExp, number]
const surgery: Partial<Record<Method, Op>> = {
  heartMass: [10, '013308000390000', '心脏肿瘤切除费', /资源消耗。次(\d{4})甲类/, 4680],
  bypass: [10, '013308000310000', '冠状动脉旁路移植费', /资源消耗。次(\d{4})乙类/, 8000],
  cranial: [
    6,
    '013302000250000',
    '颅内病变切除费（常规）',
    /资源消耗。次原“幕上浅部病变切除术”“第四脑室肿瘤切除术”项目加收2000元。(\d{4})甲类/,
    3500,
  ],
  cranialComplex: [
    6,
    '013302000260000',
    '颅内病变切除费（复杂）',
    /资源消耗。次本项目所称“复杂”[^。]+。原“幕上深部病变切除术”加收500元；原“脑干肿瘤切除术”加收1000元。(\d{4})甲类/,
    5600,
  ],
  whipple: [1, '013310001040000', '胰十二指肠切除费', /资源消耗。次(\d{4})甲类/, 8000],
  liverSegment: [
    1,
    '013310000900000',
    '肝段解剖性切除费',
    /资源消耗。次(\d{4})1\.本项目中的“肝段解剖性切除”/,
    4300,
  ],
  stomachPartial: [1, '013310000270000', '胃部分切除费', /资源消耗。次(\d{4})甲类/, 2100],
  colonPartial: [1, '013310000460000', '结肠部分切除费', /资源消耗。次(\d{4})甲类/, 2400],
}
const linshu: Partial<Record<Method, [string, number]>> = {
  aOneC: ['糖化血红蛋白测定(色谱法)化验费项', 24],
  tshLab: ['血清促甲状腺激素测定(化学发光法)化验费项', 24],
  cbcLab: ['血细胞分析五分类化验费项', 15],
  ecgLab: ['常规心电图检查费(科室)治疗费次', 24.5],
  breastOp: ['乳腺癌根治术手术费次', 3150],
  lungOp: ['肺叶切除费（常规）手术费单侧', 4800],
  marrow: ['骨髓穿刺术治疗费次', 80],
  gastro: ['电子胃镜检查胃镜费次', 283],
  colonScope: ['电子结肠镜检查胃镜费次', 283],
  dentalFilm: ['X线摄影成像（牙片）放射费部位', 13.5],
  dentalPano: ['X线摄影成像-口腔曲面体层成像（扩展）放射费部位', 44],
  gumExam: ['全口牙周系统检查费治疗费次', 98],
  rootPrep: ['根管预备费治疗费根管', 105],
}
export const serviceGroups = {
  nkOps: Object.keys(surgery) as Method[],
  linshu: Object.keys(linshu) as Method[],
  bjVisit: ['visit'] as Method[],
  hustExam: ['basicScreen'] as Method[],
}
export type Group = keyof typeof serviceGroups
export function eligible(method: Method, text: string) {
  if (
    method === 'breastOp' &&
    /改良根治|保乳|modified radical|radical modificada|radikal (?:modifikasi|ubah suai)|lumpectomy/i.test(
      text,
    )
  )
    return false
  if (
    method === 'lungOp' &&
    /复杂肺叶|肺叶切除(?:费)?[（(]复杂[）)]|complex lobectomy|lobectomia pulmonar complexa|lobektomi paru.{0,10}kompleks/i.test(
      text,
    )
  )
    return false
  if (method === 'dentalFilm' && /全景牙片/.test(text)) return false
  if (
    (method === 'gastro' || method === 'colonScope') &&
    /无痛|麻醉|sedation|sedação|sedasi/i.test(text)
  )
    return false
  return text
    .split(/[。！？；;，,.?!\n]/)
    .some(
      (clause) =>
        serviceMethods[method][2].test(clause) &&
        !/不(?:做|含|要|需|考虑|计划|接受)|排除|拒绝|未做|不包括|\b(?:without|declined|exclude|no|not|tanpa|tidak|bukan|menolak|não|sem|excluir)\b/i.test(
          clause,
        ),
    )
}
export function parseServices(id: Group, s: string) {
  const result: { method: Method; code: string; amount: number }[] = []
  const add = (method: Method, code: string, raw: string | undefined, base: number) => {
    const amount = Number(raw)
    if (amount > 0 && Math.abs(amount / base - 1) <= 0.15) result.push({ method, code, amount })
  }
  if (
    id === 'bjVisit' &&
    s.includes('北京市人民政府门户网站') &&
    s.includes('医事服务费收费和报销标准单位：元项目名称三级医院二级医院')
  ) {
    const row = [...s.matchAll(/普通门诊(\d{2})40103028220191副主任医师/g)]
    if (row.length === 1 && Number(row[0][1]) === 50) add('visit', 'OPD', row[0][1], 50)
  }
  if (
    id === 'hustExam' &&
    s.includes('体检服务：体检基础套餐') &&
    s.includes('时间：2023-08-01') &&
    s.includes('血常规十六项分析24尿常规十一项分析7') &&
    s.includes('彩色超声肝脏、胆囊、脾脏、双肾240') &&
    s.split('小计').length === 2 &&
    s.includes('健康体检结果10小计460友情链接')
  )
    add('basicScreen', '2023', s.match(/小计(460)友情链接/)?.[1], 460)
  if (
    id === 'linshu' &&
    s.includes('临沭县人民医院医疗服务项目价格收费公示') &&
    s.includes('发布日期：2026-06-01项目名称大项代码名称单位单价使用标志门诊标志住院标志')
  ) {
    for (const method of serviceGroups.linshu) {
      const [label, base] = linshu[method]!
      const rows = s.split(label)
      if (rows.length !== 2 || !rows[0].endsWith('使用')) continue
      add(method, '2026', rows[1].match(/^(\d+(?:\.\d{1,2})?)使用(?:不?使用){2}/)?.[1], base)
    }
  }
  if (
    id === 'nkOps' &&
    s.includes('赣州市南康区第一人民医院') &&
    s.includes('价格政策自2026年4月1日起执行')
  ) {
    for (const method of serviceGroups.nkOps) {
      const [section, code, label, re, base] = surgery[method]!
      const parts = s.split('附件' + section + '规范整合后的')
      if (parts.length !== 2) continue
      const tables = parts[1].split('附件' + (section + 1) + '废止现行的')
      if (
        tables.length !== 2 ||
        !tables[0].includes(
          section === 6
            ? '计价单位计价说明在昌省直医院价格（元）'
            : '计价单位在昌省直医院价格（元）计价说明',
        )
      )
        continue
      const rows = tables[0].split('手术费' + code + label)
      if (rows.length === 2) add(method, code, rows[1].split('手术费')[0].match(re)?.[1], base)
    }
  }
  return result.length === serviceGroups[id].length ? result : []
}
