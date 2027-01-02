import type {Evidence} from './catalog.js'
import type {GeneratedReport} from '../types.js'
import {estimate} from '../aningBudget.js'
import {team} from '../aningSchema.js'
import {consultationFee} from './initialConsultation.js'
import {shortVisitAllowance,standardLiving} from './living.js'
import {cellProfile} from './cellScope.js'
import {courseLabels,reviewedPackage} from './internationalCart.js'
import {internationalCycle} from './cellCycle.js'
import {relmaRate} from './relmaNotice.js'

type Ref=NonNullable<Evidence['references']>[number]
type Profile=NonNullable<ReturnType<typeof cellProfile>>
type Lang='zh'|'en'
export function clinicLabel(lang:Lang){
  return lang==='zh'?'北京协和医院国际门诊血液科初诊':'First haematology visit at PUMCH International Clinic'
}
export function cellConsultation(lang:Lang,request:string,profile:Profile,refs:Ref[]){
  const id=profile.listing
  if(!id)return
  const ref=refs.find(v=>v.id===id)
  const price=consultationFee(id,refs,'血液科')??consultationFee(id,refs,'血液内科')
  if(!ref||!price)return
  const zh=lang==='zh'
  const department=zh?'血液科':'Haematology'
  const standard=clinicLabel(lang)
  const name=zh?'北京协和医院':'Peking Union Medical College Hospital'
  const focus=profile.unspecified?
    (zh?'需要先明确淋巴瘤亚型，才能判断是否适合 CAR-T。请先提供最近的病理和免疫组化报告，医生会核对亚型、靶点和既往治疗反应。':
    'The lymphoma subtype is central to deciding whether CAR-T could help. A haematologist can check the subtype, target markers and response to previous treatment using your pathology and immunohistochemistry reports.'):
    profile.myeloma?(zh?'请带上骨髓检查、近期复查结果和用药记录，注明每次换药的原因。换药次数不等于治疗线数，医生需要核对每一线治疗及其效果。':
    'Bring bone marrow results, recent tests and the reason for each change of medication. A change of drugs does not always start a new line of treatment. The team will check each line and your response.'):
    profile.transformed?(zh?'请带上转化前后的病理报告、近期影像和历次治疗记录，重点核对转化后的分型及复发情况。':
    'Bring both biopsy reports, recent scans and treatment records. The specialist can review the transformation to large B-cell lymphoma and the evidence of relapse.'):
    profile.disease==='ball'?(zh?'先核对最新骨髓检查、流式免疫分型和既往用药，确认疾病状态及靶点，再讨论是否适合 CAR-T。':
    'Bring your bone marrow and flow cytometry reports and treatment history. The specialist will review disease status and target markers before discussing CAR-T.'):
    (zh?'先由血液科核对诊断、复发情况和以往治疗记录，再讨论 CAR-T 是否适合你。':
    'A haematologist can review your diagnosis, disease status and treatment history before discussing whether CAR-T is an option.')
  const scope=zh?'只含一次国际门诊专科诊查。病理会诊、新检查和治疗另计。':
    'One international outpatient consultation only. Formal pathology review, new tests and treatment are separate.'
  const advice=zh?'首诊费随医生和出诊日期变化。先把现有报告给医生看，再决定还需要做哪些检查。':
    'The fee depends on the doctor and clinic date. Bring your results so the specialist can identify which additional tests would change the decision.'
  const next=zh?'把最近的检查报告、每次用药的起止日期和换药原因发给我们，我们可以协助联系血液科，确认面诊安排和需补充的资料。':
    'Send us your latest results, treatment dates and reasons for each change. We can help arrange a haematology visit and check which records you need.'
  const timing=zh?'按专科预约安排初诊，补查和治疗另排。':'Plan around the confirmed appointment. Tests and treatment are arranged separately.'
  const open=zh?'先按一次血液科初诊准备费用。是否需要补查，取决于病理资料和近期检查结果。':
    'Start with the cost of one haematology visit. Further tests depend on your records and recent results.'
  const extra=zh?'按需补充检查':'Additional tests if needed'
  const budget=estimate.parse({
    standard,disease:profile[lang],message:focus,next,uncertainty:open,firstVisit:timing,stay:timing,course:timing,
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,dailyLiving:true,reviewOnly:true},
    standardNote:scope,standardDescription:scope,planComparison:open,singlePlan:true,
    alternative:extra,alternativeNote:advice,alternativeCny:null,alternativeBasis:'variable',
    medical:[{item:zh?'血液科国际门诊诊查费（一次）':'International haematology consultation (one visit)',note:scope,cny:price.cny,billing:'separate'}],
    living:standardLiving(lang,request)??shortVisitAllowance(lang),extras:[],costAdvice:advice,reminders:[scope,advice,timing],
  })
  const scenario=cycleAnswer(lang,profile,request,refs)
  if(scenario)Object.assign(budget,{uncertainty:scenario.lead,planComparison:scenario.summary})
  const site={
    name,city:zh?'北京':'Beijing',level:department,profile:scope,tech:focus,international:timing,reason:advice,
    fit:zh?'希望先由血液科评估下一步治疗选择的患者。':'People seeking a specialist review of their next treatment options.',
    mdt:zh?'如需复核切片，可请血液科协调病理科。':'Ask whether the pathology team needs to review the original slides.',
    wait:timing,fee:'',volume:'',doctors:[{department,role:zh?'血液科专科医生':'Haematologist',duty:focus,why:advice}],
  }
  const hospitals=[site]
  const packages=refs.filter(v=>v.id==='shSinoCourse')
  if(packages.length===1 && reviewedPackage(packages[0])){
    const remote=zh?'行前可免费远程初评病历，先确认是否值得来沪。到院面诊和补查需另询费用。':
      'A free remote records review can help you decide whether to travel to Shanghai. Ask separately about in-person visits and tests.'
    hospitals.push({...site,name:courseLabels(lang).centre,city:zh?'上海':'Shanghai',profile:remote,reason:remote,international:remote,
      wait:zh?'先远程评估，获接诊确认后再安排行程。':'Request a remote review before arranging travel.'})
  }
  const drugs=refs.filter(v=>v.id==='shRelmaIntl')
  if(profile.showDrug&&!(profile.showCycle&&internationalCycle(refs,request))&&drugs.length===1&&relmaRate(drugs[0])){
    const confirm=zh?'请血液科确认是否符合倍诺达的适用条件，并分别列出药费和住院服务费。':
      'Ask the team to check eligibility for Carteyva and quote the medicine and hospital services separately.'
    hospitals.push({...site,name:zh?'上海嘉会国际医院':'Jiahui International Hospital',city:zh?'上海':'Shanghai',
      profile:confirm,reason:confirm,international:confirm,tech:focus})
  }
  const sites=team.pick({hospitals:true,selection:true}).parse({hospitals,selection:next})
  return {budget,sites,courseReference:ref}
}
export function explainCellVisit(report:GeneratedReport,lang:Lang,request:string,refs:Ref[]){
  const {budget:b,team:t,world:w}=report.aning
  if(b.standard!==clinicLabel(lang))return
  const info=cellProfile(request)
  if(!info?.listing)return
  const zh=lang==='zh'
  const sources=refs.filter(v=>v.id==='shSinoCourse')
  const offer=sources.length===1&&reviewedPackage(sources[0])
  const duration=zh?'本次按血液科初诊安排，另留时间给医生建议的补查。':'Allow time for the first visit and any tests the specialist recommends.'
  const travel=offer&&offer.journey?
    (zh?'如后续在上海曜影医院接受治疗，首次住院采集 2 天，经医生同意可回家等候制备约 3 至 4 周。再次来沪回输，套餐含住院观察 21 天。若需桥接治疗，先与医生安排好用药和复查。':
    'For later treatment at Shanghai SinoUnited Hospital, the programme covers 2 days for collection and 21 for infusion and monitoring. You may wait at home for 3–4 weeks between admissions if cleared by the doctor. Arrange any bridging therapy and checks before leaving.'):
    (zh?'初诊不代表要一直留在中国。若日后进入治疗阶段，请与接诊团队确认采集和回输日期，以及等待期间能否安全出行。':
    'The first visit does not require a continuous stay through infusion. If treatment goes ahead, ask the centre about travel between collection and infusion.')
  const physician=t.hospitals.find(h=>h.name===(zh?'北京协和医院':'Peking Union Medical College Hospital')&&h.city===(zh?'北京':'Beijing'))
  const amount=b.medical.length===1&&b.medical[0].cny
  if(physician&&amount){
    physician.feeLabel=zh?'国际门诊血液科初诊':'International haematology clinic'
    const fee=[...new Set(amount)].map(n=>n.toLocaleString('en-US')).join('–')
    physician.fee=zh?'一次诊查 '+fee+' 元，新增检查和病理会诊另计。':'CNY '+fee+' for one visit. Tests and pathology consultations are separate.'
    b.message=physician.tech
    physician.profile=zh?'北京协和医院国际门诊设有血液科，可按出诊安排预约专科医生。':
      'The international clinic offers haematology appointments in Beijing. Available dates depend on the specialist roster.'
    physician.reason=zh?'带齐已有检查资料，可利用初诊了解还缺哪些关键信息，避免为补资料多跑一趟。':
      'Reviewing existing results first can help identify exactly what is missing before you arrange further tests.'
  }
  const remote=t.hospitals.find(h=>h.name===courseLabels(lang).centre)
  if(remote&&offer){
    remote.feeLabel=zh?'行前病历初评':'Initial remote records review'
    remote.fee=zh?'远程初评免费，面诊和补查费用另询。':'The initial remote review is free. Ask separately about visits and tests.'
    remote.tech=zh?'团队会根据病理、用药记录和当前身体状况判断是否适合来沪进一步评估。':'The team can assess whether further evaluation in Shanghai is appropriate based on your pathology, treatment history and current health.'
    remote.reason=zh?'可先了解能否接诊、需要哪些补查，再决定是否出行。':'Check acceptance and any additional tests before deciding whether to travel.'
  }
  const drugCentre=t.hospitals.find(h=>/嘉会|Jiahui/.test(h.name))
  if(drugCentre){
    drugCentre.profile=zh?'嘉会国际肿瘤中心可为国际患者提供血液肿瘤和细胞治疗咨询。':'Jiahui offers haematology and cell therapy consultations for international patients.'
    drugCentre.tech=zh?'结合最新病理和既往治疗反应，讨论倍诺达是否适用。':'Review the latest pathology and previous treatment responses to assess whether Carteyva is an option.'
    drugCentre.international=zh?'可提交既往用药清单和影像报告，询问预计回输日适用的国际自费价格。':'Share the medication history and scans and ask about international self-pay charges for the planned infusion date.'
    drugCentre.fit=zh?'希望分开了解药费和住院开支的成人患者。':'Adults who want to check the medicine cost separately from hospital charges.'
  }
  b.next=zh?'把最近的病理、检查报告和历次用药记录发给我们，我们可以协助联系血液科，先了解接诊条件和费用。':
    'Send us your recent reports and a timeline of previous treatments. We can help you check eligibility and costs with a haematology team before booking travel.'
  const criteria=info.unspecified?(zh?'请医生核对淋巴瘤亚型、靶点和历次治疗反应。':'Ask the specialist to review your lymphoma subtype, target markers and previous responses.'):info.tooFew?
    (zh?'已说明的治疗线数低于曜影该项目的门槛，请血液科结合你的具体病情讨论下一步。':'The treatment history described falls below the programme’s prior-treatment requirement. Ask the haematologist about the next options.'):
    (zh?'请血液科核对病理、既往治疗线数、疾病状态和身体状况。':'The team will check the subtype, previous lines of therapy, disease status and fitness.')
  b.singlePlan=true
  b.stay=duration;b.course=zh?'血液科初诊与资料讨论':'First visit and records discussion'
  b.planComparison=zh?'先按北京协和医院国际门诊的一次初诊做预算，医生会根据现有资料判断是否需要补查。':
    'This budget covers a first visit at Peking Union Medical College Hospital. The specialist can explain which additional tests would affect your options.'
  t.duration=duration
  t.quoteNote=info.showOffer?(zh?'如果接诊医院尚未报价制剂或住院服务，请先取得两项分列的书面报价，再确定整疗程预算。':
    'If the centre has not priced the product or one of the admissions, ask for both in writing before setting a full treatment budget.'):b.standardNote
  t.costFactors=b.costAdvice
  if(report.plan)report.plan.duration=duration
  const scenario=cycleAnswer(lang,info,request,refs)
  if(scenario){
    b.uncertainty=scenario.lead
    b.planComparison=scenario.summary
    t.quoteNote=scenario.ask
  }
  const steps=zh?[
    ['预约前','整理病历','准备病理、近期检查和历次用药记录，注明停药或换药原因。'],
    ['行前','确认门诊','核对所需资料、接诊时间、语言和当日诊查费。'],
    ['到院初诊','讨论治疗选择',criteria],
    ['初诊后','决定下一步','如建议进一步评估，先问清补查内容及费用，确认后续安排后再订票。'],
  ]:[
    ['Before booking','Collect records','Gather pathology, recent results and a treatment history with reasons for each change.'],
    ['Before travel','Confirm the visit','Check the records required, appointment, language support and consultation fee.'],
    ['First appointment','Discuss options',criteria],
    ['After the visit','Plan the next step','Ask which tests matter and what they cost. Confirm acceptance and dates before booking further travel.'],
  ]
  t.timeline=steps.map(([time,title,description])=>({time,title,description}))
  const tasks=zh?[
    ['后续就诊协调','整理医生建议、可能的补查和复诊安排。'],
    ['既往用药核对','核对每种药物的使用时间、疗效和停药原因。'],
    ['费用咨询','按实际安排分别确认诊查、检查与住院的收费。'],
    ['就诊沟通','确认接诊语言及病历翻译需求。'],
    ['出行准备','取得医生同意后再安排往返与陪同。'],
  ]:[
    ['Follow-up planning','Collect recommendations and arrange tests and follow-up as advised.'],
    ['Medication review','Check treatment dates, responses and reasons for stopping each medicine.'],
    ['Cost planning','Request separate charges for consultations, tests and any admission.'],
    ['Language support','Confirm the language of the visit and which records need translation.'],
    ['Travel planning','Check fitness to travel and the need for a companion before booking.'],
  ]
  const titles=new Set(t.roles?.map(role=>role.title))
  const used=new Set<string>()
  for(const role of t.roles??[]){
    const key=role.title.trim().toLowerCase()
    const duplicate=used.has(key)
    used.add(key)
    if(!duplicate&&!/普通部|ordinary department|public tertiary|供者|donor matching|联合移植/i.test(role.title+' '+role.description))continue
    const task=tasks.find(([title])=>!titles.has(title)&&!(duplicate&&/后续|follow.up/i.test(title)))
    if(task){
      role.title=task[0]
      role.description=task[1]
      titles.add(role.title)
    }
  }
  if(w.routes[0]){
    const row=w.routes[0]
    row.method=b.standard;row.tech=b.standardNote;row.outcome=zh?'明确哪些结果会影响后续治疗选择。':'Identify which findings would change the next treatment decision.'
  }
  const family=zh?'按已确认的门诊日期安排陪同。若后续需要治疗，先问清能否分次来华，再订返程和住宿。':
    'Arrange help around the appointment. If treatment follows, ask whether separate trips are possible before booking return travel and accommodation.'
  t.family=family
  const guide=b.guide
  if(!guide)return
  guide.courseTitle=zh?'本次就诊内容':'Purpose of this visit'
  guide.captions[0]=zh?'仅含一次国际门诊诊查费':'One international clinic visit only'
  guide.captions[3]=zh?'后续检查和治疗另排':'Tests and treatment are separate'
  for(const card of guide.family??[])if(/stay|accommodat|lodging|continuous|住宿|停留|连续|全程/i.test(card[1]))card[1]=family
  const faq=guide.faq
  if(!faq?.length)return
  faq[1]=[zh?'在华初诊费包含哪些项目？':'What does the visit fee cover?',b.standardNote]
  faq[2]=[zh?'后续治疗费用主要取决于什么？':'What determines the treatment budget?',
    zh?'先确认病理亚型和靶点是否适合现有制剂。请接诊医院按选定制剂、采集、回输和住院监测分项报价。若需要桥接治疗或延长住院，还要预留相应费用。':
    'The subtype and target markers help determine which product, if any, is appropriate. Ask one centre to price that product, collection, infusion and inpatient monitoring. Bridging therapy or extra hospital days can increase the cost.']
  if(scenario)faq[2]=[scenario.title,scenario.answer]
  for(const pair of faq)if(/回家|回国等待|返家|中途|一直|回输前|return home during|continuous stay|between visits|until infusion/i.test(pair.join(' '))){
    pair[0]=zh?'采集后可以回家等待吗？':'May I go home after collection?'
    pair[1]=travel
  }
  if(faq.length>=7){
    const ind=faq.findIndex(q=>q[1]===travel)
    if(ind>=0&&ind!==6)faq[ind]=[zh?'谁来判断是否适合治疗？':'Who decides whether treatment is appropriate?',criteria]
    faq[6]=[zh?'需要在中国一直等到回输吗？':'Must I stay in China until infusion?',travel]
  }
}

