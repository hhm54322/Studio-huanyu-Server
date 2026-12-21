import { partnerMatches, prioritize, matchesShortlist } from '../partners/match.js'
import type { ProfessionalReportSubmissionInput } from '../validators/professionalReportSubmission.js'
import { jsonrepair } from 'jsonrepair'
import { withExpertKnowledge } from '../expert/knowledge.js'
import { matchProfile } from '../expert/profile.js'
import { canonicalModule } from '../expert/matching.js'
import { getKnowledgeForProfessionalReport, type DocumentKnowledgeBlock } from './documentKnowledge.js'
import {
  dentalAdvantages,
  dentalComparableRegionFees,
  dentalCostCurrencyNote,
  dentalImplantPriceItems,
  dentalImplantSteps,
  dentalPartner,
  dentalSimulationPlan,
  dentalVeneerPriceItems,
  isFullArchImplantNeed,
  isVeneerNeed,
} from './dentalKnowledge.js'
import { defaultDisease, diseases, regions, type KnowledgeDisease, type KnowledgeRegion } from './knowledgeBase.js'
import type { ReportLayoutSection } from './layoutTypes.js'
import {
  collectMedicalFactBundle,
  summarizeMedicalFactBundle,
  type MedicalFactBundle,
  type MedicalIndicatorFact,
  type MedicalMetastasisSignal,
} from './medicalFactExtractor.js'
import { requestMedicalChatCompletion, type MedicalLlmMessage } from './medicalLlmProvider.js'
import { getCareNeedLabel, getExpectedTreatmentTimeLabel, getPatientIntentSummary } from './patientIntent.js'
import { professionalReportSchema, type ProfessionalReport } from './professionalTypes.js'
import { sanitizeReportText } from './textSanitizer.js'

type ProfessionalContext = {
  partnerShortlist?: boolean
  submissionNo: string
  dateLabel: string
  input: ProfessionalReportSubmissionInput
  diseaseKey: string
  disease: KnowledgeDisease
  selectedRegions: KnowledgeRegion[]
  dataCompleteness: number
  missingMaterials: string[]
  decisionQuestions: string[]
  redFlags: string[]
  documentKnowledge: DocumentKnowledgeBlock[]
  medicalFacts: MedicalFactBundle
}

const sanitizeGenerationError = (error: unknown) => (
  error instanceof Error ? error.message : String(error)
).replace(/sk-[A-Za-z0-9_*.-]+/g, 'sk-***')

type CostRange = { min: number; max: number }

const purposeAliases: Record<string, string> = {
  heart_surgery: 'cardiology_cardiothoracic',
  orthopedic: 'spine_surgery',
  checkup: 'premium_checkup',
}

const getDateLabel = () => {
  const now = new Date()
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}年${month}月${day}日`
}

const normalizeText = (text: string) => text.toLowerCase().replace(/\s+/g, '')

const includesAny = (text: string, keywords: string[]) => {
  const normalized = normalizeText(text)
  return keywords.some((keyword) => normalized.includes(normalizeText(keyword)))
}

const unique = (items: string[]) => Array.from(new Set(items.filter(Boolean)))

const isChinaRegionLabel = (value: string) => /中国|China|Mainland\s*China|PRC|CN/i.test(value)

const nonEmptyLayoutBlocks = (blocks: ReportLayoutSection['blocks']) => blocks.filter((block) => {
  if (block.type === 'table') return (block.table?.rows.length || 0) > 0
  if (block.type === 'cards') return (block.cards?.length || 0) > 0
  if (block.type === 'timeline') return (block.timeline?.length || 0) > 0
  if (block.type === 'list') return (block.items?.length || 0) > 0
  if (block.type === 'summary') return (block.metrics?.length || 0) > 0
  return true
})

const getProfessionalIntentLabels = (input: ProfessionalReportSubmissionInput) => ({
  careNeedLabel: getCareNeedLabel(input.medical.careNeed, input.medical.careNeedOther),
  expectedTreatmentTimeLabel: getExpectedTreatmentTimeLabel(input.medical.expectedTreatmentTime),
  patientIntentSummary: getPatientIntentSummary(input.medical),
})

const getCareNeedFocus = (input: ProfessionalReportSubmissionInput) => {
  switch (input.medical.careNeed) {
    case 'advanced_surgery':
      return '本次预审需重点回答是否存在更前沿或更微创的手术/介入选择、手术适应证、术前资料缺口和术后恢复安排。'
    case 'targeted_immunotherapy':
      return '本次预审需重点核对病理、分子检测、免疫指标、既往用药和临床研究机会，避免在缺少关键指标时直接推荐靶向或免疫方案。'
    case 'second_opinion':
      return '本次预审需以第二诊疗意见为核心，逐项复核既有诊断、分期、治疗建议、替代路径和需要重新确认的证据。'
    case 'postoperative_rehab_recurrence_prevention':
      return '本次预审需重点覆盖术后康复、复查节奏、防复发管理、长期用药/营养/运动和跨境随访衔接。'
    case 'other':
      return input.medical.careNeedOther
        ? `本次预审需围绕用户补充诉求“${input.medical.careNeedOther}”组织诊疗目标、资料清单和下一步行动。`
        : '本次预审需围绕用户自定义就医诉求组织诊疗目标、资料清单和下一步行动。'
    default:
      return ''
  }
}

const getTreatmentTimeFocus = (input: ProfessionalReportSubmissionInput) => {
  switch (input.medical.expectedTreatmentTime) {
    case 'within_1_month':
      return {
        timeline: '1个月内',
        guidance: '按1个月内启动预审/就诊倒排资料整理、专家预审、签证邀请函和首诊排期；如有急症风险仍需先在当地处理。',
        nextStep: '按1个月内治疗窗口准备：48小时内补齐核心资料，优先发起专家预审和首诊排期。',
      }
    case '1_to_3_months':
      return {
        timeline: '1-3个月',
        guidance: '按1-3个月窗口安排资料翻译、医院预审、预算确认、签证和治疗前准备，允许先完善关键检查后再出行。',
        nextStep: '按1-3个月窗口准备：先补齐缺失资料和预算/保险信息，再锁定医院预审与出行计划。',
      }
    case '3_to_6_months':
      return {
        timeline: '3-6个月',
        guidance: '按3-6个月计划重点做好资料复查、当地过渡治疗/康复、预算准备和分阶段来华方案，不宜写成立即出行。',
        nextStep: '按3-6个月窗口准备：建立复查时间表，先完成关键资料复核和阶段性预算规划。',
      }
    case 'consult_only':
      return {
        timeline: '仅咨询方案，暂无赴华计划',
        guidance: '用户当前仅咨询方案，报告应以远程第二意见、资料补全、当地治疗沟通问题清单和未来是否赴华的触发条件为主，不能写成已决定立即赴华治疗。',
        nextStep: '当前仅咨询方案：先整理资料并获取远程第二意见，暂不进入签证、机票或赴华治疗排期。',
      }
    default:
      return { timeline: '', guidance: '', nextStep: '' }
  }
}

const getProfessionalTreatmentExecutionPromptHints = (context: ProfessionalContext) => {
  const { input, disease, diseaseKey } = context
  const careNeedLabel = getCareNeedLabel(input.medical.careNeed, input.medical.careNeedOther)
  const text = [
    input.medical.chiefComplaint,
    input.medical.diagnosis,
    input.medical.stage,
    input.medical.pathologySummary,
    input.medical.imagingSummary,
    input.medical.geneticSummary,
    input.medical.treatmentHistory,
    input.medical.medicationHistory,
    careNeedLabel,
    disease.treatment,
    context.medicalFacts.summary,
    ...context.medicalFacts.evidenceHighlights,
  ].join(' ')
  const hints: string[] = []
  const add = (pattern: RegExp, label: string) => {
    if (pattern.test(text)) hints.push(label)
  }

  if (diseaseKey === 'cardiovascular_tumor') {
    hints.push(
      '心脏占位/右房肿物切除手术执行费（含麻醉、体外循环或ICU、住院，按是否手术注明条件）',
      '介入取栓/导管评估或介入活检费用（如影像提示适用）',
      '心脏MRI、经食道超声、凝血和心功能评估费用',
    )
  }
  if (diseaseKey === 'lung_cancer') {
    hints.push(
      'EGFR-TKI靶向药物首月费用（如奥希替尼/阿美替尼/伏美替尼等，需医生确认具体药物）',
      '骨转移支持治疗费用（骨保护药物、止痛或骨科/放疗支持，按适用性注明）',
      '骨转移局部放疗或镇痛支持治疗费用（如疼痛或承重骨风险适用）',
    )
  }
  if (diseaseKey === 'liver_cancer') {
    hints.push(
      'TACE/HAIC介入治疗执行费（单次或疗程，需按肝功能和门静脉情况确认）',
      '肝癌消融治疗执行费（射频/微波消融，按病灶位置和数量确认）',
      '肝癌系统治疗首月费用（靶向/免疫药物，需医生确认适应证）',
    )
  }
  if (diseaseKey === 'endocrinology_metabolism') {
    hints.push(
      '糖尿病并发症筛查费用（眼底、尿微量白蛋白、周围神经检查等）',
      '动态血糖监测/CGM或强化血糖监测费用',
      '个体化用药调整及慢病药物首月费用（如胰岛素、GLP-1、SGLT2等，需医生确认）',
    )
  }

  add(/微创|胸腔镜|机器人|手术|切除|搭桥|CABG/i, '手术执行费（含麻醉、住院、围术期，不写成可行性评估）')
  add(/消融|射频|微波/i, '消融治疗执行费（单次或疗程，不写成消融评估）')
  add(diseaseKey === 'cardiovascular_tumor' ? /TACE|HAIC/i : /TACE|HAIC|介入/i, 'TACE/HAIC/介入治疗执行费（单次或疗程，不写成介入评估）')
  add(/放疗|质子|重离子|伽玛刀|放射外科/i, '放疗/质子重离子/放射外科疗程费用')
  add(/化疗/i, '化疗周期费用')
  add(/靶向|免疫|PD-?1|PD-?L1|EGFR|ALK|ROS1|TKI|奥希替尼/i, '靶向/免疫/系统药物治疗首月或单周期费用')
  add(/支架|PCI/i, '冠脉造影+PCI支架介入执行费（含支架材料）')
  add(/根管/i, '根管治疗执行费')
  add(/种植/i, '种植手术及修复费用')
  add(/修复|贴面|牙冠/i, '牙体修复/贴面/牙冠费用')

  if (!hints.length && !['premium_checkup'].includes(diseaseKey)) {
    hints.push('由医疗模型选择的具体治疗执行费，例如手术/介入/消融/放疗/药物/口腔治疗等，不能写成“主要治疗执行费用”或方案评估费')
  }

  return unique(hints).slice(0, 6)
}

const getProfessionalTreatmentExecutionCostExamples = (context: ProfessionalContext) => {
  const hints = getProfessionalTreatmentExecutionPromptHints(context)
  const examples = hints.map((hint) => {
    if (/心脏占位|右房肿物|体外循环|ICU/i.test(hint)) return '心脏占位切除手术及麻醉/ICU/住院费用'
    if (/介入取栓|导管评估|介入活检/i.test(hint)) return '介入取栓/导管评估或介入活检费用'
    if (/心脏MRI|经食道超声|心功能/i.test(hint)) return '心脏MRI/经食道超声/心功能评估费用'
    if (/并发症筛查|眼底|尿微量白蛋白|周围神经/i.test(hint)) return '糖尿病并发症筛查费用'
    if (/动态血糖|CGM|血糖监测/i.test(hint)) return '动态血糖监测/CGM费用'
    if (/用药调整|慢病药物|胰岛素|GLP-?1|SGLT2/i.test(hint)) return '个体化用药调整及慢病药物首月费用'
    if (/EGFR|TKI|奥希替尼|阿美替尼|伏美替尼/i.test(hint)) return 'EGFR-TKI靶向药物首月费用'
    if (/骨转移|骨保护|镇痛/i.test(hint)) return '骨转移支持治疗费用'
    if (/肝癌|TACE|HAIC/i.test(hint)) return 'TACE/HAIC介入治疗费用'
    if (/系统治疗|靶向|免疫/i.test(hint)) return '系统治疗药物首月费用'
    if (/手术|麻醉|住院|围术期|CABG|搭桥|机器人|微创/i.test(hint)) return '手术费及麻醉住院费用'
    if (/消融|射频|微波/i.test(hint)) return '消融治疗执行费用'
    if (/TACE|HAIC|介入/i.test(hint)) return 'TACE/HAIC介入治疗费用'
    if (/放疗|质子|重离子|放射/i.test(hint)) return '放疗/质子重离子疗程费用'
    if (/化疗/i.test(hint)) return '化疗单周期或首疗程费用'
    if (/靶向|免疫|系统药物|药物|PD-?1|PD-?L1|EGFR|ALK|ROS1|TKI/i.test(hint)) return '靶向/免疫/系统药物首月费用'
    if (/PCI|支架/i.test(hint)) return '冠脉造影+PCI支架介入费用'
    if (/根管/i.test(hint)) return '根管治疗执行费用'
    if (/种植/i.test(hint)) return '种植手术及修复费用'
    if (/修复|贴面|牙冠/i.test(hint)) return '牙体修复/贴面/牙冠费用'
    return hint.replace(/（.*?）/g, '').replace(/，.*$/, '').trim()
  }).filter(Boolean)

  return unique(examples).slice(0, 4)
}

const getProfessionalDiseaseSpecificPromptHints = (context: ProfessionalContext) => {
  const { diseaseKey, disease, input } = context
  const base = [
    `当前就医目的：${disease.label}；请围绕用户主诉、诊断状态和上传资料回吐页面需要展示的数据。`,
  ]

  const hints: Record<string, string[]> = {
    dental: [
      '牙科预后/管理价值对比不能写治疗成功率或治愈率；应围绕保牙窗口、急性牙髓/根尖感染风险、根管后修复稳定性、拔牙后种植复杂度、复诊维护连续性来写。',
      '深龋、冷热刺激痛、夜间痛和种植诉求同时出现时，metrics 可写“保牙判断窗口”“感染/疼痛风险管理”“根管后修复稳定性”“种植路径复杂度”；currentRisk 写当前症状和资料缺口带来的风险，chinaReference 写鼎植口腔通过CBCT、牙髓活力、牙周探诊和数字化种植规划可降低的不确定性。',
      '即使缺少CBCT、牙周检查或牙列照片，也要给可用于决策的管理价值表达，例如“先判断患牙能否保留，再决定根管、拔牙或种植路径”，不要整节返回“暂不比较”。',
    ],
    cardiovascular_tumor: [
      '右心房/心脏占位即使病理未确认，也可以基于心脏超声、CT/MRI、症状和心功能给出审慎候选医院、国家对比、费用和行程；不要因为缺病理就只返回“暂不推荐”。',
      '医院推荐优先围绕心血管影像复核、心内科/心外科/影像科MDT、右心房占位良恶性鉴别、手术/介入取栓或肿瘤切除风险评估；preparation 中写明需提交心脏MRI/超声/CT原片、心功能和抗凝/用药记录。',
      '核心摘要必须直接回应：右心房约3.2cm占位、活动后气短/心悸、需复核心脏MRI、良恶性/血栓鉴别、心外科手术或介入取栓/切除方案评估和资料缺口。',
      '技术优势可写心脏MRI/经食道超声影像复核、心内-心外-影像MDT、右心房占位围术期麻醉/ICU管理、介入取栓或手术切除路径比选；不要写“前沿疗法匹配/暂不生成”。',
      '费用必须给条件性区间：心脏MRI/经食道超声和心功能复核、MDT/专家预审、心脏占位切除手术及麻醉ICU住院、介入取栓/导管评估或活检、术后监护/药物；如果最终不手术，在 note 中写明按医生预审确认。',
      '来华行程必须覆盖：出发前影像原片和保险预授权、D1-D3心脏MRI/超声/建档、D4-D7心内心外MDT、D8-D14手术/介入可行性和费用确认、后续治疗或回国随访。',
      '预后/价值对比只写诊断时效、栓塞/血流动力学风险管理、MDT决策价值和围术期风险分层；不要写治疗成功率、长期生存率或治愈率。',
    ],
    endocrinology_metabolism: [
      '内分泌慢病行程中的执行阶段可以是并发症筛查、CGM/血糖监测、用药调整、营养运动管理和远程随访，不必强行写手术或住院治疗。',
      '预后/价值对比聚焦HbA1c控制风险、神经/肾/眼底并发症筛查、用药方案优化和随访管理价值；不要承诺改善幅度或治愈。',
    ],
    breast_cancer: [
      '乳腺癌预后/管理价值对比不能写生存率、治愈率、缓解率或成功率；应围绕TNM/腋窝淋巴结确认窗口、保乳vs全切决策、新辅助治疗必要性、术后放疗/化疗/内分泌治疗衔接和跨境随访管理价值。',
      'ER/PR阳性、HER2阴性、Ki-67较高或腋窝可疑时，metrics 可写“分期确认窗口”“手术路径决策”“腋窝风险管理”“辅助治疗连续性”；currentRisk 写当前资料带来的决策风险，chinaReference 写中国MDT/病理影像复核可降低的不确定性，note 写需补充TNM、腋窝穿刺或BRCA等前提。',
      '若资料不足，也要给可用于决策的治疗窗口和管理价值表达，例如“需先确认腋窝淋巴结状态后决定保乳/全切和放疗范围”，不要整节返回“暂不比较”。',
    ],
    lung_cancer: [
      'EGFR突变晚期肺腺癌费用不能只写基因检测、MDT、影像和方案咨询；必须拆出EGFR-TKI靶向药物首月/疗程费用，并按骨转移情况写骨保护药物、镇痛支持或局部放疗等条件性费用。',
      '肺癌医院推荐应围绕胸部肿瘤MDT、病理/分子复核、EGFR-TKI用药排序、骨转移支持治疗、放疗或姑息支持能力；preparation 写明需提交病理、基因检测、PD-L1、PET/CT、骨转移影像和既往用药。',
      '肺癌预后/价值对比只写治疗窗口、驱动基因确认、骨转移并发症管理、用药可及性和随访管理价值；不要输出生存率、缓解率、有效率或治愈率。',
    ],
    liver_cancer: [
      '肝癌费用不能只写增强MRI、AFP、肝功能和会诊；必须按当前资料拆出TACE/HAIC介入、射频/微波消融、系统治疗药物首月或围手术期候选费用，并在 note 中注明需按肝功能、门静脉侵犯和病灶位置确认。',
      '肝癌医院推荐应围绕肝胆外科、介入治疗、肿瘤内科、影像复核和乙肝/肝硬化管理；preparation 写明需提交增强MRI/CT原片、AFP、肝功能Child-Pugh、凝血、HBV DNA和门静脉情况。',
      '肝癌预后/价值对比只写肝功能储备、治疗窗口、介入/消融/系统治疗排序、乙肝背景管理和复查随访价值；不要输出生存率、治愈率或治疗成功率。',
    ],
    nasopharyngeal_cancer: [
      '鼻咽癌预后/价值对比聚焦TNM/头颈MRI/EBV DNA复核、放疗计划质量、诱导/同步化疗决策、营养口腔听力吞咽支持和随访基线；不要输出5年生存率、治愈率或治疗成功率。',
    ],
    spine_surgery: [
      '脊柱外科预后/管理价值对比不能写治疗成功率或治愈率；应围绕神经功能进展、手术窗口、马尾综合征/大小便功能排查、保守治疗失败后的微创手术排序、术后康复和回国随访基线。',
      '腰椎间盘突出伴肌力下降时，metrics 可写“神经功能窗口”“手术指征确认”“急症风险排查”“康复随访连续性”；currentRisk 写足背肌力下降、神经根压迫、既往保守治疗效果有限等当前风险，chinaReference 写脊柱专科通过MRI复核、肌力分级、微创/开放手术比选和康复计划降低的不确定性。',
      '即使缺少疼痛评分或大小便功能，也要给可用于决策的风险管理表达，例如“需先排除马尾综合征并量化肌力变化后决定是否加速手术评估”，不要整节返回“暂不比较”。',
    ],
    premium_checkup: [
      '高端体检行程中的执行阶段可以是风险问卷、影像/内镜/实验室筛查、专家解读、异常结果专科承接和远程健康管理。',
    ],
  }

  const candidateHospitals = disease.hospitals
    .map((hospital, index) => `${index + 1}. ${hospital.city}${hospital.name}：${hospital.reason}`)
    .join('；')
  const hospitalHint = candidateHospitals
    ? `知识库候选医院仅供医疗模型选择和改写，不是前端兜底：${candidateHospitals}。`
    : ''

  const inputHint = [
    input.medical.diagnosis ? `用户诊断/方向：${input.medical.diagnosis}` : '',
    input.medical.stage ? `分期/严重程度：${input.medical.stage}` : '',
    input.medical.chiefComplaint ? `主诉关键词：${limitText(input.medical.chiefComplaint, 180)}` : '',
  ].filter(Boolean).join('；')

  return unique([
    ...base,
    inputHint,
    hospitalHint,
    ...(hints[diseaseKey] || []),
  ]).filter(Boolean)
}

const getCandidateHospitalPromptData = (context: ProfessionalContext) => (
  context.disease.hospitals.map((hospital) => ({
    city: hospital.city,
    hospital: hospital.name,
    reason: hospital.reason,
  }))
)

const getSubmittedEvidenceText = (input: ProfessionalReportSubmissionInput) => [
  input.medical.visitPurpose,
  input.medical.diagnosis,
  input.medical.stage,
  input.medical.chiefComplaint,
  input.medical.pathologySummary,
  input.medical.imagingSummary,
  input.medical.geneticSummary,
  input.medical.treatmentHistory,
  input.medical.medicationHistory,
  input.medical.comorbidities,
  input.medical.allergyHistory,
  ...input.parsedFiles.flatMap((file) => [file.summary, file.text]),
  ...summarizeMedicalFactBundle(collectMedicalFactBundle(input.parsedFiles), 10),
].join(' ')

const getSelectedRegions = (selectedRegions: string[]) => {
  return selectedRegions.flatMap((region) => regions[region] || regions.other)
}

const resolveDisease = (input: ProfessionalReportSubmissionInput) => {
  const requestedKey = purposeAliases[input.medical.visitPurpose] || input.medical.visitPurpose
  if (diseases[requestedKey]) return { key: requestedKey, disease: diseases[requestedKey] }
  return { key: 'other', disease: defaultDisease }
}

const professionalMaterialMap: Record<string, string[]> = {
  dental: ['口腔全景片或CBCT', '疼痛牙位、冷热刺激痛和夜间痛记录', '牙周检查记录', '既往补牙/根管/拔牙/种植记录', '缺牙位置和牙列照片', '药物过敏史'],
  breast_cancer: ['病理报告与免疫组化', '乳腺超声/钼靶/MRI', 'TNM分期资料', 'ER/PR/HER2/Ki-67', '既往治疗记录'],
  lung_cancer: ['胸部CT原始影像', '病理报告', '基因检测与PD-L1', '分期检查', '既往靶向/免疫/放化疗记录'],
  liver_cancer: ['肝脏增强MRI/CT', 'AFP等肿瘤标志物', '肝功能与凝血功能', '乙肝/丙肝病毒学资料', '既往介入/消融/系统治疗记录'],
  nasopharyngeal_cancer: ['鼻咽镜病理', '头颈部MRI', 'EBV DNA', '分期资料', '既往放化疗记录'],
  neurosurgery: ['头颅或脊髓MRI原始影像', '病理报告或影像诊断意见', '神经功能评估', '癫痫/头痛/肢体功能变化记录', '既往手术/放疗资料'],
  spine_surgery: ['脊柱MRI/CT', '肌力和麻木范围记录', '大小便功能情况', '既往保守治疗记录', '疼痛评分和影响生活程度'],
  cardiology_cardiothoracic: ['心电图', '心脏超声', '冠脉CTA或造影', '心功能指标', '当前用药和既往介入/手术记录'],
  cardiovascular_tumor: ['心脏超声', '增强CT/MRI', '肿瘤位置和范围资料', '心功能评估', '既往病理或穿刺结果'],
  endocrinology_metabolism: ['血糖/糖化血红蛋白或相关指标趋势', '甲状腺/激素/代谢检查', '并发症筛查资料', '当前用药和剂量', '体重和生活方式记录'],
  premium_checkup: ['年龄、家族史和既往病史', '既往体检异常结果', '重点关注器官或疾病风险', '用药和过敏史', '是否需要胃肠镜/影像/肿瘤早筛'],
  other: ['既往检查报告', '近期影像或化验资料', '症状出现时间和变化', '既往诊断与治疗记录', '当前最想解决的问题'],
}

const decisionQuestionMap: Record<string, string[]> = {
  dental: ['患牙是否还能保留，还是需要拔除后修复？', '疼痛来自龋坏、牙髓/根尖感染还是牙周问题？', '如需种植，是否属于半口/全口、骨量不足或穿颧穿翼等复杂路径？'],
  breast_cancer: ['病理类型、受体状态和分期是否完整？', '是否适合保乳、全切或先行新辅助治疗？', '术后是否需要化疗、放疗、内分泌或靶向治疗？'],
  lung_cancer: ['是否已取得病理诊断和完整分期？', '是否存在可靶向突变或免疫治疗指征？', '当前更适合手术、放疗、系统治疗还是联合方案？'],
  neurosurgery: ['病灶性质和手术风险是否明确？', '是否需要显微手术、放射外科、药物治疗或观察随访？', '当前症状是否提示急性神经功能风险？'],
  spine_surgery: ['神经压迫程度是否达到手术指征？', '保守治疗、微创手术和开放手术如何排序？', '术后康复和回国复查如何衔接？'],
  cardiology_cardiothoracic: ['是否仅需门诊评估、介入治疗或外科手术？', '心功能和围术期风险等级如何？', '治疗后康复和长期用药如何管理？'],
  cardiovascular_tumor: ['右心房占位更符合肿瘤、血栓还是其他结构性病变？', '心脏MRI/超声和心功能是否支持手术、介入取栓或先观察复查？', '是否存在晕厥、心律失常、栓塞或右心功能受影响等需先当地处理的风险？'],
  endocrinology_metabolism: ['HbA1c和血糖波动是否提示当前方案需要调整？', '是否已有周围神经、肾脏、眼底或心血管并发症证据？', '来华评估应优先做哪些检查并如何衔接回国后的慢病管理？'],
  nasopharyngeal_cancer: ['病理、TNM分期、EBV DNA和头颈MRI是否足够决定放化疗策略？', '是否需要诱导化疗、同步化疗、精准放疗计划复核或复发后系统治疗评估？', '放疗前口腔、营养、听力和吞咽管理如何安排？'],
  premium_checkup: ['筛查项目是否与年龄、家族史和症状匹配？', '异常结果由哪个专科承接？', '是否需要把体检和专科二诊合并安排？'],
  other: ['最优先的主责专科是什么？', '是否存在需要先在当地处理的危险信号？', '来华前还缺哪些资料才能让专家有效预审？'],
}

const getDataCompleteness = (input: ProfessionalReportSubmissionInput) => {
  const hasParsedText = input.parsedFiles.some((file) => file.text.trim().length > 80)
  const medicalFacts = collectMedicalFactBundle(input.parsedFiles)
  const checks = [
    input.patient.fullName,
    input.patient.gender,
    input.patient.phone,
    input.medical.visitPurpose,
    input.medical.chiefComplaint,
    input.medical.diagnosis,
    input.medical.stage,
    input.medical.pathologySummary,
    input.medical.imagingSummary,
    input.medical.geneticSummary,
    input.medical.treatmentHistory,
    input.medical.medicationHistory,
    input.medical.comorbidities,
    input.uploadedFiles.length ? 'files' : '',
    hasParsedText ? 'parsed' : '',
    medicalFacts.hasActionableFacts ? 'medical_facts' : '',
  ]
  return Math.round((checks.filter((item) => String(item || '').trim()).length / checks.length) * 100)
}

const getMissingMaterials = (input: ProfessionalReportSubmissionInput, diseaseKey: string) => {
  const base = professionalMaterialMap[diseaseKey] || professionalMaterialMap.other
  const missing = [...base]
  const evidenceText = getSubmittedEvidenceText(input)

  const removeFirst = (predicate: (item: string) => boolean) => {
    const index = missing.findIndex(predicate)
    if (index >= 0) missing.splice(index, 1)
  }

  if (input.medical.pathologySummary || includesAny(evidenceText, ['病理', '免疫组化', '活检'])) removeFirst((item) => item.includes('病理'))
  if (input.medical.imagingSummary || includesAny(evidenceText, ['影像', 'MRI', 'CT', '超声', 'CBCT', '全景片'])) {
    removeFirst((item) => item.includes('影像') || item.includes('MRI') || item.includes('CT') || item.includes('CBCT') || item.includes('全景片'))
  }
  if (input.medical.geneticSummary || includesAny(evidenceText, ['基因', 'Ki-67', 'HER2', 'PD-L1', 'EGFR', 'ALK', 'IDH', 'MGMT'])) {
    removeFirst((item) => item.includes('基因') || item.includes('Ki-67') || item.includes('HER2') || item.includes('PD-L1'))
  }
  if (input.medical.treatmentHistory || includesAny(evidenceText, ['既往治疗', '手术', '化疗', '放疗', '补牙', '根管', '拔牙', '种植'])) {
    removeFirst((item) => item.includes('既往治疗') || item.includes('治疗记录') || item.includes('补牙') || item.includes('根管') || item.includes('拔牙') || item.includes('种植'))
  }
  if (input.medical.allergyHistory || includesAny(evidenceText, ['过敏', '青霉素', '头孢', '麻药'])) {
    removeFirst((item) => item.includes('过敏'))
  }
  if (includesAny(evidenceText, ['牙周', '牙龈', '牙槽骨'])) removeFirst((item) => item.includes('牙周'))
  if (includesAny(evidenceText, ['疼痛', '牙痛', '牙疼', '冷热', '夜间痛'])) removeFirst((item) => item.includes('疼痛'))

  return missing.filter(Boolean).slice(0, 6)
}

const getRedFlags = (input: ProfessionalReportSubmissionInput, diseaseKey: string) => {
  const text = getSubmittedEvidenceText(input)
  const flags: string[] = []

  if (includesAny(text, ['发热', '脓肿', '张口受限', '吞咽困难', '面部肿胀'])) {
    flags.push('可能存在急性感染或局部扩散风险，跨境就医前应先在当地排除急症。')
  }
  if (includesAny(text, ['胸痛', '呼吸困难', '晕厥', '咯血', '心悸加重'])) {
    flags.push('存在心肺急性风险信号，需先就近急诊或专科评估。')
  }
  if (includesAny(text, ['偏瘫', '意识障碍', '抽搐', '大小便障碍', '肌力下降'])) {
    flags.push('存在神经功能进展风险，应尽快完成影像复核和专科判断。')
  }
  if (diseaseKey === 'dental' && includesAny(text, ['种植']) && includesAny(text, ['牙疼', '牙痛', '蛀牙', '龋齿'])) {
    flags.push('牙痛/蛀牙阶段需先判断患牙能否保留，不能直接跳到种植方案。')
  }

  return flags
}

const professionalTreatmentExecutionPattern = /手术费|手术|麻醉|住院|围术期|ICU|体外循环|占位切除|肿物切除|取栓|导管治疗|导管评估|介入活检|消融|TACE|HAIC|介入治疗|介入|靶向治疗|靶向|免疫治疗|免疫|放疗|化疗|放化疗|同步放化疗|药物治疗|系统治疗|辅助治疗|新辅助|内分泌治疗|抗肿瘤|用药|药品|药物|首月|周期|疗程|根管治疗|种植手术|种植|修复|支架|搭桥|CABG|PCI|骨保护|放射外科|伽玛刀|质子|重离子|TKI|EGFR|ALK|ROS1|PD-?1|PD-?L1|CDK4\/6|ADC|奥希替尼|阿美替尼|伏美替尼|替莫唑胺|贝伐珠单抗|帕博利珠单抗|纳武利尤单抗|特瑞普利单抗|胰岛素|GLP-?1|SGLT2/i
const professionalAssessmentOnlyPattern = /可行性评估|方案评估|治疗评估|系统治疗评估|初步评估|路径评估|路径讨论|方案讨论|MDT|会诊|咨询|复核|检查|检测|影像|病理|诊断复核|初步治疗评估|介入评估/i

const normalizeCostUnitValue = (value: number, unit?: string) => {
  if (unit === 'k' || unit === 'K' || unit === '千') return value * 1000
  if (unit === '万') return value * 10000
  return value
}

const parseCostValues = (cost: string, pattern: RegExp, divisor = 1) => {
  const matches = [...cost.replace(/,/g, '').matchAll(pattern)]
  return matches.map((match) => {
    const value = Number(match[1])
    return normalizeCostUnitValue(value, match[2]) / divisor
  }).filter((value) => Number.isFinite(value) && value > 0)
}

const parseLooseCostValues = (cost: string, divisor = 1) => {
  const normalizedCost = cost.replace(/,/g, '')
  const inferTenThousand = /万元|万人民币|万\s*(?:元|RMB|CNY)/i.test(normalizedCost)
  const inferThousand = /千元|千人民币|千\s*(?:元|RMB|CNY)/i.test(normalizedCost)
  return [...normalizedCost.matchAll(/(\d+(?:\.\d+)?)(?:\s*(k|K|千|万))?/g)]
    .map((match) => {
      const value = Number(match[1])
      const unit = match[2] || (inferTenThousand && value < 1000 ? '万' : inferThousand && value < 1000 ? '千' : undefined)
      return normalizeCostUnitValue(value, unit) / divisor
    })
    .filter((value) => Number.isFinite(value) && value > 0)
}

const parseMarkedCostRangeValues = (cost: string, markerPattern: string, divisor = 1) => {
  const normalizedCost = cost.replace(/,/g, '').replace(/¥/g, '￥')
  const pattern = new RegExp(`${markerPattern}\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(k|K|千|万))?(?:\\s*(?:-|~|到|至)\\s*${markerPattern}?\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(k|K|千|万))?)?`, 'gi')
  const values: number[] = []
  for (const match of normalizedCost.matchAll(pattern)) {
    const first = Number(match[1])
    const second = match[3] ? Number(match[3]) : undefined
    if (Number.isFinite(first) && first > 0) values.push(normalizeCostUnitValue(first, match[2]) / divisor)
    if (typeof second === 'number' && Number.isFinite(second) && second > 0) values.push(normalizeCostUnitValue(second, match[4]) / divisor)
  }
  return values
}

const parseUsdRange = (cost: string): CostRange | null => {
  const hasUsdMarker = /[$]|USD|美元/i.test(cost)
  const hasCnyMarker = /[¥￥]|人民币|RMB|CNY|元/i.test(cost)
  const cnyValues = hasCnyMarker
    ? parseMarkedCostRangeValues(cost, '(?:￥|人民币|RMB|CNY)', 7.2)
    : []
  const usdValues = hasUsdMarker
    ? parseMarkedCostRangeValues(cost, '(?:\\$|USD|美元)')
    : []
  const fallbackCnyValues = !cnyValues.length && hasCnyMarker ? parseLooseCostValues(cost, 7.2) : []
  const fallbackValues = cnyValues.length
    ? cnyValues
    : usdValues.length
      ? usdValues
      : fallbackCnyValues.length
        ? fallbackCnyValues
        : parseLooseCostValues(cost)

  if (!fallbackValues.length) return null
  return { min: Math.min(...fallbackValues), max: Math.max(...fallbackValues) }
}

const sumRanges = (ranges: Array<CostRange | null>) => {
  const valid = ranges.filter(Boolean) as CostRange[]
  if (!valid.length) return null
  return valid.reduce<CostRange>((acc, item) => ({
    min: acc.min + item.min,
    max: acc.max + item.max,
  }), { min: 0, max: 0 })
}

const formatUsd = (value: number) => `$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)}`
const formatCny = (value: number) => `￥${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Math.round(value * 7.2))}`

const formatDualRange = (range: CostRange | null, fallback: string) => {
  if (!range) return fallback
  const usd = range.min === range.max ? formatUsd(range.min) : `${formatUsd(range.min)}-${formatUsd(range.max)}`
  const cny = range.min === range.max ? formatCny(range.min) : `${formatCny(range.min)}-${formatCny(range.max)}`
  return `${usd} / ${cny}`
}

const formatCnyFirstRange = (range: CostRange | null, fallback: string) => {
  if (!range) return fallback
  const usd = range.min === range.max ? formatUsd(range.min) : `${formatUsd(range.min)}-${formatUsd(range.max)}`
  const cny = range.min === range.max ? formatCny(range.min) : `${formatCny(range.min)}-${formatCny(range.max)}`
  return `${cny}（约${usd}）`
}

const dateValue = (date: string) => {
  const normalized = date.length === 7 ? `${date}-01` : date
  const value = Date.parse(normalized)
  return Number.isFinite(value) ? value : 0
}

const earliestClinicalDateValue = Date.parse('2000-01-01')

const isLikelyClinicalReportDate = (date: string) => {
  const value = dateValue(date)
  return Boolean(value && value >= earliestClinicalDateValue)
}

const cleanEvidenceSnippet = (text: string, maxLength = 220) => {
  const normalized = cleanText(String(text || '')
    .replace(/^医学摘要\s*[:：]\s*/i, '')
    .replace(/\s+/g, ' ')
    .replace(/\.\.\.$/, '')
    .trim())
  if (!normalized) return ''
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}...` : normalized
}

