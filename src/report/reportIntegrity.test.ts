import assert from 'node:assert/strict'
import { test } from 'node:test'
import { consultationBudget, budgetScope } from './comparisonScope.js'
import { finishReport, repairChineseCopy } from './reportLocale.js'
import { freeView } from '../partners/freeView.js'
import type { GeneratedReport } from './types.js'
import { attachEvidence } from './pricing/check.js'
import { consultationTopic, consultationTopics, localizedTopic } from './consultationTopics.js'
import { inconsistentScope } from './serviceScope.js'

test('assessment-only charges do not become the price of a named procedure', () => {
  for (const [standard, standardNote, item] of [
    ['腰椎椎间孔镜微创减压', '仅评估口径，不含手术、住院、麻醉与耗材', '影像复核'],
    ['Total knee replacement', 'Assessment only. Excludes surgery.', 'MRI review'],
    ['Cirurgia da coluna', 'Apenas avaliação, sem cirurgia', 'Consulta inicial'],
    ['Operasi tulang belakang', 'Hanya evaluasi, tidak termasuk operasi', 'Konsultasi'],
    ['Pembedahan tulang belakang', 'Penilaian sahaja, tidak termasuk pembedahan', 'Konsultasi'],
  ]) assert.equal(consultationBudget({standard, standardNote, medical:[{item,cny:[10,20]}]}),true,standard)
  assert.equal(consultationBudget({standard:'手术评估',standardNote:'含治疗',medical:[{item:'手术费',cny:[1,2]}]}),false)
})

test('generated Chinese text and existing public copies remove internal wording without changing prices',async()=>{
  const raw = {aning:{ budget:{ standard:'全髋关节置换', alternative:'机器人辅助置换',
    standardNote:'含假体和手术', alternativeNote:'另行询价', disease:'髋关节炎', reminders:[],
    uncertainty:'需核对', planComparison:'standard按常规估算，alternative为机器人辅助方案。',
    medical:[{item:'手术费',cny:[720,1440],note:'含 listed 项目'}],
    guide:{faq:[['如何选择？','可选 extras，请先按next确认。']],family:[['家人','注意。}</think>{']]},
    message:'MRI、CAR-T 和 All-on-4。local和usd固定为null。'},
    world:{routes:[{country:'中国',method:'全髋关节置换',tech:'置换'}]},
    pricing:{references:[{id:'standard',url:'https://example.org/alternative',summary:'standard'}]},
    team:{timeline:[],hospitals:[]},rate:7.2}} as unknown as GeneratedReport
  for (const view of [await finishReport(structuredClone(raw),'zh'),freeView(raw,'zh') as GeneratedReport]){
    const b=view.aning.budget
    assert.doesNotMatch(JSON.stringify(Object.values(b)),/standard按|alternative为|extras|按next|think|listed|为null/)
    assert.match(b.message,/MRI、CAR-T 和 All-on-4/)
    assert.deepEqual(b.medical[0].cny,[720,1440])
    assert.equal(view.aning.pricing?.references?.[0].url,'https://example.org/alternative')
  }
  assert.match(raw.aning.budget.message,/为null/)
})

test('all five versions of each service select the same subject without rewriting free text', () => {
  for (const labels of consultationTopics) {
    for (const label of labels) assert.equal(consultationTopic(label),labels[0],label)
  }
  assert.equal(consultationTopic('KNEE OSTEOARTHRITIS'),'膝骨关节炎')
  for(const s of ['No knee osteoarthritis','Family history of chondrosarcoma','não tenho câncer', '排除肺癌', 'No CAR-T']) assert.equal(consultationTopic(s),s)
})

