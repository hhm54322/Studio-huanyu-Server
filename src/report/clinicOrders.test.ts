import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { compactPlanExplanation } from './patientContent.js'
import { total } from './aningBudget.js'
import { restoreDailyLiving } from './pricing/living.js'
import { useSelfPayEpisode } from './archiveEstimates.js'
import { clinicOrder } from './pricing/clinicOrders.js'
import { orderMatch, orderKinds, type OrderKind } from './pricing/orderMatch.js'
import { OrderLedger, chargeCents } from './pricing/orderLedger.js'
import { orderIds, orderUrl, orderRate, parseOrderPage, refreshOrders } from './pricing/orderCatalog.js'
import { capture, publishCopies } from './pricing/regionalCollection.js'
import { PublicSourceError, curlFailure } from './pricing/publicDocument.js'
import { knownRecordsVisit } from './pricing/episodeBudget.js'
import type { Episode } from './pricing/episode.js'
import { cellProfile,requestedInternationalCourse } from './pricing/cellScope.js'
import { courseBoundElsewhere } from './pricing/publishedCourse.js'
import type { GeneratedReport } from './types.js'
import { providerBoundDraft } from './pricing/rangeBasis.js'
import { SourceStore } from './pricing/refresh.js'

test('a single plan explains the same decision once without deleting a different qualifier or a second option',()=>{
  for(const phrase of ['实际术式由外科医生评估。','The surgeon will discuss the operation.']){
    const base={singlePlan:true,standardDescription:phrase,planComparison:phrase,message:'',alternativeCny:null}
    const draft={...base}
    compactPlanExplanation(draft)
    assert.equal(draft.standardDescription,undefined)
    assert.equal(draft.planComparison,phrase)
    const intro={...base,planComparison:'',message:'First review. '+phrase}
    compactPlanExplanation(intro)
    assert.equal(intro.standardDescription,undefined)
    for(const v of [{...base,singlePlan:false},{...base,planComparison:phrase+' Extra conditions.'},
      {...base,message:'Not '+phrase,planComparison:''},{...base,alternativeCny:[1,2] as [number,number]}]){
      compactPlanExplanation(v)
      assert.equal(v.standardDescription,phrase)
    }
  }
})

