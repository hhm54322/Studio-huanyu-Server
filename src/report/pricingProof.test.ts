import {test} from 'node:test'
import assert from 'node:assert/strict'
import {planningIntent,chargeContext} from './pricing/planScope.js'
import {cellProfile,cellReview} from './pricing/cellScope.js'
import {courseAdvice} from './pricing/planView.js'

// Report IDs and prices are deliberately absent from the input classifier.
const original='淋巴瘤治疗后复发，想了解CAR-T的评估与费用，是否要在中国一直等到回输？'
const alternates=[
  '淋巴瘤治疗后复发，想来华做 CAR-T，要多少钱？我想住单人病房。',
  '淋巴瘤治疗后复发，想了解 CAR-T 费用，我已经在本地完成了细胞采集。',
  '淋巴瘤治疗后复发，想了解 CAR-T 评估与费用，预算要包含桥接治疗和 ICU 费用。',
  'My lymphoma is relapsed. What does CAR-T treatment cost with a private room and bridging therapy included?',
  'Relapsed lymphoma, I need the price of CAR-T in a private international ward in China.',
  'Relapsed lymphoma. CAR-T cost at Stanford Hospital?',
  '淋巴瘤治疗后复发，想了解倍诺达CAR-T的治疗费',
  '复发的淋巴瘤，我只想问CAR-T初诊费用。',
  '复发淋巴瘤，2026年6月回输的 CAR-T 当时全疗程费用是多少？',
  '淋巴瘤复发，想了解CAR-T治疗费用，明确不适用倍诺达。',
  '复发淋巴瘤想了解 CAR-T 费用，医生已排除 B 细胞淋巴瘤。',
]
test('a different bill or a different period cannot share the ordinary prospective course',()=>{
  const ordinary=planningIntent(original)
  assert.ok(ordinary)
  const reused=alternates.filter(q=>JSON.stringify(planningIntent(q))===JSON.stringify(ordinary))
  assert.deepEqual(reused,[])
})

test('scope must differ semantically and in the displayed guidance even when fingerprinting is disabled',()=>{
  const ordinary=planningIntent(original)!
  const semantic=(input:string)=>{
    const {context,...info}=planningIntent(input)!
    const {identity,...rest}=context
    return {...info,context:rest}
  }
  assert.equal(ordinary.purpose,'course')
  const intended=[
    ['specified',/单人病房/],['remaining',/后续阶段/],['specified',/桥接.*重症监护/],
    ['specified',/private room.*bridging therapy/],['specified',/international ward/],
    ['specified',/chosen hospital/],['specified',/你提到的制剂/],
    ['visit',null],['historic',/原医院.*清单/],['specified',/排除的制剂/],['specified',/已排除 B 细胞/],
  ] as const
  for(const [i,q] of alternates.entries()){
    const actual=planningIntent(q)!
    assert.notDeepEqual(semantic(q),semantic(original))
    assert.equal(actual.purpose,intended[i][0],q)
    assert.ok(!cellProfile(q)?.canBill&&!cellProfile(q)?.showOffer)
    const text=courseAdvice(q,/[一-龥]/.test(q)?'zh':'en')
    const match=intended[i][1]
    if(match)assert.match(JSON.stringify(text),match,q)
    else assert.equal(text,undefined)
    assert.equal(cellReview(q)?.showDrug,i===6,q)
  }
})
test('similar wording across languages preserves inclusion, exclusion and already-completed constraints',()=>{
  for(const q of ['我还没做单采，想住单人间，包括桥接治疗，不含重症监护',
    'No prior cell collection. I need a private room with bridging therapy, excluding ICU.']){
    const s=chargeContext(q)
    assert.notEqual(s.stages.collection,'completed',q)
    assert.ok(s.ward.includes('single'),q)
    assert.equal(s.stages.bridging,'include',q)
    assert.equal(s.stages.intensive,'exclude',q)
  }
})
test('eligible indication alone never overrides a different scope or past bill',()=>{
  const stem='Relapsed B-ALL after two lines. Full cost of a CAR-T course at SinoUnited'
  assert.ok(cellProfile(stem)?.canBill)
  for(const suffix of [' in a private room',' with bridging therapy',' in June 2026',' after insurance',
    ' with intensive care',' after I already had cell collection',' excluding hospital stays']){
    assert(!cellProfile(stem+suffix)?.canBill,suffix)
  }
})

import {readSchedule} from './pricing/publicTariffs.js'
import {validDocument} from './pricing/planningTypes.js'
import {researchIndexes} from './pricing/planningSources.js'
import {cellConsultation} from './pricing/cellVisit.js'
import {internationalVisits,chinaDay} from './pricing/internationalVisits.js'
import {restoreCourseQuote} from './pricing/publishedCourse.js'
import type {GeneratedReport} from './types.js'

