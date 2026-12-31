import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { budgetTask, scope } from './aningBudget.js'
import { briefSafety, briefVoice } from './patientGuide.js'
import { outputLanguage } from './reportLocale.js'
import { firstVisitOnly, firstVisitRule, type KnowledgeScope } from './knowledgeScope.js'
import { assessmentRequested, scopeInstruction, separateVisitAndTreatment } from './serviceScope.js'
import { intakeScope } from './comparisonScope.js'

// The form has two free-text inputs. Pricing, corrections and validation
// must see the same request, including explicit exclusions in the second one.
export function briefScope(input: ReportSubmissionInput, disease: string, topic?: KnowledgeScope, mismatch = false) {
  const p = input.basicInfo
  const request = [p.chiefComplaint,p.careNeedOther].filter(Boolean).join(' ').trim()
  const dual = !mismatch && separateVisitAndTreatment(request)
  const firstOnly = !dual && topic && !p.careNeed && firstVisitOnly(topic)
  const selected = mismatch || dual ? undefined : intakeScope(disease,input)
  const opinion = !!(selected && 'opinion' in selected && selected.opinion)
  const reviewOnly = !dual && (opinion || assessmentRequested(request) || !!firstOnly)
  const visitScope = !mismatch && reviewOnly && !opinion
    ? { evaluation:true, radiationRequested:false, instruction: firstOnly ? firstVisitRule : scopeInstruction(request) }
    : selected
  const assessmentOnly = !!(reviewOnly || visitScope?.evaluation || mismatch)
  const comparisonScope = mismatch
    ? '所选专科与主诉不符。按主诉说明如何转到合适的专科咨询，不给错配专科制定疗程或报价。'
    : visitScope?.instruction ?? scopeInstruction(request)
  return { request, dual, reviewOnly, visitScope, assessmentOnly, comparisonScope }
}

export type BriefSection = 'budget' | 'world' | 'hospitals' | 'pathway'
type Request = {
  key: BriefSection
  locale: ReportSubmissionInput['locale']
  urgent: boolean
  fields?: string[]
  count: number
  fixedCentres: boolean
  example: boolean
  routesOnly: boolean
  correction: string
}

const routes = 'routes逐行对应mandatoryRows，原样复制country和method。每行只描述该国该项服务。currency填当地三位币种代码，local为该范围自费金额[低,高]或null。中国用CNY，local固定null，由明细计算。所有usd固定null。初诊讨论已有报告不含新检查、重新阅片、切片会诊、MDT或远程意见。不能只按部分项目估算整套服务。' +
  'tech写本次具体做什么，wait写预约到就诊之间的关键环节，outcome写这次能作什么决定，治疗时写效果指标及限制。experience写境外患者在当地实际面对的转诊、沟通或付款条件。相同内容如实说明，有可比事实时说清中国能提供的具体便利及限制。限定医院的规定只适用于该院。clinicalFacts仅用于解释技术，不证明当地提供或本人适合。不要套用其他行的做法、预测日期、打分或夸大差异。'

function hospitalTask(r: Request) {
  const describe = !r.fields || r.fields.includes('hospitals')
  const select = !r.fields || r.fields.includes('selection')
  return [
    '只返回outputKeys.root指定的键。按当前问题说明什么时候适合先咨询哪一家，依据是该院真实科室或服务。区分机构、院区和科室，不把目录、研究或推荐当作合作、接诊、治疗能力或国际服务的证明。',
    describe && (r.fixedCentres
      ? '严格按reviewedCentres顺序，原样复制每家name和city作为检索键。'
      : '以确有对应科室的国内机构为候选，publicDepartmentContext只供参考。'),
    describe && `hospitals列出${r.count}家不同机构。按outputKeys.hospitalFields返回每家资料。level写临床专长。volume只填有对应年份与统计范围的年病例量，缺少依据时填空字符串。wait写影响初诊或治疗安排的具体条件，不猜天数。fee用患者口吻，结合该科室与本次服务问清费用和包含项。优先问影响这次选择的具体区别，确有需要时才问另收费的条件。不要只给项目名或笼统地让患者询价。此处不填金额，不承诺报价。`,
    describe && 'profile说明科室，tech写它能解决的问题，mdt和international只写有依据的服务或患者可问的具体问题。安排未定时说清可提前做什么。fit和reason说明与患者需要的关联。技术或接诊条件不明确时，直接写患者可以向该科室了解的问题。不用研究线索、内部核对事项或机构排序代替推荐理由。doctors依医院顺序分别列3、2、1个拟咨询岗位，每项为{role,department,duty,why}。不提供姓名、履历或预约承诺。每句中文40字或其他语言20词内。可另给病例量口径volumeLabel、科室或服务短名serviceLabel、适合情形highlight、选择依据choiceSummary和岗位简称数组contacts。可选项缺依据就省略。卡片各处只写患者能用的就医信息，不写人员名单、代称、证据强弱、核对状态或案例摘录。',
    select && 'selection直接回答这次先向哪家或哪个科室咨询什么。有多家时按患者需要并列说明各自适合回答的问题。不可要求备齐检查、逐家问价或换院。',
  ]
}

