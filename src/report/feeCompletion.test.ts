import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {reportSubmissionSchema} from '../validators/reportSubmission.js'
import {recordMedicalCall,withReportKnowledge} from './reportKnowledge.js'
import {completeFees} from './pricing/feeCompletion.js'
import {applyVerifiedCharges} from './pricing/verifiedCharge.js'
import {pendingSources} from './pricing/feeQueue.js'
import type {Base} from './pricing/wholeQuotes.js'
import type {Evidence} from './pricing/catalog.js'
import {cellProfile} from './pricing/cellScope.js'
import {paymentProof,reviewedPackage,offerDigest,criteriaVersion,internationalCourse,type CourseOffer} from './pricing/internationalCart.js'

async function sandbox(run:(root:string)=>Promise<void>){
  const root=await mkdtemp(join(tmpdir(),'verified-fee-'))
  const prev={...process.env}
  Object.assign(process.env,{REPORT_SOURCE_DIR:root,REPORT_KNOWLEDGE_DIR:join(root,'units'),REPORT_PRIVATE_KNOWLEDGE:'true',REPORT_PRICE_LOOKUP:'true'})
  try{await run(root)}finally{
    for(const key of ['REPORT_SOURCE_DIR','REPORT_KNOWLEDGE_DIR','REPORT_PRIVATE_KNOWLEDGE','REPORT_PRICE_LOOKUP']){
      if(prev[key]===undefined)delete process.env[key];else process.env[key]=prev[key]
    }
    await rm(root,{recursive:true,force:true})
  }
}
const draft=(zh:boolean):Base=>({
  standard:zh?'术后康复训练':'Post-operative rehabilitation',
  medical:[{item:zh?'术后康复训练':'Rehabilitation',note:zh?'本次全部训练':'All planned sessions',cny:null},
    {item:'Prior visit',note:'Separate visit',cny:[123,127]}],
})
const input=(locale:string)=>reportSubmissionSchema.parse({locale,basicInfo:{fullName:'Confidential Tester',email:'secret@example.invalid',gender:'other',
  visitPurpose:'other',dateOfBirth:'1980-02-02',chiefComplaint:locale==='zh'?'康复治疗费用怎么安排？':'How much should I budget for rehab?'},
  selectedRegions:['north_america']})
