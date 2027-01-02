import {cellProfile} from './pricing/cellScope.js'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alignProviders } from './providerGuidance.js'
import { alignComparison } from './patientComparison.js'
import { applyTriageAdvice } from './triageAdvice.js'
import { editorial, withoutInstructions } from './editorial.js'
import { alignCarePlan } from './carePlan.js'
import { patientWording } from './patientWording.js'
import {readVisitEvidence,reportedRate} from './pricing/visitProof.js'
import { addComparisonVisit, comparisonSources, comparisonClinic, verifyComparisonSource } from './pricing/comparisonVisit.js'
import { clinicalDetails, impliesSingleTrip } from './clinicalDetails.js'
import { visitOpening } from './visitOpening.js'
import { recoverPurpose, safetyAdvice } from './clinicalPurpose.js'
import { careDirection } from './careDirection.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'
import { matchesScreeningMenu, applyScreeningMenu, screeningSections } from './screening.js'
import { screenedPackages, screeningMenu, menuDigest } from './pricing/screeningMenu.js'
import { attachProviderNotice, noticeFor } from './pricing/providerNotice.js'
import { matchesReference } from './pricing/references.js'
import { reportServices } from './reportServices.js'
import type { PatientLanguage } from './patientContext.js'
import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'

const languages:PatientLanguage[]=['zh','en','id','ms','pt']
const now=()=>new Date().toISOString()
const ref=(id:string,url:string,digest='a'.repeat(64))=>({id,url,digest,checkedAt:now(),summary:'',summaryEn:''})
const menu=()=>ref('btScreen',screeningMenu.url,menuDigest)
import {readRelmaNotice} from './pricing/relmaNotice.js'
const notice=()=>readRelmaNotice('themedicationcostisexpectedtodecreasetoapproximatelyRMB312,500,theadjustedpricewillapplytoinfusionsadministeredonorafterJanuary1,2027,andisalsoavailabletointernationalpatients.',now())!
const provider=(name:string,city:string)=>({name,city,profile:'',tech:'',mdt:'',fit:'',reason:'',volume:'',wait:'',fee:'',international:'',level:'',contacts:[],doctors:[]})
const approach=(country:string)=>({country,currency:'CNY',method:'',local:null,usd:null,days:null,wait:'',outcome:'',tech:'',experience:'',scores:[]})
function example(need:string,clinic=provider('北京清华长庚医院','北京')) {
  const pricing:Evidence={status:'matched',records:[],references:[menu()],missing:[],flags:[]}
  return {
    disease:need,need,aning:{
      team:{selection:'',roles:[],hospitals:[clinic],preparation:[],timeline:[]},
      world:{routes:[approach('中国'),approach('中国')],interpretation:[]},
      budget:{disease:need,standard:need,standardNote:'',alternative:'',alternativeNote:'',alternativeCny:null,
        score:80,schedule:{trips:[]},patientReminders:['A','B','C'],medical:[{item:need,note:'',cny:[800,1200]}]},
      pricing,
    }
  } as unknown as GeneratedReport
}

test('distinguish clinical casts, devices and replicas from estimates in all sections',()=>{
  const en=example('Dental implant')
  const b=en.aning.budget
  b.standard='Dental implant'
  b.alternativeNote='Imaging, models or other tests can cost extra.'
  b.costAdvice='Check the implant model and the 3D printed model. A model estimate is for planning.'
  patientWording(en,'en')
  assert.equal(b.alternativeNote,'Imaging, dental casts or other tests can cost extra.')
  assert.match(b.costAdvice,/implant type and the 3D printed replica/)
  assert.doesNotMatch(b.costAdvice,/\bmodels?\b/i)
  const zh=example('口腔种植')
  zh.aning.budget.alternativeNote='带上牙齿模型与影像。'
  patientWording(zh,'zh')
  assert.match(zh.aning.budget.alternativeNote,/带上牙模与影像/)
  b.alternativeNote='These are model estimates for one visit.'
  patientWording(en,'en')
  assert.equal(b.alternativeNote,'These are estimates for one visit.')
})

test('keep the explanation for the billed service when only a travel claim needs replacing',()=>{
  for(const [lang,title,reason] of [
    ['en','Revision arthroplasty','The cost of revision arthroplasty depends on the replacement parts and hospital stay.'],
    ['en','Fixed dental restoration','The price depends on whether the restoration needs a bone graft and how it is made.'],
    ['en','Radiotherapy','Radiotherapy costs vary with the technique and number of treatment sessions.'],
    ['zh','白内障摘除及人工晶状体植入','白内障摘除及人工晶状体植入的费用取决于晶体类型。'],
    ['zh','单侧人工髋关节置换','人工髋关节置换的费用主要看假体选择和住院安排。'],
  ] as const){
    const b=example(title).aning.budget
    b.standard=title
    b.message=reason+'\n'+(lang==='zh'?'保证在两天完成。':'The clinic guarantees a slot within 2 days.')
    assert.equal(recoverPurpose(b,lang,()=>false),reason)
    b.message='The price depends on whether braces could straighten your teeth without extractions.'
    if(lang==='en')assert.equal(recoverPurpose(b,lang,()=>false),undefined)
  }
})

test('hypothetical questions keep their uncertainty without exposing prompt annotations',()=>{
  const en=example('Review the available records')
  const b=en.aning.budget
  b.disease=en.disease='Liver cancer, sample text says stage II; this is not a diagnosis.'
  b.uncertainty='The subtype depends on pathology, not by the sample text.'
  b.medical[0].note='Includes review of a tissue sample and pathology report.'
  const original=en.need
  patientWording(en,'en')
  assert.equal(b.disease,'Liver cancer (for review)')
  assert.equal(en.disease,b.disease)
  assert.doesNotMatch(b.uncertainty,/sample text/)
  assert.match(b.uncertainty,/pathology/)
  assert.match(b.medical[0].note,/tissue sample/)
  assert.equal(en.need,original)
  b.disease='Lung cancer; type and stage still to be confirmed; input mentions stage II.'
  patientWording(en,'en')
  assert.equal(b.disease,'Lung cancer (details to be confirmed)')
  const zh=example('咨询方案')
  zh.aning.budget.uncertainty='用户输入中提到了术后复查，医生需要结合病理判断。'
  patientWording(zh,'zh')
  assert.equal(zh.aning.budget.uncertainty,'你提到术后复查，医生需要结合病理判断。')
})

test('hospital headings and text cannot promote a review status, single case or personnel list to a service',()=>{
  const ask=example('腰椎手术')
  const h=ask.aning.team.hospitals[0]
  Object.assign(h,{
    serviceLabel:'以院方公布为准',highlight:'证据较弱，仅作备选核实',
    profile:'甲、乙团队的联合治疗个案，非通用方案',reason:'所列案例不能代替医生评估',
    tech:'椎间孔镜案例经验',fit:'仅作孔镜案例参考',choiceSummary:'分院 · 适合先问孔镜案例与条件者',
  })
  alignProviders(ask,'zh')
  assert.equal(h.serviceLabel,undefined)
  assert.match(h.tech,/问.*是否开展椎间孔镜/)
  assert.equal(h.highlight,undefined)
  assert.doesNotMatch(h.choiceSummary??'',/评估下一步/)
  assert.doesNotMatch(JSON.stringify(h),/甲、乙|公布为准|证据较弱|个案|案例/)
  for(const label of ['以院方复核为准','已列服务','专科医生主任医师 · 关节外科','以医院核实为准']){
    h.serviceLabel=label
    alignProviders(ask,'zh')
    assert.equal(h.serviceLabel,undefined)
  }
  h.profile='接诊科室 · 甲某主任医师 · 本科研究方向'
  h.tech='技术'
  h.reason='专科'
  h.fit='复查'
  h.choiceSummary='推荐理由'
  h.serviceLabel='已列服务：脊柱外科'
  alignProviders(ask,'zh')
  assert.equal(h.serviceLabel,'脊柱外科')
  assert.doesNotMatch(h.profile,/主任医师|甲某/)
  assert.notEqual(h.choiceSummary,'推荐理由')
  assert.notEqual(h.tech,'技术')
  assert.notEqual(h.reason,'专科')
  assert.notEqual(h.fit,'复查')
})

test('an English hospital card uses concrete visit questions instead of directory placeholders',()=>{
  const inquiry=example('Lymphoma review',provider('Example clinic','Example City'))
  const h=inquiry.aning.team.hospitals[0]
  Object.assign(h,{serviceLabel:'Subject to hospital verification',highlight:'Limited evidence',
    profile:'Dr. Example, medical team',tech:'Reported combination treatment',
    mdt:'Service led by Dr. Specialist. Confirm the team.'})
  alignProviders(inquiry,'en')
  assert.equal(h.serviceLabel,undefined)
  assert.doesNotMatch(JSON.stringify(h),/Dr\.|verification|Limited evidence|Reported combination/i)
  assert.match(h.mdt,/ask which teams/)
  h.highlight='Planning the next step'
  h.choiceSummary=h.name+' · Planning the next step'
  h.serviceLabel='Listed services: Pathology review'
  alignProviders(inquiry,'en')
  assert.equal(h.serviceLabel,'Pathology review')
  assert.doesNotMatch(JSON.stringify(h),/Planning the next step/)
  Object.assign(h,{serviceLabel:'Hemology second opinion and assessment review',
    profile:"The listed doctor's research is not proof of your case fit",
    reason:'Confirm scope first and use if it meets your needs.',
    international:'International medical services available. Confirm scope.'})
  alignProviders(inquiry,'en')
  assert.equal(h.serviceLabel,'Haematology second opinion')
  assert.doesNotMatch(JSON.stringify(h),/listed doctor|Confirm scope|services available/i)
  h.reason='Matches your request for a consultation and HbA1c estimates'
  alignProviders(inquiry,'en')
  assert.equal(h.reason,'You can ask the team about a consultation and HbA1c estimates.')
})

test('general medicine is a meaningful starting point for unexplained symptoms, not for a different specialty',()=>{
  const cli=provider('Example outpatient clinic','Example city')
  cli.profile='General medicine for people with unexplained symptoms.'
  cli.fit='You want to discuss unexplained fatigue and the results you already have.'
  cli.reason='The doctor can review the pattern of fatigue alongside your medicines.'
  const fatigue=example('Fatigue of unknown cause',structuredClone(cli))
  alignProviders(fatigue,'en')
  assert.equal(fatigue.aning.team.hospitals[0].reason,cli.reason)
  const eye=example('Cataract',structuredClone(cli))
  alignProviders(eye,'en')
  assert.doesNotMatch(eye.aning.team.hospitals[0].reason,/fatigue/)
})

