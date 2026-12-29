import { currentSymptoms } from './currentSymptoms.js'
import { withReportKnowledge } from './reportKnowledge.js'
import { countKnowledge } from './medicalLlmProvider.js'
import { dentalVisit } from './dentalVisit.js'
import { applyTriageAdvice } from './triageAdvice.js'
import { patientLanguage } from './patientContext.js'
import { finishReport } from './reportLocale.js'
import { generateAning } from './aning.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { withExpertKnowledge } from '../expert/knowledge.js'
import { matchProfile } from '../expert/profile.js'
import { getKnowledgeForFreeReport, type DocumentKnowledgeBlock } from './documentKnowledge.js'
import { defaultDisease, diseases, type KnowledgeDisease } from './knowledgeBase.js'
import { collectMedicalFactBundle, summarizeMedicalFactBundle, type MedicalDocumentFact, type MedicalFactBundle } from './medicalFactExtractor.js'
import { getCareNeedLabel, getExpectedTreatmentTimeLabel, getPatientIntentSummary } from './patientIntent.js'
import { sanitizeReportText } from './textSanitizer.js'
import { type GeneratedReport } from './types.js'

type FreeGenerationOptions = {
  onPhaseDuration?: (phase: string, durationMs: number) => void
}

const trackGenerationPhase = async <T>(
  phase: string,
  options: FreeGenerationOptions | undefined,
  run: () => Promise<T>,
) => {
  const startedAt = Date.now()
  try {
    return await run()
  } finally {
    options?.onPhaseDuration?.(phase, Date.now() - startedAt)
  }
}

type DiseaseMatch = {
  key: string
  disease: KnowledgeDisease
  requestedKey: string
  requestedDisease: KnowledgeDisease
  mismatch: boolean
  weakMatch?: boolean
  mismatchReason?: string
  possibleDirections?: string[]
  secondaryDirections?: string[]
  selectedEvidence?: string[]
  detectedSignals?: SymptomSignalMatch[]
}

type CasePersonalization = {
  complaint: string
  caseSummary: string
  mismatch: boolean
  weakMatch: boolean
  mismatchReason?: string
  possibleDirections: string[]
  secondaryDirections: string[]
  selectedEvidence: string[]
  detectedSignals: string[]
  reportDiseaseLabel: string
  requestedDepartment: string
  urgentRisk: boolean
  urgencyNote: string
  decisionPoints: string[]
  requiredMaterials: string[]
  planPriorities: string[]
  costGuidance: string
  countryGuidance: string
  specialtyRules: string[]
}

type ReportContext = {
  input: ReportSubmissionInput
  diseaseKey: string
  personalization: CasePersonalization
  documentKnowledge: DocumentKnowledgeBlock[]
  medicalFacts: MedicalFactBundle
}

type SymptomSignalGroup = {
  label: string
  keywords: string[]
  inferKeywords?: string[]
  diseaseKey?: string
}

type SymptomSignalMatch = {
  key: string
  label: string
  hits: string[]
  diseaseKey?: string
}

const normalizeText = (text: string) => text.toLowerCase().replace(/\s+/g, '')

const isNegatedOccurrence = (text: string, index: number, keyword: string) => {
  const before = text.slice(Math.max(0, index - 10), index)
  const after = text.slice(index + keyword.length, index + keyword.length + 8)
  const negativeBefore =
    /(?:没有|沒有|没|沒|未见|未发现|未查见|否认|不是|并非|不属于|排除|不考虑)[^，。；、,.!?！？]{0,4}$/.test(before) ||
    /(?:无|無)(?:明显|相关|异常)?$/.test(before)
  const negativeAfter = /^(没有问题|没有异常|沒问题|没问题|沒事|没事|无异常|無异常|不疼|不痛|不肿|正常|阴性|排除)/.test(after)
  return negativeBefore || negativeAfter
}

const getPositiveKeywordHits = (text: string, keywords: string[]) => {
  const normalized = normalizeText(text)
  const hits: string[] = []

  for (const rawKeyword of keywords) {
    const keyword = normalizeText(rawKeyword)
    if (!keyword) continue

    let index = normalized.indexOf(keyword)
    while (index >= 0) {
      if (!isNegatedOccurrence(normalized, index, keyword)) {
        hits.push(rawKeyword)
        break
      }
      index = normalized.indexOf(keyword, index + keyword.length)
    }
  }

  return unique(hits)
}

const includesAny = (text: string, keywords: string[]) => getPositiveKeywordHits(text, keywords).length > 0

const unique = (items: string[]) => Array.from(new Set(items.filter(Boolean)))

const getParsedFileEvidence = (input: ReportSubmissionInput) => input.parsedFiles
  .filter((file) => file.summary.trim() || file.text.trim())
  .map((file) => {
    const medicalFacts = file.metadata?.medicalFacts as MedicalDocumentFact | undefined
    const displayEvidence = medicalFacts?.sourceEvidence?.length
      ? getDisplayClinicalEvidenceItems(medicalFacts.sourceEvidence, 3, 180)
      : []
    const structured = medicalFacts && displayEvidence.length
      ? `结构化识别：${medicalFacts.reportType || '医学资料'}；${medicalFacts.primaryDate || ''}；${displayEvidence.join('；')}`
      : ''
    const fallback = structured ? '' : truncateForPrompt(file.summary || file.text, 260)
    return `${file.originalName}：${[structured, fallback].filter(Boolean).join('；')}`
  })

const getSubmittedComplaint = (input: ReportSubmissionInput) => {
  const complaint = [
    input.basicInfo.chiefComplaint.trim(),
    getPatientIntentSummary(input.basicInfo),
  ].filter(Boolean).join('\n')
  if (!input.uploadedFiles.length && !input.parsedFiles.length) return complaint

  const parsedEvidence = getParsedFileEvidence(input).slice(0, 5)
  const factBundle = collectMedicalFactBundle(input.parsedFiles)
  const medicalFacts = factBundle.hasActionableFacts ? summarizeMedicalFactBundle(factBundle, 6) : []
  if (!parsedEvidence.length && !medicalFacts.length) return complaint
  return [complaint, `上传资料摘要：${[...medicalFacts, ...parsedEvidence].join('；')}`].filter(Boolean).join('\n')
}