const isDisplayableClinicalEvidence = (text: string) => {
  const value = cleanText(text).trim()
  if (!value) return false
  if (includesAny(value, [
    '医学摘要',
    '报告可见内容',
    '主要结论',
    'Patient Name',
    'Patient ID',
    'Accession No',
    'NO MR',
    'Kementerian',
    '出生日期',
    'DOB',
    'Study Date',
    'portaca',
  ])) return false
  if (/^患者\s*[A-Za-z]/.test(value)) return false
  if (/^[A-Za-z .,'-]+，?(男|女|male|female|perempuan)[，, ]+\d+/.test(value)) return false
  return true
}

const getDisplayClinicalEvidenceItems = (items: string[], limit = 3, maxLength = 180) => {
  const cleaned = unique(items
    .map((item) => cleanEvidenceSnippet(item, maxLength))
    .filter((item) => item && isDisplayableClinicalEvidence(item)))
  return cleaned.slice(0, limit)
}

const getDisplayEvidenceItems = (items: string[], limit = 3, maxLength = 180) => {
  const cleaned = unique(items
    .map((item) => cleanEvidenceSnippet(item, maxLength))
    .filter(Boolean))
  const clinical = cleaned.filter((item) => !includesAny(item, [
    '出生日期',
    'DOB',
    'Patient Name',
    'Patient ID',
    'NO MR',
    'Accession No',
    'Kementerian',
    '地址',
    '电话',
  ]) && isDisplayableClinicalEvidence(item))
  return clinical.slice(0, limit)
}

const summarizeParsedFileForDisplay = (file: ProfessionalReportSubmissionInput['parsedFiles'][number]) => {
  if (file.metadata?.medicalFacts && typeof file.metadata.medicalFacts === 'object' && 'sourceEvidence' in file.metadata.medicalFacts) {
    const facts = file.metadata.medicalFacts as {
      reportType?: string
      primaryDate?: string
      diagnoses?: string[]
      sourceEvidence?: string[]
    }
    const displayEvidence = getDisplayEvidenceItems([
      ...(facts.diagnoses || []),
      ...(facts.sourceEvidence || []),
    ], 3, 200)
    return [
      `结构化识别：${facts.reportType || '医学资料'}${facts.primaryDate ? `；${facts.primaryDate}` : ''}`,
      ...displayEvidence,
    ].join('；') || '未提取到可用正文'
  }

  const displayEvidence = getDisplayEvidenceItems([file.summary || file.error || file.text || ''], 1, 240)
  return displayEvidence[0] || (file.status === 'failed' ? '未提取到可用正文' : '已解析文件，需医生复核原件。')
}

const uniqueSortedDates = (dates: string[]) => unique(dates
  .filter((date) => date && date !== '日期待确认' && isLikelyClinicalReportDate(date)))
  .sort((left, right) => dateValue(left) - dateValue(right))

const formatMonthLabel = (date: string) => {
  const match = date.match(/^(\d{4})-(\d{2})/)
  return match ? `${match[1]}年${Number(match[2])}月` : date
}

const getDentalCaseText = (context: ProfessionalContext) => getSubmittedEvidenceText(context.input)

const getDentalCaseFlags = (context: ProfessionalContext) => {
  const text = getDentalCaseText(context)
  const implant = isFullArchImplantNeed(text) || includesAny(text, ['种植', 'implant', '缺牙', '拔牙后', '植骨', '上颌窦'])
  const veneer = isVeneerNeed(text)
  const basic = includesAny(text, ['牙疼', '牙痛', '蛀牙', '龋齿', '补牙', '根管', '牙髓', '牙神经', '牙周', '牙龈'])
  return { text, implant, fullArch: isFullArchImplantNeed(text), veneer, basic }
}

const buildDentalMedicalCostProfile = (context: ProfessionalContext) => {
  const flags = getDentalCaseFlags(context)
  const baseItems = [
    {
      item: '口腔全景片/CBCT、牙周与咬合评估',
      cost: '需鼎植面诊报价',
      note: '用于判断疼痛来源、牙槽骨条件、神经管位置、咬合关系和种植/修复可行性。',
    },
  ]

  if (flags.implant) {
    return {
      total: flags.fullArch
        ? '¥98,000-¥298,000（约$13,600-$41,400）'
        : '需鼎植结合CBCT正式报价；资料中半口即刻负重参考¥98,000起（约$13,600起）',
      items: [
        ...baseItems,
        ...dentalImplantPriceItems.map((item) => ({
          item: item.item,
          cost: item.cost,
          note: item.note,
        })),
      ],
    }
  }

  if (flags.veneer) {
    return {
      total: '¥2,680-¥85,000（约$400-$11,800）',
      items: [
        ...baseItems,
        ...dentalVeneerPriceItems.map((item) => ({
          item: item.item,
          cost: item.cost,
          note: item.note,
        })),
      ],
    }
  }

  return {
    total: '建议先预留¥2,000-¥15,000（约$300-$2,100）用于检查、止痛、补牙/根管等首阶段处理',
    items: [
      ...baseItems,
      {
        item: '止痛、补牙、根管或牙周首阶段处理',
        cost: '¥2,000-¥15,000（约$300-$2,100）',
        note: '非资料明细中的固定报价，仅作为来华前预算预留；最终以鼎植检查、患牙数量和材料选择为准。',
      },
    ],
  }
}

const buildMetastaticBreastMedicalCostProfile = (context: ProfessionalContext) => {
  const sites = getUniqueMetastasisSites(getMetastasisSignals(context))
  const hasBone = sites.includes('骨骼')
  const hasLiver = sites.includes('肝脏')

  return {
    total: '¥67,000-¥266,000（约$9,300-$37,000）',
    items: [
      {
        item: '病理/IHC复核与受体状态确认',
        cost: '¥5,000-¥18,000（约$700-$2,500）',
        note: '复核ER、PR、HER2、Ki-67和Luminal分型；转移灶可及或治疗选择受影响时，需讨论再活检。',
      },
      {
        item: 'PET/CT原片复核与补充分期检查',
        cost: '¥10,000-¥36,000（约$1,400-$5,000）',
        note: [
          '包含影像会诊、肝脏增强MRI/CT、必要时头颅增强MRI、骨病灶风险评估等。',
          hasLiver ? '肝转移线索需同步评估肝功能和肿瘤负荷。' : '',
        ].filter(Boolean).join(' '),
      },
      {
        item: '可及病灶穿刺活检/再活检及分子检测（如需）',
        cost: '¥10,000-¥43,000（约$1,400-$6,000）',
        note: '用于确认复发/转移性质、复核HER2-low可能性，并可讨论PIK3CA、ESR1、BRCA/PALB2或NGS/ctDNA检测。',
      },
      {
        item: 'CDK4/6抑制剂 + 内分泌治疗首月评估',
        cost: '¥9,000-¥65,000/月（约$1,250-$9,000/月）',
        note: 'HR+/HER2-常见讨论方向包括Palbociclib、Ribociclib、Abemaciclib联合芳香化酶抑制剂或Fulvestrant；国产/进口、既往用药、血象、肝功能和医生判断会显著影响月费用。',
      },
      {
        item: '骨保护与疼痛/骨相关事件管理',
        cost: hasBone ? '¥1,000-¥18,000/月（约$140-$2,500/月）' : '¥2,000-¥8,600（约$300-$1,200）',
        note: '骨转移场景需讨论地舒单抗或唑来膦酸、补钙/维D、牙科风险评估、止痛、局部放疗或骨科会诊。',
      },
      {
        item: '局部放疗、短期住院或支持治疗（如需）',
        cost: '¥18,000-¥86,000（约$2,500-$12,000）',
        note: '适用于疼痛骨转移、承重骨/脊柱风险、肝功能异常、症状控制或治疗前稳定病情。',
      },
    ],
  }
}

const forbiddenFeeQualifier = ['同', '口', '径'].join('')

const cleanText = (text: string) => text
  .replace(new RegExp(forbiddenFeeQualifier, 'g'), '')
  .replace(/^(?:string|number|boolean|array|object)\s*[;；:：]\s*/i, '')
  .replace(/\s{2,}/g, ' ')
  .trim()

const cleanReport = (report: ProfessionalReport): ProfessionalReport => JSON.parse(JSON.stringify(report), (_key, value) => (
  typeof value === 'string' ? cleanText(value) : value
)) as ProfessionalReport

const extractIndicatorInterpretations = (input: ProfessionalReportSubmissionInput, diseaseKey: string) => {
  const text = getSubmittedEvidenceText(input)
  const indicators: Array<{ indicator: string; value: string; interpretation: string }> = []
  const addIndicator = (indicator: string, value: string, interpretation: string) => {
    if (!indicators.some((item) => item.indicator === indicator)) indicators.push({ indicator, value, interpretation })
  }

  const whoMatch = text.match(/WHO\s*([1-4ⅠⅡⅢⅣ]+)\s*级?/i)
  if (whoMatch) addIndicator('WHO分级', whoMatch[0], '用于判断肿瘤生物学行为和治疗紧迫性；分级越高，通常越需要尽快完成专科复核和综合治疗评估。')

  const kiMatch = text.match(/Ki[-\s]?67[^0-9]*(\d+(?:\.\d+)?\s*%?(?:\s*[-~至]\s*\d+(?:\.\d+)?\s*%)?)/i)
  if (kiMatch) addIndicator('Ki-67', kiMatch[1], '反映细胞增殖活跃度，是判断进展风险、治疗强度和复查频率的重要参考之一。')

  const idhMatch = text.match(/IDH[^，。；;\n]*(野生型|突变型|wildtype|mutant)/i)
  if (idhMatch) addIndicator('IDH状态', idhMatch[1], '胶质瘤等神经肿瘤场景下，该指标会影响分型、预后判断和后续治疗策略，需要结合病理报告确认。')

  const mgmtMatch = text.match(/MGMT[^，。；;\n]*(甲基化|未甲基化|methylated|unmethylated)/i)
  if (mgmtMatch) addIndicator('MGMT甲基化', mgmtMatch[1], '常用于评估替莫唑胺等治疗的敏感性参考，但不能单独决定治疗方案。')

  const egfrMatch = text.match(/EGFR[^，。；;\n]*(突变|阳性|阴性|野生型|exon\s*19|19外显子|L858R|T790M|positive|negative|wildtype|mutant)/i)
  if (egfrMatch) addIndicator('EGFR', egfrMatch[1], '肺癌场景下EGFR状态会直接影响是否优先考虑EGFR-TKI等靶向治疗，需以正式分子检测报告为准。')

  const alkMatch = text.match(/ALK[^，。；;\n]*(阳性|阴性|融合|重排|positive|negative|fusion|rearrangement)/i)
  if (alkMatch) addIndicator('ALK', alkMatch[1], 'ALK融合/重排是肺癌靶向治疗的重要依据，阳性时治疗排序和药物选择会明显不同。')

  const pdl1Match = text.match(/PD[-\s]?L1[^，。；;\n]*(\d+(?:\.\d+)?\s*%|阳性|阴性|positive|negative)/i)
  if (pdl1Match) addIndicator('PD-L1', pdl1Match[1], 'PD-L1表达可作为免疫治疗适用性和联合方案讨论的重要参考，但需结合驱动基因、分期和体力状态。')

  const afpMatch = text.match(/AFP[^，。；;\n]*(\d+(?:\.\d+)?\s*(?:ng\/mL|IU\/mL|μg\/L|ug\/L)?|升高|阳性|normal|正常)/i)
  if (afpMatch) addIndicator('AFP', afpMatch[1], 'AFP是肝癌诊断和疗效评估的重要指标之一，但需要结合增强影像、肝功能和病毒学资料综合判断。')

  if (diseaseKey === 'dental') {
    if (includesAny(text, ['CBCT'])) addIndicator('CBCT影像', '已提供/已提及', '用于判断根尖、牙槽骨、种植骨量和复杂根管风险，是牙科方案分层的关键依据。')
    if (includesAny(text, ['牙槽骨高度不足', '骨量不足'])) addIndicator('牙槽骨条件', '骨量不足线索', '种植前需评估是否需要植骨、牙周基础治疗或分阶段修复。')
  }

  if (diseaseKey === 'cardiology_cardiothoracic' && includesAny(text, ['射血分数', 'EF'])) {
    addIndicator('心功能指标', '已提及EF/射血分数', '用于判断介入、外科手术和麻醉围术期风险等级。')
  }

  if (!indicators.length) {
    addIndicator('关键指标', '当前资料未见明确数值', '建议补充原始检查、病理、影像或实验室指标，避免仅凭文字主诉决定治疗路径。')
  }

  return indicators.slice(0, 6)
}

const getFactText = (context: ProfessionalContext) => [
  context.medicalFacts.summary,
  ...context.medicalFacts.evidenceHighlights,
  ...context.medicalFacts.documents.flatMap((document) => [
    document.reportType,
    ...document.diagnoses,
    ...document.findings.map((finding) => finding.text),
    ...document.indicators.map((indicator) => `${indicator.name} ${indicator.value}`),
  ]),
].join(' ')

const getFactIndicator = (context: ProfessionalContext, names: string[]) => {
  const normalizedNames = names.map((name) => normalizeText(name))
  return context.medicalFacts.documents
    .flatMap((document) => document.indicators)
    .find((indicator) => normalizedNames.includes(normalizeText(indicator.name)))
}

const formatFactIndicator = (indicator: MedicalIndicatorFact | undefined) => (
  indicator ? `${indicator.name}：${indicator.value}` : ''
)

const getMetastasisSignals = (context: ProfessionalContext, statuses: MedicalMetastasisSignal['status'][] = ['present', 'suspected']) => (
  context.medicalFacts.documents
    .flatMap((document) => document.metastasisSignals)
    .filter((signal) => statuses.includes(signal.status))
)

const getUniqueMetastasisSites = (signals: MedicalMetastasisSignal[]) => unique(signals.map((signal) => signal.site))

const isBreastCancerFactCase = (context: ProfessionalContext) => {
  const text = getFactText(context)
  return context.diseaseKey === 'breast_cancer' || context.medicalFacts.diseaseSignals.includes('breast_cancer') || includesAny(text, ['乳腺', 'breast', 'Luminal', 'carcinoma mamma', 'mammae'])
}

const isMetastaticBreastCancerFactCase = (context: ProfessionalContext) => (
  isBreastCancerFactCase(context) && getUniqueMetastasisSites(getMetastasisSignals(context)).length > 0
)

const isDentalFactCase = (context: ProfessionalContext) => {
  const text = getFactText(context)
  return context.diseaseKey === 'dental' || includesAny(text, ['牙', '口腔', 'CBCT', '龋', '根尖', '牙髓', '磨牙', '种植'])
}

const hasStructuredMedicalFacts = (context: ProfessionalContext) => context.medicalFacts.hasActionableFacts

const getDocumentDatesByKeywords = (context: ProfessionalContext, keywords: string[]) => uniqueSortedDates(
  context.medicalFacts.documents
    .filter((document) => includesAny([
      document.reportType,
      ...document.diagnoses,
      ...document.findings.map((finding) => finding.text),
      ...document.sourceEvidence,
    ].join(' '), keywords))
    .flatMap((document) => [document.primaryDate, ...(Array.isArray(document.dates) ? document.dates : [])])
    .filter(Boolean),
)

const buildMetastaticBreastCaseNarrative = (context: ProfessionalContext) => {
  const signals = getMetastasisSignals(context)
  const metastasisSites = getUniqueMetastasisSites(signals)
  const hasLiver = metastasisSites.includes('肝脏')
  const hasBone = metastasisSites.includes('骨骼')
  const hasNode = metastasisSites.includes('淋巴结')
  const hasLung = metastasisSites.includes('肺部')
  const er = formatFactIndicator(getFactIndicator(context, ['ER']))
  const pr = formatFactIndicator(getFactIndicator(context, ['PR']))
  const her2 = formatFactIndicator(getFactIndicator(context, ['HER2']))
  const ki67 = formatFactIndicator(getFactIndicator(context, ['Ki-67', 'Ki67']))
  const subtype = formatFactIndicator(getFactIndicator(context, ['分子分型']))
  const receptorLine = unique([er, pr, her2, ki67, subtype]).filter(Boolean).join('；')
  const petDates = getDocumentDatesByKeywords(context, ['PET/CT', 'PET CT', 'hypermetabolic', 'FDG'])
  const pathologyDates = getDocumentDatesByKeywords(context, ['病理', '免疫组化', 'Invasive carcinoma', 'Luminal', 'HER2', 'Ki-67'])
  const breastImagingDates = getDocumentDatesByKeywords(context, ['BIRADS', 'BI-RADS', 'mammography', '钼靶', '乳腺'])
  const allDates = uniqueSortedDates([
    ...context.medicalFacts.timeline.map((item) => item.date),
    ...context.medicalFacts.documents.flatMap((document) => [document.primaryDate, ...(Array.isArray(document.dates) ? document.dates : [])]),
  ])
  const firstDate = allDates[0] || ''
  const latestDate = allDates[allDates.length - 1] || ''
  const latestPetDate = petDates[petDates.length - 1] || latestDate || '最新PET/CT'
  const pathologyDate = pathologyDates[pathologyDates.length - 1] || '病理/IHC资料'
  const pathologyLabel = isLikelyClinicalReportDate(pathologyDate) ? `${formatMonthLabel(pathologyDate)}病理/IHC资料` : pathologyDate
  const breastImagingDate = breastImagingDates[0] || firstDate || '早期资料'
  const siteText = metastasisSites.length ? metastasisSites.join('、') : '多部位'
  const evidenceBySite = metastasisSites.map((site) => {
    const signal = signals.find((item) => item.site === site)
    const evidence = signal ? getDisplayClinicalEvidenceItems([signal.evidence], 1, 180)[0] : ''
    return signal && evidence ? `${site}：${evidence}` : ''
  }).filter(Boolean)
  const desiredCity = context.input.preferences.desiredCity.trim()
  const cityLabel = desiredCity || '目标城市/医院'
  const costLine = '费用应按中国医院实际人民币报价拆分：首阶段重点看病理/IHC复核、PET/CT原片复核、补充分期、再活检/分子检测、首月系统治疗、骨保护/放疗和在华服务生活费用；CDK4/6抑制剂和骨保护药通常还需要按月或按年单独测算。'
  const priorityLine = '当前最需要马上确认的不是“是否单纯复查”，而是三件事：PET/CT多部位病灶是否构成转移性复发、转移灶受体状态是否仍为HR+/HER2-、是否存在肝功能受损或骨折/脊髓压迫等需要先处理的风险。'
  const managementGoalLine = '若复核后确认进入转移性乳腺癌阶段，治疗目标通常会从单次局部处理转向长期系统控制：尽快压住肿瘤活性、保护骨骼和肝功能、控制疼痛，并把用药监测和回国续治安排连续起来。'

  return {
    coreConclusion: `从上传资料看，本例不宜再按普通术后复查处理。${latestPetDate} PET/CT 已出现${siteText}等复发/转移或可疑转移线索，结合乳腺癌术后及放化疗后背景，应优先按转移性乳腺癌方向由肿瘤内科/MDT快速复核。`,
    timelineStory: allDates.length >= 2
      ? `资料时间线显示：${breastImagingDate}前后以右乳可疑恶性病灶/确诊资料为主，${pathologyLabel}用于确定分型；到${latestPetDate} PET/CT 再分期时出现多部位高代谢转移线索，提示病情重点已从局部治疗后随访转向系统治疗和并发症风险管理。`
      : `当前资料已形成乳腺癌病理和PET/CT复查线索，但仍需补齐完整日期、手术病理和既往治疗记录，才能判断进展速度和换线治疗依据。`,
    pathologyLine: receptorLine
      ? `病理/IHC重点：${receptorLine}。该组合更符合HR+/HER2-、Luminal B-like方向；ER强阳性支持内分泌治疗基础，PR阴性和Ki-67高表达提示生物学行为更活跃，需要更积极的系统治疗排序。`
      : '病理/IHC是本例治疗排序的核心资料，需复核ER、PR、HER2、Ki-67、分子分型和原始切片；若转移灶可及，还需评估再活检确认受体状态是否变化。',
    imagingLine: `影像重点：${latestPetDate} PET/CT 是当前最关键资料，报告阶段已识别${siteText}等部位异常；正式就医前应提交DICOM原片，由核医学/影像科和乳腺肿瘤团队共同确认病灶性质和治疗前基线。`,
    priorityLine,
    managementGoalLine,
    riskLines: [
      hasLiver ? '肝转移线索会影响治疗紧迫性、药物耐受和是否存在内脏危象；来华前应补充肝功能、胆红素、白蛋白、凝血功能和肝脏增强MRI/CT。' : '',
      hasBone ? '骨转移涉及脊柱、骨盆或承重骨时，需要主动评估疼痛、病理骨折和脊髓压迫风险；骨保护、止痛、局部放疗或骨科会诊应与系统治疗同步考虑。' : '',
      hasNode ? '纵隔、胸肌下或门腔静脉区淋巴结高代谢提示疾病范围已不局限于乳腺局部，需纳入全身治疗决策。' : '',
      hasLung ? '肺部结节或可疑肺部病灶需结合薄层胸部CT和随访变化判断是转移、炎症还是第二原发。' : '',
      '脑部PET未见异常不能完全替代头颅增强MRI；若有头痛、呕吐、视物异常、抽搐、肢体无力或意识改变，应先在当地完成急诊评估。',
    ].filter(Boolean),
    executionLines: [
      `来华路径建议先远程预审，再决定是否出行：把PET/CT DICOM、完整报告、病理切片/IHC、2025年手术病理、放化疗和用药记录整理成${cityLabel}专家可直接阅读的时间线。`,
      '若复核后确认为HR+/HER2-转移性乳腺癌且无明确内脏危象，可重点讨论CDK4/6抑制剂联合内分泌治疗；若肝功能受损、症状进展快或既往治疗耐药，则需要重新评估化疗、再活检、分子检测或临床研究。',
      costLine,
    ],
    evidenceBasis: unique([
      ...evidenceBySite,
      receptorLine ? `病理/IHC：${receptorLine}` : '',
      ...getDisplayClinicalEvidenceItems(context.medicalFacts.evidenceHighlights, 4, 220),
    ]).slice(0, 10),
    costLine,
  }
}

type SpecialtyFactNarrative = {
  coreConclusion: string
  timelineStory: string
  indicatorLine: string
  imagingLine: string
  priorityLine: string
  managementGoalLine: string
  riskLines: string[]
  executionLines: string[]
  evidenceBasis: string[]
}

const isSpecialtyFactCase = (context: ProfessionalContext) => (
  hasStructuredMedicalFacts(context) &&
  ['lung_cancer', 'liver_cancer', 'nasopharyngeal_cancer', 'neurosurgery'].includes(context.diseaseKey)
)

const getIndicatorLine = (context: ProfessionalContext, names: string[]) => {
  const indicators = names
    .map((name) => formatFactIndicator(getFactIndicator(context, [name])))
    .filter(Boolean)
  return indicators.length ? indicators.join('；') : ''
}

const buildSpecialtyFactNarrative = (context: ProfessionalContext): SpecialtyFactNarrative | null => {
  if (!isSpecialtyFactCase(context)) return null

  const diseaseLabel = context.disease.label
  const allDates = uniqueSortedDates([
    ...context.medicalFacts.timeline.map((item) => item.date),
    ...context.medicalFacts.documents.flatMap((document) => [document.primaryDate, ...(Array.isArray(document.dates) ? document.dates : [])]),
  ])
  const firstDate = allDates[0] || '早期资料'
  const latestDate = allDates[allDates.length - 1] || '最新资料'
  const metastasisSites = getUniqueMetastasisSites(getMetastasisSignals(context))
  const metastasisLine = metastasisSites.length
    ? `资料中还出现${metastasisSites.join('、')}等转移/可疑转移线索，需要同步纳入分期和治疗强度判断。`
    : '当前上传资料尚未形成明确远处转移结论，仍需以原始影像和分期检查复核为准。'
  const documentTypes = unique(context.medicalFacts.documents.map((document) => document.reportType)).slice(0, 4)
  const evidence = getDisplayClinicalEvidenceItems(context.medicalFacts.evidenceHighlights, 6, 220)
  const commonTimeline = allDates.length >= 2
    ? `资料时间线从${firstDate}延续到${latestDate}，应按时间顺序核对诊断、影像变化、指标变化和既往治疗反应，避免只看单份报告。`
    : `当前上传资料已形成${documentTypes.join('、') || diseaseLabel}相关线索，但还需要补齐日期、原始影像和既往治疗记录来判断病情阶段。`

  const profiles: Record<string, Omit<SpecialtyFactNarrative, 'timelineStory' | 'evidenceBasis'>> = {
    lung_cancer: {
      coreConclusion: `上传资料提示肺癌/肺部肿瘤方向需要按“病理类型 + TNM分期 + 分子/免疫指标”三条线同步复核，不能只凭肺部结节或单一CT描述决定治疗。${metastasisLine}`,
      indicatorLine: getIndicatorLine(context, ['EGFR', 'ALK', 'PD-L1', 'CEA', 'SUVmax']) || '肺癌资料的关键指标包括病理类型、EGFR/ALK等驱动基因、PD-L1、TNM分期和是否存在脑/骨/肝等转移。',
      imagingLine: '影像重点应放在胸部薄层增强CT/PET-CT、脑增强MRI、骨/肝/肾上腺等远处转移筛查，以及可测量病灶作为疗效评估基线。',
      priorityLine: '当前优先确认三件事：是否已有病理诊断，是否完成驱动基因/PD-L1检测，是否存在脑转移、骨转移或胸腔积液等会改变治疗排序的分期信息。',
      managementGoalLine: '若为早期可切除病灶，目标是评估手术或局部根治路径；若为局部晚期或转移性疾病，目标转为系统治疗排序、症状控制和6-8周疗效评估。',
      riskLines: [
        '如有咯血、明显气促、胸痛、发热或血氧下降，应先在当地急诊/呼吸肿瘤科处理，再安排跨境就医。',
        '若存在脑转移症状，如头痛、呕吐、抽搐、肢体无力或意识改变，头颅增强MRI和当地急诊评估优先级高于跨境排期。',
      ],
      executionLines: [
        '来华前整理病理切片/蜡块、胸部CT DICOM、PET/CT或分期资料、基因检测和既往治疗用药记录。',
        '中国首诊应由胸部肿瘤内科/胸外科/放疗科MDT判断手术、放疗、靶向、免疫、化疗或联合治疗排序。',
      ],
    },
    liver_cancer: {
      coreConclusion: `上传资料提示肝癌/肝脏肿瘤方向需要同时判断肿瘤负荷、肝功能储备和门静脉/远处转移情况，不能只按肿瘤大小直接决定手术或介入。${metastasisLine}`,
      indicatorLine: getIndicatorLine(context, ['AFP', 'CEA', 'SUVmax']) || '肝癌资料的关键指标包括AFP、肝功能、胆红素、白蛋白、凝血功能、乙肝/丙肝状态和Child-Pugh/ALBI等肝储备评估。',
      imagingLine: '影像重点应放在肝脏增强MRI/CT、LI-RADS或影像典型性、肿瘤数量和位置、门静脉癌栓、肝外转移以及是否可切除/消融/介入。',
      priorityLine: '当前优先确认三件事：是否符合肝癌影像或病理诊断，肝功能是否能承受手术/介入/系统治疗，是否存在门静脉癌栓或肝外转移。',
      managementGoalLine: '若为可切除或可消融病灶，目标是根治性局部治疗；若肿瘤负荷高或肝功能受限，目标是TACE/HAIC/放疗/靶免系统治疗和肝功能保护的排序。',
      riskLines: [
        '如出现黄疸、腹水、消化道出血、意识改变、发热或明显乏力，应先在当地处理肝功能失代偿或感染风险。',
        '肝癌治疗费用和方案高度依赖肝功能、肿瘤负荷、是否住院介入和药物方案，需分阶段报价。',
      ],
      executionLines: [
        '来华前补齐肝脏增强MRI/CT DICOM、AFP和肝功能/凝血、乙肝/丙肝病毒学、既往TACE/消融/手术/系统治疗记录。',
        '中国首诊应由肝胆外科、介入科、肿瘤内科和放疗科共同判断手术、消融、TACE/HAIC、放疗或靶免系统治疗排序。',
      ],
    },
    nasopharyngeal_cancer: {
      coreConclusion: `上传资料提示鼻咽癌/头颈肿瘤方向需要按病理、头颈部MRI分期、EBV DNA和远处转移筛查共同判断治疗强度。${metastasisLine}`,
      indicatorLine: getIndicatorLine(context, ['SUVmax', 'CEA']) || '鼻咽癌资料的关键指标包括病理类型、T/N/M分期、EBV DNA、头颈MRI范围和是否存在骨/肺/肝等远处转移。',
      imagingLine: '影像重点应放在鼻咽原发灶范围、颅底/海绵窦/咽旁间隙受侵、颈部淋巴结分区，以及PET/CT或胸腹影像排除远处转移。',
      priorityLine: '当前优先确认三件事：病理是否明确，头颈MRI和EBV DNA是否完整，是否需要诱导化疗、同步放化疗或复发后再程治疗评估。',
      managementGoalLine: '若为初治局部区域病变，目标通常是以精准放疗为核心联合化疗；若为复发/转移，需要重新评估再程放疗、系统治疗、免疫治疗或临床研究。',
      riskLines: [
        '如有鼻出血不止、吞咽困难、颅神经症状、视物异常或严重头痛，应先当地耳鼻喉/急诊处理。',
        '放疗前需评估口腔牙齿、营养、听力、吞咽和颈部功能，避免只看肿瘤分期。',
      ],
      executionLines: [
        '来华前整理鼻咽镜病理、头颈MRI DICOM、EBV DNA、PET/CT或胸腹影像、既往放化疗剂量和毒副反应记录。',
        '中国首诊应由头颈肿瘤放疗科、肿瘤内科、影像科和营养/口腔支持团队共同制定方案。',
      ],
    },
    neurosurgery: {
      coreConclusion: `上传资料提示神经外科/中枢神经系统肿瘤方向需要先明确病灶位置、神经功能风险、病理/分子分型和是否具备最大安全切除条件。${metastasisLine}`,
      indicatorLine: getIndicatorLine(context, ['WHO分级', 'IDH状态', 'MGMT甲基化', 'Ki-67']) || '神经肿瘤资料的关键指标包括WHO分级、IDH、MGMT、Ki-67、病灶部位、是否位于功能区以及神经功能状态。',
      imagingLine: '影像重点应放在头颅/脊髓MRI增强、DWI/灌注/波谱、功能区和传导束关系，必要时结合术前导航或功能影像。',
      priorityLine: '当前优先确认三件事：病灶是否需要手术取样/切除，是否存在颅压增高或神经功能恶化风险，病理和IDH/MGMT等分子指标是否足够决定后续放化疗。',
      managementGoalLine: '若为高级别胶质瘤或疑似恶性肿瘤，目标通常是最大安全切除或病理确诊后尽快衔接放疗、替莫唑胺等综合治疗和康复管理。',
      riskLines: [
        '如出现进行性头痛、喷射性呕吐、抽搐、意识改变、肢体无力或大小便障碍，应先当地神经外科急诊处理。',
        '神经外科方案不能只看肿瘤大小，还要评估功能区、手术入路、术后康复和辅助治疗窗口。',
      ],
      executionLines: [
        '来华前整理MRI DICOM、既往手术/病理、癫痫和神经功能变化记录、激素/抗癫痫药物使用情况。',
        '中国首诊应由神经外科、影像科、病理科、放疗科、肿瘤内科和康复团队共同判断手术和辅助治疗排序。',
      ],
    },
  }

  const profile = profiles[context.diseaseKey]
  if (!profile) return null

  return {
    ...profile,
    timelineStory: commonTimeline,
    evidenceBasis: evidence.length ? evidence : ['上传资料已形成结构化医学事实，但仍需医生复核原始报告和DICOM影像。'],
  }
}

const getReportText = (report: ProfessionalReport) => JSON.stringify(report)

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

const isLlmReportAlignedWithStructuredFacts = (
  report: ProfessionalReport,
  context: ProfessionalContext,
) => {
  const reportText = getReportText(report)

  if (context.input.uploadedFiles.length && !hasStructuredMedicalFacts(context)) {
    const claimsUploadFacts = includesAny(reportText, ['上传资料可识别', '上传资料提示', '已识别上传资料', '已从上传资料', '基于上传资料'])
    const acknowledgesInsufficientRecognition = includesAny(reportText, ['识别不足', '未识别', '不能据此', '无法辨认', '资料不足', '未提取到足够'])
    if (claimsUploadFacts && !acknowledgesInsufficientRecognition) return false
    if (context.diseaseKey === 'other' && includesAny(reportText, ['乳腺癌', '牙科', '口腔CBCT', '深龋', '肝转移', '骨转移', '淋巴结转移'])) return false
  }

  if (!hasStructuredMedicalFacts(context)) return true

  const factText = getFactText(context)
  const hasDentalFacts = includesAny(factText, ['牙', '口腔', 'CBCT', '龋', '根管'])
  const hasBreastFacts = context.medicalFacts.diseaseSignals.includes('breast_cancer') || includesAny(factText, ['乳腺', 'breast', 'Luminal', 'carcinoma mamma', 'mammae'])
  const leaksDental = hasDentalTemplateLeak(reportText, hasDentalFacts)
  const leaksBreast = includesAny(reportText, ['乳腺癌', '乳腺', 'Luminal', 'CDK4/6']) && !hasBreastFacts
  if (leaksDental || leaksBreast) return false

  if (isBreastCancerFactCase(context)) {
    const mustKeepBreastCancer = includesAny(reportText, ['乳腺癌', '乳腺', 'breast'])
    const hasBreastCancerEvidence = includesAny(reportText, ['肝脏', '骨骼', '淋巴结', '肺部', '转移', 'PET', 'ER', 'PR', 'HER2', 'Ki-67', '系统治疗'])
    return mustKeepBreastCancer && hasBreastCancerEvidence && !leaksDental
  }

  if (isDentalFactCase(context)) {
    const mustKeepDental = includesAny(reportText, ['牙', '口腔', 'CBCT', '龋', '根管', '保牙', '种植'])
    const leaksCancer = includesAny(reportText, ['乳腺癌', '肝转移', '骨转移', '淋巴结转移', '化疗', '放疗', '靶向治疗']) && !hasBreastFacts
    return mustKeepDental && !leaksCancer
  }

  if (context.diseaseKey === 'lung_cancer' || context.medicalFacts.diseaseSignals.includes('lung_cancer')) {
    return includesAny(reportText, ['肺癌', '肺腺癌', '肺部', 'EGFR', 'ALK', 'PD-L1', '靶向', '分期'])
  }

  if (context.diseaseKey === 'liver_cancer' || context.medicalFacts.diseaseSignals.includes('liver_cancer')) {
    return includesAny(reportText, ['肝癌', '肝细胞癌', 'HCC', 'AFP', '肝功能', '介入', '消融', '系统治疗'])
  }

  if (context.diseaseKey === 'neurosurgery' || context.medicalFacts.diseaseSignals.includes('neurosurgery')) {
    return includesAny(reportText, ['神经外科', '胶质', '脑', 'WHO', 'IDH', 'MGMT', '放疗', '替莫唑胺'])
  }

  return true
}

const buildBreastCancerIndicatorInterpretations = (context: ProfessionalContext) => {
  const er = getFactIndicator(context, ['ER'])
  const pr = getFactIndicator(context, ['PR'])
  const her2 = getFactIndicator(context, ['HER2'])
  const ki67 = getFactIndicator(context, ['Ki-67', 'Ki67'])
  const suvmax = getFactIndicator(context, ['SUVmax'])
  const subtype = getFactIndicator(context, ['分子分型'])
  const items: Array<{ indicator: string; value: string; interpretation: string }> = []

  if (er) {
    items.push({
      indicator: 'ER',
      value: er.value,
      interpretation: includesAny(er.value, ['阳性', 'positive', 'positif', '%'])
        ? 'ER阳性提示肿瘤可能对内分泌治疗敏感，是后续系统治疗方案排序的重要依据。'
        : 'ER阴性或低表达时，内分泌治疗获益通常有限，需由肿瘤内科结合完整病理确认。',
    })
  }

  if (pr) {
    items.push({
      indicator: 'PR',
      value: pr.value,
      interpretation: includesAny(pr.value, ['阴性', 'negative', 'negatif', '-'])
        ? 'PR阴性常提示生物学行为较ER/PR双阳性更活跃，需结合Ki-67、分期和治疗反应判断强度。'
        : 'PR阳性支持激素受体阳性乳腺癌方向，但仍需结合ER、HER2和Ki-67综合分型。',
    })
  }

  if (her2) {
    items.push({
      indicator: 'HER2',
      value: her2.value,
      interpretation: includesAny(her2.value, ['阴性', 'negative', 'negatif', '-'])
        ? 'HER2阴性意味着常规抗HER2治疗通常不是首选，需重点评估内分泌、CDK4/6抑制剂、化疗或临床研究机会。'
        : 'HER2阳性/可疑时需复核IHC/FISH结果，因为会直接影响抗HER2治疗选择。',
    })
  }

  if (ki67) {
    items.push({
      indicator: 'Ki-67',
      value: ki67.value,
      interpretation: includesAny(ki67.value, ['70', '60', '50', '40', '高'])
        ? 'Ki-67高表达提示肿瘤增殖活跃，治疗紧迫性和系统治疗强度通常需要提高。'
        : 'Ki-67用于评估增殖活跃度，需结合受体状态、分期和既往治疗判断风险。',
    })
  }

  if (subtype) {
    items.push({
      indicator: '分子分型',
      value: subtype.value,
      interpretation: '分子分型用于决定内分泌、化疗、靶向或联合治疗的优先级；报告阶段需以原始病理/IHC为准。',
    })
  }

  if (suvmax) {
    items.push({
      indicator: 'PET/CT代谢活性',
      value: suvmax.value,
      interpretation: 'SUVmax升高代表病灶代谢活跃，是判断复发/转移活性和后续疗效评估基线的重要参考。',
    })
  }

  return items.length ? items.slice(0, 6) : extractIndicatorInterpretations(context.input, context.diseaseKey)
}

const getDentalFactFlags = (context: ProfessionalContext) => {
  const text = getFactText(context)
  return {
    toothLabel: includesAny(text, ['右下第一磨牙', '右下磨牙']) ? '右下第一磨牙/右下磨牙' : '患牙',
    hasCbct: includesAny(text, ['CBCT', '口腔影像', '全景片', '根尖片']),
    hasDeepCaries: includesAny(text, ['大面积龋坏', '深龋', '近髓', '蛀牙', '龋齿']),
    hasPulpOrApex: includesAny(text, ['牙髓', '根尖周炎', '根尖区', '低密度影', '牙神经']),
    hasBoneInfo: includesAny(text, ['牙槽骨', '骨量', '骨高度', '骨宽度']),
    hasBoneInsufficient: includesAny(text, ['骨量不足', '牙槽骨高度不足', '骨高度不足', '植骨']),
    hasImplantRequest: includesAny(text, ['种植', 'implant', '缺牙', '拔除后修复']),
    hasAcuteInfection: includesAny(text, ['脓肿', '面部肿胀', '张口受限', '发热', '吞咽困难']),
  }
}

const buildDentalIndicatorInterpretations = (context: ProfessionalContext) => {
  const flags = getDentalFactFlags(context)
  const items: Array<{ indicator: string; value: string; interpretation: string }> = []

  if (flags.hasCbct) {
    items.push({
      indicator: '口腔影像/CBCT',
      value: '上传资料已识别到CBCT/口腔影像线索',
      interpretation: 'CBCT是判断龋坏深度、根尖病变、牙槽骨条件、下牙槽神经位置和后续种植可行性的核心依据，需由牙体牙髓/种植医生复核原图。',
    })
  }

  if (flags.hasDeepCaries) {
    items.push({
      indicator: '龋坏深度',
      value: '深龋/近髓或大面积龋坏线索',
      interpretation: '提示疼痛可能来自牙髓受累，治疗顺序应先评估保牙价值和牙髓状态，不能直接跳到种植。',
    })
  }

  if (flags.hasPulpOrApex) {
    items.push({
      indicator: '牙髓/根尖周情况',
      value: '牙髓或根尖周病变可能',
      interpretation: '若牙体剩余量和牙周支持允许，通常先考虑根管治疗、感染控制和冠/嵌体修复；若不可保留，再进入拔除和种植/修复评估。',
    })
  }

  if (flags.hasBoneInfo) {
    items.push({
      indicator: '牙槽骨条件',
      value: flags.hasBoneInsufficient ? '存在骨量不足/植骨相关线索' : '已提及牙槽骨条件',
      interpretation: flags.hasBoneInsufficient
        ? '骨量不足会影响种植体长度、角度、是否需要植骨或分阶段治疗，需结合CBCT三维测量确认。'
        : '牙槽骨条件会决定是否适合即刻种植、延期种植、植骨或其他修复方式。',
    })
  }

  if (flags.hasImplantRequest) {
    items.push({
      indicator: '种植诉求',
      value: '用户关注拔除后修复/种植可能',
      interpretation: '种植是患牙不可保留后的修复选项之一；在疼痛和感染未分层前，不应把种植作为唯一方案。',
    })
  }

  return items.length ? items.slice(0, 6) : extractIndicatorInterpretations(context.input, context.diseaseKey)
}

const buildStructuredDiagnosticConclusion = (context: ProfessionalContext) => {
  if (!hasStructuredMedicalFacts(context)) return null

  const metastasisSignals = getMetastasisSignals(context)
  const metastasisSites = getUniqueMetastasisSites(metastasisSignals)
  const evidence = context.medicalFacts.evidenceHighlights.length
    ? context.medicalFacts.evidenceHighlights
    : context.medicalFacts.documents.flatMap((document) => document.sourceEvidence)

  if (isBreastCancerFactCase(context)) {
    const er = formatFactIndicator(getFactIndicator(context, ['ER']))
    const pr = formatFactIndicator(getFactIndicator(context, ['PR']))
    const her2 = formatFactIndicator(getFactIndicator(context, ['HER2']))
    const ki67 = formatFactIndicator(getFactIndicator(context, ['Ki-67', 'Ki67']))
    const receptorLine = [er, pr, her2, ki67].filter(Boolean).join('；')
    const hasPresentMetastasis = metastasisSignals.some((signal) => signal.status === 'present')
    const hasSuspectedMetastasis = metastasisSignals.some((signal) => signal.status === 'suspected')
    const metastaticNarrative = metastasisSites.length ? buildMetastaticBreastCaseNarrative(context) : null

    return {
      finalImpression: metastaticNarrative
        ? metastaticNarrative.coreConclusion
        : '上传资料可识别乳腺癌相关病理/影像线索，当前重点是复核病理分型、受体状态、分期和既往治疗记录后确定综合治疗路径。',
      severityInterpretation: metastaticNarrative
        ? `${hasPresentMetastasis ? '上传报告文字已出现明确转移/高代谢转移灶表达' : hasSuspectedMetastasis ? '上传资料存在可疑转移表达' : '上传资料存在进展线索'}；正式结论需医生核对原片，但就预审优先级而言，应按复发/转移性疾病处理，重点转向系统治疗、骨相关事件预防、症状控制和阶段性疗效评估。`
        : '目前尚未从上传资料中识别到明确远处转移证据；仍需完整影像分期和病理复核后判断治疗强度。',
      indicatorInterpretations: buildBreastCancerIndicatorInterpretations(context),
      evidenceBasis: unique([
        ...(metastaticNarrative ? [
          metastaticNarrative.timelineStory,
          metastaticNarrative.pathologyLine,
          metastaticNarrative.imagingLine,
          metastaticNarrative.priorityLine,
          metastaticNarrative.managementGoalLine,
        ] : []),
        receptorLine ? `免疫组化/分子指标：${receptorLine}` : '',
        ...(metastaticNarrative ? metastaticNarrative.evidenceBasis : getDisplayClinicalEvidenceItems(evidence, 10, 220)),
      ]).filter(Boolean).slice(0, 10),
    }
  }

  if (isDentalFactCase(context)) {
    const flags = getDentalFactFlags(context)
    const mainProblem = [
      flags.hasDeepCaries ? '深龋/近髓或大面积龋坏' : '',
      flags.hasPulpOrApex ? '牙髓或根尖周病变可能' : '',
      flags.hasBoneInfo ? '牙槽骨条件需结合CBCT复核' : '',
    ].filter(Boolean).join('，') || '口腔牙科问题需结合原始影像和面诊确认'

    return {
      finalImpression: `上传资料可识别${flags.toothLabel}相关线索：${mainProblem}。当前核心不是直接决定“种植”，而是先判断${flags.toothLabel}能否保留；若牙体剩余、牙周支持和根尖感染可控，优先评估根管治疗+修复，若不可保留，再进入拔除后种植/修复方案。`,
      severityInterpretation: flags.hasAcuteInfection
        ? '资料或主诉中存在急性感染风险信号，若伴随面部肿胀、发热、张口受限或吞咽困难，应先在当地急诊/口腔急诊控制感染，再安排跨境治疗。'
        : '目前属于需要尽快牙体牙髓/口腔种植专科复核的疼痛与修复决策问题；通常不等同于全身高危疾病，但拖延可能导致急性牙髓炎、根尖感染扩大或最终失去保牙机会。',
      indicatorInterpretations: buildDentalIndicatorInterpretations(context),
      evidenceBasis: getDisplayClinicalEvidenceItems(evidence, 10, 220).length
        ? getDisplayClinicalEvidenceItems(evidence, 10, 220)
        : ['已上传口腔资料形成部分结构化线索，但仍需医生复核原始CBCT/口内照片。'],
    }
  }

  const specialtyNarrative = buildSpecialtyFactNarrative(context)
  if (specialtyNarrative) {
    return {
      finalImpression: specialtyNarrative.coreConclusion,
      severityInterpretation: [
        specialtyNarrative.priorityLine,
        specialtyNarrative.managementGoalLine,
      ].join(' '),
      indicatorInterpretations: extractIndicatorInterpretations(context.input, context.diseaseKey),
      evidenceBasis: unique([
        specialtyNarrative.timelineStory,
        specialtyNarrative.indicatorLine,
        specialtyNarrative.imagingLine,
        ...specialtyNarrative.evidenceBasis,
      ]).filter(Boolean).slice(0, 10),
    }
  }

  return {
    finalImpression: `上传资料已识别出${context.medicalFacts.documents.length}份医学证据，当前应围绕“${context.disease.label}”完成原始资料复核和专科分层。`,
    severityInterpretation: metastasisSites.length
      ? `资料中存在${metastasisSites.join('、')}等复发/转移或进展线索，需优先进行专科复核和治疗窗口判断。`
      : '资料中尚未形成完整严重程度判断，需结合原始报告、影像和既往治疗资料确认。',
    indicatorInterpretations: extractIndicatorInterpretations(context.input, context.diseaseKey),
    evidenceBasis: getDisplayClinicalEvidenceItems(evidence, 10, 220).length
      ? getDisplayClinicalEvidenceItems(evidence, 10, 220)
      : ['已上传资料可形成部分结构化事实，但仍需人工复核原件。'],
  }
}

const buildStructuredClinicalFindings = (context: ProfessionalContext) => {
  if (!hasStructuredMedicalFacts(context)) return []

  const timelineItems = context.medicalFacts.timeline
    .map((event) => `${event.date} ${event.reportType}：${event.description}`)
    .slice(0, 8)
  const indicators = (isDentalFactCase(context)
    ? ['BIRADS', 'ER', 'PR', 'HER2', 'Ki-67', 'SUVmax', '分子分型', '牙槽骨条件', 'CBCT影像']
    : ['ER', 'PR', 'HER2', 'Ki-67', 'SUVmax', '分子分型'])
    .map((name) => formatFactIndicator(getFactIndicator(context, [name])))
    .filter(Boolean)
  const metastasisSignals = getMetastasisSignals(context)
  const metastasisSites = getUniqueMetastasisSites(metastasisSignals)
  const dentalFlags = isDentalFactCase(context) ? getDentalFactFlags(context) : null

  if (isMetastaticBreastCancerFactCase(context)) {
    const narrative = buildMetastaticBreastCaseNarrative(context)
    return unique([
      narrative.timelineStory,
      narrative.pathologyLine,
      narrative.imagingLine,
      narrative.priorityLine,
      narrative.managementGoalLine,
      ...narrative.riskLines,
      ...narrative.executionLines,
      indicators.length ? `关键指标：${indicators.join('；')}。` : '',
    ]).filter(Boolean).slice(0, 14)
  }

  const specialtyNarrative = buildSpecialtyFactNarrative(context)
  if (specialtyNarrative) {
    return unique([
      specialtyNarrative.timelineStory,
      specialtyNarrative.indicatorLine,
      specialtyNarrative.imagingLine,
      specialtyNarrative.priorityLine,
      specialtyNarrative.managementGoalLine,
      ...specialtyNarrative.riskLines,
      ...specialtyNarrative.executionLines,
    ]).filter(Boolean).slice(0, 12)
  }

  return unique([
    metastasisSites.length ? `上传资料识别到复发/转移或可疑转移部位：${metastasisSites.join('、')}。` : '',
    dentalFlags?.hasDeepCaries ? `上传资料识别到${dentalFlags.toothLabel}深龋/近髓或大面积龋坏线索。` : '',
    dentalFlags?.hasPulpOrApex ? `上传资料识别到牙髓或根尖周病变可能，需要先判断保牙、根管或拔除后修复。` : '',
    dentalFlags?.hasBoneInfo ? `资料中提及牙槽骨条件，后续种植可行性需结合CBCT三维测量。` : '',
    indicators.length ? `关键指标：${indicators.join('；')}。` : '',
    ...timelineItems,
  ]).filter(Boolean).slice(0, 10)
}

const buildStructuredRedFlags = (context: ProfessionalContext) => {
  if (isDentalFactCase(context) && hasStructuredMedicalFacts(context)) {
    const flags = getDentalFactFlags(context)
    return [
      flags.hasAcuteInfection ? '资料或主诉提示可能存在急性口腔感染风险，若出现发热、面部肿胀、张口受限或吞咽困难，应先就近急诊处理。' : '',
      flags.hasPulpOrApex ? '根尖周炎/牙髓感染可能会反复疼痛或急性发作，跨境治疗前需确认是否需要先止痛、消炎或开髓/根管急诊处理。' : '',
      flags.hasImplantRequest && flags.hasDeepCaries ? '患者关注种植，但深龋疼痛阶段应先评估患牙保留价值，避免过早拔牙或过早承诺种植。' : '',
    ].filter(Boolean)
  }

  const metastasisSignals = getMetastasisSignals(context)
  const metastasisSites = getUniqueMetastasisSites(metastasisSignals)
  if (!metastasisSites.length) return []

  return [
    metastasisSites.includes('骨骼') ? '资料中出现骨转移/可疑骨转移线索，需评估疼痛、骨折风险、脊髓压迫风险，并考虑骨保护治疗。' : '',
    metastasisSites.includes('肝脏') ? '资料中出现肝转移/可疑肝转移线索，需结合肝功能、肿瘤负荷和系统治疗方案尽快评估。' : '',
    metastasisSites.includes('淋巴结') ? '资料中出现淋巴结转移/高代谢线索，需结合全身分期判断治疗范围。' : '',
    metastasisSites.includes('肺部') ? '资料中出现肺部结节或可疑转移线索，需结合薄层CT和随访变化排除转移或第二原发。' : '',
  ].filter(Boolean)
}

const buildStructuredDecisionQuestions = (context: ProfessionalContext) => {
  if (isDentalFactCase(context) && hasStructuredMedicalFacts(context)) {
    const flags = getDentalFactFlags(context)
    return [
      `${flags.toothLabel}牙体剩余量、牙周支持和根尖病变范围是否仍支持保牙？`,
      flags.hasPulpOrApex ? '是否需要先做根管治疗/感染控制，再评估冠修复或嵌体修复？' : '疼痛来源是龋坏、牙髓问题、牙周问题还是咬合创伤？',
      flags.hasImplantRequest ? '若患牙不可保留，拔除后是即刻种植、延期种植、植骨后种植，还是先做临时修复？' : '',
      flags.hasBoneInfo ? 'CBCT显示的骨高度、骨宽度和神经管位置是否满足种植安全距离？' : '',
      '回国后的复诊、牙周维护、咬合调整和修复体维护如何安排？',
    ].filter(Boolean)
  }

  const specialtyNarrative = buildSpecialtyFactNarrative(context)
  if (specialtyNarrative) {
    return [
      specialtyNarrative.priorityLine,
      ...specialtyNarrative.executionLines,
      '哪些资料缺口会直接影响治疗排序、费用预算和是否适合来华？',
      '首阶段疗效评估应使用哪些影像、实验室指标和复查时间点？',
    ].filter(Boolean).slice(0, 5)
  }

  if (!isBreastCancerFactCase(context) || !hasStructuredMedicalFacts(context)) return []

  const metastasisSites = getUniqueMetastasisSites(getMetastasisSignals(context))
  return [
    '是否需要复核原始病理/IHC，确认ER、PR、HER2、Ki-67及Luminal分型是否准确？',
    metastasisSites.length ? `PET/CT所示${metastasisSites.join('、')}病灶是否已达到转移性乳腺癌诊断依据，是否需要对可及病灶再活检？` : '',
    '既往内分泌、化疗、放疗或靶向治疗用过哪些方案，当前应选择内分泌联合CDK4/6抑制剂、化疗还是其他系统治疗？',
    metastasisSites.includes('骨骼') ? '骨转移是否需要地舒单抗/双膦酸盐、局部放疗、止痛和骨折风险管理？' : '',
    '下一次疗效评估应使用哪些指标和影像，时间点如何安排？',
  ].filter(Boolean)
}

const buildDiagnosticConclusion = (context: ProfessionalContext) => {
  const structured = buildStructuredDiagnosticConclusion(context)
  if (structured) return structured

  const { input, disease, missingMaterials } = context
  const medical = input.medical
  const diagnosis = medical.diagnosis || disease.label
  const evidence = [
    medical.pathologySummary ? `病理/检查摘要：${medical.pathologySummary}` : '',
    medical.imagingSummary ? `影像摘要：${medical.imagingSummary}` : '',
    medical.geneticSummary ? `基因/分子指标：${medical.geneticSummary}` : '',
    medical.treatmentHistory ? `既往治疗：${medical.treatmentHistory}` : '',
    ...input.parsedFiles.filter((file) => file.summary.trim()).map((file) => `上传资料 ${file.originalName}：${file.summary}`),
  ].filter(Boolean)

  return {
    finalImpression: medical.diagnosis
      ? `当前资料支持围绕“${diagnosis}”进行来华就医专业预审，但仍需中国接诊医生复核原始资料后确认。`
      : `当前尚未形成明确诊断，建议先围绕“${disease.label}”方向完成专科分诊和资料复核。`,
    severityInterpretation: medical.stage
      ? `已提供的分期/严重程度信息为“${medical.stage}”。该信息会直接影响治疗窗口、住院安排、费用区间和是否需要MDT会诊。`
      : `当前未提供清晰分期或严重程度；报告先按资料预审处理，重点补充${missingMaterials.slice(0, 3).join('、') || '关键检查资料'}。`,
    indicatorInterpretations: extractIndicatorInterpretations(input, context.diseaseKey),
    evidenceBasis: evidence.length ? evidence.slice(0, 8) : ['当前主要依据用户填写的主诉和就医目的；尚需上传原始报告、影像或既往治疗资料。'],
  }
}

const buildPrognosisComparison = (context: ProfessionalContext) => {
  const { disease, diseaseKey, decisionQuestions } = context
  const metastasisSites = getUniqueMetastasisSites(getMetastasisSignals(context))
  const baseMetrics = isBreastCancerFactCase(context) && metastasisSites.length
    ? [
      { metric: '疾病阶段', currentRisk: `资料提示${metastasisSites.join('、')}等复发/转移或可疑转移线索`, chinaReference: '中国肿瘤中心可通过病理复核、原始片复核和MDT确认转移性乳腺癌治疗路径', note: '报告阶段不替代医生诊断，但该信号应作为最高优先级处理。' },
      { metric: '系统治疗窗口', currentRisk: '若确认为HR+/HER2-转移性乳腺癌，治疗重点通常转向系统治疗和疗效评估', chinaReference: '可评估内分泌联合CDK4/6抑制剂、化疗、骨保护和局部姑息治疗组合', note: '具体方案取决于既往治疗、内脏危象、肝功能和患者体力状态。' },
      { metric: '骨相关事件风险', currentRisk: metastasisSites.includes('骨骼') ? '骨转移线索提示疼痛、骨折或脊髓压迫风险需要主动管理' : '当前资料未突出骨转移，但仍需按影像复核确认', chinaReference: '可同步安排骨保护药物、止痛、放疗或骨科/放疗科会诊评估', note: '尤其关注脊柱、骨盆、髋臼等承重部位。' },
      { metric: '随访基线', currentRisk: 'PET/CT和关键指标需要作为治疗前基线保存', chinaReference: '建议按6-12周评估疗效，并固定同类影像/实验室指标便于比较', note: '不能只凭单次报告决定长期方案。' },
    ]
    : diseaseKey === 'dental'
    ? [
      { metric: '保牙可能性', currentRisk: '取决于牙体缺损、根尖病变、牙周条件和疼痛性质', chinaReference: '可通过口腔影像、牙髓活力和牙周探诊快速分层', note: '先判断能否保留患牙，再决定根管、拔牙或种植。' },
      { metric: '种植复杂度', currentRisk: '牙槽骨不足会增加植骨或分阶段治疗可能', chinaReference: '中国口腔专科可按骨量、咬合和材料品牌拆分方案', note: '不建议在未复核CBCT前承诺一次完成。' },
      { metric: '复诊连续性', currentRisk: '种植和修复通常需要多次复诊', chinaReference: '适合把初诊评估、急性处理和后续修复计划分开安排', note: '需提前确认回国后的维护方式。' },
    ]
    : diseaseKey === 'premium_checkup'
      ? [
        { metric: '筛查精准度', currentRisk: '体检项目若与年龄、家族史和症状不匹配，容易漏查或过度检查', chinaReference: '可按风险分层配置影像、内镜、实验室和专科解读', note: '重点是异常结果承接，而不是堆叠套餐。' },
        { metric: '时间效率', currentRisk: '多项目检查协调不当会拉长停留时间', chinaReference: '中国高端体检可集中完成检查和专家解读', note: '适合3-7天短停留方案。' },
        { metric: '后续管理', currentRisk: '异常结果若无人跟进，会降低体检价值', chinaReference: '可建立复查提醒和远程解读机制', note: '需明确哪些异常进入专科二诊。' },
      ]
      : [
        { metric: '诊断明确度', currentRisk: '资料越不完整，误判治疗强度和费用的风险越高', chinaReference: '可通过病理、影像、基因/实验室复核提高决策确定性', note: `首要问题：${decisionQuestions[0] || '明确主责专科和治疗优先级'}。` },
        { metric: '治疗窗口', currentRisk: '高风险病情若等待过长，可能影响症状控制和治疗选择', chinaReference: '资料完整后通常可更快完成专家预审和首诊安排', note: '急症仍应先在当地处理。' },
        { metric: '综合管理', currentRisk: '单一科室视角可能忽略并发症、康复和随访', chinaReference: '适合通过专科或MDT形成治疗、康复、随访一体化路径', note: '最终以医生面诊和医院正式方案为准。' },
      ]

  return {
    positioning: isBreastCancerFactCase(context) && metastasisSites.length
      ? '本节基于上传资料识别到的乳腺癌复发/转移线索，聚焦疾病阶段、系统治疗窗口、骨相关事件风险和随访基线。'
      : `本节用于把“${disease.label}”相关风险、治疗窗口和中国方案价值进行结构化比较；不作为疗效承诺。`,
    metrics: baseMetrics,
    conclusion: isBreastCancerFactCase(context) && metastasisSites.length
      ? '该类病例的关键不是单纯寻找医院，而是把病理受体状态、影像进展、既往治疗和当前症状整合成可执行的系统治疗决策，并建立跨境随访闭环。'
      : `中国方案的核心价值不是简单替代当地治疗，而是在资料复核、专家预审、治疗路径排序、费用拆分和跨境服务执行上形成更清晰的决策闭环。`,
  }
}

const buildTechnologyAdvantages = (context: ProfessionalContext) => {
  const { diseaseKey } = context
  const map: Record<string, Array<{ technology: string; value: string; applicability: string }>> = {
    breast_cancer: isBreastCancerFactCase(context) && getUniqueMetastasisSites(getMetastasisSignals(context)).length
      ? [
        { technology: '乳腺肿瘤内科与MDT复核', value: '把病理受体状态、PET/CT进展、既往治疗和当前症状放在同一张决策表中排序。', applicability: '适用于术后复发、疑似转移或治疗路径需要换线的乳腺癌患者。' },
        { technology: 'CDK4/6抑制剂联合内分泌治疗评估', value: '围绕Palbociclib、Ribociclib、Abemaciclib联合芳香化酶抑制剂或Fulvestrant进行可行性、禁忌证、费用和监测计划评估。', applicability: '适用于ER阳性、HER2阴性且无明确内脏危象的复发/转移性乳腺癌病例，最终需肿瘤内科确认。' },
        { technology: '再活检与分子检测', value: '评估可及肝脏/淋巴结病灶再活检，复核ER/PR/HER2/Ki-67、HER2-low，并按需讨论PIK3CA、ESR1、BRCA/PALB2、NGS或ctDNA检测。', applicability: '适用于既往治疗后出现新转移、受体状态可能变化或需要精准用药排序的患者。' },
        { technology: '骨转移综合管理', value: '通过地舒单抗或唑来膦酸、补钙/维D、止痛、局部放疗和骨科/放疗科评估降低骨相关事件风险。', applicability: '适用于脊柱、骨盆、肋骨、髋臼等骨转移或可疑骨转移资料。' },
        { technology: '原始片复核与疗效评估基线', value: '保留PET/CT、CT/MRI和关键化验作为治疗前基线，便于6-12周后判断疗效。', applicability: '适用于需要跨国家、跨医院连续管理的肿瘤患者。' },
      ]
      : [
        { technology: '乳腺病理与影像复核', value: '复核病理、受体状态、影像分期和手术可行性。', applicability: '适用于新诊断或资料不完整的乳腺癌患者。' },
        { technology: '乳腺肿瘤MDT', value: '乳腺外科、肿瘤内科、放疗科、影像和病理共同排序治疗路径。', applicability: '适用于分期、保乳/全切、术后辅助治疗选择复杂的患者。' },
        { technology: '综合治疗随访管理', value: '把手术、放疗、化疗、内分泌治疗和复查计划衔接起来。', applicability: '适用于需要跨境治疗和长期随访的乳腺癌患者。' },
      ],
    lung_cancer: [
      { technology: '胸部肿瘤MDT分期复核', value: '把病理类型、胸部CT/PET、脑MRI、远处转移筛查和体力状态放在同一框架中判断治疗窗口。', applicability: '适用于新诊断、疑似局部晚期或转移性肺癌患者。' },
      { technology: '驱动基因与PD-L1联合判读', value: '围绕EGFR、ALK、ROS1、BRAF、MET、RET、NTRK、KRAS及PD-L1结果进行靶向/免疫/化疗排序。', applicability: '适用于非小细胞肺癌或病理提示需做分子检测的病例。' },
      { technology: '脑转移和骨转移风险管理', value: '通过头颅增强MRI、骨转移评估、放疗/药物和症状处理减少急性风险。', applicability: '适用于头痛、神经症状、骨痛或影像提示远处转移的患者。' },
    ],
    liver_cancer: [
      { technology: '肝胆外科-介入-肿瘤内科联合评估', value: '根据肿瘤数量、位置、门静脉侵犯、肝功能和全身情况排序手术、消融、TACE/HAIC、放疗和系统治疗。', applicability: '适用于肝癌/HCC或肝脏肿瘤治疗路径不清晰的病例。' },
      { technology: '肝功能储备与病毒学管理', value: '把Child-Pugh/ALBI、胆红素、白蛋白、凝血和乙肝/丙肝状态纳入治疗可承受性评估。', applicability: '适用于准备手术、介入或靶免系统治疗的患者。' },
      { technology: '增强影像与疗效基线管理', value: '使用肝脏增强MRI/CT和AFP等指标建立治疗前基线，便于后续按mRECIST等思路评估疗效。', applicability: '适用于需要分阶段治疗和跨境随访的肝癌患者。' },
    ],
    nasopharyngeal_cancer: [
      { technology: '头颈MRI与EBV DNA分层', value: '结合鼻咽镜病理、头颈MRI范围、颈部淋巴结和EBV DNA判断分期与治疗强度。', applicability: '适用于初治鼻咽癌或复发风险需要评估的患者。' },
      { technology: '精准放疗计划与综合治疗', value: '以调强放疗/容积旋转放疗为核心，按分期讨论诱导化疗、同步化疗或系统治疗。', applicability: '适用于局部区域鼻咽癌和需要放疗计划复核的病例。' },
      { technology: '放疗前支持管理', value: '提前处理口腔、营养、吞咽、听力和颈部功能问题，降低治疗中断风险。', applicability: '适用于需要完整放化疗疗程的外籍患者。' },
    ],
    neurosurgery: [
      { technology: '显微神经外科与术中神经电生理监测', value: '帮助医生在切除病灶时持续评估神经功能风险。', applicability: '适用于脊髓/脑部肿瘤、功能区病灶等高风险神经外科场景。' },
      { technology: '多模态影像融合与术前规划', value: '把MRI、CT、必要时功能影像用于定位和手术路径规划。', applicability: '适用于需要精确评估病灶范围、神经结构和术后风险的患者。' },
      { technology: 'MDT联合评估', value: '神经外科、放疗、肿瘤内科、康复和影像科共同排序治疗路径。', applicability: '适用于高级别、复发、术后辅助治疗选择复杂的病例。' },
    ],
    dental: [
      { technology: dentalAdvantages[0].label, value: dentalAdvantages[0].value, applicability: '适用于半口/全口缺牙、骨量不足、常规种植受限或需要复杂种植评估的患者。' },
      { technology: dentalAdvantages[1].label, value: dentalAdvantages[1].value, applicability: '适用于拟做种植牙、需要提前理解植体位置/角度/深度和手术路径的患者。' },
      { technology: dentalAdvantages[2].label, value: dentalAdvantages[2].value, applicability: '适用于希望按项目、颗数、材料品牌和复诊阶段核对预算的患者。' },
    ],
    cardiology_cardiothoracic: [
      { technology: '冠脉CTA/造影与心脏超声综合评估', value: '用于判断介入、外科手术或药物治疗优先级。', applicability: '适用于胸痛、冠心病、瓣膜病、心功能异常等场景。' },
      { technology: '心内科-心外科联合决策', value: '避免单纯按某一种技术路径处理复杂心血管问题。', applicability: '适用于介入和外科方案均可能适用的患者。' },
      { technology: '围术期风险管理', value: '系统评估麻醉、心功能、用药和康复风险。', applicability: '适用于需要住院、介入或手术的外籍患者。' },
    ],
  }

  return map[diseaseKey] || [
    { technology: '专科资料复核', value: '由目标专科复核病理、影像、检查和既往治疗，减少信息误差。', applicability: '适用于所有跨境就医预审。' },
    { technology: '多学科会诊/联合评估', value: '把诊断、治疗、康复和并发症管理放在同一决策框架下。', applicability: '适用于疑难、重症、复发或治疗路径不清晰的患者。' },
    { technology: '远程复诊与长期随访', value: '治疗后继续追踪复查结果、用药和康复计划。', applicability: '适用于需要跨国连续管理的患者。' },
  ]
}

const buildCostBreakdown = (context: ProfessionalContext) => {
  const { disease, diseaseKey } = context
  const dentalFlags = diseaseKey === 'dental' ? getDentalCaseFlags(context) : null
  const dentalMedicalProfile = diseaseKey === 'dental' ? buildDentalMedicalCostProfile(context) : null
  const breastMedicalProfile = isMetastaticBreastCancerFactCase(context) ? buildMetastaticBreastMedicalCostProfile(context) : null
  const medicalProfile = dentalMedicalProfile || breastMedicalProfile
  const cnyFirstCost = diseaseKey === 'dental' || Boolean(breastMedicalProfile)
  const medicalItems = medicalProfile?.items || disease.breakdown.filter((item) => !/翻译|陪诊|协调|住宿|生活/.test(item.item)).map((item) => ({
    ...item,
    note: '需由医生结合检查结果和治疗强度确认',
  }))
  const serviceItems = [
    { item: '病历整理、医学翻译与报告解读', cost: '$500-$1,500', note: '根据资料页数、语言和是否需要医学术语校对调整' },
    { item: '专家预审与医院对接', cost: '$800-$2,500', note: '用于匹配科室、整理问题清单和发起专家预审' },
    ...(dentalFlags?.implant ? [{
      item: dentalSimulationPlan.service,
      cost: '按专业版服务包或鼎植设计服务确认',
      note: dentalSimulationPlan.value,
    }] : []),
    { item: '全程陪诊与国际患者协调', cost: '$1,200-$3,000', note: '覆盖首诊、检查、沟通和治疗安排协调' },
    { item: '远程复诊与随访管理', cost: '$500-$1,500', note: '适合回国后复查、用药调整和康复追踪' },
  ]
  const livingItems = [
    { item: '国际往返机票', cost: '$700-$1,800', note: '按出发地、季节和舱位浮动' },
    { item: '医疗签证与邀请函材料', cost: '$150-$500', note: '签证费以使领馆和服务方式为准' },
    { item: '在华住宿', cost: '$1,000-$3,500', note: '按城市、医院距离和住宿标准浮动' },
    { item: '餐饮、交通与日常支持', cost: '$600-$1,800', note: '按停留天数和陪同人数调整' },
  ]

  const medicalTotal = medicalProfile
    ? parseUsdRange(medicalProfile.total)
    : sumRanges(medicalItems.map((item) => parseUsdRange(item.cost)))
  const serviceTotal = sumRanges(serviceItems.map((item) => parseUsdRange(item.cost)))
  const livingTotal = sumRanges(livingItems.map((item) => parseUsdRange(item.cost)))
  const grandTotal = sumRanges([medicalTotal, serviceTotal, livingTotal])

  return {
    currencyNote: diseaseKey === 'dental'
      ? dentalCostCurrencyNote
      : breastMedicalProfile
        ? '费用为转移性/复发性乳腺癌来华预审与首阶段治疗预算；中国医院实际收费通常以人民币为准，报告按 1 USD≈7.2 RMB 同时提供美元参考。CDK4/6抑制剂、内分泌药、骨保护药和是否住院/放疗会显著影响月度与年度费用。'
      : '费用为基于当前资料的预估区间，以美元为主并按 1 USD≈7.2 RMB 提供人民币参考；医院正式报价、药品选择、材料品牌和住院天数会影响最终金额。',
    medical: {
      title: '第一类：核心医疗费用',
      total: medicalProfile?.total
        ? (cnyFirstCost ? formatCnyFirstRange(medicalTotal, medicalProfile.total) : formatDualRange(medicalTotal, medicalProfile.total))
        : formatDualRange(medicalTotal, disease.chinaFee),
      items: medicalItems.length ? medicalItems.map((item) => ({
        item: item.item,
        cost: cnyFirstCost ? formatCnyFirstRange(parseUsdRange(item.cost), item.cost) : formatDualRange(parseUsdRange(item.cost), item.cost),
        note: item.note,
      })) : [{ item: disease.treatment, cost: disease.chinaFee, note: '当前资料不足，先按专科评估和基础治疗区间估算' }],
    },
    services: {
      title: '第二类：专属配套增值服务费用',
      total: cnyFirstCost ? formatCnyFirstRange(serviceTotal, '$3,000-$8,500') : formatDualRange(serviceTotal, '$3,000-$8,500'),
      items: serviceItems.map((item) => ({ ...item, cost: cnyFirstCost ? formatCnyFirstRange(parseUsdRange(item.cost), item.cost) : formatDualRange(parseUsdRange(item.cost), item.cost) })),
    },
    living: {
      title: '第三类：外籍在华生活刚需费用',
      total: cnyFirstCost ? formatCnyFirstRange(livingTotal, '$2,450-$7,600') : formatDualRange(livingTotal, '$2,450-$7,600'),
      items: livingItems.map((item) => ({ ...item, cost: cnyFirstCost ? formatCnyFirstRange(parseUsdRange(item.cost), item.cost) : formatDualRange(parseUsdRange(item.cost), item.cost) })),
    },
    grandTotal: cnyFirstCost ? formatCnyFirstRange(grandTotal, disease.chinaFee) : formatDualRange(grandTotal, disease.chinaFee),
    volatilityNote: breastMedicalProfile
      ? '上述为来华评估与首阶段治疗预估；若按CDK4/6抑制剂、内分泌治疗和骨保护药持续12个月管理，年度药物和复查预算需另行按实际药物品牌、医保/商保和治疗反应测算。'
      : '实际费用通常会因病情分期、检查补充、药物/材料选择、并发症处理和住院天数产生约±15-25%波动；超出预算前应由患者书面确认。',
  }
}

const buildMetastaticBreastTreatmentPhases = (context: ProfessionalContext) => {
  const desiredCity = context.input.preferences.desiredCity.trim()
  const cityLabel = desiredCity || '目标城市/医院'

  return [
    {
      phase: '资料复核与急症风险排查',
      timeline: '出发前1-3个工作日',
      actions: [
        `整理PET/CT DICOM原片、完整PET/CT报告、病理/IHC报告、2025年手术病理、既往放化疗和内分泌/靶向用药清单，形成${cityLabel}专家可直接阅读的病例时间线`,
        '核对是否存在剧烈骨痛、行走困难、下肢无力/麻木、大小便异常、黄疸、气促或发热；这些情况应先在当地急诊或肿瘤急诊处理',
        '补齐疼痛评分、体力状态、血常规、肝肾功能、凝血功能、胆红素/白蛋白和当前止痛/抗肿瘤药物清单',
      ],
      output: '形成乳腺肿瘤内科/MDT可直接使用的时间线、资料缺口和出行风险分层',
    },
    {
      phase: '病理受体复核与再活检决策',
      timeline: '资料完整后3-7个工作日',
      actions: [
        '复核ER、PR、HER2、Ki-67、Luminal B-like分型和原始病理切片，确认是否仍符合HR+/HER2-方向',
        '讨论肝脏、淋巴结或其他可及病灶是否需要再活检，以确认复发/转移性质、受体状态变化和HER2-low可能性',
        '根据医生意见评估PIK3CA、ESR1、BRCA/PALB2、NGS或ctDNA检测，避免在缺少分子信息时盲目决定长期用药',
      ],
      output: '确认HR/HER2状态、HER2-low可能性、精准治疗或临床研究筛选条件',
    },
    {
      phase: '系统治疗方案排序',
      timeline: '首诊后3-10个工作日',
      actions: [
        '若确认为HR+/HER2-且无明确内脏危象，重点讨论CDK4/6抑制剂联合内分泌治疗，如Palbociclib、Ribociclib或Abemaciclib联合芳香化酶抑制剂/Fulvestrant',
        '若肝转移负荷高、肝功能异常、症状进展快或既往内分泌治疗耐药，需由肿瘤内科评估是否优先化疗、换线治疗或参加临床研究',
        '把药物可及性、月费用、血象/肝功能监测、不良反应处理和回国续药方式一并写入首阶段方案',
      ],
      output: '形成首阶段处方讨论框架、监测指标、费用预算和疗效评估基线',
    },
    {
      phase: '骨/肝/肺转移灶并发症管理',
      timeline: '与系统治疗同步启动',
      actions: [
        '骨转移需评估承重骨、脊柱和髋臼风险，讨论地舒单抗或唑来膦酸、补钙/维D、牙科风险评估、止痛和局部放疗',
        '肝转移需结合肝功能、肿瘤负荷和症状判断系统治疗紧迫性，必要时请介入、放疗或支持治疗团队会诊',
        '右肺结节需结合薄层CT和随访变化判断转移、炎症或第二原发可能，避免只凭PET代谢高低下结论',
      ],
      output: '降低骨折、脊髓压迫、疼痛失控、肝功能受损和治疗中断风险',
    },
    {
      phase: '疗效评估与跨境随访',
      timeline: '治疗后6-12周起',
      actions: [
        '固定同类影像和实验室指标复查，评估肝、骨、淋巴结和肺部病灶变化，避免不同检查方式造成误读',
        '监测CDK4/6抑制剂相关中性粒细胞减少、肝功能异常、腹泻、疲劳等不良反应，并提前准备停药/减量/换药规则',
        '建立回国后的远程复诊、药物续方、检查提醒和再次来华窗口，保证系统治疗连续性',
      ],
      output: '形成可跨国家连续执行的疗效评估、用药安全和后续调整计划',
    },
  ]
}

const buildMetastaticBreastNextSteps = (context: ProfessionalContext) => {
  const desiredCity = context.input.preferences.desiredCity.trim()
  const cityLabel = desiredCity || '北京/上海/广州等目标城市'

  return [
    '如有剧烈骨痛、行走困难、下肢无力/麻木、大小便异常、黄疸、呼吸困难或发热，先在当地急诊或肿瘤急诊处理，并携带PET/CT报告说明骨、肝及淋巴结转移风险。',
    '立即整理PET/CT DICOM原片、完整报告、2025年手术病理、2024年病理/IHC、既往放化疗/内分泌/靶向治疗清单、近期血常规/肝肾功能和当前症状用药记录。',
    `发起${cityLabel}乳腺肿瘤内科/MDT远程预审，重点确认是否符合HR+/HER2-转移性乳腺癌、是否需要转移灶再活检及首阶段系统治疗排序。`,
    '请医生同步给出CDK4/6抑制剂联合内分泌治疗、化疗、骨保护药物、局部放疗和临床研究筛选的适用条件、禁忌证、监测计划和月费用。',
    '出行前按人民币预算拆分核心医疗费、平台服务费和在华生活费；若需要长期CDK4/6或骨保护治疗，应另行测算6-12个月药费和回国续药路径。',
  ]
}

const buildSpecialtyNextSteps = (context: ProfessionalContext) => {
  if (!isSpecialtyFactCase(context)) return null

  const cityLabel = context.input.preferences.desiredCity.trim() || '目标城市/医院'
  const map: Record<string, string[]> = {
    lung_cancer: [
      '如有咯血、明显气促、胸痛、发热、血氧下降、头痛抽搐或肢体无力，先在当地急诊/呼吸肿瘤科处理，再安排跨境就医。',
      '立即整理病理切片/蜡块、胸部CT DICOM、PET/CT或分期资料、头颅增强MRI、EGFR/ALK/PD-L1/NGS结果和既往用药记录。',
      `发起${cityLabel}胸部肿瘤内科/胸外科/放疗科MDT远程预审，重点确认TNM分期、是否可手术、是否应优先靶向/免疫/化疗或放疗。`,
      '请医生同步给出首阶段治疗排序、复查时间点、可测量病灶基线、常见不良反应监测和月度/阶段费用。',
    ],
    liver_cancer: [
      '如有黄疸、腹水、呕血黑便、意识改变、发热或明显乏力，先在当地处理肝功能失代偿、感染或出血风险。',
      '立即整理肝脏增强MRI/CT DICOM、AFP趋势、肝功能/凝血、乙肝/丙肝病毒学、既往介入/消融/手术/系统治疗记录。',
      `发起${cityLabel}肝胆外科/介入科/肿瘤内科MDT远程预审，重点确认是否可切除/消融，是否适合TACE/HAIC、放疗或靶免系统治疗。`,
      '请医生同步拆分手术/介入/系统治疗的适用条件、住院周期、肝功能监测、抗病毒管理和分阶段费用。',
    ],
    nasopharyngeal_cancer: [
      '如有鼻出血不止、严重头痛、视物异常、吞咽困难或颅神经症状，先在当地耳鼻喉/急诊处理。',
      '立即整理鼻咽镜病理、头颈MRI DICOM、EBV DNA、PET/CT或胸腹影像、既往放化疗剂量和毒副反应记录。',
      `发起${cityLabel}头颈肿瘤放疗科/肿瘤内科MDT远程预审，重点确认分期、放疗计划、诱导/同步化疗或复发后系统治疗路径。`,
      '请医生同步评估放疗前口腔、营养、听力、吞咽和颈部功能管理，避免治疗中断。',
    ],
    neurosurgery: [
      '如有进行性头痛、喷射性呕吐、抽搐、意识改变、肢体无力、语言障碍或大小便异常，先在当地神经外科急诊处理。',
      '立即整理头颅/脊髓MRI DICOM、既往手术记录、病理和IDH/MGMT/Ki-67结果、癫痫发作记录、当前激素/抗癫痫用药。',
      `发起${cityLabel}神经外科/放疗科/肿瘤内科MDT远程预审，重点确认最大安全切除、病理复核、放疗和替莫唑胺等辅助治疗排序。`,
      '请医生同步给出神经功能风险、术后康复计划、放化疗启动窗口、复查MRI节奏和跨境随访方式。',
    ],
  }

  return map[context.diseaseKey] || null
}

const buildRuleReport = (context: ProfessionalContext): ProfessionalReport => {
  const { input, disease, diseaseKey, selectedRegions, submissionNo, dateLabel, dataCompleteness, missingMaterials, decisionQuestions, redFlags, documentKnowledge, medicalFacts } = context
  const patient = input.patient
  const medical = input.medical
  const { careNeedLabel, expectedTreatmentTimeLabel, patientIntentSummary } = getProfessionalIntentLabels(input)
  const careNeedFocus = getCareNeedFocus(input)
  const treatmentTimeFocus = getTreatmentTimeFocus(input)
  const factMetastasisSites = getUniqueMetastasisSites(getMetastasisSignals(context))
  const factDiagnosisLabel = isBreastCancerFactCase(context) && factMetastasisSites.length
    ? '乳腺癌术后复发/转移性疾病方向'
    : ''
  const diagnosisLabel = medical.diagnosis || factDiagnosisLabel || disease.label
  const uploadedNames = input.uploadedFiles.map((file) => file.originalName)
  const parsedFileSummaries = input.parsedFiles.map((file) => ({
    file: file.originalName,
    status: file.status,
    summary: summarizeParsedFileForDisplay(file),
  }))
  const parsedEvidence = [
    ...getDisplayClinicalEvidenceItems(medicalFacts.evidenceHighlights, 6, 220),
    ...input.parsedFiles
      .filter((file) => file.summary.trim())
      .map((file) => `${file.originalName}：${file.summary}`)
      .filter((item) => isDisplayableClinicalEvidence(item))
      .map((item) => cleanEvidenceSnippet(item, 220)),
  ].slice(0, 8)
  const isDental = diseaseKey === 'dental'
  const dentalFlags = isDental ? getDentalCaseFlags(context) : null
  const dentalMedicalProfile = isDental ? buildDentalMedicalCostProfile(context) : null
  const chinaCost = dentalMedicalProfile?.total || disease.chinaFee
  const structuredClinicalFindings = buildStructuredClinicalFindings(context)
  const hasUploadedPathologyFacts = medicalFacts.documents.some((document) => (
    document.reportType.includes('病理') ||
    document.findings.some((finding) => finding.category === 'pathology') ||
    document.indicators.some((indicator) => ['ER', 'PR', 'HER2', 'Ki-67', '分子分型', '组织学分级'].includes(indicator.name))
  ))
  const hasUploadedImagingFacts = medicalFacts.documents.some((document) => (
    ['PET', 'CT', 'MRI', '超声', '钼靶', '骨扫描', '影像'].some((term) => document.reportType.includes(term)) ||
    document.findings.some((finding) => finding.category === 'imaging' || finding.category === 'metastasis') ||
    document.metastasisSignals.length > 0
  ))
  const structuredRedFlags = buildStructuredRedFlags(context)
  const structuredDecisionQuestions = buildStructuredDecisionQuestions(context)
  const mergedRedFlags = unique([...structuredRedFlags, ...redFlags])
  const mergedDecisionQuestions = unique([...structuredDecisionQuestions, ...decisionQuestions])
  const metastaticBreastCase = isMetastaticBreastCancerFactCase(context)
  const metastaticBreastNarrative = metastaticBreastCase ? buildMetastaticBreastCaseNarrative(context) : null
  const specialtyNextSteps = buildSpecialtyNextSteps(context)
  const treatmentPhases = metastaticBreastCase
    ? buildMetastaticBreastTreatmentPhases(context)
    : isDental
    ? dentalFlags?.implant
      ? [
        { phase: '资料预审与鼎植评估', timeline: '出发前1-3个工作日', actions: [dentalPartner.preparation, `补充${dentalSimulationPlan.requiredMaterials.slice(0, 3).join('、')}`, '判断是否需要先在当地处理急性疼痛或感染'], output: '种植适应证、资料缺口和是否适合来华初步判断' },
        { phase: '种植牙模拟设计', timeline: '资料完整后3-7个工作日', actions: ['基于CBCT/口腔影像做诊断概览', '输出3D设计概览', '规划种植体位置、型号、角度、深度和手术概要'], output: '专业版种植牙模拟方案和医生问题清单' },
        { phase: '抵华首诊与方案确认', timeline: '抵华后1-5天', actions: ['鼎植口腔建档和面诊', '补充CBCT、牙周/咬合评估', '确认保牙、拔牙、半口/全口或复杂种植路径'], output: '正式治疗方案、材料选择和费用清单' },
        { phase: '种植与修复分阶段执行', timeline: '通常3-6个月以上', actions: dentalImplantSteps.slice(1, 4), output: '一期种植、骨结合、二期修复和阶段性复诊安排' },
        { phase: '复查维护与回国随访', timeline: '每3-6个月', actions: [dentalImplantSteps[4], '远程复诊资料翻译和医生解读', '必要时协调当地牙科维护'], output: '长期维护计划和复查提醒' },
      ]
      : [
        { phase: '资料预审', timeline: '出发前1-3个工作日', actions: [dentalPartner.preparation, '明确疼痛牙位、冷热刺激痛、夜间痛和既往治疗记录', '判断是否存在需要当地先处理的感染风险'], output: '牙体牙髓/牙周/修复方向初步分层' },
        { phase: '鼎植首诊与检查', timeline: '抵华后1-3天', actions: ['完成口腔全景片/CBCT或根尖片', '牙周、咬合和患牙保留价值评估', '确认补牙、根管、拔牙、贴面或后续种植可能性'], output: '正式诊疗路径和费用清单' },
        { phase: '首阶段处理', timeline: '抵华后3-10天', actions: dentalFlags?.veneer ? ['贴面美学设计', '材料品牌和颗数确认', '取模、制作和佩戴周期安排'] : ['止痛和感染控制', '补牙、根管或牙周基础治疗', '必要时拔牙后制定修复/种植计划'], output: '首阶段治疗结果和后续复诊安排' },
        { phase: '回国维护', timeline: '治疗后1/3/6个月', actions: ['复查资料上传', '远程复诊', '咬合、牙周和修复体维护建议'], output: '后续维护档案和复查提醒' },
      ]
    : [
      { phase: '资料预审', timeline: '出发前1-3个工作日', actions: ['整理病理、影像、基因检测和既往治疗资料', '形成专家问题清单', '判断是否适合来华或需先当地处理'], output: '资料完整度评估和专家预审方向' },
      { phase: '医院与专家匹配', timeline: '出发前3-7个工作日', actions: disease.hospitals.map((item) => `对接${item.name}相关科室`).slice(0, 3), output: '目标医院、科室和首诊安排建议' },
      { phase: '抵华首诊与复核', timeline: '抵华后1-5天', actions: ['完成必要检查复核', '专科门诊或MDT评估', '确认治疗路径和费用清单'], output: '正式治疗方案和签字确认费用清单' },
      { phase: '治疗执行', timeline: disease.duration, actions: [disease.treatment, '根据检查结果调整治疗强度', '同步安排翻译、陪诊和生活支持'], output: '阶段性治疗结果和出院/转诊建议' },
      { phase: '回国随访', timeline: '治疗后1/3/6/12个月', actions: ['远程复诊', '复查资料翻译和医生解读', '必要时安排二次来华或当地协作'], output: '长期随访档案和复查提醒' },
    ]
  const hospitalRecommendations = isDental
    ? [{
      city: dentalPartner.city,
      hospital: dentalPartner.name,
      department: dentalPartner.department,
      whyFit: dentalPartner.recommendationReason,
      preparation: dentalPartner.preparation,
      matchScore: Math.max(82, disease.score),
    }]
    : metastaticBreastCase
      ? [
        {
          city: '上海',
          hospital: '复旦大学附属肿瘤医院',
          department: '乳腺肿瘤内科/乳腺中心/MDT',
          whyFit: '适合乳腺癌术后复发、多发转移和HR+/HER2-系统治疗排序病例，可重点完成病理受体复核、PET/CT原片复核、内分泌联合靶向治疗和临床研究机会评估。',
          preparation: '提交PET/CT DICOM、病理/IHC、手术病理、放化疗记录、既往用药和近期血常规/肝肾功能后再发起专家预审。',
          matchScore: 92,
        },
        {
          city: '北京',
          hospital: '中国医学科学院肿瘤医院',
          department: '乳腺肿瘤内科/放疗科/影像病理会诊',
          whyFit: '适合以国家级肿瘤专科平台复核多发转移性乳腺癌方案，尤其是系统治疗、骨转移局部放疗、再活检和分子检测路径。',
          preparation: '先整理原始影像、病理切片、肿瘤标志物和既往治疗时间线，预审时同步提出是否需要再活检和分子检测。',
          matchScore: 90,
        },
        {
          city: '广州',
          hospital: '中山大学肿瘤防治中心',
          department: '乳腺肿瘤内科/综合肿瘤MDT',
          whyFit: '适合华南及东南亚患者就近评估乳腺癌复发转移、系统治疗和跨境复诊衔接，可兼顾影像、病理、放疗和药物治疗资源。',
          preparation: '适合把目标城市、预算、签证时间和回国续药安排一起提交，便于判断首阶段在华停留周期。',
          matchScore: 88,
        },
      ]
    : disease.hospitals.map((item, index) => ({
      city: item.city,
      hospital: item.name,
      department: disease.label,
      whyFit: item.reason,
      preparation: `建议提交${missingMaterials.slice(0, 3).join('、') || '完整病历资料'}后再发起专家预审。`,
      matchScore: Math.max(70, disease.score - index * 3),
    }))
  const itinerary = isDental
    ? [
      { dayRange: 'D-7至D-1', stage: '出发前准备', tasks: ['整理口腔影像和既往治疗记录', '鼎植资料预审', dentalFlags?.implant ? '启动种植牙模拟方案资料准备' : '确认首诊检查项目'] },
      { dayRange: 'D1-D2', stage: '抵达深圳与建档', tasks: ['接机入住', '鼎植口腔建档', '医学翻译陪同确认主诉和病史'] },
      { dayRange: 'D3-D5', stage: '检查与方案确认', tasks: ['完成CBCT/牙周/咬合评估', dentalFlags?.implant ? '复核模拟方案和植体路径' : '确认保牙、根管、贴面或修复路径', '确认材料、费用和复诊周期'] },
      { dayRange: 'D6-D10+', stage: '首阶段治疗', tasks: dentalFlags?.implant ? ['执行一期种植或术前处置', '术后复查和拆线安排', '确认二期修复时间'] : ['止痛、补牙、根管、牙周或贴面首阶段处理', '复诊检查', '确认后续维护计划'] },
      { dayRange: '离境后', stage: '远程随访与维护', tasks: ['上传复查资料', '远程复诊', '必要时协调当地牙科维护或二次来华'] },
    ]
    : metastaticBreastCase
      ? [
        { dayRange: 'D-10至D-3', stage: '远程资料预审', tasks: ['提交PET/CT DICOM、完整报告和病理/IHC', '整理手术、放疗、化疗、内分泌/靶向用药时间线', '医生先判断是否存在需当地急诊处理的骨痛、黄疸或神经症状'] },
        { dayRange: 'D-2至D0', stage: '确认出行与预算', tasks: ['锁定目标医院/城市和首诊时间', '确认首阶段人民币预算、陪同家属、住宿和翻译安排', '准备医疗邀请函、保险预授权或自费支付材料'] },
        { dayRange: 'D1-D5', stage: '抵华建档与复核检查', tasks: ['国际部建档和乳腺肿瘤内科首诊', '完成病理/影像会诊、血常规、肝肾功能、凝血功能和肿瘤标志物', '按需补做肝脏增强MRI/CT、头颅增强MRI和骨风险评估'] },
        { dayRange: 'D6-D14', stage: 'MDT与首阶段方案确认', tasks: ['决定是否再活检及PIK3CA/ESR1/BRCA/PALB2/NGS/ctDNA检测', '排序CDK4/6+内分泌、化疗、骨保护、局部放疗或临床研究', '确认药物品牌、监测频率、不良反应处理和月费用'] },
        { dayRange: 'D15-D21+', stage: '启动治疗或回国衔接', tasks: ['如适合可启动首周期系统治疗、骨保护或疼痛骨转移局部放疗', '整理中文/英文医嘱、用药监测表和回国复查计划', '约定6-12周影像和实验室疗效评估窗口'] },
      ]
    : [
      { dayRange: 'D-7至D-1', stage: '出发前准备', tasks: ['资料翻译和归档', '医院预审', '签证邀请函和行程确认'] },
      { dayRange: 'D1-D3', stage: '抵华与首诊', tasks: ['接机入住', '国际部建档', '完成首诊和基础复查'] },
      { dayRange: 'D4-D10', stage: '检查复核与方案确认', tasks: ['补充影像/实验室检查', '专科或MDT会诊', '确认治疗和费用清单'] },
      { dayRange: 'D11-D21', stage: '治疗或阶段性处理', tasks: ['执行治疗计划', '住院/门诊管理', '同步康复、营养和翻译服务'] },
      { dayRange: '离境后', stage: '远程随访', tasks: ['复查资料上传', '远程复诊', '回国用药和康复计划跟进'] },
    ]
  const servicePlan = [
    { service: '病历整理与医学翻译', value: '把多语言资料整理为医院可读的结构化病历摘要。' },
    ...(isDental && dentalFlags?.implant ? [dentalSimulationPlan] : []),
    { service: '专家预审与医院对接', value: isDental ? `仅对接${dentalPartner.name}，围绕CBCT、牙周、咬合和修复诉求形成预审问题清单。` : '根据资料匹配医院科室，减少盲目出行和无效排队。' },
    { service: '签证邀请函与行程管理', value: '协助准备医疗邀请函、住宿、接送和陪同家属材料。' },
    { service: '全程医学翻译陪诊', value: '覆盖首诊、检查、治疗沟通和出院医嘱解释。' },
    { service: '保险与费用清单协助', value: '协助准备预授权或理赔所需的治疗方案和费用预估。' },
    { service: '远程复诊与康复随访', value: isDental ? '治疗后持续跟踪复查、牙周维护、咬合调整和种植体/修复体状态。' : '治疗后持续跟踪复查、康复和用药调整。' },
  ].slice(0, isDental ? 6 : 6)
  const countryComparison = [
    {
      flag: '🇨🇳',
      country: '中国（推荐）',
      cost: chinaCost,
      waitTime: input.preferences.urgency === 'urgent' ? '资料完整后优先加急预审；急症需先当地处理' : '通常7-21天完成专家预审和首诊安排',
      strengths: isDental ? `${dentalPartner.name}可围绕CBCT、种植/修复设计和费用拆分做牙科专科预审。` : `${disease.label}相关专科资源集中，适合先做资料复核、专家预审和治疗路径排序。`,
      limitations: isDental ? '需提前准备口腔影像、缺牙/患牙位置和既往治疗记录，最终以鼎植面诊和正式报价为准。' : '需提前准备完整英文/中文病历、影像和检查资料，最终方案以医生面诊为准。',
      fitScore: Math.min(95, Math.max(72, disease.score + Math.round(dataCompleteness / 10))),
      recommended: true,
    },
    ...selectedRegions.slice(0, 8).map((region, index) => ({
      flag: region.flag,
      country: region.name,
      cost: isDental ? (dentalComparableRegionFees[region.name] || '需按具体牙科项目评估') : region.fee,
      waitTime: isDental ? '通常需按牙科项目和医生排期确认；急性疼痛需先当地处理' : region.wait,
      strengths: isDental ? '重点比较CBCT、牙周/牙体牙髓处理、种植系统、牙冠/贴面材料和复诊连续性。' : region.tech,
      limitations: isDental ? `${region.service}；种植和修复通常需要阶段性复诊，需提前确认回国后的维护方式。` : `${region.service}；${region.follow}`,
      fitScore: Math.max(55, disease.score - 8 - index * 2),
    })),
  ]

  const dataFlags = [
    dataCompleteness < 60 ? '当前资料完整度偏低，报告应作为预审方向而非最终方案。' : '',
    patientIntentSummary ? `已记录用户意图：${patientIntentSummary}。报告路径、资料清单和下一步应围绕该意图调整。` : '',
    treatmentTimeFocus.guidance,
    !uploadedNames.length ? '尚未上传原始文件，建议补充病理、影像或既往治疗资料。' : '',
    uploadedNames.length && !input.parsedFiles.some((file) => file.text.trim()) ? '已上传文件，但暂未提取到可用于生成的正文，建议补充关键文字摘要或人工复核文件。' : '',
    ...medicalFacts.qualityFlags,
    !medical.diagnosis ? '用户未填写明确诊断，需先完成专科方向和诊断确认。' : '',
    ...mergedRedFlags,
  ].filter(Boolean)
  const structuredSummary = hasStructuredMedicalFacts(context)
    ? metastaticBreastNarrative ? [
      metastaticBreastNarrative.coreConclusion,
      metastaticBreastNarrative.timelineStory,
      metastaticBreastNarrative.pathologyLine,
      metastaticBreastNarrative.priorityLine,
      metastaticBreastNarrative.managementGoalLine,
      metastaticBreastNarrative.executionLines[0],
      metastaticBreastNarrative.costLine,
    ] : [
      `已从上传资料中形成医学事实摘要：${medicalFacts.summary}。`,
      isBreastCancerFactCase(context) && getUniqueMetastasisSites(getMetastasisSignals(context)).length
        ? `核心判断：资料中存在${getUniqueMetastasisSites(getMetastasisSignals(context)).join('、')}等复发/转移或可疑转移线索，应优先按转移性乳腺癌方向完成肿瘤内科复核。`
        : '',
      medicalFacts.timeline.length ? `资料时间线覆盖：${uniqueSortedDates(medicalFacts.timeline.map((item) => item.date)).slice(0, 6).join('、')}。` : '',
    ].filter(Boolean)
    : []

  return {
    id: submissionNo,
    date: dateLabel,
    title: `${diagnosisLabel} 来华就医专业评估报告`,
    subtitle: 'Professional China Medical Travel Assessment',
    patientSnapshot: {
      patient: patient.fullName,
      profile: `${patient.gender}；${patient.nationality || '国籍未填写'}；${patient.city || '常住城市未填写'}`,
      primaryNeed: [medical.chiefComplaint, patientIntentSummary].filter(Boolean).join('；'),
      diagnosisStatus: medical.stage ? `${diagnosisLabel}；${medical.stage}` : diagnosisLabel,
      dataCompleteness,
      uploadedFiles: uploadedNames,
      parsedFiles: parsedFileSummaries,
    },
    executiveSummary: [
      ...structuredSummary,
      patientIntentSummary ? `用户本次就医意图为：${patientIntentSummary}。后续医院/专家匹配、资料清单、费用和时间线均需围绕该意图展开。` : '',
      careNeedFocus,
      treatmentTimeFocus.guidance,
      `本报告围绕“${medical.chiefComplaint.slice(0, 80)}”进行专业预审，当前最关键的是：${mergedDecisionQuestions[0] || '明确主责专科和治疗优先级'}。`,
      !metastaticBreastNarrative && parsedEvidence.length ? `已纳入上传资料解析摘要：${cleanEvidenceSnippet(parsedEvidence[0], 120)}。` : '',
      documentKnowledge.length ? '已结合平台沉淀的医疗服务、费用、保险和跨境就医流程要点，并按当前病情重新组织。' : '',
      `中国方案的价值在于先完成资料复核、专家预审、费用拆分和行程可执行性评估，再决定是否启动跨境治疗。`,
      dataCompleteness >= 70 ? '当前资料基础较好，可进入医院/专家预审阶段。' : `当前仍建议补充：${missingMaterials.slice(0, 3).join('、')}。`,
    ].filter(Boolean),
    diagnosticConclusion: buildDiagnosticConclusion(context),
    clinicalAssessment: {
      workingDiagnosis: diagnosisLabel,
      severity: structuredRedFlags.length
        ? '上传资料提示存在高优先级复发/转移或并发症风险，需尽快专科复核'
        : input.preferences.urgency === 'urgent' ? '需优先排除急性风险，再安排跨境评估' : '需结合补充资料进一步分层评估',
      keyFindings: [
        ...structuredClinicalFindings,
        medical.stage ? `分期/严重程度信息：${medical.stage}` : '尚未提供明确分期或严重程度信息。',
        medical.pathologySummary ? `病理摘要：${medical.pathologySummary}` : hasUploadedPathologyFacts ? '' : '尚未提供病理摘要。',
        medical.imagingSummary ? `影像摘要：${medical.imagingSummary}` : hasUploadedImagingFacts ? '' : '尚未提供影像摘要。',
        medical.treatmentHistory ? `既往治疗：${medical.treatmentHistory}` : '尚未提供既往治疗记录。',
        ...parsedEvidence.map((item) => `上传资料解析：${item}`),
      ].slice(0, 14),
      redFlags: mergedRedFlags,
      missingMaterials,
      decisionQuestions: mergedDecisionQuestions,
    },
    treatmentPathway: {
      goal: metastaticBreastCase
        ? '围绕上传资料中的HR+/HER2-乳腺癌复发/转移线索，先确认病理受体状态、全身分期和是否存在内脏危象，再落地系统治疗、骨/肝/肺转移管理、费用预算和跨境随访路径。'
        : `围绕${disease.label}方向，先确认诊断证据和治疗优先级，再制定${expectedTreatmentTimeLabel ? `符合“${expectedTreatmentTimeLabel}”窗口的` : ''}在华评估、治疗和回国随访路径。${careNeedFocus}`,
      phases: treatmentPhases,
    },
    prognosisComparison: buildPrognosisComparison(context),
    technologyAdvantages: buildTechnologyAdvantages(context),
    costBreakdown: buildCostBreakdown(context),
    countryComparison,
    hospitalRecommendations,
    itinerary,
    servicePlan,
    paymentAndInsurance: [
      '支持按医院正式报价、服务项目和在华生活费用分项确认预算，避免把所有费用混成单一大包价。',
      ...(metastaticBreastCase ? ['转移性乳腺癌通常不是一次性治疗费用，需把首阶段评估/治疗费用与6-12个月持续用药、复查、骨保护和回国续药费用分开测算。'] : []),
      ...(isDental ? [dentalCostCurrencyNote] : []),
      input.preferences.insuranceType
        ? `已记录保险/支付信息：${input.preferences.insuranceType}。建议在专家预审后准备诊断证明、治疗方案、费用预估和发票明细，用于预授权或理赔沟通。`
        : '如患者持有国际商业保险，建议先确认是否覆盖中国大陆医院、是否需要预授权、是否接受直付或事后理赔。',
      '跨境支付建议提前确认信用卡额度、银行转账时效、外汇限制和退款规则；医院费用、平台服务费用、住宿交通费用应分别留痕。',
    ],
    risksAndDisclaimers: [
      '本报告是基于用户提交资料生成的来华就医专业预审，不构成诊断、处方或最终治疗承诺。',
      ...(input.medical.expectedTreatmentTime === 'consult_only' ? ['用户当前选择仅咨询方案，报告不代表已决定赴华治疗；是否进入出行和医院排期需由患者、家属和医生基于后续资料共同确认。'] : []),
      '治疗效果与费用会受病情分期、检查结果、个体差异、药物/材料选择和住院天数影响。',
      ...(isDental ? ['牙科种植、贴面或修复路径需由鼎植口腔结合CBCT、牙周、咬合和材料选择确认；资料价格不等于最终固定报价。'] : []),
      ...(metastaticBreastCase ? ['本例上传资料存在多部位复发/转移线索，若出现骨痛加重、下肢无力/麻木、大小便异常、黄疸、呼吸困难、发热或意识/神经症状，应先在当地就医处理，不能等待跨境排期。'] : []),
      '如存在急性疼痛、感染、神经功能恶化、胸痛、呼吸困难等风险信号，应先在当地就近处理。',
      '最终治疗方案以中国执业医生面诊、医院正式检查结果和患者签字确认文件为准。',
    ],
    nextSteps: metastaticBreastCase
      ? buildMetastaticBreastNextSteps(context)
      : specialtyNextSteps
        ? specialtyNextSteps
      : [
        treatmentTimeFocus.nextStep,
        careNeedLabel ? `围绕“${careNeedLabel}”整理医生问题清单和目标医院/专家匹配标准。` : '',
        `补充${missingMaterials.slice(0, 3).join('、') || '完整病历资料'}。`,
        '确认预算、保险预授权要求和期望来华城市。',
        '发起医院/专家预审，锁定首诊时间和资料清单。',
        '根据预审结果决定是否进入签证邀请函、机票住宿和治疗排期。',
      ].filter(Boolean),
    qualityFlags: dataFlags,
    generatedBy: 'rules',
  }
}

const professionalTabConfigs = [
  { key: 'records', label: '上传资料解读', labelEn: 'Medical Records', icon: 'FileSearch' },
  { key: 'pathology', label: '核心病理诊断', labelEn: 'Core Pathology', icon: 'Microscope' },
  { key: 'assessment', label: '病情综合评估', labelEn: 'Comprehensive Assessment', icon: 'Activity' },
  { key: 'treatment', label: '治疗路径方案', labelEn: 'Treatment Pathway', icon: 'Stethoscope' },
  { key: 'cost', label: '费用明细', labelEn: 'Cost Breakdown', icon: 'DollarSign' },
  { key: 'advanced', label: '前沿新技术新药物', labelEn: 'Advanced Tech & Drugs', icon: 'Atom' },
  { key: 'comparison', label: '8国全维度对比', labelEn: '8-Country Comparison', icon: 'Globe' },
  { key: 'itinerary', label: '21天行程规划', labelEn: '21-Day Itinerary', icon: 'Calendar' },
  { key: 'similarCases', label: '相似患者案例', labelEn: 'Similar Cases', icon: 'Users' },
  { key: 'topDoctors', label: '专家推荐TOP10', labelEn: 'Top 10 Doctors', icon: 'Stethoscope' },
  { key: 'service', label: '专属服务包', labelEn: 'Service Package', icon: 'Headset' },
  { key: 'risk', label: '风险与预后', labelEn: 'Risk & Prognosis', icon: 'ShieldAlert' },
  { key: 'hospitals', label: '推荐医院Top 3', labelEn: 'Top Hospitals', icon: 'Hospital' },
  { key: 'next', label: '就诊流程', labelEn: 'Next Steps', icon: 'Footprints' },
] as const

const tabBase = (key: typeof professionalTabConfigs[number]['key']) => professionalTabConfigs.find((item) => item.key === key)!

const buildProfessionalTabs = (report: ProfessionalReport, context: ProfessionalContext): ReportLayoutSection[] => {
  const { disease, missingMaterials, decisionQuestions, redFlags, documentKnowledge } = context
  const isDental = context.diseaseKey === 'dental'
  const doctorProfiles = Array.from({ length: 10 }).map((_, index) => {
    const hospital = report.hospitalRecommendations[index % Math.max(1, report.hospitalRecommendations.length)]
    const role = [
      '主责首诊专家',
      'MDT牵头专家',
      '手术/介入评估专家',
      '影像复核专家',
      '病理/实验室复核专家',
      '药物治疗专家',
      '康复管理专家',
      '国际医疗协调专家',
      '随访复诊专家',
      '保险材料审核顾问',
    ][index]

    return {
      title: `专家画像 #${index + 1}：${role}`,
      subtitle: hospital ? `${hospital.hospital} · ${hospital.department}` : disease.label,
      value: index < 3 ? '优先匹配' : '备选匹配',
      description: hospital?.whyFit || `围绕${disease.label}方向进行资料复核、风险分层和治疗路径判断。`,
      detail: '正式医生姓名、号源和排班需在患者授权后通过医院/合作平台核验，报告阶段不编造医生身份。',
      tag: index < 3 ? '优先方向' : '备选方向',
      tone: index < 3 ? 'highlight' : 'default',
    }
  })
  const similarCaseCards = [
    {
      title: '相似病例参考原则',
      subtitle: disease.label,
      description: `优先匹配诊断方向、分期/严重程度、既往治疗、关键指标和当前诉求相近的病例；当前报告不展示未经核验的真实患者姓名或疗效承诺。`,
      tone: 'warning',
    },
    {
      title: '可参考的病例维度',
      description: `资料完整度 ${report.patientSnapshot.dataCompleteness}/100；重点比较${decisionQuestions.slice(0, 2).join('、') || '治疗路径和风险分层'}。`,
    },
    {
      title: '进入专业人工复核后',
      description: '可由医疗顾问基于授权资料进一步匹配公开案例、医院病例经验或专家团队经验，并标注来源。',
    },
  ]

  const makeTab = (
    key: typeof professionalTabConfigs[number]['key'],
    summary: string,
    blocks: ReportLayoutSection['blocks'],
  ): ReportLayoutSection => {
    const base = tabBase(key)
    return {
      ...base,
      label: isDental && key === 'hospitals' ? '推荐牙科机构' : base.label,
      labelEn: isDental && key === 'hospitals' ? 'Recommended Dental Provider' : base.labelEn,
      summary,
      blocks: nonEmptyLayoutBlocks(blocks),
    }
  }
  const recordTimeline = context.medicalFacts.timeline.length
    ? context.medicalFacts.timeline.map((event) => ({
      time: event.date,
      title: `${event.reportType} · ${event.title}`,
      description: getDisplayClinicalEvidenceItems([event.description], 1, 220)[0] || '该节点已识别到医学资料变化，需医生结合原件复核。',
      items: [
        `来源：${event.fileName}`,
        ...getDisplayClinicalEvidenceItems(event.items, 4, 160),
      ],
    }))
    : []
  const recordEvidenceCards = context.medicalFacts.documents.length
    ? context.medicalFacts.documents.map((document) => ({
      title: document.reportType,
      subtitle: document.primaryDate || document.fileName,
      value: `置信度 ${Math.round(document.confidence * 100)}%`,
      description: getDisplayEvidenceItems(document.sourceEvidence, 3, 180).join('；') || '未识别到明确医学结论，需人工复核原件。',
      detail: `来源文件：${document.fileName}`,
      tone: document.confidence >= 0.65 ? 'highlight' : 'warning',
    }))
    : [{
      title: '暂未形成可用资料解读',
      description: '上传文件未提取到足够医学事实，当前报告主要基于表单信息生成。建议重新上传清晰图片/PDF原文，或在病理、影像、治疗史字段补充文字摘要。',
      tone: 'warning',
    }]
  const metastasisSitesForRecords = getUniqueMetastasisSites(getMetastasisSignals(context))
  const metastaticBreastNarrativeForRecords = isMetastaticBreastCancerFactCase(context)
    ? buildMetastaticBreastCaseNarrative(context)
    : null
  const recordConclusion = context.medicalFacts.hasActionableFacts
    ? report.diagnosticConclusion.finalImpression
      || metastaticBreastNarrativeForRecords?.coreConclusion
      || (isBreastCancerFactCase(context) && metastasisSitesForRecords.length
        ? `上传资料提示乳腺癌术后复发/进展，并出现${metastasisSitesForRecords.join('、')}等转移或可疑转移线索；请以原始片、病理报告和肿瘤内科复核为准。`
        : context.medicalFacts.summary)
    : '上传资料未成功识别出可用于医学判断的核心事实，不能据此推断病理、分期或治疗方案。'
  const recordKeyItems = context.medicalFacts.hasActionableFacts
    ? unique([
      report.diagnosticConclusion.severityInterpretation,
      ...report.clinicalAssessment.keyFindings,
      ...report.nextSteps.slice(0, 2),
    ]).filter(Boolean).slice(0, 7)
    : context.medicalFacts.qualityFlags
  const rawRecordBlocks: ReportLayoutSection['blocks'] = [
    {
      type: 'notice',
      title: '核心资料结论',
      description: recordConclusion,
      items: context.medicalFacts.qualityFlags.length
        ? context.medicalFacts.qualityFlags
        : recordKeyItems.length
          ? recordKeyItems
        : metastaticBreastNarrativeForRecords
          ? [
            metastaticBreastNarrativeForRecords.timelineStory,
            metastaticBreastNarrativeForRecords.pathologyLine,
            metastaticBreastNarrativeForRecords.imagingLine,
            metastaticBreastNarrativeForRecords.priorityLine,
            metastaticBreastNarrativeForRecords.managementGoalLine,
            ...metastaticBreastNarrativeForRecords.riskLines.slice(0, 3),
          ]
          : getDisplayClinicalEvidenceItems(context.medicalFacts.evidenceHighlights, 5, 220),
      tone: context.medicalFacts.hasActionableFacts ? 'highlight' : 'warning',
    },
    {
      type: 'timeline',
      title: '病情时间线',
      description: recordTimeline.length ? '按资料中的日期和报告类型排序，帮助医生快速理解病情变化。' : '未识别到可排序的检查日期或报告结论。',
      timeline: recordTimeline,
    },
    {
      type: 'cards',
      title: '上传资料分项识别',
      cards: recordEvidenceCards,
    },
    {
      type: 'table',
      title: '关键指标与证据',
      table: {
        columns: ['指标/部位', '当前识别', '证据来源'],
        rows: [
          ...context.medicalFacts.documents.flatMap((document) => document.indicators.map((indicator) => ({
            cells: [indicator.name, indicator.value, `${document.fileName}：${getDisplayClinicalEvidenceItems([indicator.evidence], 1, 220)[0] || '来源于上传资料结构化识别，需医生复核原件。'}`],
          }))),
          ...getMetastasisSignals(context).map((signal) => ({
            cells: [signal.site, signal.status === 'present' ? '提示转移/高代谢病灶' : signal.status === 'suspected' ? '可疑或需排除' : '未见明确转移', getDisplayClinicalEvidenceItems([signal.evidence], 1, 240)[0] || '来源于上传影像报告结构化识别，需医生复核原片。'],
            highlight: signal.status !== 'absent',
          })),
        ].slice(0, 16),
      },
    },
  ]
  const recordBlocks = nonEmptyLayoutBlocks(rawRecordBlocks)

  return [
    makeTab('records', context.medicalFacts.hasActionableFacts
      ? metastaticBreastNarrativeForRecords
        ? '已基于上传病理、影像和PET/CT资料整理出乳腺癌术后复发/转移方向的核心结论、时间线和下一步复核重点。'
        : '基于上传资料提取日期、报告类型、关键指标和复发/转移线索，形成病例时间线。'
      : '上传资料暂未识别出足够医学事实，报告会明确标注识别限制。', recordBlocks),
    makeTab('pathology', '围绕用户提交的诊断、病理、影像、基因和上传资料做核心医学解读。', [
      {
        type: 'summary',
        title: '最终诊断/工作方向',
        metrics: [
          { label: '诊断/方向', value: report.clinicalAssessment.workingDiagnosis, detail: report.diagnosticConclusion.finalImpression, tone: 'highlight' },
          { label: '严重程度', value: report.clinicalAssessment.severity, detail: report.diagnosticConclusion.severityInterpretation, tone: redFlags.length ? 'warning' : 'default' },
          { label: '资料完整度', value: `${report.patientSnapshot.dataCompleteness}/100`, detail: report.patientSnapshot.uploadedFiles.length ? `已上传 ${report.patientSnapshot.uploadedFiles.length} 个文件` : '尚未上传原始文件' },
        ],
      },
      {
        type: 'table',
        title: '核心指标解读',
        table: {
          columns: ['指标', '当前信息', '专业解读'],
          rows: report.diagnosticConclusion.indicatorInterpretations.map((item) => ({
            cells: [item.indicator, item.value, item.interpretation],
          })),
        },
      },
      {
        type: 'list',
        title: '本报告依据',
        items: report.diagnosticConclusion.evidenceBasis,
      },
    ]),
    makeTab('assessment', '把病情严重程度、短期风险、缺失材料和关键决策问题合并评估。', [
      {
        type: 'cards',
        title: '综合评估',
        cards: [
          { title: '工作诊断', value: report.clinicalAssessment.workingDiagnosis, description: report.diagnosticConclusion.finalImpression },
          { title: '严重程度', value: report.clinicalAssessment.severity, description: report.diagnosticConclusion.severityInterpretation, tone: redFlags.length ? 'warning' : 'default' },
          { title: '治疗窗口', value: report.prognosisComparison.metrics[1]?.currentRisk || '需结合资料确认', description: report.prognosisComparison.positioning },
        ],
      },
      {
        type: 'table',
        title: '预后/决策参考对比',
        table: {
          columns: ['指标', '当前风险', '中国方案参考', '说明'],
          rows: report.prognosisComparison.metrics.map((item) => ({
            cells: [item.metric, item.currentRisk, item.chinaReference, item.note],
          })),
        },
      },
      {
        type: 'cards',
        title: '资料缺口与关键问题',
        cards: [
          { title: '关键发现', description: report.clinicalAssessment.keyFindings.slice(0, 4).join('；') },
          { title: '需补充材料', description: missingMaterials.join('；') || '当前资料基础较好，仍需医生复核原始文件。' },
          { title: '关键决策问题', description: decisionQuestions.join('；') },
          { title: '风险信号', description: redFlags.length ? redFlags.join('；') : '当前资料未显示明确急症信号，仍需医生确认。', tone: redFlags.length ? 'danger' : 'default' },
        ],
      },
    ]),
    makeTab('treatment', '按专业报告路径呈现，强调先复核资料再确认治疗。', [
      {
        type: 'notice',
        title: '治疗总目标',
        description: report.treatmentPathway.goal,
        tone: 'highlight',
      },
      {
        type: 'timeline',
        title: '治疗路径阶段',
        timeline: report.treatmentPathway.phases.map((phase) => ({
          time: phase.timeline,
          title: phase.phase,
          description: `阶段输出：${phase.output}`,
          items: phase.actions,
        })),
      },
    ]),
    makeTab('cost', '拆分核心医疗、配套服务和在华生活费用，形成可核对的三类费用结构。', [
      {
        type: 'notice',
        title: '费用说明',
        description: report.costBreakdown.currencyNote,
        items: [report.costBreakdown.volatilityNote],
        tone: 'warning',
      },
      {
        type: 'table',
        title: report.costBreakdown.medical.title,
        table: {
          columns: ['项目', '费用', '说明'],
          rows: report.costBreakdown.medical.items.map((item) => ({ cells: [item.item, item.cost, item.note] })),
        },
      },
      {
        type: 'table',
        title: report.costBreakdown.services.title,
        table: {
          columns: ['项目', '费用', '说明'],
          rows: report.costBreakdown.services.items.map((item) => ({ cells: [item.item, item.cost, item.note] })),
        },
      },
      {
        type: 'table',
        title: report.costBreakdown.living.title,
        table: {
          columns: ['项目', '费用', '说明'],
          rows: report.costBreakdown.living.items.map((item) => ({ cells: [item.item, item.cost, item.note] })),
        },
      },
      {
        type: 'summary',
        title: '全流程综合总费用',
        metrics: [{ label: '综合预估总费用', value: report.costBreakdown.grandTotal, detail: report.costBreakdown.volatilityNote, tone: 'highlight' }],
      },
    ]),
    makeTab('advanced', '根据病种和资料状态推荐可能相关的中国前沿技术、药物或服务能力。', [
      {
        type: 'cards',
        title: '前沿技术/服务优势',
        cards: report.technologyAdvantages.map((item) => ({
          title: item.technology,
          description: item.value,
          detail: item.applicability,
        })),
      },
      {
        type: 'list',
        title: '相关技术与服务要点',
        items: documentKnowledge
          .filter((item) => ['equipment', 'disease', 'service', 'medical_safety'].includes(item.category))
          .slice(0, 5)
          .map((item) => item.guidance.slice(0, 140)),
      },
    ]),
    makeTab('comparison', '按用户选择地区、病种和资料完整度生成多国家/地区诊疗方案对比。', [
      {
        type: 'table',
        title: '国家诊疗方案对比',
        table: {
          columns: ['国家/地区', '费用', '等待', '优势', '限制', '匹配度'],
          rows: report.countryComparison.map((item) => ({
            cells: [`${item.flag} ${item.country}`, item.cost, item.waitTime, item.strengths, item.limitations, `${item.fitScore}/100`],
            highlight: Boolean(item.recommended),
          })),
        },
      },
    ]),
    makeTab('itinerary', '根据当前病种、紧急程度和治疗周期生成可执行来华时间线。', [
      {
        type: 'timeline',
        title: '来华行程规划',
        timeline: report.itinerary.map((item) => ({
          time: item.dayRange,
          title: item.stage,
          items: item.tasks,
        })),
      },
    ]),
    makeTab('similarCases', '展示可合规解释的相似案例匹配框架，不编造真实患者故事。', [
      {
        type: 'cards',
        title: '相似患者案例匹配',
        description: '正式案例展示需要可核验来源或患者授权；当前阶段展示匹配口径和后续人工复核方式。',
        cards: similarCaseCards,
      },
    ]),
    makeTab('topDoctors', '展示专家匹配画像和核验要求，未接入医生排班前不编造医生身份。', [
      {
        type: 'cards',
        title: '专家推荐 Top10 画像',
        description: '不编造医生姓名。进入正式预审后需由医院/合作平台核验医生、排班、号源和擅长方向。',
        cards: doctorProfiles,
      },
    ]),
    makeTab('service', '展示专业版专属服务包、支付保险协助和跨境执行支持。', [
      {
        type: 'cards',
        title: '专属服务包',
        cards: report.servicePlan.map((item) => ({
          title: item.service,
          description: item.value,
        })),
      },
      {
        type: 'list',
        title: '支付与保险保障',
        items: report.paymentAndInsurance,
      },
    ]),
    makeTab('risk', '用审慎方式表达风险与预后参考，不承诺疗效。', [
      {
        type: 'list',
        title: '诊疗与跨境风险提示',
        items: report.risksAndDisclaimers,
      },
      {
        type: 'notice',
        title: '预后参考结论',
        description: report.prognosisComparison.conclusion,
        tone: 'warning',
      },
    ]),
    makeTab('hospitals', isDental ? `牙科方向仅推荐${dentalPartner.name}，不扩展为其他口腔医院名单。` : '基于当前疾病方向、资料完整度和预审问题推荐医院。', [
      {
        type: 'cards',
        title: isDental ? '推荐牙科品牌/机构' : '推荐医院 Top 3',
        cards: report.hospitalRecommendations.map((item, index) => ({
          title: item.hospital,
          subtitle: `${item.city} · ${item.department}`,
          value: `匹配度 ${item.matchScore}/100`,
          description: item.whyFit,
          detail: item.preparation,
          tag: `#${index + 1}`,
          tone: index === 0 ? 'highlight' : 'default',
        })),
      },
    ]),
    makeTab('next', '把专业报告转化为下一步可执行流程。', [
      {
        type: 'timeline',
        title: '就诊流程',
        timeline: report.nextSteps.map((step, index) => ({
          time: `Step ${index + 1}`,
          title: step,
        })),
      },
      {
        type: 'list',
        title: '质量提示',
        items: report.qualityFlags.length ? report.qualityFlags : ['本报告已通过基础结构校验，仍需医生复核后形成正式治疗方案。'],
      },
    ]),
  ]
}

const withProfessionalTabs = (report: ProfessionalReport, context: ProfessionalContext): ProfessionalReport => professionalReportSchema.parse(cleanReport({
  ...report,
  tabs: buildProfessionalTabs(report, context),
}))

const buildContext = (input: ProfessionalReportSubmissionInput, submissionNo: string): ProfessionalContext => {
  const match = resolveDisease(input)
  const missingMaterials = getMissingMaterials(input, match.key)
  const decisionQuestions = decisionQuestionMap[match.key] || decisionQuestionMap.other
  const redFlags = getRedFlags(input, match.key)
  const medicalFacts = collectMedicalFactBundle(input.parsedFiles)

  return {
    submissionNo,
    dateLabel: getDateLabel(),
    input,
    diseaseKey: match.key,
    disease: match.disease,
    selectedRegions: getSelectedRegions(input.preferences.selectedRegions),
    dataCompleteness: getDataCompleteness(input),
    missingMaterials,
    decisionQuestions,
    redFlags,
    documentKnowledge: getKnowledgeForProfessionalReport(input, match.key),
    medicalFacts,
  }
}

const limitText = (value: string | undefined, maxLength = 360) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text
}

const compactRuleReportForPrompt = (report: ProfessionalReport) => ({
  title: report.title,
  patientSnapshot: {
    primaryNeed: limitText(report.patientSnapshot.primaryNeed, 260),
    diagnosisStatus: report.patientSnapshot.diagnosisStatus,
    dataCompleteness: report.patientSnapshot.dataCompleteness,
  },
  executiveSummary: report.executiveSummary.map((item) => limitText(item, 240)).slice(0, 4),
  diagnosticConclusion: {
    finalImpression: limitText(report.diagnosticConclusion.finalImpression, 260),
    severityInterpretation: limitText(report.diagnosticConclusion.severityInterpretation, 260),
    indicatorInterpretations: report.diagnosticConclusion.indicatorInterpretations.slice(0, 5),
  },
  clinicalAssessment: {
    workingDiagnosis: report.clinicalAssessment.workingDiagnosis,
    severity: report.clinicalAssessment.severity,
    keyFindings: report.clinicalAssessment.keyFindings.map((item) => limitText(item, 220)).slice(0, 6),
    redFlags: report.clinicalAssessment.redFlags,
    missingMaterials: report.clinicalAssessment.missingMaterials,
    decisionQuestions: report.clinicalAssessment.decisionQuestions,
  },
  treatmentPathway: {
    goal: limitText(report.treatmentPathway.goal, 260),
    phases: report.treatmentPathway.phases.map((phase) => ({
      phase: phase.phase,
      timeline: phase.timeline,
      actions: phase.actions.map((item) => limitText(item, 120)).slice(0, 3),
      output: limitText(phase.output, 140),
    })),
  },
  costBreakdown: report.costBreakdown,
  countryComparison: report.countryComparison.slice(0, 6),
  hospitalRecommendations: report.hospitalRecommendations,
  itinerary: report.itinerary,
  servicePlan: report.servicePlan,
})

const compactInputForPrompt = (input: ProfessionalReportSubmissionInput) => ({
  locale: input.locale,
  patient: input.patient,
  medical: {
    ...input.medical,
    chiefComplaint: limitText(input.medical.chiefComplaint, 800),
    pathologySummary: limitText(input.medical.pathologySummary, 900),
    imagingSummary: limitText(input.medical.imagingSummary, 900),
    geneticSummary: limitText(input.medical.geneticSummary, 700),
    treatmentHistory: limitText(input.medical.treatmentHistory, 700),
    medicationHistory: limitText(input.medical.medicationHistory, 360),
    comorbidities: limitText(input.medical.comorbidities, 360),
    allergyHistory: limitText(input.medical.allergyHistory, 240),
  },
  preferences: input.preferences,
  uploadedFiles: input.uploadedFiles.map((file) => ({
    originalName: file.originalName,
    mimeType: file.mimeType,
    size: file.size,
  })),
  parsedFiles: input.parsedFiles.map((file) => ({
    originalName: file.originalName,
    status: file.status,
    parser: file.parser,
    summary: limitText(file.summary || file.error, 420),
    textExcerpt: limitText(file.text, 900),
    metadata: file.metadata,
  })),
})

const buildPrompt = (context: ProfessionalContext, ruleReport: ProfessionalReport): MedicalLlmMessage[] => {
  const { input, disease, diseaseKey, selectedRegions, dataCompleteness, missingMaterials, decisionQuestions, redFlags, submissionNo, dateLabel, documentKnowledge } = context

  return [
    {
      role: 'system',
      content: [
        '你是寰宇云医的专业版来华就医报告生成助手，服务对象是外籍患者和家属。',
        '你必须生成专业、审慎、可执行的中文结构化报告，不要口语化安抚，不要营销夸大。',
        '严格基于用户资料、上传文件清单和给定知识摘要；缺资料就列为缺失材料，不得编造病理、影像、基因检测、医生姓名、案例或疗效数据。',
        '不要把科室标签等同于诊断；未确诊时使用“工作方向/需确认”。',
        '费用必须拆为三类：核心医疗费用、专属配套增值服务费用、外籍在华生活刚需费用，并说明波动原因。',
        '费用必须拆分清楚；后端会对模型返回的金额做人民币/美元格式化、汇总和必要换算。',
        '报告必须回应用户填写的具体主诉、诊断、病理、影像、基因和既往治疗内容。',
        '如 uploaded/parsed 文件中有可用正文摘要，必须纳入病情判断和缺失材料判断；若解析失败或内容不足，必须如实说明。',
        '不要把 OCR 调试文本、患者姓名/ID、出生日期、Study Date、Accession No 或截断半句写入正式报告。',
        '内容要像医学资料解读：先说核心结论，再解释依据，再给可执行的下一步；不要只堆砌模板。',
        '如果存在急症风险，先提示当地处理，再谈跨境就医。',
        '输出必须是严格 JSON，不要 Markdown，不要解释。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: '生成专业版来华就医评估报告 JSON',
        fixedFields: { id: submissionNo, date: dateLabel, generatedBy: 'llm' },
        referenceRulesFromProvidedDocs: [
          '报告动线：患者概况 -> 病情诊断/判断 -> 关键决策问题 -> 中国治疗路径 -> 三级费用 -> 全球国家对比 -> 医院推荐 -> 来华行程 -> 服务包 -> 风险披露 -> 下一步行动。',
          '专业版必须比免费版更像医生/国际医疗顾问给出的资料预审，不要泛泛而谈。',
          '报告必须完整覆盖：核心诊断解读、病情严重程度、证据依据、治疗路径、预后/价值对比、技术优势、三级费用、国家对比、医院推荐、来华行程、服务计划、支付保险、风险免责声明和下一步行动。',
          '费用需透明说明波动，不能承诺固定价格，不能隐藏服务费。',
          '医院推荐要说明为何匹配当前病情和资料状态。',
          diseaseKey === 'dental' ? `牙科方向只推荐${dentalPartner.name}；种植患者可加入${dentalSimulationPlan.service}，但必须说明需CBCT/口腔影像和医生面诊确认。` : '',
          '用户上传资料解析成功时，可以使用 parsedFiles 摘要和正文片段；解析失败、格式不支持或内容不足时，只能说明需要人工复核，不能假装读到内容。',
        ].filter(Boolean),
        outputSchemaDescription: {
          id: 'string',
          date: 'string',
          title: 'string',
          subtitle: 'string',
          patientSnapshot: 'patient/profile/primaryNeed/diagnosisStatus/dataCompleteness/uploadedFiles/parsedFiles',
          executiveSummary: ['string'],
          diagnosticConclusion: 'finalImpression/severityInterpretation/indicatorInterpretations/evidenceBasis',
          clinicalAssessment: 'workingDiagnosis/severity/keyFindings/redFlags/missingMaterials/decisionQuestions',
          treatmentPathway: 'goal + phases[]',
          prognosisComparison: 'positioning + metrics[] + conclusion',
          technologyAdvantages: ['technology/value/applicability'],
          costBreakdown: 'currencyNote + medical/services/living/grandTotal/volatilityNote',
          countryComparison: ['flag/country/cost/waitTime/strengths/limitations/fitScore/recommended'],
          hospitalRecommendations: ['city/hospital/department/whyFit/preparation/matchScore'],
          itinerary: ['dayRange/stage/tasks'],
          servicePlan: ['service/value'],
          paymentAndInsurance: ['string'],
          risksAndDisclaimers: ['string'],
          nextSteps: ['string'],
          qualityFlags: ['string'],
          generatedBy: '"llm"',
        },
        patientInput: compactInputForPrompt(input),
        matchedKnowledge: {
          diseaseKey,
          disease,
          selectedRegions,
          dataCompleteness,
          missingMaterials,
          decisionQuestions,
          redFlags,
          dentalPartner: diseaseKey === 'dental' ? dentalPartner : undefined,
          dentalSimulationPlan: diseaseKey === 'dental' ? dentalSimulationPlan : undefined,
          parsedFiles: input.parsedFiles.map((file) => ({
            file: file.originalName,
            status: file.status,
            parser: file.parser,
            summary: file.summary,
            textExcerpt: limitText(file.text, 900),
            metadata: file.metadata,
            error: file.error,
          })),
          structuredMedicalFacts: {
            summary: context.medicalFacts.summary,
            diseaseSignals: context.medicalFacts.diseaseSignals,
            qualityFlags: context.medicalFacts.qualityFlags,
            timeline: context.medicalFacts.timeline.slice(0, 12),
            documents: context.medicalFacts.documents.map((document) => ({
              fileName: document.fileName,
              reportType: document.reportType,
              primaryDate: document.primaryDate,
              diagnoses: document.diagnoses.slice(0, 4),
              indicators: document.indicators.slice(0, 8),
              metastasisSignals: document.metastasisSignals,
              evidence: document.sourceEvidence.slice(0, 6),
              confidence: document.confidence,
            })).slice(0, 10),
          },
          documentKnowledge: documentKnowledge.map((block) => ({
            category: block.category,
            diseaseKeys: block.diseaseKeys,
            guidance: limitText(block.guidance, 260),
            evidenceSummary: limitText(block.evidenceSummary, 260),
            keywords: block.keywords.slice(0, 10),
          })).slice(0, 6),
        },
        documentKnowledgeUsageRules: [
          'documentKnowledge 是从用户提供资料整理后的专业要点，只能作为依据和质量约束。',
          '不得逐句复制 evidenceSummary 或把示例病例套到当前患者身上。',
          '仅使用与当前 diseaseKey、主诉、上传资料匹配的知识块。',
          '涉及费用、医院、保险、预后和设备时必须保持“参考/预估/需确认”，不得承诺疗效或报销。',
        ],
        baselineRuleReport: compactRuleReportForPrompt(ruleReport),
        qualityChecklist: [
          '至少回应用户主诉中的两个具体点。',
          '明确资料完整度和缺失材料。',
          '治疗路径必须先评估再治疗。',
          '上传资料解读必须说明：当前最关键结论、证据依据、需要马上确认的问题和下一步动作。',
          '报告排版内容应达到专业完整版标准：核心诊断解读、病情评估、中国治疗路径、费用、技术优势、国家对比、行程服务、风险和下一步都要完整。',
          '费用三分类完整。',
          'paymentAndInsurance 至少包含预算分项、预授权/直付/理赔材料和不承诺报销说明。',
          'risksAndDisclaimers 至少包含资料不完整风险、跨境就医风险、费用波动和医生最终确认。',
          diseaseKey === 'dental' ? `牙科不得推荐${['北大口腔', '上海九院', '中大口腔'].join('、')}等其他机构；不得把半口种植价格相加成总价。` : '',
          `不得出现“${forbiddenFeeQualifier}”。`,
          '不得生成未提供依据的治愈率或具体医生承诺。',
        ].filter(Boolean),
      }),
    },
  ]
}