test('the screening menu supplies complete packages for an unqualified enquiry only',()=>{
  for(const lang of languages)for(const gender of ['male','female'] as const){
    const basicInfo={gender,visitPurpose:'premium_checkup',chiefComplaint:'',careNeedOther:''}
    const data={basicInfo,uploadedFiles:[],parsedFiles:[],locale:lang} as unknown as ReportSubmissionInput
    const tier=screenedPackages[gender==='female'?0:1]
    const draft=screeningSections(data,lang,[menu()])
    assert.ok(draft)
    const {budget:b,sites}=draft
    assert.notEqual(b.stay,b.course)
    for(const insurance of ['无保险/自费','Self-pay','Uninsured']){
      const selfPay=screeningSections({...data,basicInfo:{...data.basicInfo,insurance}},lang,[menu()])
      assert.deepEqual(selfPay?.budget.medical,b.medical)
    }
    assert.deepEqual(b.medical.map(x=>x.cny),[[tier.business.cny,tier.business.cny]])
    assert.deepEqual(b.alternativeCny,[tier.simple.cny,tier.simple.cny])
    assert.ok(b.medical[0].item===b.standard && b.standard!==b.alternative)
    if(lang!=='zh')assert.doesNotMatch(JSON.stringify([sites,b]),/\p{Script=Han}/u)
    const base=example('')
    Object.assign(base.aning.team,sites)
    Object.assign(base.aning.budget,b)
    base.aning.pricing!.screeningExample=gender
    const r=structuredClone(base)
    applyScreeningMenu(r,lang,'','',basicInfo)
    assert.equal(r.aning.pricing?.budgetBasis?.source,'btScreen')
    assert.equal(r.aning.budget.stay,b.stay)
    assert.equal(r.aning.budget.course,b.course)
    assert.deepEqual(r.aning.world.routes.map(x=>x.local),[b.medical[0].cny,b.alternativeCny])
    for(const reason of ['extra','wrongVariant','otherClinic','child','records','invalidTimestamp','changedItem','wrongUnit','digest','missing']){
      const x=structuredClone(base),a=x.aning,p={...basicInfo,dateOfBirth:'',hasRecords:false}
      if(reason==='extra')p.chiefComplaint='体检加基因检测'
      if(reason==='wrongVariant')Object.assign(p,{gender:gender==='female'?'male':'female'})
      if(reason==='child')p.dateOfBirth=new Date().getUTCFullYear()+'-01-01'
      if(reason==='records')p.hasRecords=true
      if(reason==='otherClinic')a.team.hospitals[0].name='Other clinic'
      if(reason==='invalidTimestamp')a.pricing!.references![0].checkedAt=new Date(Date.now()+21600001).toISOString()
      if(reason==='changedItem')a.budget.medical[0].item+=' + MRI'
      if(reason==='wrongUnit')a.budget.medical.push({...a.budget.medical[0]})
      if(reason==='digest')a.pricing!.references![0].digest='a'.repeat(64)
      if(reason==='missing')a.pricing!.references=[]
      applyScreeningMenu(x,lang,'',p.dateOfBirth,p)
      assert.ok(a.budget.medical.every(row=>!row.cny),reason)
      assert.ok(!a.budget.alternativeCny && a.world.routes.every(row=>!row.local && !row.usd),reason)
    }
    for(const patch of [{chiefComplaint:'指定其他医院'},{insurance:'social'},{careNeedOther:'other test'},
      {expectedTreatmentTime:'consult_only'},{gender:'other'},{dateOfBirth:new Date().getUTCFullYear()+'-01-01'}]){
      assert.equal(screeningSections({...data,basicInfo:{...data.basicInfo,...patch}} as ReportSubmissionInput,lang,[menu()]),undefined)
    }
    assert.equal(screeningSections(data,lang,[]),undefined)
    assert.equal(screeningSections(data,lang,[menu(),menu()]),undefined)
  }
})

test('match the actual screening menu, including coverage and expiry in each language',()=>{
  const queries=['基础体检，含血常规和心电图','Basic check-up with CBC and ECG',
    'Pemeriksaan kesehatan dasar, hitung darah dan EKG','Pemeriksaan kesihatan asas dan ECG',
    'Check-up básico com hemograma e ECG']
  for(const [i,lang] of languages.entries()){
    const request=queries[i],r=example(request),b=r.aning.budget
    assert.equal(matchesScreeningMenu(r,request),true,request)
    assert.equal(matchesScreeningMenu(r,request,new Date().getUTCFullYear()+'-01-01'),false)
    applyScreeningMenu(r,lang,request)
    assert.deepEqual(b.medical.map(x=>x.cny),[[266,266]])
    assert.deepEqual(b.screeningOffers?.map(x=>x.cny),screenedPackages.map(x=>x.business.cny))
    assert.equal(b.alternativeCny,null)
    const first=structuredClone(b)
    applyScreeningMenu(r,lang,request)
    assert.deepEqual(b,first)
    r.aning.pricing!.references![0].checkedAt=new Date(Date.now()-180*86400000).toISOString()
    applyScreeningMenu(r,lang,request)
    assert.deepEqual(b, first)
    r.aning.pricing!.references![0].checkedAt='invalid'
    applyScreeningMenu(r,lang,request)
    assert.equal(b.screeningOffers,undefined)
    assert.equal(b.medical[0].cny,null)
    assert.ok(r.aning.world.routes.every(row=>!row.usd&&!row.local))
  }
})
test('changing site, billing unit, population or purpose precludes an adult screening package',()=>{
  const r=example('基础体检')
  for(const request of ['在协和做基础体检','基础体检加胃镜','基础体检加心肌酶谱','基础体检加未列明的检查','孕期基础体检','基础体检只查血常规',
      'Child basic check-up','Basic checkup with an MRI','Routine health screening plus vitamin D','Routine health checkup in Shanghai',
      'Exame de rotina para criança','Check-up básico e endoscopia','Pemeriksaan kesehatan dasar dan USG tiroid',
      'Pemeriksaan kesihatan asas dengan ujian tiroid','Check-up básico com creatinina',
      'Pemeriksaan kesehatan dasar dan tambahan kalium','Pemeriksaan kesihatan asas dengan ujian alahan'])
    assert.equal(matchesScreeningMenu(r,request),false,request)
  applyScreeningMenu(r,'zh',r.need)
  r.aning.team.hospitals[0].name+='合作门诊'
  assert.equal(matchesScreeningMenu(r,r.need),false)
  applyScreeningMenu(r,'zh',r.need)
  assert.equal(r.aning.budget.medical[0].cny,null)
  const changed=example('基础体检')
  changed.aning.pricing!.references![0].digest='b'.repeat(64)
  applyScreeningMenu(changed,'zh',changed.need)
  assert.equal(changed.aning.budget.screeningOffers,undefined)
})

test('different anatomic sites do not share a vascular-surgery citation or referral',()=>{
  for(const query of ['食管胃底静脉曲张','食道静脉曲张','精索静脉曲张','Gastric varicose veins',
    'Varizes esofágicas','varises esofagus','vena varikos perut']){
    assert.equal(matchesReference('btVeinVisit',query),false,query)
    assert.notEqual(careDirection({standard:query,disease:query},'en'),'Vascular surgery')
  }
  for(const query of ['下肢静脉曲张','varicose veins in the legs','varizes nas pernas','varises kaki','vena varikos kaki'])
    assert.equal(matchesReference('btVeinVisit',query),true,query)
})


const question='Relapsed diffuse large B-cell lymphoma. What does one commercial CAR-T course with Carteyva cost?'
function cellReview(q=question,clinic=provider('Jiahui International Cancer Center','Shanghai')) {
  const r=example(q,clinic)
  r.aning.team.hospitals.unshift(provider('Separate hospital','Shanghai'))
  r.aning.budget.standard='Commercial CAR-T cell therapy course'
  r.aning.budget.medical=[
    {item:'CAR-T cell product',cny:null,note:''},
    {item:'Cell infusion',cny:[10,20],note:''}
  ]
  return r
}
test('hospital fee hints name optional services and keep the self-pay budget independent',()=>{
  for(const [lang,fee,extra] of [
    ['zh','常规方案价待询院方；短住、额外检查另计。','短住、额外检查'],
    ['en','Price on request. Additional tests are charged separately.','Additional tests'],
  ] as const){
    const r=example('follow-up consultation',provider('Outpatient centre','Beijing'))
    const h=r.aning.team.hospitals[0]
    h.fee=fee
    const before=structuredClone(r.aning.budget.medical)
    alignProviders(r,lang)
    assert.equal(h.fee,extra)
    assert.match(h.feeLabel!,/可能另收费|extra charges/i)
    assert.deepEqual(r.aning.budget.medical,before)
    h.fee=lang==='zh'?'诊查费待询院方。':'Quote pending.'
    alignProviders(r,lang)
    assert.doesNotMatch(h.fee,/待询|pending/i)
  }
})

test('a service source does not set a price or transfer a treatment to a research centre',()=>{
  const j=ref('shJiahui','https://www.jiahui.com/service/19')
  const t=ref('nkHeme','https://medical.nankai.edu.cn/2023/0406/c6621a508564/page.htm')
  const r=cellReview('lymphoma CAR-T options')
  const other=provider('Tianjin First Central Hospital','Tianjin')
  r.aning.team.hospitals.push(other)
  const h=r.aning.team.hospitals[1]
  const before=structuredClone(r.aning.budget.medical)
  assert.deepEqual(serviceRequests(r,'en'),['shJiahui','nkHeme'])
  for (const refs of [[j,j],[{...j,url:t.url}],[{...j,digest:''}],[{...j,checkedAt:'invalid'}]]) {
    attachProviderNotice(r,'en',refs)
    assert.equal(h.tech,'')
  }
  attachProviderNotice(r,'en',[j,t])
  assert.match(h.tech,/hospital care/)
  assert.match(other.profile,/study CAR-T/)
  assert.match(other.tech,/whether the hospital accepts/)
  assert.equal(h.fee,'')
  assert.equal(other.fee,'')
  assert.equal(r.aning.team.hospitals[0].profile,'')
  assert.deepEqual(r.aning.budget.medical,before)
  h.city='Beijing'
  assert.deepEqual(serviceRequests(r,'zh'),['nkHeme'])
  r.aning.budget.standard='Consultation'
  r.aning.budget.disease='Knee pain'
  assert.deepEqual(serviceRequests(r,'zh'),[])
})

