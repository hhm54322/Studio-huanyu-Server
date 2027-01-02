import type {Evidence} from './catalog.js'
import type {GeneratedReport} from '../types.js'
import {estimate} from '../aningBudget.js'
import {team} from '../aningSchema.js'
import {datedConsultationFee} from './initialConsultation.js'
import {shortVisitAllowance,standardLiving} from './living.js'
import {cellProfile} from './cellScope.js'
import {courseLabels,reviewedPackage} from './internationalCart.js'
import {relmaRate,appliesToInfusion} from './relmaNotice.js'
import {drugFact,activeFact,courseFact,type Fact} from './feeLedger.js'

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
  const price=datedConsultationFee(id,refs,'血液科')??datedConsultationFee(id,refs,'血液内科')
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
  const options=visitAnswer(lang,profile,refs,request)
  if(options)Object.assign(budget,{uncertainty:options.lead,planComparison:options.consultation})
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
  if(profile.showDrug&&drugs.length===1&&relmaRate(drugs[0])){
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
    (zh?'如果在上海曜影医院接受治疗，不一定需要一直留在中国。首次住院采集 2 天，经医生同意可回家等候制备约 3 至 4 周。再次来沪回输，套餐含住院观察 21 天。若需桥接治疗，先与医生安排好用药和复查。':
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
  const options=visitAnswer(lang,info,refs,request)
  if(options&&physician){
    b.uncertainty=options.lead
    b.planComparison=options.consultation
    if(remote&&options.review){
      remote.profile=options.review
      remote.reason=options.quote
      remote.tech=options.clinical
      b.next=zh?'把最近的病理报告、影像和每次用药的起止时间发给我们。我们可以协助申请行前初评，再按接诊意见决定是否来华。':
        'Send us your reports, scans and treatment dates. We can help request a remote review so you can decide whether to travel.'
      if(!info.strictReview)t.quoteNote=options.quote
    }
    if(options.funding){
      b.planComparison=options.consultation+(zh?'':' ')+options.funding.preview
      b.costAdvice=options.funding.follow
      t.quoteNote=options.funding.follow
    }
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
  if(options?.review&&remote)steps[1]=zh?['出发前','先做远程初评','可先请曜影免费初评病历。如选择北京协和医院面诊，另行确认门诊日期和诊查费。']:
    ['Before travel','Request a remote review','You can start with a free records review at SinoUnited. If you prefer a visit at PUMCH, confirm the date and consultation fee separately.']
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
  if(options?.review&&remote&&!info.strictReview)faq[2]=[
    zh?'如何在出发前弄清治疗总费用？':'How can I find out the full cost before travelling?',
    options.clinical+(zh?'如适合治疗，请曜影列出制剂和两次住院费用，核对采集、回输、住院监测各含几天。桥接治疗、额外住院和并发症处理需另计。':
      ' If eligible, ask SinoUnited to itemise the product and both admissions, including collection, infusion and monitoring. Bridging therapy, extra days and care for complications cost extra.')]
  if(options?.funding){
    faq[2]=[zh?'做 CAR-T 预算时，除药费外还要核对哪些费用？':'Which costs should I check beyond the CAR-T medicine?',options.funding.answer]
  }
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

// Show the two actual choices before travel. A roster is evidence for
// one consultation, never for a diagnostic panel or treatment.
function visitAnswer(lang:Lang,profile:Profile,refs:Ref[],request:string){
  if(!profile.listing)return
  const fee=datedConsultationFee(profile.listing,refs,'血液科')??datedConsultationFee(profile.listing,refs,'血液内科')
  if(!fee)return
  const zh=lang==='zh'
  const days=[...fee.active].sort((a,b)=>a.date.localeCompare(b.date))
  const examples=days.filter((slot,i)=>fee.cny.includes(slot.cny)&&days.findIndex(v=>v.cny===slot.cny)===i).map(slot=>{
    const price=slot.cny
    const label=new Date(slot.date+'T00:00:00Z').toLocaleDateString(zh?'zh-CN':'en-GB',
      {year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
    const value=price.toLocaleString('en-US')
    return zh?label+' '+value+' 元':label+' at CNY '+value
  }).join(zh?'、':' and ')
  const consultation=zh?'若选择到北京协和医院国际门诊面诊，血液科出诊示例为 '+examples+'。每个价格只含一次诊查，补查和病理会诊另计。':
    'Peking Union Medical College Hospital lists international haematology visits on '+examples+
    '. Each fee covers one visit. Additional tests and pathology review are separate.'
  const providers=refs.filter(x=>x.id==='shSinoCourse')
  const offer=providers.length===1?reviewedPackage(providers[0]):undefined
  const [bulletin,duplicate]=refs.filter(x=>x.id==='shRelmaIntl')
  const current=profile.comparison&&bulletin&&!duplicate?drugFact(bulletin):undefined
  const fact=current&&activeFact(current)
  const funding=fact&&fact.effective&&appliesToInfusion(request,fact.effective)?
    conditionalCost(zh,profile,fact.cny[0],fact.effective,courseFact(fact)):undefined
  if(!offer)return {lead:consultation,consultation,funding}
  const duration=offer.reviewDays&&[...new Set(offer.reviewDays)].join('–')
  const review=zh?'上海曜影医院提供免费行前病历初评'+(duration?'，院方预计需 '+duration+' 天':'')+'。':
    'Shanghai SinoUnited Hospital offers a free remote records review'+
    (duration?' that usually takes '+duration+' days':'')+'. '
  const quote=zh?'符合接诊条件后，可在订票前拿到该院的分项书面报价。':
    'If eligible, you can get an itemised written quote from the hospital before booking travel.'
  const clinical=profile.unspecified?
    (zh?'先用病理和免疫组化结果确认亚型，再核对每一线治疗及复发时间，才能判断能否用 CAR-T、适合哪种制剂。':
      'The pathology, marker results and dates of past treatments help determine whether any CAR-T product fits your lymphoma subtype.'):
    profile.transformed?
    (zh?'把转化前后的病理、近期影像和历次治疗反应一起提交，便于评估转化后的治疗选择。':
      'Send both biopsy reports, recent imaging and the response to each treatment to review options after transformation.'):
    (zh?'医生会结合既往治疗反应和近期检查判断能否进入采集和回输阶段。':
      'The team can review prior treatment responses and recent results before deciding whether collection and infusion are an option.')
  const asksAboutWaiting=/一直|等到回输|制备期|中途|等候|回家|回国|between (?:admissions|visits)|stay (?:in China )?(?:until|throughout)|wait (?:in China|at home)|go home|return home/i.test(request)
  const waiting=zh?'若后续在该院治疗，采集后经医生同意可回家等候制备，再来回输。':
    'If treated there, you may wait at home after collection and return for infusion if the doctor clears you to travel.'
  const lead=review+(profile.strictReview?clinical:offer.journey&&asksAboutWaiting?waiting:quote)

  return {lead,consultation,review,quote,clinical,funding}
}

// Keep an unselected product explicitly conditional, outside all visit
// totals. The notice belongs to its issuer, never the remote review centre.
function conditionalCost(zh:boolean,profile:Profile,cny:number,effective:string,full?:Fact){
  const amount=zh?(cny%1000===0?cny/10000+' 万元':cny.toLocaleString('en-US')+' 元'):
    'CNY '+cny.toLocaleString('en-US')
  const start=new Date(effective+'T00:00:00Z').toLocaleDateString(zh?'zh-CN':'en-GB',
    {year:'numeric',month:'long',day:'numeric',timeZone:'UTC'})
  const condition=profile.unspecified?
    (zh?'先看病理分型。以倍诺达为例，这项药费仅供复发或难治的大 B 细胞、滤泡性或套细胞淋巴瘤成人患者在医生确认适用后参考。':
      'First confirm the subtype. One example is Carteyva for adults with relapsed or refractory large B-cell, follicular or mantle cell lymphoma, if recommended by their specialist. '):
    (zh?'以倍诺达为例，医生需先复核病理和既往治疗，确认是否适用。':
      'If the team confirms that Carteyva is appropriate after reviewing your pathology and treatment history, ')
  const preview=zh?
    condition+'上海嘉会国际医院公布，符合条件的国际患者自'+start+'起回输，仅药品一项预计约 '+amount+'。采集、回输和住院监测的开支还需向接诊医院确认。':
    condition+'Shanghai Jiahui International Hospital estimates about '+amount+' for the medicine alone for eligible international adults receiving an infusion from '+start+'. Ask the treating hospital to include cell collection, infusion and inpatient monitoring in a full estimate.'
  const follow=zh?'请把病理、免疫组化和历次治疗记录发给我们。我们可以协助联系同一家医院，核对适用制剂和住院天数，取得分项报价后再安排行程。':
    'Send your pathology, marker results and treatment history. We can help request an itemised estimate from one centre covering the selected product and length of stay before you travel.'
  const decision=profile.transformed?
    (zh?'带上转化前后的病理报告和每线治疗的效果。':'Include pathology from before and after transformation and your response to each line of treatment. '):
    (zh?'请先确认淋巴瘤亚型、靶点和既往治疗反应。':'Confirm the subtype, target markers and response to previous treatment first. ')
  const answer=zh?
    decision+'确定制剂后，请接诊医院把药品、采集、回输和住院观察列在同一份预算里。若需要桥接治疗或延长住院，再请医院列出相应开支。我们可以协助你在订票前拿到这份报价。':
    decision+'Once a product is selected, ask one centre for a quote covering the medicine, collection, infusion and hospital monitoring. Ask how bridging therapy or a longer stay would affect that total. We can help you obtain the quote before booking.'
  if(full){
    const total=[...new Set(full.cny)].map(n=>n.toLocaleString('en-US')).join('–')
    return {follow,preview:condition+(zh?
      '上海嘉会国际医院的国际自费方案合计 '+total+' 元，含制剂、采集、回输和住院监测。':
      'the full self-pay programme at Shanghai Jiahui International Hospital costs CNY '+total+' including the product, collection, infusion and inpatient monitoring.'),
      answer:zh?'桥接治疗、并发症处理、延长住院和复查另计。请在订票前让接诊团队结合病历确认疗程和报价。':
      'Bridging therapy, complications, additional days and follow-up are separate. Ask the treating team to confirm the plan and price before booking.'}
  }
  return {preview,answer,follow}
}