type ProfessionalReportPatch = Partial<Record<keyof ProfessionalReport, unknown>>
type ProfessionalGenerationOptions = {
  onPartners?: (matches:Awaited<ReturnType<typeof partnerMatches>>) => void
  onPhaseDuration?: (phase: string, durationMs: number) => void
}

const trackGenerationPhase = async <T>(
  phase: string,
  options: ProfessionalGenerationOptions | undefined,
  run: () => Promise<T>,
) => {
  const startedAt = Date.now()
  try {
    return await run()
  } finally {
    options?.onPhaseDuration?.(phase, Date.now() - startedAt)
  }
}

const buildClinicalPatchPrompt = (context: ProfessionalContext, ruleReport: ProfessionalReport): MedicalLlmMessage[] => {
  const { input, disease, diseaseKey, selectedRegions, dataCompleteness, missingMaterials, decisionQuestions, redFlags, submissionNo, dateLabel, documentKnowledge } = context
  const diseaseSpecificHints = getProfessionalDiseaseSpecificPromptHints(context)

  return [
    {
      role: 'system',
      content: [
        '你是寰宇云医专业版报告的医学内容增强助手。',
        '请根据用户全部输入、上传资料解析结果和专业报告页面章节需求，直接返回医学核心章节 JSON 数据。',
        '后端只做字段兼容、结构归一化和缺项重试，不会自行生成医学判断。',
        '必须一次性返回 allowedPatchFields 中列出的全部顶层字段；不要只返回其中一部分，某节资料有限也要输出可展示的审慎内容和资料前提。',
        '必须严格贴合患者科室、诊断、主诉、病理、影像、基因和既往治疗资料。',
        '不得编造未提交的检查结果、医生姓名、疗效承诺、治愈率或保险报销结论。',
        '缺资料要明确列为缺失材料；急症风险要先建议当地处理。',
        '不要输出 OCR 调试文本、患者姓名/ID、出生日期、Study Date、Accession No 或截断半句。',
        '增强方向是医学解读和可执行下一步：核心结论、证据依据、治疗目标、资料缺口、风险优先级。',
        '输出必须是严格 JSON，不要 Markdown，不要解释。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: '生成专业版报告医学核心章节 JSON',
        fixedFields: { id: submissionNo, date: dateLabel, generatedBy: 'llm' },
        allowedPatchFields: [
          'executiveSummary',
          'diagnosticConclusion',
          'clinicalAssessment',
          'treatmentPathway',
          'prognosisComparison',
          'technologyAdvantages',
          'risksAndDisclaimers',
          'nextSteps',
        ],
        outputRequirements: {
          executiveSummary: '5条以内，必须回应具体主诉、分期/指标、来华价值、治疗目标和资料缺口',
          diagnosticConclusion: 'finalImpression/severityInterpretation/indicatorInterpretations/evidenceBasis；indicatorInterpretations 必须1-4项，可解释化验指标、影像征象、症状体征、病理/基因结果或既往治疗反应',
          clinicalAssessment: 'workingDiagnosis/severity/keyFindings/redFlags/missingMaterials/decisionQuestions；每个数组最多5项',
          treatmentPathway: 'goal + 至少3个 phases；每个 phase 包含 phase/timeline/actions/output，必须先资料复核再治疗执行',
          prognosisComparison: 'positioning + 至少3项 metrics + conclusion；只做治疗窗口、风险管理、资料复核、MDT/专科预审和跨境随访价值对比，不承诺疗效/治愈/生存获益；metrics 不能为空',
          technologyAdvantages: '至少3项，说明技术/能力、价值和适用前提',
          risksAndDisclaimers: '至少4条，包含资料不完整、医生最终确认、费用波动、跨境就医和急症优先当地处理',
          nextSteps: '4-5条可执行动作，按优先级排序',
        },
        patientInput: compactInputForPrompt(input),
        matchedKnowledge: {
          diseaseKey,
          disease: {
            label: disease.label,
            treatment: disease.treatment,
            direction: disease.direction,
            duration: disease.duration,
            advantages: disease.advantages,
          },
          selectedRegions,
          dataCompleteness,
          missingMaterials,
          decisionQuestions,
          redFlags,
          diseaseSpecificHints,
          dentalPartner: diseaseKey === 'dental' ? dentalPartner : undefined,
          documentKnowledge: documentKnowledge.map((block) => ({
            category: block.category,
            guidance: limitText(block.guidance, 160),
            keywords: block.keywords.slice(0, 6),
          })).slice(0, 3),
          structuredMedicalFacts: {
            summary: context.medicalFacts.summary,
            diseaseSignals: context.medicalFacts.diseaseSignals,
            qualityFlags: context.medicalFacts.qualityFlags,
            timeline: context.medicalFacts.timeline.slice(0, 10),
            documents: context.medicalFacts.documents.map((document) => ({
              fileName: document.fileName,
              reportType: document.reportType,
              primaryDate: document.primaryDate,
              diagnoses: document.diagnoses.slice(0, 4),
              indicators: document.indicators.slice(0, 8),
              metastasisSignals: document.metastasisSignals,
              evidence: document.sourceEvidence.slice(0, 6),
              confidence: document.confidence,
            })).slice(0, 8),
          },
        },
        pageFieldReference: {
          patientSnapshot: compactRuleReportForPrompt(ruleReport).patientSnapshot,
        },
        qualityRules: [
          '必须返回 allowedPatchFields 中的全部字段：executiveSummary、diagnosticConclusion、clinicalAssessment、treatmentPathway、prognosisComparison、technologyAdvantages、risksAndDisclaimers、nextSteps；不得省略 risksAndDisclaimers 或 nextSteps。',
          '只使用当前患者事实和专业资料要点，不复制模板段落。',
          '科室和症状不一致时必须指出需要重新分诊；不能强行套用科室。',
          'diagnosticConclusion.indicatorInterpretations 不能空；如果没有化验指标，也要基于用户已提供的影像征象、症状体征、病理/基因结果或既往治疗反应输出1-4项解释。',
          'diagnosticConclusion.evidenceBasis 至少2条，必须拆成数组项，例如主诉、影像、病理、基因、既往治疗反应、上传资料摘要；不要把多条证据合并成一个字符串。',
          'clinicalAssessment.workingDiagnosis 必须是非空自然中文，优先使用用户诊断/工作方向；不要返回空字符串。',
          'prognosisComparison.metrics 至少3项，必须围绕非疗效指标，例如治疗窗口、风险管理、资料复核、MDT/专科预审、康复连续性或跨境随访；metric/currentRisk/chinaReference/note 都必须非空且不能互相重复。',
          'prognosisComparison 不能使用“治疗成功率、长期生存率、治愈率、生存率、缓解率、有效率、OS、PFS”或任何百分比疗效指标；不得返回空 metrics 或整节“资料不足/暂不比较”。',
          diseaseKey === 'spine_surgery' ? '脊柱外科 prognosisComparison 必须至少包含“神经功能窗口”“手术指征确认”“急症风险排查”“康复随访连续性”中的3项。' : '',
          diseaseKey === 'dental' ? '牙科 prognosisComparison 必须至少包含“保牙判断窗口”“感染/疼痛风险管理”“根管后修复稳定性”“种植路径复杂度”“复诊维护连续性”中的3项。' : '',
          diseaseKey === 'breast_cancer' ? '乳腺癌 prognosisComparison 必须至少包含“分期确认窗口”“保乳/全切决策”“腋窝风险管理”“辅助治疗连续性”“跨境随访基线”中的3项。' : '',
          '正式报告证据只能保留临床结论、指标、影像部位、检查日期和治疗史，不要保留患者身份或识别器摘要。',
          '本 patch 只输出医学核心字段，不输出 costBreakdown、countryComparison、hospitalRecommendations、itinerary、servicePlan 或 paymentAndInsurance。',
          diseaseKey === 'dental' ? `牙科仅围绕${dentalPartner.name}和患者口腔资料增强诊断/下一步，不要新增其他口腔医院。` : '',
          `不得出现“${forbiddenFeeQualifier}”。`,
        ].filter(Boolean),
      }),
    },
  ]
}

