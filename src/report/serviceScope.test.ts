import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkServiceScope, clarifySelfPayChannel, draftScopeIssues, conflictingScopeFields, lowerArchOnly, sectionConflict } from './serviceScope.js'
import { parseVolume } from './pricing/centres.js'
import { finalizeEstimate } from './aningBudget.js'
import type { Evidence } from './pricing/catalog.js'

test('a budget cannot silently mix clinic channels or infer one from nationality', () => {
  for (const [locale,standard,item,notes,expected] of [
    ['zh','公立三级医院普通部手术','普通部床位护理','机构口径为公立三级医院普通部/国际医疗门诊自费；不含重建。','按公立三级医院普通部自费估算；不含重建。'],
    ['en','Surgery in the general department','General ward bed','General and international clinics self-pay. Excludes reconstruction.','Self-pay estimate for the general clinic. Excludes reconstruction.'],
  ]) {
    const row={item,note:'',cny:[400,800] as [number,number]}
    const original={standard,standardNote:notes,medical:[row],reminders:[],alternativeNote:''}
    assert.deepEqual(draftScopeIssues(original),['standardNote'])
    const rewritten=structuredClone(original)
    assert.ok(clarifySelfPayChannel(rewritten,locale))
    assert.equal(rewritten.standardNote,expected)
    assert.equal(clarifySelfPayChannel(rewritten,locale),false)
    assert.deepEqual(rewritten.medical,[row])
    assert.deepEqual(draftScopeIssues(rewritten),[])
    const ambiguous={...original,medical:[{...row,item:'A'}]}
    assert.ok(clarifySelfPayChannel(ambiguous,locale))
    assert.match(ambiguous.standardNote,/分别|separate/)
    assert.notEqual(ambiguous.standardNote,expected)
  }
  for(const standardNote of ['普通部、国际患者全额自费','普通部自费，不含国际医疗门诊','International patients in a general ward']) {
    const plan={standard:'A',standardNote,medical:[]}
    assert.equal(clarifySelfPayChannel(plan,'zh'),false)
    assert.equal(clarifySelfPayChannel(plan,'en'),false)
    assert.equal(plan.standardNote,standardNote)
  }
})

test('distinguish treatment site from medical history and check every generated section', () => {
  const request = '上颌尚有天然牙。下颌单颌All-on-4种植'
  assert.equal(lowerArchOnly(request), true)
  assert.equal(lowerArchOnly('上下颌均需种植'), false)
  assert.equal(lowerArchOnly('上颌种植，下颌种植'), false)
  for (const section of ['world', 'hospitals', 'pathway', 'budget']) {
    assert.ok(sectionConflict(section, { description: '上颌窦提升' }, request))
  }
  assert.equal(sectionConflict('pathway', { description: '核对上颌天然牙' }, request), '')
  assert.ok(sectionConflict('budget', {standardNote: '仅含面诊评估', medical:[{item:'手术费'}]}, '普通评估'))
  const b = {medical: [{item:'下颌种植'}],extras:[{item:'上颌窦提升'},{item:'下颌植骨'}]} as Parameters<typeof checkServiceScope>[0]
  const evidence: Evidence = {status:'no_match', flags:[], missing:[], records:[]}
  checkServiceScope(b, evidence, request, 'zh')
  assert.deepEqual(b.extras.map(x=>x.item), ['下颌植骨'])
  assert.deepEqual(evidence.flags, ['excluded_out_of_scope_extra'])
})

test('volume parser rejects contradictory values and distinguishes institutions', () => {
  const note = '中山大学肿瘤防治中心每年收治鼻咽癌超过7000例'
  const source = '发布日期：2025-02-20' + note
  assert.equal(parseVolume('sysu', source), 7000)
  assert.equal(parseVolume('cicams', source), null)
  assert.equal(parseVolume('sysu', source + note.replace('7000','8000')), null)
  assert.equal(parseVolume('sysu', source.replace('鼻咽癌','全部病种')), null)
  assert.equal(parseVolume('sysu', note), null)
})

