import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { budgetTask, scope } from './aningBudget.js'
import { briefSafety, briefVoice } from './patientGuide.js'
import { outputLanguage } from './reportLocale.js'
import { firstVisitOnly, firstVisitRule, type KnowledgeScope } from './knowledgeScope.js'
import { assessmentRequested, implantSiteInstruction, recordsBeforeTreatment, scopeInstruction, separateVisitAndTreatment, treatmentBudgetRequested } from './serviceScope.js'
import { intakeScope } from './comparisonScope.js'
import { testInstruction } from './pricing/examScope.js'

// The form has two free-text inputs. Pricing, corrections and validation
// must see the same request, including explicit exclusions in the second one.
export function briefScope(input: ReportSubmissionInput, disease: string, topic?: KnowledgeScope, mismatch = false) {
  const p = input.basicInfo
  const request = [p.chiefComplaint,p.careNeedOther].filter(Boolean).join(' ').trim()
  const dual = !mismatch && separateVisitAndTreatment(request)
  const treatmentAsked = !mismatch && (dual || treatmentBudgetRequested(request))
  const firstOnly = !treatmentAsked && topic && !p.careNeed && firstVisitOnly(topic)
  const selected = mismatch || dual ? undefined : intakeScope(disease,input)
  const opinion = !!(selected && 'opinion' in selected && selected.opinion)
  const reviewOnly = !dual && (opinion || assessmentRequested(request) || !!firstOnly)
  const visitScope = !mismatch && reviewOnly && !opinion
    ? { evaluation:true, radiationRequested:false, instruction: firstOnly ? firstVisitRule : scopeInstruction(request) }
    : selected
  const assessmentOnly = !!(reviewOnly || visitScope?.evaluation || mismatch)
  const comparisonScope = mismatch
    ? '所选专科与主诉不符。按主诉说明如何转到合适的专科咨询，不给错配专科制定疗程或报价。'
    : (testInstruction(request) ?? visitScope?.instruction ?? scopeInstruction(request)) + implantSiteInstruction(request)
  const treatment = !assessmentOnly && treatmentAsked
  const preTravel=treatment && !dual && (input.locale==='zh'||input.locale==='en') && recordsBeforeTreatment(request,p.careNeed)
  return { request, dual, treatment, reviewOnly, visitScope, assessmentOnly,preTravel,
    comparisonScope:preTravel?comparisonScope+'患者只问治疗费用。行前能否提交已有资料只在行程中回答。不要自行增加远程初诊、复阅、书面意见或视频会诊的报价。':comparisonScope }
}

export type BriefSection = 'budget' | 'hospitals' | 'pathway'
type Request = {
  key: BriefSection
  treatment?: boolean
  assessmentOnly?: boolean
  dual?: boolean
  preTravel?:boolean
  knownLiving?: boolean
  locale: ReportSubmissionInput['locale']
  urgent: boolean
  fields?: string[]
  count: number
  fixedCentres: boolean
  example: boolean
  correction: string
}

function hospitalTask(r: Request) {
  return [
    '只返回医院数组所在的对象，根键为hospitals。根据本次就诊目标说明各自适合回答的问题。区分机构、院区和科室，不把目录、研究或推荐当作合作、接诊、治疗能力或国际服务的证明。',
    (r.fixedCentres
      ? '严格按reviewedCentres顺序，原样复制每家name和city作为检索键。'
      : '以确有对应科室的国内机构为候选，publicDepartmentContext只供参考。'),
    `hospitals列出${r.count}家不同机构。按outputKeys.hospitalFields返回每家资料。level写临床专长。volume只填有对应年份与统计范围的年病例量，缺少依据时填空字符串。wait写影响初诊或治疗安排的具体条件，不猜天数。fee只写一句患者能直接问医院的完整问句，用问号结尾。根据各院诊疗重点分别问影响选择的收费条件，区分已含和可能另付的项目。不填金额，不把咨询内容写成已确定的加收。`,
    '按主诊断、拟做项目和实际专科共同筛选。否定病史、家族史、伴随疾病、治疗名称不能变成主诊科室。没有证据的科室不列。',
    'profile说明科室，tech写它能解决的问题，mdt和international只写有依据的服务或患者可问的具体问题。安排未定时说清可提前做什么。fit和reason说明与患者需要的关联。技术或接诊条件不明确时，直接写患者可以向该科室了解的问题。不用研究线索、内部核对事项或机构排序代替推荐理由。department写实际首诊科室，doctors只列有根据的拟咨询岗位，每项为{role,department,duty,why}。不提供姓名、履历或预约承诺。每句中文40字或其他语言20词内。可另给病例量口径volumeLabel、科室或服务短名serviceLabel、适合情形highlight、选择依据choiceSummary和岗位简称数组contacts。可选项缺依据就省略。卡片各处只写患者能用的就医信息，不写人员名单、代称、证据强弱、核对状态或案例摘录。',
  ]
}