test('a priced review of a partial treatment budget cannot be paired with an unrelated treatment overseas',()=>{
  for(const method of ['Salvage chemotherapy and transplant', 'Listed pre-treatment assessment']){
    const r=cellReview(), {budget:b,world:w}=r.aning
    b.alternative='Listed pre-treatment assessment'
    b.alternativeBasis='independent'
    b.alternativeCny=[500,900]
    b.alternativeNote='This covers only the assessment, not treatment.'
    b.medical.push({item:'Pathology review',note:'Existing slides',cny:[500,900]})
    w.routes[0].method=b.standard
    w.routes[1].method=b.alternative
    w.routes.push(
      {...approach('United States'),currency:'USD',method:b.standard,tech:'Cell therapy'},
      {...approach('United States'),currency:'USD',method,tech:method,local:[100,200],usd:[100,200]},
    )
    const before=structuredClone(b.medical)
    alignComparison(r,'en')
    assert.deepEqual(w.routes[3].local,method===b.alternative?[100,200]:null)
    assert.deepEqual(w.routes[3].usd,method===b.alternative?[100,200]:null)
    assert.deepEqual(b.medical,before)
    assert.deepEqual(b.alternativeCny,[500,900])
  }
})
test('a hospital drug notice cannot change a subtotal, treatment quote, alternative or any other clinic',()=>{
  for(const lang of languages){
    const r=cellReview(),a=r.aning
    const budget=structuredClone(a.budget),compared=structuredClone(a.world),other=structuredClone(a.team.hospitals[0])
    attachProviderNotice(r,lang,[notice()])
    const own=a.team.hospitals[1]
    assert.match(own.fee,/2027/)
    assert.ok(own.fee.replace(/\D/g,'').includes(String(notice().drugNotice!.cny)))
    assert.match(own.feeLabel!,/成人|adult|dewasa/i)
    assert.deepEqual(a.budget,budget)
    assert.deepEqual(a.world,compared)
    assert.deepEqual(a.team.hospitals[0],other)
    // A legacy amount can be revoked on read. Looking up the notice cannot
    // depend on that value, but a duplicate price must never be displayed.
    const old=cellReview()
    old.aning.budget.medical[0].cny=[1100000,1100000]
    assert.equal(noticeFor(old),'shRelmaIntl')
    attachProviderNotice(old,lang,[notice()])
    assert.equal(old.aning.team.hospitals[1].fee,'')
  }
})
test('an adult drug estimate requires the right subtype, recurrence, product, centre, date and current source',()=>{
  const young=new Date(Date.now()-10*365*86400000).toISOString().slice(0,10)
  assert.equal(noticeFor(cellReview(),{dateOfBirth:young}),undefined)
  assert.equal(noticeFor(cellReview(),{chiefComplaint:'Lymphoma, asking about CAR-T.'}),undefined)
  const otherClinic=cellReview(question,provider('Jiahui International Cancer Center','Beijing'))
  assert.equal(noticeFor(otherClinic),undefined)
  for(const q of ['DLBCL. CAR-T assessment only','Relapsed lymphoma, CAR-T','新诊断大B细胞淋巴瘤，想了解CAR-T',
     '12岁，复发大B细胞淋巴瘤，CAR-T治疗','Relapsed myeloma CAR-T',question+' Axi-cel only',
     question+' In Beijing only',question+' At another hospital',question+' for a child',question+' trial'])
    assert.equal(noticeFor(cellReview(q)),undefined,q)
  for(const n of [[],[{...notice(),url:'https://unrelated.example'}],
      [{...notice(),digest:'wrong'}],[{...notice(),checkedAt:'invalid'}],
      [{...notice(),checkedAt:'not a date'}],[{...notice(),checkedAt:'2999-01-01'}]]) {
    const r=cellReview()
    attachProviderNotice(r,'en',n)
    assert.equal(r.aning.team.hospitals[1].fee,'')
  }
})

test('a first-visit question survives removal of a bad travel or upload instruction',()=>{
  const drafts=[
    '来华可以先复核已有影像，判断是否需要手术。出发前必须做全套检查。',
    'A first specialist visit can clarify whether your existing records support an assessment. Send all records before you can travel.',
    'Konsultasi awal di Tiongkok dapat membantu menilai apakah operasi diperlukan. Anda harus melakukan semua pemeriksaan.',
    'Penilaian awal di China boleh membantu menentukan sama ada pembedahan diperlukan. Anda mesti menjalani ujian dahulu.',
    'Uma consulta na China pode ajudar a avaliar se a cirurgia é adequada. Deve realizar todos os exames antes da viagem.']
  for(const [i,lang] of languages.entries()){
    const {budget:b}=example('assessment').aning
    b.message=drafts[i]
    assert.equal(recoverPurpose(b,lang,()=>false),drafts[i].match(/^.*?[。.]/)?.[0],lang)
  }
})

test('choose care for the current question without promoting an orphaned transfer clause',()=>{
  const r=example('眼科初诊评估')
  const t=r.aning.team
  t.selection='须先做眼底检查；若已明确眼病，再换眼科专科医院。'
  alignProviders(r,'zh')
  assert.match(t.selection,/眼科/)
  assert.match(t.selection,/北京清华长庚医院/)
  assert.doesNotMatch(t.selection,/换|须先|转院|已明确/)
  const before=t.selection
  alignProviders(r,'zh')
  assert.equal(t.selection,before)
  t.selection='想先问眼科评估，可咨询本院。问不清就换另一家核实。'
  alignProviders(r,'zh')
  assert.doesNotMatch(t.selection,/另一家|核实/)
  const either='如果你想先讨论手术的必要性，先咨询甲医院。若你更关心康复安排，再咨询乙医院。'
  t.selection=either
  alignProviders(r,'zh')
  assert.equal(t.selection,'如果你想先讨论手术的必要性，可咨询甲医院。若你更关心康复安排，也可以咨询乙医院。')
  const joint=example('髋关节置换')
  joint.aning.team.selection='如有髋关节置换计划，可以先咨询骨科如何选择假体。'
  const useful=joint.aning.team.selection
  alignProviders(joint,'zh')
  assert.equal(joint.aning.team.selection,useful)
  const en=example('Breast cancer',provider('Example Clinic','Shanghai'))
  en.aning.team.selection='Submit full records before booking. If the first centre cannot help, switch to another hospital.'
  alignProviders(en,'en')
  assert.match(en.aning.team.selection,/Example Clinic/)
  assert.doesNotMatch(en.aning.team.selection,/switch|submit|full records|[\u4e00-\u9fff]/i)
})

test('compare local choices by the actual clinics in the report without prescribing a circuit',()=>{
  const r=example('鼻咽癌',provider('复旦大学附属肿瘤医院','上海'))
  const t=r.aning.team
  t.hospitals.push(provider('中山大学肿瘤防治中心','广州'))
  t.selection='先去上海，再到广州。若挂不上，再考虑北京。'
  alignProviders(r,'zh')
  assert.match(t.selection,/复旦大学附属肿瘤医院/)
  assert.match(t.selection,/中山大学肿瘤防治中心/)
  assert.match(t.selection,/分期/)
  assert.match(t.selection,/放疗/)
  assert.doesNotMatch(t.selection,/先去|再到|北京|挂不上/)
  const before=t.selection
  alignProviders(r,'zh')
  assert.equal(t.selection,before)
})

test('keep a specific cost question and drop unsupported country leadership and serial referrals',()=>{
  const r=example('鼻咽癌')
  const {world:w,team:t,budget:b}=r.aning
  b.standard='调强放疗'
  b.alternative='质子放疗'
  w.routes[0].method=b.standard
  w.routes[1].method=b.alternative
  const question='比较前先问两地的报价是否包含定位、计划和复查。'
  w.interpretation=[question,'中国费用通常最低，需先确认排期。','可以问医生如何保护周围组织？']
  alignComparison(r,'zh')
  assert.equal(w.interpretation[0],question)
  assert.doesNotMatch(w.interpretation.join(''),/最低/)
  t.selection='先选广州复核分期，再比较上海第二意见与北京粒子适用性。'
  alignProviders(r,'zh')
  assert.doesNotMatch(t.selection,/再比较上海|北京粒子/)
  t.selection='可以按照目前最想了解的放疗问题选院。'
  alignProviders(r,'zh')
  assert.equal(t.selection,'可以按照目前最想了解的放疗问题选院。')
  t.selection='Faça CBCT e decida sobre implantes.'
  alignProviders(r,'pt')
  assert.doesNotMatch(t.selection,/Faça CBCT/)
})


test('case headings retain qualifications, and no patient page explains the source of the calculation',()=>{
  const r=example('你自述鼻咽镜活检确诊非角化型鼻咽癌，尚未开始放化疗且分期未完成；需结合病理复核。')
  r.aning.budget.patientReminders=['估算依据：模型情景估算，已包括门诊。','复诊另约。','检查另计。']
  r.aning.team.upgradeIntro='本次初评还不能确定术式，也未取得医院报价，需面诊。'
  patientWording(r,'zh')
  assert.match(r.disease,/自述.*鼻咽癌.*分期未明/)
  assert.doesNotMatch(r.aning.budget.patientReminders.join(''),/模型|情景|估算依据/)
  assert.doesNotMatch(r.aning.team.upgradeIntro!,/也，|也。|，。/)
  const maybe=example('肺部结节；医生考虑需进一步检查，尚未确诊，不能排除其他情况，需复核影像。')
  patientWording(maybe,'zh')
  assert.match(maybe.disease,/待明确诊断/)
  const unclear=example('肿瘤（待确认）：患者自述，未确诊。')
  patientWording(unclear,'zh')
  assert.equal(unclear.disease,'肿瘤（待明确诊断）')
  const notStaged=example('肺癌（自述）；病理类型、分期与基因检测未提供。')
  patientWording(notStaged,'zh')
  assert.equal(notStaged.disease,'肺癌（自述，分期未明）')
  const english=example('Reported breast cancer; pathology type, receptor status, stage, and prior treatments have not been confirmed.')
  patientWording(english,'en')
  assert.equal(english.disease,'Reported breast cancer')
})

test('all languages offer distinct consultations without promises, and alternative specialty or emergency takes precedence',()=>{
  for(const lang of languages){
    const offers=reportServices(lang)
    assert.equal(offers.length,3)
    assert.equal(new Set(offers.map(p=>p.name)).size,3)
    assert.ok(offers.every(p=>!p.price && !!p.features.length))
    assert.doesNotMatch(JSON.stringify(offers),/VIP|保证|误差|专属通道|guarantee|[¥￥$]|within \d|model(?:o)? |模型/i)
    for(const status of ['mismatch','urgent'] as const) {
      const r=example('Check-up')
      const b=r.aning.budget
      if(status==='urgent')r.aning.alert='Red flag'
      else b.scoreBasis={version:4,status} as typeof b.scoreBasis
      assert.equal(applyTriageAdvice(r,lang),true)
      assert.equal(r.score,0)
      assert.equal(b.score,0)
      assert.ok(b.scoreBasis && 'status' in b.scoreBasis)
      assert.equal(b.scoreBasis.status,status)
      assert.doesNotMatch(b.message+' '+b.next,/升级|付款|upgrade|book a flight|pague|pagar|bayar/i)
    }
  }
})