// The guide publishes one intact medical-cycle estimate. The remainder
// below describes what is left within that same budget after the listed
// product, never a separate hospital tariff or a billable line.
function cycleAnswer(lang:Lang,profile:Profile,request:string,refs:Ref[]){
  if(!profile.showCycle)return
  const cycle=internationalCycle(refs,request)
  if(!cycle)return
  const zh=lang==='zh'
  const amounts=(from:number,to:number)=>{
    const vals=from===to?[from]:[from,to]
    return zh?vals.map(v=>v/10000).join(' 万至 ')+' 万元':
      'CNY '+vals.map(v=>v.toLocaleString('en-US')).join('–')
  }
  const range=amounts(...cycle.total)
  const dose=amounts(cycle.listedCny,cycle.listedCny)
  const effective=new Date(cycle.effective+'T00:00:00Z').toLocaleDateString(zh?'zh':'en-GB',
    {year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
  const rest=(total:number)=>Math.round((total-cycle.listedCny)/10000)*10000
  const care=amounts(rest(cycle.total[0]),rest(cycle.total[1]))
  const subtype=profile.unspecified
    ?(zh?'以成人大 B 细胞淋巴瘤为例，需先确认病理分型和至少两线全身治疗后的复发或难治情况':
      'If pathology confirms large B-cell lymphoma in an adult with relapsed or refractory disease after at least two lines of systemic treatment')
    :profile.disease==='fl'?(zh?'需确认成人患者经至少两线治疗后仍属难治或在 24 个月内复发':
      'If an adult has refractory disease or relapse within 24 months after at least two lines of therapy')
    :profile.disease==='mcl'?(zh?'需确认成人患者接受过含 BTK 抑制剂的至少两线治疗后复发或难治':
      'If an adult has relapsed or refractory disease after at least two lines including a BTK inhibitor')
    :(zh?'需确认成人患者经至少两线全身治疗后复发或难治':
      'If the team confirms relapsed or refractory disease in an adult after at least two lines of systemic treatment')
  const lead=zh?
    (profile.unspecified?'以符合条件的成人大 B 细胞淋巴瘤为例，':'')+
      '若医生选用倍诺达，一次疗程的自费医疗预算约 '+range+'，已含制剂。':
    (profile.unspecified?'The subtype matters. For example, in eligible adults with large B-cell lymphoma, a':'If your team selects Carteyva, a')+
      ' self-pay course '+(profile.unspecified?'with Carteyva ':'')+'may cost about '+range+', including the product.'
  const summary=zh?
    '下表只算一次初诊。'+subtype+'。若适合用倍诺达，一次疗程医疗费约 '+range+'。病房类型和不良反应处理会影响总额，差旅生活费另计。':
    'The table covers one visit only. '+subtype+' and the team selects Carteyva, allow about '+range+
      ' for one treatment course in China. Ward type and side-effect care affect the total. Travel and living costs are separate.'
  const title=zh?'如果选用倍诺达，整疗程费用包括什么？':'What would a course with Carteyva include?'
  const answer=zh?
    '以 '+effective+'起回输为例，一次疗程约 '+range+'，其中制剂按 '+dose+'估算，其余医疗开支约 '+care+
      '，包括检查、采集、清淋、回输和住院监测。若需重症监护，费用可能更高。换用其他制剂需重新估价。':
    'For infusions from '+effective+', the estimated '+range+' includes the listed product price of '+dose+'. The remaining '+care+
      ' or so covers tests, cell collection, conditioning chemotherapy, infusion and inpatient monitoring. Intensive care can raise the total. A different product needs a new estimate.'
  const ask=zh?'把病理、免疫组化和历次治疗记录发给我们，可先请接诊团队确认适用制剂，再核对含采集、回输和住院的整疗程报价。':
    'Send us the pathology, marker results and treatment history. We can check eligibility and request a quote covering the product, collection, infusion and inpatient monitoring.'
  return {lead,summary,title,answer,ask}
}
