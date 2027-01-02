import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diseases } from './knowledgeBase.js'
import { selectedTopic, knowledgeScope } from './knowledgeScope.js'
import { alignTopicEnquiry } from './selectionOnly.js'
import { finishComparison } from './marketDecision.js'
import { reportExchange, convertUsd } from './pricing/exchange.js'
import { chinaDay, internationalVisits } from './pricing/internationalVisits.js'
import { primaryVisitListing, simpleVisitLabel, singleVisitBudget, applyVisitExample, showVisitAtClinic } from './pricing/visitExample.js'
import { comparisonSources, requestedComparisons, addComparisonVisit, verifyComparisonSource, type ComparisonSource } from './pricing/comparisonVisit.js'
import { readVisitEvidence, reportedRate } from './pricing/visitProof.js'
import { matchedSelfPay, unpricedMarket } from './routeReview.js'
import type { GeneratedReport } from './types.js'
import type { PatientLanguage } from './patientContext.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'

const input={visitPurpose:'breast_cancer',gender:'female',chiefComplaint:'',careNeedOther:''}
const cases: [PatientLanguage,string,string,string,string,string][]=[
  ['zh','乳腺专科初诊与资料复核','国际门诊一次专科诊查费','中国','新加坡','乳腺癌'],
  ['en','Initial breast specialist visit and record review','International specialist consultation','China','Singapore','Breast cancer'],
  ['pt','Primeira consulta de mastologia','Consulta internacional','China','Singapura','Câncer de mama'],
  ['id','Konsultasi awal spesialis payudara','Konsultasi internasional','Tiongkok','Singapura','Kanker payudara'],
  ['ms','Konsultasi pertama pakar payudara','Konsultasi antarabangsa','China','Singapura','Kanser payudara'],
]
const digest='0'.repeat(64)
const now=()=>new Date().toISOString()
function clinic(id:'imsBreast'|'imsLung'='imsBreast',department='乳腺外科'){
  const date=chinaDay(Date.now())
  return {id,url:internationalVisits[id].url,summary:'',summaryEn:'',checkedAt:now(),digest,
    visitRates:[630,820].map(cny=>({date,cny,clinic:department+'门诊(西院国际医疗)'}))}
}
const mockPrices={first:[351.12,264.25,190.70],follow:[222.22,200.16,124.41]}
const table='Singapore General Hospital Specialist Consultation Charges Private Patient '+
  'Non-Resident Consultation By: First Consultation Repeat Consultation '+
  ['Senior Consultant','Consultant','Associate Consultant/Registrar'].map((title,i)=>
    title+' $'+mockPrices.first[i].toFixed(2)+' $'+mockPrices.follow[i].toFixed(2)).join(' ')+
  ' Updated as of 1 Oct 2025 Note For private & non-residents, charges are inclusive of GST'
const offerSamples={
  elginVisit:'Office Consultations: New Patient Evaluation $<cost> Comprehensive surgical consultation, review of imaging, and treatment planning Established Patient Follow-up $140',
  welbeckBreast:'Initial Consultation (18+) Self-pay available from £<cost> Health insurance 30 mins consultation Follow-up Consultation',
  rireVisit:'診察料項目料金（税込）初診料（自費）<cost>円再診料（自費）2,126円',
}
const proof=(id:keyof typeof offerSamples,amount:string)=>comparisonSources[id].verify.join(' ')+' '+offerSamples[id].replace('<cost>',amount)
function receipt(id:ComparisonSource) {
  if(id==='sgSpecialist')return readVisitEvidence(id,table,now(),digest)!
  if(Object.hasOwn(offerSamples,id))return readVisitEvidence(id,proof(id as keyof typeof offerSamples,'4182'),now(),digest)!
  const {url,zh,en}=comparisonSources[id]
  return {id,url,summary:zh,summaryEn:en,checkedAt:now(),digest}
}
function report([,standard,item,home,peer,disease]=cases[0]){
  const row=(country:string,method:string)=>({country,currency:'CNY',method,tech:'',outcome:'',days:null,wait:'',experience:'',local:null,usd:null,scores:[]})
  return {need:'',disease,aning:{
    team:{hospitals:[],roles:[],timeline:[]},
    budget:{disease,standard,standardNote:'',standardDescription:'',schedule:{reviewOnly:true},medical:[{item,note:'',cny:null}],
      reminders:['a','b','c'],patientReminders:['a','b','c'],guide:{faq:[['',''],['','']]}},
    world:{routes:[row(home,standard),row(home,'other'),row(peer,standard),row(peer,'other')],interpretation:[]}
  }} as unknown as GeneratedReport
}