test('a preparation suggestion cannot become a statement of ownership or an answer made of a billing title',()=>{
  for(const lang of ['zh','en'] as const){
    const zh=lang==='zh'
    const r=example(zh?'骨科第二意见门诊':'Orthopaedic second opinion consultation')
    const {team:t,budget:b}=r.aning
    const report=zh?'膝关节影像报告':'Knee imaging report'
    t.preparation=[{title:report,description:zh?'用来了解关节变化。':'Helps assess changes in the knee.'}]
    t.optional=zh?'您已持有血检结果和既往用药记录。':'You already have all the blood results and your treatment notes.'
    t.timeline=Array.from({length:4},()=>({title:'',description:'',time:''}))
    t.timeline[1].description=zh?'包含初诊，不包含复诊和手术。':'Your visit is covered, but treatment is not included.'
    t.background='';t.upgrade='';t.upgradeIntro='';t.teamOverview=''
    b.message=b.standard+(zh?'。':'.')+'\n'+(zh?'问清费用。':'Check the costs.')
    b.next='';b.uncertainty=''
    alignCarePlan(r,lang)
    assert(t.optional.includes(report))
    assert.doesNotMatch(t.optional,/血检|blood|already have|已持有/)
    t.optional=zh?'您已经提交了磁共振检查胶片。':'All lab results have arrived at the clinic.'
    alignCarePlan(r,lang)
    assert(t.optional.includes(report))
    assert.doesNotMatch(t.optional,/提交|arrived/)
    assert.doesNotMatch(t.timeline[1].description,/包含|covered|included/)
    assert(!b.message.startsWith(b.standard))
    alignCarePlan(r,lang,zh?'没有做过检查，想安排初诊':'I have not had any tests yet.')
    assert.doesNotMatch(t.optional,/检查|影像|化验|imaging|test|report/i)
    assert.match(t.optional,/症状|用药|symptoms|medicines/i)
  }
})

test('a test is an activity in the team and application hints must name relevant records',()=>{
  for(const lang of ['zh','en']as const) {
    const zh=lang==='zh'
    const r=example(zh?'放疗科初诊':'Radiation oncology consultation')
    const {team:t,budget:b}=r.aning
    const preserve=zh?'分期与基因检测':'Laboratory testing'
    const title=zh?'EB病毒检测':'EBV DNA'
    t.roles=[title,preserve].map(title=>({title,description:zh?'说明结果会怎样影响判断。':'Explain how the results could affect the next decision.'}))
    t.timeline=Array.from({length:4},()=>({title:'',description:'',time:''}))
    t.preparation=[{title:zh?'病理报告':'Pathology report',description:zh?'帮助确认诊断。':'Helps confirm the diagnosis.'}]
    t.optional='有则提供'
    t.background='需了解的个人情况'
    t.quoteNote=zh?'本次仅列服务范围，具体费用以医院受理后核算为准。':'This report only lists the service scope.'
    t.upgrade='';t.upgradeIntro='';t.teamOverview=''
    b.message='';b.next='';b.uncertainty=''
    alignCarePlan(r,lang)
    assert.equal(t.roles[0].title,zh?'EB病毒检测结果解读':'Review of EBV DNA results')
    assert.equal(t.roles[1].title,preserve)
    assert.match(t.optional,zh?/病理报告/:/Pathology report/)
    assert.doesNotMatch(t.background,/需了解的个人情况/)
    assert.doesNotMatch(t.quoteNote,/仅列服务范围|only lists the service scope/)
    t.optional=zh?'有则提供既往治疗记录。':'If available, send prior treatment records.'
    t.background=zh?'需了解的个人情况：你最想解决的问题。':'Your main question.'
    alignCarePlan(r,lang)
    patientWording(r,lang)
    assert.equal(t.optional,zh?'既往治疗记录。':'Prior treatment records.')
    assert.equal(t.background,zh?'你最想解决的问题。':'Your main question.')
  }
})

test('remove author-only instructions while keeping clinical limits and useful records',()=>{
  const cases=[
    ['备选按实际计价范围写：若需要加做检查，需另付费。','若需要加做检查，需另付费。'],
    ['Describe the alternative according to actual billing scope: No follow-up visits are included.','No follow-up visits are included.'],
    ['如有影像可提供，便于比较变化；未上传时不得声称已读取。','如有影像可提供，便于比较变化。'],
    ['单凭影像不能排除转移，不推断国籍收入。','单凭影像不能排除转移。'],
    ['The specialist reviews the scans. Keep reported symptoms separate from confirmed findings, and do not infer a stage from the information provided.','The specialist reviews the scans.'],
    ['Ask about the options. Do not infer a diagnosis from the input.','Ask about the options.'],
    ['Bring prior films if available. Do not claim to have read the upload.','Bring prior films if available.'],
    ['Traga o último laudo, se tiver; não inferimos nacionalidade, renda ou seguro.','Traga o último laudo, se tiver.'],
    ['Jika ada, bawa hasil rontgen; jangan menyimpulkan pendapatan pasien.','Jika ada, bawa hasil rontgen.'],
    ['Jika ada, bawa laporan; jangan membuat andaian tentang kewarganegaraan.','Jika ada, bawa laporan.']
  ]
  for(const [text,visible] of cases){
    assert.ok(editorial(text))
    assert.equal(withoutInstructions(text),visible)
    assert.equal(withoutInstructions(visible),visible)
  }
  for(const useful of ['未上传病历，骨量与植骨需求待检查后决定。','医生读取CBCT并评估骨量。','签证费用随国籍而变。','This alone does not rule out recurrence.','Do not stop medication on your own.']){
    assert.ok(!editorial(useful))
    assert.equal(withoutInstructions(useful),useful)
  }
  const r=example('乳腺癌；病理分型与TNM分期未提供，需先确认受体、淋巴结及远处转移。')
  const b=r.aning.budget
  b.patientReminders=['未取得国际患者价格时不能照搬公立普通门诊或医保价。','费用仅含一次初诊。','另做检查单独收费。']
  b.medical=[{item:'门诊',note:'',cny:[100,200]},{item:'手术材料',note:'',cny:[1000,4000]}]
  patientWording(r,'zh')
  assert.equal(r.disease,'乳腺癌（分期未明）')
  assert.match(b.patientReminders[0],/手术材料/)
  assert.equal(b.patientReminders[2],'另做检查单独收费。')
})


test('the subject of a visit comes from the request, not the cost of an assumed intervention',()=>{
  const r=example('乳腺癌，病理和分期未明确')
  const b=r.aning.budget
  b.standard='手术加放疗'
  const discussion=visitOpening(b,'radiation','乳腺专科','zh','刚确诊乳腺癌，想了解来华就诊。')
  assert.match(discussion.priority,/分期/)
  assert.doesNotMatch(discussion.priority,/放疗|必须/)
  const source='来华就诊可以请医生复核已有影像，讨论是否需要手术。必须先补齐资料。若出现呼吸困难，请先在当地急诊处理。'
  assert.equal(safetyAdvice(source,'zh'),'若出现呼吸困难，请先在当地急诊处理。')
  assert.equal(safetyAdvice('This is not an emergency.','en'),'')
  b.message=source
  assert.equal(recoverPurpose(b,'zh',()=>false),source.split('。')[0]+'。')
})

test('fees and service descriptions come from one domestic plan in every patient language',()=>{
  const rows: [PatientLanguage,string,string,string,string,string,string][]=[
    ['zh','中国','专科初诊','门诊诊查费','加做影像检查','含本次初诊和影像检查','在门诊做手术'],
    ['en','China','First visit','Office consultation fee','Additional imaging','Includes a visit and imaging','Open surgery'],
    ['pt','China','Primeira consulta','Consulta médica','Exames adicionais','Inclui consulta e exames de imagem','Cirurgia aberta'],
    ['id','Tiongkok','Konsultasi awal','Konsultasi dokter','Tes tambahan','Mencakup konsultasi dan pencitraan','Bedah terbuka'],
    ['ms','China','Konsultasi pertama','Caj konsultasi','Ujian tambahan','Termasuk konsultasi dan pengimejan','Pembedahan terbuka']
  ]
  for(const [lang,country,standard,item,alternative,note,conflict] of rows){
    const r=example(standard)
    const {budget:b,world:w}=r.aning
    Object.assign(b,{standard,standardNote:item,alternative,alternativeNote:note,
      medical:[{item,cny:[80,100],note:item}],alternativeCny:[360,500],schedule:{trips:[],reviewOnly:true}})
    for(const [i,row] of w.routes.entries()){
      Object.assign(row,{country,method:i?alternative:standard,local:i?b.alternativeCny:b.medical[0].cny,
        tech:conflict,wait:conflict,outcome:conflict,experience:conflict})
    }
    alignComparison(r,lang)
    assert.deepEqual(w.routes.map(x=>x.local),[[80,100],[360,500]])
    assert.equal(w.routes[0].tech,item,lang)
    assert.equal(w.routes[1].tech,note,lang)
    assert.ok(!JSON.stringify(w.routes).includes(conflict),lang)
    assert.notEqual(w.routes[0].outcome,w.routes[1].outcome)
    if(lang!=='zh')assert.doesNotMatch(JSON.stringify(w.routes),/\p{Script=Han}/u)
  }
})

test('a plan does not authorize delivery and a combined service is not a consultation alone',()=>{
  for(const [lang,country,method,note,wrong,check] of [
    ['en','China','Assessment plus provisional radiotherapy planning if a radiotherapy indication is confirmed',
      'Only applicable if the specialist recommends planning.','Surgery with reconstruction',/separate step/i],
    ['id','Tiongkok','Konsultasi kedua + radioterapi presisi','Mencakup konsultasi kedua, simulasi, perencanaan, dan fraksi radioterapi presisi.',
      'Bedah terbuka',/target/],
    ['ms','China','Penyahmampatan lumbar tanpa fusi','Termasuk pembedahan penyahmampatan dan susulan.',
      'Dekompresi dan fusi',/saraf/]
  ] as const) {
    const first=lang==='en'?'First visit':lang==='id'?'Konsultasi awal':'Konsultasi pertama'
    const r=example(first)
    const {budget:b,world:w}=r.aning
    w.routes[0].method=first
    b.alternative=method
    b.alternativeNote=note
    b.alternativeCny=[7500,11000]
    w.routes[0].country=country
    Object.assign(w.routes[1],{country,method,tech:wrong,outcome:wrong,local:b.alternativeCny})
    alignComparison(r,lang)
    assert.ok(!JSON.stringify(w.routes[1]).includes(wrong),lang)
    assert.match(w.routes[1].outcome,check,lang)
    assert.deepEqual(w.routes[1].local,b.alternativeCny)
  }
  assert.match(clinicalDetails('Penyahmampatan lumbar tanpa fusi','surgery','ms')!.outcome,/saraf/)
})

