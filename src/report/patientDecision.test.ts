import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alignProviders } from './providerGuidance.js'
import { alignComparison } from './patientComparison.js'
import { applyTriageAdvice } from './triageAdvice.js'
import { editorial, withoutInstructions } from './editorial.js'
import { patientWording } from './patientWording.js'
import { addComparisonVisit, comparisonSources, comparisonClinic, verifyComparisonSource } from './pricing/comparisonVisit.js'
import { clinicalDetails, impliesSingleTrip } from './clinicalDetails.js'
import { visitOpening } from './visitOpening.js'
import { recoverPurpose, safetyAdvice } from './clinicalPurpose.js'
import { careDirection } from './careDirection.js'
import { matchesScreeningMenu, applyScreeningMenu } from './screening.js'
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
const notice=()=>ref('shRelmaIntl','https://www.jiahui.com/en/news/235')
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
    r.aning.pricing!.references![0].checkedAt=new Date(Date.now()-7*3600000).toISOString()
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


const question='Relapsed diffuse large B-cell lymphoma. What does one commercial CAR-T course cost?'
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
test('a hospital drug notice cannot change a subtotal, treatment quote, alternative or any other clinic',()=>{
  for(const lang of languages){
    const r=cellReview(),a=r.aning
    const budget=structuredClone(a.budget),compared=structuredClone(a.world),other=structuredClone(a.team.hospitals[0])
    attachProviderNotice(r,lang,[notice()])
    const own=a.team.hospitals[1]
    assert.match(own.fee,/2027/)
    assert.match(own.fee,/30万元|300[,.]000/)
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
      [{...notice(),digest:'wrong'}],[{...notice(),checkedAt:'2020-01-01'}],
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
      assert.equal(r.score,null)
      assert.equal(b.score,null)
      assert.ok(b.scoreBasis && 'status' in b.scoreBasis)
      assert.equal(b.scoreBasis.status,status)
      assert.doesNotMatch(b.message+' '+b.next,/升级|付款|upgrade|book a flight|pague|pagar|bayar/i)
    }
  }
})


test('remove author-only instructions while keeping clinical limits and useful records',()=>{
  const cases=[
    ['如有影像可提供，便于比较变化；未上传时不得声称已读取。','如有影像可提供，便于比较变化。'],
    ['单凭影像不能排除转移，不推断国籍收入。','单凭影像不能排除转移。'],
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
    ['Updated as of 1 Oct 2026','Updated as of 1 Oct 2027'],
    ['inclusive of GST','excluding GST'],['inclusive of GST','inclusive of GST. Additional charge applies'],
  ]){
    assert.equal(verifyComparisonSource('sgSpecialist',sgTable.replace(before,after)),false,before)
  }
  assert.ok(verifyComparisonSource('sgHaematology','Singapore General Hospital. Lymphoma. Multiple Myeloma. Acute Leukemias.'))
  assert.equal(verifyComparisonSource('sgUrology','Singapore General Hospital. Lymphoma. Multiple Myeloma. Acute Leukemias.'),false)
})