test('an enquiry based on the menu is distinct from clinical claims and supplied records in each language',()=>{
  for(const [lang] of cases)for(const purpose of Object.keys(diseases).filter(key=>key!=='other')){
    const data={locale:lang,basicInfo:{...input,visitPurpose:purpose},selectedRegions:[],uploadedFiles:[],parsedFiles:[]} as unknown as ReportSubmissionInput
    const known=selectedTopic(purpose,lang)
    assert.ok(known,lang+' '+purpose)
    assert.ok(knowledgeScope(data)?.selectionOnly,lang+' '+purpose)
    assert.equal(knowledgeScope({...data,basicInfo:{...data.basicInfo,chiefComplaint:'Stage 2'}})?.selectionOnly,undefined)
    const r=report()
    r.aning.budget.disease='unsubstantiated diagnosis'
    assert.equal(alignTopicEnquiry(r,lang,{...data.basicInfo,hasRecords:true}),false)
    assert.equal(alignTopicEnquiry(r,lang,data.basicInfo),true)
    assert.equal(r.disease,known.label)
    assert.equal(r.aning.budget.enquiryOnly,true)
    if(lang!=='zh')assert.doesNotMatch(r.disease,/\p{Script=Han}/u)
  }
})

test('one specialist visit uses the reviewed campus and exact live range, never a fixed sample price',()=>{
  for(const tuple of cases){
    const [lang]=tuple,r=report(tuple),{budget:b,world:w}=r.aning
    assert.equal(primaryVisitListing(r,input),'imsBreast',lang)
    assert.ok(requestedComparisons(r,input).includes('sgBreast'),lang)
    const facility=applyVisitExample(r,lang,[clinic()],input)
    assert.ok(facility,lang)
    assert.deepEqual(b.medical[0].cny,[630,820])
    const home=w.routes[0]
    home.local=b.medical[0].cny
    home.usd=convertUsd(home.local,'CNY',reportExchange())
    home.visitQuote={scope:'consultation',facility}
    addComparisonVisit(r,lang,[receipt('sgSpecialist'),receipt('sgBreast')],input)
    finishComparison(r.aning,lang)
    assert.deepEqual(w.routes[2].local,[Math.min(...mockPrices.first),Math.max(...mockPrices.first)])
    assert.equal(w.routes[2].priceComparable,true)
    assert.equal(w.interpretation.length,3)
    assert.equal(w.interpretation[0].match(/USD/g)?.length,2)
    assert.ok(b.guide?.faq[1][1].includes('630–820'))
    assert.ok(b.patientReminders?.[0]===b.standardNote)
    if(lang==='zh')assert.match(b.next,/付费专业评估.*医生.*检查费用/)
    if(lang==='en')assert.match(b.next,/optional paid review.*specialist.*tests/)
    if(lang!=='zh')assert.doesNotMatch(JSON.stringify([w,b]),/\p{Script=Han}/u)
  }
})

test('specialty, variant, named centre, evidence date and fee unit all matter',()=>{
  const r=report(),b=r.aning.budget
  assert.equal(primaryVisitListing(r,{...input,careNeed:'second_opinion'}),undefined)
  for(const chiefComplaint of ['要求瑞金医院','限北京协和医院','仅在复旦看','只考虑普通门诊','Ruijin Hospital only',
    'Remote review','获得第二意见','family history of breast cancer','lung cancer']){
    assert.equal(primaryVisitListing(r,{...input,chiefComplaint}),undefined,chiefComplaint)
  }
  for(const text of ['初诊加补查','初诊与病理复核','初诊及超声','初诊和住院','两次初诊','初诊+会诊','Initial consultation and scans',
    'First visit including imaging','First specialist visit with biopsy','Consulta inicial e exames',
    'Konsultasi pertama dan ujian','Konsultasi awal dan biopsi','First visit for a second opinion'])
    assert.equal(simpleVisitLabel(text),false,text)
  const listed=clinic()
  const mixed=structuredClone(listed)
  mixed.visitRates[1].clinic='国际医疗(乳腺外科)'
  for(const rows of [[],[listed,listed],[mixed],[{...listed,url:'https://example.org'}],[{...listed,digest:''}],
    [{...listed,checkedAt:'invalid'}],[{...listed,checkedAt:new Date(Date.now()+60000).toISOString()}],
    [{...listed,visitRates:listed.visitRates.map(rate=>({...rate,date:'2021-01-02'}))}]]){
    assert.equal(applyVisitExample(r,'zh',rows,input),undefined)
    assert.equal(b.medical[0].cny,null)
  }
  b.medical[0].cny=[140,250]
  assert.equal(applyVisitExample(r,'zh',[listed],input),undefined)
  assert.deepEqual(b.medical[0].cny,[140,250])
  b.medical[0].cny=null
  b.standard='乳腺内科初诊'
  assert.equal(applyVisitExample(r,'zh',[listed],input),undefined)
  b.standard='呼吸内科初诊'
  b.disease=r.disease='肺癌'
  const lung={...input,visitPurpose:'lung_cancer'}
  assert.ok(applyVisitExample(r,'zh',[clinic('imsLung','呼吸内科')],lung))
  assert.deepEqual(b.medical[0].cny,[630,820])
  applyVisitExample(r,'zh',[],lung)
  assert.equal(b.medical[0].cny,null)
  assert.equal(r.aning.pricing?.visitExample,undefined)
  b.medical[0].note='包含增强CT和骨扫描'
  assert.equal(singleVisitBudget(b),false)
})

