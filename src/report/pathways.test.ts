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
    assert.doesNotMatch(pathwayContext(disease).join(' '),/晶体/)
    assert.match(pathwayContext(disease+' '+surgery).join(' '),/晶体/)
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
  assert.doesNotMatch(pathwayContext('Gastric cancer').join(' '),/住院事件/)
  assert.match(pathwayContext('Gastric cancer surgery').join(' '),/住院事件/)
  assert.match(pathwayContext('Total hip replacement').join(' '),/整套标准假体/)
})

test('an explicitly covered inpatient review stays with its priced package',async()=>{
  const {classifyCharges,chargeCopy}=await import('./chargeScope.js')
  for (const [lang,bundle,item,followup] of [
    ['zh','手术套餐','术后住院期间复查','出院后影像复查'],
    ['en','Surgery package','In-hospital review','Post-discharge imaging'],
  ] as const) {
    const b=quote('','Surgery','',[bundle,item,followup])
    b.medical[0].cny=[1200,2600]
    b.medical[1].billing='included'
    b.medical[2].billing='separate'
    b.medical[2].cny=[60,120]
    for(let i=0;i<2;i++) {
      classifyCharges(b,[],chargeCopy[lang])
      assert.deepEqual(b.medical.map(x=>x.item),[bundle,followup])
      assert.ok(b.medical[0].note.includes(item))
      assert.deepEqual(total(b.medical),[1260,2720])
    }
  }
})

test('a ward review cannot disappear if no priced bundle covers it',async()=>{
  const {classifyCharges,chargeCopy}=await import('./chargeScope.js')
  const b=quote('','Surgery','',['Ward review','Post-discharge imaging'])
  b.medical[0].billing='included'
  b.medical[1].cny=[60,120]
  classifyCharges(b,[],chargeCopy.en)
  assert.deepEqual(b.medical.map(x=>x.item),['Ward review','Post-discharge imaging'])
  assert.equal(total(b.medical),null)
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