const saved=process.env.REPORT_SOURCE_DIR
let dir:string
before(async()=>{dir=await mkdtemp(join(tmpdir(),'clinical-prices-'));process.env.REPORT_SOURCE_DIR=dir})
after(async()=>{
  if(saved===undefined)delete process.env.REPORT_SOURCE_DIR
  else process.env.REPORT_SOURCE_DIR=saved
  await rm(dir,{recursive:true,force:true})
})
function bill(kind:OrderKind,cn=true){
  const sessions:Partial<Record<OrderKind,number>>={consolidation:30,breastAdjuvant:25,concurrentPlatinum:33}
  const b=clinicOrder({kind,fractions:sessions[kind]},cn)
  assert.ok(b,kind)
  return b
}
function draft(disease:string,standard:string,...rows:string[]):Episode {
  return {disease,standard,standardNote:'',alternative:'',alternativeNote:'',alternativeCny:null,
    medical:rows.map(item=>({item,note:'',cny:null})),costAdvice:'',extras:[]}
}
test('each bilingual order reconciles to exact service quantities and one self-pay channel',()=>{
  const expected:Record<OrderKind,number[]>={
    recordsVisit:[60,60],paediatricReview:[60,60],thoracicAssessment:[193,193],
    stagingReview:[8428.88,8428.88],concurrentPlatinum:[54015.34,54015.34],
    consolidation:[750128.38,750128.38],cranialAndOral:[25879.48,25879.48],
    inductionResection:[42794.98,43196.98],breastPerioperative:[622282.64,622684.64],
    breastAdjuvant:[59569.88,59971.88],
  }
  for(const kind of orderKinds)for(const cn of [true,false]){
    const b=bill(kind,cn)
    assert.deepEqual(total(b.medical),expected[kind],kind)
    assert.equal(b.basis.kind,'self-pay')
    assert.equal(b.basis.basis,'tariff')
    assert.ok(b.basis.digest&&b.basis.checkedAt&&b.basis.clinicalSources?.length)
    const lines=b.basis.lines!
    assert.equal(new Set(lines.map(x=>x.code)).size,lines.length)
    assert.ok(lines.length>1)
    for(const unit of lines){
      assert.match(unit.url!,kind==='consolidation'?/https:\/\/www\.(zchospital\.com|zjszsyy\.com\.cn)\//:/https:\/\/www\.pkufh\.com\//)
      assert.match(unit.digest!,/^[a-f0-9]{64}$/)
      assert.ok(unit.unit&&unit.checkedAt&&unit.item&&b.medical.some(r=>r.item===unit.item))
      assert.ok(!/慈善|试验|自备|赠药|IIT-|IND-/.test(unit.sku??''))
    }
    for(const row of b.medical) {
      assert.equal(row.billing,'separate')
      const units=lines.filter(x=>x.item===row.item)
      assert.ok(units.length)
      const checks=[0,1].map(i=>units.reduce((a,u)=>a+Math.round((u.rate*u.quantity[i]*(u.factor??1)+1e-8)*100),0)/100)
      assert.deepEqual(row.cny,checks,kind)
    }
    const {basis,...patient}=b
    if(!cn)assert.doesNotMatch(JSON.stringify(patient),/\p{Script=Han}/u)
  }
})
test('provider-bound tariffs cannot enter the shared model-estimate path',()=>{
  assert.ok(providerBoundDraft(bill('recordsVisit')))
  assert.ok(providerBoundDraft(bill('consolidation',false)))
  assert.ok(providerBoundDraft({standard:'Another City Hospital treatment package',medical:[]}))
  assert.ok(providerBoundDraft({standard:'专家门诊',medical:[{facility:'甲市妇幼保健院'}]}))
  assert.equal(providerBoundDraft({standard:'公立三级医院普通部初诊',medical:[{item:'挂号费'}]}),false)
  assert.equal(providerBoundDraft({standard:'Consultation at a public hospital',medical:[{item:'Consultation'}]}),false)
})
test('course caps are not extra charges, scheduled fractions, or drug quantities',()=>{
  const b=bill('concurrentPlatinum')
  const row=(name:string)=>b.basis.lines!.find(r=>r.code===name)!
  assert.deepEqual(b.quantity,[33,33])
  assert.deepEqual(row('imrt').quantity,[24,24])
  assert.ok(!row('imrtLimit'))
  assert.deepEqual(row('cisplatin').quantity,[32,32])
  assert.equal(row('cisplatin').rate,7.75)
  assert.deepEqual(row('infusion').quantity,[2,2])
  const lung=bill('consolidation')
  const medicine=lung.basis.lines!.find(r=>r.code==='durvalumab')!
  assert.match(medicine.sku!,/500mg/)
  assert.deepEqual(medicine.quantity,[39,39])
  assert.equal(chargeCents(medicine,0),70540080)
  const cis=lung.basis.lines!.find(r=>r.code==='zCis')!
  assert.equal(cis.unit,'mg')
  assert.equal(chargeCents(cis,1),36966)
  for(const qty of [0,1.5,Infinity,-2,Number.MAX_SAFE_INTEGER]){
    assert.equal(chargeCents({...cis,quantity:[qty,qty]},0),undefined)
  }
  for(const kind of ['concurrentPlatinum','consolidation','breastAdjuvant'] as const){
    assert.equal(clinicOrder({kind,fractions:38},true),undefined)
  }
  const surgery=bill('inductionResection')
  assert.deepEqual(surgery.basis.lines!.filter(l=>l.factor).map(l=>[l.code,l.factor]),[['chestNodes',0.7]])
  assert.equal(surgery.basis.lines!.find(l=>l.code==='stapler')?.quantity[0],1)
  assert.equal(orderRate('pkufh','durvalumab'),undefined)
  assert.equal(orderRate('zhejiangCancer','cisplatin'),undefined)
})
test('wrong issuers, repeat charges and billing both a visit and MDT cannot be published',()=>{
  const {medical,basis,...text}=bill('recordsVisit')
  for(const bad of [
    (b:OrderLedger)=>b.group('drug','d',['durvalumab',39]),
    (b:OrderLedger)=>b.group('office','visit',['visit'],['visit']),
    (b:OrderLedger)=>b.group('visit','office plus MDT',['teamVisit',2],['visit']),
    (b:OrderLedger)=>b.group('radiation','cap alone',['imrtLimit']),
    (b:OrderLedger)=>b.surgery('breast','incompatible','mastectomy','chestNodes',true),
    (b:OrderLedger)=>b.group('stay','reversed',['bed',[8,3]]),
    (b:OrderLedger)=>b.rule('zjGeneralBeam'),
  ]){
    const b=new OrderLedger('pkufh')
    b.group('test','one test',['alt'])
    bad(b)
    assert.equal(b.finish('check',text),undefined)
  }
})
test('discussing records in one visit is not a second pathology service or a full treatment',()=>{
  const zh='我有淋巴瘤，只想来华血液科初诊，把已有的检查报告带给医生看，门诊费用多少钱？'
  const en='What does one haematology consultation to discuss my existing reports cost?'
  for(const [lang,q] of [['zh',zh],['en',en]]){
    const result=knownRecordsVisit(q,lang)
    assert.ok(result)
    assert.deepEqual(total(result.budget.medical),[60,60])
    assert.equal(result.budget.medical.length,1)
    assert.deepEqual(result.episode.basis.related?.map(line=>[line.code,line.rate]),[['slides',300]])
    assert.ok(!result.episode.basis.lines?.some(l=>l.code==='slides'))
    assert.equal(result.budget.schedule?.reviewOnly,true)
    assert.match(result.budget.costAdvice,/300/)
    assert.equal(result.budget.alternativeCny,null)
  }
  for(const extra of ['另加独立病理会诊','到华西医院','在上海看','只看国际部','需重新取样和补查','安排线上会诊']){
    assert.equal(knownRecordsVisit(zh+extra,'zh'),undefined,extra)
  }
  for(const extra of [' At a different hospital.',' Plus a formal second reading of my slides.',
    ' Include new tests and a written opinion.',' I need a video consultation.',' What is the full cost of treatment separately?']){
    assert.equal(knownRecordsVisit(en+extra,'en'),undefined,extra)
  }
  assert.equal(knownRecordsVisit(en,'en',new Date().toISOString().slice(0,10)),undefined)
})
test('an unavailable optional review fee cannot remove an independently priced visit',async()=>{
  const file=join(dir,orderRate('pkufh','slides')!.id+'.json')
  await writeFile(file,JSON.stringify({status:'failed',reason:'structure'}))
  try{
    const plan=bill('recordsVisit')
    assert.deepEqual(total(plan.medical),[60,60])
    assert.ok(!plan.basis.related)
    assert.doesNotMatch(plan.advice,/300|undefined/)
    assert.equal(clinicOrder({kind:'concurrentPlatinum',fractions:33},true),undefined)
  }finally{await rm(file)}
})
test('replacing a historical treatment with an assessment cannot mark full-trip amounts as nightly rates',()=>{
  const b={...draft('乳腺癌','全切手术','初诊','手术方式'),
    living:[['住宿',300,800],['市内交通',40,120],['餐饮',120,300]].map(([item,a,c])=>({
      item:String(item),cny:[+a*21,+c*21],note:'CNY '+a+'–'+c+' × 21 天 · 普通档'
    })),reminders:[],message:'',stay:'',course:'',disease:'乳腺癌'} as unknown as GeneratedReport['aning']['budget']
  b.living.push({item:'签证与保险',cny:[1500,6000],note:'单次'})
  const q='刚确诊，想了解初步方案和费用'
  const age=(new Date().getUTCFullYear()-10)+'-01-02'
  assert.ok(useSelfPayEpisode(b,'zh',q,age))
  assert.equal(!!b.schedule?.dailyLiving,false)
  restoreDailyLiving(b,'zh',q)
  assert.equal(b.schedule?.dailyLiving,true)
  assert.deepEqual(b.living.map(r=>r.cny),[[300,800],[40,120],[120,300],[1500,6000]])
  assert.deepEqual(total(b.medical),[60,60])
  assert.ok(!/放疗|全切/.test(b.standard))
})
test('treatment matching uses confirmed context and does not reassign a named quote or upgrade a symptom',()=>{
  const symptom=draft('疑似肺癌，分期待明确','分期评估','分期检查')
  assert.equal(orderMatch(symptom,'最近一直气喘和咳嗽，胸部不适。')?.kind,'thoracicAssessment')
  for(const text of ['我自述肺癌，未分期，先咨询。','已确诊为肺癌，咳嗽，想了解治疗费用。','只问诊不拍片','咳嗽，已在瑞金医院付费']){
    assert.equal(orderMatch(symptom,text),undefined)
  }
  const b=draft('鼻咽癌','同步放化疗','放疗','顺铂化疗')
  const q='鼻咽癌 II 期，想了解来华做同步放化疗的预算'
  assert.equal(orderMatch(b,q)?.kind,'concurrentPlatinum')
  for(const text of ['。每周给药','。卡铂方案','。不做放疗','。正在临床试验','。质子放疗','。在成都治疗','。只想知道每支药的价格']){
    assert.equal(orderMatch(b,q+text),undefined,text)
  }
  assert.equal(orderMatch({...b,standardNote:'广州某医院报价单'},q),undefined)
  assert.equal(orderMatch(b,q,null,'signed-contract'),undefined)
  const l=draft('NSCLC with brain metastases','Targeted therapy plus whole brain radiation','Radiation','Targeted therapy')
  const positive='EGFR L858R lung adenocarcinoma with brain metastases. Please estimate the cost of treatment in China.'
  assert.equal(orderMatch(l,positive)?.kind,'cranialAndOral')
  for(const x of [' EGFR negative.',' First month only.',' Plus 5 fractions of SBRT.',' Already had radiation.',' Gefitinib.',' 12 months.']){
    assert.equal(orderMatch(l,positive+x),undefined,x)
  }
})
test('CAR-T requests distinguish an assessment, a conditional package, transformation and an incompatible lineage',()=>{
  const match=requestedInternationalCourse
  const q='My follicular lymphoma transformed into DLBCL and relapsed. What would one full CAR-T course including the product and hospital stays cost?'
  assert.equal(match(q),undefined)
  const transformed=q.replace('relapsed','relapsed after two lines of treatment')
  assert.equal(match(transformed),undefined)
  assert.equal(cellProfile(transformed)?.transformed,true)
  assert.equal(cellProfile(transformed)?.comparison,true)
  assert.equal(cellProfile(transformed)?.showOffer,false)
  assert.equal(cellProfile(transformed)?.showDrug,false)
  assert.equal(match('淋巴瘤复发，想在上海做 CAR-T，费用怎么样？'),undefined)
  assert.equal(match('淋巴瘤复发后，想了解来华做 CAR-T 的评估和费用。'),undefined)
  for(const s of [q.replace('transformed into','or'),q.replace('transformed into','has not transformed into'),
    'I have relapsed T-cell lymphoma. How much is CAR-T?',
    'Relapsed marginal zone lymphoma. What is the total cost of one CAR-T course in China?',
    'I previously received CAR-T for relapsed DLBCL. How much is another CAR-T course?',
    'Relapsed B-ALL. I do not want CAR-T. How much is a consultation?',
    'Relapsed lymphoma. How much is the CAR-T product only?',
    '淋巴瘤复发，只问 CAR-T 初诊评估费。','淋巴瘤复发，想了解在其他医院做 CAR-T 的全部费用。',
    '淋巴瘤复发，在公立医院做 CAR-T 要多少治疗费？','儿童淋巴瘤复发，来中国做 CAR-T 的费用？']){
    assert.equal(match(s),undefined,s)
  }
  const historic=draft('B-ALL','CAR-T','Cell product','Two admissions')
  const bound=(name:string,kind='self-pay')=>courseBoundElsewhere({
    budget:{...historic,standardNote:name},pricing:{budgetBasis:{kind}},
  } as GeneratedReport['aning'])
  assert.equal(bound('International self-pay illustration, not a hospital quote.'),false)
  assert.equal(bound('Price from Hope University Hospital.'),true)
  assert.equal(bound('上海某肿瘤医院'),true)
  assert.equal(bound('','partner'),true)
})


const page=(body:string,delta:number=0)=>({
  doc:body,digest:createHash('sha256').update(body).digest('hex'),
  checkedAt:new Date(Date.now()-delta).toISOString(),
})
const columns=(tag:string,values:string[])=>'<tr>'+values.map(v=>'<'+tag+'>'+v+'</'+tag+'>').join('')+'</tr>'
function drugTable(amount:string,extra=''){
  const row=columns('td',['◇●(英飞凡)度伐利尤单抗注射液','500mg/10ml*1支','支','美国CatalentCTSLLC',amount,'丙','西药费'])
  return '<title>浙江省肿瘤医院</title>价格查询<table>'+
    columns('th',['名称','规格','单位','产地','零售价','医保等级','类型'])+row+(extra==='repeat'?row:extra)+'</table>'
}
test('an amount may change but the active institution, unit, formulation, manufacturer and channel cannot',()=>{
  const doc=drugTable('17487.50')
  const parse=(html:string)=>parseOrderPage('orderDurvalumab',page(html))?.prices.durvalumab
  assert.equal(parse(doc),17487.5)
  for(const broken of [
    doc.replace('浙江省肿瘤医院','别处'),doc.replace('500mg','120mg'),doc.replace(/支/g,'盒'),
    doc.replace('英飞凡','慈善供药'),doc.replace('◇●','(自备)'),doc.replace('Catalent','Other'),
    doc.replace('丙','甲'),doc.replace('零售价','医保报销价'),doc.replace('17487.50','0'),
    doc.replace('17487.50','1–1000'),doc.replace('17487.50','17,487.50/毫克'),
    drugTable('1','repeat'),'<template>'+doc+'</template>',doc+'本表已停止执行',
  ])assert.equal(parse(broken),undefined)
  const rates=columns('th','项目编码|项目名称|计价单位|价格|项目内涵|除外内容|收费依据|国家医保编码|北京医保编码|价格分类|计价说明|备注|服务产出|价格构成|可收费耗材'.split('|'))
  const office='<title>药品及医疗服务项目价格查询-北京大学第一医院</title>本界面所显示的药品'+
    '<li class="currentLetter"><a>医疗服务项目</a></li><table>'+rates+
    columns('td',['AAAA0005YB3','门诊诊查费(普通门诊)','次','58.00','','','京医保发2026-6号京医保发2025-23号',
      '011102020010000','AAAA0005YB3','政府指导价','','','','',''])+'</table>'
  assert.deepEqual(parseOrderPage('orderVisit',page(office))?.prices,{visit:58})
  for(const invalid of [office.replace('普通门诊','国际门诊'),office.replace('>医疗服务项目<','>医用材料<'),
      office.replace('普通门诊','普通门诊含阅片'),office.replace('>次<','>人次<'),office.replace('政府指导价','政府指导价（限本地医保）')]){
    assert.equal(parseOrderPage('orderVisit',page(invalid)),null)
  }
})
test('the maintenance path verifies the original URL and two independent parses, never submitted fees',async()=>{
  const key='orderDurvalumab'
  const body=drugTable('19002.30')
  assert.ok(orderIds.includes(key))
  await assert.rejects(capture('somewhere-else'),/Unknown public page/)
  const times=[8000,7000]
  const captured=await capture(key,async url=>{
    assert.equal(url,orderUrl(key))
    return page(body,times.shift())
  })
  assert.deepEqual(times,[])
  const file=join(dir,key+'.json')
  assert.equal(await publishCopies({...captured,url:'https://invalid.example'}),null)
  assert.equal(await publishCopies({...captured,copies:[page(body,6000),page(drugTable('1'),5000)]}),null)
  assert.equal(await publishCopies({...captured,copies:[page(body,5000),page(body,6000)]}),null)
  assert.equal(await publishCopies({...captured,copies:[page(body,5000),page(body,-500000)]}),null)
  await assert.rejects(publishCopies({...captured,copies:[page(body),{...page(body),doc:drugTable('3')}]}))
  assert.equal(orderRate('zhejiangCancer','durvalumab')?.rate,18087.2)
  assert.equal((await publishCopies(captured))?.id,key)
  assert.equal(orderRate('zhejiangCancer','durvalumab')?.rate,19002.3)
  const updated=bill('consolidation',false)
  assert.deepEqual(updated.medical[6].cny,[741089.7,741089.7])
  assert.equal(await publishCopies(captured),null)
  const state=JSON.parse(await readFile(file,'utf8'))
  assert.equal(state.lastGood.checkedAt,captured.copies[1].checkedAt)
  assert.equal(state.regionalCheck.first,captured.copies[0].digest)
  assert.equal(state.regionalCheck.second,captured.copies[1].digest)
  await writeFile(file,JSON.stringify({...state,lastGood:{...state.lastGood,prices:{durvalumab:9}}}))
  assert.equal(orderRate('zhejiangCancer','durvalumab'),undefined)
  assert.equal(clinicOrder({kind:'consolidation',fractions:30},true),undefined)
  await rm(file)
})
test('an origin outage preserves dates, while a withdrawn presentation invalidates only its orders',async()=>{
  const start=orderRate('zhejiangCancer','durvalumab')!
  const seen:string[]=[]
  const result=await refreshOrders(async url=>{
    seen.push(url)
    throw new PublicSourceError('ECONNREFUSED')
  },['orderDurvalumab','orderZCis'])
  assert.deepEqual(result,['orderDurvalumab','orderZCis'])
  assert.deepEqual([...new Set(seen)],[start.url])
  assert.deepEqual(orderRate('zhejiangCancer','durvalumab'),start)
  const key='orderDurvalumab'
  await refreshOrders(async()=>page(drugTable('1').replace('500mg','120mg')),[key])
  assert.equal(orderRate('zhejiangCancer','durvalumab'),undefined)
  assert.equal(clinicOrder({kind:'consolidation',fractions:30},false),undefined)
  assert.ok(bill('concurrentPlatinum'))
  let calls=0
  await refreshOrders(async()=>page(drugTable(++calls===1?'17000':'17001')),[key])
  assert.equal(calls,2)
  assert.equal(orderRate('zhejiangCancer','durvalumab'),undefined)
  assert.deepEqual(await refreshOrders(async()=>page(drugTable('17001')),[key]),[])
  assert.equal(orderRate('zhejiangCancer','durvalumab')?.rate,17001)
  await rm(join(dir,key+'.json'))
})
test('a transport reset may use another verified publication, a certificate error cannot',()=>{
  const error=Object.assign(new Error('curl'),{code:35,stderr:'OpenSSL: Connection reset by peer'})
  assert.equal((curlFailure(error) as PublicSourceError).reason,'ECONNRESET')
  const tls=Object.assign(new Error('curl'),{code:35,stderr:'SSL certificate problem'})
  assert.equal(curlFailure(tls),tls)
})
test('a prior publication cannot be imported after a later withdrawal or overwrite a concurrent poll',async()=>{
  const store=new SourceStore<typeof source>(()=>dir)
  const source=page('valid',50000)
  const key='history'
  assert.ok(await store.refresh(key,async()=>source))
  const identity=(p:typeof source)=>p.digest
  const first=page('valid',9000),second=page('valid',8000)
  const stop=store.refresh(key,async()=>null)
  assert.equal(await store.importPair(key,first,second,identity),null)
  await stop
  assert.equal(await store.importPair(key,first,second,identity),null)
  assert.equal(store.local(key),null)
})
