import test from 'node:test'
import assert from 'node:assert/strict'
import { localizeStrings, outputLanguage } from './reportLocale.js'
import { createMedicalLlmUsageMetrics, runWithMedicalLlmUsageMetrics } from './medicalLlmProvider.js'

test('repair only the mixed strings and keep structured amounts and scores', async () => {
  const raw = { title: 'English', score: 72, stay: '预计7–21天', aning: { stay: '预计7–21天', cost: [5200, 9200], note: '请确认' } }
  const batches: string[][] = []
  const out = await localizeStrings(raw, 'en', async (values, language) => {
    assert.equal(language, 'English')
    batches.push([...values])
    return batches.length === 1 ? { 0: '7–22 days', 1: 'Please confirm' } : { 0: 'Estimated [[N0]]–[[N1]] days' }
  })
  assert.deepEqual(batches, [['预计7–21天','请确认'],['预计[[N0]]–[[N1]]天']])
  assert.deepEqual(out, { title:'English', score:72, stay:'Estimated 7–21 days', aning:{stay:'Estimated 7–21 days',cost:[5200,9200],note:'Please confirm'} })
  assert.equal(raw.stay,'预计7–21天')
})

test('unresolved mixed language, markup or changed amounts cannot be published', async () => {
  for (const candidate of ['约 5', 'about 6', '<b>5</b>', '', null]) {
    await assert.rejects(localizeStrings('约 5','en',async()=>({0:candidate})), /Incomplete report localization/)
  }
})

test('Chinese and already localized output skip translation', async () => {
  const never = async () => assert.fail('no request expected')
  assert.equal(await localizeStrings('英文','zh',never),'英文')
  assert.equal(await localizeStrings('English','en',never),'English')
  for (const locale of ['en','ms','id','pt','ru','mn'] as const) {
    const out = await localizeStrings(['中文'],locale,async (_,language)=>({0:language}))
    assert.ok(outputLanguage(locale).includes(out[0]))
  }
})

test('deduplicates repeated labels across large nested reports and limits parallel batches', async () => {
  const entries = Array.from({length: 140}, (_, i) => ({ title: '资料' + i, score: i, items: ['资料' + i] }))
  let active = 0, peak = 0, count = 0
  const output = await localizeStrings(entries, 'en', async values => {
    count += values.length
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, 5))
    active--
    return values.map(text => text.replace('资料', 'Record '))
  })
  assert.equal(peak, 2)
  assert.equal(count, entries.length)
  assert.equal(output[139].items[0], 'Record 139')
  assert.equal(output[139].score, 139)
})

test('localizes post-generation labels in the selected language without translating the source URL or changing amounts', async () => {
  const url = 'https://example.org/rates/2026?a=2'
  const note = 'Public reference CNY 24.5 · ' + url
  const visible = {note, copy: note, count: 42, local: 'Tarifa local'}
  const inLanguage = await localizeStrings(visible, 'pt', async (values,language) => {
    assert.equal(language,'Portuguese')
    assert.deepEqual(values,['Public reference CNY 24.5'])
    return ['Referência pública CNY 24.5']
  }, new Set([note]))
  assert.equal(inLanguage.note, 'Referência pública CNY 24.5 · ' + url)
  assert.equal(inLanguage.note, inLanguage.copy)
  assert.equal(inLanguage.local,visible.local)
  assert.equal(inLanguage.count,42)
  for(const bad of ['CNY 245','CNY 24.5 https://example.net','CNY 24.5 <a>']) {
    await assert.rejects(localizeStrings(note,'ms',async()=>[bad],new Set([note])),/Incomplete report localization/)
  }
})

test('local billing terms preserve prices, citations and provenance',async()=>{
 const {reportTerms}=await import('./reportTerms.js')
 const url='https://example.org/course/Checked'
 const pricing={scope:'municipal class I'}
 const report={pricing,note:'municipal class I · IMRT CNY 1,900/session, max billed 24 sessions, base cap 45,600 · Checked 2026-12-21 · '+url}
 for(const locale of ['id','ms','pt']){
  const localized=reportTerms(report,locale)
  assert.equal(localized.pricing,pricing)
  assert.ok(localized.note.endsWith(url))
  assert.doesNotMatch(localized.note.split('https')[0],/class I|session|base cap|Checked|max billed/)
  assert.deepEqual(localized.note.match(/[0-9,.]+/g),report.note.match(/[0-9,.]+/g))
 }
 assert.deepEqual(reportTerms(report,'en'),report)
})

