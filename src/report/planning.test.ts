import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,rm,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {reportSubmissionSchema} from '../validators/reportSubmission.js'
import {withReportKnowledge,type KnowledgeStats} from './reportKnowledge.js'
import {planningIntent} from './pricing/planScope.js'
import {planBudget,reusablePlans,verifyBudgets} from './pricing/planning.js'
import {feeHash} from './pricing/feeLedger.js'
import type {Request,Reference} from './pricing/planningTypes.js'
import {collectResearch,readCycleGuide,referencesFor} from './pricing/planningSources.js'
import {courseExamples} from './pricing/planView.js'

const zh='淋巴瘤治疗完又复发了。想知道来中国评估 CAR-T 要花多少钱，治疗预算怎么准备？'
const en='How much should I budget for CAR T in China? My lymphoma has come back after treatment.'
const intent=planningIntent(zh)!
function reference(request:Request,delta=0):Reference{
  const {scope,treatment,quantity,unit,included,excluded}=request
  const bands=[{id:'first',anchor:[4203+delta,4203+delta] as [number,number],total:[4700+delta,5700+delta] as [number,number]},
    {id:'other',anchor:[10023+delta,10885+delta] as [number,number],total:[10500+delta,13300+delta] as [number,number]}]
  return {id:'example',url:'https://example.invalid/illustration',checkedAt:new Date().toISOString(),precision:1,
    digest:feeHash(bands),bands,scope,treatment,unit,quantity,included,excluded}
}
function candidate(n:number,request=intent,delta=0){
  const anchor=reference(request,delta).bands[n].anchor![0]
  return {kind:'estimate',anchor,unit:request.unit,quantity:request.quantity,channel:'self-pay',site:'single-centre',
    currency:'CNY',country:'CN',included:[...request.included].reverse(),excluded:request.excluded,
    remainder:[534,1216],total:[anchor+534,anchor+1216]}
}
const data=(...rows:unknown[])=>JSON.stringify({estimates:rows})
async function isolated(run:(dir:string)=>Promise<void>){
  const dir=await mkdtemp(join(tmpdir(),'forecast-test-'))
  const env={...process.env}
  Object.assign(process.env,{REPORT_SOURCE_DIR:dir,REPORT_KNOWLEDGE_DIR:join(dir,'kb'),
    REPORT_FEE_AUDIT_DIR:join(dir,'audit'),REPORT_PRIVATE_KNOWLEDGE:'true',REPORT_PRICE_LOOKUP:'true'})
  try{await run(dir)}finally{
    for(const k of ['REPORT_SOURCE_DIR','REPORT_KNOWLEDGE_DIR','REPORT_FEE_AUDIT_DIR','REPORT_PRIVATE_KNOWLEDGE','REPORT_PRICE_LOOKUP']){
      if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k]
    }
    await rm(dir,{recursive:true,force:true})
  }
}
const input=(lang:string)=>reportSubmissionSchema.parse({locale:lang,basicInfo:{
  fullName:'Not in the prompt',email:'private@example.invalid',gender:'other',visitPurpose:'other',dateOfBirth:'1981-03-17',
  chiefComplaint:lang==='zh'?zh:en},selectedRegions:['north_america']})
test('independent cost assumptions are separated from patient eligibility and a specific centre',()=>{
  assert.ok(intent);assert.deepEqual(planningIntent(en),intent)
  for(const text of ['复发淋巴瘤，想到上海嘉会国际医院做CAR-T，考虑费用',
    'Can I afford CAR T at ABC Hospital for relapsed lymphoma?',
    '复发淋巴瘤，想问倍诺达 CAR-T 全程费用','Relapsed lymphoma, how much for CAR-T assessment only?',
    'My T-cell lymphoma is back. Can I budget for CAR-T?', '淋巴瘤复发，想咨询CAR-T全程费用，CD19阴性']){
    assert.equal(planningIntent(text),undefined,text)
  }
  assert.notDeepEqual(planningIntent(en.replace('lymphoma','DLBCL')),intent)
  assert.equal(planningIntent(en,new Date().toISOString().slice(0,10)),undefined)
})
test('same input and independent ledger support different services, units and price changes',()=>{
  const other={...intent,condition:'orthopaedic',scope:'single-joint',treatment:'arthroplasty',unit:'admission',
    included:['implant','surgery','anaesthesia','observation'],excluded:['outpatient-rehab'],anchor:'implant'}
  for(const plan of [intent,other]){
    for(const offset of [0,14791]){
      const ref=reference(plan,offset),p=candidate(0,plan,offset)
      const run=(change:object)=>verifyBudgets({estimates:[{...p,...change}]},plan,[ref]).rows
      assert.deepEqual(run({total:{low:String(p.total[0]),high:p.total[1]}})[0].estimate.total,p.total)
      for(const change of [{unit:'day'},{quantity:2},{channel:'subsidised'},{site:'multiple'},{currency:'USD'},
        {kind:'quotation'},{excluded:[]},{included:[plan.anchor]},{included:[...plan.included,plan.included[0]]},
        {total:p.total.map(v=>v+1)},{remainder:[12,61],total:[p.anchor+12,p.anchor+61]},
        {anchor:p.anchor+1},{hospital:'unverified'},{country:'US'}])assert.equal(run(change).length,0)
      assert.equal(verifyBudgets({estimates:[p]},other,[reference(intent)]).rows.length,0)
      assert.equal(verifyBudgets({estimates:[p]},plan,[ref,{...ref,id:'conflict'}]).rows.length,0)
    }
  }
})

