import assert from 'node:assert/strict'
import { test } from 'node:test'
import { team } from './aningSchema.js'
import { total } from './aningBudget.js'
import { reconcileScenarios } from './priceScenarios.js'
import { examples, productExample } from './pricing/benchmarks.js'
import { selectSources } from './pricing/retrieve.js'
import { visitOption, coreTreatment } from './serviceScope.js'
import { importArchiveItems } from './archiveInput.js'
import type { GeneratedReport } from './types.js'

type Quote=Parameters<typeof reconcileScenarios>[0]
type Row=Quote['medical'][number]
function line(item:string,billing?:Row['billing'],cny:Row['cny']=[100,150]):Row {
  return {item,billing,cny,note:''}
}
function draft():Quote {
  return {standard:'A',standardNote:'A',alternative:'B',alternativeNote:'B',alternativeBasis:'basePlus',
    alternativeCny:[1,5],medical:[line('A')],extras:[line('C','upgrade')],costAdvice:''}
}
for (const [locale, extra, visit, procedure] of [
  ['zh','重症监护按需另计','仅评估','手术'],
  ['en','ICU if required','Eligibility assessment','surgery'],
  ['id','ICU jika perlu','Evaluasi saja','pengobatan'],
  ['ms','ICU jika perlu','Penilaian sahaja','rawatan'],
  ['pt','UTI se necessário','Avaliação inicial','cirurgia'],
]) {
  test(locale+' · typed pricing is independent of order and stale totals',()=>{
    for(const reverse of [true,false]) {
      const q=draft()
      q.medical.push(line(extra,'separate'),line('D','separate',[20,35]))
      if(reverse)q.medical.reverse()
      reconcileScenarios(q,locale)
      assert.deepEqual(total(q.medical),[120,185])
      assert.deepEqual(q.alternativeCny,[220,335])
      assert(q.extras?.some(i=>i.item===extra))
      const copy=structuredClone(q)
      reconcileScenarios(q,locale)
      assert.deepEqual(q,copy)
      q.medical[0].cny=null
      reconcileScenarios(q,locale)
      assert.equal(q.alternativeCny,null)
      assert.equal(total(q.medical),null)
    }
    const q=draft()
    q.extras?.push(line('E','upgrade'))
    reconcileScenarios(q,locale)
    assert.equal(q.alternativeCny,null)
    assert(visitOption(visit))
    assert(!coreTreatment(visit))
    assert(coreTreatment(procedure))
  })
}

test('a replacement package is independent and a labelled price difference stays priced',()=>{
  const q=draft()
  q.alternativeBasis='independent'
  q.alternativeNote='Same plan with robot, independent alternative.'
  q.medical=[line('Implant')]
  q.extras=[line('Implant or consumable upgrade'),line('Robotic assistance','upgrade')]
  reconcileScenarios(q,'en')
  assert.deepEqual(q.alternativeCny,[1,5])
  assert.deepEqual(q.extras[0].cny,[100,150])
  assert(!visitOption('Consultation and surgery'))
})

test('product references are gated by indication and cannot provide a payable dose',()=>{
  const s='Relapsed B-ALL, CAR-T'
  assert(productExample(s))
  assert(!productExample('Relapsed lymphoma, CAR-T'))
  assert(!productExample('Refractory B-ALL in a child, CAR-T'))
  assert(!productExample(s+' Yescarta'))
  assert(!selectSources(s,false).some(x=>['whAxi','shRelma','smc'].includes(x)))
  for(const [review,dob,expect] of [[false,'1991-03-10',true],[true,'1991-03-10',false],[false,'2020-01-01',false]] as const)
    assert.equal(examples(s,review,dob).some(e=>e.unit==='dose'),expect)
  const q=draft()
  q.medical.push(line('Drug','historical',[700,700]))
  reconcileScenarios(q,'en')
  assert.equal(total(q.medical),null)
  assert.equal(q.alternativeCny,null)
})

