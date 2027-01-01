import test from 'node:test'
import assert from 'node:assert/strict'
import type { GeneratedReport } from './types.js'
import { paediatricRequest, statedAges } from './pricing/serviceTopics.js'
import { readReference } from './pricing/references.js'
import { phaseStudies, outcomeStudies, conservationAdmission } from './pricing/clinicalResources.js'
import { studyWindow, showStudyPhase, showStudyOutcome } from './studyPhase.js'

const references = Object.entries(phaseStudies).map(([id, s]) => ({
  id,
  url: 'https://doi.org/' + s.doi,
  summary: s.zh,
  summaryEn: s.en,
  digest: 'f'.repeat(64),
  checkedAt: new Date().toISOString(),
}))
function report(standard: string, item = standard, schedule: unknown = {}) {
  return {
    aning: {
      team: {},
      budget: {
        standard,
        medical: [{ item, cny: [200, 300] }],
        schedule,
        guide: { faq: [], captions: ['fee', 'stay', 'arrival', 'duration'] },
      },
    },
  } as unknown as GeneratedReport
}
test('age and tumour stage are separate facts in a patient question', () => {
  for (const s of [
    'Stage 1 cancer',
    'STAGE 4 NSCLC',
    'dosage 5 mg',
    'surgery 12 years ago',
    '术后未满三个月',
    '8岁时做过手术',
  ]) {
    assert.equal(paediatricRequest('', s), false, s)
    assert.deepEqual(statedAges(s), [], s)
  }
  for (const s of [
    'I am 48, female',
    'I am 48. Stage 1 cancer.',
    'I’m 48 and I want a consultation.',
    '患者48岁',
    '年龄：48',
    '48 y/o',
  ])
    assert.deepEqual(statedAges(s), [48], s)
  for (const s of ['I am 11.', 'I’m 16, female', 'Age: 15', 'child, age 14', '10 months old', '13周岁'])
    assert.equal(paediatricRequest('', s), true, s)
  assert.deepEqual(statedAges('I am 3.5 weeks after surgery.'), [])
})