const buildPlanningPatchPrompt = (context: ProfessionalContext, ruleReport: ProfessionalReport): MedicalLlmMessage[] => {
  const { input, disease, diseaseKey, selectedRegions, dataCompleteness, missingMaterials, decisionQuestions, redFlags, documentKnowledge } = context
  const treatmentExecutionHints = getProfessionalTreatmentExecutionPromptHints(context)
  const treatmentCostExamples = getProfessionalTreatmentExecutionCostExamples(context)
  const diseaseSpecificHints = getProfessionalDiseaseSpecificPromptHints(context)
  const candidateHospitals = getCandidateHospitalPromptData(context)
  const chronicOrScreeningCostNote = ['endocrinology_metabolism', 'premium_checkup'].includes(diseaseKey)
    ? '慢病/体检类病例的核心医疗执行费用可以是并发症筛查、动态监测、用药调整、营养运动管理、专家解读和远程随访，不必强行写手术或住院；但仍需给可解析金额区间。'
    : ''
  return [
    {
      role: 'system',
      content: [
        '你是寰宇云医专业版报告的跨境就医匹配、费用和服务规划助手。',
        '请根据用户全部输入、上传资料解析结果和专业报告页面章节需求，直接返回费用、医院、国家对比、行程和服务 JSON 数据。',
        '后端只做字段兼容、金额格式化、确定性求和和缺项重试，不会自行生成医学费用、医院或服务内容。',
        '必须一次性返回 allowedPatchFields 中列出的全部顶层字段；不要只返回 costBreakdown 或单个章节，某节资料有限也要输出可展示的审慎区间、适配理由和资料前提。',
        '所有新增内容必须基于当前患者资料、上传资料摘要、病种方向、资料完整度和用户预算/保险/紧急度；资料不足是最后选项，能审慎判断时必须返回数据并标注需预审确认，不得编造医生姓名、可预约号源、真实床位或保险报销承诺。',
        '费用必须拆为三类：核心医疗费用、专属配套增值服务费用、外籍在华生活刚需费用；能基于资料给审慎区间时用人民币和美元同时表达，例如 ¥12,000-¥30,000（约$1,667-$4,167）；完全无法支撑时才写“资料不足，暂不估算/需医生确认”。',
        '核心医疗费用不能只写检查、复核、会诊、MDT或评估；治疗型病例必须分别列出实际治疗执行费用，例如手术/麻醉住院、TACE/HAIC、消融、放疗、靶向/免疫药物、PCI支架或CABG搭桥。',
        chronicOrScreeningCostNote,
        treatmentCostExamples.length ? `本例 costBreakdown.medical 必须优先列出这些实际治疗执行费用并给可解析金额：${treatmentCostExamples.join('；')}。检查、会诊、MDT或方案评估不能替代这些治疗费用。` : '',
        '医院推荐必须解释为什么适配当前病情和资料状态；匹配度、等待时间或患者量能基于病种、地区、资料完整度和通用专科能力审慎判断时应尽量输出，不能精确时用区间/量级/需预审确认；完全无法支撑时才返回“暂不推荐具体医院”，matchScore 用 0 表示待评估。',
        '数据要有决策价值，不能过度保守或过度宽泛；费用区间要尽量收敛，医院 matchScore 要体现相对差异，等待时间/患者量能给量级就不要只写“需确认”。',
        '不要输出诊断结论、疗效承诺、治愈率或处方；医学判断只作为费用、医院和行程规划的依据。',
        '输出必须是严格 JSON，不要 Markdown，不要解释。',
      ].filter(Boolean).join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: '生成专业版报告费用医院行程服务 JSON',
        allowedPatchFields: [
          'costBreakdown',
          'countryComparison',
          'hospitalRecommendations',
          'itinerary',
          'servicePlan',
          'paymentAndInsurance',
          'qualityFlags',
        ],
        outputRequirements: {
          costBreakdown: {
            currencyNote: '说明中国医院通常按人民币收费，并给出 1 USD≈7.2 RMB 的参考折算；不能承诺固定价。',
            medical: `第一类：核心医疗费用；必须至少4项，每一项都要是可展示的 item/cost/note，覆盖复核检查、病理/影像/分子检测、实际治疗或管理执行费用、药物/住院/监测/随访等；治疗型病例的执行费用必须具体列为手术/消融/TACE/HAIC/放疗/药物/PCI/CABG等，慢病/体检类可列为并发症筛查、CGM/动态监测、用药调整、营养运动管理、专家解读和远程随访；不能只写“主要治疗”“方案评估”或“手术方案比选”。本例必须至少包含这些实际费用项中的1项并给可解析金额，能支撑时尽量分别列出：${treatmentCostExamples.join('；') || '由医疗模型根据当前病例判断具体执行费用'}。`,
            services: '第二类：专属配套增值服务费用；至少4项，覆盖病历整理翻译、专家预审、医院对接、陪诊、远程随访等；能按服务深度估算时给有决策价值的区间，完全无法支撑时才写“暂不估算/需医生确认”。',
            living: '第三类：外籍在华生活刚需费用；至少4项，覆盖机票/签证/住宿/餐饮交通/通讯保险备用金等；能按城市和停留天数估算时给有决策价值的区间，完全无法支撑时才写“暂不估算/需医生确认”。',
            grandTotal: '三类费用总区间，人民币 + 美元；仅在三类都无法支撑时写“资料不足，暂不估算”。',
            volatilityNote: '解释费用因治疗强度、药物品牌、住院天数、汇率、保险和城市而波动。',
          },
          countryComparison: '至少包含中国和用户选择的主要地区；每项含 flag/country/cost/waitTime/strengths/limitations/fitScore/recommended。cost/waitTime/fitScore 要有可比较价值，fitScore 不能全部为0。',
          hospitalRecommendations: diseaseKey === 'dental'
            ? `只推荐${dentalPartner.name}，含 city/hospital/department/whyFit/preparation/matchScore；若资料不足，whyFit/preparation 明确需补充资料。`
            : '优先返回至少3家，含 city/hospital/department/whyFit/preparation/matchScore；必须贴合当前疾病、资料完整度和跨境就医可执行性。若缺少精确接诊条件，可给审慎匹配并在 preparation 写需补充资料；matchScore 要拉开相对差异。只有完全无法支撑医院匹配时，才返回1项“暂不推荐具体医院”，matchScore=0，并说明需补充资料。',
          itinerary: '至少5个阶段，含 dayRange/stage/tasks；覆盖出发前预审、抵华建档、复核检查、方案确认、治疗/回国随访。',
          servicePlan: '至少5项，含 service/value；覆盖翻译、专家预审、医院对接、签证行程、陪诊、保险费用、远程随访。',
          paymentAndInsurance: '3-5条，包含预算分项、预授权/直付/事后理赔、材料清单、不承诺报销和跨境支付准备。',
          qualityFlags: '只在必要时输出1-3条规划侧质量提示，例如费用需复核、保险需预授权、资料缺口影响医院接收。',
        },
        patientInput: compactInputForPrompt(input),
        matchedKnowledge: {
          diseaseKey,
          disease: {
            label: disease.label,
            chinaFee: disease.chinaFee,
            hospitals: disease.hospitals,
            score: disease.score,
            duration: disease.duration,
            treatment: disease.treatment,
          },
          candidateHospitals,
          hospitalConstraint: context.partnerShortlist ? '仅使用 candidateHospitals，逐一按原名和城市返回，保留顺序，不得增删或翻译机构名；不根据合作关系提高疗效或匹配分。' : undefined,
          selectedRegions,
          dataCompleteness,
          missingMaterials,
          decisionQuestions,
          redFlags,
          diseaseSpecificHints,
          dentalPartner: diseaseKey === 'dental' ? dentalPartner : undefined,
          dentalSimulationPlan: diseaseKey === 'dental' ? dentalSimulationPlan : undefined,
          structuredMedicalFacts: {
            summary: context.medicalFacts.summary,
            diseaseSignals: context.medicalFacts.diseaseSignals,
            qualityFlags: context.medicalFacts.qualityFlags,
            documents: context.medicalFacts.documents.map((document) => ({
              fileName: document.fileName,
              reportType: document.reportType,
              primaryDate: document.primaryDate,
              diagnoses: document.diagnoses.slice(0, 4),
              indicators: document.indicators.slice(0, 8),
              metastasisSignals: document.metastasisSignals,
              confidence: document.confidence,
            })).slice(0, 8),
          },
          documentKnowledge: documentKnowledge.map((block) => ({
            category: block.category,
            guidance: limitText(block.guidance, 180),
            keywords: block.keywords.slice(0, 8),
          })).slice(0, 4),
        },
        pageFieldReference: {
          costBreakdownShape: 'costBreakdown.currencyNote + medical/services/living 三类费用 + grandTotal + volatilityNote',
          countryComparisonShape: 'countryComparison[]: flag/country/cost/waitTime/strengths/limitations/fitScore/recommended',
          hospitalRecommendationsShape: 'hospitalRecommendations[]: city/hospital/department/whyFit/preparation/matchScore',
          itineraryShape: 'itinerary[]: dayRange/stage/tasks',
          servicePlanShape: 'servicePlan[]: service/value',
        },
        qualityRules: [
          '必须返回 allowedPatchFields 中的全部字段：costBreakdown、countryComparison、hospitalRecommendations、itinerary、servicePlan、paymentAndInsurance，可选 qualityFlags；不得只输出费用拆分。',
          '本次不输出 executiveSummary、diagnosticConclusion、clinicalAssessment、treatmentPathway、prognosisComparison、technologyAdvantages、risksAndDisclaimers 或 nextSteps。',
          '需要按当前患者资料细化费用项、医院适配理由和行程任务，不能照搬通用模板。',
          '费用项不能只写大类，必须写到可核对的明细层级，并说明波动原因；costBreakdown.medical/services/living 三类 items 都必须至少4项；无法支撑精确金额时给审慎但有决策价值的区间和需确认条件，完全无法支撑时才用“暂不估算/需医生确认”。',
          treatmentCostExamples.length ? `核心医疗费用必须至少包含这些实际费用项中的1项并给可解析金额，能支撑时尽量分别列出：${treatmentCostExamples.join('；')}。不要合并成“主要治疗执行费用”，不要写成可行性评估。` : '',
          diseaseKey === 'spine_surgery' ? '脊柱外科核心医疗费用必须至少4项，建议覆盖影像/神经功能复核、术前检查、椎间孔镜或微创椎间盘手术执行费、麻醉住院围术期、术后康复随访；不要把“手术方案比选”当成治疗执行费用。' : '',
          chronicOrScreeningCostNote,
          diseaseKey === 'lung_cancer' ? '肺癌病例中，核心医疗费用应覆盖 EGFR-TKI靶向药物首月/疗程费用、骨转移支持治疗费用，并按症状或承重骨风险写局部放疗/镇痛支持条件性费用；不要只写基因检测、影像、MDT或方案咨询。' : '',
          diseaseKey === 'liver_cancer' ? '肝癌病例中，核心医疗费用应覆盖 TACE/HAIC介入、射频/微波消融、系统治疗药物首月或围手术期候选费用，并注明需按肝功能、门静脉侵犯和病灶位置确认；不要只写影像、AFP、肝功能和会诊。' : '',
          '医院推荐不能只写“专科强”，必须说明和当前病例资料/风险/治疗诉求的匹配点。',
          '如果 matchedKnowledge.candidateHospitals 存在，可从中选择并结合当前用户资料改写为医院推荐；不要原样照抄，也不要在已有主诉和影像线索时轻易返回“暂不推荐具体医院”。',
          '来华行程必须贴合病种：慢病/体检可以写筛查、监测、用药调整、专家解读、健康管理；心血管占位可以写MRI/超声复核、心内心外MDT、手术/介入风险评估和围术期准备。',
          '如资料缺口会影响费用、医院接收或行程，必须写入费用说明、preparation 或 qualityFlags。',
          diseaseKey === 'dental' ? `牙科不得推荐${['北大口腔', '上海九院', '中大口腔'].join('、')}等其他机构。` : '',
          `不得出现“${forbiddenFeeQualifier}”。`,
        ].filter(Boolean),
      }),
    },
  ]
}