const evidence=():Evidence=>({status:'partial',missing:['bj'],records:[],flags:[]})
for(const lang of ['zh','en'] as const)test(lang+' missing charge only, quarantine candidate and let a verified publication supersede it',()=>sandbox(async root=>{
  const req=input(lang),need=req.basicInfo.chiefComplaint
  const b=draft(lang==='zh'),e=evidence()
  let calls=0
  const invoke=()=>withReportKnowledge(req,false,()=>completeFees(b,lang,need,e,async obj=>{
    calls++;recordMedicalCall()
    const prompt=JSON.stringify(obj.messages)
    assert(!/Confidential|secret@|Prior visit/.test(prompt))
    return JSON.stringify({items:[{index:0,source:0,unit:'course',quantity:1,cny:[1245,1317],gap:'source'}]})
  }))
  await invoke()
  assert.equal(calls,1)
  assert.deepEqual(await pendingSources(['bj','ah']),['bj'])
  const files=await readdir(join(root,'units'),{recursive:true})
  const data=await readFile(join(root,'units',files.find(p=>p.endsWith('.json'))!),'utf8')
  assert(!data.includes(req.basicInfo.chiefComplaint)&&!/Confidential|secret@|康复|rehab/i.test(data))
  const held=JSON.parse(data).item
  assert.equal(held.leads.length,1)
  assert.equal(held.facts.length,0)
  assert.equal(held.leads[0].unit,'course')
  await invoke()
  assert.equal(calls,1)
  assert.equal(b.medical[0].cny,null)
  const receipt={id:'synthetic',digest:'abc',cny:[431,456] as [number,number],unit:'course',url:'urn:test',checkedAt:'2025-09-02'}
  assert(applyVerifiedCharges(b,lang,need,e,()=>receipt))
  assert.deepEqual(b.medical[0].cny,receipt.cny)
  await invoke()
  assert.equal(calls,1)
  const next=receipt.cny.map(v=>v*3) as [number,number]
  assert(applyVerifiedCharges(b,lang,need,e,()=>({...receipt,digest:'rev',cny:next})))
  assert.deepEqual(b.medical[0].cny,next)
  assert(applyVerifiedCharges(b,lang,need,e,()=>undefined))
  assert.equal(b.medical[0].cny,null)
  assert.deepEqual(b.medical[1].cny,[123,127])
}))
test('no collection or new knowledge from failed report, medical guesses, malformed links or a clinical gap',()=>sandbox(async root=>{
  const req=input('en'),b=draft(false),e=evidence(),need=req.basicInfo.chiefComplaint
  const propose=async()=>{recordMedicalCall();return '{"items":[{"index":0,"gap":"source","unit":"course","quantity":1,"source":0,"cny":[984,1122]}]}'}
  await assert.rejects(withReportKnowledge(req,false,async()=>{await completeFees(b,'en',need,e,propose);throw Error('failed')}))
  for(const value of ['error','{"items":[{"source":"https://example.org"}]}', (await propose()).replace('"source":0','"source":30')]){
    await withReportKnowledge(req,false,()=>completeFees(b,'en',need,e,async()=>{recordMedicalCall();return value}))
    assert.deepEqual(await readdir(root),[])
  }
  let calls=0
  for(const billing of ['conditional','included','historical','upgrade'] as const){
    b.medical[0].billing=billing
    await withReportKnowledge(req,false,()=>completeFees(b,'en',need,e,async()=>{calls++;return propose()}))
  }
  assert.equal(calls,0)
  assert.equal(b.medical[0].cny,null)
  assert.deepEqual(await pendingSources(['bj']),[])
}))
test('untyped relapse may warrant funding information but cannot establish a drug, bill or clinical eligibility',()=>{
  for(const q of ['My lymphoma has come back. How much should we budget for CAR-T in China?',
    '复发的淋巴瘤想评估一下，CAR-T治疗总共多少钱？','Relapsed lymphoma. CAR-T assessment fee and full treatment cost?']){
    const p=cellProfile(q)
    assert.ok(p?.planning,q)
    assert(!p.showOffer&&!p.showDrug&&!p.canBill)
  }
  for(const q of ['淋巴瘤复发，只问CAR-T初诊费','T-cell lymphoma relapsed. CAR-T cost?',
    'Relapsed lymphoma. CAR T consultation fee only','复发淋巴瘤，嘉会做CAR-T费用？',
    '复发淋巴瘤，倍诺达CAR-T全程预算','Relapsed lymphoma, CAR-T price after only one line','淋巴瘤复发，CAR-T 不考虑治疗，只想评估']){
    assert(!cellProfile(q)?.planning,q)
  }
})
test('milestone prices reconcile on change, rejecting uncredited deposits, changed refund terms and wrong scope',()=>{
  const checkedAt=new Date().toISOString()
  const doc='This policy applies to CAR T-cell therapy at SinoUnited Health. Payment is made in two installments, Deposit Received in full before cell collection. Remaining balance Settled before admission for cell infusion. If cell collection does not proceed, your deposit is fully refundable — less the cost of any tests already completed'
  const terms='Itcountstowardyourpackagetotal.'
  const pay=paymentProof({doc,checkedAt},terms)
  assert.ok(pay)
  assert(!paymentProof({doc,checkedAt},''))
  assert(!paymentProof({doc:doc.replace('fully refundable','not refundable'),checkedAt},terms))
  for(const delta of [0,12791]){
    const product:[number,number]=[531102+delta,575504+delta]
    const admissions=131879,deposit=197458+delta
    const total=product.map(v=>v+admissions) as [number,number]
    const courseOffer:CourseOffer={total,product,admissions,deposit,journey:true,published:'2026-11',payment:pay,eligibility:criteriaVersion}
    const source={id:'shSinoCourse',checkedAt,url:internationalCourse.url,summary:internationalCourse.zh,summaryEn:internationalCourse.en,
      courseOffer,digest:offerDigest(courseOffer)}
    const published=reviewedPackage(source)
    assert.ok(published)
    assert.deepEqual(published.total,product.map(v=>v+admissions))
    assert(!reviewedPackage({...source,url:'https://example.invalid'}))
    assert(!reviewedPackage({...source,courseOffer:{...courseOffer,payment:undefined}}))
    courseOffer.total[1]++
    assert(!reviewedPackage({...source,digest:offerDigest(courseOffer)}))
  }
})