test('inpatient and radiation studies keep their own populations, units and scope', async () => {
  const s = conservationAdmission
  const text = [s.doi, ...s.verify].join(' ')
  const read = (doc: string) =>
    readReference('cnBreastStay', async (url, pages) => {
      assert.equal(url, s.url)
      assert.deepEqual(pages, [1, 2, 3])
      return { doc, digest: '2'.repeat(64), checkedAt: new Date().toISOString() }
    })
  const evidence = await read(text)
  assert.ok(evidence)
  for (const changed of [
    text.replace('9.66', '6.96'),
    text.replace('对照组观察组', '观察组对照组'),
    text.replace('前哨淋巴结阳性', ''),
    text + '撤稿',
  ])
    assert.equal(await read(changed), null)
  for (const lang of ['zh', 'en'] as const) {
    const surgery = lang === 'zh' ? '保乳手术加前哨淋巴结活检' : 'Lumpectomy and sentinel node biopsy'
    const plan = surgery + (lang === 'zh' ? '及术后放疗' : ' and whole-breast radiotherapy')
    const intake =
      lang === 'zh' ? '48岁女性，乳腺癌IA期，T1cN0M0。' : 'I am 48, female, with stage IA breast cancer, T1cN0M0.'
    const r = report(plan)
    const b = r.aning.budget
    b.guide!.faq = [[lang === 'zh' ? '需要预留多久？' : 'How long should I stay in China?', 'original']]
    const refs = [evidence, ...references]
    showStudyPhase(r, lang, refs, intake)
    const duration = r.aning.team.duration
    assert.match(duration, /2025/)
    assert.match(duration, /10 (天|days)/)
    assert.match(duration, /3\.5/)
    assert.ok(duration.length <= 380)
    assert.equal(b.guide!.faq[0][1], duration)
    assert.deepEqual(b.medical[0].cny, [200, 300])
    showStudyPhase(r, lang, references, intake)
    assert.doesNotMatch(r.aning.team.duration, /2025/)
    assert.match(r.aning.team.duration, /3\.5/)
    const bundle = report(
      surgery,
      surgery + (lang === 'zh' ? '，含麻醉、常规耗材和床位护理' : ', including anesthesia, supplies and nursing'),
    )
    showStudyPhase(bundle, lang, refs, intake)
    assert.match(bundle.aning.team.duration, /2025/)
    for (const components of lang==='zh'
      ? ['，手术、麻醉、常规耗材、床位及护理合并计费','（麻醉费与耗材费一并计入）','，住院套餐包括耗材和麻醉费',' + 麻醉费 + 床位及耗材']
      : [', surgery, anesthesia, routine supplies and ward care billed together',' (including anesthesia and supplies)',', bundled with standard supplies and nursing',' + anaesthesia + supplies']) {
      const combined=report(surgery,surgery+components)
      showStudyPhase(combined,lang,refs,intake)
      assert.match(combined.aning.team.duration || '', /2025/, components)
      assert.deepEqual(combined.aning.budget.medical[0].cny,[200,300])
    }
    for(const accessory of lang==='zh'
      ? [surgery+'的手术耗材',surgery+'，仅麻醉费和耗材','术前评估：'+surgery,surgery+'（仅计耗材）']
      : ['Preoperative assessment for '+surgery,surgery+' disposable supplies',surgery+', supplies only',surgery+' (anesthesia fee only)']){
      const standalone = report(surgery, accessory)
      showStudyPhase(standalone,lang,refs,intake)
      assert.doesNotMatch(standalone.aning.team.duration || '',/2025/,accessory)
    }
    const separate = report(surgery,lang==='zh'?'保乳手术':'Lumpectomy')
    separate.aning.budget.medical.push({...separate.aning.budget.medical[0],item:lang==='zh'?'前哨淋巴结活检':'Sentinel lymph node biopsy'})
    showStudyPhase(separate,lang,refs,intake)
    assert.match(separate.aning.team.duration || '',/2025/)
    separate.aning.budget.medical.shift()
    showStudyPhase(separate,lang,refs,intake)
    assert.doesNotMatch(separate.aning.team.duration || '',/2025/)
    const onlySupplies = report(surgery, (lang === 'zh' ? '手术耗材，适用于' : 'Supplies for ') + surgery)
    showStudyPhase(onlySupplies, lang, refs, intake)
    assert.doesNotMatch(onlySupplies.aning.team.duration || '', /2025/)
    const op = report(surgery)
    showStudyPhase(op, lang, refs, intake)
    assert.match(op.aning.team.duration, /2025/)
    assert.doesNotMatch(op.aning.team.duration, /3\.5/)
    showStudyPhase(op, lang, [], intake)
    assert.doesNotMatch(op.aning.team.duration, /2025/)
    for (const changed of [
      intake.replace('48', '12'),
      intake.replace('N0', 'N1'),
      intake.replace('M0', 'M1'),
      intake + ' 前哨淋巴结阳性',
      intake + ' Previously had surgery.',
    ]) {
      const other = report(plan)
      showStudyPhase(other, lang, refs, changed)
      assert.doesNotMatch(other.aning.team.duration || '', /2025/)
    }
  }
})

test('published time windows apply only to the stated procedure and to the phase actually studied', () => {
  for (const [name, locale, window] of [
    ['胸腔镜肺叶切除', 'zh', '约 6 或 7 天'],
    ['胸腔镜右上肺切除及淋巴结评估', 'zh', '约 6 或 7 天'],
    ['VATS lobectomy with nodal assessment', 'en', 'About 6 or 7 days'],
    ['Open Whipple resection', 'en', '13.5 days'],
    ['机器人胰十二指肠切除术', 'zh', '11 天'],
    ['Lumpectomy and whole-breast irradiation', 'en', '3.5 or 6 weeks'],
  ]) {
    const r = report(name)
    assert.equal(studyWindow(r, locale, references, '', 35)?.period, window)
    const older = references.map(x=>({...x,checkedAt:new Date(Date.now()-90*86400000).toISOString()}))
    assert.equal(studyWindow(r,locale,older,'',35)?.period,window)
    for (const refs of [
      [],
      references.map((x) => ({ ...x, summary: 'changed' })),
      references.map((x) => ({ ...x, checkedAt: 'invalid' })),
    ]) {
      assert.equal(studyWindow(r, locale, refs, ''), undefined)
    }
    assert.equal(studyWindow(r, locale, references, '', 12), undefined)
    assert.equal(studyWindow(r, locale, references, 'pediatric patient'), undefined)
    assert.equal(studyWindow(report(name, name, { reviewOnly: true }), locale, references, ''), undefined)
    assert.equal(studyWindow(report(name, name, { reference: {} }), locale, references, ''), undefined)
    showStudyPhase(r, locale, references, '')
    assert.equal(r.aning.budget.course, window)
    assert.deepEqual(r.aning.budget.guide?.captions.slice(0, 3), ['fee', 'stay', 'arrival'])
    assert.deepEqual(r.aning.budget.medical[0].cny, [200, 300])
  }
})
test('neither an assessment nor the timing of another technique can supply surgery days', () => {
  for (const standard of [
    '腹腔镜胰十二指肠切除',
    '全肺切除',
    'VATS wedge lung resection',
    '保乳术后部分乳房照射',
    'Follow-up after Whipple surgery',
    '胸腔镜肺叶切除中转开胸',
  ])
    assert.equal(studyWindow(report(standard), 'zh', references, ''), undefined, standard)
  for (const item of ['胰十二指肠切除术前检查', '术前评估', '手术耗材', 'Surgery consultation'])
    assert.equal(studyWindow(report('Whipple', item), 'en', references, ''), undefined, item)
})