const overseasSources=()=>['sgHaematology','sgSpecialist'].map(k=>{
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
    assert.deepEqual(overseas.local,[221.62,288.78],l)
    assert.equal(overseas.priceComparable,false)
    assert.ok(overseas.usd)
    assert.match(overseas.method,/新加坡中央医院|Singapore General Hospital/)
    assert.deepEqual(r.aning.budget,before)
    addComparisonVisit(r,l,source)
    assert.deepEqual(overseas.local,[221.62,288.78])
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
  for(const wrong of [[department],[price],[department,{...price,checkedAt:'2009-01-01'}],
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
      guides.map(v=>({...v,checkedAt:new Date(Date.now()-7*3600000).toISOString()})),guides.map(v=>({...v,digest:''}))]){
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


import { linkedByHospital, internationalCourse, courseFields, type CourseOffer } from './pricing/internationalCart.js'
import { noticeRequests } from './pricing/providerNotice.js'
import { shanghaiCentre } from './pricing/centreIdentity.js'
const courseRecord=()=>({
  ...ref('shSinoCourse',internationalCourse.url,'45e09c3bc80410fa9e26e9dd47118bec0d342d6fb253f574648a6607caed145d'),
  courseOffer:{published:'2026-11',total:[1750000,1766000],product:[1150000,1166000],
    admissions:600000,deposit:650000,journey:true} as CourseOffer,
  summary:internationalCourse.zh,summaryEn:internationalCourse.en,
})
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
test('a conditionally applicable CAR-T package includes the product and both admissions, never modifying prices or comparison',()=>{
  const cases=[
    ['zh',oldName,'上海','淋巴瘤治疗后复发，来中国做 CAR-T 要花多少钱？制备期间能回家吗？'],
    ['en','Shanghai SinoUnited International CAR-T Center','Shanghai','Relapsed B-ALL. What does a CAR-T course including hospital charges cost?'],
    ['id','Rumah Sakit SinoUnited Shanghai','Shanghai','Limfoma kambuh. Berapa biaya terapi CAR-T?'],
    ['ms','Hospital SinoUnited Shanghai','Shanghai','Limfoma berulang. Berapa kos terapi CAR-T?'],
    ['pt','Hospital SinoUnited de Xangai','Xangai','Linfoma em recaída. Quanto custa a terapia CAR-T?']
  ] as const
  for(const [lang,name,city,q] of cases){
    const r=cellReview(q,provider(name,city)),a=r.aning
    const budget=structuredClone(a.budget)
    const other=structuredClone(a.team.hospitals[0])
    const world=structuredClone(a.world)
    const h=a.team.hospitals[1]
    assert.deepEqual(noticeRequests(r),['shSinoCourse'],q)
    assert.deepEqual(clinicGuides(r),['sinoCenter'])
    patientWording(r,lang)
    attachProviderNotice(r,lang,[notice(),courseRecord()])
    describeAccess(r,lang,guides)
    const digits=(s:string)=>s.replace(/\D/g,'')
    assert.match(digits(h.fee),/1751766|17500001766000/)
    assert.match(digits(h.tech),/1151166|11500001166000/)
    assert.match(digits(h.tech),/60/)
    assert.match(digits(h.tech),/221/)
    assert.match(digits(h.wait),/34/)
    assert.ok(h.international.length>30)
    assert.deepEqual(a.budget.medical,budget.medical)
    assert.deepEqual(a.budget.alternativeCny,budget.alternativeCny)
    assert.deepEqual(a.budget.living,budget.living)
    assert.deepEqual(a.budget.schedule,budget.schedule)
    assert.deepEqual(a.world,world)
    assert.deepEqual(a.team.hospitals[0],other)
    if(lang!=='zh')assert.doesNotMatch(JSON.stringify(h),/\p{Script=Han}/u)
    if(lang==='zh')assert.doesNotMatch(JSON.stringify(h),/SinoUnited/)
    // A synthetic revision of just the amounts and month in the same
    // publication. Keep this fixture local to the test.
    const changed=courseRecord()
    changed.courseOffer={published:'2026-12',total:[1813000,1836000],product:[1183000,1206000],
      admissions:630000,deposit:650000,journey:true}
    changed.digest='32d9210695c0c360711e60a7a8a6b93425266b8d7b4b03b3dd3f66f8aa9d6644'
    attachProviderNotice(r,lang,[changed])
    const after=structuredClone(r)
    assert.match(digits(h.fee),/18131836|18130001836000/)
    assert.match(digits(h.tech),/11831206|11830001206000/)
    assert.doesNotMatch(digits(h.fee+h.tech),/650000|1750000/)
    assert.doesNotMatch(digits(a.budget.planComparison||''),/1751766|17500001766000/)
    assert.deepEqual(a.budget.medical,budget.medical)
    attachProviderNotice(r,lang,[changed])
    assert.deepEqual(r,after)
  }
})
test('preparation aliases survive the first read, but mismatched scope, hospital or evidence cannot show a package price',()=>{
  const clinic=()=>provider(newName,'上海')
  const q='弥漫大B细胞淋巴瘤复发后能做CAR-T吗？住院要多少钱？'
  const report=()=>cellReview(q,clinic())
  const first=report()
  first.aning.budget.medical=[{item:'细胞采集与制备',note:'',cny:null}]
  assert.deepEqual(noticeRequests(first),['shSinoCourse'])
  for(const s of ['只问药费','儿童','仅评估','嘉会','试验组','协和','不考虑上海','T细胞淋巴瘤','外地医院','只问2025年费用']){
    assert.deepEqual(noticeRequests(cellReview(q+s,clinic())),[],s)
  }
  for(const c of [provider(newName,'杭州'),provider('天津市第一中心医院','天津'),provider('上海曜影医院分院','上海')])
    assert.deepEqual(noticeRequests(cellReview(q,c)),[])
  for(const s of ['A patient with relapsed Hodgkin lymphoma wants CAR-T','T-cell lymphoma relapsed CAR-T',
    '胃癌复发 CAR-T','CAR-T for possible lymphoma','CAR-T for relapsed lymphoma at PUMCH only']){
    assert.deepEqual(noticeRequests(cellReview(s,clinic())),[],s)
  }
  const m=courseRecord()
  for(const refs of [[],[notice()],[m,m],[{...m,url:'https://other.example'}],[{...m,digest:'b'.repeat(64)}],
    [{...m,courseOffer:undefined}],[{...m,courseOffer:{...m.courseOffer,deposit:350000}}],
    [{...m,courseOffer:{...m.courseOffer,journey:false}}],
    [{...m,checkedAt:new Date(Date.now()-21600001).toISOString()}],[{...m,summary:'new conditions'}]]){
    const r=report()
    attachProviderNotice(r,'zh',refs)
    assert.equal(r.aning.team.hospitals[1].fee,'')
  }
  const r=report()
  r.aning.budget.schedule!.reviewOnly=true
  assert.deepEqual(noticeRequests(r),[])
})