test('repair also covers English route notes within local prose and preserves reference ids', async () => {
  const { repairForeignCopy } = await import('./reportLocale.js')
  const pricing={references:[{id:'clinic',summaryEn:'Clinic with follow-up care'}]}
  const input={aning:{pricing,world:{routes:[{method:'Screening with ECG',wait:'Precheck 1 hari'}]}}} as unknown as Parameters<typeof repairForeignCopy>[0]
  const fixed=await repairForeignCopy(input,'id',async(values)=>{
    assert.deepEqual(values,['Screening with ECG'])
    return ['Pemeriksaan dengan EKG']
  })
  assert.equal(fixed.aning?.world.routes[0].method,'Pemeriksaan dengan EKG')
  assert.equal(fixed.aning?.world.routes[0].wait,'Pratinjau awal 1 hari')
  assert.deepEqual(fixed.aning?.pricing,pricing)
  await assert.rejects(repairForeignCopy(input,'pt',async values=>values),/Incomplete report localization/)
})

test('reject an extra numeral and request stricter placeholder preservation', async () => {
  const out = await localizeStrings('单人陪同，行程 2 天', 'en', async (_values,_lang,strict) =>
    [strict ? 'One companion, [[N0]] days' : '1 companion, 2 days'])
  assert.equal(out, 'One companion, 2 days')
})
test('masked retries require each slot in order even for equal amounts', async () => {
  for (const bad of ['[[N1]] and [[N0]]', '[[N0]] and [[N0]]', '[[N0]] and 5', '5 and 5',
    '[[N0]] and [[N1]], ６', '[[N00]] and [[N1]]']) {
    let calls=0
    const result = await localizeStrings('初诊 5，复诊 5', 'en', async (_,__,masked)=>{
      calls++
      if (!masked) return ['The visit costs 9']
      return [calls===2 ? bad : 'First visit [[N0]], follow-up [[N1]]']
    })
    assert.equal(result,'First visit 5, follow-up 5')
    assert.equal(calls,3,bad)
  }
})

test('internal score evidence stays verbatim in every locale',async()=>{
  const scoreBasis={version:4,spans:[{quote:'复诊4至6次'}],audit:{price:'partner'}}
  for(const locale of ['en','pt','ms','id'] as const){
    const out=await localizeStrings({scoreBasis},locale,async()=>{throw Error('sent evidence to translator')},new Set(['partner']))
    assert.deepEqual(out.scoreBasis,scoreBasis)
  }
})
test('foreign prose repair excludes private scoring provenance',async()=>{
 const {repairForeignCopy}=await import('./reportLocale.js')
 const scoreBasis={version:4,spans:[{quote:'The treatment lasts five weeks.'}]}
 const report={aning:{budget:{scoreBasis}}} as unknown as Parameters<typeof repairForeignCopy>[0]
 const result=await repairForeignCopy(report,'pt',async()=>assert.fail('no translation of evidence'))
 assert.deepEqual(result.aning?.budget.scoreBasis,scoreBasis)
})

test('localization retries count against first-pass quality, ordinary localization does not',async()=>{
  const usage=createMedicalLlmUsageMetrics()
  await runWithMedicalLlmUsageMetrics(usage,async()=>{
    await localizeStrings(['请先预约'],'en',async()=>['Book ahead.'])
    assert.equal(usage.repairs,undefined)
    const visit=await localizeStrings('预计 6 天','en',async(_values,_language,strict)=>
      [strict?'Allow [[N0]] days':'Allow 7 days'])
    assert.equal(visit,'Allow 6 days')
  })
  assert.deepEqual(usage.repairs,{localization:1})
})
