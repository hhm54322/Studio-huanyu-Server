import { estimate } from '../aningBudget.js'
import { episodeLedger } from './episodeLedger.js'
import { directMatch } from './episodeMatch.js'
import { standardLiving, shortVisitAllowance } from './living.js'

// When the person already specifies the complete priced service, the
// clinician model does not draft competing prices. Other stages still get
// their ordinary case-specific clinical review and travel planning.
export function knownBudget(request:string,language:string,birth?:string|null) {
  if(language!=='zh'&&language!=='en')return
  const match=directMatch(request,birth)
  if(!match)return
  const zh=language==='zh', bill=episodeLedger(match,zh)
  if(!bill)return
  const labels={
    xhImrt:zh?'鼻咽癌':'Nasopharyngeal cancer',
    pdAdmission:zh?'胰腺癌':'Pancreatic cancer',
    vatsAdmission:zh?'肺癌':'Lung cancer',
    conservingAdmission:zh?'乳腺癌':'Breast cancer',
  }
  if(match.source==='bjWorkup')return
  const name=labels[match.source]
  const {standard,standardNote,medical,decision,action,advice,limits}=bill
  const parsed=estimate.safeParse({
    disease:name,standard,standardNote,standardDescription:decision,medical,
    message:decision,firstVisit:decision,next:action,uncertainty:advice,costAdvice:advice,
    planComparison:decision,course:standard,stay:zh?'就诊时间由专科评估后安排。':'Arrange dates after specialist review.',
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true},
    singlePlan:true,alternative:zh?'评估后再决定治疗方案':'Decide on treatment after assessment',
    alternativeBasis:'variable',alternativeCny:null,alternativeNote:advice,
    living:standardLiving(language,request)??shortVisitAllowance(language),extras:[],
    ...(match.fractions?{imrtSessions:match.fractions}:{}),
    reminders:[standardNote,advice,limits],
  })
  if(parsed.success)return {budget:parsed.data,episode:bill}
}