test('clinical comparisons explain the specified service, without delivering a course at a visit',()=>{
  for(const l of languages) {
    for (const m of ['质子放疗','重离子照射','IMRT','全髋关节置换','机器人辅助全膝关节置换','脊柱融合术','腰椎减压','CABG','CAR-T治疗','上颌All-on-6即刻负重']) {
      const info=clinicalDetails(m,'treatment',l)
      assert.ok(info?.outcome && info.tech,m)
      assert.notEqual(info.tech,info.outcome)
      assert.equal(/\p{Script=Han}/u.test(info.tech+info.outcome),l==='zh',m)
      assert.doesNotMatch(info.tech+info.outcome,/[¥$%]|保证|保证一次完成|guarantee|model|模型/i)
      const consult=clinicalDetails(m+'评估','consultation',l)
      if(consult)assert.notEqual(consult.tech,info.tech)
    }
  }
  for(const m of ['质子泵抑制剂','Proton pump inhibitor','人工晶体植入','置换术后复诊','Leukaemia','未决定治疗'])
    assert.equal(clinicalDetails(m,'treatment','zh'),undefined,m)
  assert.equal(clinicalDetails('牙科检查','consultation','zh'),undefined)
  assert.equal(impliesSingleTrip('牙冠和植入一次完成。'),true)
  assert.equal(impliesSingleTrip('能否一次完成要由医生评估。'),false)
  const r=example('鼻咽癌')
  const {world:w,budget:b}=r.aning
  b.standard='质子放疗完整疗程'
  b.alternative='重离子放疗完整疗程'
  w.routes[0].method=b.standard
  w.routes[1].method=b.alternative
  w.routes.push({...approach('新加坡'),currency:'SGD',method:'质子放疗完整疗程',tech:'粒子线；费用取决于选择。'},
    {...approach('新加坡'),currency:'SGD',method:'重离子放疗评估',tech:'需核实'})
  alignComparison(r,'zh')
  assert.match(w.routes[2].tech,/粒子束/)
  assert.match(w.routes[3].tech,/讨论/)
  assert.doesNotMatch(w.routes[3].tech,/释放能量|回输/)
})


const sgTable='Singapore General Hospital · Specialist Consultation Charges · Private Patient' +
  ' Non-Resident Consultation By: First Consultation Repeat Consultation' +
  ' Senior Consultant $288.78 $207.31 Consultant $252.23 $182.65 Associate Consultant / Registrar $221.62 $154.17' +
  ' Updated as of 1 Oct 2026 Note For private & non-residents, charges are inclusive of GST' +
  ' Emergency Department Attendance Fee'
test('non-resident specialist consultation requires all headers, grades, date and published rates',()=>{
  assert.ok(verifyComparisonSource('sgSpecialist',sgTable))
  for(const [before,after] of [
    ['First Consultation Repeat Consultation','Repeat Consultation First Consultation'],
    ['Non-Resident','Private Patient'],['$288.78','$207.31'],['$221.62','$299.62'],
    ['Updated as of 1 Oct 2026','Updated as of 1 Oct 2099'],
    ['inclusive of GST','excluding GST'],['inclusive of GST','inclusive of GST. Additional charge applies'],
  ]){
    assert.equal(verifyComparisonSource('sgSpecialist',sgTable.replace(before,after)),false,before)
  }
  assert.ok(verifyComparisonSource('sgHaematology','Singapore General Hospital. Lymphoma. Multiple Myeloma. Acute Leukemias.'))
  assert.equal(verifyComparisonSource('sgUrology','Singapore General Hospital. Lymphoma. Multiple Myeloma. Acute Leukemias.'),false)
})

const overseasSources=()=>['sgHaematology','sgSpecialist'].map(k=>{
  if(k==='sgSpecialist')return readVisitEvidence('sgSpecialist',sgTable,new Date().toISOString(),'a'.repeat(64))!
  const source=comparisonSources[k as keyof typeof comparisonSources]
  return {...ref(k,source.url),summary:source.zh}
})
function outpatientComparison(complaint:string,method:string){
  const r=example(complaint)
  const {budget:b,world:w}=r.aning
  b.standard=method
  b.medical[0].item=method
  w.routes.push({...approach('Singapore'),method,currency:'SGD'})
  return r
}
test('an overseas visit applies only to one named facility and channel, and can expire on reopen',()=>{
  const entries=[
    ['白血病','专科初诊'],['Lymphoma','First specialist visit'],['Leukemia','Konsultasi awal'],
    ['Limfoma','Lawatan pertama pakar'],['Linfoma','Primeira consulta'],
  ]
  for(const [i,l]of languages.entries()){
    const [diagnosis,method]=entries[i]
    const r=outpatientComparison(diagnosis,method)
    const before=structuredClone(r.aning.budget)
    assert.equal(comparisonClinic(r),'sgHaematology',l)
    const source=overseasSources()
    addComparisonVisit(r,l,source)
    const overseas=r.aning.world.routes[2]
    assert.deepEqual(overseas.local,reportedRate(source.find(row=>row.id==='sgSpecialist')),l)
    assert.equal(overseas.priceComparable,false)
    assert.ok(overseas.usd)
    assert.match(overseas.method,/新加坡中央医院|Singapore General Hospital/)
    assert.deepEqual(r.aning.budget,before)
    addComparisonVisit(r,l,source)
    assert.deepEqual(overseas.local,reportedRate(source.find(row=>row.id==='sgSpecialist')))
    addComparisonVisit(r,l,[])
    assert.equal(overseas.local,null)
    assert.equal(overseas.usd,null)
  }
  for(const [diagnosis,method] of [
    ['Lymphoma','First specialist visit and new tests'],['白血病','血液科门诊初诊加骨髓检查'],
    ['Lymphoma','Clinical trial eligibility assessment'],['Leukemia','First visit and slide review'],
    ['Leukemia','First consultation + MDT'],['Leukemia','First consultation at Mount Elizabeth'],
    ['Child with lymphoma','First specialist visit'],['Lymphoma and lung cancer','First specialist visit'],
    ['Gastric varices','First specialist visit'],['Lymphoma','First telehealth consultation'],
  ]){
    const r=outpatientComparison(diagnosis,method)
    addComparisonVisit(r,'en',overseasSources())
    assert.equal(r.aning.world.routes[2].local,null,diagnosis+' '+method)
  }
  const [department,price]=overseasSources()
  for(const wrong of [[department],[price],[department,{...price,checkedAt:'invalid'}],
    [department,{...price,url:'https://unrelated.example'}],[price,{...department,summary:'different service'}],
    [department,price,price]]){
    const r=outpatientComparison('Lymphoma','First specialist visit')
    addComparisonVisit(r,'en',wrong)
    assert.equal(r.aning.world.routes[2].local,null)
  }
})


import {paediatricRequest} from './pricing/serviceTopics.js'

test('age-limited consultations compare calendar dates in China and respect a younger patient in the request',()=>{
  const beforeMidnight=Date.parse('2026-12-29T15:59:59Z')
  assert.equal(paediatricRequest('2008-12-30','',beforeMidnight),true)
  assert.equal(paediatricRequest('2008-12-30','',beforeMidnight+1000),false)
  assert.equal(paediatricRequest('2008-12-29','',beforeMidnight),false)
  assert.equal(paediatricRequest('2007-02-29','',beforeMidnight),true)
  assert.equal(paediatricRequest('2006-03-01','',Date.parse('2024-02-29T12:00Z')),true)
  for(const s of ['儿童淋巴瘤','17 years old','13 anos','umur 10 tahun','usia 7 tahun']){
    assert.equal(paediatricRequest('1983-05-16',s,beforeMidnight),true,s)
  }
})


import {accessSources,clinicGuides,describeAccess,verifyAccess,type AccessId} from './pricing/clinicAccess.js'
const guides=(Object.keys(accessSources)as AccessId[]).map(id=>{
  const m=accessSources[id]
  return {...ref(id,m.url),summary:m.zh,summaryEn:m.en}
})
test('patient access instructions require a current first-party guide for that hospital and location',()=>{
  for(const id of Object.keys(accessSources)as AccessId[]){
    const expected=accessSources[id].verify
    const page=expected.join(' ')
    assert.ok(verifyAccess(id,page),id)
    assert.equal(verifyAccess(id,page+' 此页已失效'),false)
    for(const term of expected) assert.equal(verifyAccess(id,page.replace(term,'')),false,term)
  }
  const hospital='中山大学肿瘤防治中心'
  const r=example('鼻咽癌',provider(hospital,'深圳'))
  r.aning.team.hospitals.push({...r.aning.team.hospitals[0],name:hospital+'合作机构',city:'广州'})
  assert.deepEqual(clinicGuides(r),[])
  r.aning.team.hospitals[0].city='广州'
  assert.deepEqual(clinicGuides(r),['sysuVisit'])
  for(const bad of [[],[...guides,...guides],guides.map(v=>({...v,url:'https://example.com'})),
      guides.map(v=>({...v,checkedAt:new Date(Date.now()+7*3600000).toISOString()})),guides.map(v=>({...v,digest:''}))]){
    const copy=structuredClone(r)
    describeAccess(copy,'zh',bad)
    assert.deepEqual(copy,r)
  }
  for(const lang of languages){
    const copy=structuredClone(r)
    describeAccess(copy,lang,guides)
    const [one,two]=copy.aning.team.hospitals
    assert.ok(one.international&&one.wait)
    assert.equal(/\p{Script=Han}/u.test(one.international+one.wait),lang==='zh')
    assert.deepEqual(two,r.aning.team.hospitals[1])
    assert.deepEqual(copy.aning.budget,r.aning.budget)
    assert.deepEqual(copy.aning.world,r.aning.world)
    assert.deepEqual(copy.aning.pricing,r.aning.pricing)
  }
})
test('pathology instructions do not become a general admission requirement',()=>{
  for(const phrase of ['肺部结节的影像复诊','外院活检后病理复阅']){
    const r=example(phrase,provider('复旦大学附属肿瘤医院','上海'))
    describeAccess(r,'zh',guides)
    const h=r.aning.team.hospitals[0]
    assert.equal(h.mdt.startsWith('如需病理会诊'),phrase.includes('病理'))
    assert.ok(h.wait.includes('专病门诊'))
  }
  for(const [name,city,pattern] of [
    ['嘉会国际肿瘤中心','上海',/公众号/],
    ['北京协和医院','北京',/护照/],
    ["Peking University People's Hospital",'Beijing',/远程诊疗/],
    ['中国医学科学院肿瘤医院','北京',/合作医院发起/],
  ]as const){
    const r=example('门诊评估',provider(name,city))
    describeAccess(r,'zh',guides)
    const h=r.aning.team.hospitals[0]
    assert.match(h.international+h.mdt,pattern)
  }
})