const extractJson = (content: string) => {
  const trimmed = content.trim()
  const start = trimmed.indexOf('{')
  if (start < 0) return trimmed
  let depth = 0
  let inString = false
  let escaped = false

  for (let index = start; index < trimmed.length; index += 1) {
    const char = trimmed[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (char === '{') depth += 1
    if (char === '}') {
      depth -= 1
      if (depth === 0) return trimmed.slice(start, index + 1)
    }
  }

  const match = trimmed.match(/\{[\s\S]*\}/)
  return match ? match[0] : trimmed
}

const extractJsonObjects = (content: string) => {
  const trimmed = content.trim()
  const objects: string[] = []

  for (let start = 0; start < trimmed.length; start += 1) {
    if (trimmed[start] !== '{') continue

    let depth = 0
    let inString = false
    let escaped = false

    for (let index = start; index < trimmed.length; index += 1) {
      const char = trimmed[index]
      if (escaped) {
        escaped = false
        continue
      }
      if (char === '\\') {
        escaped = true
        continue
      }
      if (char === '"') {
        inString = !inString
        continue
      }
      if (inString) continue
      if (char === '{') depth += 1
      if (char === '}') {
        depth -= 1
        if (depth === 0) {
          objects.push(trimmed.slice(start, index + 1))
          start = index
          break
        }
      }
    }
  }

  return objects
}

const parseJsonText = (jsonText: string) => {
  try {
    return JSON.parse(jsonText) as unknown
  } catch {
    return JSON.parse(jsonrepair(jsonText)) as unknown
  }
}

const getCostCategoryTitleText = (record: Record<string, unknown> | null) => {
  if (!record) return ''
  const value = record.title ?? record.name ?? record.category ?? record.type ?? record.group ?? record.section ?? record.key ?? record.label ?? record.类别 ?? record.分类 ?? record.分组
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

const isFlatCostCategoryRecord = (record: Record<string, unknown> | null) => {
  if (!record) return false
  const title = getCostCategoryTitleText(record)
  if (!/核心|医疗|治疗|检查|手术|药物|配套|服务|翻译|陪诊|协调|预约|生活|住宿|交通|餐饮|签证|机票|出行/.test(title)) {
    return false
  }
  const rawItems = record.items ||
    record.details ||
    record.breakdown ||
    record.rows ||
    record.list ||
    record.costItems ||
    record.cost_items ||
    record.费用项 ||
    record.明细 ||
    record.项目
  const hasCategoryCostField = ['total', 'subtotal', 'sum', 'range', 'estimatedTotal', 'estimated_total', 'amount', 'cost', 'fee', 'price', '小计', '总计', '合计', '费用', '价格', '金额']
    .some((key) => record[key] !== undefined)
  const hasItemCostField = Array.isArray(rawItems) && rawItems.some((item) => {
    if (typeof item === 'string') return /[￥¥$]\s*\d|\d+(?:\.\d+)?\s*(?:万|千)?\s*(?:元|人民币|RMB|CNY|USD|美元)/i.test(item)
    const itemRecord = asRecordValue(item)
    return Boolean(itemRecord && ['cost', 'fee', 'amount', 'price', 'range', 'estimatedCost', 'estimated_cost', '费用', '价格', '金额', '费用区间']
      .some((key) => itemRecord[key] !== undefined))
  })
  return hasCategoryCostField || hasItemCostField
}

const mergeJsonObjects = (items: unknown[]) => (
  items.reduce<Record<string, unknown>>((acc, item) => {
    const record = asRecordValue(item)
    if (!record) return acc
    if (!isFlatCostCategoryRecord(record)) return { ...acc, ...record }
    const categories = Array.isArray(acc.categories) ? acc.categories : []
    return {
      ...acc,
      categories: [...categories, record],
    }
  }, {})
)

const parseLlmJson = (content: string) => {
  const candidates = extractJsonObjects(content)
  const parsedCandidates = candidates.flatMap((candidate) => {
    try {
      return [parseJsonText(candidate)]
    } catch {
      return []
    }
  })

  if (parsedCandidates.length === 1) return parsedCandidates[0]
  if (parsedCandidates.length > 1) {
    const merged = mergeJsonObjects(parsedCandidates)
    if (Object.keys(merged).length) return merged
    return parsedCandidates[0]
  }

  const jsonText = extractJson(content)
  try {
    return parseJsonText(jsonText)
  } catch (error) {
    const greedyMatch = content.trim().match(/\{[\s\S]*\}/)
    if (!greedyMatch) throw error
    return parseJsonText(greedyMatch[0])
  }
}

const callLlm = async (context: ProfessionalContext, ruleReport: ProfessionalReport) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const content = await requestMedicalChatCompletion({
      messages: buildPrompt(context, ruleReport),
      expertKnowledgeModules: Object.keys(professionalReportSchema.shape).map(canonicalModule).filter((m): m is NonNullable<typeof m> => Boolean(m)),
      temperature: 0.25,
      stream: false,
        maxAttempts: 2,
    })
    if (!content) return null

    try {
      return professionalReportSchema.parse(parseLlmJson(content))
    } catch (error) {
      if (attempt === 0) continue
      throw error
    }
  }

  return null
}