function pathwayTask(fields?: string[]) {
  const needs = (...names: string[]) => !fields || names.some(k => fields.includes(k))
  return [
    '严格按requiredPathway给出的顶层键和数组长度返回，示例只规定结构。每项一句，中文32字内，其他语言18词内。地点、费用、疗程及出行以当前就医目标为限。',
    needs('roles','support','teamOverview','coordination') && '医疗判断由医护承担，按所问专科说明岗位如何协作，协调员负责沟通。',
    needs('teamOverview') && 'teamOverview直接回答先找哪类医生、能帮患者做哪个决定。以本次就诊目的为准。确有需要时再说明另一位医生的作用，不能暗示初诊已包含多科会诊、病理复阅或治疗。分诊方向不清时说明怎样选科。不能用费用人员或翻译代替医生解读诊疗方案，不把分工写成已安排的联合会诊。',
    needs('timeline','duration') && '依次说明出发前能办什么、到院初诊、如何确定下一步、后续与返程随访。时间只写阶段和前提，不预设实施治疗或推测天数。',
    needs('preparation','optional','requiredTests','background','requiredRecords') && '资料有就带，说明对哪个决定有帮助。准备项标题中文12字内，说明18字内。不要求先做检查或备齐资料才能咨询。已有检查与个人背景分开。',
    needs('upgrade','upgradeIntro','requiredRecords','costFactors','quoteNote') && '围绕尚未解决的问题，分别写已有资料能帮医生判断什么、付费评估能多比较哪些医院和费用、付款前需确认哪些受理和交付条件，不承诺接诊。',
    needs('costFactors','quoteNote') && 'costFactors写哪些个人条件会改变开支。quoteNote用完整一句话说明与本方案最相关的费用变化或付费前应问清的项目，不要复述报价声明、计算规则或审核状态。',
    needs('advancedQuestion','advancedAnswer') && '用患者口吻问备选服务能多解决什么，再直接回答适用条件。',
    needs('family') && '给陪伴者一条切实可行的生活建议，不预设已做手术或已经用药。',
  ]
}

// Draft and repair share one task and one output shape. A small correction
// cannot ask for a full rewrite or silently switch to another section.
export function sectionPrompt(r: Request) {
  const { key, locale, fields } = r
  const task = key === 'pathway' ? pathwayTask(fields)
    : key === 'hospitals' ? hospitalTask(r)
    : key === 'world' ? fields
      ? [
          '只补outputKeys.root指定的文字，原有routes仅供参考。',
          fields.includes('warning') && 'warning用一句话说明本次比较适用的前提。',
          fields.includes('waitSummary') && 'waitSummary用一句话说明影响排期的实际因素。',
        ]
      : [scope, r.routesOnly ? '只输出对象{routes}。' : '输出对象{routes,warning,waitSummary}。warning写适用前提，waitSummary写影响排期的因素。', routes]
    : [
        scope,
        budgetTask(fields),
        r.example && (!fields || fields.some(k=>['standard','medical','extras','standardNote'].includes(k))) && 'example是已匹配的单颌合作项目。按其label和适用范围举例，不当作适合个人的治疗。medical只列此包，金额由系统填写。缺少明确含项或除外项时不自行拆分或假设包含内容。',
      ]
  return [
    '只返回一个完整JSON对象，键用英文。',
    briefVoice(locale), briefSafety(locale, r.urgent),
    '遵守本次就医范围comparisonScope。排除的服务不列为当前计划。无依据时写影响选择的实际条件。',
    ...task,
    r.correction,
    outputLanguage(locale),
  ].filter(Boolean).join('\n')
}