test('a bill for planning cannot claim to include irradiation',()=>{
  assert.equal(budgetScope({standard:'常规IMRT评估与复核',standardNote:'仅含评估复核，不含完整放疗与化疗', medical:[{item:'放疗定位与计划',cny:[30,80]}]}),'planning')
  assert.equal(budgetScope({standard:'IMRT',standardNote:'含照射',medical:[{item:'放疗定位与计划',cny:[10,20]},{item:'放疗全疗程',cny:[100,200]}]}),'treatment')
})
test('reject and reconcile explicitly excluded procedures across all five languages',()=>{
  for(const [locale,standard,standardNote,item] of [
    ['zh','仅评估','仅评估口径，不含手术','全髋关节置换手术费'],
    ['en','Second-opinion consultation only','Excludes treatment, drugs and travel','Liver segment resection surgery'],
    ['id','Evaluasi','Hanya evaluasi, tidak termasuk tindakan','Asumsi operasi CABG'],
    ['pt','Avaliação','Tratamento excluído','Ressecção de segmento hepático'],
    ['ms','Penilaian','Penilaian sahaja','Lobektomi dan bayaran pembedahan'],
  ]){
    const budget={standard,standardNote,alternative:'B',alternativeNote:'',uncertainty:'',disease:'QA',reminders:[],medical:[{item:locale==='en'?'Review of existing MRI':'MRI',cny:[14,28]}, {item,cny:[100,200]}]}
    assert.equal(inconsistentScope(budget),true)
    const input={aning:{budget,rate:7,team:{hospitals:[],timeline:[]},world:{routes:[{country:'China',method:standard,tech:'QA'}]}}}
    const output=freeView(input,locale) as GeneratedReport
    assert.deepEqual(output.aning.budget.medical,[budget.medical[0]])
    assert.deepEqual(output.aning.world.routes[0].usd,[2,4])
    assert.equal(budget.medical.length,2)
  }
})

test('excluding complication care does not exclude the operation itself',()=>{
  for (const standardNote of ['Tidak termasuk rawatan komplikasi.', 'Excludes treatment for complications.']) {
    assert.equal(inconsistentScope({standard:'Lumbar fusion',standardNote,medical:[{item:'Pembedahan penyahmampatan',cny:[150,350]}]}),false)
  }
})

test('repair only mixed display phrases on creation and verify all amounts', async()=>{
  const input={sections:[{status:'included'}],aning:{budget:{message:'请核实。\nPlease confirm 24000 CNY',scoreBasis:{label:'Review'}},pricing:{summary:'Please confirm'}}} as unknown as GeneratedReport
  let calls=0
  const result=await repairChineseCopy(input,async (lines,language)=>{
    calls++
    assert.deepEqual(lines, ['Please confirm 24000 CNY'])
    assert.equal(language,'Chinese')
    return Object.fromEntries(lines.map((line,i)=>[i,line.includes('Please')?'请确认 24000 CNY':line]))
  })
  assert.equal(result.aning.budget.message,'请核实。\n请确认 24000 CNY')
  assert.deepEqual(result.aning.pricing,input.aning.pricing)
  assert.equal(calls,1)
  await assert.rejects(repairChineseCopy(input,async()=>({0:'金额变成了 7'})),/Incomplete report localization/)
})

test('final pricing filter keeps the same verified consultation department in all languages', () => {
  const knee = consultationTopics.find(row => row[0] === '膝骨关节炎')!
  const locales = ['zh', 'en', 'id', 'ms', 'pt']
  for (const [i, request] of knee.entries()) {
    const report = {
      budget: { standard: '专科初诊与资料复核', alternative: '补充检查', medical: [], reminders: [] },
      world: { routes: [] },
    } as unknown as Parameters<typeof attachEvidence>[0]
    const sources = {
      status: 'no_match', flags: [], missing: [], records: [], references: [{id:'imsKnee',checkedAt:'2026-12-28T00:00:00Z',url:'https://example.com',summary:'门诊',summaryEn:'Clinic'}],
    } as unknown as Parameters<typeof attachEvidence>[1]
    attachEvidence(report, sources, locales[i], request, '其他')
    assert.deepEqual(report.pricing?.references?.map(r => r.id), ['imsKnee'])
    assert.equal(localizedTopic('Knee osteoarthritis', locales[i]), request)
  }
  assert.equal(localizedTopic('No knee osteoarthritis', 'zh'), 'No knee osteoarthritis')
  assert.equal(localizedTopic('Knee osteoarthritis?', 'zh'), 'Knee osteoarthritis?')
})

test('cleanup preserves archived sentences and ordinary words spanning a romanized name', () => {
  const result = freeView({ need:'Rekomendasi ahli yang ditentukan. Li Yan. Durasi mengikuti stayDays.' }, 'id', ['Li Yan'])
  assert.equal(result.need,'Rekomendasi ahli yang ditentukan. Dokter spesialis. Durasi mengikuti lama tinggal.')
  const en = freeView({ need:'The stayDays value below. alternativeCny is separate.' }, 'en')
  assert.equal(en.need,'The length of stay below. The alternative estimate is separate.')
  for (const locale of ['zh','en','ms','pt','id']) {
    assert.doesNotMatch(freeView({need:'stayDays firstVisit alternativeCny'}, locale).need,/stayDays|firstVisit|alternativeCny/)
  }
})