test('choose one documented clinic, never combine ranges or substitute a different specialty',()=>{
  const choice=clinic('imsLung','呼吸内科')
  choice.visitRates.push({...choice.visitRates[0],cny:110,clinic:'国际医疗(呼吸内科)'},
    {...choice.visitRates[0],cny:1100,clinic:'国际医疗(胸外科)'})
  const lung={...input,visitPurpose:'lung_cancer'}
  const r=report(),b=r.aning.budget
  b.disease=r.disease='肺癌'
  b.standard='专科初诊'
  b.medical[0].item='国际门诊初诊费'
  for(const visitRates of [choice.visitRates,[...choice.visitRates].reverse()]){
    assert.ok(applyVisitExample(r,'zh',[{...choice,visitRates}],lung))
    assert.deepEqual(b.medical[0].cny,[630,820])
    assert.equal(r.aning.pricing?.visitExample?.department,'呼吸内科')
    assert.equal(r.aning.pricing?.visitExample?.west,true)
  }
  b.standard='胸外科初诊'
  assert.ok(applyVisitExample(r,'zh',[choice],lung))
  assert.deepEqual(b.medical[0].cny,[1100,1100])
  b.standard='肿瘤内科初诊'
  assert.equal(applyVisitExample(r,'zh',[choice],lung),undefined)
  assert.equal(b.medical[0].cny,null)
  b.standard='专科初诊'
  for(const note of ['复旦肿瘤医院国际部','another hospital in Shanghai','北京某国际部','Fudan','Cleveland Clinic']){
    b.medical[0].note=note
    assert.equal(applyVisitExample(r,'zh',[choice],lung),undefined,note)
  }
  b.medical[0].note='仅问诊'
  assert.equal(applyVisitExample(r,'zh',[choice],{...lung,chiefComplaint:'指定肿瘤内科'}),undefined)
})

test('different scope, future or conflicting page evidence and cross-currency numbers cannot authorize a fee comparison',()=>{
  const r=report(),w=r.aning.world
  const row=w.routes[2]
  row.local=[434,543]
  assert.equal(unpricedMarket(row).currency,'CNY')
  row.local=null
  assert.equal(unpricedMarket(row).currency,'SGD')
  for(const refs of [[receipt('sgSpecialist')],[receipt('sgBreast'),receipt('sgBreast'),receipt('sgSpecialist')],
   [receipt('sgSpecialist'),{...receipt('sgBreast'),checkedAt:new Date(Date.now()+86400000).toISOString()}]]){
    addComparisonVisit(r,'zh',refs,input)
    assert.equal(row.local,null)
  }
  for(const [country,currency,id] of [['美国','USD','elginVisit'],['英国','GBP','welbeckBreast'],['日本','JPY','rireVisit']] as const){
    for(const price of ['1927','4723']){
      const page=proof(id,price)
      const ref=readVisitEvidence(id,page,now(),digest)!
      assert.deepEqual(reportedRate(ref),[Number(price),Number(price)])
      assert.equal(reportedRate({...ref,digest:'c'.repeat(64)}),undefined)
      assert.equal(reportedRate({...ref,url:comparisonSources.sgSpecialist.url}),undefined)
      assert.equal(verifyComparisonSource(id,page.replace(price,'100-200')),false,id)
      assert.equal(verifyComparisonSource(id,page+page),false,id)
      assert.equal(verifyComparisonSource(id,page+' surcharge'),false,id)
    }
    const original={...row,country,currency}
    w.routes[2]=original
    // Welbeck publishes the specialty, adult age limit, duration and
    // lower bound together. The other providers use two separate pages.
    addComparisonVisit(r,'zh',[receipt(id)],input)
    if(currency==='GBP'){
      assert.deepEqual(original.local,reportedRate(receipt(id)))
      assert.equal(original.visitQuote?.from,true)
      assert.equal(original.priceComparable,false)
      addComparisonVisit(r,'zh',[],input)
      assert.equal(original.visitQuote,undefined)
    }
    assert.equal(original.local,null)
  }
})

