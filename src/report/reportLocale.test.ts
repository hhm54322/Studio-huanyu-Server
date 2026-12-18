import test from 'node:test'
import assert from 'node:assert/strict'
import { localizeStrings, outputLanguage } from './reportLocale.js'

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