import {completeTreatmentPlanning} from './pricing/feeCompletion.js'
test('a priced visit cannot close a separate treatment enquiry or turn missing diagnosis into a price',()=>sandbox(async root=>{
  const req=input('zh'),b=draft(true),e=evidence()
  b.disease='骨折'
  b.standard='初诊'
  b.medical.shift()
  e.budgetBasis={kind:'posted',source:'visit',checkedAt:new Date().toISOString(),digest:'test'}
  let n=0
  const run=(treatment:boolean)=>withReportKnowledge(req,false,()=>completeTreatmentPlanning(b,'zh',req.basicInfo.chiefComplaint,e,
    treatment,true,undefined,async opts=>{
      recordMedicalCall();n++
      const obj=JSON.parse(String(opts.messages[1].content))
      assert.equal(obj.missing.length,1)
      assert.equal(obj.missing[0].item,b.disease)
      return '{"items":[{"index":0,"source":0,"unit":"course","quantity":1,"cny":[451,566],"gap":"clinical"}]}'
    }))
  await run(false)
  assert.equal(n,0)
  await run(true);await run(true)
  assert.equal(n,1)
  assert.deepEqual(b.medical.map(m=>m.cny),[[123,127]])
  const path=join(root,'units')
  const files=await readdir(path,{recursive:true})
  const record=JSON.parse(await readFile(join(path,files.find(p=>p.endsWith('.json'))!),'utf8'))
  assert.equal(record.item.leads[0].cny,null)
  assert.deepEqual(await pendingSources(['bj']),[])
}))
test('concurrent missing lines share one call and a changed source reopens the enquiry',()=>sandbox(async()=>{
  const e=evidence(),b=draft(false),req=input('en')
  let n=0
  const run=()=>withReportKnowledge(req,false,()=>completeFees(b,'en',req.basicInfo.chiefComplaint,e,async()=>{
    recordMedicalCall();n++
    await new Promise(r=>setTimeout(r,50))
    return '{"items":[{"index":0,"source":0,"unit":"course","quantity":1,"cny":null,"gap":"scope"}]}'
  }))
  await Promise.all([run(),run()])
  assert.equal(n,1)
  e.missing=['ah']
  await run()
  assert.equal(n,2)
}))

import {checkedExtraction,reviewNotice} from './pricing/feeCompletion.js'
import {agree,drugFact,feeHash,reconcileReviews,treatmentScope,saveReview,readReview,type Review} from './pricing/feeLedger.js'
import {readRelmaNotice} from './pricing/relmaNotice.js'
import {alignTravelQuestion} from './patientContent.js'
import {programmeCharge,programmeKey,parseBook} from './pricing/wholeQuotes.js'
import type {GeneratedReport} from './types.js'

function rawNotice(amount:number){
  const text='Following its inclusion, the medication cost is expected to decrease to approximately RMB '+
    amount.toLocaleString('en-US')+', the adjusted price will apply to infusions administered on or after January 1, 2026, and is also available to international patients. '+
    'Carteyva® has three indications in adult patients: relapsed or refractory large B-cell lymphoma (r/r LBCL), relapsed or refractory follicular lymphoma (r/r FL), and relapsed or refractory mantle cell lymphoma (r/r MCL).'
  return readRelmaNotice(text.replace(/\s/g,''),new Date().toISOString(),text)!
}
const extractionFor=(n:number)=>({amount:n,event:'infusion',scope:'medicine',effective:'2026-01-01',
  groups:['FL','LBCL','MCL'],international:true,adult:true,missing:['monitoring','collection','infusion']})
