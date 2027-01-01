import type { z } from 'zod'
import { team, budget } from './aningSchema.js'
import { estimate } from './aningBudget.js'
import { basicMaterials, decisionPoint, teamRoles, visitActions } from './carePlan.js'
import { careDirection } from './careDirection.js'
import { durationFromPlan } from './guidePlan.js'
import { visitSteps } from './visitCalendar.js'
import { noPriorTesting } from './patientQuestions.js'
import { phaseCopy, visitStage } from './patientContext.js'
import { meaningfulBudgetText } from './feeLabels.js'

type Draft=Record<string,unknown>
type Plan=z.infer<typeof estimate>
type Language='zh'|'en'
const record=(v:unknown):v is Draft=>!!v&&typeof v==='object'&&!Array.isArray(v)

// Text is often returned in a named wrapper or split into prose fragments.
// Never run this conversion on an identifier, an amount or a billing row.
export function prose(v:unknown,lang:Language):unknown{
  if(record(v)){
    const pairs=Object.entries(v)
    if(pairs.length===1&&/^(?:text|content|answer|description|summary|note)$/iu.test(pairs[0][0]))v=pairs[0][1]
  }
  if(Array.isArray(v)&&v.length&&v.every(x=>typeof x==='string'&&x.trim()))
    return v.map(x=>x.trim()).join(lang==='zh'?'。':' ').replace(/。{2,}/gu,'。')
  return v
}

function cards<T extends {title:string}>(items:unknown,valid:z.ZodType<T>,defaults:T[]){
  const values=Array.isArray(items)?items:[items]
  const result:T[]=[]
  const seen=new Set<string>()
  for(const raw of [...values,...defaults]){
    if(result.length===defaults.length)break
    const item=valid.safeParse(raw)
    if(!item.success||seen.has(item.data.title))continue
    seen.add(item.data.title)
    result.push(item.data)
  }
  return result
}

// Only the selected plan and the current patient's request may supply a
// missing display value. The caller still applies the complete schema,
// clinical consistency checks and independent review to the finished rows.
export function projectPathway(out:Draft,plan:Plan,lang:Language,request:string,afterRepair=false){
  const shape=team.shape
  for(const key of ['duration','family','background','upgrade','advancedQuestion','advancedAnswer',
    'teamOverview','quoteNote','upgradeIntro','costFactors','coordination','teamCaption','rolesHeading'] as const){
    if(!Object.hasOwn(out,key))continue
    if(!shape[key].safeParse(out[key]).success)out[key]=prose(out[key],lang)
    if(shape[key].isOptional()&&!shape[key].safeParse(out[key]).success)delete out[key]
  }
  if(!['roles','timeline','preparation','advancedAnswer','teamOverview','family'].some(key=>Object.hasOwn(out,key)))return
  const b=budget.parse({...plan,score:null})
  const zh=lang==='zh',stage=visitStage(b)
  const phase=phaseCopy(stage,lang)
  const focus=careDirection(b,lang)||(zh?'接诊专科':'Treating specialist')
  if(!shape.duration.safeParse(out.duration).success)out.duration=durationFromPlan(b,lang)
  if(!shape.family.safeParse(out.family).success)out.family=zh?
    '问清对方最想解决什么，面诊时帮忙记下医生的建议和复诊安排。':
    'Ask which concern matters most and take notes on the advice and follow-up plan at the visit.'
  if(!shape.roles.safeParse(out.roles).success)
    out.roles=cards(out.roles,shape.roles.element,teamRoles(focus,lang))
  if(!shape.timeline.safeParse(out.timeline).success){
    const labels=visitSteps(lang,false,zh?'初诊时':'At the first consultation')
    const {titles,steps}=visitActions(b,lang,focus,'')
    // Never shift an unlabeled action to another phase if a row went
    // missing. A well-formed four-slot response has a stable position.
    const rows=Array.isArray(out.timeline)&&out.timeline.length===4?out.timeline:[]
    out.timeline=titles.map((title,i)=>{
      const raw=rows[i]
      const step=shape.timeline.element.safeParse(record(raw)?{...raw,time:labels[i]}:raw)
      return step.success?step.data:{time:labels[i],title,description:steps[i]}
    })
  }
  if(!shape.advancedQuestion.safeParse(out.advancedQuestion).success||
     !shape.advancedAnswer.safeParse(out.advancedAnswer).success){
    // A partial question cannot be joined to an answer on another topic.
    out.advancedQuestion=zh?'这次就诊要先弄清什么，才能决定下一步？':'What needs to be clarified before I decide on the next step?'
    out.advancedAnswer=decisionPoint({budget:b},lang,request)
  }
  // Personal details deserve a targeted attempt before deriving the
  // guidance from the accepted episode. Do not create missing history.
  if(!afterRepair)return
  if(!shape.preparation.safeParse(out.preparation).success){
    const records=basicMaterials(lang)
    if(noPriorTesting(request))records[0]=zh?
      {title:'本次就诊安排',description:'说明可停留的时间，方便讨论检查和取结果的安排。'}:
      {title:'Time available',description:'Tell the team how long you can stay so you can plan the visit and any tests.'}
    out.preparation=cards(out.preparation,shape.preparation.element,records)
  }
  if(!shape.background.safeParse(out.background).success)
    out.background=zh?'希望解决的问题、最近的变化和以往就诊情况。':'Your main concern, recent changes and any previous care.'
  if(!shape.upgrade.safeParse(out.upgrade).success)
    out.upgrade=zh?'专业评估可以帮你结合已有资料核对就诊选择和费用。'+phase.decision:
      'A professional review can help compare options and costs using your available records. '+phase.decision
}

