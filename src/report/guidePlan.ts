import { alignVisitSteps, clinicalLead, decisionPoint } from './carePlan.js'
import { careDirection } from './careDirection.js'
import { openingFromPlan, visitAdvice } from './briefOpening.js'
import { nextReview } from './consultationFollowUp.js'
import { guideDefaults, planAnswer, questionsFromPlan, unsuitableAdvice } from './guideReview.js'
import { alternativeQuestion, priceText } from './patientComparison.js'
import { asksForRemoteReview, assumesPriorTests, patientQuestions, reviewBeforeTravel, unsupportedNarrativeNumber } from './patientQuestions.js'
import { inferredDuration, withoutBilledQuantity } from './guideCards.js'
import { phaseCopy, visitStage, type ReportContent } from './patientContext.js'
import { visitSteps } from './visitCalendar.js'
import { visitOpening } from './visitOpening.js'

type Language='zh'|'en'
type Pair=[string,string]

export function durationFromPlan(b:ReportContent['budget'],lang:Language){
  const zh=lang==='zh',stage=visitStage(b)
  const visit=stage==='consultation'||stage==='planning'
  const reference=b.schedule?.reference
  return reference?.healing||reference?.staged
    ? zh?'就诊与阶段间隔分开安排，复查结果决定下一步时间。'
      :'Plan for the visits separately from the interval between stages. The next step depends on the follow-up findings.'
    : visit ? zh?'初诊日期和取结果的时间会影响行程。':'Allow for the appointment and the time needed for results.'
      : zh?'在华时间取决于初诊、治疗安排和返程前复查。':'Allow for assessment, planned care and review before travel home.'
}

// Use the same facts as the report that a reader can reopen. An editor
// may supply genuinely missing prose, never a new charge or care decision.
// All candidates still pass structural validation and independent review.
export function guidePlan(a:ReportContent,lang:Language,request:string,trip:Pair){
  const {budget:b,team:t}=a
  const zh=lang==='zh', gap=zh?'':' ', stage=visitStage(b)
  const phase=phaseCopy(stage,lang)
  const visit=stage==='consultation'||stage==='planning'
  const direction=careDirection(b,lang)||(zh?'相关专科':'the relevant specialty')
  const opening=visitOpening(b,stage,direction,lang,request)
  const goals=new Set(patientQuestions(request).map(q=>q.name))
  const {cost,time}=visitAdvice(b,lang)
  const focus=clinicalLead(a,lang,request)
  const decision=decisionPoint(a,lang,request)
  const fee=cost || (zh?'可以先请接诊科室按本次服务列明费用和另收费项目。'
    :'Ask the clinic to separate the cost of the listed care from any additional services.')
  const action=[
    asksForRemoteReview(request) && reviewBeforeTravel(lang),
    goals.has('cost') && fee,
    goals.has('stay') && time,
    goals.has('visits') && (zh?'哪些步骤需要再次来华，可以请医生按照诊疗和复查安排逐项说明。'
      :'Ask which steps would require another trip and which follow-up visits can take place near home.'),
  ].filter(Boolean).join(gap)
  const purpose=openingFromPlan(undefined,b,lang,focus)
  const personal=purpose && !assumesPriorTests(purpose,request) ? purpose : undefined
  // Do not pass public-read dates, amounts or earlier copy through the
  // writer. Only build from this case's already selected plan and records.
  const current:ReportContent={...a,budget:{...b,guide:undefined},team:{...t,timeline:structuredClone(t.timeline)}}
  const cards=guideDefaults(current,lang)
  const faq=cards.faq.map((row,i)=>i===6?trip:planAnswer(a,lang,i,request)??row)
  const normalize=(s:string)=>s.toLowerCase().replace(/[\p{P}\s]/gu,'')
  const questions=questionsFromPlan(current,lang,request,trip)
  // A specialist's answer can introduce the case. When it also appears
  // in the hospital-selection card, use the clinic criteria there instead.
  if(personal && questions && normalize(personal)===normalize(questions[3][1]))
    questions[3]=cards.faq[3]
  const repeated=personal && [...faq,...(questions||[])].some(row=>normalize(row[1])===normalize(personal))
  const lead=personal && !repeated ? personal :
    [opening.intro,action && opening.priority].filter(Boolean).join(gap)
  const labels=visitSteps(lang,false,zh?'初诊时':'At the first consultation')
  // Preparation headings can contain dates, list numbers, measurements
  // and questions. They are never an itinerary or timing source.
  const steps=alignVisitSteps(current,lang,direction,'',request)
  const visitActions=steps.map((row,i)=>({...row,time:labels[i]}))
  const timeline=current.team.timeline.map((row,i)=>{
    const action=visitActions[i]
    const title=assumesPriorTests(row.title,request) ? action.title : row.title
    const description=assumesPriorTests(row.description,request) || unsuitableAdvice(row.description) ||
      /不预设治疗|仅咨询者/.test(row.description) ? action.description : row.description
    return {title,description,time:labels[i]}
  })
  const comparison=b.planComparison && !b.singlePlan && !unsuitableAdvice(b.planComparison)
    ? b.planComparison : phase.outcome
  const question=a.pricing?.consultationPair
    ? zh?'预约前可以问，两种门诊能否约到同一位医生，分别哪天能看？'
      :'Can I see the same specialist through either clinic, and which appointment is available sooner?'
    : b.alternative && !b.singlePlan && b.alternative!==b.standard
    ? alternativeQuestion(b,lang) : visit
      ? zh?'哪些结果会改变下一步建议？':'Which findings would change the next step?'
      : zh?'如何判断治疗的预期获益是否值得承担相应的风险？':'How would the expected benefits compare with the risks for me?'
  // Amounts, calendar spans and counts belong to their dedicated projections.
  // Do not copy them from an archived fee explanation into the editor.
  const billed=b.medical.filter(r=>r.cny).map(r=>r.item)
  const scope=[request,b.standard,b.disease,...billed].join(' ')
  function prose(line:string,alternative:string){
    const check=withoutBilledQuantity(line,billed)
    return unsupportedNarrativeNumber(check,scope,request)||inferredDuration(check)||
      unsuitableAdvice(line)||line.length>450 ? alternative : line
  }
  const limit=billed.length===b.medical.length
    ? zh?'比较费用时，先核对两边是否包括相同的服务和复诊次数。':'Check that both estimates cover the same services and number of visits.'
    : zh?'先看医疗小计包含哪些服务，再向接诊科室了解未计入的项目。':'Check which services the subtotal covers and ask the clinic about those still outside it.'
  const ask=zh?'哪项检查结果会改变这次建议和预算？':'Which findings would change the recommendation and what I would pay?'
  const reference=b.schedule?.reference
  const duration=durationFromPlan(b,lang)
  return {
    opening:lead, hasPersonalLead:!!personal && !repeated,
    priority:action||opening.priority,
    next:nextReview(b,lang),
    uncertainty:decision,
    interpretation:[prose(priceText(b,lang),limit),prose(comparison,phase.outcome),prose(question,ask)],
    timeline,duration,faq,questions,visitActions,
    family:cards.family, serviceIntro:cards.serviceIntro, captions:cards.captions,
    courseTitle:reference?.healing ? zh?'愈合周期':'Healing interval'
      : reference?.staged ? zh?'治疗阶段间隔周期':'Interval between treatment stages'
      : reference ? zh?'治疗周期':'Treatment period'
      : zh?'专科就诊周期':'Specialist visit schedule',
  }
}
