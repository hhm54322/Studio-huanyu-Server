import { declaredPlan } from './paymentGuidance.js'
import type { ProgressCallback } from './assessmentProgress.js'
import { currentSymptoms } from './currentSymptoms.js'
import { withReportKnowledge } from './reportKnowledge.js'
import { countKnowledge } from './medicalLlmProvider.js'
import { oralCancer } from './pricing/serviceTopics.js'
import { dentalVisit } from './dentalVisit.js'
import { applyTriageAdvice } from './triageAdvice.js'
import { patientLanguage } from './patientContext.js'
import { finishReport } from './reportLocale.js'
import { generateAning } from './aning.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { withExpertKnowledge } from '../expert/knowledge.js'
import { matchProfile } from '../expert/profile.js'
import { briefSpecialty, requestedSpecialty, specialtyConflict } from './briefCatalogue.js'
import { caseFacts, referralSubject, type CaseFacts } from './caseFacts.js'
import { collectMedicalFactBundle, summarizeMedicalFactBundle, type MedicalDocumentFact, type MedicalFactBundle } from './medicalFactExtractor.js'
import { getCareNeedLabel, getExpectedTreatmentTimeLabel, getPatientIntentSummary } from './patientIntent.js'
import { sanitizeReportText } from './textSanitizer.js'
import { type GeneratedReport } from './types.js'

type FreeGenerationOptions = {
  onProgress?:ProgressCallback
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
  disease: {label:string}
  mismatch: boolean
  secondaryDirections?: string[]
}

type CasePersonalization = {
  mismatch: boolean
  urgentRisk: boolean
  availableMaterials: string[]
  planPriorities: string[]
  specialtyRules: string[]
}

