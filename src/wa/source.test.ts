import test from 'node:test'
import assert from 'node:assert/strict'
import { attribution } from './routing.js'
import { describeSource, trackingSource } from './source.js'

test('all landing and Aning buttons have distinct operator labels', () => {
  const entries = [
    ...['booking', 'hero', 'final', 'phone', 'social', 'sticky'].map((k) => 'implant-landing-' + k),
    'footer-shared',
    'm08-direct',
    'm08-direct-quote',
    'm08-direct-records',
    'm08-direct-report',
    'm08-direct-appointment',
  ]
  const labels = entries.map(
    (entry) => describeSource(attribution({ src: 'landing', lang: 'en', entry })).place,
  )
  assert.equal(new Set(labels).size, entries.length)
  assert(labels.every((label) => label.startsWith('种植牙落地页（英文） → ') && !label.includes('其他')))
})

test('organic, untagged, paid and direct links are not conflated', () => {
  const landing = attribution({ src: 'landing', entry: 'implant-landing-sticky', channel: 'unknown' })
  assert.equal(describeSource(landing).summary, '【独立站】渠道未标注\n种植牙落地页 → 悬浮咨询按钮')
  assert.match(trackingSource(landing), /channel=meta/)
  const home = { src: 'site', entry: 'footer-123-45', page: 'patient-home', lang: 'ms' }
  assert.equal(
    describeSource(attribution({ ...home, utm_source: 'Google', utm_medium: 'organic' })).summary,
    '【独立站】Google 自然搜索\n首页（马来语） → 页脚咨询按钮',
  )
  assert.equal(describeSource(attribution({ ...home, utm_source: 'facebook' })).channel, 'Facebook')
  assert.equal(describeSource(attribution({ ...home, channel: 'paid' })).channel, '付费广告')
  assert.equal(
    describeSource(attribution({ utm_source: 'IG', utm_medium: 'CPC' })).summary,
    '【WhatsApp 直链】Instagram 付费广告',
  )
  assert.equal(describeSource(attribution({})).summary, '【WhatsApp 直链】渠道未标注')
})

test('unknown codes use generic operator labels and private data is discarded', () => {
  const row = attribution({
    src: 'site',
    lang: 'zz',
    page: 'constructor',
    entry: 'some_new_code',
    landing: '/report?submissionNo=secret',
    contact_path: '/records/secret',
    utm_campaign: 'abc\nsecret',
    utm_source: '<script>secret</script>',
    age: 'secret',
    answers: 'secret',
    text: 'secret',
  })
  assert.equal(describeSource(row).summary, '【独立站】渠道未标注\n其他站内页面 → 其他咨询按钮')
  assert.doesNotMatch(trackingSource(row) + JSON.stringify(row), /secret/)
})
