import { visitStage } from './patientContext.js'
import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'
import { referencePeriod } from './visitPlanning.js'

// Time that a family can spare is an input to planning. It is never an
// admission length, a clinical interval, or a multiplier for living costs.
const digits='零一二三四五六七八九'
const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty']
function quantity(value:string) {
  if (/^\d+$/.test(value)) return Number(value)
  if (value==='a') return 1
  if (words.includes(value)) return words.indexOf(value)
  const v=value.replace('两','二')
  if (digits.includes(v) && v.length===1)return digits.indexOf(v)
  if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(v)) {
    const [hi,lo]=v.split('十')
    return 10*(hi?digits.indexOf(hi):1)+(lo?digits.indexOf(lo):0)
  }
  return 0
}

const pattern=/(?<![a-z0-9.一二两三四五六七八九十])([1-9]\d{0,2}|[一二两三四五六七八九十]{1,3}|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)[\s-]*(天|日|周|(?:个)?星期|days?\b|weeks?\b)/giu
export function availableStay(request:string) {
  const values=new Map<number,{count:number;weeks:boolean}>()
  for(const part of request.normalize('NFKC').toLowerCase().split(/[。！？；\n!?;，,]|\.(?=\s|$)/u)){
    for(const m of part.matchAll(pattern)){
      const pre=part.slice(0,m.index).trimEnd(),post=part.slice(m.index!+m[0].length).trimStart()
      if(/(?:\d|[一二两三四五六七八九十]|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty))\s*(?:至|到|[-~–]|to|or)\s*$/.test(pre) ||
         /^(?:前|后|以来|ago\b|later\b|since\b|of (?:treatment|therapy|radiation|pain)\b)/.test(post) ||
         /(?:请不了|没法请|不能请|不够|上次请了?|之前请了?|can't take|cannot take|couldn't take|unable to get|used up|took|was given|not allowed)\s*$/.test(pre))continue
      const leave=/^(?:的?假(?:期)?|off(?:$|\s+(?:work|to|for|and|in|from (?:my )?(?:job|work))\b)|(?:of )?(?:annual )?(?:leave|vacation)\b)/.test(post)
      const travel=/(?:请假|假期(?:只)?有|休假|留在中国|在(?:中国|国内|华)(?:最多|只能|只)?(?:停留|待|呆|留)|(?:只能|最多)(?:请|待|留|呆|停留)|陪[他她妈爸]?)$/.test(pre) ||
        /\b(?:can (?:only )?(?:stay|spend)|can be (?:away|in china)|(?:only |able to )?stay in china)(?: for)?$/.test(pre) ||
        /\b(?:have|take|spend)(?: only| just)?$/.test(pre) && /^(?:in china|to (?:travel|visit)|for (?:the |this |my )?trip|away from work)/.test(post)
      const enough=/(?:行程|请假|来华|去中国|往返|回国|陪同|trip|fly back|travel|in china)/.test(part) &&
        /^(?:够不够|够吗|够用|来得及|能否回|能回|enough\b|be enough\b)/.test(post)
      if(!leave && !travel && !enough) continue
      if(!leave && /(?:已|过去|之前|last |previously ).{0,8}$/.test(pre))continue
      const count=quantity(m[1]),weeks=/周|星期|week/.test(m[2])
      if(count>0)values.set(count*(weeks?7:1),{count,weeks})
    }
  }
  return values.size===1 ? [...values.values()][0]:undefined
}

// A proposed course is not a holiday allowance. Use it conditionally only
// when intake, selected treatment and public course evidence all agree.
export function proposedCourse(request:string,standard:string,range:number[]){
  const positive=(s:string)=>{
    const found=new Set<number>()
    for(const part of s.normalize('NFKC').toLowerCase().split(/[。！？；\n!?;，,]|\.(?=\s|$)/u)){
      if(!/放疗|放射治疗|照射|\bradiotherapy\b|\bradiation\b|\bimrt\b/i.test(part)||
        /曾经|完成|做过|已经|接受过|结束|暂停|既往|之前|上次|没做|不做|否定|复发|术后|休假|请假|\b(?:ago|before|already|finished|previous|completed|stopped|prior|past|no|not|instead|after|since|off work|leave|holiday)\b/i.test(part))continue
      for(const m of part.matchAll(pattern)){
        if(!/周|星期|week/i.test(m[2]))continue
        if(/^(?:前|后|以来|以[内上]|以内|至|到|或|[-–—])/i.test(part.slice(m.index!+m[0].length).trim())||
          /(?:\d|[一二两三四五六七八九十])\s*(?:至|到|[-–—~]|to|or)\s*$/i.test(part.slice(0,m.index)))continue
        found.add(quantity(m[1]))
      }
    }
    return found.size===1?[...found][0]:undefined
  }
  const n=positive(request)
  if(n && n>=range[0] && n<=range[1] && n===positive(standard))return n
}