type ReportContext = {
  input: ReportSubmissionInput
  diseaseKey: string
  personalization: CasePersonalization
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
    .filter((item) => item.hits.length > 0 && !(item.key === 'dental' && oralCancer.test(text)))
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

const getDiseaseMatch = (input:ReportSubmissionInput, facts:CaseFacts):DiseaseMatch => {
  const complaintText = getSubmittedComplaint(input)
  const requestedKey = input.basicInfo.visitPurpose || 'other'
  const mismatch=specialtyConflict(requestedKey,complaintText,facts)
  const key=requestedSpecialty(mismatch?'other':requestedKey,complaintText,facts)
  const disease=briefSpecialty(key)!
  const subject=referralSubject(complaintText)
  const others=getOtherSignalMatches(key,getSelectedSignalKeys(key),subject,getMatchedSignals(subject))
  return {key,disease,mismatch,secondaryDirections:getMatchedSignalLabels(others)}
}

const getSpecialtyRules = (diseaseKey: string) => {
  const common = [
    '以下是专科参考方向，只选与主诉及本次阶段相关的内容。病种标签不代表诊断，备选资料有就带，不要求先检查。',
    '治疗仅在评估适用的条件下讨论，不凭专科名称猜测治疗方式。',
  ]

  const rules: Record<string, string[]> = {
    head_neck: ['按主诉区分原发部位与组织学类型，口腔癌由头颈肿瘤或口腔颌面肿瘤团队评估。结合部位说明治疗选择可能怎样影响言语、吞咽和功能恢复，常规种植牙或正畸服务不能代替肿瘤诊疗。'],
    pancreatic_cancer: ['肝胆胰外科结合影像与病理评估可切除性。术前评估、手术住院、术后恢复及后续辅助治疗分别说明。未确认可手术前保留条件，不把后续化疗当作替代手术。'],
    dental: [
      '根据患牙和就诊目的解释可选路径。只为本次就诊的实际项目估价，区分每颗、每颌和完整方案，按实际收费范围选择计价单位。',
      '只有已缺牙或确认无法保留后才讨论替代修复，不能把种植当作牙疼的常规选择。现有牙片可帮助评估，不要求先拍片。',
    ],
    breast_cancer: [
      '乳腺专科根据已有资料回答当前问题。已确诊且在比较治疗时，解释病理类型、分期、受体状态及既往治疗如何影响选择。',
      '仅有肿块或筛查异常时，说明初诊能判断什么、哪些情况需要进一步检查，不假定已有病理或需要手术。',
    ],
    lung_cancer: [
      '区分肺结节评估和肺癌确诊后的问题。按患者所问说明哪些影像特征、分期或检测结果会影响下一步。',
    ],
    liver_cancer: [
      '肝脏肿瘤场景需关注增强影像、AFP、肝功能、乙肝/丙肝、Child-Pugh、是否适合手术/消融/介入/系统治疗。',
    ],
    nasopharyngeal_cancer: [
      '鼻咽专科可说明已有病理、影像或EBV DNA结果对判断的帮助。仅在询问治疗时讨论疗程和相关支持。',
    ],
    cardiology_cardiothoracic: [
      '心血管场景需区分慢病评估、冠脉介入、瓣膜/搭桥外科和康复。',
      '仅预算本次就诊阶段，区分评估、介入、手术和康复。',
    ],
    cardiovascular_tumor: [
      '心血管肿瘤需先明确肿瘤位置、良恶性可能、心功能影响和手术风险，不应直接给治疗结论。',
    ],
    neurosurgery: [
      '神经外科场景需关注MRI/CTA、病灶位置、神经功能缺损、癫痫/头痛/意识变化和手术风险。',
    ],
    spine_surgery: [
      '脊柱场景需关注MRI/CT、神经压迫、肌力、麻木范围、大小便功能。',
      '不要默认手术，按其就医目标说明何时讨论保守治疗或手术评估。',
    ],
    endocrinology_metabolism: [
      '内分泌代谢场景需关注指标趋势、用药、并发症筛查、甲状腺/糖尿病/肥胖等具体问题。',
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
  const complaint = getComplaintForReport(input, match.disease.label)
  const text = complaint.toLowerCase()
  const hasUrgentSignal = !!currentSymptoms(
    [input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join('\n'),match.key,
  )
  const hasPain = includesAny(text, ['疼', '痛', 'pain'])
  const hasSurgery = includesAny(text, ['手术', '切除', '微创', '搭桥', '拔除', '拔牙', 'surgery', 'resection', 'bypass'])
  const oral = match.key==='dental' ? dentalVisit(complaint) : undefined
  const hasCancer = includesAny(text, ['癌', '恶性肿瘤', '化疗', '放疗', 'cancer', 'malignancy', 'chemotherapy', 'radiotherapy'])
  const hasCheckup = includesAny(text, ['体检', '筛查', '早筛', 'screening', 'checkup'])
  const careNeedLabel = input.basicInfo.careNeed === 'other' ? '' : getCareNeedLabel(input.basicInfo.careNeed)
  const expectedTreatmentTimeLabel = getExpectedTreatmentTimeLabel(input.basicInfo.expectedTreatmentTime)
  const consultOnly = input.basicInfo.expectedTreatmentTime === 'consult_only'
  const specialtyRules = getSpecialtyRules(match.key)

  const materialsByDisease: Record<string, string[]> = {
    pancreatic_cancer:['腹部增强 CT 或 MRI 原始影像','病理报告（如已有）','最近化验和既往治疗记录'],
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
    endocrinology_metabolism: ['按患者关心的指标或症状解释如何评估', '说明已有记录怎样帮助决定复查的内容'],
    cardiology_cardiothoracic: ['区分首次评估和已确定的治疗需求', '说明哪些情况影响检查选择与后续随访'],
    spine_surgery: ['说明症状、功能及影像怎样帮助判断下一步', '如询问治疗，比较选择的适用条件'],
    neurosurgery: ['按已知症状或病灶说明评估目的', '已提出治疗选择时再解释依据和风险'],
    other: ['给出与主诉相关的国内专科方向', '说明初次咨询可以解决什么，什么条件决定下一步'],
  }

  const planPriorities = unique([
    careNeedLabel ? '本次就医诉求为' + careNeedLabel : '',
    consultOnly ? '现在只咨询方案。说明能先了解的选择及后续决定条件，不安排出行。' :
      expectedTreatmentTimeLabel ? '期望就诊时间为' + expectedTreatmentTimeLabel + '，只作计划参考，不代表已有预约。' : '',
    match.secondaryDirections?.length ? '结合主诉区分相关方向，不把其他专科关键词当作并发症或新诊断。' : '',
    hasPain ? '说明本次就诊如何帮助查找疼痛来源、有哪些选择和复诊条件。' : '',
    hasSurgery ? '区分既往手术和当前所问的手术，解释判断是否需要手术的条件。' : '',
    hasCancer ? '涉及恶性疾病时，说明哪些已有结果或未知条件会改变选择，不预设确诊或分期。' : '',
    hasCheckup ? '根据用户关注的风险说明筛查选择。' : '',
    ...(decisionByDisease[match.key] || []),
  ]).slice(0, 5)

  return {
    mismatch: match.mismatch,
    urgentRisk: hasUrgentSignal,
    availableMaterials: unique(oral?.materials || materialsByDisease[match.key] || materialsByDisease.other).slice(0, 6),
    planPriorities,
    specialtyRules: unique([...specialtyRules, ...(oral?.rules ?? [])]),
  }
}

const truncateForPrompt = (text: string, maxLength: number) => {
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength)}...`
}

const hasDentalTemplateLeak = (reportText: string, hasDentalFacts: boolean) => {
  if (hasDentalFacts) return false

  const dentalTemplateTerms = ['口腔CBCT', '深龋', '根管治疗', '保牙', '种植牙']
  if (includesAny(reportText, dentalTemplateTerms)) return true

  const mentionsDental = includesAny(reportText, ['牙科', '口腔种植', '口腔正畸', '口腔全科', '口腔修复科'])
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
  const hasDentalFacts = !oralCancer.test(factText) &&
    (context.medicalFacts.diseaseSignals.includes('dental') || includesAny(factText, ['牙', '口腔', 'CBCT', '龋', '根管']))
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
  const history=caseFacts([input.basicInfo.chiefComplaint,input.basicInfo.careNeedOther].filter(Boolean).join('\n'))
  const match = getDiseaseMatch(input,history)
  const medicalFacts = collectMedicalFactBundle(input.parsedFiles)
  const context: ReportContext = {
    input,
    diseaseKey: match.key,
    personalization: buildPersonalization(input, match),
    medicalFacts,
  }
  const profile = matchProfile({ chiefComplaint: input.basicInfo.chiefComplaint, careNeed: input.basicInfo.careNeed, careNeedOther: input.basicInfo.careNeedOther, summaries: input.parsedFiles.map(f => f.summary) }, medicalFacts,
    [input.basicInfo.fullName, input.basicInfo.phone, input.basicInfo.email, input.basicInfo.dateOfBirth])
  const { personalization: patient } = context
  const generate=()=>withExpertKnowledge('free', submissionNo, match.key, profile, async () => {
    const result = await trackGenerationPhase('aning', options, () =>
      generateAning(input, submissionNo, match.disease.label, {
        specialty: match.key, history, onProgress:options?.onProgress,
        medicalEvidence: summarizeMedicalFactBundle(medicalFacts),
        uploadStatus: medicalFacts.hasActionableFacts ? 'parsed' : input.uploadedFiles.length || input.parsedFiles.length ? 'unreadable' : 'none',
        guidance: patient.specialtyRules,
        priorities: patient.planPriorities,
        materials: patient.availableMaterials,
        urgent: patient.urgentRisk,
        mismatch: patient.mismatch,
      }))
    await options?.onProgress?.('checking')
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
  // Persist only the intent to check coverage, after shared pieces are saved.
  if(declaredPlan(input.basicInfo))result.checkInsurance=true
  return result
}
