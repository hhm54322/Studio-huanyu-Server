import test from 'node:test'
import assert from 'node:assert/strict'
import {pathwayFields, pathwayShape} from './pathwayFields.js'
import {team} from './aningSchema.js'
import {alignVisitGuidance, recordsVisit} from './visitGuidance.js'
import {separateVisitOptions} from './priceScenarios.js'
import {total} from './aningBudget.js'
import type {GeneratedReport} from './types.js'

test('actions and purposes survive translated field names without guessing missing steps',()=>{
  const step={time:'After treatment',description:'Follow-up',用途:'Review recovery and side effects.'}
  assert.deepEqual(pathwayFields({timeline:[step]}),{timeline:[{time:step.time,title:step.description,description:step.用途}]})
  const ambiguous={...step,action:'Discuss treatment'}
  assert.deepEqual(pathwayFields({timeline:[ambiguous]}),{timeline:[ambiguous]})
})
test('hospital intake terms do not block a clinical pathway or replace useful materials', () => {
  assert.equal(Object.hasOwn(pathwayShape(), 'requiredRecords'), false)
  assert.equal(Object.hasOwn(pathwayShape(), 'optional'), false)
  const optional = {optional: '既有病理报告'}
  for (const requiredRecords of ['受理需带齐病理、影像和分期资料', 'You must upload all reports first.', {value:{}}])
    assert.deepEqual(pathwayFields({...optional,requiredRecords}), optional)
  const useful = {...optional, requiredRecords:'有既往报告可以提供。'}
  assert.deepEqual(pathwayFields(useful), useful)
})

test('team decisions stay with the clinical team while patient actions keep their subject',()=>{
  const cases={
    zh:['你负责核实病理类型。','团队负责核实病理类型。','你接受医生安排的评估。'],
    en:['You assess eligibility and review records.','The team will assess eligibility and review records.','You receive the treatment plan.'],
    id:['Anda menilai kelayakan operasi.','Tim medis menilai kelayakan operasi.','Anda menerima laporan.'],
    ms:['Anda menyemak keputusan ujian.','Pasukan perubatan menyemak keputusan ujian.','Anda membawa rekod.'],
    pt:['Você avalia a indicação cirúrgica.','A equipe avalia a indicação cirúrgica.','Você recebe o relatório.'],
  }
  for (const lang of Object.keys(cases) as Array<keyof typeof cases>) {
    const [draft,expected,action]=cases[lang]
    const roles=[draft,action].map(description=>({title:'1',description}))
    const a={budget:{standard:'Visit',alternative:''},team:{roles}} as unknown as GeneratedReport['aning']
    alignVisitGuidance(a,lang)
    alignVisitGuidance(a,lang)
    assert.deepEqual(roles.map(r=>r.description),[expected,action])
  }
})

const pathway=team.pick({preparation:true,background:true,optional:true,upgrade:true})
const cards=Array.from({length:5},(_,i)=>({title:'Record '+(i+1),description:'Review at the clinic'}))
test('alternate complete card shapes stay within their own clinical role',()=>{
  const roles=cards.map(({title,description})=>({role:title,duty:description}))
  const preparation=cards.map(({title,description})=>({record:title,purpose:description}))
  assert.deepEqual(pathwayFields({roles,preparation}),{roles:cards,preparation:cards})
  const ambiguous={roles:[...roles.slice(1),{...roles[0],description:'other'}],preparation:roles}
  assert.deepEqual(pathwayFields(ambiguous),ambiguous)
})
test('equivalent checklist forms preserve all five material cards and any additional records',()=>{
  const raw={
    preparation:[...cards,{title:'Previous summary',purpose:'Check response to earlier treatment'}],
    background:[{title:'Medical history',description:'Report any relevant allergies'}],
    upgrade:{description:'Confirm the scope with the specialist.'}, optional:'Existing reports',
  }
  const first=pathway.parse(pathwayFields(raw))
  assert.deepEqual(first.preparation,cards)
  assert.match(first.optional,/Existing reports · Previous summary — Check response/)
  assert.match(first.background,/Medical history — Report/)
  assert.equal(first.upgrade,raw.upgrade.description)
  assert.deepEqual(pathway.parse(pathwayFields(first)),first)
  assert.equal(raw.preparation.length,6)
  assert.deepEqual(pathway.parse(pathwayFields({...raw,preparation:[...cards,cards[0]]})).optional,'Existing reports')
  assert.deepEqual(Object.keys(pathwayShape(['preparation','background','upgrade'])),['preparation','background','upgrade'])
  for(const damaged of [
    {...raw,background:{unverified:'unrecognised'}}, {...raw,upgrade:''},
    {...raw,preparation:[...cards,{title:'Broken'}]}, {...raw,preparation:cards.slice(1)},
    {...raw,optional:'X'.repeat(1199)},
  ])assert.equal(pathway.safeParse(pathwayFields(damaged)).success,false)
  assert.equal(pathway.safeParse(pathwayFields(raw,['preparation'])).success,false)
})