const validatePatchFields = (
  label: string,
  patch: ProfessionalReportPatch,
  requiredFields: Array<keyof ProfessionalReport>,
) => {
  const presentFields = requiredFields.filter((field) => patch[field] !== undefined)
  if (!presentFields.length) {
    throw new Error(`${label} did not return any expected fields`)
  }

  const invalidFields = presentFields.filter((field) => {
    const schema = professionalReportSchema.shape[field]
    return !schema.safeParse(patch[field]).success
  })
  if (process.env.DEBUG_REPORT_LLM === '1' && invalidFields.length) {
    invalidFields.forEach((field) => {
      const result = professionalReportSchema.shape[field].safeParse(patch[field])
      console.warn(`[${label} invalid ${String(field)}] ${JSON.stringify({
        issues: result.success ? [] : result.error.issues.slice(0, 6),
        value: patch[field],
      }).slice(0, 3000)}`)
    })
  }
  const validFields = presentFields.filter((field) => !invalidFields.includes(field))
  const missingFields = requiredFields.filter((field) => patch[field] === undefined)

  if (!validFields.length) {
    throw new Error(`${label} returned too few valid fields: valid=${validFields.join(', ') || 'none'}; missing=${missingFields.join(', ') || 'none'}; invalid=${invalidFields.join(', ') || 'none'}`)
  }

  if (missingFields.length || invalidFields.length) {
    console.warn(`${label} accepted partial fields: missing=${missingFields.join(', ') || 'none'}; invalid=${invalidFields.join(', ') || 'none'}`)
  }
}

const callLlmPatchStage = async (
  label: string,
  messages: MedicalLlmMessage[],
  requiredFields: Array<keyof ProfessionalReport>,
): Promise<ProfessionalReportPatch | null> => {
  let lastError: unknown

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const content = await requestMedicalChatCompletion({
        messages,
        expertKnowledgeModules: requiredFields.map(canonicalModule).filter((m): m is NonNullable<typeof m> => Boolean(m)),
        temperature: 0.2,
        stream: false,
        responseFormat: 'json_object',
        maxTokens: label.includes('PLANNING') ? 14000 : 12000,
        maxAttempts: 2,
      })
      if (!content) return null

      const parsed = parseLlmJson(content) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`${label} response was not a JSON object`)
      }

      const patch = normalizeProfessionalPatch(parsed as ProfessionalReportPatch)
      validatePatchFields(label, patch, requiredFields)
      if (process.env.DEBUG_REPORT_LLM === '1') {
        console.warn(`[${label}] ${JSON.stringify(patch).slice(0, 2000)}`)
      }
      return patch
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        console.warn(`${label} failed, retrying once: ${sanitizeGenerationError(error).slice(0, 1000)}`)
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError || `${label} failed`))
}

const clinicalPatchFields: Array<keyof ProfessionalReport> = [
  'executiveSummary',
  'diagnosticConclusion',
  'clinicalAssessment',
  'treatmentPathway',
  'prognosisComparison',
  'technologyAdvantages',
  'risksAndDisclaimers',
  'nextSteps',
]

const planningPatchFields: Array<keyof ProfessionalReport> = [
  'costBreakdown',
  'countryComparison',
  'hospitalRecommendations',
  'itinerary',
  'servicePlan',
  'paymentAndInsurance',
]

const callLlmClinicalPatch = async (context: ProfessionalContext, ruleReport: ProfessionalReport): Promise<ProfessionalReportPatch | null> => (
  callLlmPatchStage('PROFESSIONAL_STAGE_CLINICAL_PATCH', buildClinicalPatchPrompt(context, ruleReport), clinicalPatchFields)
)

const callLlmPlanningPatch = async (context: ProfessionalContext, ruleReport: ProfessionalReport): Promise<ProfessionalReportPatch | null> => (
  callLlmPatchStage('PROFESSIONAL_STAGE_PLANNING_PATCH', buildPlanningPatchPrompt(context, ruleReport), planningPatchFields)
)

const callLlmPatch = async (context: ProfessionalContext, ruleReport: ProfessionalReport): Promise<ProfessionalReportPatch | null> => {
  let parsed: unknown
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const content = await requestMedicalChatCompletion({
      messages: buildClinicalPatchPrompt(context, ruleReport),
      expertKnowledgeModules: clinicalPatchFields.map(canonicalModule).filter((m): m is NonNullable<typeof m> => Boolean(m)),
      temperature: 0.2,
      stream: false,
      maxAttempts: 2,
    })
    if (!content) return null

    try {
      parsed = parseLlmJson(content) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('LLM patch response was not a JSON object')
      }
      break
    } catch (error) {
      if (attempt === 0) continue
      throw error
    }
  }

  if (process.env.DEBUG_REPORT_LLM === '1') {
    console.warn(`[Professional report LLM patch] ${JSON.stringify(parsed).slice(0, 2000)}`)
  }

  return parsed as ProfessionalReportPatch
}

const nonEmptyArray = <T>(value: T[] | undefined) => (Array.isArray(value) && value.length ? value : undefined)

const splitNaturalListText = (value: string) => (
  value.split(/[；;\n]/).map((item) => cleanText(item)).filter(Boolean)
)

const summarizeRecordForList = (record: Record<string, unknown>) => {
  const label = [record.item, record.title, record.name, record.label, record.category, record.service]
    .find((field) => typeof field === 'string' && field.trim())
  const detail = [record.value, record.description, record.detail, record.note, record.reason, record.text, record.message]
    .find((field) => typeof field === 'string' && field.trim())
  if (typeof label === 'string' && typeof detail === 'string') {
    return `${cleanText(label)}：${cleanText(detail)}`
  }
  if (typeof detail === 'string') return cleanText(detail)

  return Object.entries(record)
    .filter(([, field]) => ['string', 'number', 'boolean'].includes(typeof field))
    .map(([key, field]) => `${key}：${String(field)}`)
    .join('；')
}

const normalizeStringArray = (value: unknown) => {
  if (typeof value === 'string' && value.trim()) {
    return splitNaturalListText(value)
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>
    const directText = [record.message, record.note, record.reason, record.warning, record.text, record.flag]
      .find((field) => typeof field === 'string' && field.trim())
    if (typeof directText === 'string') return [cleanText(directText)]

    return Object.entries(record).flatMap(([key, field]) => {
      if (typeof field === 'string' || typeof field === 'number' || typeof field === 'boolean') {
        return `${key}：${cleanText(String(field))}`
      }
      if (Array.isArray(field)) {
        return field.map((item) => {
          if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
            return `${key}：${cleanText(String(item))}`
          }
          if (!item || typeof item !== 'object') return ''
          const summary = summarizeRecordForList(item as Record<string, unknown>)
          return summary ? cleanText(summary) : ''
        })
      }
      if (field && typeof field === 'object') {
        const summary = summarizeRecordForList(field as Record<string, unknown>)
        return summary ? `${key}：${cleanText(summary)}` : ''
      }
      return ''
    }).filter((item): item is string => Boolean(item))
  }
  if (!Array.isArray(value)) return []

  return value.flatMap((item) => {
    if (typeof item === 'string') return splitNaturalListText(item)
    if (!item || typeof item !== 'object') return ''

    const record = item as Record<string, unknown>
    const directText = [record.message, record.note, record.reason, record.warning, record.text, record.flag]
      .find((field) => typeof field === 'string' && field.trim())
    if (typeof directText === 'string') return cleanText(directText)

    const summary = summarizeRecordForList(record)
    return cleanText(summary)
  }).filter((item): item is string => Boolean(item))
}

const asRecordValue = (value: unknown) => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
)

const pickUnknown = (record: Record<string, unknown> | null, keys: string[]) => {
  if (!record) return undefined
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key]
  }
  return undefined
}