function answerCourse(report:GeneratedReport,lang:'zh'|'en',request:string){
  const {budget:b,team}=report.aning
  if(visitStage(b)!=='radiation'||!b.schedule||!b.guide)return
  const basis=b.scoreBasis
  const spans=basis?.version===5?basis.spans:[]
  const period=referencePeriod(spans??[],b.disease,b.standard)
  if(!period?.series||period.unit!=='week'||period.staged||period.healing||period.study)return
  const n=proposedCourse(request,b.standard,period.range)
  if(!n)return
  const zh=lang==='zh'
  const guidance=zh?'如果医生确认采用你提到的 '+n+' 周放疗方案，建议为这次来华留出超过 '+n+' 周的时间。首次照射前需要面诊、定位和制定计划，结束后还需评估恢复和返程安排。'
    :'If your team confirms the '+n+'-week course you mentioned, plan to be away for more than '+n+' weeks. Allow time for assessment, simulation and treatment planning before the first session and a review before travelling home.'
  const guide=b.guide
  b.schedule.reference=period
  b.schedule.treatmentDays=[period.range[0]*7,period.range[1]*7]
  guide.courseTitle=zh?'常规放疗周期参考':'Typical radiotherapy course'
  guide.captions[3]=zh?'通常工作日照射，按医嘱安排':'Usually on weekdays. Your team sets the schedule.'
  if(!b.message.includes(guidance)){
    if(b.message)b.message=b.message.split('\n').filter(line=>!/^(?:Allow for assessment, treatment and review\. Your recovery will affect when you can return\.|请医生结合治疗和复查安排估算在华停留时间，再根据恢复情况确认何时适合返程。)$/.test(line)).join('\n')
    b.message=[b.message,guidance].filter(Boolean).join('\n')
  }
  team.duration=guidance
  if(report.plan)report.plan.duration=guidance
  if(guide.faq?.[6])guide.faq[6][1]=guidance
}

// The interval is for bone healing after placement, not time since the
// extraction, a return date, or a number of nights to charge the patient.
function implantTrip(window:string,zh:boolean,plan:string,sources:NonNullable<Evidence['references']>){
  const source=sources.find(r=>r.id==='dentalTime' && r.digest && r.summaryEn)
  const months=source?.summaryEn.match(/\bconventional healing may take (\d+[–-]\d+) months\b/i)?.[1]
  if(months&&!/即刻|全(?:口|弓)|半口|全牙弓|穿颧|穿翼|immediate|same[ -]day|full[ -]arch|all[ -]?on|zygomatic|pterygoid/i.test(plan))
    return zh?'如果只有 '+window+'，可先约面诊，确认能否安排植入。常规种植后骨结合可能需要 '+months+' 个月。如果最终修复也在中国做，通常要再来，不必按整个愈合期预订住宿。'
      :'With '+window+' available, book the assessment and check whether placement can fit. Conventional implants may need '+months+' months to heal after placement. Plan on another trip for the final restoration if you have it fitted in China.'
  return zh?'只有 '+window+' 的话，不建议按一趟戴上最终牙冠来安排行程。请医生先看片，确认首次能做到哪一步、最终修复是否要再来。'
    :'With '+window+' available, don’t count on leaving with the final restoration. Ask the implant team what you can complete on the first trip and whether you’ll need to return.'
}

export function answerTravelWindow(report:GeneratedReport, lang:'zh'|'en', request:string, sources:NonNullable<Evidence['references']>=[]) {
  const {budget:b,team}=report.aning
  if(report.aning.alert || b.scoreBasis && 'status'in b.scoreBasis &&
    (b.scoreBasis.status==='urgent'||b.scoreBasis.status==='mismatch'))return
  const limit=availableStay(request)
  if(!limit)return answerCourse(report,lang,request)
  const zh=lang==='zh', {count,weeks}=limit
  const window=zh?count+(weeks?' 周':' 天'):count+' '+(weeks?'week':'day')+(count===1?'':'s')
  const stage=visitStage(b)
  const treatment=b.schedule?.treatmentDays
  const short=treatment && !b.schedule?.reference?.healing && !b.schedule?.reference?.staged &&
    treatment[0]>count*(weeks?7:1)
  const answer=stage==='consultation'||stage==='planning'
    ? zh?'如果只有 '+window+'，可先约好初诊和看结果的时间，确认补查后是否能远程复诊。'
      :'With '+window+' available, book the consultation and results review together. Ask if any follow-up can be done remotely.'
    : short
    ? zh?'按本次疗程，'+window+' 不够完成全部治疗。出发前请团队核对治疗日期和首次复查时间。'
      :'The treatment course alone is longer than '+window+'. Ask the team to map out the treatment and first review before booking.'
    : stage==='implant'
    ? implantTrip(window,zh,[request,b.standard,b.standardDescription].join(' '),sources)
    : stage==='surgery'
    ? zh?'如果只有 '+window+'，建议先安排面诊和术前评估，不要预订不可改签的返程机票。手术、恢复和首次复查可能需要更久，出院后能否乘机还要请手术团队评估。'
      :'With '+window+' available, keep the return date flexible. Surgery, recovery and the first check-up may take longer, and discharge alone does not mean you can fly.'
    : zh?'如果只有 '+window+'，先请接诊团队核对必须到院的次数和间隔，再安排返程。'
      :'With '+window+' available, first confirm the number and spacing of in-person visits before booking your return.'
  if(b.message && !b.message.includes(answer)){
    const lines=b.message.split('\n').filter(s=>!/^(?:可以先按“.+”估算医疗费用，再向医院核对哪些项目会另收费。|Use the estimate for “.+” to plan your medical budget and ask which services cost extra\.)$/.test(s))
    b.message=[...lines,answer].join('\n')
  }
  // Keep the actual clinical period, if present, in the timeline. Answer
  // the patient's planning question in the existing itinerary slot.
  const faq=b.guide?.faq?.[6]
  if(faq && !faq[1].includes(answer)){
    const retained=b.schedule?.reference ? team.duration : b.stay
    const combined=[answer,retained].filter(Boolean).join(zh?'':' ')
    faq[1]=combined.length<=380?combined:answer
  }
}