test('surgical duration depends on a billed procedure for a bundle or standalone operation',()=>{
  for(const title of ['胸腔镜肺叶切除术','胰十二指肠切除术','VATS lobectomy','Whipple resection']){
    const zh=/肺|胰/.test(title)
    const lang=zh?'zh':'en'
    const combined=zh?'，麻醉费、手术耗材及护理一并计费':', anaesthesia and supplies bundled'
    assert.ok(studyWindow(report(title,title+combined),lang,references,''),title)
    for(const note of zh?['（仅耗材）','的麻醉费','术前评估']:[' (supplies only)',' anesthesia fee',' preoperative consultation'])
      assert.equal(studyWindow(report(title,title+note),lang,references,''),undefined,title+note)
  }
})

test('an irradiation study uses a treatment course, not the planning component of a combined visit', () => {
  for (const [standard, planning, course] of [
    ['保乳术后全乳放疗', '全乳放疗模拟定位与计划设计', '全乳放疗，含定位、计划及分次照射'],
    [
      'Lumpectomy and whole-breast irradiation',
      'Radiation simulation and planning',
      'Whole breast irradiation including planning and treatment delivery',
    ],
  ]) {
    assert.equal(studyWindow(report(standard, planning), 'en', references, ''), undefined)
    assert.equal(studyWindow(report(standard, course), 'en', references, '')?.period, '3.5 or 6 weeks')
  }
})