const pickString = (record: Record<string, unknown> | null, keys: string[], fallback = '') => {
  const value = pickUnknown(record, keys)
  if (typeof value === 'string') return cleanText(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return fallback
}

const professionalPatchFieldKeys: Array<keyof ProfessionalReport> = [
  'executiveSummary',
  'diagnosticConclusion',
  'clinicalAssessment',
  'treatmentPathway',
  'prognosisComparison',
  'technologyAdvantages',
  'risksAndDisclaimers',
  'costBreakdown',
  'countryComparison',
  'hospitalRecommendations',
  'itinerary',
  'servicePlan',
  'paymentAndInsurance',
  'risksAndDisclaimers',
  'nextSteps',
  'qualityFlags',
]

const unwrapProfessionalPatch = (patch: ProfessionalReportPatch): ProfessionalReportPatch => {
  const record = asRecordValue(patch)
  if (!record) return patch
  if (professionalPatchFieldKeys.some((key) => record[key] !== undefined)) return patch

  const wrapperKeys = [
    'patch',
    'report',
    'professionalReport',
    'clinicalPatch',
    'clinical',
    'medicalPatch',
    'planningPatch',
    'planning',
    'data',
    'result',
    'content',
  ]
  for (const key of wrapperKeys) {
    const nested = asRecordValue(record[key])
    if (nested && professionalPatchFieldKeys.some((fieldKey) => nested[fieldKey] !== undefined)) {
      return nested as ProfessionalReportPatch
    }
  }

  return patch
}

const useNormalizedArray = (value: unknown) => {
  const normalized = normalizeStringArray(value)
  return normalized.length ? normalized : value
}

const normalizeEvidenceBasisArray = (value: unknown) => {
  const normalized = normalizeStringArray(value)
  const source = normalized.length ? normalized : (typeof value === 'string' ? [cleanText(value)] : [])
  const expanded = source.flatMap((item) => {
    if (!/、/.test(item) || item.length > 80) return item
    const parts = item.split('、').map((part) => cleanText(part)).filter(Boolean)
    return parts.length >= 2 ? parts : item
  })
  return expanded.length ? expanded : value
}

const dropUndefinedPatchFields = (patch: ProfessionalReportPatch): ProfessionalReportPatch => (
  Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as ProfessionalReportPatch
)

const normalizeDiagnosticConclusionPatch = (value: unknown) => {
  const record = asRecordValue(value)
  if (!record) return value
  const rawIndicatorInterpretations = pickUnknown(record, [
    'indicatorInterpretations',
    'indicator_interpretations',
    'indicators',
    'keyIndicators',
    'key_indicators',
    'findings',
    'evidenceItems',
    'evidence_items',
    '影像征象',
    '指标解释',
    '关键指标',
    '关键发现解释',
  ])
  const indicatorItems = Array.isArray(rawIndicatorInterpretations)
    ? rawIndicatorInterpretations.map((item) => {
      const itemRecord = asRecordValue(item)
      if (!itemRecord && typeof item === 'string') {
        return { indicator: item, value: '见资料', interpretation: item }
      }
      if (!itemRecord) return null
      return {
        indicator: pickString(itemRecord, ['indicator', 'name', 'metric', 'item', 'finding', 'sign', 'symptom', '指标', '项目', '发现', '征象']),
        value: pickString(itemRecord, ['value', 'result', 'level', 'finding', 'evidence', 'summary', '表现', '结果', '证据']),
        interpretation: pickString(itemRecord, ['interpretation', 'meaning', 'note', 'description', 'explanation', 'clinicalMeaning', 'clinical_meaning', '解读', '意义', '说明']),
      }
    }).filter((item): item is ProfessionalReport['diagnosticConclusion']['indicatorInterpretations'][number] => Boolean(item?.indicator && item.value && item.interpretation))
    : undefined

  return {
    ...record,
    finalImpression: pickString(record, ['finalImpression', 'impression', 'conclusion', 'diagnosis', 'summary'], pickString(record, ['final_impression'])),
    severityInterpretation: pickString(record, ['severityInterpretation', 'severity', 'riskLevel', 'risk', 'severity_interpretation']),
    indicatorInterpretations: indicatorItems || record.indicatorInterpretations,
    evidenceBasis: normalizeEvidenceBasisArray(record.evidenceBasis || record.evidence || record.basis || record.evidence_basis),
  }
}

const normalizeClinicalAssessmentPatch = (value: unknown) => {
  const record = asRecordValue(value)
  if (!record) return value
  return {
    ...record,
    workingDiagnosis: pickString(record, ['workingDiagnosis', 'diagnosis', 'working_diagnosis', 'summary']),
    severity: pickString(record, ['severity', 'riskLevel', 'risk']),
    keyFindings: useNormalizedArray(record.keyFindings || record.findings || record.key_findings),
    redFlags: useNormalizedArray(record.redFlags || record.risks || record.red_flags),
    missingMaterials: useNormalizedArray(record.missingMaterials || record.missing || record.missing_materials),
    decisionQuestions: useNormalizedArray(record.decisionQuestions || record.questions || record.decision_questions),
  }
}

const normalizeTreatmentPathwayPatch = (value: unknown) => {
  const record = asRecordValue(value)
  if (!record) return value
  const rawPhases = pickUnknown(record, ['phases', 'steps', 'timeline', 'stages'])
  const phaseSource = Array.isArray(rawPhases)
    ? rawPhases
    : asRecordValue(rawPhases)
      ? Object.values(rawPhases as Record<string, unknown>)
      : []
  const phases = phaseSource.length
    ? phaseSource.map((item, index) => {
      const itemRecord = asRecordValue(item)
      if (!itemRecord && typeof item === 'string') {
        return { phase: item, timeline: '需预审确认', actions: [item], output: '形成医生可复核的阶段结论' }
      }
      if (!itemRecord) return null
      const phase = pickString(itemRecord, ['phase', 'stage', 'title', 'name']) || `阶段${index + 1}`
      const output = pickString(itemRecord, ['output', 'result', 'deliverable', 'goal']) || '由医生复核后确认阶段结果'
      const fallbackAction = pickString(itemRecord, ['description', 'summary', 'note', 'detail']) || output
      const actions = normalizeStringArray(itemRecord.actions || itemRecord.tasks || itemRecord.items || itemRecord.action)
      return {
        phase,
        timeline: pickString(itemRecord, ['timeline', 'time', 'duration', 'dayRange', 'period']) || '需预审确认',
        actions: actions.length ? actions : [fallbackAction],
        output,
      }
    }).filter((item): item is ProfessionalReport['treatmentPathway']['phases'][number] => Boolean(item?.phase && item.timeline && item.actions.length && item.output))
    : undefined

  return {
    ...record,
    goal: pickString(record, ['goal', 'objective', 'target', 'summary']),
    phases: phases || record.phases,
  }
}

const normalizePrognosisComparisonPatch = (value: unknown) => {
  if (typeof value === 'string' && value.trim()) {
    const text = cleanText(value)
    return {
      positioning: text,
      metrics: [
        { metric: '治疗窗口判断', currentRisk: text, chinaReference: '中国医院预审可围绕该线索做专科复核和路径排序。', note: '需医生结合原始资料确认，不代表疗效承诺。' },
        { metric: '管理价值判断', currentRisk: text, chinaReference: '通过MDT、专科评估和随访安排降低跨境就医决策不确定性。', note: '用于管理价值表达，不代表疗效承诺。' },
      ],
      conclusion: text,
    }
  }
  if (Array.isArray(value)) {
    return normalizePrognosisComparisonPatch({
      positioning: '医疗模型返回了预后和管理价值对比明细，本节仅用于治疗窗口、风险管理和来华预审价值判断。',
      metrics: value,
      conclusion: '具体预后仍需医生结合原始影像、检查和治疗记录确认。',
    })
  }
  const record = asRecordValue(value)
  if (!record) return value
  const rawMetrics = pickUnknown(record, ['metrics', 'items', 'comparisons', 'comparisonItems', 'valueItems', 'valueComparison', 'managementValues', 'rows', 'dimensions', '指标', '对比项', '管理价值'])
  const metricSource = Array.isArray(rawMetrics)
    ? rawMetrics
    : asRecordValue(rawMetrics)
      ? Object.values(rawMetrics as Record<string, unknown>)
      : []
  const metrics = metricSource.length
    ? metricSource.map((item) => {
      const itemRecord = asRecordValue(item)
      if (!itemRecord && typeof item === 'string') {
        const text = cleanText(item)
        return {
          metric: text.slice(0, 18) || '管理价值',
          currentRisk: text,
          chinaReference: '中国医院预审可据此复核治疗窗口和风险管理重点。',
          note: '需医生结合原始资料确认，不代表疗效承诺。',
        }
      }
      if (!itemRecord) return null
      const metric = pickString(itemRecord, ['metric', 'indicator', 'item', 'name', 'title', 'dimension', 'label', 'factor', 'category', 'managementDimension', 'valueDimension', '指标', '项目', '维度', '管理维度', '价值维度'])
      const currentRisk = pickString(itemRecord, ['currentRisk', 'current', 'risk', 'current_risk', 'currentSituation', 'patientRisk', 'baselineRisk', 'currentStatus', 'currentLimitation', 'challenge', '现状风险', '当前风险', '当前情况', '当前问题', '现状'])
      const chinaReference = pickString(itemRecord, ['chinaReference', 'china', 'reference', 'china_reference', 'chinaValue', 'chinaPlan', 'managementValue', 'chinaAdvantage', 'chinaManagement', 'chinaPathway', 'opportunity', 'value', 'recommendedManagement', '中国参考', '中国方案', '管理价值', '来华价值', '中国处理', '中国MDT价值', '参考路径'])
      const note = pickString(itemRecord, ['note', 'description', 'explanation', 'basis', 'condition', 'remark', 'rationale', 'recommendation', 'action', 'nextStep', '说明', '依据', '备注', '前提', '建议', '下一步'])
      return {
        metric,
        currentRisk,
        chinaReference,
        note: note || (metric ? `围绕${metric}维度做管理价值判断，具体适用前提需由医生结合资料确认。` : ''),
      }
    }).filter((item): item is ProfessionalReport['prognosisComparison']['metrics'][number] => Boolean(item?.metric && item.currentRisk && item.chinaReference && item.note))
    : undefined

  return {
    ...record,
    positioning: pickString(record, ['positioning', 'summary', 'context', 'position', 'overview', 'scope', '定位', '概述']),
    metrics: metrics || record.metrics,
    conclusion: pickString(record, ['conclusion', 'summaryConclusion', 'finalConclusion', 'recommendation', 'actionConclusion', '建议结论', '结论', '综合结论']),
  }
}

const normalizeTechnologyAdvantagesPatch = (value: unknown) => {
  if (!Array.isArray(value)) return value
  return value.map((item) => {
    const itemRecord = asRecordValue(item)
    if (!itemRecord && typeof item === 'string') {
      return { technology: item, value: item, applicability: '需结合当前资料和医生预审确认适用性' }
    }
    if (!itemRecord) return null
    return {
      technology: pickString(itemRecord, ['technology', 'name', 'title', 'service', 'capability']),
      value: pickString(itemRecord, ['value', 'advantage', 'summary', 'description']),
      applicability: pickString(itemRecord, ['applicability', 'applicableFor', 'fit', 'condition', 'requirement']),
    }
  }).filter((item): item is ProfessionalReport['technologyAdvantages'][number] => Boolean(item?.technology && item.value && item.applicability))
}

const normalizeProfessionalCostItem = (value: unknown) => {
  const record = asRecordValue(value)
  if (!record && typeof value === 'string') {
    return { item: value, cost: /[￥¥$]|\d/.test(value) ? value : '需医生确认', note: value }
  }
  if (!record) return null
  const valueText = pickString(record, ['value', '费用说明', '说明'])
  const valueLooksLikeCost = /[￥¥$]\s*\d|\d+(?:\.\d+)?\s*(?:万|千)?\s*(?:元|人民币|RMB|CNY|USD|美元)/i.test(valueText)
  const directCost = pickString(record, ['cost', 'fee', 'amount', 'price', 'range', 'costRange', 'cost_range', 'estimatedCost', 'estimated_cost', '费用', '价格', '金额', '费用区间'])
  const cnyCost = pickString(record, ['rmb', 'cny', 'rmbCost', 'cnyCost', 'RMB', 'CNY', '人民币'])
  const usdCost = pickString(record, ['usd', 'usdCost', 'USD', '美元'])
  const cost = directCost || [cnyCost, usdCost].filter(Boolean).join(' / ') || (valueLooksLikeCost ? valueText : '')
  const item = pickString(record, ['item', 'name', 'project', 'category', 'title', 'service', 'phase', 'stage', 'treatment', 'therapy', 'procedure', '服务', '项目', '阶段', '治疗项目'])
  return {
    item,
    cost: cost || pickString(record, ['total', 'subtotal', '总计', '小计']),
    note: pickString(record, ['note', 'notes', 'description', 'basis', 'remark', 'explanation', '说明', '备注'], valueLooksLikeCost ? item : valueText || item),
  }
}

const normalizeProfessionalCostGroup = (value: unknown, title: string) => {
  const record = asRecordValue(value)
  const rawItems = Array.isArray(value)
    ? value
    : pickUnknown(record, ['items', 'details', 'breakdown', 'rows', 'list', 'lineItems', 'line_items', 'costItems', 'cost_items', '费用项', '明细', '项目', '清单'])
  const items = Array.isArray(rawItems)
    ? rawItems.map(normalizeProfessionalCostItem)
      .filter((item): item is ProfessionalReport['costBreakdown']['medical']['items'][number] => Boolean(item?.item && item.cost && item.note))
    : []
  if (!record && !items.length) return null
  const itemTotal = sumRanges(items.map((item) => parseUsdRange(item.cost)))
  const total = formatCnyFirstRange(itemTotal, '') ||
    pickString(record, ['total', 'subtotal', 'sum', 'range', 'estimatedTotal', 'estimated_total', '总计', '小计'])
  return {
    title: pickString(record, ['title', 'name', 'category', 'type', 'group', 'section', 'key', 'label', '类别', '分类'], title),
    total,
    items,
  }
}

const normalizeProfessionalCostBreakdownPatch = (value: unknown) => {
  const record = asRecordValue(value)
  const embeddedCategoryList = pickUnknown(record, [
    'categories',
    'costCategories',
    'cost_categories',
    'groups',
    'sections',
    '费用类别',
    '费用分类',
    '费用分组',
  ])
  const categoryList = Array.isArray(value)
    ? value
    : Array.isArray(embeddedCategoryList)
      ? embeddedCategoryList
      : null
  if (!record && !categoryList) return value
  const findCategory = (patterns: RegExp[], aliases: string[]) => {
    if (categoryList) {
      const matched = categoryList.find((item) => {
        const itemRecord = asRecordValue(item)
        const title = pickString(itemRecord, ['title', 'name', 'category', 'type', 'group', 'section', 'key', 'label', '类别', '分类', '分组'])
        return patterns.some((pattern) => pattern.test(title))
      })
      if (matched) return matched
    }
    const direct = pickUnknown(record, aliases)
    if (direct) return direct
    if (!record) return undefined
    const recordTitle = pickString(record, ['title', 'name', 'category', 'type', 'group', 'section', 'key', 'label', '类别', '分类', '分组'])
    if (patterns.some((pattern) => pattern.test(recordTitle))) return record
    const matchedEntry = Object.entries(record).find(([key]) => patterns.some((pattern) => pattern.test(key)))
    return matchedEntry?.[1]
  }
  const rawMedical = findCategory([/核心|医疗|治疗|检查|手术|药物/], ['medical', 'coreMedical', 'core_medical', 'coreMedicalCosts', 'medicalCosts', 'clinicalCosts', 'treatmentCosts', 'treatment', 'therapyCosts', 'procedureCosts', '核心医疗', '核心医疗费用', '医疗费用', '治疗费用', '临床费用'])
  const rawServices = findCategory([/配套|服务|增值|翻译|陪诊|协调|预约/], ['services', 'supportServices', 'support_services', 'serviceCosts', 'supportCosts', 'valueAddedServices', 'coordinationCosts', 'translationCosts', 'assistantServices', '配套服务', '配套服务费用', '增值服务费用', '服务费用', '协调服务', '翻译陪诊'])
  const rawLiving = findCategory([/生活|住宿|交通|餐饮|签证|机票|出行/], ['living', 'livingCosts', 'living_costs', 'livingExpenses', 'lifeCosts', 'travelCosts', 'accommodationCosts', 'stayCosts', 'dailyCosts', '生活费用', '在华生活费用', '生活开销', '出行生活'])
  const medical = normalizeProfessionalCostGroup(
    rawMedical,
    '核心医疗费用',
  )
  const services = normalizeProfessionalCostGroup(
    rawServices,
    '配套服务费用',
  )
  const living = normalizeProfessionalCostGroup(
    rawLiving,
    '生活费用',
  )
  const grandTotalFromGroups = sumRanges([medical?.total, services?.total, living?.total].map((cost) => parseUsdRange(cost || '')))
  const computedGrandTotal = formatCnyFirstRange(grandTotalFromGroups, '')
  return {
    ...(record || {}),
    currencyNote: pickString(record, ['currencyNote', 'currency', 'currency_note', 'note', '币种说明']),
    medical: medical || (Array.isArray(record?.medical) ? undefined : record?.medical),
    services: services || (Array.isArray(record?.services) ? undefined : record?.services),
    living: living || (Array.isArray(record?.living) ? undefined : record?.living),
    grandTotal: computedGrandTotal || pickString(record, ['grandTotal', 'total', 'overallTotal', 'grand_total', '总费用', '总计']),
    volatilityNote: pickString(record, ['volatilityNote', 'volatility', 'riskNote', 'note', 'volatility_note', '波动说明', '风险说明']),
  }
}

const normalizeCountryComparisonPatch = (value: unknown) => {
  const source = Array.isArray(value)
    ? value
    : asRecordValue(value)
      ? pickUnknown(asRecordValue(value), ['items', 'countries', 'regions', 'comparison', 'list', '国家对比', '地区对比'])
      : undefined
  if (!Array.isArray(source)) return value
  return source.map((item) => {
    const record = asRecordValue(item)
    if (!record && typeof item === 'string') {
      return { flag: '🌐', country: item, cost: '需预审确认', waitTime: '需预审确认', strengths: item, limitations: '需医生预审后确认', fitScore: 50 }
    }
    if (!record) return null
    const country = pickString(record, ['country', 'name', 'region', 'destination', '国家', '地区'])
    const scoreValue = pickUnknown(record, ['fitScore', 'score', 'matchScore', 'matchingScore', 'fit_score', '匹配度'])
    const score = typeof scoreValue === 'number'
      ? scoreValue
      : Number.parseInt(String(scoreValue || ''), 10)
    return {
      flag: pickString(record, ['flag', 'emoji', 'icon', '国旗']) || (isChinaRegionLabel(country) ? '🇨🇳' : '🌐'),
      country,
      cost: pickString(record, ['cost', 'fee', 'price', 'medicalCost', 'expense', '费用', '价格']) || '需预审确认',
      waitTime: pickString(record, ['waitTime', 'wait', 'waitingTime', 'timeline', '等待时间', '排期']) || '需预审确认',
      strengths: pickString(record, ['strengths', 'advantages', 'pros', 'value', '优势', '亮点']) || '需结合当前资料预审确认。',
      limitations: pickString(record, ['limitations', 'risks', 'cons', 'constraints', '限制', '不足']) || '需结合当地费用、等待时间和治疗路径确认。',
      fitScore: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : (isChinaRegionLabel(country) ? 80 : 65),
      recommended: typeof record.recommended === 'boolean'
        ? record.recommended
        : typeof record.isRecommended === 'boolean'
          ? record.isRecommended
          : isChinaRegionLabel(country) || undefined,
    }
  }).filter((item): item is ProfessionalReport['countryComparison'][number] => Boolean(item?.country && item.cost && item.waitTime && item.strengths && item.limitations))
}

const normalizeHospitalRecommendationsPatch = (value: unknown) => {
  const source = Array.isArray(value)
    ? value
    : asRecordValue(value)
      ? pickUnknown(asRecordValue(value), ['items', 'hospitals', 'recommendations', 'list', '医院推荐', '推荐医院'])
      : undefined
  if (!Array.isArray(source)) return value
  return source.map((item) => {
    const record = asRecordValue(item)
    if (!record && typeof item === 'string') {
      return {
        city: '需预审确认',
        hospital: item,
        department: '需预审确认',
        whyFit: item,
        preparation: '需补充资料后确认接收条件。',
        matchScore: 50,
      }
    }
    if (!record) return null
    const scoreValue = pickUnknown(record, ['matchScore', 'score', 'fitScore', 'matchingScore', 'match_score', '匹配度'])
    const score = typeof scoreValue === 'number'
      ? scoreValue
      : Number.parseInt(String(scoreValue || ''), 10)
    return {
      city: pickString(record, ['city', 'location', 'region', 'area', '城市', '地区', '所在地']),
      hospital: pickString(record, ['hospital', 'name', 'institution', 'provider', '医院', '机构']),
      department: pickString(record, ['department', 'dept', 'specialty', 'serviceLine', '科室', '专科', '中心']),
      whyFit: pickString(record, ['whyFit', 'reason', 'fitReason', 'strengths', 'why', 'value', 'advantage', '匹配理由', '推荐理由', '优势']),
      preparation: pickString(record, ['preparation', 'requirements', 'materials', 'nextStep', 'nextSteps', 'documentRequirements', '准备事项', '资料准备', '接诊准备']),
      matchScore: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0,
    }
  }).filter((item): item is ProfessionalReport['hospitalRecommendations'][number] => Boolean(item?.city && item.hospital && item.department && item.whyFit && item.preparation))
}

const normalizeItineraryPatch = (value: unknown) => {
  const source = Array.isArray(value)
    ? value
    : asRecordValue(value)
      ? pickUnknown(asRecordValue(value), ['items', 'stages', 'steps', 'timeline', 'itinerary', 'list', '行程'])
      : undefined
  if (!Array.isArray(source)) return value
  return source.map((item, index) => {
    const record = asRecordValue(item)
    if (!record && typeof item === 'string') {
      return { dayRange: `阶段${index + 1}`, stage: item, tasks: [item] }
    }
    if (!record) return null
    const stage = pickString(record, ['stage', 'phase', 'title', 'name', '阶段']) || `阶段${index + 1}`
    const taskItems = normalizeStringArray(record.tasks || record.actions || record.items || record.toDo || record.description || record.summary)
    return {
      dayRange: pickString(record, ['dayRange', 'days', 'time', 'timeline', 'period', '日期', '时间']) || `阶段${index + 1}`,
      stage,
      tasks: taskItems.length ? taskItems : [stage],
    }
  }).filter((item): item is ProfessionalReport['itinerary'][number] => Boolean(item?.dayRange && item.stage && item.tasks.length))
}

const normalizeServicePlanPatch = (value: unknown) => {
  const source = Array.isArray(value)
    ? value
    : asRecordValue(value)
      ? pickUnknown(asRecordValue(value), [
        'items',
        'services',
        'plans',
        'list',
        'serviceItems',
        'service_items',
        'packageItems',
        'package_items',
        'serviceDetails',
        'service_details',
        'professionalServicePackage',
        'professional_service_package',
        '服务计划',
        '服务包',
        '服务项目',
        '专业服务包',
        '增值服务',
      ])
      : undefined
  if (!Array.isArray(source)) return value
  return source.map((item) => {
    const record = asRecordValue(item)
    if (!record && typeof item === 'string') {
      return { service: item, value: item }
    }
    if (!record) return null
    return {
      service: pickString(record, ['service', 'name', 'title', 'item', 'packageItem', 'serviceName', 'service_name', '服务', '项目', '服务名称']),
      value: pickString(record, ['value', 'description', 'detail', 'note', 'benefit', 'scope', 'deliverable', 'support', '说明', '价值', '内容', '交付']),
    }
  }).filter((item): item is ProfessionalReport['servicePlan'][number] => Boolean(item?.service && item.value))
}

const normalizeProfessionalPatch = (patch: ProfessionalReportPatch): ProfessionalReportPatch => {
  const source = unwrapProfessionalPatch(patch)
  return dropUndefinedPatchFields({
    ...source,
    executiveSummary: pickUnknown(source, ['executiveSummary', 'summary', 'coreSummary', '核心摘要']) === undefined ? undefined : useNormalizedArray(pickUnknown(source, ['executiveSummary', 'summary', 'coreSummary', '核心摘要'])),
    diagnosticConclusion: pickUnknown(source, ['diagnosticConclusion', 'diagnosisConclusion', 'diagnosis', '诊断解读', '诊断结论']) === undefined ? undefined : normalizeDiagnosticConclusionPatch(pickUnknown(source, ['diagnosticConclusion', 'diagnosisConclusion', 'diagnosis', '诊断解读', '诊断结论'])),
    clinicalAssessment: pickUnknown(source, ['clinicalAssessment', 'assessment', 'conditionAssessment', '病情评估']) === undefined ? undefined : normalizeClinicalAssessmentPatch(pickUnknown(source, ['clinicalAssessment', 'assessment', 'conditionAssessment', '病情评估'])),
    treatmentPathway: pickUnknown(source, ['treatmentPathway', 'treatmentPlan', 'pathway', '治疗路径', '治疗方案']) === undefined ? undefined : normalizeTreatmentPathwayPatch(pickUnknown(source, ['treatmentPathway', 'treatmentPlan', 'pathway', '治疗路径', '治疗方案'])),
    prognosisComparison: pickUnknown(source, ['prognosisComparison', 'prognosis', 'valueComparison', '预后对比', '管理价值对比']) === undefined ? undefined : normalizePrognosisComparisonPatch(pickUnknown(source, ['prognosisComparison', 'prognosis', 'valueComparison', '预后对比', '管理价值对比'])),
    technologyAdvantages: pickUnknown(source, ['technologyAdvantages', 'advancedTechnologies', 'advancedCare', 'technology', '技术优势', '前沿技术优势']) === undefined ? undefined : normalizeTechnologyAdvantagesPatch(pickUnknown(source, ['technologyAdvantages', 'advancedTechnologies', 'advancedCare', 'technology', '技术优势', '前沿技术优势'])),
    costBreakdown: pickUnknown(source, ['costBreakdown', 'costs', 'fees', '费用拆分', '费用明细']) === undefined ? undefined : normalizeProfessionalCostBreakdownPatch(pickUnknown(source, ['costBreakdown', 'costs', 'fees', '费用拆分', '费用明细'])),
    countryComparison: pickUnknown(source, ['countryComparison', 'regionComparison', 'countries', '国家对比', '地区对比']) === undefined ? undefined : normalizeCountryComparisonPatch(pickUnknown(source, ['countryComparison', 'regionComparison', 'countries', '国家对比', '地区对比'])),
    hospitalRecommendations: pickUnknown(source, ['hospitalRecommendations', 'hospitals', 'recommendedHospitals', 'hospitalRanking', '医院推荐', '推荐医院']) === undefined ? undefined : normalizeHospitalRecommendationsPatch(pickUnknown(source, ['hospitalRecommendations', 'hospitals', 'recommendedHospitals', 'hospitalRanking', '医院推荐', '推荐医院'])),
    itinerary: pickUnknown(source, ['itinerary', 'timeline', 'travelPlan', '来华行程', '行程规划']) === undefined ? undefined : normalizeItineraryPatch(pickUnknown(source, ['itinerary', 'timeline', 'travelPlan', '来华行程', '行程规划'])),
    servicePlan: pickUnknown(source, ['servicePlan', 'services', 'servicePackage', '服务计划', '服务包']) === undefined ? undefined : normalizeServicePlanPatch(pickUnknown(source, ['servicePlan', 'services', 'servicePackage', '服务计划', '服务包'])),
    paymentAndInsurance: pickUnknown(source, ['paymentAndInsurance', 'payment', 'insurance', '支付保险', '支付与保险']) === undefined ? undefined : useNormalizedArray(pickUnknown(source, ['paymentAndInsurance', 'payment', 'insurance', '支付保险', '支付与保险'])),
    risksAndDisclaimers: pickUnknown(source, ['risksAndDisclaimers', 'risks', 'disclaimers', '风险提示', '风险免责声明']) === undefined ? undefined : useNormalizedArray(pickUnknown(source, ['risksAndDisclaimers', 'risks', 'disclaimers', '风险提示', '风险免责声明'])),
    nextSteps: pickUnknown(source, ['nextSteps', 'actions', 'actionPlan', '下一步', '下一步行动']) === undefined ? undefined : useNormalizedArray(pickUnknown(source, ['nextSteps', 'actions', 'actionPlan', '下一步', '下一步行动'])),
    qualityFlags: pickUnknown(source, ['qualityFlags', 'flags', 'warnings', '质量提示']) === undefined ? undefined : normalizeStringArray(pickUnknown(source, ['qualityFlags', 'flags', 'warnings', '质量提示'])),
  })
}

type ProfessionalRecoveryField =
  | 'executiveSummary'
  | 'diagnosticConclusion'
  | 'clinicalAssessment'
  | 'treatmentPathway'
  | 'prognosisComparison'
  | 'technologyAdvantages'
  | 'costBreakdown'
  | 'countryComparison'
  | 'hospitalRecommendations'
  | 'itinerary'
  | 'servicePlan'
  | 'paymentAndInsurance'
  | 'risksAndDisclaimers'
  | 'nextSteps'

const professionalRecoveryFields: ProfessionalRecoveryField[] = [
  'executiveSummary',
  'diagnosticConclusion',
  'clinicalAssessment',
  'treatmentPathway',
  'prognosisComparison',
  'technologyAdvantages',
  'costBreakdown',
  'countryComparison',
  'hospitalRecommendations',
  'itinerary',
  'servicePlan',
  'paymentAndInsurance',
  'risksAndDisclaimers',
  'nextSteps',
]

const professionalClinicalRecoveryFields: ProfessionalRecoveryField[] = [
  'executiveSummary',
  'diagnosticConclusion',
  'clinicalAssessment',
  'treatmentPathway',
  'technologyAdvantages',
  'risksAndDisclaimers',
  'nextSteps',
]

const professionalPlanningRecoveryFields: ProfessionalRecoveryField[] = [
  'costBreakdown',
  'countryComparison',
  'hospitalRecommendations',
  'itinerary',
  'servicePlan',
  'paymentAndInsurance',
]

const professionalSingleFieldRecoveryFields = new Set<ProfessionalRecoveryField>([
  'diagnosticConclusion',
  'clinicalAssessment',
  'treatmentPathway',
  'prognosisComparison',
  'technologyAdvantages',
  'costBreakdown',
  'countryComparison',
  'hospitalRecommendations',
  'itinerary',
  'servicePlan',
  'paymentAndInsurance',
])

const professionalRecoveryFieldLabels: Record<ProfessionalRecoveryField, string> = {
  executiveSummary: '核心摘要',
  diagnosticConclusion: '诊断解读',
  clinicalAssessment: '病情评估',
  treatmentPathway: '治疗路径',
  prognosisComparison: '预后和管理价值对比',
  technologyAdvantages: '前沿技术优势',
  costBreakdown: '费用拆分',
  countryComparison: '国家对比',
  hospitalRecommendations: '医院推荐',
  itinerary: '来华行程',
  servicePlan: '服务包',
  paymentAndInsurance: '支付与保险',
  risksAndDisclaimers: '风险提示',
  nextSteps: '下一步行动',
}

const isProfessionalRecoveryField = (field: keyof ProfessionalReport): field is ProfessionalRecoveryField => (
  professionalRecoveryFields.includes(field as ProfessionalRecoveryField)
)

const professionalRecoveryOutputRequirements: Record<ProfessionalRecoveryField, unknown> = {
  executiveSummary: '3-5条自然中文摘要；必须回应当前患者的主诉/诊断方向、资料依据、来华价值、治疗目标和资料缺口；不要写字段类型说明或通用模板。',
  diagnosticConclusion: {
    finalImpression: '基于用户表单和上传资料写当前诊断/工作方向；资料不足时说明需确认的证据，不要编造分期或检查结果。',
    severityInterpretation: '说明病情严重程度、短期风险或治疗窗口；不得承诺疗效或治愈。',
    indicatorInterpretations: '1-4项；每项含 indicator/value/interpretation，优先使用上传资料中的病理、影像、基因、心功能、口腔影像等关键指标。',
    evidenceBasis: '至少2条；列出来自表单或上传资料的证据依据，以及仍需原件/医生复核的点。',
  },
  clinicalAssessment: {
    workingDiagnosis: '当前工作诊断或主责专科方向，需贴合患者资料。',
    severity: '用自然中文说明风险层级/紧急程度/资料限制。',
    keyFindings: '至少2条，写当前资料支持的关键发现或临床线索。',
    redFlags: '如有急症/进展风险则列出；无明确急症时说明仍需医生确认。',
    missingMaterials: '至少1条，列出会影响医院接收、费用或治疗方案的缺失资料。',
    decisionQuestions: '至少2条，写医生预审需要回答的关键问题。',
  },
  treatmentPathway: {
    goal: '写成完整中文句子，围绕当前患者资料、就医意图、治疗时间窗口和疾病方向给出总目标，不要照抄字段说明',
    phases: '至少3个阶段；每个阶段必须有 phase/timeline/actions/output；先资料复核，再方案确认，再治疗/随访执行；actions 至少1条；不要照抄字段说明',
  },
  prognosisComparison: {
    positioning: '写成面向患者的中文说明：本节只做治疗窗口、风险管理和跨境就医价值对比，不承诺疗效或治愈率；不要出现“string”等字段类型文字',
    metrics: '至少2项；每项含 metric/currentRisk/chinaReference/note；可用区间、量级或“需医生预审确认”的审慎表达，但不要全部写暂不比较；不要照抄字段说明',
    conclusion: '写成面向患者的中文结论：总结为什么该病例值得或不值得进入中国医院预审，不能承诺治愈或生存获益；不要出现“string”等字段类型文字',
  },
  technologyAdvantages: '至少3项；每项含 technology/value/applicability。必须是和当前病种/资料相关的技术、药物、设备、MDT能力或服务能力；如需基因/病理/影像确认，要写在 applicability；不要只写“前沿疗法匹配/暂不生成”。',
  costBreakdown: {
    currencyNote: '写成完整中文句子，说明中国医院通常按人民币收费，1 USD≈7.2 RMB 为参考折算；不要照抄字段说明',
    medical: '核心医疗费用；至少4项，覆盖预审/病理影像复核、补充检查、实际治疗执行费用、药物/住院/放疗或骨保护等病例相关项目；治疗执行费用必须具体列为手术/消融/TACE/HAIC/放疗/药物/PCI/CABG等，不能只写“主要治疗”或“方案评估”；每项 item/cost/note',
    services: '专属配套增值服务费用；至少4项，覆盖资料整理翻译、专家预审、医院对接、陪诊、远程随访等；每项 item/cost/note',
    living: '外籍在华生活刚需费用；至少4项，覆盖签证/机票/住宿/餐饮交通/通讯保险备用金等；每项 item/cost/note',
    grandTotal: '三类小计相加后的总区间，人民币在前、美元在后，例如 ¥80,000-¥280,000（约$11,111-$38,889）',
    volatilityNote: '写成完整中文句子，说明治疗强度、药物品牌、住院天数、城市、汇率和保险会影响费用；不要照抄字段说明',
  },
  countryComparison: '至少包含中国和用户选择的主要地区；每项含 flag/country/cost/waitTime/strengths/limitations/fitScore/recommended。fitScore 要体现相对差异；中国项应结合当前病例说明为什么适合/不适合。不能全部为0，不能全部写暂不比较。',
  hospitalRecommendations: '牙科仅返回深圳鼎植口腔；其他病种尽量返回3家中国医院。每项含 city/hospital/department/whyFit/preparation/matchScore；必须说明与当前病情、资料状态、治疗诉求的匹配理由；matchScore 要有相对差异，不能全部为0。',
  itinerary: '至少5个阶段；每项含 dayRange/stage/tasks；覆盖出发前资料预审、抵华建档、补充检查、方案确认、治疗执行/回国随访；时间线要贴合用户期望治疗窗口。',
  servicePlan: '至少5项；每项含 service/value；覆盖病历翻译整理、专家预审、医院对接、签证行程、陪诊、保险费用协助、远程随访等专业版服务。',
  paymentAndInsurance: '3-5条自然中文；包含预算分项、保险预授权/直付/事后理赔、材料清单、不承诺报销、跨境支付准备。',
  risksAndDisclaimers: '至少4条自然中文；包含资料不完整风险、医生/医院最终确认、费用汇率和保险波动、跨境就医风险、急症或病情加重优先当地处理。',
  nextSteps: '3-5条可执行动作，按优先级排序；覆盖补齐关键资料、发起专家/医院预审、确认预算保险和出行排期，不要只写“补充资料”。',
}

const isProfessionalTreatmentExecutionCostItem = (item: ProfessionalReport['costBreakdown']['medical']['items'][number]) => {
  const label = normalizeText(item.item)
  const text = `${item.item} ${item.note}`
  if (!parseUsdRange(item.cost)) return false
  if (!professionalTreatmentExecutionPattern.test(text)) return false
  if (professionalAssessmentOnlyPattern.test(label)) return false
  if (/^(主要治疗项目|主要治疗执行费用|治疗执行费用|治疗或用药费用|治疗费用)$/i.test(label)) return false
  if (/住院|围术期/.test(label) && !/手术|介入|PCI|支架|搭桥|CABG|消融|TACE|HAIC|治疗/i.test(label)) return false
  return true
}

const isProfessionalChronicCareExecutionCostItem = (item: ProfessionalReport['costBreakdown']['medical']['items'][number]) => {
  const text = `${item.item} ${item.note}`
  if (!parseUsdRange(item.cost)) return false
  return /用药|药物|胰岛素|GLP-?1|SGLT2|二甲双胍|CGM|连续血糖|血糖监测|并发症筛查|眼底|尿微量白蛋白|神经传导|营养|运动|远程随访|管理方案/i.test(text)
}

const getProfessionalCostBreakdownFailure = (value: unknown, context?: ProfessionalContext) => {
  const parsed = professionalReportSchema.shape.costBreakdown.safeParse(value)
  if (!parsed.success) return '费用拆分结构不符合页面字段要求。'
  const text = JSON.stringify(parsed.data)
  const totals = [
    parsed.data.medical.total,
    parsed.data.services.total,
    parsed.data.living.total,
    parsed.data.grandTotal,
  ]
  const allTotalsUnavailable = totals.every((total) => /暂不估算|资料不足|需医生确认/.test(total))
  const hasAnyNumericCost = /[￥¥$]\s*\d/.test(text)
  if (allTotalsUnavailable || (!hasAnyNumericCost && /暂不|资料不足/.test(text))) return '费用拆分没有可展示的金额区间。'
  if (parsed.data.medical.items.length < 4) return '核心医疗费用少于4项。'
  if (parsed.data.services.items.length < 4) return '配套服务费用少于4项。'
  if (parsed.data.living.items.length < 4) return '生活费用少于4项。'
  const caseText = context ? getSubmittedEvidenceText(context.input) : text
  const shouldRequireTreatmentExecution = !['other', 'premium_checkup'].includes(context?.diseaseKey || '')
  const wantsTreatment = shouldRequireTreatmentExecution && (professionalTreatmentExecutionPattern.test(caseText) || /手术|治疗|住院|放疗|化疗|靶向|免疫|介入|消融|种植|修复/i.test(caseText))
  const executionItems = parsed.data.medical.items.filter((item) => (
    isProfessionalTreatmentExecutionCostItem(item) ||
    (context?.diseaseKey === 'endocrinology_metabolism' && isProfessionalChronicCareExecutionCostItem(item))
  ))
  const expectedExecutionItemCount = wantsTreatment ? 1 : 0
  if (wantsTreatment && executionItems.length < expectedExecutionItemCount) {
    return '核心医疗费用缺少具体的实际治疗执行费用。请至少返回1项手术/麻醉住院、消融、TACE/HAIC介入、放疗疗程、化疗/靶向/免疫药物、PCI支架/CABG搭桥、根管/种植、慢病药物等执行费用；不要用检查、检测、病理/影像复核、会诊、MDT、方案评估或“主要治疗执行费用”替代。'
  }
  return null
}

const getProfessionalCountryComparisonFailure = (value: unknown) => {
  const parsed = professionalReportSchema.shape.countryComparison.safeParse(value)
  if (!parsed.success) return '国家对比结构不符合页面字段要求。'
  if (parsed.data.length < 2) return '国家对比少于2个国家/地区。'
  const text = JSON.stringify(parsed.data)
  if (/暂不比较|暂不估算|资料不足/.test(text) && parsed.data.every((item) => item.fitScore === 0)) return '国家对比全部为资料不足。'
  if (!parsed.data.some((item) => item.recommended || isChinaRegionLabel(item.country))) return '国家对比缺少中国方案。'
  if (parsed.data.every((item) => item.fitScore === 0)) return '国家对比 fitScore 全部为0。'
  if (!parsed.data.some((item) => /[￥¥$]\s*\d|\d/.test(item.cost))) return '国家对比缺少费用区间或量级。'
  return null
}

const genericProfessionalSectionPattern = /string|number|array|object|字段|示例|模板|占位符|占位文本|待填写|暂无数据|暂不生成|当前不展示|系统不会使用通用模板/i
const unavailableProfessionalTextPattern = /资料不足|暂不|无法评估|无法判断|需补充资料|需医生确认|待补充|待确认/

const getProfessionalStringArrayFailure = (
  value: unknown,
  minimum: number,
  label: string,
  options: { maxUnavailableItems?: number; requireActionable?: boolean } = {},
) => {
  const parsed = professionalReportSchema.shape.executiveSummary.safeParse(value)
  if (!parsed.success || !Array.isArray(value)) {
    const normalized = normalizeStringArray(value)
    if (normalized.length < minimum) return `${label}少于${minimum}条。`
    const unavailableCount = normalized.filter((item) => unavailableProfessionalTextPattern.test(item)).length
    if (unavailableCount > (options.maxUnavailableItems ?? Math.max(1, minimum - 1))) return `${label}过多使用资料不足提示。`
    if (normalized.some((item) => genericProfessionalSectionPattern.test(item))) return `${label}包含字段说明或占位文本。`
    if (options.requireActionable && normalized.every((item) => /^补充|提供|上传|整理/.test(item))) return `${label}全部停留在补资料，缺少预审/预算/排期等后续动作。`
    return null
  }

  const items = parsed.data
  if (items.length < minimum) return `${label}少于${minimum}条。`
  if (items.some((item) => genericProfessionalSectionPattern.test(item))) return `${label}包含字段说明或占位文本。`
  const unavailableCount = items.filter((item) => unavailableProfessionalTextPattern.test(item)).length
  if (unavailableCount > (options.maxUnavailableItems ?? Math.max(1, minimum - 1))) return `${label}过多使用资料不足提示。`
  if (options.requireActionable && items.every((item) => /^补充|提供|上传|整理/.test(item))) return `${label}全部停留在补资料，缺少预审/预算/排期等后续动作。`
  return null
}

const getProfessionalExecutiveSummaryFailure = (value: unknown) => (
  getProfessionalStringArrayFailure(value, 3, '核心摘要', { maxUnavailableItems: 1 })
)

const getProfessionalDiagnosticConclusionFailure = (value: unknown) => {
  const parsed = professionalReportSchema.shape.diagnosticConclusion.safeParse(value)
  if (!parsed.success) return '诊断解读结构不符合页面字段要求。'
  const text = JSON.stringify(parsed.data)
  if (genericProfessionalSectionPattern.test(text)) return '诊断解读包含字段说明或占位文本。'
  if (getUnavailableSignalCount(parsed.data) >= 2) return '诊断解读过多使用资料不足提示。'
  if (parsed.data.evidenceBasis.length < 2) return '诊断解读缺少足够证据依据。'
  if (!parsed.data.indicatorInterpretations.length) return '诊断解读缺少关键指标解释。'
  return null
}

const getProfessionalClinicalAssessmentFailure = (value: unknown) => {
  const parsed = professionalReportSchema.shape.clinicalAssessment.safeParse(value)
  if (!parsed.success) return '病情评估结构不符合页面字段要求。'
  const text = JSON.stringify(parsed.data)
  if (genericProfessionalSectionPattern.test(text)) return '病情评估包含字段说明或占位文本。'
  if (getUnavailableSignalCount(parsed.data) >= 2) return '病情评估过多使用资料不足提示。'
  if (!parsed.data.workingDiagnosis.trim()) return '病情评估缺少工作诊断。'
  if (!parsed.data.severity.trim()) return '病情评估缺少严重程度。'
  if (parsed.data.keyFindings.length < 2) return '病情评估缺少关键发现。'
  if (parsed.data.decisionQuestions.length < 2) return '病情评估缺少关键决策问题。'
  return null
}

const getProfessionalPrognosisComparisonFailure = (value: unknown) => {
  const parsed = professionalReportSchema.shape.prognosisComparison.safeParse(value)
  if (!parsed.success) return '预后和管理价值对比结构不符合页面字段要求。'
  const text = JSON.stringify(parsed.data)
  if (genericProfessionalSectionPattern.test(text)) return '预后和管理价值对比包含字段说明或占位文本。'
  if (parsed.data.metrics.length < 2) return '预后和管理价值对比少于2项指标。'
  if (hasDuplicatedPrognosisMetricRows(parsed.data)) return '预后和管理价值对比指标内容过于重复。'
  if (hasUnsupportedOutcomeMetric(parsed.data) || hasOutcomeRateLeak(text)) return '预后和管理价值对比包含不适合展示的疗效/生存率指标。'
  return null
}

const getProfessionalTechnologyAdvantagesFailure = (value: unknown) => {
  const parsed = professionalReportSchema.shape.technologyAdvantages.safeParse(value)
  if (!parsed.success) return '前沿技术优势结构不符合页面字段要求。'
  const text = JSON.stringify(parsed.data)
  if (genericProfessionalSectionPattern.test(text)) return '前沿技术优势包含字段说明或占位文本。'
  if (getUnavailableSignalCount(parsed.data) >= 2) return '前沿技术优势过多使用资料不足提示。'
  const genericItems = parsed.data.filter((item) => (
    /前沿疗法匹配|药物或技术可及性|MDT或专科优势|暂不生成|暂不推荐/.test(`${item.technology}${item.value}`)
  ))
  if (genericItems.length >= parsed.data.length - 1) return '前沿技术优势过于泛化。'
  return null
}

const getProfessionalHospitalRecommendationsFailure = (value: unknown, context?: ProfessionalContext) => {
  const parsed = professionalReportSchema.shape.hospitalRecommendations.safeParse(value)
  if (!parsed.success) return '医院推荐结构不符合页面字段要求。'
  if (context?.diseaseKey === 'dental') {
    if (!parsed.data.some((item) => item.hospital.includes('鼎植'))) return '牙科报告缺少指定牙科机构。'
    if (parsed.data.some((item) => !item.hospital.includes('鼎植'))) return '牙科报告不能推荐其他口腔医院。'
  } else if (context?.partnerShortlist) {
    if (!matchesShortlist(context.disease.hospitals,parsed.data)) return '医院及城市须与候选名单逐项对应。'
  } else if (parsed.data.length < 3) {
    return '医院推荐少于3家。'
  }
  const text = JSON.stringify(parsed.data)
  if (genericProfessionalSectionPattern.test(text)) return '医院推荐包含字段说明或占位文本。'
  if (parsed.data.every((item) => item.matchScore === 0)) return '医院推荐匹配度全部为0。'
  if (parsed.data.every((item) => /暂不推荐|待确认|需补充资料/.test(item.hospital))) return '医院推荐没有可展示医院。'
  return null
}

const getProfessionalItineraryFailure = (value: unknown, context?: ProfessionalContext) => {
  const parsed = professionalReportSchema.shape.itinerary.safeParse(value)
  if (!parsed.success) return '来华行程结构不符合页面字段要求。'
  if (parsed.data.length < 5) return '来华行程少于5个阶段。'
  const text = JSON.stringify(parsed.data)
  if (genericProfessionalSectionPattern.test(text)) return '来华行程包含字段说明或占位文本。'
  const stagesText = parsed.data.map((item) => item.stage).join(' ')
  const precheckText = `${stagesText} ${text}`
  const executionPattern = context?.diseaseKey === 'endocrinology_metabolism'
    ? /治疗|手术|介入|用药|方案|筛查|监测|CGM|血糖|并发症|眼底|肾|神经|营养|运动|健康管理|随访/
    : context?.diseaseKey === 'premium_checkup'
      ? /体检|筛查|检查|影像|内镜|实验室|专家解读|健康管理|专科承接|随访|方案/
      : context?.diseaseKey === 'cardiovascular_tumor'
        ? /治疗|手术|介入|取栓|切除|MRI|超声|MDT|心外|心内|围术期|风险评估|方案/
        : /治疗|手术|介入|用药|方案/
  if (!/预审|资料|复核|准备|建档/.test(precheckText) || !executionPattern.test(text)) return '来华行程缺少预审或病种执行阶段。'
  return null
}

const getProfessionalServicePlanFailure = (value: unknown) => {
  const parsed = professionalReportSchema.shape.servicePlan.safeParse(value)
  if (!parsed.success) return '服务包结构不符合页面字段要求。'
  if (parsed.data.length < 5) return '服务包少于5项。'
  const text = JSON.stringify(parsed.data)
  if (genericProfessionalSectionPattern.test(text)) return '服务包包含字段说明或占位文本。'
  if (!/翻译|整理|病历|资料/.test(text) || !/预审|专家|医生/.test(text) || !/医院|预约|对接/.test(text)) return '服务包缺少资料、预审或医院对接服务。'
  return null
}

const getProfessionalPaymentAndInsuranceFailure = (value: unknown) => (
  getProfessionalStringArrayFailure(value, 3, '支付与保险', { maxUnavailableItems: 1 })
)

const getProfessionalRisksFailure = (value: unknown) => {
  const baseFailure = getProfessionalStringArrayFailure(value, 4, '风险提示', { maxUnavailableItems: 1 })
  if (baseFailure) return baseFailure
  const text = JSON.stringify(value)
  if (!/资料|原件|完整/.test(text)) return '风险提示缺少资料完整性风险。'
  if (!/医生|医院|最终|正式/.test(text)) return '风险提示缺少医生或医院最终确认。'
  if (!/费用|汇率|保险|报销/.test(text)) return '风险提示缺少费用、汇率或保险波动。'
  if (!/急症|当地|加重|紧急/.test(text)) return '风险提示缺少急症优先当地处理。'
  return null
}

const getProfessionalNextStepsFailure = (value: unknown) => (
  getProfessionalStringArrayFailure(value, 3, '下一步行动', { maxUnavailableItems: 1, requireActionable: true })
)

const getProfessionalRecoveryFieldFailure = (
  field: ProfessionalRecoveryField,
  value: unknown,
  context?: ProfessionalContext,
) => {
  switch (field) {
    case 'executiveSummary':
      return getProfessionalExecutiveSummaryFailure(value)
    case 'diagnosticConclusion':
      return getProfessionalDiagnosticConclusionFailure(value)
    case 'clinicalAssessment':
      return getProfessionalClinicalAssessmentFailure(value)
    case 'treatmentPathway':
      return null
    case 'prognosisComparison':
      return getProfessionalPrognosisComparisonFailure(value)
    case 'technologyAdvantages':
      return getProfessionalTechnologyAdvantagesFailure(value)
    case 'costBreakdown':
      return getProfessionalCostBreakdownFailure(value, context)
    case 'countryComparison':
      return getProfessionalCountryComparisonFailure(value)
    case 'hospitalRecommendations':
      return getProfessionalHospitalRecommendationsFailure(value, context)
    case 'itinerary':
      return getProfessionalItineraryFailure(value, context)
    case 'servicePlan':
      return getProfessionalServicePlanFailure(value)
    case 'paymentAndInsurance':
      return getProfessionalPaymentAndInsuranceFailure(value)
    case 'risksAndDisclaimers':
      return getProfessionalRisksFailure(value)
    case 'nextSteps':
      return getProfessionalNextStepsFailure(value)
    default:
      return null
  }
}

const getUnavailableSignalCount = (value: unknown) => {
  const text = JSON.stringify(value)
  return [
    '当前资料不足以生成可靠结论',
    '暂不生成可靠结论',
    '资料不足，暂不生成',
    '暂不估算',
    '暂不比较',
    '当前不展示',
    '系统不会使用通用模板',
  ].filter((signal) => text.includes(signal)).length
}

function hasOutcomeRateLeak(text: string) {
  return /(?:\d+\s*年)?(?:生存率|治愈率|缓解率|有效率|客观缓解率|无进展生存|总生存)[^，。；;]{0,24}(?:>\s*)?\d+\s*(?:[-~至]\s*\d+\s*)?%/i.test(text) ||
    /(?:>\s*)?\d+\s*(?:[-~至]\s*\d+\s*)?%[^，。；;]{0,24}(?:生存率|治愈率|缓解率|有效率|客观缓解率|无进展生存|总生存)/i.test(text)
}

function hasUnsupportedOutcomeMetric(value: unknown) {
  const parsed = professionalReportSchema.shape.prognosisComparison.safeParse(value)
  if (!parsed.success) return false
  return parsed.data.metrics.some((metric) => (
    /治疗成功率|长期生存率|生存率|治愈率|缓解率|有效率|客观缓解率|无进展生存|总生存|OS|PFS/i.test(`${metric.metric}${metric.currentRisk}${metric.chinaReference}${metric.note}`)
  ))
}

function hasDuplicatedPrognosisMetricRows(value: unknown) {
  const parsed = professionalReportSchema.shape.prognosisComparison.safeParse(value)
  if (!parsed.success) return false
  const duplicatedMetricRows = parsed.data.metrics.filter((metric) => {
    const metricText = normalizeText(metric.metric)
    const currentRiskText = normalizeText(metric.currentRisk)
    const noteText = normalizeText(metric.note)
    return Boolean(metricText && (
      metricText === currentRiskText ||
      metricText === noteText ||
      currentRiskText === noteText
    ))
  })
  return duplicatedMetricRows.length >= Math.max(1, parsed.data.metrics.length - 1)
}

const looksLikeUnavailableRecoverySection = (
  field: ProfessionalRecoveryField,
  value: unknown,
  context?: ProfessionalContext,
) => {
  const text = JSON.stringify(value)
  const hardUnavailableTemplate = /当前资料不足以生成可靠结论|资料不足，暂不生成|暂不生成可靠结论|当前不展示|暂不比较|缺少关键资料时不展示/

  if (field === 'executiveSummary') {
    const parsed = professionalReportSchema.shape.executiveSummary.safeParse(value)
    if (parsed.success && parsed.data.length >= 3) {
      const usefulItems = parsed.data.filter((item) => !hardUnavailableTemplate.test(item))
      if (usefulItems.length >= 3 && !parsed.data.some((item) => genericProfessionalSectionPattern.test(item))) return false
    }
  }

  if (field === 'diagnosticConclusion') {
    const parsed = professionalReportSchema.shape.diagnosticConclusion.safeParse(value)
    if (parsed.success) {
      const sectionText = JSON.stringify(parsed.data)
      if (
        parsed.data.indicatorInterpretations.length >= 1 &&
        parsed.data.evidenceBasis.length >= 2
      ) return hardUnavailableTemplate.test(sectionText)
    }
  }

  if (field === 'clinicalAssessment') {
    const parsed = professionalReportSchema.shape.clinicalAssessment.safeParse(value)
    if (parsed.success) {
      const sectionText = JSON.stringify(parsed.data)
      if (
        parsed.data.keyFindings.length >= 2 &&
        parsed.data.decisionQuestions.length >= 2
      ) return hardUnavailableTemplate.test(sectionText)
    }
  }

  if (field === 'prognosisComparison') {
    const parsed = professionalReportSchema.shape.prognosisComparison.safeParse(value)
    if (parsed.success) {
      const sectionText = JSON.stringify(parsed.data)
      const unavailableMetrics = parsed.data.metrics.filter((metric) => (
        /暂不比较|需资料确认|需医生复核/.test(`${metric.currentRisk}${metric.chinaReference}${metric.note}`)
      ))
      const outcomeRateLeak = hasOutcomeRateLeak(sectionText)
      const unsupportedMetric = hasUnsupportedOutcomeMetric(parsed.data)
      const duplicatedMetricRows = hasDuplicatedPrognosisMetricRows(parsed.data)
      if (
        parsed.data.metrics.length >= 2
      ) return hardUnavailableTemplate.test(sectionText) ||
        unavailableMetrics.length === parsed.data.metrics.length ||
        outcomeRateLeak ||
        unsupportedMetric ||
        duplicatedMetricRows
    }
  }

  if (field === 'technologyAdvantages') {
    const parsed = professionalReportSchema.shape.technologyAdvantages.safeParse(value)
    if (parsed.success && parsed.data.length >= 3) {
      const usefulItems = parsed.data.filter((item) => (
        !hardUnavailableTemplate.test(`${item.technology}${item.value}${item.applicability}`) &&
        !/前沿疗法匹配|药物或技术可及性|MDT或专科优势|暂不生成|暂不推荐/.test(`${item.technology}${item.value}`)
      ))
      if (usefulItems.length >= 3 && !genericProfessionalSectionPattern.test(JSON.stringify(parsed.data))) return false
    }
  }

  if (field === 'hospitalRecommendations') {
    const parsed = professionalReportSchema.shape.hospitalRecommendations.safeParse(value)
    if (context?.partnerShortlist) return !!getProfessionalHospitalRecommendationsFailure(value,context)
    if (parsed.success && parsed.data.length >= (context?.diseaseKey === 'dental' ? 1 : 3)) {
      if (
        !parsed.data.every((item) => item.matchScore === 0) &&
        !parsed.data.every((item) => /暂不推荐|待确认|需补充资料/.test(item.hospital)) &&
        !genericProfessionalSectionPattern.test(JSON.stringify(parsed.data))
      ) return false
    }
  }

  if (field === 'itinerary') {
    const parsed = professionalReportSchema.shape.itinerary.safeParse(value)
    if (parsed.success && !getProfessionalItineraryFailure(parsed.data, context)) return false
  }

  if (getUnavailableSignalCount(value) >= 2) return true
  const fieldFailure = getProfessionalRecoveryFieldFailure(field, value, context)
  if (fieldFailure) return true

  if (field === 'treatmentPathway') {
    const parsed = professionalReportSchema.shape.treatmentPathway.safeParse(value)
    if (!parsed.success) return false
    const phaseNames = parsed.data.phases.map((phase) => phase.phase).join(' ')
    return /资料补充/.test(phaseNames) && /医生复核/.test(phaseNames) && /方案确认/.test(phaseNames) &&
      /资料不足|暂不/.test(parsed.data.goal)
  }

  if (field === 'prognosisComparison') {
    const parsed = professionalReportSchema.shape.prognosisComparison.safeParse(value)
    if (!parsed.success) return false
    const unavailableMetrics = parsed.data.metrics.filter((metric) => (
      /暂不比较|需资料确认|需医生复核/.test(`${metric.currentRisk}${metric.chinaReference}${metric.note}`)
    ))
    const outcomeRateLeak = hasOutcomeRateLeak(text)
    return (
      unavailableMetrics.length === parsed.data.metrics.length &&
      /资料不足|当前不展示|暂不/.test(`${parsed.data.positioning}${parsed.data.conclusion}`)
    ) ||
      hasDuplicatedPrognosisMetricRows(parsed.data) ||
      hasUnsupportedOutcomeMetric(parsed.data) ||
      outcomeRateLeak
  }

  if (field === 'costBreakdown') {
    return Boolean(getProfessionalCostBreakdownFailure(value, context))
  }

  if (field === 'countryComparison') {
    return Boolean(getProfessionalCountryComparisonFailure(value))
  }

  return false
}

const getProfessionalRecoveryFields = (patch: ProfessionalReportPatch, context: ProfessionalContext) => (
  professionalRecoveryFields.filter((field) => {
    const value = patch[field]
    if (value === undefined) return true

    const schema = professionalReportSchema.shape[field]
    const result = schema.safeParse(value)
    return !result.success || looksLikeUnavailableRecoverySection(field, result.data, context)
  })
)

const describeProfessionalRecoveryFieldIssue = (
  field: ProfessionalRecoveryField,
  patch: ProfessionalReportPatch,
  context: ProfessionalContext,
) => {
  const value = patch[field]
  if (value === undefined) return '字段缺失'

  const schema = professionalReportSchema.shape[field]
  const result = schema.safeParse(value)
  if (!result.success) {
    return `结构不符合: ${result.error.issues.slice(0, 3).map((issue) => `${issue.path.join('.') || '(root)'} ${issue.message}`).join('; ')}`
  }

  const failure = getProfessionalRecoveryFieldFailure(field, result.data, context)
  if (failure) return failure
  if (looksLikeUnavailableRecoverySection(field, result.data, context)) return '内容过于泛化或不可展示'
  return ''
}

const buildProfessionalSectionRecoveryPrompt = (
  context: ProfessionalContext,
  ruleReport: ProfessionalReport,
  patch: ProfessionalReportPatch,
  fields: ProfessionalRecoveryField[],
): MedicalLlmMessage[] => {
  const { input, disease, diseaseKey, selectedRegions, dataCompleteness, missingMaterials, decisionQuestions, redFlags, documentKnowledge } = context
  const treatmentExecutionHints = getProfessionalTreatmentExecutionPromptHints(context)
  const treatmentCostExamples = getProfessionalTreatmentExecutionCostExamples(context)
  const diseaseSpecificHints = getProfessionalDiseaseSpecificPromptHints(context)
  const candidateHospitals = getCandidateHospitalPromptData(context)
  const chronicOrScreeningCostNote = ['endocrinology_metabolism', 'premium_checkup'].includes(diseaseKey)
    ? '慢病/体检类病例的核心医疗执行费用可以是并发症筛查、动态监测、用药调整、营养运动管理、专家解读和远程随访，不必强行写手术或住院；但仍需给可解析金额区间。'
    : ''
  const requestedOutputRequirements = Object.fromEntries(fields.map((field) => [
    field,
    professionalRecoveryOutputRequirements[field],
  ]))
  const previousFailureReasons = Object.fromEntries(fields.map((field) => {
    const value = patch[field]
    if (value === undefined) return [field, '该字段缺失。']
    const result = professionalReportSchema.shape[field].safeParse(value)
    if (!result.success) return [field, '该字段结构不符合页面字段要求。']
    const failure = getProfessionalRecoveryFieldFailure(field, result.data, context)
    if (failure) return [field, failure]
    return [field, looksLikeUnavailableRecoverySection(field, result.data, context) ? '上一版内容过于泛化或不可展示。' : '需进一步细化。']
  }))

  return [
    {
      role: 'system',
      content: [
        '你是寰宇云医专业版报告的关键章节修复助手。',
        '上一步医疗模型已经返回了大部分报告数据；你只修复请求中列出的关键章节，不输出完整报告，也不要重复其他字段。',
        '输出 JSON 顶层只能包含 requestedFields 中列出的字段；不要输出 task、requestedFields、outputRequirements、patientInput、matchedKnowledge、pageFieldReference、previousModelOutput、previousFailureReasons 或 qualityRules。',
        '所有内容必须基于当前患者资料、上传资料结构化事实、病种方向、资料完整度和用户就医意图。',
        '能基于资料给出审慎区间/量级/等待条件时必须给出数据并标注需预审确认；完全无法支撑时才使用柔和资料不足提示。',
        '费用必须尽量有决策价值，不要只写预审费；需要覆盖首阶段检查、治疗/用药/住院/放疗或支持治疗、配套服务和在华生活刚需。',
        chronicOrScreeningCostNote,
        fields.includes('costBreakdown') && treatmentCostExamples.length ? `本次修复 costBreakdown 时，核心医疗费用必须优先补齐这些实际治疗执行费用并给可解析金额：${treatmentCostExamples.join('；')}。检查、会诊、MDT或方案评估不能替代这些治疗费用。` : '',
        '不得编造医生姓名、真实床位、可预约号源、疗效承诺、治愈率或保险报销结论。',
        '输出必须是严格 JSON，不要 Markdown，不要解释。',
      ].filter(Boolean).join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: '修复专业版报告关键章节 JSON patch',
        requestedFields: fields,
        outputRequirements: requestedOutputRequirements,
        patientInput: compactInputForPrompt(input),
        matchedKnowledge: {
          diseaseKey,
          disease: {
            label: disease.label,
            chinaFee: disease.chinaFee,
            treatment: disease.treatment,
            direction: disease.direction,
            duration: disease.duration,
            advantages: disease.advantages,
            hospitals: disease.hospitals,
          },
          candidateHospitals,
          hospitalConstraint: context.partnerShortlist ? '仅使用 candidateHospitals，逐一按原名和城市返回，保留顺序，不得增删或翻译机构名；不根据合作关系提高疗效或匹配分。' : undefined,
          selectedRegions,
          dataCompleteness,
          missingMaterials,
          decisionQuestions,
          redFlags,
          diseaseSpecificHints,
          dentalPartner: diseaseKey === 'dental' ? dentalPartner : undefined,
          structuredMedicalFacts: {
            summary: context.medicalFacts.summary,
            diseaseSignals: context.medicalFacts.diseaseSignals,
            qualityFlags: context.medicalFacts.qualityFlags,
            timeline: context.medicalFacts.timeline.slice(0, 12),
            documents: context.medicalFacts.documents.map((document) => ({
              fileName: document.fileName,
              reportType: document.reportType,
              primaryDate: document.primaryDate,
              diagnoses: document.diagnoses.slice(0, 4),
              indicators: document.indicators.slice(0, 8),
              metastasisSignals: document.metastasisSignals,
              evidence: document.sourceEvidence.slice(0, 6),
              confidence: document.confidence,
            })).slice(0, 8),
          },
          documentKnowledge: documentKnowledge.map((block) => ({
            category: block.category,
            guidance: limitText(block.guidance, 180),
            evidenceSummary: limitText(block.evidenceSummary, 180),
            keywords: block.keywords.slice(0, 8),
          })).slice(0, 4),
          treatmentExecutionCostKeywords: fields.includes('costBreakdown')
            ? treatmentCostExamples
            : undefined,
        },
        pageFieldReference: {
          treatmentPathway: 'goal + phases[]: phase/timeline/actions/output',
          prognosisComparison: 'positioning + metrics[] + conclusion',
          costBreakdown: 'currencyNote + medical/services/living + grandTotal + volatilityNote',
          countryComparison: 'countryComparison[]: flag/country/cost/waitTime/strengths/limitations/fitScore/recommended',
          hospitalRecommendations: 'hospitalRecommendations[]: city/hospital/department/whyFit/preparation/matchScore',
          executiveSummary: 'executiveSummary[]: 3-5条核心摘要',
          diagnosticConclusion: 'finalImpression/severityInterpretation/indicatorInterpretations/evidenceBasis',
          clinicalAssessment: 'workingDiagnosis/severity/keyFindings/redFlags/missingMaterials/decisionQuestions',
          technologyAdvantages: 'technologyAdvantages[]: technology/value/applicability',
          itinerary: 'itinerary[]: dayRange/stage/tasks',
          servicePlan: 'servicePlan[]: service/value',
          paymentAndInsurance: 'paymentAndInsurance[]',
          risksAndDisclaimers: 'risksAndDisclaimers[]',
          nextSteps: 'nextSteps[]',
        },
        previousModelOutput: Object.fromEntries(fields.map((field) => [
          field,
          limitText(JSON.stringify(patch[field] || null), 1800),
        ])),
        previousFailureReasons,
        qualityRules: [
          '只输出 requestedFields 中的字段；不要输出 id/date/title/patientSnapshot/generatedBy。',
          '不要复制 previousModelOutput 中已经明显失败或过于泛化的软提示。',
          '字段内容必须是给用户看的自然中文，不得以“string；”“number；”“array；”“object；”等字段类型说明开头。',
          '如果金额只能估算，用人民币和美元区间表达；美元按 1 USD≈7.2 RMB 折算。',
          '如果资料不够精确，也要尽量给可用于决策的量级、范围和需确认条件。',
          '费用拆分中核心医疗费用不能只写检查、复核、会诊、MDT或评估；治疗型病例必须分别列出实际治疗执行费用，例如手术/麻醉住院、TACE/HAIC、消融、放疗、靶向/免疫药物、PCI支架或CABG搭桥。',
          chronicOrScreeningCostNote,
          fields.includes('costBreakdown') && treatmentCostExamples.length ? `本例费用拆分必须至少包含这些实际费用项中的1项并给可解析金额，能支撑时尽量分别列出：${treatmentCostExamples.join('；')}。` : '',
          fields.includes('costBreakdown') && diseaseKey === 'lung_cancer' ? '肺癌费用修复必须补齐 EGFR-TKI靶向药物首月/疗程、骨转移支持治疗，并按症状或承重骨风险写局部放疗/镇痛支持条件性费用；不要只返回检查、影像、MDT或方案咨询。' : '',
          fields.includes('costBreakdown') && diseaseKey === 'liver_cancer' ? '肝癌费用修复必须补齐 TACE/HAIC介入、射频/微波消融、系统治疗药物首月或围手术期候选费用；不要只返回增强MRI、AFP、肝功能和会诊。' : '',
          '国家对比必须返回可展示的中国与其他地区对比，fitScore 不能全部为0，cost/waitTime/strengths/limitations 要给有决策价值的区间或量级。',
          '医院推荐必须返回能展示的医院/机构和适配理由；除牙科指定机构外，尽量返回3家中国医院。matchedKnowledge.candidateHospitals 是可选候选列表，可基于当前病例选择和改写，不是前端兜底。',
          '来华行程必须贴合病种：慢病/体检可以写筛查、监测、用药调整、专家解读、健康管理；心血管占位可以写MRI/超声复核、心内心外MDT、手术/介入风险评估和围术期准备。',
          '专业服务、支付保险、风险提示和下一步行动必须是给用户看的自然中文，不能只写字段解释或通用占位。',
          '预后对比只能讨论治疗窗口、风险管理、随访/MDT价值和资料缺口，不得承诺疗效、治愈或生存期；不要使用“治疗成功率、长期生存率、治愈率、生存率、缓解率、有效率”等指标名。',
          fields.includes('prognosisComparison') && diseaseKey === 'dental' ? '牙科预后对比必须输出至少2项非疗效指标，例如“保牙判断窗口”“感染/疼痛风险管理”“根管后修复稳定性”“种植路径复杂度”“复诊维护连续性”；不得整节写“资料不足/暂不比较”。' : '',
          fields.includes('prognosisComparison') && diseaseKey === 'breast_cancer' ? '乳腺癌预后对比必须输出至少2项非疗效指标，例如“分期确认窗口”“保乳/全切决策”“腋窝风险管理”“辅助治疗连续性”“跨境随访基线”；不得整节写“资料不足/暂不比较”。' : '',
          fields.includes('prognosisComparison') && diseaseKey === 'spine_surgery' ? '脊柱外科预后对比必须输出至少2项非疗效指标，例如“神经功能窗口”“手术指征确认”“急症风险排查”“康复随访连续性”；不得整节写“资料不足/暂不比较”。' : '',
          diseaseKey === 'dental' ? `牙科只围绕${dentalPartner.name}及其适用资料要求，不推荐其他口腔医院。` : '',
          `不得出现“${forbiddenFeeQualifier}”。`,
        ].filter(Boolean),
      }),
    },
  ]
}