const getComplaintForReport = (input: ReportSubmissionInput, fallbackLabel?: string) => {
  const complaint = getSubmittedComplaint(input)
  if (complaint) return complaint
  return `用户暂未填写症状及病史，本次仅基于“${fallbackLabel || input.basicInfo.visitPurpose || '就医目的'}”进行初步可行性预审。`
}

const parseCostValues = (cost: string, pattern: RegExp, divisor = 1) => {
  const matches = [...cost.replace(/,/g, '').matchAll(pattern)]
  return matches.map((match) => {
    const unit = match[2]
    const value = Number(match[1])
    const normalized = unit === 'k' || unit === 'K' || unit === '千'
      ? value * 1000
      : unit === '万'
        ? value * 10000
        : value
    return normalized / divisor
  }).filter((value) => Number.isFinite(value) && value > 0)
}

const parseUsdRange = (cost: string) => {
  const usdValues = parseCostValues(cost, /\$\s*(\d+(?:\.\d+)?)(?:\s*(k|K|千|万))?/g)
  const values = usdValues.length
    ? usdValues
    : parseCostValues(cost, /(?:¥|￥|人民币|RMB)\s*(\d+(?:\.\d+)?)(?:\s*(k|K|千|万))?/gi, 7.2)
  const fallbackValues = values.length
    ? values
    : parseCostValues(cost, /\$?\s*(\d+(?:\.\d+)?)(?:\s*(k|K|千|万))?/g)

  if (!fallbackValues.length) return null
  return {
    min: Math.min(...fallbackValues),
    max: Math.max(...fallbackValues),
  }
}

const formatUsdRange = ({ min, max }: { min: number; max: number }) => {
  const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
  if (min === max) return `$${formatter.format(min)}`
  return `$${formatter.format(min)} - $${formatter.format(max)}`
}

const getBreakdownTotalCost = (breakdown: GeneratedReport['plan']['breakdown']) => {
  const ranges = breakdown.map((item) => parseUsdRange(item.cost))
  if (!ranges.length || ranges.some((range) => !range)) return null

  let min = 0
  let max = 0
  for (const range of ranges) {
    if (!range) return null
    min += range.min
    max += range.max
  }

  return formatUsdRange({ min, max })
}

const isMainland = (name: string) => /^(?:中国(?:大陆|内地)?|中华人民共和国|china|mainlandchina|中国china)$/i.test(
  name.replace(/[（）()\s]/g, '').replace(/推荐|recommended/ig, ''),
)

// The comparison is medical-only. Never copy the patient's home quote into a
// destination, or use a recommendation flag as a country identifier.
export function normalizeReportCosts(report: GeneratedReport): GeneratedReport {
  const costs = report.plan.costBreakdown
  const totalCost = costs?.summary.chinaTotal || getBreakdownTotalCost(report.plan.breakdown) || report.plan.totalCost
  const key = (fee: string) => {
    const range = parseMoneyPair(fee).usd
    return range ? [Math.round(range.min), Math.round(range.max)].join('/') : ''
  }
  const frequencies = new Map<string, number>()
  for (const row of report.countries) {
    const amount = key(row.fee)
    if (!isMainland(row.name) && amount) frequencies.set(amount, (frequencies.get(amount) || 0) + 1)
  }
  const duplicate = (fee: string) => (frequencies.get(key(fee)) || 0) > 1
  const countries = report.countries.map(row => {
    if (isMainland(row.name)) return { ...row, fee: costs?.coreMedical.subtotal || row.fee }
    return duplicate(row.fee) ? { ...row, fee: '待核实', feeReview: true } : row
  })
  // Independently generated summary and comparison must agree on both country and price.
  const confirmed = costs && countries.some(row => !isMainland(row.name) &&
    row.name.trim() === costs.summary.referenceCountry.trim() &&
    key(row.fee) && key(row.fee) === key(costs.summary.referenceCost))
  const costBreakdown = costs && key(costs.summary.referenceCost) && !confirmed
    ? { ...costs, summary: { ...costs.summary, referenceCost: '待核实', savingsPercent: 0, savingsText: '待核实' } }
    : costs
  return { ...report, countries, plan: { ...report.plan, totalCost, costBreakdown } }
}

