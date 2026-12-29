import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Evidence } from './pricing/catalog.js'
import { pathwayContext } from './pricing/scopePrompt.js'
import { reconcileScenarios } from './priceScenarios.js'
import { total } from './aningBudget.js'
type Draft = Parameters<typeof reconcileScenarios>[0] & {disease:string}
const evidence = ():Evidence=>({records:[],status:'no_match',flags:[],missing:[]})
function quote(disease:string,standard:string,standardNote:string,items:string[]):Draft {
  return {disease,standard,standardNote,alternative:'',alternativeNote:'',alternativeBasis:'variable',alternativeCny:null,costAdvice:'',extras:[],medical:items.map(item=>({item,note:'',cny:null}))}
}
for (const [locale,disease,standard,rate,surgery,lens] of [
  ['zh','白内障','单眼白内障手术','普通部','白内障超声乳化','单焦点晶体'],
  ['en','Cataract','One eye','Public tertiary','Phacoemulsification','Monofocal lens'],
  ['ms','Katarak','Satu mata','Hospital awam','Fakoemulsifikasi','Lensa monofokus'],
  ['id','Katarak','Satu mata','Rumah sakit umum','Fakoemulsifikasi','Lensa monofokal'],
  ['pt','Catarata','Um olho','Hospital público','Facoemulsificação','Lente monofocal'],
]) {
  test(locale+' no cross-institution lens or procedure substitution',()=>{
    const b = quote(disease, standard, rate, [surgery,lens])
    const e = evidence()
    reconcileScenarios(b,locale,e)
    assert.deepEqual(b.medical.map(r=>r.cny),[null,null])
    assert.equal(total(b.medical), null)
    assert.match(pathwayContext(disease).join(' '),/晶体/)
  })
}

test('budget constraints retain indication, channel and episode without importing amounts',()=>{
  for (const need of ['Relapsed B-ALL, CAR-T','Relapsed DLBCL CAR-T','CAR-T therapy for lymphoma']) {
    const b=quote('Lymphoma','Commercial CAR-T cell therapy course','International self-pay',['Commercial CAR-T product dose','Leukapheresis','Infusion'])
    b.medical[1].cny=[12000,35000]
    b.medical[2].cny=[60000,180000]
    reconcileScenarios(b,'en',evidence(),need)
    assert.equal(total(b.medical),null)
    assert.deepEqual(b.medical[1].cny,[12000,35000])
    assert.match(pathwayContext(need).join(' '),/亚型/)
  }
  assert.match(pathwayContext('Gastric cancer').join(' '),/住院事件/)
  assert.match(pathwayContext('Total hip replacement').join(' '),/整套标准假体/)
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

test('included stay and excluded discharge in one note do not create an extra fee',async()=>{
  const {coveredWardReview}=await import('./chargeScope.js')
  const r={item:'In-hospital follow-up after surgery',billing:'separate' as const,cny:null,
    note:'Covers checks during the included stay; post-discharge re-examination is not included.'}
  assert(coveredWardReview(r))
  assert(!coveredWardReview({...r,item:'Post-discharge follow-up'}))
  assert(!coveredWardReview({...r,note:'Separately charged.'}))
})

test('a historical self-pay reread tariff cannot authorize an unrelated hospital charge',async()=>{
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
      reconcileScenarios(b,'en',e)
      assert.deepEqual(b.alternativeCny,null,item)
      assert.deepEqual(total(b.medical),[300,1600])
    }
  }
})