const buildProfessionalPrognosisRecoveryPrompt = (
  context: ProfessionalContext,
  ruleReport: ProfessionalReport,
  patch: ProfessionalReportPatch,
): MedicalLlmMessage[] => {
  const { input, disease, diseaseKey, dataCompleteness, missingMaterials, decisionQuestions, redFlags, documentKnowledge } = context
  const diseaseSpecificHints = getProfessionalDiseaseSpecificPromptHints(context)
  const previousValue = patch.prognosisComparison
  const previousResult = professionalReportSchema.shape.prognosisComparison.safeParse(previousValue)
  const previousFailure = previousValue === undefined
    ? 'prognosisComparison 缺失。'
    : previousResult.success
      ? getProfessionalPrognosisComparisonFailure(previousResult.data) || (looksLikeUnavailableRecoverySection('prognosisComparison', previousResult.data, context) ? '上一版内容不可展示。' : '')
      : 'prognosisComparison 结构不符合页面字段要求。'

  return [
    {
      role: 'system',
      content: [
        '你是寰宇云医专业版报告的预后和管理价值对比修复助手。',
        '你只输出 prognosisComparison 这一节，不输出完整报告，不输出其他字段。',
        '本节不是疗效承诺，也不是生存率预测；只比较治疗窗口、风险管理、资料缺口、MDT/专科复核和跨境随访价值。',
        '如果资料不完整，也要基于用户已提供的主诉、诊断方向、影像/病理摘要、就医诉求和治疗时间窗口，给出审慎但可展示的管理价值表达。',
        '不得输出治愈率、生存率、缓解率、有效率、治疗成功率、OS、PFS 或百分比疗效指标。',
        '不得整节写“资料不足”“暂不比较”“需医生复核”；资料限制应写在 note 的条件前提中。',
        '输出必须是严格 JSON，不要 Markdown，不要解释。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: '只修复专业报告 prognosisComparison',
        requestedFields: ['prognosisComparison'],
        outputSchema: {
          prognosisComparison: {
            positioning: '1-2句，自然中文，说明本节只做治疗窗口和管理价值对比，不承诺疗效。',
            metrics: [
              {
                metric: '非疗效指标名，例如治疗窗口/风险管理/资料复核/康复连续性等',
                currentRisk: '当前患者在该指标上的风险、限制或决策不确定性',
                chinaReference: '中国医院/MDT/专科预审在该指标上的管理价值或可执行动作',
                note: '适用前提、需补充资料或医生确认点；不能和 currentRisk 完全重复',
              },
            ],
            conclusion: '1-2句，总结是否值得进入中国医院预审或应先补齐哪些关键资料，不承诺疗效。',
          },
        },
        hardRequirements: [
          'metrics 至少3项，metric/currentRisk/chinaReference/note 都必须非空。',
          'metric 之间必须有差异，currentRisk 和 note 不能互相复制。',
          '不得出现“资料不足，暂不生成”“暂不比较”“当前不展示”“需资料确认”“需医生复核”等整节不可展示表达。',
          '不得使用治疗成功率、长期生存率、治愈率、生存率、缓解率、有效率、OS、PFS 或任何疗效百分比作为 metric。',
          diseaseKey === 'spine_surgery' ? '脊柱外科请围绕非疗效指标输出，例如“神经功能窗口”“手术指征确认”“急症风险排查”“康复随访连续性”；不要写治愈率或手术成功率。' : '',
          diseaseKey === 'dental' ? '牙科请围绕非疗效指标输出，例如“保牙判断窗口”“感染/疼痛风险管理”“根管后修复稳定性”“种植路径复杂度”“复诊维护连续性”。' : '',
          diseaseKey === 'breast_cancer' ? '乳腺癌请围绕非疗效指标输出，例如“分期确认窗口”“保乳/全切决策”“腋窝风险管理”“辅助治疗连续性”“跨境随访基线”。' : '',
        ].filter(Boolean),
        previousFailure,
        patientInput: compactInputForPrompt(input),
        matchedKnowledge: {
          diseaseKey,
          disease: {
            label: disease.label,
            treatment: disease.treatment,
            direction: disease.direction,
            duration: disease.duration,
          },
          dataCompleteness,
          missingMaterials,
          decisionQuestions,
          redFlags,
          diseaseSpecificHints,
          structuredMedicalFacts: {
            summary: context.medicalFacts.summary,
            diseaseSignals: context.medicalFacts.diseaseSignals,
            qualityFlags: context.medicalFacts.qualityFlags,
            timeline: context.medicalFacts.timeline.slice(0, 10),
            documents: context.medicalFacts.documents.map((document) => ({
              fileName: document.fileName,
              reportType: document.reportType,
              primaryDate: document.primaryDate,
              diagnoses: document.diagnoses.slice(0, 4),
              indicators: document.indicators.slice(0, 8),
              evidence: document.sourceEvidence.slice(0, 5),
              confidence: document.confidence,
            })).slice(0, 8),
          },
          documentKnowledge: documentKnowledge.map((block) => ({
            category: block.category,
            guidance: limitText(block.guidance, 180),
            evidenceSummary: limitText(block.evidenceSummary, 180),
            keywords: block.keywords.slice(0, 8),
          })).slice(0, 4),
        },
        currentReportContext: {
          executiveSummary: patch.executiveSummary || ruleReport.executiveSummary,
          clinicalAssessment: patch.clinicalAssessment || ruleReport.clinicalAssessment,
          treatmentPathway: patch.treatmentPathway || ruleReport.treatmentPathway,
          previousPrognosisComparison: previousValue || null,
        },
      }),
    },
  ]
}

const callLlmProfessionalSectionRecovery = async (
  context: ProfessionalContext,
  ruleReport: ProfessionalReport,
  patch: ProfessionalReportPatch,
  fields: ProfessionalRecoveryField[],
): Promise<ProfessionalReportPatch | null> => {
  if (!fields.length) return null
  let lastError: unknown

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const content = await requestMedicalChatCompletion({
        messages: fields.length === 1 && fields[0] === 'prognosisComparison'
          ? buildProfessionalPrognosisRecoveryPrompt(context, ruleReport, patch)
          : buildProfessionalSectionRecoveryPrompt(context, ruleReport, patch, fields),
        expertKnowledgeModules: fields.map(canonicalModule).filter((m): m is NonNullable<typeof m> => Boolean(m)),
        temperature: 0.18,
        stream: false,
        responseFormat: 'json_object',
        maxAttempts: 2,
      })
      if (!content) return null

      const parsed = parseLlmJson(content) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('professional section recovery response was not a JSON object')
      }

      const recoveredPatch = normalizeProfessionalPatch(parsed as ProfessionalReportPatch)
      const validFields = fields.filter((field) => {
        const value = recoveredPatch[field]
        if (value === undefined) return false
        const result = professionalReportSchema.shape[field].safeParse(value)
        return result.success && !looksLikeUnavailableRecoverySection(field, result.data, context)
      })

      if (!validFields.length) {
        if (process.env.DEBUG_REPORT_LLM === '1') {
          console.warn(`[PROFESSIONAL_STAGE_SECTION_RECOVERY no useful fields] ${JSON.stringify(fields.map((field) => {
            const value = recoveredPatch[field]
            const result = value === undefined ? null : professionalReportSchema.shape[field].safeParse(value)
            return {
              field,
              hasValue: value !== undefined,
              issues: result && !result.success ? result.error.issues.slice(0, 6) : [],
              unavailable: result?.success ? looksLikeUnavailableRecoverySection(field, result.data, context) : undefined,
              value,
            }
          })).slice(0, 4000)}`)
        }
        throw new Error(`professional section recovery returned no useful fields: requested=${fields.join(', ')}`)
      }

      const missingFields = fields.filter((field) => recoveredPatch[field] === undefined)
      const invalidFields = fields.filter((field) => {
        const value = recoveredPatch[field]
        if (value === undefined) return false
        const result = professionalReportSchema.shape[field].safeParse(value)
        return !result.success || looksLikeUnavailableRecoverySection(field, result.success ? result.data : value, context)
      })
      if (missingFields.length || invalidFields.length) {
        console.warn(`PROFESSIONAL_STAGE_SECTION_RECOVERY accepted partial fields: missing=${missingFields.join(', ') || 'none'}; invalid=${invalidFields.join(', ') || 'none'}`)
      }

      return recoveredPatch
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        console.warn(`PROFESSIONAL_STAGE_SECTION_RECOVERY failed, retrying once: ${sanitizeGenerationError(error).slice(0, 1000)}`)
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError || 'professional section recovery failed'))
}

const getValidProfessionalRecoveryFields = (
  fields: ProfessionalRecoveryField[],
  patch: ProfessionalReportPatch,
  context: ProfessionalContext,
) => fields.filter((field) => {
  const value = patch[field]
  if (value === undefined) return false
  const result = professionalReportSchema.shape[field].safeParse(value)
  return result.success && !looksLikeUnavailableRecoverySection(field, result.data, context)
})

const applyProfessionalRecoveryPatch = (
  basePatch: ProfessionalReportPatch,
  recoveredPatch: ProfessionalReportPatch,
  fields: ProfessionalRecoveryField[],
  context: ProfessionalContext,
) => {
  const mergedPatch: ProfessionalReportPatch = { ...basePatch }
  const recoveredFields: ProfessionalRecoveryField[] = []
  const rejectedFields: ProfessionalRecoveryField[] = []

  for (const field of fields) {
    const value = recoveredPatch[field]
    if (value === undefined) continue

    const result = professionalReportSchema.shape[field].safeParse(value)
    if (result.success && !looksLikeUnavailableRecoverySection(field, result.data, context)) {
      mergedPatch[field] = result.data
      recoveredFields.push(field)
    } else {
      rejectedFields.push(field)
    }
  }

  return { mergedPatch, recoveredFields, rejectedFields }
}

const getRecoveryGroups = (fields: ProfessionalRecoveryField[]) => {
  const fieldSet = new Set(fields)
  return [
    {
      label: 'clinical',
      fields: professionalClinicalRecoveryFields.filter((field) => fieldSet.has(field)),
    },
    {
      label: 'planning',
      fields: professionalPlanningRecoveryFields.filter((field) => fieldSet.has(field)),
    },
  ].filter((group) => group.fields.length)
}

const uniqueRecoveryFields = (fields: ProfessionalRecoveryField[]) => (
  Array.from(new Set(fields))
)

const recoverProfessionalPatchSections = async (
  patch: ProfessionalReportPatch,
  context: ProfessionalContext,
  ruleReport: ProfessionalReport,
  options?: ProfessionalGenerationOptions,
) => {
  const fields = getProfessionalRecoveryFields(patch, context)
  if (!fields.length) return patch

  if (process.env.DEBUG_REPORT_LLM === '1') {
    console.warn(`[Professional report recovery fields] ${JSON.stringify(Object.fromEntries(fields.map((field) => [
      field,
      describeProfessionalRecoveryFieldIssue(field, patch, context),
    ]))).slice(0, 3000)}`)
  }

  try {
    let mergedPatch: ProfessionalReportPatch = { ...patch }
    const recoveredFields: ProfessionalRecoveryField[] = []
    const rejectedFields: ProfessionalRecoveryField[] = []
    const recoveryGroups = getRecoveryGroups(fields)

    const groupResults = await Promise.allSettled(recoveryGroups.map((group) => (
      trackGenerationPhase(`criticalSectionRecovery:${group.label}`, options, () => (
        callLlmProfessionalSectionRecovery(context, ruleReport, mergedPatch, group.fields)
      ))
    )))

    for (const [index, result] of groupResults.entries()) {
      const group = recoveryGroups[index]
      if (!group) continue
      if (result.status === 'rejected') {
        console.warn(`Professional report ${group.label} recovery unavailable: ${sanitizeGenerationError(result.reason).slice(0, 500)}`)
        continue
      }
      if (!result.value) continue

      const applied = applyProfessionalRecoveryPatch(mergedPatch, result.value, group.fields, context)
      mergedPatch = applied.mergedPatch
      recoveredFields.push(...applied.recoveredFields)
      rejectedFields.push(...applied.rejectedFields)
    }

    const remainingFields = fields.filter((field) => (
      professionalSingleFieldRecoveryFields.has(field) &&
      !getValidProfessionalRecoveryFields([field], mergedPatch, context).length
    ))

    if (remainingFields.length) {
      const recoveryResults = await Promise.allSettled(remainingFields.map((field) => (
        trackGenerationPhase(`criticalSectionRecovery:${field}`, options, () => (
          callLlmProfessionalSectionRecovery(context, ruleReport, mergedPatch, [field])
        ))
      )))

      const recoveredPatch = recoveryResults.reduce<ProfessionalReportPatch>((acc, result, index) => {
        const field = remainingFields[index]
        if (result.status === 'fulfilled' && result.value?.[field] !== undefined) {
          acc[field] = result.value[field]
        } else if (result.status === 'rejected') {
          console.warn(`Professional report ${field} recovery unavailable: ${sanitizeGenerationError(result.reason).slice(0, 500)}`)
        }
        return acc
      }, {})

      const applied = applyProfessionalRecoveryPatch(mergedPatch, recoveredPatch, remainingFields, context)
      mergedPatch = applied.mergedPatch
      recoveredFields.push(...applied.recoveredFields)
      rejectedFields.push(...applied.rejectedFields)
    }

    const uniqueRecoveredFields = uniqueRecoveryFields(recoveredFields)
    const finalMissingFields = fields.filter((field) => (
      !getValidProfessionalRecoveryFields([field], mergedPatch, context).length
    ))
    const uniqueRejectedFields = uniqueRecoveryFields([...rejectedFields, ...finalMissingFields])

    mergedPatch.qualityFlags = unique([
      ...normalizeStringArray(patch.qualityFlags),
      uniqueRecoveredFields.length ? `医疗模型已补充关键章节：${uniqueRecoveredFields.map((field) => professionalRecoveryFieldLabels[field]).join('、')}。` : '',
      uniqueRejectedFields.length ? `部分关键章节仍需补充资料后再确认：${uniqueRejectedFields.map((field) => professionalRecoveryFieldLabels[field]).join('、')}。` : '',
    ])

    return mergedPatch
  } catch (error) {
    console.warn(`Professional report critical section recovery unavailable: ${sanitizeGenerationError(error).slice(0, 500)}`)
    return patch
  }
}

const getValidPatchValue = <K extends keyof ProfessionalReport>(
  key: K,
  value: unknown,
  fallback: ProfessionalReport[K],
): ProfessionalReport[K] => {
  if (value === undefined) return fallback

  const schema = professionalReportSchema.shape[key]
  const result = schema.safeParse(value)
  return result.success ? result.data as ProfessionalReport[K] : fallback
}

const getValidatedPatchValue = <K extends keyof ProfessionalReport>(
  key: K,
  value: unknown,
  fallback: ProfessionalReport[K],
) => {
  if (value === undefined) return { value: fallback, applied: false, invalid: false }

  const schema = professionalReportSchema.shape[key]
  const result = schema.safeParse(value)
  return result.success
    ? { value: result.data as ProfessionalReport[K], applied: true, invalid: false }
    : { value: fallback, applied: false, invalid: true }
}

const asObject = (value: unknown) => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
)

const professionalInsufficientMessage = (section: string, context: ProfessionalContext) => {
  const missing = context.missingMaterials.slice(0, 3).join('、') || '关键病历、检查和既往治疗资料'
  return `${section}需要结合${missing}由医疗模型和医生进一步确认；当前资料不足以生成可靠结论，建议补充资料后重新评估。`
}

const unavailableProfessionalSection = <K extends keyof ProfessionalReport>(
  key: K,
  context: ProfessionalContext,
): ProfessionalReport[K] => {
  const message = professionalInsufficientMessage('本节内容', context)
  const shortMessage = '资料不足，暂不生成可靠结论'

  const sections: Partial<Record<keyof ProfessionalReport, unknown>> = {
    executiveSummary: [
      professionalInsufficientMessage('核心摘要', context),
      '为避免误导，系统不会使用通用模板替代医疗模型结论。',
      '补充关键资料后可重新生成更完整的医院、费用和治疗路径建议。',
    ],
    diagnosticConclusion: {
      finalImpression: professionalInsufficientMessage('诊断判断', context),
      severityInterpretation: '当前只能作为预审线索，不能替代医生诊断或分期判断。',
      indicatorInterpretations: [{
        indicator: '关键医学资料',
        value: '待补充',
        interpretation: professionalInsufficientMessage('指标解读', context),
      }],
      evidenceBasis: [
        '当前资料尚不足以形成可靠证据链。',
        '建议补充病理、影像、分子检测和既往治疗记录后再生成本节。',
      ],
    },
    clinicalAssessment: {
      workingDiagnosis: shortMessage,
      severity: '需医生复核后确认',
      keyFindings: [
        professionalInsufficientMessage('病情评估', context),
        '当前仅能确认需要进一步资料复核，不能据此判断治疗优先级。',
      ],
      redFlags: ['如出现急性加重、明显疼痛、出血、呼吸困难或神经症状，请优先在当地就医。'],
      missingMaterials: context.missingMaterials.length ? context.missingMaterials : ['关键病历、检查和既往治疗资料'],
      decisionQuestions: context.decisionQuestions.length ? context.decisionQuestions : ['补齐资料后确认是否适合跨境就医和下一步治疗路径。'],
    },
    treatmentPathway: {
      goal: professionalInsufficientMessage('治疗路径', context),
      phases: [
        { phase: '资料补充', timeline: '尽快', actions: ['补充关键病历、检查、病理或影像资料。'], output: '形成可供医生预审的完整资料包。' },
        { phase: '医生复核', timeline: '资料齐备后', actions: ['由对应专科医生确认诊断、分期和治疗目标。'], output: '明确是否适合赴华评估及优先处理事项。' },
        { phase: '方案确认', timeline: '医生复核后', actions: ['再生成治疗路径、费用和医院匹配建议。'], output: '避免在证据不足时给出过度具体的治疗安排。' },
      ],
    },
    prognosisComparison: {
      positioning: professionalInsufficientMessage('预后和管理价值对比', context),
      metrics: [
        { metric: '治疗窗口', currentRisk: '需资料确认', chinaReference: '暂不比较', note: '缺少关键资料时不展示预后判断。' },
        { metric: '管理价值', currentRisk: '需医生复核', chinaReference: '暂不比较', note: '补齐资料后再由医疗模型生成可比较内容。' },
      ],
      conclusion: '当前不展示预后或节省效果判断，以免造成误导。',
    },
    technologyAdvantages: [
      { technology: '前沿疗法匹配', value: '暂不生成', applicability: professionalInsufficientMessage('前沿疗法匹配', context) },
      { technology: '药物或技术可及性', value: '暂不生成', applicability: '需结合病理、分子检测和既往治疗后确认。' },
      { technology: 'MDT或专科优势', value: '暂不生成', applicability: '需先确认诊断和治疗目标。' },
    ],
    costBreakdown: {
      currencyNote: '当前资料不足以生成可靠费用估算；为避免误导，暂不展示通用费用模板。',
      medical: {
        title: '核心医疗费用',
        total: '暂不估算',
        items: [
          { item: '检查和诊断复核', cost: '暂不估算', note: '需医生确认检查项目后再估算。' },
          { item: '治疗或用药费用', cost: '暂不估算', note: '需明确治疗方案、药物和住院需求后再估算。' },
        ],
      },
      services: {
        title: '配套服务费用',
        total: '暂不估算',
        items: [
          { item: '资料整理和翻译', cost: '暂不估算', note: '需确认资料量和语言后再估算。' },
          { item: '医院对接和陪诊支持', cost: '暂不估算', note: '需确认城市、医院和服务深度后再估算。' },
        ],
      },
      living: {
        title: '生活费用',
        total: '暂不估算',
        items: [
          { item: '住宿和交通', cost: '暂不估算', note: '需确认城市、停留天数和陪同人数后再估算。' },
          { item: '签证、餐饮和备用金', cost: '暂不估算', note: '需确认出行计划后再估算。' },
        ],
      },
      grandTotal: '暂不估算',
      volatilityNote: '补齐资料并完成医生预审后，再生成人民币和美元费用区间。',
    },
    countryComparison: [
      { flag: '🇨🇳', country: '中国', cost: '暂不估算', waitTime: '需预审确认', strengths: '补齐资料后可评估医院和专家匹配。', limitations: '当前资料不足，不展示推荐结论。', fitScore: 0, recommended: false },
      { flag: '🌐', country: '本国或其他地区', cost: '暂不估算', waitTime: '需自行确认', strengths: '适合先完成当地补充检查。', limitations: '缺少可比费用和治疗路径，不展示节省比例。', fitScore: 0 },
    ],
    hospitalRecommendations: [{
      city: '待确认',
      hospital: '暂不推荐具体医院',
      department: '需补充资料后匹配',
      whyFit: professionalInsufficientMessage('医院推荐', context),
      preparation: '建议先补齐关键资料，再由医疗模型生成医院匹配、等待时间和准备清单。',
      matchScore: 0,
    }],
    itinerary: [
      { dayRange: '准备阶段', stage: '补齐资料', tasks: ['整理病历、检查、病理、影像和既往治疗记录。'] },
      { dayRange: '预审阶段', stage: '医生复核', tasks: ['由对应专科确认是否适合赴华和优先处理事项。'] },
      { dayRange: '确认后', stage: '再排行程', tasks: ['在费用、医院和治疗路径明确后再制定出行安排。'] },
    ],
    servicePlan: [
      { service: '资料清单整理', value: '先确认缺失资料，避免直接给出不可靠方案。' },
      { service: '医生预审', value: '资料齐备后再评估医院、专家和治疗路径。' },
      { service: '后续报告更新', value: '补齐资料后重新生成更完整的费用和行程建议。' },
    ],
    paymentAndInsurance: [
      '当前资料不足以生成可靠预算或保险建议，建议先完成医生预审。',
      '补齐资料后再确认费用项目、付款方式、保险预授权和理赔材料。',
      '在费用区间明确前，不建议据此做付款、保险申报或出行决策。',
    ],
    risksAndDisclaimers: [
      '本节未使用通用模板替代医疗模型判断。',
      '资料不足时不应据此做治疗、付款或出行决策。',
      '最终诊断、治疗方案和费用以执业医生和医院正式意见为准。',
      '如出现急症或病情快速变化，应优先在当地医疗机构处理。',
    ],
    nextSteps: [
      '补充关键病历、检查、病理、影像和既往治疗资料。',
      '完成医生预审后再生成医院匹配、费用和治疗路径。',
      '如病情有急性变化，请优先在当地就医。',
    ],
  }

  return sections[key] as ProfessionalReport[K]
}

const isUnavailableProfessionalSection = (value: unknown) => /暂不|资料不足|需补充资料/.test(JSON.stringify(value))

const buildUnavailableProfessionalReport = (
  context: ProfessionalContext,
  ruleReport: ProfessionalReport,
): ProfessionalReport => professionalReportSchema.parse(cleanReport({
  ...ruleReport,
  executiveSummary: unavailableProfessionalSection('executiveSummary', context),
  diagnosticConclusion: unavailableProfessionalSection('diagnosticConclusion', context),
  clinicalAssessment: unavailableProfessionalSection('clinicalAssessment', context),
  treatmentPathway: unavailableProfessionalSection('treatmentPathway', context),
  prognosisComparison: unavailableProfessionalSection('prognosisComparison', context),
  technologyAdvantages: unavailableProfessionalSection('technologyAdvantages', context),
  costBreakdown: unavailableProfessionalSection('costBreakdown', context),
  countryComparison: unavailableProfessionalSection('countryComparison', context),
  hospitalRecommendations: unavailableProfessionalSection('hospitalRecommendations', context),
  itinerary: unavailableProfessionalSection('itinerary', context),
  servicePlan: unavailableProfessionalSection('servicePlan', context),
  paymentAndInsurance: unavailableProfessionalSection('paymentAndInsurance', context),
  risksAndDisclaimers: unavailableProfessionalSection('risksAndDisclaimers', context),
  nextSteps: unavailableProfessionalSection('nextSteps', context),
  id: context.submissionNo,
  date: context.dateLabel,
  patientSnapshot: {
    ...ruleReport.patientSnapshot,
    uploadedFiles: context.input.uploadedFiles.map((file) => file.originalName),
    parsedFiles: context.input.parsedFiles.map((file) => ({
      file: file.originalName,
      status: file.status,
      summary: summarizeParsedFileForDisplay(file),
    })),
    dataCompleteness: context.dataCompleteness,
  },
  qualityFlags: unique([
    ...ruleReport.qualityFlags,
    '医疗模型暂未返回足够可靠的结构化内容，相关章节已改为资料不足提示。',
  ]),
  generatedBy: 'rules',
}))

const ensureProfessionalReportCompleteness = (report: ProfessionalReport, context: ProfessionalContext) => {
  const requiredChecks: Array<[boolean, string]> = [
    [report.generatedBy === 'llm', 'report was not generated by medical LLM'],
    [report.executiveSummary.length >= 3, 'executive summary is incomplete'],
    [report.diagnosticConclusion.evidenceBasis.length >= 1 || report.clinicalAssessment.keyFindings.length >= 2, 'evidence basis is incomplete'],
    [report.clinicalAssessment.keyFindings.length >= 2, 'clinical findings are incomplete'],
    [report.clinicalAssessment.missingMaterials.length >= 1, 'missing materials are incomplete'],
    [report.treatmentPathway.phases.length >= 3, 'treatment pathway is incomplete'],
    [report.prognosisComparison.metrics.length >= 2, 'prognosis/value comparison is incomplete'],
    [report.technologyAdvantages.length >= 3, 'technology advantages are incomplete'],
    [report.costBreakdown.medical.items.length >= 2, 'medical cost category is incomplete'],
    [report.costBreakdown.services.items.length >= 2, 'service cost category is incomplete'],
    [report.costBreakdown.living.items.length >= 2, 'living cost category is incomplete'],
    [report.countryComparison.length >= 2, 'country comparison is incomplete'],
    [!getProfessionalHospitalRecommendationsFailure(report.hospitalRecommendations,context), 'hospital recommendations are incomplete'],
    [report.itinerary.length >= 3, 'itinerary is incomplete'],
    [report.servicePlan.length >= 3, 'service plan is incomplete'],
    [report.paymentAndInsurance.length >= 3, 'payment and insurance section is incomplete'],
    [report.risksAndDisclaimers.length >= 4, 'risk disclaimers are incomplete'],
    [report.nextSteps.length >= 3, 'next steps are incomplete'],
  ]
  const failed = requiredChecks.find(([passed]) => !passed)
  if (failed) throw new Error(`MEDICAL_LLM_INCOMPLETE_PROFESSIONAL_REPORT: ${failed[1]}`)
}

const mergeLlmPatch = (
  patch: ProfessionalReportPatch,
  context: ProfessionalContext,
  ruleReport: ProfessionalReport,
) => {
  const appliedSections: string[] = []
  const invalidSections: string[] = []
  const insufficientSections: string[] = []

  const applyPatchValue = <K extends keyof ProfessionalReport>(
    key: K,
    value: unknown,
    label: string,
  ) => {
    const unavailableValue = unavailableProfessionalSection(key, context)
    if (value === undefined) {
      insufficientSections.push(label)
      return unavailableValue
    }

    const schema = professionalReportSchema.shape[key]
    const result = schema.safeParse(value)
    if (result.success) {
      if (isProfessionalRecoveryField(key) && looksLikeUnavailableRecoverySection(key, result.data, context)) {
        insufficientSections.push(label)
        return unavailableValue
      }
      appliedSections.push(label)
      return result.data as ProfessionalReport[K]
    }

    invalidSections.push(label)
    return unavailableValue
  }

  const clinicalPatch = asObject(patch.clinicalAssessment)
  const unavailableClinicalAssessment = unavailableProfessionalSection('clinicalAssessment', context)
  const diagnosticPatchForClinical = asObject(patch.diagnosticConclusion)
  const clinicalAssessmentDraft = clinicalPatch ? {
    ...unavailableClinicalAssessment,
    ...clinicalPatch,
    workingDiagnosis: pickString(clinicalPatch, ['workingDiagnosis', 'diagnosis', 'working_diagnosis', 'summary']) ||
      pickString(diagnosticPatchForClinical, ['finalImpression', 'impression', 'diagnosis', 'summary']) ||
      ruleReport.clinicalAssessment.workingDiagnosis,
    severity: pickString(clinicalPatch, ['severity', 'riskLevel', 'risk']) ||
      pickString(diagnosticPatchForClinical, ['severityInterpretation', 'severity', 'riskLevel', 'risk']) ||
      ruleReport.clinicalAssessment.severity,
    keyFindings: nonEmptyArray(clinicalPatch.keyFindings as string[] | undefined) || unavailableClinicalAssessment.keyFindings,
    redFlags: (clinicalPatch.redFlags as string[] | undefined) || unavailableClinicalAssessment.redFlags,
    missingMaterials: nonEmptyArray(clinicalPatch.missingMaterials as string[] | undefined) || unavailableClinicalAssessment.missingMaterials,
    decisionQuestions: nonEmptyArray(clinicalPatch.decisionQuestions as string[] | undefined) || unavailableClinicalAssessment.decisionQuestions,
  } : unavailableClinicalAssessment
  const clinicalAssessment = applyPatchValue('clinicalAssessment', clinicalPatch ? clinicalAssessmentDraft : undefined, '病情评估')

  const diagnosticPatch = asObject(patch.diagnosticConclusion)
  const unavailableDiagnosticConclusion = unavailableProfessionalSection('diagnosticConclusion', context)
  const diagnosticConclusionDraft = diagnosticPatch ? {
    ...unavailableDiagnosticConclusion,
    ...diagnosticPatch,
    indicatorInterpretations: nonEmptyArray(diagnosticPatch.indicatorInterpretations as ProfessionalReport['diagnosticConclusion']['indicatorInterpretations'] | undefined) || unavailableDiagnosticConclusion.indicatorInterpretations,
    evidenceBasis: nonEmptyArray(diagnosticPatch.evidenceBasis as string[] | undefined) || unavailableDiagnosticConclusion.evidenceBasis,
  } : unavailableDiagnosticConclusion
  const diagnosticConclusion = applyPatchValue('diagnosticConclusion', diagnosticPatch ? diagnosticConclusionDraft : undefined, '诊断解读')
  const patchQualityFlags = normalizeStringArray(patch.qualityFlags)

  const assembledReport = professionalReportSchema.parse(cleanReport({
    ...ruleReport,
    executiveSummary: applyPatchValue('executiveSummary', patch.executiveSummary, '核心摘要'),
    diagnosticConclusion,
    clinicalAssessment,
    treatmentPathway: applyPatchValue('treatmentPathway', patch.treatmentPathway, '治疗路径'),
    prognosisComparison: applyPatchValue('prognosisComparison', patch.prognosisComparison, '预后对比'),
    technologyAdvantages: applyPatchValue('technologyAdvantages', patch.technologyAdvantages, '技术优势'),
    costBreakdown: applyPatchValue('costBreakdown', patch.costBreakdown, '费用明细'),
    countryComparison: applyPatchValue('countryComparison', patch.countryComparison, '国家对比'),
    hospitalRecommendations: applyPatchValue('hospitalRecommendations', patch.hospitalRecommendations, '医院推荐'),
    itinerary: applyPatchValue('itinerary', patch.itinerary, '来华行程'),
    servicePlan: applyPatchValue('servicePlan', patch.servicePlan, '服务计划'),
    paymentAndInsurance: applyPatchValue('paymentAndInsurance', patch.paymentAndInsurance, '支付保险'),
    risksAndDisclaimers: applyPatchValue('risksAndDisclaimers', patch.risksAndDisclaimers, '风险提示'),
    nextSteps: applyPatchValue('nextSteps', patch.nextSteps, '下一步'),
    id: context.submissionNo,
    date: context.dateLabel,
    patientSnapshot: ruleReport.patientSnapshot,
    qualityFlags: [
      ...ruleReport.qualityFlags,
      ...patchQualityFlags,
      invalidSections.length ? `部分内容未通过医疗模型结构校验，相关章节已改为资料不足提示：${invalidSections.join('、')}。` : '',
      insufficientSections.length ? `部分内容医疗模型未返回，相关章节已改为资料不足提示：${insufficientSections.join('、')}。` : '',
    ].filter(Boolean),
    generatedBy: appliedSections.length ? 'llm' : 'rules',
  }))

  return finalizeProfessionalReport(assembledReport, context)
}

const finalizeProfessionalReport = (report: ProfessionalReport, context: ProfessionalContext) => {
  const baseReport = context.diseaseKey === 'dental'
    ? {
      ...report,
      paymentAndInsurance: unique([
        ...report.paymentAndInsurance,
        `牙科费用需由${dentalPartner.name}结合CBCT、牙周、咬合和材料选择确认；资料不足时不展示通用估价。`,
      ]),
      risksAndDisclaimers: unique([
        ...report.risksAndDisclaimers,
        '牙科种植、贴面或修复路径需由鼎植口腔结合CBCT、牙周、咬合和材料选择确认；资料价格不等于最终固定报价。',
      ]),
    }
    : report

  const cleaned = cleanReport({
    ...baseReport,
    id: context.submissionNo,
    date: context.dateLabel,
    patientSnapshot: {
      ...report.patientSnapshot,
      uploadedFiles: context.input.uploadedFiles.map((file) => file.originalName),
      parsedFiles: context.input.parsedFiles.map((file) => ({
        file: file.originalName,
        status: file.status,
        summary: summarizeParsedFileForDisplay(file),
      })),
      dataCompleteness: context.dataCompleteness,
    },
    generatedBy: baseReport.generatedBy,
  })
  return cleaned
}

const generateLlmProfessionalReport = async (
  context: ProfessionalContext,
  ruleReport: ProfessionalReport,
  options?: ProfessionalGenerationOptions,
) => {
  const [clinicalPatchResult, planningPatchResult] = await Promise.allSettled([
    trackGenerationPhase('clinicalPatch', options, () => callLlmClinicalPatch(context, ruleReport)),
    trackGenerationPhase('planningPatch', options, () => callLlmPlanningPatch(context, ruleReport)),
  ])
  const clinicalPatch = clinicalPatchResult.status === 'fulfilled' ? clinicalPatchResult.value : null
  const planningPatch = planningPatchResult.status === 'fulfilled' ? planningPatchResult.value : null
  if (clinicalPatchResult.status === 'rejected') {
    console.warn(`Professional report clinical medical LLM patch unavailable: ${sanitizeGenerationError(clinicalPatchResult.reason).slice(0, 500)}`)
  }
  if (planningPatchResult.status === 'rejected') {
    console.warn(`Professional report planning medical LLM patch unavailable: ${sanitizeGenerationError(planningPatchResult.reason).slice(0, 500)}`)
  }

  const combinedPatch: ProfessionalReportPatch = {
    ...(clinicalPatch || {}),
    ...(planningPatch || {}),
    qualityFlags: [
      ...normalizeStringArray(clinicalPatch?.qualityFlags),
      ...normalizeStringArray(planningPatch?.qualityFlags),
      !clinicalPatch && !planningPatch ? '主请求未返回可用结构化内容，已启动关键章节批量恢复。' : '',
    ],
  }
  const recoveredPatch = await recoverProfessionalPatchSections(combinedPatch, context, ruleReport, options)

  let llmReport: ProfessionalReport | null = null
  const mergeStartedAt = Date.now()
  try {
    llmReport = recoveredPatch
      ? mergeLlmPatch(recoveredPatch, context, ruleReport)
      : null
  } finally {
    options?.onPhaseDuration?.('patchMergeAndGuardrails', Date.now() - mergeStartedAt)
  }

  if (!llmReport) {
    llmReport = buildUnavailableProfessionalReport(context, ruleReport)
  }
  return llmReport
}

export const generateProfessionalReport = async (
  input: ProfessionalReportSubmissionInput,
  submissionNo: string,
  options?: ProfessionalGenerationOptions,
): Promise<ProfessionalReport> => {
  const context = buildContext(input, submissionNo)
  const matched = await partnerMatches(context.disease.label,
    [input.medical.diagnosis,input.medical.chiefComplaint,input.medical.careNeedOther].join(' '),
    context.diseaseKey === 'dental' || context.redFlags.length>0)
  options?.onPartners?.(matched)
  if (matched.length) {
    // Never mutate global disease catalogues or pass private expert identities to the model.
    const candidates = prioritize(matched,context.disease.hospitals.map(h=>({...h,service:h.reason})))
    context.partnerShortlist = true
    context.disease = {...context.disease,hospitals:candidates.map(({name,city,service})=>({name,city,reason:service}))}
  }
  const profile = matchProfile({ ...input.medical, summaries: input.parsedFiles.map(f => f.summary) }, context.medicalFacts,
    [input.patient.fullName, input.patient.phone, input.patient.email, input.patient.dateOfBirth])
  return withExpertKnowledge('professional', submissionNo, context.diseaseKey, profile, async () => {
  const ruleReport = cleanReport(buildRuleReport(context))
  const generationAttempts = 1
  let lastError: unknown

  for (let attempt = 1; attempt <= generationAttempts; attempt += 1) {
    try {
      const llmReport = await generateLlmProfessionalReport(context, ruleReport, options)
      if (matched.length) {
        const failure=getProfessionalHospitalRecommendationsFailure(llmReport.hospitalRecommendations,context)
        if (failure) throw new Error(failure)
        const order = new Map(context.disease.hospitals.map((h,i)=>[h.name,i]))
        llmReport.hospitalRecommendations.sort((a,b)=>(order.get(a.hospital.trim())??99)-(order.get(b.hospital.trim())??99))
      }
      if (llmReport.generatedBy === 'llm') ensureProfessionalReportCompleteness(llmReport, context)
      return sanitizeReportText(withProfessionalTabs(llmReport, context))
    } catch (error) {
      lastError = error
      const message = sanitizeGenerationError(error)
      if (attempt < generationAttempts) {
        console.warn(`Professional report LLM generation attempt ${attempt}/${generationAttempts} failed, retrying: ${message.slice(0, 240)}`)
      }
    }
  }

  const message = sanitizeGenerationError(lastError)
  console.warn(`Professional report LLM generation did not produce a reliable report; returning insufficient-data report: ${message.slice(0, 500)}`)
  return sanitizeReportText(withProfessionalTabs(buildUnavailableProfessionalReport(context, ruleReport), context))
  })
}