const cleanEvidenceSnippet = (text: string, maxLength = 220) => {
  const normalized = String(text || '')
    .replace(/^医学摘要\s*[:：]\s*/i, '')
    .replace(/\s+/g, ' ')
    .replace(/\.\.\.$/, '')
    .trim()
  if (!normalized) return ''
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}...` : normalized
}

const isDisplayableClinicalEvidence = (text: string) => {
  const value = String(text || '').trim()
  const lower = value.toLowerCase()
  if (!value) return false
  if ([
    '医学摘要',
    '报告可见内容',
    '主要结论',
    'patient name',
    'patient id',
    'accession no',
    'no mr',
    'kementerian',
    '出生日期',
    'dob',
    'study date',
    'portaca',
  ].some((token) => lower.includes(token.toLowerCase()))) return false
  if (/^患者\s*[A-Za-z]/.test(value)) return false
  return true
}

const getDisplayClinicalEvidenceItems = (items: string[], limit = 3, maxLength = 180) => unique(items
  .map((item) => cleanEvidenceSnippet(item, maxLength))
  .filter((item) => item && isDisplayableClinicalEvidence(item)))
  .slice(0, limit)

const symptomSignalGroups: Record<string, SymptomSignalGroup> = {
  breast_cancer: {
    label: '乳腺专科/乳腺肿瘤',
    diseaseKey: 'breast_cancer',
    keywords: ['乳腺', '乳房', '左乳', '右乳', '双乳', '乳癌', '乳头', '腋窝', '乳腺肿块', '乳房肿块', '乳肿块', '钼靶', 'bi-rads', 'birads', 'her2', '雌激素', '孕激素', '内分泌治疗', '保乳'],
    inferKeywords: ['乳腺癌', '乳癌', '乳腺肿瘤', '乳房肿瘤', '左乳肿瘤', '右乳肿瘤', '乳腺肿块', '乳房肿块', '乳肿块', 'bi-rads4', 'bi-rads5', 'birads4', 'birads5', 'her2', '保乳'],
  },
  lung_cancer: {
    label: '肺部专科/肺肿瘤',
    diseaseKey: 'lung_cancer',
    keywords: ['肺', '肺部', '咳嗽', '咯血', '咳血', '血痰', '痰中带血', '咳血丝', '气短', '呼吸困难', '胸闷', '胸痛', '消瘦', '体重下降', '食欲差', '胸部ct', '肺结节', '磨玻璃', '肺癌', '靶向', '免疫治疗'],
    inferKeywords: ['肺癌', '肺部肿瘤', '肺肿瘤', '肺结节', '磨玻璃', '胸部ct', '非小细胞', '小细胞肺癌', 'egfr', 'alk', 'pd-l1', '靶向治疗', '免疫治疗'],
  },
  nasopharyngeal_cancer: {
    label: '鼻咽/头颈专科',
    diseaseKey: 'nasopharyngeal_cancer',
    keywords: ['鼻咽', '鼻咽癌', '涕血', '回吸血涕', '颈部淋巴', 'ebv', '头颈肿瘤', '鼻咽镜', '鼻塞', '耳鸣', '听力下降', '流鼻血', '鼻出血'],
    inferKeywords: ['鼻咽癌', '鼻咽肿瘤', '鼻咽镜', 'ebv', '头颈肿瘤', '颈部淋巴'],
  },
  liver_cancer: {
    label: '肝胆专科/肝肿瘤',
    diseaseKey: 'liver_cancer',
    keywords: ['肝', '肝脏', '肝癌', '甲胎', 'afp', '乙肝', '丙肝', '黄疸', '腹水', '肝占位', '肝结节', '肝胆'],
    inferKeywords: ['肝癌', '肝肿瘤', '肝脏肿瘤', '肝占位', '肝结节', '肝细胞癌', '甲胎', 'afp'],
  },
  cardiovascular_tumor: {
    label: '心血管肿瘤方向',
    diseaseKey: 'cardiovascular_tumor',
    keywords: ['心脏肿瘤', '心血管肿瘤', '心包肿瘤', '心肌肿瘤', '心脏占位', '心脏肿块', '心房黏液瘤'],
  },
  neurosurgery: {
    label: '神经外科/脑部问题',
    diseaseKey: 'neurosurgery',
    keywords: ['脑', '颅内', '脊髓', '头痛', '头晕', '癫痫', '抽搐', '偏瘫', '胶质', '胶质瘤', '神经胶质瘤', '星形细胞瘤', '垂体', '动脉瘤', '脑瘤', '脑肿瘤', '脊髓肿瘤', '下肢麻木', '肢体麻木', '行走困难', '神经功能', '神经外科'],
  },
  spine_surgery: {
    label: '脊柱外科/颈腰椎问题',
    diseaseKey: 'spine_surgery',
    keywords: ['脊柱', '腰椎', '颈椎', '背痛', '腰痛', '腿麻', '手麻', '椎间盘', '坐骨神经', '大小便障碍', '颈肩痛'],
  },
  premium_checkup: {
    label: '体检筛查/健康管理',
    diseaseKey: 'premium_checkup',
    keywords: ['体检', '筛查', '早筛', '家族史', '健康管理', '全身检查', '胃肠镜', '癌筛', '肿瘤筛查', '心脑血管筛查'],
  },
  dental: {
    label: '口腔牙科',
    diseaseKey: 'dental',
    keywords: ['牙', '牙齿', '口腔', '蛀牙', '龋', '龋齿', '牙疼', '牙痛', '牙龈', '牙周', '根管', '拔牙', '种植牙', '种植', '牙冠', '智齿', '补牙', '缺牙', '牙髓', '牙神经'],
  },
  cardiology_cardiothoracic: {
    label: '心内科/心胸外科',
    diseaseKey: 'cardiology_cardiothoracic',
    keywords: ['胸痛', '胸闷', '气短', '心悸', '心绞痛', '冠脉', '冠心病', '瓣膜', '搭桥', '心电', '心脏超声', '主动脉', '心衰', '心律失常'],
  },
  endocrinology_metabolism: {
    label: '内分泌代谢',
    diseaseKey: 'endocrinology_metabolism',
    keywords: ['糖尿病', '血糖', '糖化血红蛋白', '甲状腺', '内分泌', '代谢', '肥胖', '血脂', '尿酸', '激素', '胰岛素', '多囊', '痛风'],
  },
  dermatology: {
    label: '皮肤科/毛发问题',
    keywords: ['掉头发', '脱发', '斑秃', '头皮', '皮疹', '瘙痒', '湿疹', '痤疮', '痘痘', '皮肤', '荨麻疹', '银屑病', '白癜风'],
  },
  respiratory: {
    label: '呼吸内科/呼吸症状',
    keywords: ['咳嗽', '咳痰', '气喘', '喘息', '呼吸困难', '肺炎', '支气管', '哮喘', '发热咳嗽'],
  },
  gastroenterology: {
    label: '消化内科/胃肠问题',
    keywords: ['肚子疼', '腹痛', '胃痛', '胃疼', '腹胀', '肚子胀', '胃胀', '腹泻', '便秘', '便血', '反酸', '烧心', '恶心', '呕吐', '胃肠', '肠胃', '胃镜', '肠镜'],
  },
  ent: {
    label: '耳鼻喉科',
    keywords: ['耳鸣', '听力', '耳痛', '咽痛', '喉咙痛', '鼻塞', '流鼻血', '鼻出血', '鼻炎', '鼻窦炎', '声嘶', '声音嘶哑'],
  },
  urology: {
    label: '泌尿外科/肾脏相关问题',
    keywords: ['尿频', '尿急', '尿痛', '血尿', '前列腺', '肾结石', '输尿管结石', '肾积水', '排尿困难', '尿路感染'],
  },
  gynecology: {
    label: '妇科',
    keywords: ['月经', '痛经', '阴道', '卵巢', '子宫', '宫颈', '盆腔', '白带', '备孕', '怀孕', '不孕'],
  },
  orthopedics: {
    label: '骨科/关节问题',
    keywords: ['骨折', '关节痛', '膝盖痛', '髋关节', '肩痛', '韧带', '半月板', '骨质疏松', '骨科'],
  },
  ophthalmology: {
    label: '眼科',
    keywords: ['眼睛', '视力', '视物模糊', '眼痛', '白内障', '青光眼', '近视', '眼底', '飞蚊'],
  },
  hematology: {
    label: '血液科',
    keywords: ['贫血', '白血病', '淋巴瘤', '血小板', '白细胞', '骨髓', '凝血'],
  },
  psychiatry_sleep: {
    label: '精神心理/睡眠问题',
    keywords: ['失眠', '焦虑', '抑郁', '惊恐', '睡眠障碍', '情绪', '心理'],
  },
  infectious: {
    label: '感染科/发热问题',
    keywords: ['发热', '发烧', '感染', '炎症', '咳痰', '脓肿', '红肿热痛'],
  },
}

const getMatchedSignals = (text: string) => {
  return Object.entries(symptomSignalGroups)
    .map(([key, group]) => ({
      key,
      label: group.label,
      hits: getPositiveKeywordHits(text, group.keywords),
      diseaseKey: group.diseaseKey,
    }))
    .filter((item) => item.hits.length > 0)
    .sort((left, right) => right.hits.length - left.hits.length)
}

const getMatchedSignalLabels = (matches: SymptomSignalMatch[]) => {
  return unique(matches.map((item) => item.label))
}

const compatibleSecondarySignals: Record<string, string[]> = {
  lung_cancer: ['respiratory', 'cardiology_cardiothoracic'],
  nasopharyngeal_cancer: ['ent'],
  liver_cancer: ['gastroenterology'],
  cardiovascular_tumor: ['cardiology_cardiothoracic'],
  cardiology_cardiothoracic: ['respiratory', 'cardiovascular_tumor'],
  spine_surgery: ['orthopedics'],
  endocrinology_metabolism: ['gynecology'],
}

const getSelectedSignalKeys = (selectedKey: string) => {
  if (selectedKey === 'cardiovascular_tumor') return ['cardiovascular_tumor']
  return Object.entries(symptomSignalGroups)
    .filter(([, group]) => group.diseaseKey === selectedKey)
    .map(([key]) => key)
}

const getOtherSignalMatches = (selectedKey: string, selectedSignalKeys: string[], text: string, matchedSignals: SymptomSignalMatch[]) => {
  const compatibleSignals = compatibleSecondarySignals[selectedKey] || []
  const normalized = normalizeText(text)
  const isCancerWithMetastasisContext =
    ['breast_cancer', 'lung_cancer', 'liver_cancer', 'nasopharyngeal_cancer'].includes(selectedKey) &&
    includesAny(text, ['转移', 'metastasis', 'metastases', '高代谢', 'PET/CT', 'petct', 'pet/ct'])
  const hasExplicitEndocrineDisease = includesAny(text, [
    '糖尿病',
    '血糖',
    '糖化血红蛋白',
    '甲状腺',
    '肥胖',
    '血脂',
    '尿酸',
    '痛风',
    '多囊',
    '胰岛素',
    '代谢综合征',
    '内分泌科',
  ])
  const metastaticSiteSignalKeys = new Set(['liver_cancer', 'lung_cancer', 'orthopedics', 'respiratory'])

  return matchedSignals.filter((item) => {
    if (selectedSignalKeys.includes(item.key) || item.diseaseKey === selectedKey) return false
    if (compatibleSignals.includes(item.key)) return false
    if (isCancerWithMetastasisContext && metastaticSiteSignalKeys.has(item.key)) return false
    if (isCancerWithMetastasisContext && item.diseaseKey && metastaticSiteSignalKeys.has(item.diseaseKey)) return false
    if (
      isCancerWithMetastasisContext &&
      item.key === 'endocrinology_metabolism' &&
      (!hasExplicitEndocrineDisease || normalized.includes(normalizeText('内分泌治疗')) || normalized.includes(normalizeText('雌激素受体')) || normalized.includes(normalizeText('孕激素受体')))
    ) return false

    if (selectedKey === 'other' && item.diseaseKey) {
      const group = symptomSignalGroups[item.key]
      return getPositiveKeywordHits(text, group.inferKeywords || group.keywords).length > 0
    }

    return true
  })
}

const getDiseaseMatch = (input: ReportSubmissionInput): DiseaseMatch => {
  const direct = diseases[input.basicInfo.visitPurpose]
  const requestedKey = direct ? input.basicInfo.visitPurpose : 'other'
  const requestedDisease = direct || defaultDisease
  const complaintText = getSubmittedComplaint(input)
  const matchedSignals = getMatchedSignals(complaintText)

  if (direct) {
    const selectedSignalKeys = getSelectedSignalKeys(input.basicInfo.visitPurpose)
    const selectedSignals = selectedSignalKeys.flatMap((key) => symptomSignalGroups[key]?.keywords || [])
    const selectedEvidence = getPositiveKeywordHits(complaintText, selectedSignals.length ? selectedSignals : direct.keywords)
    const otherSignalMatches = getOtherSignalMatches(input.basicInfo.visitPurpose, selectedSignalKeys, complaintText, matchedSignals)
    const otherSignals = unique([
      ...getMatchedSignalLabels(otherSignalMatches),
    ])

    return {
      key: input.basicInfo.visitPurpose,
      disease: direct,
      requestedKey,
      requestedDisease,
      mismatch: false,
      weakMatch: false,
      possibleDirections: [],
      secondaryDirections: otherSignals,
      selectedEvidence,
      detectedSignals: matchedSignals,
    }
  }

  return {
    key: 'other',
    disease: defaultDisease,
    requestedKey,
    requestedDisease,
    mismatch: false,
    weakMatch: false,
    possibleDirections: [],
    secondaryDirections: getMatchedSignalLabels(matchedSignals),
    selectedEvidence: [],
    detectedSignals: matchedSignals,
  }
}

const getSpecialtyRules = (diseaseKey: string) => {
  const common = [
    '不要把科室标签直接当成诊断；必须说明仍需医生结合检查确认。',
    '治疗建议必须体现“先评估/确认关键问题，再决定治疗”的顺序。',
    '费用、周期和医院推荐必须围绕用户主诉，不要机械复用通用模板。',
  ]

  const rules: Record<string, string[]> = {
    dental: [
      '根据患牙和就诊目的解释可选路径。只为本次就诊的实际项目估价，区分每颗、每颌和完整方案，按实际收费范围选择计价单位。',
      '只有已缺牙或确认无法保留后才讨论替代修复，不能把种植当作牙疼的常规选择。现有牙片可帮助评估，不要求先拍片。',
    ],
    breast_cancer: [
      '乳腺肿瘤场景需围绕病理类型、分期、受体状态、HER2、Ki-67、既往治疗和保乳/全切/系统治疗决策。',
      '不要承诺手术或疗效；如果主诉只提到肿块或筛查异常，应以确诊流程和病理复核为主。',
    ],
    lung_cancer: [
      '肺癌或肺结节场景需区分结节评估、确诊分期、基因检测、手术可行性、靶向/免疫/放疗路径。',
      '咯血、呼吸困难、胸痛加重等需提示先就近急诊或专科处理。',
    ],
    liver_cancer: [
      '肝脏肿瘤场景需关注增强影像、AFP、肝功能、乙肝/丙肝、Child-Pugh、是否适合手术/消融/介入/系统治疗。',
    ],
    nasopharyngeal_cancer: [
      '鼻咽癌场景需关注鼻咽镜病理、MRI分期、EBV DNA、放化疗周期、营养和口腔管理。',
    ],
    cardiology_cardiothoracic: [
      '心血管场景需区分慢病评估、冠脉介入、瓣膜/搭桥外科和康复；急性胸痛、呼吸困难、晕厥应先就近急诊。',
      '费用和周期需按“门诊评估/介入/外科手术/康复”分层。',
    ],
    cardiovascular_tumor: [
      '心血管肿瘤需先明确肿瘤位置、良恶性可能、心功能影响和手术风险，不应直接给治疗结论。',
    ],
    neurosurgery: [
      '神经外科场景需关注MRI/CTA、病灶位置、神经功能缺损、癫痫/头痛/意识变化和手术风险；急性偏瘫、意识障碍、抽搐应先急诊。',
    ],
    spine_surgery: [
      '脊柱场景需关注MRI/CT、神经压迫、肌力、麻木范围、大小便功能；出现马尾综合征表现应先急诊。',
      '不要默认手术，需比较保守治疗、微创和开放手术适应证。',
    ],
    endocrinology_metabolism: [
      '内分泌代谢场景需关注指标趋势、用药、并发症筛查、甲状腺/糖尿病/肥胖等具体问题。',
      '如果有酮症、严重低血糖、意识异常等应提示先就近处理。',
    ],
    premium_checkup: [
      '高端体检需根据年龄、性别、家族史、症状和关注点组合项目，不要生成泛泛套餐。',
      '异常结果应明确后续专科复查路径，而不是停留在体检本身。',
    ],
    other: [
      '综合评估场景需先识别最可能的专科方向、危险信号和下一步资料清单，不要假装已明确诊断。',
      '如果存在所选科室与症状描述不一致，必须在报告前部明确提示重新确认科室，不要沿用用户所选科室硬生成治疗方案。',
    ],
  }

  return [...common, ...(rules[diseaseKey] || rules.other)]
}

const buildPersonalization = (input: ReportSubmissionInput, match: DiseaseMatch): CasePersonalization => {
  const complaint = getComplaintForReport(input, match.requestedDisease.label)
  const text = `${match.key} ${match.disease.label} ${complaint}`.toLowerCase()
  const hasUrgentSignal = !!currentSymptoms(
    [input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join('\n'),match.key,
  )
  const hasPain = includesAny(text, ['疼', '痛', 'pain'])
  const hasSurgery = includesAny(text, ['手术', '切除', '微创', '搭桥', '瓣膜', '拔除', '拔牙'])
  const oral = match.key==='dental' ? dentalVisit(complaint) : undefined
  const hasCancer = includesAny(text, ['癌', '肿瘤', '结节', '病理', '化疗', '放疗', '靶向', '免疫'])
  const hasCheckup = includesAny(text, ['体检', '筛查', '早筛', '风险'])
  const careNeedLabel = getCareNeedLabel(input.basicInfo.careNeed, input.basicInfo.careNeedOther)
  const expectedTreatmentTimeLabel = getExpectedTreatmentTimeLabel(input.basicInfo.expectedTreatmentTime)
  const consultOnly = input.basicInfo.expectedTreatmentTime === 'consult_only'
  const specialtyRules = getSpecialtyRules(match.key)
  const detectedSignals = (match.detectedSignals || []).map((item) => `${item.label}：${item.hits.slice(0, 4).join('、')}`)

  const requiredByDisease: Record<string, string[]> = {
    dental: ['口腔全景片或CBCT', '根尖片/牙周检查记录', '明确疼痛牙位、冷热刺激痛和夜间痛情况', '既往补牙/根管/拔牙/种植记录', '药物过敏史和正在使用药物'],
    breast_cancer: ['病理报告和免疫组化', '乳腺超声/钼靶/MRI', '分期检查资料', '既往手术、化疗、放疗和内分泌治疗记录'],
    lung_cancer: ['胸部CT原始影像', '病理报告', '基因检测/PD-L1结果', '分期检查资料', '既往治疗和用药记录'],
    liver_cancer: ['肝脏增强MRI/CT', 'AFP等肿瘤标志物', '肝功能和凝血功能', '乙肝/丙肝病毒学资料', '既往介入/消融/系统治疗记录'],
    nasopharyngeal_cancer: ['鼻咽镜和病理报告', '头颈部MRI', 'EBV DNA', '分期资料', '既往放化疗记录'],
    cardiology_cardiothoracic: ['心电图', '心脏超声', '冠脉CTA或造影', '心功能指标', '当前用药和既往介入/手术记录'],
    cardiovascular_tumor: ['心脏超声', '增强CT/MRI', '肿瘤位置和范围资料', '心功能评估', '既往病理或穿刺结果'],
    neurosurgery: ['头颅/脊髓MRI原始影像', 'CTA/MRA或功能影像', '神经功能评估', '发作频率和症状变化记录', '既往手术/放疗资料'],
    spine_surgery: ['脊柱MRI/CT', '疼痛和麻木范围', '肌力和反射检查', '大小便功能情况', '既往保守治疗和手术记录'],
    endocrinology_metabolism: ['近期血糖/糖化血红蛋白或相关指标趋势', '甲状腺/激素/代谢检查', '并发症筛查资料', '当前用药和剂量', '生活方式和体重变化记录'],
    premium_checkup: ['年龄、家族史和既往病史', '既往体检异常结果', '重点关注器官或疾病风险', '用药和过敏史', '是否需要胃肠镜/影像/肿瘤早筛'],
    other: ['既往检查报告', '近期影像或化验资料', '症状出现时间和变化', '既往诊断与治疗记录', '当前最想解决的问题'],
  }

  const decisionByDisease: Record<string, string[]> = {
    dental: oral?.goals ?? [],
    premium_checkup: ['根据用户关注点定制筛查项目', '异常结果的专科复查路径', '体检效率、解释质量和后续管理'],
    endocrinology_metabolism: ['明确指标异常的主因和风险等级', '评估用药调整和并发症筛查', '建立可远程追踪的慢病管理方案'],
    cardiology_cardiothoracic: ['判断是否仅需门诊评估、介入治疗或外科手术', '评估心功能和围术期风险', '制定术后/治疗后康复与复诊计划'],
    spine_surgery: ['判断神经压迫程度和是否有手术指征', '比较保守、微创和开放手术路径', '制定术后康复和复查计划'],
    neurosurgery: ['明确病灶性质和手术风险', '评估是否需要显微手术、放射外科或观察随访', '判断症状是否存在急性风险'],
    other: ['识别最优先专科方向', '排除需要急诊处理的危险信号', '形成下一步检查和专家预审路径'],
  }

  const decisionPoints = unique([
    careNeedLabel ? `回应用户就医诉求：${careNeedLabel}` : '',
    expectedTreatmentTimeLabel ? `按期望治疗时间“${expectedTreatmentTimeLabel}”调整预审节奏和出行建议` : '',
    match.mismatch ? '先重新确认就诊科室和主要问题，不建议按原选择科室直接生成治疗方案' : '',
    match.weakMatch ? `用户选择了${match.requestedDisease.label}，但主诉缺少该科室的典型关键词，需先补充诊断、检查或既往医生意见` : '',
    match.secondaryDirections?.length ? `同时排查是否合并${match.secondaryDirections.slice(0, 2).join('、')}相关问题` : '',
    ...(decisionByDisease[match.key] || []),
    hasSurgery ? '判断是否真的需要手术，以及手术前还缺哪些证据' : '',
    hasCancer ? '明确病理、分期和既往治疗后再比较治疗方案' : '',
    hasCheckup ? '把体检项目和用户实际风险点绑定，而不是使用固定套餐' : '',
  ]).slice(0, 5)

  const planPriorities = unique([
    careNeedLabel ? `围绕“${careNeedLabel}”组织诊疗路径和专家预审问题` : '',
    consultOnly ? '用户当前仅咨询方案，报告应以远程资料预审、第二意见和后续决策清单为主，不直接推动赴华排期' : '',
    expectedTreatmentTimeLabel && !consultOnly ? `按“${expectedTreatmentTimeLabel}”倒排资料补全、专家预审和出行准备` : '',
    match.mismatch ? '所选科室与症状描述不一致，先做综合分诊和危险信号排查' : '',
    hasUrgentSignal ? '急症提示会单独展示。患者现在就可以了解中国的就诊选择、医疗预算和复诊负担，说明安全出行后可做的评估和影响治疗选择的因素。' : '',
    match.weakMatch ? '结合现有描述给出中国初诊方向，说明初诊可能解决什么和哪项信息会改变下一步，不预设检查或资料门槛。' : '',
    match.secondaryDirections?.length ? `症状中还出现${match.secondaryDirections.slice(0, 2).join('、')}信号，报告需避免单一科室过度推断` : '',
    hasPain ? '说明在中国如何查找疼痛来源、可能有哪些选择和何时需要复诊' : '',
    ...decisionPoints,
  ]).slice(0, 5)

  const urgencyNote = hasUrgentSignal
    ? '用户描述中可能包含急性或进展性风险信号，报告需提示先排除急症，不能只给跨境就医安排。'
    : '当前信息未显示明确急症信号，但仍需由医生结合检查确认风险等级。'

  return {
    complaint,
    caseSummary: complaint.length > 80 ? `${complaint.slice(0, 78)}...` : complaint,
    mismatch: match.mismatch,
    weakMatch: Boolean(match.weakMatch),
    mismatchReason: match.mismatchReason,
    possibleDirections: match.possibleDirections || [],
    secondaryDirections: match.secondaryDirections || [],
    selectedEvidence: match.selectedEvidence || [],
    detectedSignals,
    reportDiseaseLabel: match.requestedKey === 'other' && match.key !== 'other' && !match.mismatch ? `${match.disease.label}方向` : match.disease.label,
    requestedDepartment: match.requestedDisease.label,
    urgentRisk: hasUrgentSignal,
    urgencyNote,
    decisionPoints,
    requiredMaterials: unique([...(oral?.materials || requiredByDisease[match.key] || requiredByDisease.other)]).slice(0, 6),
    planPriorities,
    costGuidance: '费用必须按用户可能发生的检查、治疗、材料、住院/住宿、翻译陪诊等项目拆分；如无法判断治疗强度，应写成分层区间而不是单一大包价。',
    countryGuidance: '国家对比必须围绕当前主诉和专科需求；若通用地区费用不适合该科室，应改写为按项目评估或给出更审慎的项目型费用描述。',
    specialtyRules: unique([
      ...specialtyRules,
      ...(oral?.rules ?? []),
      ...(oral?.goals ?? []),
      careNeedLabel ? `报告必须回应用户就医诉求“${careNeedLabel}”，并影响治疗目标、医院/专家匹配、费用拆分和下一步行动。` : '',
      expectedTreatmentTimeLabel ? `报告必须按期望治疗时间“${expectedTreatmentTimeLabel}”调整时间线；如果仅咨询方案，不应写成立即赴华安排。` : '',
    ]),
  }
}

const truncateForPrompt = (text: string, maxLength: number) => {
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength)}...`
}