test('family notes preserve well-formed arrays and reject broken cards',()=>{
  assert.equal(team.shape.family.parse(['A',{title:'B',description:'C'}]),'A · B — C')
  for (const x of [[],[{}],{title:'B'},[{advice:'C',bad:true}]]) assert(!team.shape.family.safeParse(x).success)
})

test('an archive imports only itemised CNY and cannot override a structured estimate',()=>{
  const raw={plan:{direction:'A',breakdown:[{item:'A',cost:'CNY 3,000–4,000'},{item:'B',cost:'USD 300'}],totalCost:'CNY 7'},countries:[{name:'China',fee:'CNY 5'}],hospitals:[], concerns:[]}
  const a=structuredClone(raw) as unknown as GeneratedReport
  importArchiveItems(a)
  assert.deepEqual(a.aning.budget.medical.map(i=>i.cny),[[3000,4000],null])
  assert.equal(total(a.aning.budget.medical),null)
  const b={...raw,aning:null} as unknown as GeneratedReport
  importArchiveItems(b)
  assert.equal(b.aning,null)
})

test('an explicitly covered visit component merges only into its one priced parent',()=>{
  for (const [lang, name, included, unclear] of [
    ['zh','门诊医事服务费','并入门诊费，不单独收费。','是否已含在门诊费内'],
    ['en','Specialist visit','Included in the first visit.','Not included in the first visit.'],
    ['id','Konsultasi','Termasuk dalam biaya konsultasi.','Tidak termasuk dalam biaya konsultasi.'],
    ['ms','Konsultasi','Termasuk dalam caj konsultasi.','Jika termasuk dalam caj konsultasi.'],
    ['pt','Consulta','Incluído na primeira consulta.','Não incluído na primeira consulta.'],
  ]) {
    for (const [note,count] of [[included,1],[unclear,1],[included,2]] as const) {
      const q=draft()
      q.medical=[{...line('ABC',undefined,null),note},...Array.from({length:count},(_,i)=>line(name+' '+i))]
      reconcileScenarios(q,lang)
      if (count===1 && note===included) {
        assert.deepEqual(total(q.medical),[100,150])
        assert.match(q.medical[0].note,/ABC/)
      } else assert.equal(total(q.medical),null)
    }
  }
})

test('a named contingency is not a charge for routine care',()=>{
  for (const [lang,reserve] of [['en','Toxicity management reserve'],['zh','并发症预备金'],
    ['pt','Reserva para complicações'],['id','Dana cadangan'],['ms','Dana kecemasan']]) {
    const q=draft()
    q.medical.push(line(reserve,'separate',[5,220]))
    reconcileScenarios(q,lang)
    assert.deepEqual(total(q.medical),[100,150])
    assert.deepEqual(q.extras?.find(r=>r.item===reserve)?.cny,[5,220])
  }
})

test('eye references retain per-eye units and never match coronary OCT',async()=>{
  const {eyeReference}=await import('./pricing/benchmarks.js')
  for (const [lang,unit] of [['zh','单侧'],['en','eye'],['id','mata'],['ms','mata'],['pt','olho']] as const) {
    assert.ok(eyeReference('OCT',lang)?.endsWith('180/'+unit))
    assert.equal(eyeReference('Coronary OCT',lang),undefined)
  }
  assert.equal(eyeReference('眼底照相','zh'),undefined)
  assert.equal(eyeReference('眼底检查','zh')?.includes('10/次'),true)
})

test('a historical comparison cannot turn an unrelated disease into a dose scenario', async()=>{
  const {lymphomaExample,adultAtGeneration}=await import('./pricing/benchmarks.js')
  assert(lymphomaExample('Relapsed lymphoma, CAR-T'))
  for(const input of ['Relapsed B-ALL','Relapsed T-cell lymphoma','Relapsed lymphoma in a child','Relapsed lymphoma axicabtagene','Lymphoma without treatment or relapse'])
    assert(!lymphomaExample(input+', CAR-T'))
  assert.equal(adultAtGeneration('2021-01-02'),false)
  assert.equal(adultAtGeneration(),false)
})