test('model factor changes never affect evidence-based readiness', () => {
  const line = {item:'检查',cny:[100,150] as [number,number],note:'基础'}
  const score = (logistics: number, readiness: number) => finalizeEstimate({
    disease:'示例',stay:'三天',stayDays:3,firstVisit:'预约',course:'门诊',message:'说明',next:'材料',uncertainty:'评估',
    standard:'检查',standardNote:'说明',alternative:'复查',alternativeNote:'说明',alternativeCny:null,
    medical:[line],living:[{...line,item:'住宿'}],extras:[],costAdvice:'核实',reminders:['一','二','三'],
    factors:{access:30,pathway:24,logistics,readiness},
  } as Parameters<typeof finalizeEstimate>[0], 'zh').score
  assert.equal(score(14,5),0)
  assert.equal(score(15,4),0)
  assert.equal(score(15,5),0)
})

test('reject comparing evaluation alone against treatment when treatment costs requested', () => {
  const only = { standard: '会诊', standardNote: '仅含评估复核，不含完整治疗', medical: [{ item: '会诊' }] }
  assert.ok(sectionConflict('budget', only, '想了解手术费用'))
  assert.ok(sectionConflict('budget', only, 'What is the cost of treatment?'))
  assert.equal(sectionConflict('budget', only, '只做评估，不考虑治疗，费用如何？'), '')
  const treatment = { ...only, standard: '手术', standardNote: '包含术前检查和手术' }
  // A treatment title cannot turn a single consultation into the cost of surgery.
  assert.match(sectionConflict('budget', treatment, '手术费用'), /明细只有评估/)
  assert.equal(sectionConflict('budget', { ...treatment, medical: [{ item: '术前检查和手术' }] }, '手术费用'), '')
})

import { isOptionalReserve } from './aningBudget.js'
test('an unknown core cost cannot be dropped to make a total',()=>{
  assert.ok(isOptionalReserve({item:'材料预备金',cny:null,note:'需要时另计'}))
  assert.ok(!isOptionalReserve({item:'核心手术',cny:null,note:'材料另计'}))
  assert.ok(!isOptionalReserve({item:'材料预备金',cny:[5,10],note:'按需'}))
})

test('an assessment cannot exclude surgery and bill a named operation in the same base estimate', () => {
  for (const [note, item] of [
    ['含影像复核、会诊与必要检查，不含手术、用药与并发症。', '开胸心房占位切除'],
    ['不含手术。', '乳腺肿物切除术'],
    ['Excludes surgery and medication.', 'Pulmonary lobectomy'],
    ['Não inclui cirurgia.', 'Ressecção hepática'],
    ['Tidak termasuk operasi.', 'Operasi penggantian lutut'],
    ['Tidak termasuk pembedahan.', 'Pembedahan jantung'],
  ] as const) {
    const plan = { standard: '初诊与会诊', standardNote: note, medical: [{ item, note: 'test', cny: [1, 2] as [number, number] }], reminders: [] }
    assert.ok(sectionConflict('budget', plan, ''), item)
    assert.deepEqual(conflictingScopeFields(plan), ['standardNote'])
    assert.equal(sectionConflict('budget', { ...plan, medical: [{ item, cny: null }] }, ''), '')
  }
  for (const [note, item] of [
    ['不含手术。', '开胸切除术前风险评估'],
    ['不含手术担保或疗效承诺。', '开胸心房占位切除'],
    ['Excludes surgery.', 'Lobectomy planning'],
    ['Excludes revision surgery.', 'Knee arthroplasty'],
    ['不含术后复查。', '肺叶切除术'],
  ]) {
    const plan = { standard: '专科门诊', standardNote: note, medical: [{ item, note: 'test', cny: [1, 2] as [number, number] }], reminders: [] }
    assert.deepEqual(conflictingScopeFields(plan), [], item)
    assert.equal(sectionConflict('budget', plan, ''), '', item)
  }
})