const COST_EXCHANGE_RATE = 7.2

type MoneyRange = { min: number; max: number }
type ParsedMoney = { cny?: MoneyRange; usd?: MoneyRange }

const parsePlainNumber = (value?: string) => {
  if (!value) return undefined
  const number = Number(value.replace(/,/g, ''))
  return Number.isFinite(number) && number >= 0 ? number : undefined
}

const scaleMoney = ({ min, max }: MoneyRange, factor: number): MoneyRange => ({
  min: min * factor,
  max: max * factor,
})

const parseMoneyPair = (value?: string): ParsedMoney => {
  const text = (value || '').replace(/¥/g, '￥').replace(/[–—－]/g, '-').replace(/\s+/g, ' ')
  const cnySymbol = text.match(/[￥]\s*([\d,.]+)\s*(万)?(?:\s*(?:-|~|到|至)\s*[￥]?\s*([\d,.]+)\s*(万)?)?/i)
  const cnyText = text.match(/(?:人民币|RMB|CNY)\s*([\d,.]+)\s*(万)?(?:\s*(?:-|~|到|至)\s*([\d,.]+)\s*(万)?)?/i) ||
    text.match(/([\d,.]+)\s*(万)?\s*(?:元人民币|人民币|元|RMB|CNY)/i)
  const usdSymbol = text.match(/(?:^|[^A-Z])\$\s*([\d,.]+)\s*(万)?(?:\s*(?:-|~|到|至)\s*\$?\s*([\d,.]+)\s*(万)?)?/i)
  const usdText = text.match(/(?:USD|美元)\s*([\d,.]+)\s*(万)?(?:\s*(?:-|~|到|至)\s*([\d,.]+)\s*(万)?)?/i) ||
    text.match(/([\d,.]+)\s*(万)?\s*(?:美元|USD)/i)
  const read = (match: RegExpMatchArray | null): MoneyRange | undefined => {
    if (!match) return undefined
    const first = parsePlainNumber(match[1])
    const second = parsePlainNumber(match[3])
    if (first === undefined) return undefined
    const a = first * (match[2] || match[4] ? 10000 : 1)
    const b = second === undefined ? a : second * (match[4] || match[2] ? 10000 : 1)
    return { min: Math.min(a, b), max: Math.max(a, b) }
  }
  const cny = read(cnySymbol) ?? read(cnyText)
  if (cny) return { cny, usd: scaleMoney(cny, 1 / COST_EXCHANGE_RATE) }
  const usd = read(usdSymbol) ?? read(usdText)
  return usd ? { cny: scaleMoney(usd, COST_EXCHANGE_RATE), usd } : {}
}