// No prices, units, inclusions, conditional items or diagnoses are supplied
// here. Only presentation text that follows from a validated medical ledger.
export function projectBudget(out:Draft,lang:Language,dual:boolean,afterRepair=false){
  const zh=lang==='zh'
  for(const k of ['course','costAdvice','standardDescription','alternativeDescription','planComparison','standardNote','alternativeNote'] as const)
    if(Object.hasOwn(out,k))out[k]=prose(out[k],lang)
  const service=estimate.shape.standard.safeParse(out.standard)
  const primary=estimate.shape.medical.safeParse(out.medical)
  if(!service.success||!primary.success)return
  if(!estimate.shape.course.safeParse(out.course).success)out.course=service.data
  if(!Object.hasOwn(out,'extras'))out.extras=[]
  // Only a missing, wholly unpriced option is a deferral. Any supplied
  // secondary service or price must keep its own billing contract.
  if(!dual&&!out.alternative&&out.alternativeCny==null&&!out.alternativeNote&&!out.alternativeDescription&&
     (!out.alternativeBasis||out.alternativeBasis==='variable')){
    out.singlePlan=true
    out.alternative=zh?'评估后再决定治疗方案':'Decide on treatment after assessment'
    out.alternativeNote=zh?'下一步取决于专科医生对病情和检查结果的判断。':
      'Further care depends on the specialist’s assessment and findings.'
    out.alternativeBasis='variable'
    out.alternativeCny=null
  }
  const scope=estimate.shape.standardNote.safeParse(out.standardNote)
  if(!scope.success||!meaningfulBudgetText(scope.data))return
  const gap=primary.data.some(line=>!line.cny)
  const variation=zh?'如果医生建议增加项目，先了解它会影响哪个决定、需要另付多少。':
    'If the clinician suggests another service, ask how it would change your care and what it would cost.'
  if(!estimate.shape.costAdvice.safeParse(out.costAdvice).success)
    out.costAdvice=gap?(zh?'先问清医疗小计之外的项目是否需要做，再安排预算。':
      'Check which items outside the medical subtotal you will need before setting your budget.'):variation
  if(afterRepair&&!estimate.shape.reminders.safeParse(out.reminders).success){
    const options=[
      ...(Array.isArray(out.reminders)?out.reminders:[]),
      scope.data,variation,
      zh?'机票和在华食宿另作预算。':'Budget separately for flights, meals and accommodation.',
      zh?'预约前请接诊方确认包含哪些服务和复诊。':'Before booking, check which services and follow-up visits the estimate covers.',
    ]
    out.reminders=[...new Set(options.filter(s=>typeof s==='string'&&s.trim()&&meaningfulBudgetText(s)))].slice(0,3)
  }
}