test('survival is study-specific and never a cure rate or a component of readiness', () => {
  const s = outcomeStudies.npcEarlyImrt
  const refs = [
    {
      id: 'npcEarlyImrt',
      url: 'https://doi.org/' + s.doi,
      summary: s.zh,
      summaryEn: s.en,
      digest: 'a'.repeat(64),
      checkedAt: new Date().toISOString(),
    },
  ]
  const r = report('IMRT')
  const b = r.aning.budget
  const langs = ['zh', 'en'] as const
  for (const lang of langs) {
    b.guide!.faq = [[lang === 'zh' ? '预后怎么样？' : 'What is the prognosis?', 'original']]
    const intake =
      lang === 'zh'
        ? '40岁，活检确诊鼻咽癌，Ⅰ期 T1N0M0，尚未治疗，想了解调强放疗预后。'
        : 'I am 40. Newly diagnosed nasopharyngeal carcinoma. Stage I T1N0M0. Untreated. What is the prognosis after IMRT?'
    const before = r.score
    showStudyOutcome(r, lang, refs, intake)
    assert.equal(b.guide!.faq[0][1], s[lang])
    assert.equal(r.score, before)
    assert.match(s[lang], /2019/)
    assert.match(s[lang], /329/)
    assert.doesNotMatch(s[lang], /治愈率|cure rate/i)
    showStudyOutcome(r, lang, [], intake)
    assert.doesNotMatch(b.guide!.faq[0][1], /%/)
    for (const changed of [
      intake.replace('T1N0M0', 'T2N1M0'),
      intake.replace('40', '12'),
      intake.replace('40', '18'),
      intake.replace('40', '76'),
      intake.replace(/尚未治疗|Untreated/, '已行放疗'),
      intake.replace(/预后|prognosis/, '费用'),
    ]) {
      showStudyOutcome(r, lang, refs, changed)
      assert.doesNotMatch(b.guide!.faq[0][1], /%/)
    }
    const bundle =
      lang === 'zh'
        ? '调强放疗完整疗程，含CT模拟定位、计划验证及分次照射'
        : 'Full IMRT course including simulation, planning and all treatment fractions'
    b.standard = bundle
    b.medical[0].item = bundle
    showStudyOutcome(r, lang, refs, intake)
    assert.equal(b.guide!.faq[0][1], s[lang])
    assert.deepEqual(b.medical[0].cny, [200, 300])
    for (const delivery of [
      '调强放疗（完整疗程，含模拟定位、计划设计、每次照射及疗程内常规复查）',
      'IMRT疗程：含固定、CT模拟定位、图像引导验证及调强照射',
      'Full IMRT course including planning, each treatment fraction and on-treatment reviews',
      ...['原发病灶','局部靶区','头颈部','鼻咽部'].flatMap(site => [20,30,33,35].map(n =>
        'IMRT疗程，含定位、计划、验证以及'+n+'次'+site+'照射')),
      'IMRT course including simulation, planning and 30 head and neck radiation fractions',
      'IMRT course covering treatment planning and 28 target-volume fractions',
    ]) {
      b.medical[0].item=delivery
      showStudyOutcome(r,lang,refs,intake)
      assert.equal(b.guide!.faq[0][1],s[lang],delivery)
    }
    for (const part of [
      'IMRT完整疗程复查',
      'IMRT计划设计与验证，不含30次靶区照射',
      'CT模拟定位及30次头颈照射计划设计',
      'IMRT planning for 33 head and neck radiation fractions',
      'IMRT planning and 30 head and neck radiation fractions billed separately',
      '调强放疗完整疗程：仅做计划，照射另计',
      'IMRT full course planning only, delivery charged separately',
      'IMRT定位与计划',
      'IMRT全疗程评估',
      'IMRT单次照射',
      'IMRT计划验证，不含分次照射',
      'CT simulation and planning for IMRT',
      'Evaluation for IMRT',
      'IMRT per fraction',
      'IMRT, excluding treatment delivery',
      'IMRT planning and beam delivery review',
      'IMRT after surgery',
    ]) {
      b.medical[0].item = part
      showStudyOutcome(r, lang, refs, intake)
      assert.doesNotMatch(b.guide!.faq[0][1], /%/, part)
    }
    b.medical[0].item = 'IMRT'
    b.standard = 'IMRT + chemotherapy'
    showStudyOutcome(r, lang, refs, intake)
    assert.doesNotMatch(b.guide!.faq[0][1], /%/)
    b.standard = 'IMRT'
  }
})

test('a ward budget stays distinct from study results and withdrawn evidence cannot survive a reopen', () => {
  for (const lang of ['zh', 'en'] as const) {
    const zh = lang === 'zh'
    const r = report(zh ? '胸腔镜肺叶切除' : 'VATS pulmonary lobectomy')
    const b = r.aning.budget
    b.medical.push({
      item: zh
        ? '围手术期照护（按术后住院约7至14天估算）'
        : 'Inpatient care, assuming a hospital stay of 7 to 14 days',
      cny: [10, 30],
      note: zh ? '每天' : 'Per day',
      billing: 'separate',
    })
    b.guide!.faq = [[zh ? '住院多久？' : 'How long is my hospital stay?', '']]
    const prices = structuredClone(b.medical)
    showStudyPhase(r, lang, references, zh ? '59岁' : 'Age 59.')
    assert.match(b.guide!.captions[3], /7–14/)
    assert.match(b.guide!.faq[0][1], /5\.63/)
    assert.match(b.guide!.faq[0][1], /7–14/)
    showStudyPhase(r, lang, [], zh ? '59岁' : 'Age 59.')
    assert(!/5\.63|6\.76|7–14/.test([b.guide!.captions[3], b.guide!.faq[0][1], r.aning.team.duration].join(' ')))
    assert.deepEqual(b.medical, prices)
    b.medical[1].item = zh ? '住院护理，术后第7至14天复查' : 'Inpatient care, assuming 7 days of oral medication'
    showStudyPhase(r, lang, references, zh ? '59岁' : 'Age 59.')
    assert(!/7–14|7天|7 days/.test(b.guide!.captions[3]))
  }
})