test('verified component shared across languages, incomplete course stays open and a different amount cannot survive a new source',()=>sandbox(async root=>{
  const bulletin=rawNotice(214870)
  const initial=drugFact(bulletin)!
  assert.ok(initial)
  let calls=0
  const ask=async()=>{
    calls++;recordMedicalCall()
    return JSON.stringify(extractionFor(initial.cny[0]))
  }
  const submit=(lang:string)=>withReportKnowledge(input(lang),false,()=>reviewNotice(initial,bulletin.priceStatement!,ask))
  assert.deepEqual(await submit('zh'),initial)
  assert.deepEqual(await submit('en'),initial)
  assert.equal(calls,1)
  const path=join(root,'units','price-reviews'),files=await readdir(path)
  assert.equal(files.length,1)
  const id=files[0].slice(0,-5)
  const record=readReview(id)!
  assert.equal(record.facts[0].unit,'medicine')
  assert(record.missing.includes('course'))
  assert.equal(agree(record.leads[0],[initial]),undefined)
  const replacement=rawNotice(initial.cny[0]+8997)
  await reconcileReviews([], [replacement])
  const updated=readReview(id)!
  assert.deepEqual(updated.facts,[drugFact(replacement)])
  assert(updated.missing.includes('course'))
  assert.deepEqual(await withReportKnowledge(input('zh'),false,()=>reviewNotice(drugFact(replacement)!,replacement.priceStatement!,ask)),updated.facts[0])
  assert.equal(calls,1)
  for(const change of [{scope:'course'},{adult:false},{international:false},{groups:['FL']},{amount:1},
    {event:'payment'},{effective:'2026-03-01'},{missing:['collection']}]){
    assert.equal(checkedExtraction({...extractionFor(initial.cny[0]),...change},initial),undefined)
  }
}))
test('verified full programme needs the same clinical, site, channel, unit and coverage contract',()=>{
  const medicine=drugFact(rawNotice(243152))!,scope=treatmentScope(medicine)
  const tariff={scope,kind:'provider-quotation',document:'https://test.invalid/price',digest:feeHash('proof'),checked:'2026-01-02',
    effective:'2026-01-01',expires:'2099-03-01',locator:'p.1',cny:medicine.cny.map(v=>v+170000)}
  const approval={request:programmeKey(scope),scope,tariff:'example',review:'test',validThrough:tariff.expires}
  const book=parseBook({tariffs:{example:tariff},approvals:[approval]})
  assert.deepEqual(programmeCharge(scope,medicine.effective!,book)?.cny,tariff.cny)
  for(const alter of [{institution:'other'},{branch:'west'},{channel:'insurance'},{service:'other-product'},
    {inclusions:['medicine'] as [string]},{quantity:2},{unit:'case'},{exclusions:[]}]){
    assert(!programmeCharge({...scope,...alter},medicine.effective!,book))
  }
  assert(!programmeCharge(scope,'2026-01-02',book))
})
test('pending amount is automatically checked on new publications and never promoted on a partial match',()=>sandbox(async()=>{
  const real=rawNotice(224835),fact=drugFact(real)!
  const item:Review={key:feeHash('missing'),version:2,revision:feeHash('source'),checked:new Date().toISOString(),
    leads:[{service:feeHash('request'),gap:'source',source:fact.source,unit:'medicine',quantity:1,contract:fact.scope,cny:fact.cny}],
    missing:[feeHash('request')],facts:[]}
  await saveReview(item)
  await reconcileReviews([],[rawNotice(fact.cny[0]+1)])
  assert.equal(readReview(item.key)?.facts.length,0)
  await reconcileReviews([],[real])
  assert.deepEqual(readReview(item.key)?.facts,[fact])
  assert.equal(readReview(item.key)?.leads.some(l=>l.unit==='medicine'),false)
  assert(!readReview(item.key)?.missing.includes(feeHash('request')))
}))
test('patient question keeps country scope unless the original request specified the city',()=>{
  for(const [request,question,expected] of [
    ['需要在中国等多久？','是否需要留京等回输？','是否需要留在中国等回输？'],
    ['来华复查要几天？','要留沪几天？','要留在中国几天？'],
    ['Will I stay in China?','Do I need to stay in Shanghai?','Do I need to stay in China?'],
    ['在中国北京需要住几天？','要留京几天？','要留京几天？']]){
    const r={aning:{team:{upgradeIntro:question,advancedQuestion:question,hospitals:[{city:'上海'}]},budget:{guide:{faq:[[question,'visit Shanghai']]}}},
      concerns:[{concern:question}]} as GeneratedReport
    alignTravelQuestion(r,request)
    assert.equal(r.concerns[0].concern,expected)
    assert.equal(r.aning.budget.guide!.faq[0][0],expected)
    assert.equal(r.aning.team.upgradeIntro,expected)
    assert.equal(r.aning.budget.guide!.faq[0][1],'visit Shanghai')
  }
})
