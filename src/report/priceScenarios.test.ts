import assert from 'node:assert/strict'
import { test } from 'node:test'
import { total } from './aningBudget.js'
import { cleanReportCopy } from './reportCopy.js'
import { reconcileScenarios } from './priceScenarios.js'
import { sectionConflict, separateVisitAndTreatment } from './serviceScope.js'
import type { GeneratedReport } from './types.js'

const line = (item: string, note = '', cny: [number, number] | null = [300, 800]) => ({item, note, cny})
const quote = () => ({
  standard: 'Avaliação inicial', standardNote: 'Apenas avaliação', costAdvice: 'Confirmar',
  alternative:'Avaliação adicional de viabilidade', alternativeNote:'Tratamento', alternativeCny:null,
  medical:[line('Consulta'),line('Avaliação complementar de viabilidade','Apenas acrescentado após a avaliação principal')],
  extras: [line('Exames', 'A confirmar', null)],
})

test('original request separates consultation from a conditional intervention in all five locales', () => {
  const requests = [
    '腰椎滑脱，外院片子提示 L4/5 I 度滑脱。腰痛伴间歇性腿麻一年，已尝试康复，尚未确定是否需要手术。想了解来华复核影像及门诊评估的费用。如果医生建议减压和融合内固定，手术、耗材和住院大约需要多少钱？请把仅评估和手术两种情况分开。',
    'Separate prices for assessment only and treatment if indicated.',
    'Berapa biaya konsultasi dan biaya operasi secara terpisah?',
    'Anggaran kos penilaian dan pembedahan secara berasingan.',
    'Quanto custa a avaliação? Se houver indicação, qual seria a estimativa separada para o tratamento?',
  ]
  for (const request of requests) {
    assert(separateVisitAndTreatment(request), request)
    const valid = {standard:'一次手术住院', standardNote:'假设医生确认适用，含手术费', medical:[line('手术费')], alternative:'门诊评估与复核'}
    assert.equal(sectionConflict('budget', valid, request), '')
    assert.ok(sectionConflict('budget',{...valid,alternative:'第二种手术'},request))
    assert.ok(sectionConflict('budget',{...valid,medical:[line('门诊评估')]},request))
  }
  for(const text of ['仅评估，不含手术。生活费分开。','Surgery last year. Cost of consultation only. List travel separately.', 'Jangan masukkan kos pembedahan dalam penilaian. Senaraikan kos perjalanan berasingan.'])
    assert.equal(separateVisitAndTreatment(text),false)
})

test('conditional assessment is not a treatment quote and needs its own evidence', () => {
  const b = quote()
  assert(reconcileScenarios(b,'pt'))
  assert.deepEqual(total(b.medical),[300,800])
  assert.deepEqual(b.alternativeCny,null)
  assert.equal(b.extras.length,2)
  assert.match(b.alternativeNote,/sem tratamento/)
  const once = structuredClone(b)
  reconcileScenarios(b,'pt')
  assert.deepEqual(b,once)
})

test('keep unpriced core services and do not total a variable menu of additional tests', () => {
  const b = {...quote(),standard:'Konsultasi', alternative:'Konsultasi + pemeriksaan tambahan sesuai kebutuhan',
    alternativeCny:[1000,4500] as [number,number], medical:[line('Konsultasi','',null),line('Berkas','Hanya bila diperlukan')]}
  reconcileScenarios(b,'id')
  assert.equal(total(b.medical),null)
  assert.equal(b.medical.length,1)
  assert.equal(b.alternativeCny,null)
})

test('one itemised estimate never assumes a discount for possible bundling', () => {
  const b = {...quote(),medical:[line('手术费','含手术操作，不另计耗材。'),line('内固定耗材费')]}
  reconcileScenarios(b,'zh')
  assert.match(b.medical[0].note,/分别列出操作和耗材费用/)
  assert.doesNotMatch(b.medical[0].note,/重复计费/)
  assert.doesNotMatch(b.medical[0].note,/不另计耗材/)
  assert.deepEqual(total(b.medical),[600,1600])
  b.medical = [line('Konsultasi','',[500,1500]),line('Berkas','bisa digabung ke biaya konsultasi atau dikenakan terpisah.')]
  reconcileScenarios(b,'id')
  assert.doesNotMatch(b.medical[1].note,/CNY/)
  assert.match(b.standardNote,/ditagih terpisah/)
  assert.deepEqual(total(b.medical),[800,2300])
})

test('cleanup leaves provenance, URLs, unrelated words and medical acronyms intact', () => {
  const clean = (s:string, l:string) => cleanReportCopy({need:s} as GeneratedReport,l).need
  assert.equal(clean('tertiary plus MRI https://example.com/tertiary','id'),'tingkat tersier dan MRI https://example.com/tertiary')
  assert.equal(clean('bawa kepala asal MRI plus CT','ms'),'membawa imej MRI kepala yang asal dan CT')
  assert.equal(clean('equipa, opiniões, iões e protões','pt'),'equipe, opiniões, íons e prótons')
})