test('translated archived visit labels cannot suppress an active receipt or restore the prior price',()=>{
  const need='Recurrent lymphoma, how much for a first assessment and CAR-T?'
  const profile=cellProfile(need)!
  const notice=internationalVisits.imsLymphoma
  const checkedAt=new Date().toISOString(),date=chinaDay(Date.now())
  const source=(amount:number,rev:string)=>({id:'imsLymphoma',url:notice.url,checkedAt,digest:rev.repeat(64),
    summary:notice.zh,summaryEn:notice.en,visitRates:[{clinic:'国际医疗(血液科)',cny:amount,date}]})
  for(const lang of ['zh','en'] as const){
    const old=source(523,'e'),current=source(879,'c')
    const plan=cellConsultation(lang,need,profile,[old])!
    const report={aning:{budget:plan.budget,world:{routes:[{}]},team:plan.sites,pricing:{references:[old],flags:[],
      budgetBasis:{kind:'posted',source:old.id,digest:old.digest,checkedAt}}}} as unknown as GeneratedReport
    const b=report.aning.budget,standard=b.standard
    b.standard+=' · '+(lang==='zh'?'仅评估':'Assessment only')
    restoreCourseQuote(report,lang,[current],need)
    assert.equal(b.standard,standard)
    assert.deepEqual(b.medical[0].cny,current.visitRates.map(z=>z.cny).flatMap(n=>[n,n]))
    restoreCourseQuote(report,lang,[],need)
    assert.equal(b.medical[0].cny,null)
  }
})
test('municipal limits have their own origin, period and units. No amount can promote them to a hospital bill',()=>{
  const checkedAt=new Date().toISOString()
  const policy={checkedAt,doc:'湖北省医疗保障局 效力状态有效 上述4项价格项目实行政府指导价 全省最高限价 在汉部省属三级公立医疗机构、军队医疗机构执行省级最高限价。本通知自2025年1月1日起执行'}
  const sheet=(price:number)=>({checkedAt,doc:'武汉市人民政府门户网站 发布日期：2025-01-01 配套项目包括细胞治疗评估和方案制定费'+price+'元/次、自体T细胞回输治疗费（常规）501元/次、自体T细胞回输治疗费（特殊）901元/次、血液样本冷冻存储费701元/次。'})
  const first=readSchedule('wuhanCellLimits',[policy,sheet(111)])
  const renewed=readSchedule('wuhanCellLimits',[policy,sheet(113)])
  assert.ok(first&&renewed)
  assert.notEqual(first.digest,renewed.digest)
  assert.equal(first.units.length,4)
  assert(first.units.every(u=>u.unit==='occurrence'&&!validDocument(u)))
  assert.equal(validDocument(first),undefined)
  for(const doc of [sheet(111).doc.replace('元/次','元/天'),sheet(111).doc+sheet(112).doc,sheet(111).doc+'已失效',
    sheet(111).doc.replace('2025','2001'),sheet(111).doc.replace('血液样本冷冻存储费','住院费')]){
    assert.equal(readSchedule('wuhanCellLimits',[policy,{checkedAt,doc}]),null)
  }
  assert.deepEqual(researchIndexes('https://example.invalid/claims','CAR-T'),[])
  assert.deepEqual(researchIndexes('NHSA','dental'),[])
  assert.deepEqual(researchIndexes('PUMCH','CAR-T'),['clinicBillingNotice'])
})

test('uncertain pathology, a negative target and a rejected medicine are not interchangeable',()=>{
  for(const s of ['医生还没排除 B 细胞淋巴瘤','医生只排除了弥漫大B细胞淋巴瘤','B细胞的可能性待排','未证实B细胞淋巴瘤',
    'The team has not ruled out B-cell lymphoma','Negative for CD19','CD19阴性']){
    const q=original+' '+s
    const c=chargeContext(q)
    assert.equal(c.excludedB,false,s)
    assert.ok(c.unconfirmedB||c.targetConflict,s)
    assert.doesNotMatch(courseAdvice(q,'en')?.preview??'',/you said B-cell lymphoma was ruled out/i)
    assert.ok(!cellProfile(q)?.showDrug&&!cellProfile(q)?.canBill)
  }
  for(const s of ['医生说不能用倍诺达','我不想要倍诺达','倍诺达过敏','Carteyva is not an option.',
    'I cannot take Carteyva.',"We don't want relma-cel",'I am allergic to Carteyva.']){
    const q=original+' '+s
    assert.ok(!cellProfile(q)?.showDrug,s)
    assert.equal(planningIntent(q)?.restriction,'excluded',s)
  }
})
test('negative history is not a completed stage and unwanted services stay out of the quote',()=>{
  for(const s of ['I had not had cell collection.',"I haven't had cell collection",'没做过细胞采集','还没做单采']){
    assert.notEqual(chargeContext(s).stages.collection,'completed',s)
  }
  for(const s of ['No bridging therapy required.','不要把桥接治疗算进来','不包括桥接治疗','Without bridging therapy']){
    assert.equal(chargeContext(s).stages.bridging,'exclude',s)
  }
  for(const s of ['I am not considering a private room','不需要单人病房','No private room']){
    assert.deepEqual(chargeContext(s).ward,[],s)
  }
})