const hasDentalTemplateLeak = (reportText: string, hasDentalFacts: boolean) => {
  if (hasDentalFacts) return false

  const dentalTemplateTerms = ['口腔CBCT', '深龋', '根管治疗', '保牙', '种植牙']
  if (includesAny(reportText, dentalTemplateTerms)) return true

  const mentionsDental = includesAny(reportText, ['牙科', '口腔'])
  if (!mentionsDental) return false

  const legitimateOncologyDentalSafety = includesAny(reportText, [
    '牙科风险评估',
    '口腔风险评估',
    '地舒单抗',
    '唑来膦酸',
    '双膦酸盐',
    '骨保护',
    '颌骨坏死',
  ])

  return !legitimateOncologyDentalSafety
}

const isLlmReportAlignedWithStructuredFacts = (report: GeneratedReport, context: ReportContext) => {
  const reportText = JSON.stringify(report.aning)

  if ((context.input.uploadedFiles.length || context.input.parsedFiles.length) && !context.medicalFacts.hasActionableFacts) {
    const claimsUploadFacts = includesAny(reportText, ['上传资料可识别', '上传资料提示', '已识别上传资料', '已从上传资料', '基于上传资料'])
    const acknowledgesInsufficientRecognition = includesAny(reportText, ['识别不足', '未识别', '不能据此', '无法辨认', '资料不足', '未提取到足够'])
    if (claimsUploadFacts && !acknowledgesInsufficientRecognition) return false
    if (context.diseaseKey === 'other' && includesAny(reportText, ['乳腺癌', '牙科', '口腔CBCT', '深龋', '肝转移', '骨转移', '淋巴结转移'])) return false
  }

  if (!context.medicalFacts.hasActionableFacts) return true

  const factText = [
    context.medicalFacts.summary,
    ...context.medicalFacts.evidenceHighlights,
    ...context.medicalFacts.documents.flatMap((document) => [
      document.reportType,
      ...document.diagnoses,
      ...document.findings.map((finding) => finding.text),
      ...document.indicators.map((indicator) => `${indicator.name} ${indicator.value}`),
    ]),
  ].join(' ')
  const hasBreastFacts = context.medicalFacts.diseaseSignals.includes('breast_cancer') || includesAny(factText, ['乳腺', 'breast', 'Luminal', 'carcinoma mamma', 'mammae'])
  const hasDentalFacts = context.medicalFacts.diseaseSignals.includes('dental') || includesAny(factText, ['牙', '口腔', 'CBCT', '龋', '根管'])
  const hasLungFacts = context.medicalFacts.diseaseSignals.includes('lung_cancer') || includesAny(factText, ['肺癌', '肺腺癌', 'lung', 'EGFR', 'ALK', 'PD-L1'])
  const hasLiverFacts = context.medicalFacts.diseaseSignals.includes('liver_cancer') || includesAny(factText, ['肝癌', 'HCC', 'AFP', '肝细胞癌'])
  const hasNeuroFacts = context.medicalFacts.diseaseSignals.includes('neurosurgery') || includesAny(factText, ['胶质', '脑肿瘤', 'WHO', 'IDH', 'MGMT'])
  const leaksDental = hasDentalTemplateLeak(reportText, hasDentalFacts)
  const leaksBreast = includesAny(reportText, ['乳腺癌', '乳腺', 'Luminal', 'CDK4/6']) && !hasBreastFacts
  if (leaksDental || leaksBreast) return false

  if (hasBreastFacts) {
    const keepsBreastCancer = includesAny(reportText, ['乳腺癌', '乳腺', 'breast'])
    const keepsEvidence = includesAny(reportText, ['肝脏', '骨骼', '淋巴结', '肺部', '转移', 'PET', 'ER', 'PR', 'HER2', 'Ki-67', '系统治疗','metasta','pathology','stage','lymph'])
    return keepsBreastCancer && keepsEvidence && !leaksDental
  }

  if (hasDentalFacts) {
    const keepsDental = includesAny(reportText, ['牙', '口腔', 'CBCT', '龋', '根管', '保牙', '种植', 'dental', 'tooth', 'teeth', 'gigi', 'dentário', 'зуб', 'шүд'])
    const leaksCancer = includesAny(reportText, ['乳腺癌', '肝转移', '骨转移', '淋巴结转移', '化疗', '放疗', '靶向治疗']) && !hasBreastFacts
    return keepsDental && !leaksCancer
  }

  if (hasLungFacts) {
    return includesAny(reportText, ['lung', '肺癌', '肺腺癌', '肺部', 'EGFR', 'ALK', 'PD-L1', '靶向', '分期'])
  }

  if (hasLiverFacts) {
    return includesAny(reportText, ['liver', '肝癌', '肝细胞癌', 'HCC', 'AFP', '肝功能', '介入', '消融', '系统治疗'])
  }

  if (hasNeuroFacts) {
    return includesAny(reportText, ['神经外科', '胶质', '脑', 'WHO', 'IDH', 'MGMT', '放疗', '替莫唑胺'])
  }

  return true
}