import { departmental } from './pricing/departmentProfiles.js'
import { syncSiteSummary } from './billingNotes.js'

test('hospital class, patient access and specialty stay separate in all five languages',()=>{
  for (const l of languages){
    const r=example('脊柱复核',provider('天津市天津医院','天津'))
    const h=r.aning.team.hospitals[0]
    h.level='三级甲等骨科专科医院'
    alignProviders(r,l)
    assert.doesNotMatch(h.level,/骨科专科医院/)
    const original=structuredClone(r.aning.budget)
    describeAccess(r,l,guides)
    assert.match(h.level,/三甲综合医院|general hospital|Hospital geral|Rumah sakit umum|Hospital am/i)
    assert.match(h.wait,/河西|Hexi/)
    r.hospitals=[]
    syncSiteSummary(r)
    assert.equal(r.hospitals[0].waitTime,h.wait)
    assert.equal(r.hospitals[0].internationalPatients,h.international)
    assert.deepEqual(r.aning.budget,original)
    const other=example('脊柱复核',provider('天津市第一中心医院','天津'))
    describeAccess(other,l,guides)
    assert.doesNotMatch(other.aning.team.hospitals[0].wait,/河西|Hexi/)
    const mismatch=example('脊柱复核',provider('天津医院','上海'))
    assert.deepEqual(clinicGuides(mismatch),[])
  }
})

test('particle centre booking and age limits are local, conditional and do not change the treatment budget',()=>{
  for(const l of languages) {
    const r=example('儿童放疗评估',provider('上海市质子重离子医院','上海'))
    const initial=structuredClone(r.aning.budget)
    describeAccess(r,l,guides)
    const site=r.aning.team.hospitals[0]
    assert.match(site.fit,/14/)
    assert.ok(site.mdt && site.wait && site.reason && r.aning.team.selection)
    assert.equal(/\p{Script=Han}/u.test(site.fit+site.mdt+site.reason),l==='zh')
    assert.deepEqual(r.aning.budget,initial)
    const adult=example('Treatment review',provider('Shanghai Proton and Heavy Ion Center','Shanghai'))
    describeAccess(adult,l,guides,{dateOfBirth:'1980-06-01'})
    assert.ok(adult.aning.team.hospitals[0].mdt)
    assert.doesNotMatch(adult.aning.team.hospitals[0].fit,/14/)
  }
})
test('branch capabilities require the right site and are never used as a price',()=>{
  const refs=(['dzFumin','dzLuohu','dzOrtho']as const).map(id=>{
    const m=departmental[id]
    return {...ref(id,m.url),summary:m.zh,summaryEn:m.en}
  })
  for(const l of languages){
    for(const [scope,ids]of [
      ['穿颧种植',['dzFumin']],['牙周治疗',['dzFumin']],['正畸',['dzOrtho']],['全口种植',['dzLuohu','dzFumin']],
      ['不做种植，只了解拔牙',[]],['膝关节置换',[]],
    ]as const){
      const r=example(scope,provider('深圳鼎植口腔（鼎植医生集团）','深圳'))
      const before=structuredClone(r.aning.budget)
      const site=r.aning.team.hospitals[0]
      assert.deepEqual(clinicGuides(r),ids)
      describeAccess(r,l,refs)
      assert.equal(/罗湖|Luohu/.test(site.profile),ids.length>1)
      assert.equal(/福民|Fumin/.test(site.profile),ids.length>0)
      assert.equal(site.fee,'')
      assert.deepEqual(r.aning.budget,before)
    }
  }
})