function pathwayTask(fields?: string[]) {
  const needs = (...names: string[]) => !fields || names.some(k => fields.includes(k))
  return [
    '严格按requiredPathway给出的顶层键和数组长度返回，示例只规定结构。每项一句，中文32字内，其他语言18词内。地点、费用、疗程及出行以当前就医目标为限。',
    'careScope只界定预算，不证明患者已确诊、接受治疗或预约。各处沿用相同的包含项和除外项。已列明除外的服务只说何时有必要另约，不要再问是否已含。角色、资料和问题围绕这次就医目标，不得假定患者有同科室的其他症状。',
    '既往事件只在病史里按原文交代。两件事都发生过不能推断顺序、间隔或因果，换药次数不能当成治疗线数。问题直接问眼下要做的决定，别在问句里改写病史。没有明确研究需求时按常规临床接诊，不写招募或入组。不得假定多次到院可以合成一次行程。',
    needs('roles','teamOverview','coordination') && '医疗判断由医护承担，按所问专科说明岗位如何协作，协调员负责沟通。区分看已有报告和另约原片、切片复阅，不假设已预约、已包含或要重新取材。roles标题仅写科室或专业人员。评估、阅片、初诊、第二意见、随访是工作内容，放在description中。',
    needs('teamOverview') && 'teamOverview直接回答先找哪类医生、能帮患者做哪个决定。以本次就诊目的为准。确有需要时再说明另一位医生的作用，不能暗示初诊已包含多科会诊、病理复阅或治疗。分诊方向不清时说明怎样选科。不能用费用人员或翻译代替医生解读诊疗方案，不把分工写成已安排的联合会诊。',
    needs('timeline','duration') && '依次说明出发前能办什么、到院初诊、如何确定下一步、后续与返程随访。每步的time只写阶段，title写具体动作，description用完整的一句话说清这一步能解决什么、结果如何影响下一步。四步的用途应有区别。不预设实施治疗或推测天数。患者可请假的时间只是行程限制，解释哪些步骤能提前办、哪些可能要另约，不能据此推定出院、返程或旅行许可。',
    needs('preparation','background') && '从患者描述和这次要做的决定选资料，逐项写明用途。未提及或明确否认的症状不能当成现病，未做过的治疗和检查不能要求提供结果。资料有就带，不能要求先做检查。没有更多资料时可请患者说明功能影响、来华前想弄清的问题、既往用药或过敏情况。检查与个人背景分开，免疫标志物不能当作靶向用药依据。标题只写资料名，background只写患者明确说明的病情。',
    needs('upgrade','upgradeIntro','requiredRecords','costFactors','quoteNote') && '聚焦患者尚未解决的问题，说明付费评估能帮忙确认的选择和费用。区分治疗目的和治疗手段，辅助治疗可包括化疗、放疗、内分泌或靶向治疗，不把上位概念与下位选项列成二选一。首次咨询只需说明问题，不替医院设定受理条件，不承诺接诊。专业报告评估费不属于治疗费，不代填服务包含项目或支付条件。未确认具体保单时不写医保、商保、直付或报销。',
    needs('costFactors','quoteNote') && 'costFactors写与本方案最相关的费用变化，如哪些个人条件会改变开支。就诊路径不写费用是否已含、哪些另计，不输出收费清单或报价声明。',
    needs('advancedQuestion','advancedAnswer') && '用患者口吻问一个影响当前选择的具体问题，以问号结尾。直接解释需要根据什么判断、结果会怎样改变下一步。不要改成价格或天数问题，不假定一定有第二种治疗。区分是否需要干预和选择哪种技术。只有确认适合干预后才讨论做法。不能用不符合某一指征作为改做另一种手术的理由。',
    needs('family') && 'family只写一句直接给陪伴者的生活照料建议。结合患者的具体困难，说清在交通、用餐或日常起居上可以帮什么忙。记录医嘱、整理资料、联系医生和轮班休息另有专栏。不要预设已手术、用药或有特殊饮食要求。',
  ]
}