test('an initial fee follows only the same clinic, campus, specialty, current rates and service on a hospital card',()=>{
  for (const tuple of cases.slice(0,2)){
    const [lang]=tuple
    const fresh=clinic()
    const r=report(tuple)
    assert.ok(applyVisitExample(r,lang,[fresh],input))
    const valid={
      name:lang==='zh'?'北京协和医院':'Peking Union Medical College Hospital',city:lang==='zh'?'北京':'Beijing',
      level:lang==='zh'?'乳腺外科':'Breast surgery',fee:'Q',
    }
    const withSite=(other={})=>{
      const sample=structuredClone(r)
      sample.aning.team.hospitals=[{...valid,...other}] as typeof r.aning.team.hospitals
      return sample
    }
    const match=withSite()
    match.aning.team.hospitals.push(withSite({name:'Other'}).aning.team.hospitals[0])
    showVisitAtClinic(match,lang,[fresh])
    const [same,other]=match.aning.team.hospitals
    assert.match(same.feeLabel!,/西院国际门诊.*乳腺外科|West Campus international clinic.*Breast surgery/)
    assert.match(same.fee,/630–820/)
    assert.equal(other.fee,'Q')
    for(const fields of [{city:'Shanghai'},{name:'Other'},{level:'Thoracic surgery'},{profile:'东院'},{highlight:'East Campus'}]){
      const altered=withSite(fields)
      showVisitAtClinic(altered,lang,[fresh])
      assert.equal(altered.aning.team.hospitals[0].fee,'Q')
    }
    for(const rows of [[],[fresh,fresh],[{...fresh,checkedAt:new Date(Date.now()+7*3600000).toISOString()}],
        [{...fresh,visitRates:fresh.visitRates.map(v=>({...v,cny:v.cny+1}))}]]){
      const sample=withSite()
      showVisitAtClinic(sample,lang,rows)
      assert.equal(sample.aning.team.hospitals[0].fee,'Q')
    }
    for(const mutate of [
      (e:typeof r)=>e.aning.team.hospitals.push(structuredClone(e.aning.team.hospitals[0])),
      (e:typeof r)=>e.aning.budget.medical.push(structuredClone(e.aning.budget.medical[0])),
      (e:typeof r)=>e.aning.pricing!.visitExample!.west=false,
      (e:typeof r)=>e.aning.budget.medical[0].cny=[630,630],
    ]) {
      const sample=withSite()
      mutate(sample)
      showVisitAtClinic(sample,lang,[fresh])
      assert.equal(sample.aning.team.hospitals[0].fee,'Q')
    }
  }
})

test('a women’s diagnostic intake needs a matching complaint, never a selected disease alone or an established treatment request',()=>{
  for(const [lang,symptom] of [['en','I have found a breast lump'],['zh','乳腺结节，想请医生看看']] as const){
    for(const [chiefComplaint,eligible] of [[symptom,true],['',false],['乳腺癌已确诊，乳腺结节',false],
      ['No breast lump, no symptoms',false],['Breast cancer',false],['Abnormal breast screen',true]] as const){
      const r=report(cases.find(t=>t[0]===lang)),row=r.aning.world.routes[2]
      row.country=lang==='en'?'Japan':'日本'
      row.currency='JPY'
      addComparisonVisit(r,lang,[receipt('rireVisit'),receipt('rireBreast')],{...input,chiefComplaint})
      assert.equal(!!row.local,eligible,chiefComplaint)
      if(eligible){
        assert.ok(matchedSelfPay(row))
        assert.equal(row.priceComparable,false)
        assert.deepEqual(row.local,reportedRate(receipt('rireVisit')))
        assert.equal(matchedSelfPay({...row,method:'First visit or biopsy'}),false)
      }
    }
  }
})
