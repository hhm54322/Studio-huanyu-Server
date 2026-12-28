import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Evidence } from './pricing/catalog.js'
import { applyPathways, pathwayContext } from './pricing/scenarios.js'
import { total } from './aningBudget.js'
import { pathways, matchesSchedule } from './pricing/pathways.js'
type Draft = Parameters<typeof applyPathways>[0]
const evidence = ():Evidence=>({records:[],status:'no_match',flags:[],missing:[]})
function quote(disease:string,standard:string,standardNote:string,items:string[]):Draft {
  return {disease,standard,standardNote,medical:items.map(item=>({item,note:'',cny:null}))}
}
for (const [locale,disease,standard,rate,surgery,lens] of [
  ['zh','白内障','单眼白内障手术','普通部','白内障超声乳化','单焦点晶体'],
  ['en','Cataract','One eye','Public tertiary','Phacoemulsification','Monofocal lens'],
  ['ms','Katarak','Satu mata','Hospital awam','Fakoemulsifikasi','Lensa monofokus'],
  ['id','Katarak','Satu mata','Rumah sakit umum','Fakoemulsifikasi','Lensa monofokal'],
  ['pt','Catarata','Um olho','Hospital público','Facoemulsificação','Lente monofocal'],
]) {
  test(locale+' single-eye procedure, independent lens, two source units, repeatable totals',()=>{
    const b=quote(disease,standard,rate,[surgery,lens])
    const e=evidence()
    assert(pathwayContext(disease))
    applyPathways(b,e,locale)
    assert.deepEqual(total(b.medical),[3790,3790])
    const once=structuredClone({b,e})
    applyPathways(b,e,locale)
    assert.deepEqual({b,e},once)
    assert.deepEqual(e.scenarios?.map(x=>[x.source,x.quantity]),[['yantai',1],['lens',1]])
  })
}
test('do not turn a package, private rate, language match or quotation into a public tariff',()=>{
  for (const [name,rate,detail] of [
    ['one eye','VIP',''],['both eyes','Public tertiary',''],['one eye','Public tertiary','includes the lens'],
    ['one eye','Public tertiary','confirmed hospital quote'], ['one eye','Public tertiary','after insurance'],
  ]) {
    const b=quote('Cataract',name,rate+' '+detail,['Phacoemulsification','Monofocal lens'])
    b.medical[0].note=detail
    applyPathways(b,evidence(),'en')
    assert.equal(total(b.medical),null)
  }
})
test('only count a commercial product once and never infer it for an unrelated indication',()=>{
  for(const [disease,amount] of [['Relapsed B-ALL',999000],['Relapsed DLBCL lymphoma',1290000],
    ['Relapsed T-cell lymphoma',0],['Child with relapsed lymphoma',0],['Relapsed multiple myeloma',0],['Relapsed mantle-cell lymphoma',0],['No relapse of lymphoma',0]] as const){
    const b=quote(disease,'One CAR-T course','Public tertiary',['Cell product','Leukapheresis','Manufacturing and testing','Infusion'])
    b.medical[1].cny=[1000,2000]
    b.medical[3].cny=[3000,4000]
    const e=evidence()
    applyPathways(b,e,'en')
    assert.deepEqual(total(b.medical),amount?[amount+4000,amount+6000]:null,disease)
    assert.equal(b.medical.length,amount?3:4)
    assert.equal(e.scenarios?.[0].quantity,amount?1:undefined)
  }
})
test('gastric episode and cyclic comparison retain different denominators',()=>{
  const b=quote('Gastric cancer','Gastric resection','Public tertiary',['Surgical episode for gastric resection','Perioperative chemotherapy, 8 cycles'])
  b.medical[0].note='Including inpatient stay'
  b.medical[1].cny=[32000,72000]
  const e=evidence()
  applyPathways(b,e,'en')
  assert.deepEqual(e.scenarios?.map(r=>[r.unit,r.quantity]),[['admission',1],['cycle',8]])
  assert.deepEqual(total(b.medical),[62000,122000])
  assert(!matchesSchedule(pathways.gastric,'胃癌根治手术临床路径参考费用标准：3-5万元。'))
})

test('covered ward reviews are not standalone charges, outpatient and diagnostic follow-up survive',async()=>{
  const {coveredWardReview}=await import('./chargeScope.js')
  for (const item of ['Postoperative follow-up within the package','术后住院期间常规复查','Revisão durante a internação','Kontrol dalam paket','Susulan dalam pakej']) {
    const row={item,note:'',cny:null,billing:'bundlable' as const}
    assert(coveredWardReview(row),item)
    assert(!coveredWardReview({...row,note:'After discharge'}))
    assert(!coveredWardReview({...row,cny:[120,150]}))
  }
  for (const item of ['Inpatient review with imaging','Postoperative follow-up','出院后门诊复查','Follow-up X-ray within the package','Review of records'])
    assert(!coveredWardReview({item,note:'',cny:null}),item)
})

test('retain original relapse history and subtype when a summary drops them, without importing a public service fee',()=>{
  for(const [need,ok] of [['DLBCL relapsed after two lines',true],['Relapsed lymphoma',false],
    ['No relapse of DLBCL',false],['DLBCL relapsed in a child',false],['Relapsed T-cell lymphoma',false]] as const){
    const b=quote('Lymphoma','Commercial CAR-T cell therapy course','International self-pay',['Commercial CAR-T product dose','Leukapheresis','Infusion'])
    b.medical[1].cny=[12000,35000]
    b.medical[2].cny=[60000,180000]
    const e=evidence()
    applyPathways(b,e,'en',need)
    assert.deepEqual(total(b.medical),ok?[1362000,1505000]:null,need)
    assert.deepEqual(b.medical[1].cny,[12000,35000])
  }
})

test('included stay and excluded discharge in one note do not create an extra fee',async()=>{
  const {coveredWardReview}=await import('./chargeScope.js')
  const r={item:'In-hospital follow-up after surgery',billing:'separate' as const,cny:null,
    note:'Covers checks during the included stay; post-discharge re-examination is not included.'}
  assert(coveredWardReview(r))
  assert(!coveredWardReview({...r,item:'Post-discharge follow-up'}))
  assert(!coveredWardReview({...r,note:'Separately charged.'}))
})

test('self-pay reread is per case and not an unbounded group of additional tests',async()=>{
  const {reconcileScenarios}=await import('./priceScenarios.js')
  for (const [item,ok] of [['Review of existing slides',true],['Review of slides and FISH',false],
    ['New biopsy and slide review',false],['Review of existing slides per slide',false]] as const) {
    const main=quote('Unclassified illness','Outpatient consultation','Self-pay assessment only',['Consultation'])
    main.medical[0].cny=[300,1600]
    const b:Parameters<typeof reconcileScenarios>[0]={
      ...main,alternative:'Extended assessment with repeat pathology as needed',
      alternativeNote:'',alternativeCny:null,alternativeBasis:'variable',costAdvice:'',
      extras:[{item,cny:null,note:'Only when requested.'},{item:'Additional stains',cny:[100,200],note:'Per marker'}],
    }
    const e=evidence()
    for (let i=0;i<2;i++){
      applyPathways(b,e,'en')
      reconcileScenarios(b,'en',e)
      assert.deepEqual(b.alternativeCny,ok?[1100,2400]:null,item)
      assert.deepEqual(total(b.medical),[300,1600])
    }
  }
})