export const generateReport = async (
  input: ReportSubmissionInput,
  submissionNo: string,
  options?: FreeGenerationOptions,
): Promise<GeneratedReport> => {
  const match = getDiseaseMatch(input)
  const medicalFacts = collectMedicalFactBundle(input.parsedFiles)
  const context: ReportContext = {
    input,
    diseaseKey: match.key,
    personalization: buildPersonalization(input, match),
    documentKnowledge: getKnowledgeForFreeReport(input, match.key),
    medicalFacts,
  }
  const profile = matchProfile({ chiefComplaint: input.basicInfo.chiefComplaint, careNeed: input.basicInfo.careNeed, careNeedOther: input.basicInfo.careNeedOther, summaries: input.parsedFiles.map(f => f.summary) }, medicalFacts,
    [input.basicInfo.fullName, input.basicInfo.phone, input.basicInfo.email, input.basicInfo.dateOfBirth])
  const { personalization: patient } = context
  const generate=()=>withExpertKnowledge('free', submissionNo, match.key, profile, async () => {
    const result = await trackGenerationPhase('aning', options, () =>
      generateAning(input, submissionNo, match.disease.label, {
        specialty: match.key,
        medicalEvidence: summarizeMedicalFactBundle(medicalFacts),
        uploadStatus: medicalFacts.hasActionableFacts ? 'parsed' : input.uploadedFiles.length || input.parsedFiles.length ? 'unreadable' : 'none',
        guidance: patient.specialtyRules,
        priorities: patient.planPriorities,
        materials: patient.requiredMaterials,
        references: context.documentKnowledge.slice(0, 3).map(({ guidance, evidenceSummary }) => ({ guidance, evidenceSummary })),
        urgent: patient.urgentRisk,
        mismatch: patient.mismatch,
      }))
    if (!isLlmReportAlignedWithStructuredFacts(result, context))
      throw new Error('REPORT_FACT_MISMATCH')
    const {previewPeople,...content}=result
    const localized=await finishReport(sanitizeReportText(content),input.locale)
    if(patientLanguage(input.locale))applyTriageAdvice(localized,input.locale,input.basicInfo)
    return {...localized,previewPeople}
  })
  let entirelyFromKnowledge=false
  const result=await withReportKnowledge(input,patient.urgentRisk || patient.mismatch,generate,(stats,provider)=>{
    countKnowledge(stats)
    entirelyFromKnowledge=!provider && stats.found>0
  })
  if(entirelyFromKnowledge)result.generatedBy='knowledge'
  return result
}