import { criteriaVersion, offerDigest, linkedByHospital, internationalCourse, courseFields, hasCourseReceipt, type CourseOffer } from './pricing/internationalCart.js'
import { bindCourseEvidence, publishedCourse, retireWithdrawnCourse } from './pricing/publishedCourse.js'
import { SourceStore } from './pricing/refresh.js'
import { ensureCellProduct } from './pricing/stageBudget.js'
import { noticeRequests, requestedInternationalCourse, serviceRequests } from './pricing/providerNotice.js'
import { shanghaiCentre } from './pricing/centreIdentity.js'
import {validatePathway} from './pricing/internationalCart.js'
const centrePath=(key:'ball'|'dlbcl'|'myeloma')=>{
  const terms={
    ball:'Therapies here CNCT19 · Puzo-cel for adults with relapsed or refractory B-cell acute lymphoblastic leukemia.',
    dlbcl:'Therapies here Four CD19 CAR-T Confirmed relapsed or refractory large B-cell lymphoma, including DLBCL. At least two prior lines of systemic therapy.',
    myeloma:'Therapies here Equ-cel · Zevor-cel Confirmed relapsed or refractory multiple myeloma.',
  }
  const doc=terms[key]+
    ' SinoUnited offers CAR-T as an all-inclusive “2+21” package. The full breakdown, and pricing, lives on the Costs page as a single source of truth.'+
    "<a href=\"/costs\">See what's included</a>"
  return validatePathway(key,doc,now())!
}
const courseRecord=(increase=0)=>{
  const product:[number,number]=[981000+increase,1001000+increase]
  const admissions=480000+increase
  const courseOffer:CourseOffer={published:'2026-11',product,admissions,deposit:410000,
    total:[product[0]+admissions,product[1]+admissions],journey:true,eligibility:criteriaVersion,pathways:[centrePath('ball'),centrePath('myeloma'),centrePath('dlbcl')],reviewDays:[2,4]}
  return {...ref('shSinoCourse',internationalCourse.url,offerDigest(courseOffer)),courseOffer,
    summary:internationalCourse.zh,summaryEn:internationalCourse.en}
}
test('an explicitly priced package must reconcile both endpoints and match the same scope',()=>{
  const sample='RMB1,320,000to1,340,000A-RMB920,000to940,000B-RMB400,000C-RMB1,320,000to1,340,000PricesasofNovember2026.D-RMB350,000'
  const parse=(s:string)=>courseFields(s,now(),false)
  const first=parse(sample)
  assert.ok(first)
  assert.deepEqual(first.offer.total,[1320000,1340000])
  const change=sample.replaceAll('1,320,000','1,330,000').replace('920,000','930,000')
  assert.equal(parse(change)?.scope,first.scope)
  assert.deepEqual(parse(change)?.offer.product,[930000,940000])
  assert.notEqual(parse(sample.replace('B-','B-excludes-'))?.scope,first.scope)
  for(const bad of [sample.replace('1,320,000','1,330,000'),sample.replace('940,000','930,000'),
    sample.replace('400,000','410,000'),sample.replace('350,000','1,400,000'),
    sample.replace('RMB400,000',''),sample.replace('November','Initial'),
    sample.replace('2026','2021'),sample.replace('2026','2099'),sample+'RMB450,000'])assert.equal(parse(bad),undefined)
})
const oldName='上海 SinoUnited 国际 CAR-T 中心'
test('a complete provider receipt supplies both sections and never discounts a partial or substituted bill', async t=>{
  const prior=process.env.REPORT_PRICE_LOOKUP
  process.env.REPORT_PRICE_LOOKUP='true'
  t.after(()=>{if(prior===undefined)delete process.env.REPORT_PRICE_LOOKUP;else process.env.REPORT_PRICE_LOOKUP=prior})
  const get=t.mock.method(SourceStore.prototype,'get',async(id:string)=>id==='shSinoCourse'?courseRecord():null)
  for(const [lang,q] of [
    ['zh','多发性骨髓瘤三线治疗后复发，用过蛋白酶体抑制剂及免疫调节剂。来上海曜影医院做CAR-T，从采集到住院观察一共要多少治疗费？'],
    ['en','Relapsed multiple myeloma after three prior lines including a proteasome inhibitor and an immunomodulatory drug. How much is CAR-T at SinoUnited including the hospital stays?'],
    ['en','My B-ALL has relapsed after two lines of therapy. What does a full CAR-T course cost at Shanghai SinoUnited Hospital?'],
  ] as const) {
    const result=await publishedCourse(q,lang)
    assert.ok(result)
    const {budget:b,courseReference:ref,sites}=result
    const e:Evidence={status:'no_match',flags:[],records:[],missing:[]}
    bindCourseEvidence(e,ref)
    assert.equal(hasCourseReceipt(b,e,lang),true)
    const sample=cellReview(q)
    const details=sample.aning
    Object.assign(details.budget,structuredClone(b))
    Object.assign(details.team,structuredClone(sites))
    details.pricing=structuredClone(e)
    for(const row of details.world.routes){row.local=null;row.usd=null}
    alignComparison(sample,lang)
    assert.equal(details.budget.singlePlan,true,'the free pre-travel check is not a second therapy')
    retireWithdrawnCourse(details,[ref])
    assert.deepEqual(details.budget.medical.map(r=>r.cny),b.medical.map(r=>r.cny))
    retireWithdrawnCourse(details,[])
    assert.ok(details.budget.medical.every(r=>r.cny===null))
    assert.ok(details.world.routes.every(r=>!r.local&&!r.usd))
    assert.equal(details.pricing.budgetBasis?.kind,'partial')
    assert.equal(shanghaiCentre(sites.hospitals[0]),true)
    assert.equal(b.medical.length,2)
    assert.equal(b.alternativeCny,null)
    assert.deepEqual(b.medical.map(r=>r.cny),[ref.courseOffer!.product,[ref.courseOffer!.admissions,ref.courseOffer!.admissions]])
    const valid=()=>structuredClone({b,e})
    for(const breakQuote of [
      ({b})=>b.standard='Other facility',
      ({b})=>b.medical.pop(),
      ({b})=>b.medical.push({...b.medical[0]}),
      ({b})=>b.medical[0].item='Other product',
      ({b})=>b.medical[1].billing='included',
      ({b})=>b.medical[0].cny![0]--,
      ({b})=>b.medical[1].cny![1]++,
      ({e})=>e.references![0].courseOffer!.total[1]++,
      ({e})=>e.references![0].url='https://unrelated.invalid/',
      ({e})=>e.references!.push(courseRecord()),
      ({e})=>e.budgetBasis!.source='other',
      ({e})=>e.budgetBasis!.digest='0'.repeat(64),
    ] as Array<(v:ReturnType<typeof valid>)=>unknown>){
      const altered=valid()
      breakQuote(altered)
      assert.equal(hasCourseReceipt(altered.b,altered.e,lang),false)
    }
  }
  for(const p of [
    '复发多发性骨髓瘤，我想去其他医院做 CAR-T 预算多少？',
    '小孩B-ALL复发，CAR-T价格？',
    '多发性骨髓瘤目前未复发，CAR-T费用？',
    '淋巴瘤复发了，只问 CAR-T 的制剂怎么收费？',
    'Relapsed multiple myeloma. I do not want CAR-T. What is the cost of a transplant?',
    'Relapsed T-cell lymphoma. How much is CAR-T in China?',

    'Relapsed B-ALL. How much for follow-up after CAR-T treatment?',
    'Relapsed mantle cell lymphoma. What does a single dose of the CAR-T product cost?',
    'Refractory multiple myeloma. How much for CAR-T at a Beijing hospital?',
  ]){
    assert.equal(requestedInternationalCourse(p),undefined,p)
    assert.equal(await publishedCourse(p,'en'),undefined)
  }
  assert.equal(get.mock.callCount(),3)
})
test('an unverified bundle cannot become a subtotal excluding a mandatory drug',()=>{
  for(const [locale,standard,item,separate]of [
    ['zh','CAR-T细胞治疗','CAR-T 整包（含采集、回输与住院）','回输与住院服务费，不含制剂'],
    ['en','CAR-T therapy','CAR-T package with collection and infusion','Hospital stay and infusion, excluding the cell product'],
  ] as const){
    const bill={standard,medical:[{item,note:item,cny:[130,160] as [number,number]},{item:separate,note:separate,cny:[12,13] as [number,number]}]}
    assert.equal(ensureCellProduct(bill,locale),true)
    assert.deepEqual(bill.medical.map(r=>r.cny),[null,[12,13]])
    const before=structuredClone(bill)
    ensureCellProduct(bill,locale)
    assert.deepEqual(bill,before)
  }
})
const newName='上海曜影医院'
test('a separate centre domain requires an actual link on its hospital website',()=>{
  const tag='<a href="https://cartcelltherapychina.com/"><b>SinoUnited Health’s CAR-T Cell Therapy Center</b></a>'
  assert.equal(linkedByHospital(tag),true)
  for(const fake of ['<!--'+tag+'-->','<script>'+tag+'</script>',tag.replace('href','data-href'),
      tag.replace('https:','http:'),tag.replace('.com/', '.com.example/'),tag.replace('SinoUnited','Unrelated')])
    assert.equal(linkedByHospital(fake),false)
})
test('localize verified facility aliases without changing the intake, identities, references or another branch',()=>{
  const r=cellReview('想了解上海 SinoUnited 国际 CAR-T 中心',provider(oldName,'上海'))
  const {team}=r.aning
  team.selection='先问SinoUnited。想看流程选上海SinoUnited。'
  r.aning.team.hospitals[1].choiceSummary=oldName+' · 确认病理分型'
  const pricing=structuredClone(r.aning.pricing)
  const need=r.need
  patientWording(r,'zh')
  assert.equal(r.need,need)
  assert.deepEqual(r.aning.pricing,pricing)
  assert.equal(team.hospitals[1].name,newName)
  assert.equal(team.selection,'先问曜影医疗。想看流程选上海曜影医院。')
  assert.doesNotMatch(JSON.stringify(team),/SinoUnited/)
  assert.ok(shanghaiCentre(team.hospitals[1]))
  for(const h of [provider(oldName,'杭州'),provider('曜影医疗杭州门诊部','上海'),provider('SinoUnited','Shanghai')]){
    assert.ok(!shanghaiCentre(h))
  }
})
test('only a matching provider can present a separate, conditional course, using current source amounts',()=>{
  for(const [lang,name,city,q] of [
    ['en','Shanghai SinoUnited International CAR-T Center','Shanghai','Relapsed B-ALL. What does a CAR-T course including hospital charges cost?'],
    ['zh',oldName,'上海','B细胞急性淋巴细胞白血病复发，想了解 CAR-T 疗程费用。'],
  ] as const){
    const r=cellReview(q,provider(name,city)),a=r.aning
    const h=a.team.hospitals[1]
    assert.deepEqual(clinicGuides(r),['sinoCenter'])
    assert.ok(noticeRequests(r).includes('shSinoCourse'))
    patientWording(r,lang)
    const before=structuredClone(a)
    for(const m of [courseRecord(),courseRecord(10300)]){
      attachProviderNotice(r,lang,[m])
      describeAccess(r,lang,guides)
      const unit=(n:number)=>String(lang==='zh'?n/10000:n)
      const norm=(s:string)=>s.replace(/,/g,'')
      for(const v of m.courseOffer.total)assert.ok(norm(h.fee).includes(unit(v)))
      for(const v of [...m.courseOffer.product,m.courseOffer.admissions])assert.ok(norm(h.tech).includes(unit(v)))
      assert.match(h.tech,/桥接治疗.*额外住院.*另计|Bridging therapy.*extra days.*separate/i)
      assert.match(h.wait,/3.+4/)
      assert.doesNotMatch(h.tech+h.fee,/相加|重叠|overlap|do not add/i)
      assert.ok(h.international.length>30)
      assert.deepEqual(a.budget,before.budget)
      assert.deepEqual(a.world,before.world)
      assert.deepEqual(a.team.hospitals[0],before.team.hospitals[0])
      const after=structuredClone(r)
      attachProviderNotice(r,lang,[m])
      describeAccess(r,lang,guides)
      assert.deepEqual(r,after)
    }
  }
})
test('neither an untyped lymphoma nor a different centre can inherit a course price',()=>{
  const q='B细胞急性淋巴细胞白血病复发后能做CAR-T吗？一个疗程要多少钱？'
  const report=()=>cellReview(q,provider(newName,'上海'))
  const m=courseRecord()
  for(const refs of [[],[notice()],[m,m],[{...m,url:'https://other.example'}],[{...m,digest:'b'.repeat(64)}],
    [{...m,courseOffer:undefined}],[{...m,courseOffer:{...m.courseOffer,deposit:m.courseOffer.deposit+1}}],
    [{...m,courseOffer:{...m.courseOffer,journey:false}}],[{...m,courseOffer:{...m.courseOffer,eligibility:undefined}}],
    [{...m,checkedAt:new Date(Date.now()+21600001).toISOString()}],[{...m,summary:'new conditions'}]]){
    const r=report()
    attachProviderNotice(r,'zh',refs)
    assert.equal(r.aning.team.hospitals[1].fee,'')
  }
  for(const p of ['复发淋巴瘤 CAR-T 多少钱', 'Relapsed lymphoma. How much is a full CAR-T course?',
    ...['只问药费','儿童','仅评估','嘉会','试验组','协和','不考虑上海','T细胞淋巴瘤','外地医院','只问2025年费用'].map(s=>q+s)]){
    const r=cellReview(p,provider(newName,'上海'))
    attachProviderNotice(r,'zh',[m])
    assert.equal(r.aning.team.hospitals[1].fee,'',p)
  }
  for(const c of [provider(newName,'杭州'),provider('天津市第一中心医院','天津'),provider('上海曜影医院分院','上海')]){
    const r=cellReview(q,c)
    const before=structuredClone(r.aning)
    attachProviderNotice(r,'zh',[m])
    assert.deepEqual(r.aning,before)
  }
})

test('hospital and booking fields answer a service question instead of copying the pending status of a draft',()=>{
  for(const lang of ['zh','en'] as const) {
    const zh=lang==='zh'
    const clinic=zh?provider('北京清华长庚医院','北京'):provider('Example Clinic','Beijing')
    const r=example(zh?'膝关节专科初诊':'Initial knee consultation',clinic)
    const pending=zh?'接诊与翻译服务待院方确认。':'Intake and interpreting need hospital confirmation.'
    clinic.international=pending
    clinic.mdt=zh?'术前会诊需向院方核实':'Preoperative care pending hospital confirmation'
    clinic.tech=zh?'机器人辅助关节手术以院方为准':'Robotic surgery is subject to hospital confirmation.'
    const w=r.aning.world
    w.routes[0].country=zh?'中国':'China'
    w.routes[1].country=zh?'日本':'Japan'
    w.routes.forEach(row=>{
      row.method=r.aning.budget.standard
      row.wait=zh?'初诊排期需院方确认。':'First visit date needs confirmation.'
    })
    alignComparison(r,lang)
    alignProviders(r,lang)
    const h=r.aning.team.hospitals[0]
    for(const t of [h.tech,h.international,h.mdt,...w.routes.map(row=>row.wait)]) {
      assert(t?.trim())
      assert.doesNotMatch(t,/待院方|向院方核实|需院方确认|以院方为准|confirmation/i)
    }
    assert.match(h.international,zh?/翻译|口译/:/interpret|translat/i)
    assert.match(h.mdt,zh?/科室|专科/:/special|department/i)
  }
})

test('a price reminder keeps the reason the cost varies and drops whole editorial clauses only',()=>{
  const before='费用取决于材料选择、住院天数和是否包含复查'
  for(const suffix of [
    '未取得医院报价前仅作情景预算。','本报告未取得医院报价。','本初评未取得医院报价','本评估不提供报价。','本次不提供报价。',
    '目前只有情景预算，不是正式报价。','当前金额只作情景预算，不是报价。',
    '未做检查前，任何金额都只能算情景假设。','本报告。','目前只有。','当前金额只作。',
  ]) {
    const r=example('单侧关节置换')
    r.aning.team.quoteNote=before+'；'+suffix
    patientWording(r,'zh')
    const result=r.aning.team.quoteNote
    assert.ok(result===before || result===before+'。' || result===before+'；检查结果和诊断明确后，可以再核对治疗预算。',result)
    patientWording(r,'zh')
    assert.equal(r.aning.team.quoteNote,result)
  }
  const intro=example('门诊')
  intro.aning.team.quoteNote='以下为自费情景假设，非正式报价，最终以检查和院方确认为准。'
  for(let n=0;n<2;n++){
    patientWording(intro,'zh')
    assert.equal(intro.aning.team.quoteNote,'最终以检查和院方确认为准。')
  }
  for (const keep of [
    '回院复查要另算。\n如果有报价，可发来核对。',
    '本次已取得医院书面报价。材料费为 8,500 元，术后治疗另计。',
    '如果没有收到医院报价，请先联系国际门诊。延长住院需另收费。',
    '医生目前只有一份病理报告，还需要了解上次治疗的时间。',
    '若材料已经包含在医院报价中，请保留费用清单。',
  ]){
    const r=example('就诊预算')
    r.aning.team.quoteNote=keep
    patientWording(r,'zh')
    assert.equal(r.aning.team.quoteNote,keep)
  }
})

