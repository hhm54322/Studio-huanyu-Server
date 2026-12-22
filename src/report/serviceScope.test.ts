import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkServiceScope, lowerArchOnly, sectionConflict } from './serviceScope.js'
import { parseVolume } from './pricing/centres.js'
import { finalizeEstimate } from './aningBudget.js'
import type { Evidence } from './pricing/catalog.js'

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

test('feasibility is the factor sum, allowing ties and preserving a one point change', () => {
  const line = {item:'检查',cny:[100,150] as [number,number],note:'基础'}
  const score = (logistics: number, readiness: number) => finalizeEstimate({
    disease:'示例',stay:'三天',stayDays:3,firstVisit:'预约',course:'门诊',message:'说明',next:'材料',uncertainty:'评估',
    standard:'检查',standardNote:'说明',alternative:'复查',alternativeNote:'说明',alternativeCny:null,
    medical:[line],living:[{...line,item:'住宿'}],extras:[],costAdvice:'核实',reminders:['一','二','三'],
    factors:{access:30,pathway:24,logistics,readiness},
  } as Parameters<typeof finalizeEstimate>[0], 'zh').score
  assert.equal(score(14,5),73)
  assert.equal(score(15,4),73)
  assert.equal(score(15,5),74)
})