const examples = {
  zh:['脊柱融合术','门诊与影像复核','只看现有资料。不含新开的检查。','腰椎MRI复查','影像复核与必要复查','门诊主要费用是复查影像费。','术后复查MRI','医院会安排翻译。','帮助保持伤口干燥。'],
  en:['Spinal fusion','Outpatient review','Review of existing records only. Excludes new tests.','Repeat MRI','Image review and repeat scan','The visit includes repeat scans.','Postoperative repeat MRI','The hospital will arrange an interpreter.','Keep the wound dry.'],
  pt:['Fusão espinhal','Consulta','Revisão dos exames existentes. Não inclui novos exames.','Repetição da tomografia','Revisão e repetição de tomografia','A consulta inclui a repetição de exames.','Repetição da tomografia no pós-operatório','O hospital fornecerá um intérprete.','Limpe a ferida.'],
  id:['Fusi tulang belakang','Konsultasi rawat jalan','Tinjauan hasil yang sudah ada. Tidak termasuk pemeriksaan baru.','MRI ulang','Peninjauan dan MRI ulang','Konsultasi termasuk pemeriksaan ulang.','MRI ulang pascaoperasi','Rumah sakit akan menyediakan juru bahasa.','Bersihkan luka.'],
  ms:['Pembedahan tulang belakang','Semakan pesakit luar','Keputusan sedia ada. Tidak termasuk ujian baharu.','Imbasan MRI semula','Semakan dan imbasan MRI semula','Kos semakan termasuk ujian semula.','Imbasan MRI semula selepas pembedahan','Hospital akan menyediakan jurubahasa.','Jaga luka.'],
}

for(const lang of Object.keys(examples) as (keyof typeof examples)[]){
  test(lang+' · reviewing existing records and repeating a scan use distinct fees',()=>{
    const [standard,alternative,alternativeNote,repeat,review,message,follow,claim,assumption]=examples[lang]
    const entry=(item:string)=>({item,cny:[100,200],note:'1'})
    const a={budget:{standard,alternative,alternativeNote,alternativeCny:[200,300],alternativeBasis:'independent',
      message,standardNote:standard,next:'',costAdvice:message,medical:[standard,repeat,review,follow].map(entry),extras:[],
      guide:{faq:[['?',claim]],family:[['?',assumption]]}},team:{hospitals:[]}} as unknown as GeneratedReport['aning']
    const b=a.budget
    assert.equal(recordsVisit(b),true)
    assert.equal(recordsVisit({...b,alternativeNote:'Review plus new tests'}),false)
    assert.equal(separateVisitOptions(b,lang),true)
    assert.deepEqual(b.medical.map(r=>r.item),[standard,review,follow])
    assert.deepEqual(total(b.medical),[300,600])
    assert.deepEqual(b.extras!.map(r=>r.item),[repeat])
    assert.deepEqual(b.alternativeCny,[200,300])
    alignVisitGuidance(a,lang)
    assert.notEqual(b.message,message)
    assert.notEqual(b.costAdvice,message)
    assert.notEqual(b.guide!.faq[0][1],claim)
    assert.notEqual(b.guide!.family[0][1],assumption)
    const same=structuredClone(a)
    alignVisitGuidance(a,lang)
    assert.deepEqual(a,same)
  })
}