test('service headings and quoted titles stay in sync when an obsolete qualification disappears',()=>{
  const r=example('放疗')
  const name='普通部常规放疗，自费模型估算，非正式报价。'
  r.aning.budget.standard=name
  r.aning.world.routes[0].method=name
  r.aning.world.interpretation=['按“'+name+'”估算，费用取决于照射次数。']
  patientWording(r,'zh')
  const once=structuredClone(r.aning.world)
  assert.equal(r.aning.budget.standard,'普通部常规放疗（自费）')
  assert.equal(once.routes[0].method,r.aning.budget.standard)
  assert.equal(once.interpretation[0],'按“普通部常规放疗（自费）”估算，费用取决于照射次数。')
  patientWording(r,'zh')
  assert.deepEqual(r.aning.world,once)
})

test('the estimate stays separate from the medical decision and retains exclusions in either language',()=>{
  const r=example('放疗')
  r.aning.budget.patientReminders=['以上为模型情景估算，不是医院正式报价，也不能当作个人治疗方案。','住院天数会影响费用。','另计药费。']
  patientWording(r,'zh')
  assert.match(r.aning.budget.patientReminders[0],/^这份预算不能代替医生为你制定的治疗方案。$/)
  const en=example('Assessment')
  en.aning.budget.uncertainty='The estimate depends on your records, not a quote. Tests cost extra.'
  en.aning.team.quoteNote='If you have not received a written quote, ask the hospital whether it includes 2 visits.'
  patientWording(en,'en')
  assert.equal(en.aning.budget.uncertainty,'The estimate depends on your records. Tests cost extra.')
  assert.equal(en.aning.team.quoteNote,'If you have not received a written quote, ask the hospital whether it includes 2 visits.')
})

test('a research lead or unconfirmed service cannot become the reason for choosing a provider',()=>{
  for (const [locale,indication,tech,reason] of [
    ['zh','淋巴瘤','需核实细胞治疗临床可及与入组','有细胞治疗方向专家线索，但资质与报价需核实。'],
    ['zh','鼻咽癌','需核实粒子治疗可及性','有公开报道，但接诊资质仍需核实'],
    ['zh','种植牙','需核实是否开展种植及即刻负重修复','研究线索'],
    ['en','Relapsed lymphoma','Availability needs verification','Expert lead. Credentials and fees still need verification.'],
  ] as const) {
    const site={...provider('Example','City'),reason,tech,profile:indication}
    const r=example(indication,site)
    alignProviders(r,locale)
    const {reason:why,tech:focus}=site
    assert.ok(why && focus)
    assert.doesNotMatch(why+' '+focus,/核实|线索|expert lead|verification/i)
    if(locale==='zh')assert.match(focus,/能否|是否/)
    alignProviders(r,locale)
    assert.equal(site.reason,why)
    assert.equal(site.tech,focus)
  }
})

test('the two named interventions are not presented as assessment versus treatment',()=>{
  for(const [lang,standard,alternative,stale,detail] of [
    ['zh','关节置换','机器人辅助关节置换','仅评估只做影像复核；治疗含手术和住院。','设备费用取决于医院。'],
    ['zh','固定修复','种植覆盖义齿','评估情景只做影像复核；治疗情景含手术和住院。','可以了解日常清洁的差别。'],
    ['en','Cataract surgery','Laser-assisted cataract surgery','The key difference is that the assessment-only option stops at review, while the treatment option assumes surgery.','Ask whether the estimate includes the lens.']
  ] as const)for (const rest of ['',detail]){
    const r=example(standard), b=r.aning.budget
    b.alternative=alternative
    b.alternativeDescription=detail
    b.planComparison=stale+rest
    const before=structuredClone(b.medical)
    alignComparison(r,lang)
    patientWording(r,lang)
    assert.equal(b.planComparison,rest || undefined)
    assert.equal(b.singlePlan,false)
    assert.equal(b.alternativeDescription,detail)
    assert.deepEqual(b.medical,before)
  }
  const r=example('单侧髋关节置换'), b=r.aning.budget
  b.alternative='门诊初诊评估'
  b.planComparison='评估只做影像复核；治疗含手术和住院。'
  alignComparison(r,'zh')
  patientWording(r,'zh')
  assert.equal(b.planComparison,'评估只做影像复核；治疗含手术和住院。')
  b.alternative='微创手术'
  b.planComparison='评估只在医生确认需要手术时安排。'
  alignComparison(r,'zh')
  patientWording(r,'zh')
  assert.equal(b.planComparison,'评估只在医生确认需要手术时安排。')
})
test('a deferred decision is not a second service, unlike a conditional named procedure',()=>{
  for(const [lang,title,deferral,option] of [
    ['zh','初诊评估','评估后定治疗预算','评估后复查影像'],
    ['zh','种植牙','评估后再决定修复方式','评估后再决定是否植骨'],
    ['en','Treatment','Decide on treatment after assessment','Consider radiation after assessment'],
    ['en','Initial consultation','Decide on treatment plan after assessment','Repeat MRI after assessment']
  ] as const){
    const r=example(title), b=r.aning.budget
    b.alternative=deferral
    alignComparison(r,lang)
    assert.equal(b.singlePlan,true)
    b.alternative=option
    alignComparison(r,lang)
    assert.equal(b.singlePlan,false)
  }
})

test('a comparison with a subtotal names its missing service and distinguishes assessment from therapy', () => {
  for(const [lang,standard,missing,extra,expected,ask] of [
    ['zh','常规调强放疗','全程照射','治疗前评估项目',/相同|照射次数/,/到院后/],
    ['en','IMRT course','IMRT delivery','Pre-treatment assessment',/radiation sessions/,/before you travel/],
    ['zh','肺癌手术及药物治疗','术后药物治疗','术前检查与评估',/剂量和周期数/,/到院后/],
    ['en','Lung cancer surgery and medications','Adjuvant drug treatment','Preoperative assessment',/dose and number of cycles/,/before you travel/],
  ] as const){
    const r=example(standard),a=r.aning
    a.budget.alternative=extra
    a.budget.medical.push({item:missing,cny:null,note:''})
    const original=structuredClone(a.budget.medical)
    alignComparison(r,lang)
    const [one,,three]=a.world.interpretation
    assert.ok(one.includes(missing),one)
    assert.match(one,expected)
    assert.match(three,ask)
    assert.deepEqual(a.budget.medical,original)
  }
})

test('normalisation preserves the referral and leaves a distinct clinical focus on the final card',()=>{
  for(const [lang,topic,reason] of [
    ['en','Lumbar fusion surgery','Discuss the surgical approach with the spine team.'],
    ['zh','髋关节置换术','这里可咨询关节手术的适用条件。'],
  ] as const){
    const r=example(topic),h=r.aning.team.hospitals[0]
    r.aning.budget.standard=topic
    h.tech=h.reason=reason
    patientWording(r,lang)
    assert.equal(h.reason,reason)
    assert.notEqual(h.tech,h.reason)
    const preserved=h.tech
    patientWording(r,lang)
    assert.equal(h.tech,preserved)
  }
})

test('generic department and reason labels use a known care focus, but a real sub-specialty keeps its identity',()=>{
  for(const [lang,topic,label,reason,expected] of [
    ['zh','淋巴瘤','专科门诊','专科服务','血液科'],
    ['en','Lymphoma','Specialty clinic','Specialty service','Haematology'],
    ['en','Lymphoma','Specialist Outpatient Clinic','Specialist care','Haematology'],
    ['en','Lung cancer','Specialty clinic','Specialty care','Thoracic oncology'],
  ] as const){
    const r=example(topic),h=r.aning.team.hospitals[0]
    h.doctors=[{department:label,role:label,duty:label,why:label}]
    h.reason=reason
    alignProviders(r,lang)
    assert.equal(h.doctors[0].department,expected)
    assert.notEqual(h.reason,reason)
    h.doctors[0].department=lang==='zh'?'血液肿瘤二科':'Lymphoma clinic'
    if(topic==='Lymphoma'||lang==='zh'){
      alignProviders(r,lang)
      assert.equal(h.doctors[0].department,lang==='zh'?'血液肿瘤二科':'Lymphoma clinic')
    }
  }
})

test('Programme references require the requested disease at the publishing hospital and can never fill a clinic bill',()=>{
  const matched=courseRecord()
  const variants=['My DLBCL relapsed after two prior lines. How much for a complete CAR-T course?',
    '滤泡性淋巴瘤转化为弥漫大B细胞淋巴瘤，经两线全身治疗后复发。想咨询CAR-T全程费用。']
  for(const q of variants){
    const lang=/DLBCL/.test(q)?'en':'zh'
    const r=cellReview(q,provider(newName,'上海'))
    const h=r.aning.team.hospitals[1]
    const before=structuredClone(r.aning.budget.medical)
    for(const paths of [[centrePath('ball')],[],[centrePath('myeloma')],
      [centrePath('dlbcl'),centrePath('dlbcl')],[{...centrePath('dlbcl'),url:centrePath('ball').url}]]){
      const offer={...matched.courseOffer,pathways:paths}
      const alternative={...matched,courseOffer:offer,digest:offerDigest(offer)}
      attachProviderNotice(r,lang,[alternative])
      assert.equal(h.fee,'')
    }
    attachProviderNotice(r,lang,[matched])
    // A pre-revision programme with no matched product is not a current
    // lymphoma budget, even if the centre recognises the disease.
    assert.equal(h.fee,'')
    assert.ok(!noticeRequests(r).includes('shRelmaIntl'))
    assert.ok(noticeRequests(cellReview(q.replace('CAR-T','Carteyva CAR-T'),provider(newName,'上海'))).includes('shRelmaIntl'))
    assert.deepEqual(r.aning.budget.medical,before)
    attachProviderNotice(r,lang,[])
    assert.equal(h.fee,'')
  }
  for(const q of [
    'My lymphoma came back. What are the CAR-T costs and when can I return home?',
    '复发淋巴瘤，医生还不能确定是否为弥漫大B细胞淋巴瘤，两线治疗后能做CAR-T吗？整个疗程预算？',
    'Relapsed lymphoma. DLBCL is unconfirmed after two lines. Can we budget for the full CAR-T course?',
    '复发淋巴瘤，用过两线药。可不可以先了解CAR-T多少钱？',
    'Relapsed DLBCL after two cycles. What is the cost of the complete CAR-T course?',
    'Relapsed DLBCL. Two lines planned. Full course price of CAR-T?',
    'Relapsed lymphoma after three lines. I heard about Carteyva. How much?',
  ]){
    const r=cellReview(q,provider(newName,'上海'))
    const before=structuredClone(r.aning.budget.medical)
    // An open request must not select a particular drug bulletin.
    assert.equal(noticeRequests(r).includes('shRelmaIntl'),!!cellProfile(q)?.showDrug,q)
    attachProviderNotice(r,'en',[matched,notice()])
    assert.equal(r.aning.team.hospitals[1].fee,'',q)
    assert.deepEqual(r.aning.budget.medical,before)
  }
})
