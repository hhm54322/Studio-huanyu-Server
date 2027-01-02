import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,rm,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {reportSubmissionSchema} from '../validators/reportSubmission.js'
import {withReportKnowledge,type KnowledgeStats} from './reportKnowledge.js'
import {planningIntent} from './pricing/planScope.js'
import {planBudget,assessResearch,corroboratePrice,reusableRules,researchTask,researchInstruction} from './pricing/planning.js'
import {feeHash,readReview} from './pricing/feeLedger.js'
import {chargeContext} from './pricing/planScope.js'
import {cellProfile} from './pricing/cellScope.js'
import {confirmCharge,validDocument,type PriceDocument,type BillingScope,type Pair} from './pricing/planningTypes.js'
import {collectResearch,readTerms,termsFor} from './pricing/planningSources.js'
import {courseAdvice} from './pricing/planView.js'
import {neutralLabel} from './pricing/feeCompletion.js'
const zh='淋巴瘤治疗完又复发了。想知道来中国评估 CAR-T 要花多少钱，治疗预算怎么准备？'
const en='How much should I budget for CAR T in China? My lymphoma has come back after treatment.'
const intent=planningIntent(zh)!
async function isolated(run:(dir:string)=>Promise<void>){
  const dir=await mkdtemp(join(tmpdir(),'research-test-'))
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

const proofText='国家医疗保障局 CAR-T细胞治疗全流程诊疗、药品收费与支付政策进一步明确 血细胞单采阶段据实收费 由开展T细胞回输治疗的医疗机构据实收费 避免多次收费 回输治疗费将心电监护、血氧、血压体征监测纳入价格构成 常规和特殊两档价格项目'
const supply=(text=proofText)=>collectResearch(['cellBillingTerms'],async()=>({doc:text,digest:feeHash(text),checkedAt:new Date().toISOString()}))
const check={stage:'monitoring',reason:'Clarify whether routine monitoring is included.'}
const independent={issuer:'Clinic',branch:'West',publication:'example',date:'2026-11',channel:'international-self-pay',
  service:'Blood disorder',product:'Test',ward:'standard',unit:'course',quantity:1,currency:'CNY',amount:[7500,11000],
  included:['treatment'],excluded:['travel']}
const proposal=JSON.stringify({offers:[independent],checks:[check,{stage:'unsupported',reason:'Invented.'}]})
test('source adapters reject changed context, hidden fragments and price-only pages',async()=>{
  const now=new Date().toISOString()
  assert.ok(readTerms('cellBillingTerms',proofText,now)?.sections.monitoring)
  for(const bad of ['<script>'+proofText+'</script>','<!--'+proofText+'-->',proofText+'已撤销','CAR-T RMB 1,000']){
    assert.equal(readTerms('cellBillingTerms',bad,now),null)
  }
  assert.equal(readTerms('internationalEstimate',proofText,now),null)
})
test('medical research is blind to amounts, variant values, supplied centres and raw narrative',()=>{
  for(const q of [zh,en,'我想给老李治疗白内障，有三万元和29992元预算，手术费用如何？']){
    const query=researchTask(planningIntent(q)!)
    const sent=researchInstruction+JSON.stringify(query)
    assert.doesNotMatch(sent,/knownUnitExamples|anchor|remainder|alreadyCovered|288600|三万|29992|老李|曜影|嘉会|SinoUnited|Jiahui|Carteyva|identity/i)
    assert(!sent.includes(q))
  }
  for(const v of ['影像检查 约 3 至 5 万元','RMB 210,000 consultation','手术一万五千元','CNY 2,399–7,350','约8.6万元']){
    assert.doesNotMatch(neutralLabel(v),/万|元|[0-9]/)
  }
})
test('assessment context does not allow a public range to validate a proposed bill',()=>isolated(async()=>{
  await supply()
  for(const other of [[110000,190000],[111400,111400],[115000,360000],[360000,370000]]){
    const amount=other.map(v=>v+288600)
    for(const data of [{estimates:[{anchor:288600,remainder:other,total:amount}]},
      {offers:[{...independent,amount}],checks:[check]}]){
      const result=assessResearch(data,intent)
      assert(result.rejected.length)
      assert(!('amount' in result))
      assert(!JSON.stringify(result).includes(String(amount[0])))
    }
  }
}))
test('successful report learns only checked scope; evidence revision and withdrawal invalidate reuse',()=>isolated(async dir=>{
  await supply()
  const history:KnowledgeStats[]=[]
  let calls=0
  const run=(fail=false)=>withReportKnowledge(input('zh'),false,async()=>{
    await planBudget(intent,async opts=>{
      calls++
      const {remaining,...body}=JSON.parse(String(opts.messages[1].content))
      assert.deepEqual(body,researchTask(intent))
      if(calls===3)assert.match(remaining,/conditional self-pay estimate/)
      await opts.feeCapture?.(JSON.stringify({messages:opts.messages}),200,proposal)
      return proposal
    })
    if(fail)throw Error('cancel')
  },s=>history.push(s))
  await assert.rejects(run(true))
  assert.deepEqual(reusableRules(intent),[])
  await run()
  let fees=history.at(-1)!.fees!
  assert.equal(fees.rulesAdded,1)
  assert.equal(fees.addedPrices,0)
  assert.equal(fees.resolved.length,0)
  assert.equal(fees.pending,1)
  const [proof]=reusableRules(intent)
  assert.equal(proof.section,'monitoring')
  const privateDir=join(dir,'kb','price-reviews')
  const files=await readdir(privateDir)
  const entries=await Promise.all(files.map(async f=>JSON.parse(await readFile(join(privateDir,f),'utf8'))))
  const file=entries.find(x=>x.item.missing.length).item.key+'.json'
  const wire=JSON.parse(await readFile(join(privateDir,file),'utf8'))
  assert(!JSON.stringify(wire).includes('7500'))
  const audit=join(dir,'audit',fees.audit[0])
  const raw=JSON.parse(await readFile(audit+'.exchange-1.json','utf8')).data
  const decision=JSON.parse(await readFile(audit+'.decision.json','utf8')).data
  assert.equal(raw.raw,proposal)
  assert.deepEqual(decision.after,wire.item)
  assert.equal(decision.before,null)
  assert.deepEqual(decision.resolved,[])
  await run()
  fees=history.at(-1)!.fees!
  assert.equal(fees.rulesReused,1)
  assert.equal(fees.rulesAdded,0)
  assert.equal(fees.pending,1)
  assert.equal(calls,3)
  assert.match(courseAdvice(zh,'zh')!.answer,/血氧/)
  assert.equal(reusableRules(planningIntent(zh+'，包括ICU。')!).length,0)
  const v4={...wire.item,version:4,estimates:[]}
  await writeFile(join(privateDir,file),JSON.stringify({item:v4,seal:feeHash(v4)}))
  assert.equal(readReview(v4.key),undefined)
  await writeFile(join(privateDir,file),JSON.stringify(wire))
  await supply(proofText.replace('纳入价格构成','纳入价格构成。增加说明'))
  assert.deepEqual(reusableRules(intent),[])
  await run()
  assert.equal(calls,4)
  await supply('withdrawn')
  assert.deepEqual(termsFor(intent),[])
  assert.deepEqual(reusableRules(intent),[])
  assert.doesNotMatch(courseAdvice(zh,'zh')!.answer,/血氧/)
}))
test('no valid price lead does not suppress later independent research',()=>isolated(async()=>{
  await supply()
  let count=0
  const run=()=>withReportKnowledge(input('en'),false,()=>planBudget(intent,async()=>{
    count++
    return count===1?'malformed':JSON.stringify({checks:[check],offers:[]})
  }))
  await run();await run();await run()
  assert.equal(count,3)
  assert.equal(reusableRules(intent).length,1)
}))
test('single-flight concurrent research records one actual write and no learned prices',()=>isolated(async()=>{
  await supply()
  const stats:KnowledgeStats[]=[]
  const run=()=>withReportKnowledge(input('en'),false,()=>planBudget(intent,async()=>{
    await new Promise(resolve=>setTimeout(resolve,25))
    return proposal
  }),s=>stats.push(s))
  await Promise.all([run(),run()])
  assert.equal(stats.reduce((n,s)=>n+s.fees!.modelCalls,0),1)
  assert.equal(stats.reduce((n,s)=>n+s.fees!.rulesAdded,0),1)
  assert.equal(stats.reduce((n,s)=>n+s.fees!.addedPrices,0),0)
}))

const context=chargeContext('How much is treatment?')
const documentFor=(service:string):PriceDocument=>{
 const scope:BillingScope={institution:'Medical centre',branch:'east',channel:'international-self-pay',service,product:'product',
  currency:'CNY',unit:'course',quantity:1,ward:'general',episode:'course',indication:'case type',
  inclusions:['drug','admission'],exclusions:['travel','complications']}
 const amount:Pair=[77.05,112.99]
 const doc:PriceDocument={source:'test',kind:'provider-quote',digest:feeHash([service,amount]),
   url:'https://example.invalid/price',locator:'p3',published:'2026-01',checkedAt:'2026-01-06T17:00:00.000Z',
   effective:'2026-01-01',through:'2099-01-01',scope,amount,parts:[
    {name:'a',amount:[12.05,13.99],covered:['drug'],locator:'p3 r1'},
    {name:'b',amount:[65,99],covered:['admission'],locator:'p3 r2'},
   ]}
 return doc
}
test('a verified exact price requires one issuer, every scope field, source, endpoints and disjoint lines across specialties',()=>{
 for(const service of ['immunotherapy','joint replacement','白内障手术','口腔种植']){
  const doc=documentFor(service)
  assert.deepEqual(validDocument(doc),doc)
  assert.deepEqual(confirmCharge(doc.scope,context,doc,[doc]),doc)
  const scoped=(change:Partial<BillingScope>)=>({...doc.scope,...change})
  for(const diff of [{institution:'B'},{branch:'C'},{channel:'insured'},{service:'different'},{product:'other'},
   {unit:'visit'},{quantity:2},{ward:'single'},{episode:'remaining'},{indication:'differing'},
   {inclusions:['drug']},{exclusions:[]},{inclusions:['drug','drug']},{exclusions:['drug']}]){
    const scope=scoped(diff)
    assert(!confirmCharge(scope,context,{...doc,scope},[doc]))
    assert(!confirmCharge(doc.scope,context,{...doc,scope},[doc]))
  }
  const parts=doc.parts
  for(const other of [{digest:feeHash('new')},{source:'other'},{amount:[77.06,112.99] as Pair},{parts:[]},
   {parts:[parts[0],parts[0]]},{parts:parts.map(r=>({...r,locator:r.locator+'.'}))},
   {parts:[{...parts[0],amount:[13.05,14.99] as Pair},{...parts[1],amount:[64,98] as Pair}]}]){
    assert(!confirmCharge(doc.scope,context,{...doc,...other},[doc]))
  }
  for(const docs of [[],[doc,doc],[{...doc,effective:'2090-01-01'}],[{...doc,through:'2026-01-02'}],
   [{...doc,kind:'provider-programme' as const}],[{...doc,kind:'provider-item' as const}]]){
    assert(!confirmCharge(doc.scope,context,doc,docs))
  }
  for(const broken of [{amount:[77.05,113]},{parts:[parts[0],parts[0]]},{amount:[-1,0]},{amount:[77.053,112.99]},
   {parts:[{...parts[0],covered:['drug','admission']},parts[1]]},{checkedAt:'invalid'},{effective:null},{url:'http://example.invalid'}]){
    assert(!validDocument({...doc,...broken}))
  }
  for(const need of ['after insurance','只咨询初诊','想住单人病房','已经完成采集','treatment with intensive care',
    '两次回输','the remaining cost','2026年6月当时的治疗费用','infusion in June 2026','包括进口假体']){
    assert(!confirmCharge(doc.scope,chargeContext(need),doc,[doc]),need)
  }
 }
})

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

test('independently attested non-cell course accepts exact evidence only, even when the total is identical',()=>{
  const lookup=planningIntent('What would one course of cataract care cost in China?')!
  assert.equal(lookup.treatment,'cataract')
  const source=documentFor(lookup.treatment)
  source.scope.inclusions=['complete-course','implant','surgery']
  source.scope.indication=lookup.condition
  source.parts=[]
  const primary=[{document:source,issued:'2026-01-01'}]
  const {scope:s}=source
  const candidate={...independent,issuer:s.institution,branch:s.branch,indication:s.indication,episode:s.episode,
    publication:source.locator,date:primary[0].issued,service:s.service,ward:s.ward,product:s.product,
    included:[...s.inclusions].reverse(),excluded:s.exclusions,amount:source.amount}
  const verified=corroboratePrice(candidate,lookup,primary)
  assert.equal(verified?.digest,source.digest)
  assert.equal(corroboratePrice(candidate,lookup,[]),undefined)
  assert.equal(corroboratePrice(candidate,lookup,[...primary,...primary]),undefined)
  for(const change of [{date:'2026-01-02'},{ward:'single'},{issuer:'Clinic B'},{channel:'public'},{quantity:2},
    {included:['implant']},{unit:'day'},{publication:'another table'},{amount:[source.amount[0]+0.01,source.amount[1]]}]){
    assert.equal(corroboratePrice({...candidate,...change},lookup,primary),undefined)
  }
})
test('completed service, prior diagnosis and possible future travel use different time scopes',()=>{
  for(const q of ['已经完成采集','单采已做完','前几天做了细胞采集','We have already done cell collection.']){
    assert.equal(chargeContext(q).stages.collection,'completed',q)
  }
  for(const q of ['还没完成采集','做完采集以后可以回家吗','I have not yet had cell collection.']){
    assert.notEqual(chargeContext(q).stages.collection,'completed',q)
  }
  for(const q of ['2016年初诊，2026年复发，现在想做CAR T，费用多少？',
    'Last year my lymphoma relapsed. Can I budget for CAR T now?']){
    assert.equal(chargeContext(q).historical,false,q)
  }
})

test('blind clinical request retains the condition and reported recurrence when histology is unresolved',()=>{
  for(const question of [
    '淋巴瘤复发，分型还在复核，来华 CAR-T 的治疗成本呢？',
    'My lymphoma came back after treatment. What is the price of a full course of CAR-T?',
  ]){
    const task=researchTask(planningIntent(question)!)
    assert.equal(task.restriction,'unspecified')
    assert.ok(cellProfile(question)?.planning)
    assert.equal(task.clinical?.disease,'lymphoma')
    assert.equal(task.clinical?.course,'relapsed-or-refractory')
    assert.equal(task.clinical?.subtype,null)
    assert.ok(task.programme?.requested.includes('conditioning'))
    assert.ok(task.programme?.separate.includes('first visit'))
    assert.ok(!JSON.stringify(task).includes(question))
  }
})

test('document coverage is checked on the requested service date, never on a lookalike amount or clinic channel',()=>{
  const now=new Date('2027-01-03T00:00:00.000Z')
  const base={...documentFor('surgery'),through:'2027-03-18'}
  base.scope.inclusions=['surgery','admission']
  base.parts[0].covered=['surgery']
  const charge=(text:string,document:PriceDocument=base,extra:PriceDocument[]=[])=>
    confirmCharge(document.scope,chargeContext(text,now),document,[document,...extra],now)
  for(const ask of ['想了解2027年3月18日的手术费用','手术价格是2024元吗？','Does surgery cost CNY 2023?','Surgery cost in February 2027']){
    assert.ok(charge(ask),ask)
  }
  for(const ask of ['手术报价，2027年3月19日','询问2027年3月的手术费用','surgery fees in April 2027',
    '手术日期2027年2月30日','Surgery in a private international ward','手术想住国际病房']){
    assert.equal(charge(ask),undefined,ask)
  }
  const intl={...base,scope:{...base.scope,ward:'international'}}
  assert.ok(charge('手术想住国际病房',intl))
  const retired={...base,through:'2026-10-31',digest:feeHash('old')}
  assert.ok(charge('手术价格',base,[retired]))
})

test('non-cell requests keep relevant clinical facts and do not treat a technique or a family illness as the diagnosis',()=>{
  for(const text of [
    '患者王先生的乳腺癌为IIA期。咨询质子治疗费用，预算约20万元。','Breast cancer stage IIA. My name is Jane. Is proton therapy available at a cost of CNY 200000?',
  ]){
    const plan=planningIntent(text)!
    const request=researchTask(plan)
    assert.equal(request.treatment,'proton')
    assert.equal(request.condition,'breast_cancer')
    assert.deepEqual(request.history?.stage,['IIA'])
    assert.doesNotMatch(JSON.stringify(request),/王先生|Jane|20万|200000|CNY\s*[\d,]+/i)
  }
  const unknown=researchTask(planningIntent('Family history of lung cancer. How does proton therapy work?')!)
  assert.notEqual(unknown.history?.diagnosis,'lung_cancer')
})

import {courseContract,readIllustration,assessIllustration} from './pricing/courseEstimate.js'
import {treatmentExample} from './pricing/estimateWording.js'
import {readEpisode} from './pricing/episodeSource.js'

const fullTerms=proofText+' 治疗前综合评估 T细胞分离采集 CAR-T细胞制备 清除体内原有淋巴细胞 CAR-T细胞回输与体内扩增 以CAR-T药品生产制备为目的 作为相关药品生产成本 不得按该项目重复收费'
function bundle(i:typeof intent,scale=1) {
  const s=courseContract(i)!
  const fixedCny:Record<string,number>={},resources:Record<string,{low:number;high:number;driver:string}>={}
  Object.keys(s.contract.parts).forEach((k,n)=>{
    const resource=k==='product'?170:n+1
    const low=resource*3500*scale
    if(s.contract.drivers[k].length===1)fixedCny[k]=low
    else resources[k]={low,high:resource*3800*scale,driver:s.contract.drivers[k].at(-1)!}
  })
  return {country:'CN',currency:'CNY',payer:'self-pay',setting:'one unnamed centre',unit:'course',quantity:1,
    ward:s.contract.ward,duration:19,fixedCny,resources,basis:'One standard course accounts for routine testing, delivery and follow up during the specified period.'}
}
test('a complete conditional estimate can be learned, but never as an offer or before report success',()=>isolated(async dir=>{
  await supply(fullTerms)
  const sample=bundle(intent),raw=JSON.stringify({estimate:sample})
  let calls=0
  const logs:KnowledgeStats[]=[]
  const run=(lang:string,cancel=false)=>withReportKnowledge(input(lang),false,async()=>{
    const selected=planningIntent(lang==='zh'?zh:en,'1981-03-17')!
    await planBudget(selected,async opts=>{
      calls++
      const query=JSON.parse(opts.messages[1].content as string)
      assert.deepEqual(query.scenario,courseContract(selected)!.contract)
      assert(!/China Hospital|reviewed price|Carteyva|Shanghai|quotedPrice|\b\d{5}\b/.test(JSON.stringify(query)))
      await opts.feeCapture?.(JSON.stringify({messages:opts.messages}),200,raw)
      return raw
    })
    assert(readIllustration(selected))
    if(cancel)throw Error('cancel')
  },v=>logs.push(v))
  await assert.rejects(run('zh',true))
  assert(!readIllustration(intent))
  await run('zh')
  const item=readIllustration(intent)!
  assert.equal(item.kind,'conditional-self-pay')
  assert.deepEqual(item.cny,(['low','high'] as const).map(k=>Object.values(sample.resources).reduce((v,r)=>v+r[k],0)+Object.values(sample.fixedCny).reduce((v,r)=>v+r,0)))
  assert.equal(logs.at(-1)?.fees?.addedPrices,0)
  assert.equal(logs.at(-1)?.fees?.estimatesAdded,1)
  assert.equal(logs.at(-1)?.fees?.pending,0)
  assert.deepEqual(logs.at(-1)?.fees?.resolved,['treatment-estimate'])
  const key=courseContract(intent)!.key
  const stored=readReview(key)!
  assert.deepEqual(stored.illustration,item)
  assert(!JSON.stringify(stored).includes(sample.basis))
  assert.equal(stored.corroborated.length,0)
  assert.equal(stored.illustration?.response,feeHash(JSON.parse(raw)))
  const english=planningIntent(en)!
  assert.equal(courseContract(english)?.key,key)
  await run('en')
  assert.equal(calls,2)
  assert.equal(logs.at(-1)?.fees?.estimatesReused,1)
  assert.equal(logs.at(-1)?.fees?.modelCalls,0)
  assert.match(treatmentExample(intent,'zh')!.preview,/分型.*估算.*含制剂/)
  assert.match(treatmentExample(english,'en')!.preview,/subtype.*CNY.*including the cell product/i)
  for(const q of [
    '复发淋巴瘤，打算做 CAR-T 需要多少钱？想住单间。',
    '淋巴瘤治疗后复发，问 CAR-T 费用，在外院已完成细胞采集。',
    '复发的淋巴瘤，想知道 CAR-T 治疗费用，只问正式报价。',
    'My lymphoma came back after treatment. How much for CAR-T with ICU and bridging therapy?',
    'Relapsed lymphoma. What does CAR-T cost at Stanford Hospital?',
    'Relapsed lymphoma, CAR-T cost after insurance?',
    'Relapsed lymphoma. CAR-T cost for my 8-year-old child?',
    '复发淋巴瘤，医生说不适用倍诺达，我想问 CAR-T 费用。',
    '复发淋巴瘤，医生已排除B细胞淋巴瘤，CAR-T治疗多少钱？',
    '淋巴瘤治疗后复发，想了解CAR-T评估费用，只问初诊。',
    'Relapsed lymphoma after two lines of therapy, which CAR-T product and how much will I pay?',
    '复发的弥漫大B细胞淋巴瘤，想咨询CAR-T全疗程治疗预算。',
    'Multiple myeloma, relapsed, what does a full CAR-T course cost?',
  ]){
    const altered=planningIntent(q)
    if(altered)assert.equal(readIllustration(altered),undefined,q)
  }
  const file=join(dir,'kb','price-reviews',key+'.json')
  const original=JSON.parse(await readFile(file,'utf8'))
  const damaged=structuredClone(original.item)
  damaged.illustration.parts.pop()
  damaged.revision=feeHash(damaged.illustration)
  await writeFile(file,JSON.stringify({item:damaged,seal:feeHash(damaged)}))
  assert(!readIllustration(intent))
  await writeFile(file,JSON.stringify(original))
  await supply(fullTerms.replace('纳入价格构成','纳入价格构成。增加说明'))
  assert(!readIllustration(intent))
  await run('en')
  assert.equal(calls,3)
  await supply('withdrawn')
  assert(!readIllustration(intent))
}))
test('scenario amounts must be complete, unpooled, positive and arithmetically reproducible',()=>isolated(async()=>{
  await supply(fullTerms)
  const draft=bundle(intent)
  const check=(v:unknown)=>assessIllustration(v,intent,feeHash(v))
  for(const x of [bundle(intent),bundle(intent,2)])assert(check(x))
  const samePrice={...draft,resources:Object.fromEntries(Object.entries(draft.resources).map(([k,r])=>[k,{...r,high:r.low}]))}
  assert(check(samePrice))
  const {support,...without}=draft.resources
  for(const v of [
    {resources:without},{resources:{...draft.resources,monitoring:support}},{fixedCny:{product:draft.fixedCny.product}},
    {resources:{...draft.resources,preparation:{...support,low:123456,high:99}}},{resources:{...draft.resources,conditioning:{...support,low:0}}},
    {payer:'insurance'},{country:'JP'},{ward:'private'},{currency:'USD'},{quantity:2},{unit:'session'},
    {basis:'One product, pooled across hospitals'},{basis:'Prices drawn from the NRDL reimbursement catalogue'},
    {basis:'The range reflects centre and product variation, ward use and routine resource intensity.'},
    {basis:'价格取决于不同医疗机构和所选制剂，常规住院费用也会变化。'},
    {resources:{...draft.resources,support:{...support,driver:'ward-upgrade'}}},
    {fixedCny:{...draft.fixedCny,product:[draft.fixedCny.product,draft.fixedCny.product+1]}},
    {total:[draft.fixedCny.product,draft.fixedCny.product]},{duration:0},{issuer:'A hospital'},{setting:'two sites'},
  ])assert(!check({...draft,...v}),JSON.stringify(v))
  const other=planningIntent('Breast cancer stage IIA. How much does a course of proton therapy cost?')!
  const model=bundle(other)
  assert(!assessIllustration(draft,other,feeHash(draft)))
  assert(assessIllustration(model,other,feeHash(model)))
  assert(!check(model))
  const unknown=planningIntent('淋巴瘤治疗后复发，想了解 CAR-T 费用，单人病房。')!
  assert(!assessIllustration(draft,unknown,feeHash(draft)))
}))
test('an anonymous publication is a dated episode example, never a single charge',()=>{
  const source='1 February 2024 2 min read VitalBridge China headline figure on this written quote : $132,101 for the full treatment episode. '+
    'Line item What it covers Cell collection (leukapheresis) A single episode covering each named service. Cell manufacturing '+
    'Lymphodepleting chemotherapy with all infusions. CAR-T infusion Inpatient stay during monitoring. Side-effect management reserve Required testing panel. The seven lines '+
    '$132,101 does not include. The written quote Families should budget separately for: Pre-admission evaluation for eligibility. Travel and accommodation for family members. Prolonged admission Post-discharge medications Bridging therapy between visits. This is exactly '+
    'Original written quote from a major Chinese hospital All prices shown are in US dollars'
  const checked=new Date().toISOString()
  assert(readEpisode(source,checked))
  for(const invalid of [source+source,source.replace('reserve','fee'),source.replace('Bridging therapy','Other'),source.replace('132,101','132,102'),
    source.replace('Cell manufacturing','without Cell manufacturing'),source.replace('US dollars','SGD'),source+' withdrawn',
    source.replace('CAR-T infusion','<!--CAR-T infusion-->')])assert.equal(readEpisode(invalid,checked),null)
})

test('quantity, modality, site and ward are independent of a matching number',()=>{
  const basic=planningIntent('I need a total knee replacement in China. How much should I plan for?')!
  const robotic=planningIntent('How much is robotic total knee replacement?')!
  assert.equal(basic.treatment,'knee')
  assert.equal(robotic.treatment,'robotKnee')
  assert.notEqual(courseContract(basic)?.key,courseContract(robotic)?.key)
  const standard=planningIntent('单侧全髋关节置换手术总预算是多少？')!
  assert.equal(standard.treatment,'hip')
  assert(!courseContract(planningIntent('双侧全髋关节置换手术多少钱？')!))
  const beam=planningIntent('What is the self-pay cost of 22 fractions of proton therapy for breast cancer?')!
  assert.equal(beam.duration,22)
  const draft=bundle(beam)
  assert(!assessIllustration(draft,beam,feeHash(draft)))
  draft.duration=22
  assert(assessIllustration(draft,beam,feeHash(draft)))
  const changed=planningIntent('What is the self-pay cost of 23 fractions of proton therapy for breast cancer?')!
  assert.notEqual(courseContract(beam)?.key,courseContract(changed)?.key)
  assert(!assessIllustration(draft,changed,feeHash(draft)))
  assert(!courseContract(planningIntent('比较质子和重离子治疗的费用')!))
})
test('partial coverage rules cannot validate a whole episode',()=>isolated(async()=>{
  await supply()
  const draft=bundle(intent)
  assert(!assessIllustration(draft,intent,feeHash(draft)))
}))

test('a conflicting proposal gets one blind repair and only the repaired resources are stored',()=>isolated(async()=>{
  await supply(fullTerms)
  const sample=bundle(intent),mixed=structuredClone(sample)
  mixed.basis='The cost range reflects centre and product variation, ward use and routine resource intensity.'
  mixed.fixedCny.product+=273
  const result=JSON.stringify({estimate:sample})
  const rejected=JSON.stringify({estimate:mixed})
  const reports:KnowledgeStats[]=[]
  let calls=0
  await withReportKnowledge(input('zh'),false,()=>planBudget(intent,async opts=>{
    calls++
    const sent=JSON.stringify(opts.messages)
    assert(!sent.includes(String(mixed.fixedCny.product)))
    assert(!sent.includes('product variation'))
    const out=calls===1?rejected:result
    await opts.feeCapture?.(sent,200,out)
    return out
  }),st=>reports.push(st))
  assert.equal(calls,2)
  assert.equal(reports[0].fees?.estimatesAdded,1)
  assert.equal(reports[0].fees?.rejected,1)
  assert.equal(readIllustration(intent)?.response,feeHash(JSON.parse(result)))
  assert.notEqual(readIllustration(intent)?.response,feeHash(JSON.parse(rejected)))
}))
test('persistent disagreement leaves the gap open, the rest of the report available and no new estimate',()=>isolated(async()=>{
  await supply(fullTerms)
  let calls=0
  const reports:KnowledgeStats[]=[]
  await withReportKnowledge(input('zh'),false,async()=>{
    const sample=bundle(intent)
    sample.basis='Prices can differ by manufacturer or hospital.'
    await planBudget(intent,async()=>{calls++;return JSON.stringify({estimate:sample})})
    assert(!readIllustration(intent))
    return {completeVisit:true}
  },st=>reports.push(st))
  assert.equal(calls,2)
  assert.equal(reports[0].fees?.estimatesAdded,0)
  assert.equal(reports[0].fees?.pending,1)
  assert(!readIllustration(intent,true))
}))

test('a service-only estimate binds the facility and ward, multiplies only bed-days and cannot price a product',()=>isolated(async()=>{
  await supply(fullTerms)
  const selected={...intent,programme:{
    id:'case-example',provider:'Example care centre',department:'Cell therapy',product:'example-cell-product',
    indication:'adult with confirmed eligibility',channel:'international self-pay',facility:'Private hospital',
    ward:'dedicated' as const,terms:feeHash('dedicated rooms'),
  }}
  const request=researchTask(selected)
  assert.equal(request.estimateFormat?.ward,'dedicated')
  assert(request.estimateFormat?.bedDayCny)
  assert(!Object.hasOwn(request.estimateFormat!.fixedCny,'product'))
  const example=bundle(selected)
  const {bed,...fixedCny}=example.fixedCny
  const candidate={...example,bedDayCny:bed,fixedCny,setting:'one specified centre'}
  const charge=(v:typeof candidate)=>assessIllustration(v,selected,feeHash(v))
  const x=charge(candidate)!
  assert.equal(x.kind,'services-only')
  const daily=x.parts.find(p=>p.code==='bed')!
  assert.deepEqual(daily.cny,Array(2).fill(bed*candidate.duration))
  assert.equal(daily.quantity,candidate.duration)
  assert(!x.parts.some(p=>p.code==='product'))
  const longer=charge({...candidate,duration:candidate.duration+1})!
  assert.deepEqual(longer.cny,x.cny.map(n=>n+bed))
  assert(!charge({...candidate,bedDayCny:0}))
  for(const extra of ['bed','product','monitoring']){
    const order={...candidate,fixedCny:{...fixedCny,[extra]:bed}}
    assert(!charge(order))
  }
  assert(!assessIllustration(candidate,intent,feeHash(candidate)))
  assert(!charge({...candidate,setting:'one unnamed centre'}))
  for(const change of [{terms:feeHash('new ward')},{provider:'Other centre'},{channel:'public clinic'},
    {department:'Other department'},{product:'other product'}]){
    const alt={...selected,programme:{...selected.programme,...change}}
    assert.notEqual(courseContract(alt)?.key,courseContract(selected)?.key)
  }
}))