test('an incomplete first answer is patched only for the missing budget, committed once and reused across languages',()=>isolated(async dir=>{
  let calls=0
  const ref=reference(intent)
  const submit=async (lang:string,failed=false)=>{
    let stats:KnowledgeStats|undefined
    await withReportKnowledge(input(lang),false,async()=>{
      await planBudget(intent,async opts=>{
        const task=JSON.parse(String(opts.messages[1].content))
        assert(!/Jiahui|SinoUnited|relma|嘉会|倍诺达|@example|Not in the prompt/.test(JSON.stringify(opts.messages)))
        assert(!JSON.stringify(task).includes(String(ref.bands[0].total[0])))
        const second=++calls%2===0
        assert.equal(task.onlyMissing,second)
        if(second)assert.deepEqual(task.alreadyCovered,[ref.bands[1].anchor![0]])
        return data(candidate(second?0:1))
      },[ref])
      if(failed)throw Error('cancelled')
    },s=>stats=s)
    return stats!.fees!
  }
  await assert.rejects(submit('zh',true))
  assert.deepEqual(reusablePlans(intent,[ref]),[])
  const first=await submit('zh')
  assert.equal(first.forecastsAdded,2)
  assert.equal(first.addedPrices,0)
  assert.deepEqual(first.open,[])
  assert.equal(first.auditErrors,0)
  const second=await submit('en')
  assert.equal(second.forecastReused,2)
  assert.equal(second.forecastsAdded,0)
  assert.equal(second.modelCalls,0)
  assert.equal(calls,4)
  assert.equal(reusablePlans(intent,[reference(intent,531)]).length,0)
  assert.equal(reusablePlans({...intent,constraints:['another clinical context']},[ref]).length,0)
  const file=join(dir,'kb','price-reviews',(await readdir(join(dir,'kb','price-reviews')))[0])
  const item=JSON.parse(await readFile(file,'utf8'))
  item.item.estimates[0].estimate.total=[1,2]
  await writeFile(file,JSON.stringify(item))
  assert.deepEqual(reusablePlans(intent,[ref]),[])
}))
test('concurrent reports share the model exchange and only one writer can claim each new scenario',()=>isolated(async()=>{
  const stats:KnowledgeStats[]=[]
  const submit=(lang:string)=>withReportKnowledge(input(lang),false,()=>planBudget(intent,async()=>{
    await new Promise(r=>setTimeout(r,35))
    return data(candidate(0),candidate(1))
  },[reference(intent)]),s=>stats.push(s))
  await Promise.all([submit('zh'),submit('en')])
  assert.equal(stats.reduce((n,s)=>n+s.fees!.modelCalls,0),1)
  assert.equal(stats.reduce((n,s)=>n+s.fees!.forecastsAdded,0),2)
}))
test('no active complete source means no price. An unsuccessful lookup never closes an open gap',()=>isolated(async()=>{
  let calls=0
  const run=(refs:Reference[])=>withReportKnowledge(input('en'),false,()=>planBudget(intent,async()=>{
    calls++;return data(candidate(0),candidate(1))
  },refs))
  await run([])
  assert.equal(calls,1)
  assert(!courseExamples(zh,'zh'))
  assert.deepEqual(reusablePlans(intent,[]),[])
  await run([reference(intent)])
  assert.equal(calls,2)
  assert.equal(reusablePlans(intent,[reference(intent)]).length,2)
  assert(!readCycleGuide('commercial CAR-T cost of a dose only',new Date().toISOString()))
  assert.deepEqual(await collectResearch(undefined,async()=>({checkedAt:new Date().toISOString(),doc:'withdrawn',digest:feeHash('revised')})),[])
  assert.deepEqual(referencesFor(intent),[])
}))

import {parseBook,requestKey,separateTreatment,treatmentLine,type Base} from './pricing/wholeQuotes.js'
test('a verified later course is separate from an assessment for any service and language',()=>{
  for(const [lang,service] of [['en','Knee replacement'],['zh','白内障手术']] as const){
    const need='Estimate '+service
    const b:Base={disease:service,standard:'Assessment',medical:[{item:'Initial visit',cny:[160,205],note:'once'}]}
    const key=requestKey(b,treatmentLine(service),lang,need)
    const scope={institution:'example',branch:'west',service,unit:'course',quantity:1,charge:'standalone' as const,
      channel:'international-self-pay',package:null,inclusions:['complete-course','anaesthesia'],exclusions:['travel']}
    const price=[41232,53655]
    const check=(diff:object,query=need)=>{
      const coverage={...scope,...diff}
      const book=parseBook({tariffs:{receipt:{scope:coverage,kind:'provider-quotation',document:'https://example.invalid/review',
        locator:'1',digest:feeHash(coverage),checked:'2026-01-01',effective:'2026-01-01',expires:'2098-12-30',cny:price}},
        approvals:[{request:key,scope:coverage,tariff:'receipt',review:'approved',validThrough:'2098-12-30'}]})
      return separateTreatment(b,lang,query,book)
    }
    assert.deepEqual(check({})?.cny,price)
    for(const change of [{quantity:2},{unit:'session'},{inclusions:['anaesthesia']},{channel:'insured'},{service:'another'}])
      assert(!check(change))
    assert(!check({},need+' at another hospital'))
    assert.deepEqual(b.medical[0].cny,[160,205])
  }
})