// Draft and repair share one task and one output shape. A small correction
// cannot ask for a full rewrite or silently switch to another section.
export function sectionPrompt(r: Request) {
  const { key, locale, fields } = r
  // Keep one decision for the plan, the fee ledger and every repair.
  // A clinical prerequisite for treatment is not the scope of the quote.
  const purpose = r.treatment
    ? '本次按治疗实施估算，先说明实施条件。病史中的尚未治疗或想先评估不改变患者询问治疗开支的目的。' +
      (r.dual ? '治疗作为主项，单独初诊作为另一项，两项分开定价。' : '初诊、检查、会诊或定位均不能单独充当治疗预算。')
    : r.assessmentOnly
      ? '本次只估算所询初诊、复核或评估。不能把可能讨论的治疗列为收费项目。'
      : '先按所问的服务确定就诊阶段。仅有病名时不能替患者决定术式。'
  const task = key === 'pathway' ? pathwayTask(fields)
    : key === 'hospitals' ? hospitalTask(r)
    : [
        scope,
        r.preTravel && '只估治疗和本次明确包含的内容。行前能否接收资料属于出行准备，不能添加咨询收费方案。不输出备选方案、备选费用或方案对比字段。',
        budgetTask(fields, r.treatment, r.knownLiving,r.preTravel),
        '自费估算须能说清服务数量、时间和包含范围。上下限不能通过切换医院、病房、制剂、手术方式或增加未确定治疗得到。患者指定机构时按同一院区和渠道核实。患者提到的数字只是其自述或预算限制，不将其作为收费依据。禁止根据医保支付标准、单项药价、押金、旧费用或他院单价反推整项费用。不要为凑总价补差额。',
        '先按分期、既往治疗及拟做项目核对适用前提。术前检查用于评估能否手术，术中所见可调整范围，术后结果只影响后续治疗。术后治疗以已手术为前提。后续阶段和只有分期改变才会讨论的治疗，不能列作本次备选或常规加项。非手术路径不得套用术后用药。没有第二种合适的治疗时，备选只说明面诊会解决什么问题，不得更改主项的计价范围。分子标志物不能单独决定治疗顺序或免疫治疗适用性，结合可切除性和既往治疗。评估或定位、指定月数的药量、完整疗程分开计价。次数和时长必须相符，未确定的剂量和处方不写入说明。已含项目不单列，可能打包时明确采用哪种收费情景。',
        r.example && (!fields || fields.some(k=>['standard','medical','extras','standardNote'].includes(k))) && 'example是已匹配的单颌合作项目。按其label和适用范围举例，不当作适合个人的治疗。medical只列此包，金额由系统填写。缺少明确含项或除外项时不自行拆分或假设包含内容。',
      ]
  return [
    '只返回一个完整JSON对象，键用英文。',
    briefVoice(locale), briefSafety(locale, r.urgent),
    !r.urgent && purpose,
    '首次咨询允许描述病情。只把手头已有资料列为可选参考。需先具备的检查、分期或病理条件，只能对应具体的医疗决定。',
    '统一依据context.caseFacts与原始病史。reported只代表自述，不能把家族史或否认项当确诊，不能把拟做当已做、分级当分期。只在有结论时引用，冲突项留给专科复核。',
    '如noSpecimen为真，未取得组织，当前不能安排切片复阅或病理会诊，不列作加项、收费或携带资料。可解释将来取材后才能判断的内容。不适用本次的项目不要写入extras。不同医生意见不代表来自不同医院。',
    '遵守本次就医范围comparisonScope。排除的服务不列为当前计划。无依据时写影响选择的实际条件。',
    (key!=='budget' || !r.fields) && '行前可帮助联系科室，询问是否接受已有资料、提交方式和费用。每家医院的远程服务不同，不把行前阅片或远程会诊说成已经可以办理，不要求患者把病历直接发给个人。',
    ...task,
    r.correction && '本次需改正的问题：' + r.correction,
    outputLanguage(locale),
  ].filter(Boolean).join('\n')
}
