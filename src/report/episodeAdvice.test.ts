import test from 'node:test'
import assert from 'node:assert/strict'
import type { GeneratedReport } from './types.js'
import {
  alignEpisodeAdvice,
  alignFractionTiming,
  alignTestPurpose,
  beyondInitialStage,
} from './episodeAdvice.js'
import { reconcileDecision } from './decisionIntegrity.js'
import { patientScope } from './pricing/patientScope.js'
import { patientWording } from './patientWording.js'

function referenceCase(zh = true) {
  const selected = zh ? '初治鼻咽癌调强放疗' : 'IMRT for primary nasopharyngeal cancer'
  const alternative = zh ? '同步放化疗' : 'Concurrent chemoradiation'
  const old = zh ? '也可以考虑质子治疗吗？' : 'Should I consider proton therapy?'
  const guide = { captions: ['', '', '', ''], faq: [[old, old]] }
  const disease = zh ? '鼻咽癌I期 T1N0M0' : 'Stage I nasopharyngeal cancer T1N0M0'
  const bill = zh ? '调强放疗完整疗程，照射32次' : 'Full course of IMRT, 32 fractions'
  const drug = zh ? '同期化疗药物' : 'Concurrent chemotherapy'
  const extra = zh ? '血常规' : 'Repeat blood test'
  return {
    highlights: [old],
    concerns: [{ concern: old, solution: old }],
    aning: {
      team: { hospitals: [], preparation: [] },
      budget: {
        disease,
        standard: selected,
        guide,
        imrtSessions: 32,
        standardDescription: zh ? '疗程约5至7周。' : 'This course takes 5 to 7 weeks.',
        medical: [{ item: bill, note: '', cny: [100, 300], billing: 'separate' }],
        extras: [
          { item: drug, cny: null, billing: 'conditional' },
          { item: extra, cny: null, billing: 'conditional' },
        ],
        alternative,
        alternativeCny: [200, 600],
        alternativeNote: '',
        reminders: ['', '', ''],
        message: '',
        schedule: {
          reference: {
            range: [5, 7],
            unit: 'week',
            series: true,
            healing: false,
            staged: false,
            study: false,
          },
          trips: [],
        },
      },
      pricing: {
        references: [
          {
            id: 'npcExternalTime',
            url: 'https://www.cancerresearchuk.org/about-cancer/nasopharyngeal-cancer/treatment/radiotherapy/external',
            checkedAt: new Date().toISOString(),
            digest: 'e'.repeat(64),
          },
        ],
      },
      world: {
        interpretation: [old],
        routes: ['A', 'B'].flatMap((country) =>
          [selected, alternative].map((method) => ({ country, method })),
        ),
      },
    },
  } as unknown as GeneratedReport
}

test('initial stage projection removes other-stage alternatives and stale advice without changing the primary charge', () => {
  for (const lang of ['zh', 'en'] as const) {
    const r = referenceCase(lang === 'zh')
    const a = r.aning,
      b = a.budget
    const subj = b.disease
    const old = b.alternative
    assert(beyondInitialStage(b, subj))
    reconcileDecision(r, lang, subj)
    assert.equal(b.alternativeCny, null)
    assert(!b.alternative && b.singlePlan)
    assert.equal(a.world.routes.length, 2)
    assert(!a.world.routes.some((row) => row.method === old))
    assert(
      !/质子|proton/i.test(JSON.stringify([b.guide?.faq, a.world.interpretation, r.highlights, r.concerns])),
    )
    assert.equal(b.extras?.length, 2)
    const view = structuredClone(a)
    patientScope(view, lang, subj)
    assert.match(view.budget.patientReminders![2], /血常规|blood test/i)
    assert.doesNotMatch(view.budget.patientReminders![2], /化疗|chemotherapy/i)
    assert.equal(b.extras?.length, 2)
    assert.deepEqual(view.budget.medical[0].cny, [100, 300])
    const applied = structuredClone(a)
    reconcileDecision(r, lang, subj)
    assert.deepEqual(a, applied)
    assert(!beyondInitialStage(referenceCase().aning.budget, '鼻咽癌III期，T3N2M0'))
  }
})
test('a quoted course uses its own verified treatment cadence, never a cap, interval or conflicting count', () => {
  for (const lang of ['zh', 'en'] as const) {
    const a = referenceCase(lang === 'zh').aning
    alignFractionTiming(a, lang, '')
    assert.deepEqual(a.budget.schedule!.reference?.range, [7, 7])
    assert.match(a.budget.guide!.captions[3], /32/)
    assert.doesNotMatch(a.budget.standardDescription || '', /5至7|5 to 7/)
    assert.equal(a.budget.schedule?.trips.length, 0)
    const exact = structuredClone(a)
    alignFractionTiming(a, lang, '')
    assert.deepEqual(a, exact)
  }
  const same = referenceCase(false).aning
  same.budget.medical[0].item = 'Full course of IMRT'
  alignFractionTiming(same, 'en', '')
  assert.deepEqual(same.budget.schedule!.reference?.range, [7, 7])
  const conflicting = referenceCase(false).aning
  alignFractionTiming(conflicting, 'en', 'My doctor proposed 28 fractions.')
  assert.deepEqual(conflicting.budget.schedule!.reference?.range, [5, 7])
  for (const op of [
    (a: GeneratedReport['aning']) => (a.pricing!.references = []),
    (a: GeneratedReport['aning']) => (a.pricing!.references![0].url = 'https://example.test'),
    (a: GeneratedReport['aning']) => (a.pricing!.references![0].checkedAt = 'invalid'),
    (a: GeneratedReport['aning']) => (a.budget.imrtSessions = 30),
    (a: GeneratedReport['aning']) => (a.budget.medical[0].item = '调强放疗完整疗程，收费上限32次'),
    (a: GeneratedReport['aning']) => (a.budget.medical[0].item = '调强放疗完整疗程，照射30到32次'),
    (a: GeneratedReport['aning']) => (a.budget.schedule!.planningOnly = true),
    (a: GeneratedReport['aning']) => (a.budget.standard = '再照射调强放疗'),
  ]) {
    const a = referenceCase().aning
    op(a)
    const original = structuredClone(a)
    alignFractionTiming(a, 'zh', '')
    assert.deepEqual(a, original)
  }
})
test('only unrequested alternatives are removed and immune tests are distinct from genetic results', () => {
  for (const lang of ['zh', 'en'] as const) {
    const r = referenceCase(lang === 'zh')
    const a = r.aning
    const before = structuredClone(r)
    alignEpisodeAdvice(r, lang, lang === 'zh' ? '我还想咨询质子治疗。' : 'I am interested in proton therapy.')
    assert.deepEqual(r, before)
    a.budget.disease = lang === 'zh' ? '肺腺癌' : 'Lung cancer'
    a.team.preparation = [{ title: 'EGFR & PD-L1', description: 'targeted treatment' }]
    alignTestPurpose(a, lang, a.budget.disease)
    const purpose = a.team.preparation[0].description
    assert.match(purpose, /靶向|targeted/i)
    assert.match(purpose, /免疫|immunother/i)
    assert.match(purpose, /PD-L1/)
  }
})
test('unpriced accessory conditions keep scope, triggers and language and can be read in short sentences', () => {
  for (const lang of ['zh', 'en']) {
    const a = referenceCase(lang === 'zh').aning
    const items =
      lang === 'zh'
        ? [
            '单侧补充评估（按需复诊）',
            '分期影像检查（单部位）',
            '术中可能使用的特殊材料',
            '不同规格的治疗器械和附件',
            '术后用药（按七天计算）',
            '并发症处理及重症监护',
            '复印和翻译已有的病理报告',
            '一名家属陪护服务（仅限院内）',
            '复查后续康复调整',
          ]
        : [
            'additional tests ordered at assessment',
            'contrast MRI if needed for staging',
            'accessories only if required for the procedure',
            'alternative materials at the same centre',
            'medication after surgery for seven days',
            'care for any complications',
            'translation of medical records',
            'overnight stay for a companion if allowed',
          ]
    const line = a.budget.extras![0]
    a.budget.extras = items.map((item) => ({ ...line, item }))
    patientScope(a, lang)
    const note = a.budget.patientReminders![2]
    for (const item of items) assert(note.includes(item), item)
    assert(note.split(/[。.]/).length >= 4, note)
    const before = structuredClone(a)
    patientScope(a, lang)
    assert.deepEqual(a, before)
  }
})
test('retiring internal qualifiers never leaves a predicate without an object', () => {
  const r = referenceCase()
  for (const sentence of [
    '本预算只作情景假设，不代表已确定适用。',
    '本次估算仅为情景，费用会随所需检查而变化。',
    '本次预算只作，不代表治疗建议。',
  ]) {
    r.aning.budget.standardDescription = sentence
    patientWording(r, 'zh')
    assert.match(r.aning.budget.standardDescription, /仅供参考/)
    assert.doesNotMatch(r.aning.budget.standardDescription, /情景|只作，|仅为，/)
  }
})

test('discard the unrelated resection in archived answers, summaries and the fee comparison', () => {
  for (const zh of [true, false]) {
    const report = referenceCase(zh)
    const { budget: b, team: t, world: w } = report.aning
    b.disease = zh ? '胰头癌' : 'Pancreatic head cancer'
    const wrong = zh ? '胰体尾切除术' : 'Distal pancreatectomy'
    b.standard = zh ? '胰十二指肠切除术' : 'Whipple procedure'
    b.medical[0].item = b.standard
    b.alternative = wrong
    b.uncertainty = zh ? '术后病理会决定术式。' : 'Final pathology will change the surgical approach.'
    b.guide!.faq[0] = ['?', wrong]
    report.concerns[0].solution = t.advancedAnswer = w.interpretation[0] = report.highlights![0] = wrong
    for (const [i, r] of w.routes.entries()) r.method = i % 2 ? wrong : b.standard
    reconcileDecision(report, zh ? 'zh' : 'en', b.disease)
    assert(!JSON.stringify(report).includes(wrong))
    assert.equal(b.alternativeCny, null)
    assert.doesNotMatch(b.uncertainty, /病理会决定术式|will change the surgical/)
    assert.deepEqual(b.medical[0].cny, [100, 300])
  }
})

test('postoperative findings cannot select the first procedure in another part of the report',()=>{
  for(const zh of [true,false]){
    const r=referenceCase(zh), b=r.aning.budget
    b.disease=zh?'乳腺癌':'Breast cancer'
    b.standard=zh?'保乳手术加术后放疗':'Lumpectomy followed by postoperative radiotherapy'
    b.medical[0].item=b.standard
    const opening=zh?'先评估能否保乳。\n术后病理决定后续方案。':'Assess whether breast conservation is an option.\nFinal pathology informs later treatment.'
    b.message=opening
    b.planComparison=zh?'能否保乳、是否放疗都由术后病理决定。':'Whether breast conservation is an option depends on final pathology.'
    b.standardDescription=zh?'适用于单发病灶者；最终术式根据术后病理决定。':'Suitable when there is one lesion. The choice of surgery depends on final pathology.'
    b.patientReminders=[b.planComparison]
    reconcileDecision(r,zh?'zh':'en',b.disease)
    assert.equal(b.message,opening)
    assert.match(b.planComparison,zh?/术前影像/:/scans/)
    assert.doesNotMatch(b.standardDescription,/最终术式|choice of surgery/i)
    assert.match(b.patientReminders[0],zh?/费用/:/hospital bill/)
  }
})

test('a contraindication to one option is not a shared prerequisite of both operations',()=>{
  for(const zh of [true,false]){
    const r=referenceCase(zh), b=r.aning.budget
    b.disease=zh?'乳腺癌':'Breast cancer'
    b.standard=zh?'保乳手术':'Lumpectomy'
    b.alternative=zh?'乳房切除术':'Mastectomy'
    b.medical[0].item=b.standard
    b.standardDescription=zh?'适用于可获得阴性切缘者；能否保乳由术中切缘和标本病理决定。':'The surgeon first checks the extent of the disease.'
    b.alternativeDescription=zh?'存在保乳禁忌时可讨论全切。':'An option when breast conservation is contraindicated.'
    const contrast=zh?'保乳后需另计放疗，乳房切除后可能涉及重建费用。':'Reconstruction can affect the cost of mastectomy.'
    b.planComparison=(zh?'两种术式都只在病灶单发且无保乳禁忌时二选一，':'Both operations require no contraindications to breast conservation. ')+contrast
    reconcileDecision(r,zh?'zh':'en',b.disease)
    assert.equal(b.planComparison,contrast)
    assert.doesNotMatch(b.standardDescription,/标本病理决定/)
    assert.match(b.alternativeDescription,zh?/保乳禁忌/:/contraindicated/)
    const shared=zh?'两种手术都只在能耐受麻醉时考虑。':'Both operations require preoperative assessment. '
    b.planComparison=shared+contrast
    reconcileDecision(r,zh?'zh':'en',b.disease)
    assert.equal(b.planComparison,shared+contrast)
  }
})

test('an intraoperative margin in a list is not a new clinical decision',()=>{
  const r=referenceCase(),b=r.aning.budget
  b.disease='乳腺癌'
  b.standard='保乳手术和术后放疗'
  b.medical[0].item=b.standard
  b.uncertainty='能否保乳取决于影像评估、术中切缘和术后病理。'
  b.standardDescription='适用于可完整切除者；最终能否保乳由术中切缘和术后病理决定。'
  const valid='术前评估能否保乳，术后病理决定辅助治疗。'
  b.message=valid
  reconcileDecision(r,'zh',b.disease)
  assert.equal(b.message,valid)
  assert.doesNotMatch(b.uncertainty+b.standardDescription,/术中切缘和术后病理/)
  assert.match(b.standardDescription,/可完整切除者/)
})

test('the choice of adjuvant medication is separate from a decision to operate',()=>{
  for(const zh of [true,false]){
    const r=referenceCase(zh),b=r.aning.budget
    const need=zh?'确诊乳腺癌。尚未手术。希望评估保乳手术和内分泌治疗。':'I have breast cancer. I want to discuss lumpectomy and hormone therapy.'
    b.disease=zh?'乳腺癌':'Breast cancer'
    b.standard=zh?'保乳手术':'Lumpectomy'
    b.medical[0].item=b.standard
    b.message=zh?'保乳取决于绝经状态。\n可提前咨询预估费用。':'Lumpectomy depends on menopausal status.\nAsk about costs.'
    reconcileDecision(r,zh?'zh':'en',need)
    assert.match(b.message,zh?/内分泌用药.*绝经/:/menopausal status.*hormone therapy/)
    assert.doesNotMatch(b.message,zh?/保乳取决于绝经/:/Lumpectomy depends on menopausal/)
    assert.match(b.message,zh?/可提前咨询/:/Ask about costs/)
  }
})

test('a surgical decision and a later treatment decision have different evidence and timing', () => {
  for (const zh of [true, false]) {
    const r = referenceCase(zh)
    const b = r.aning.budget
    b.disease = zh ? '肺腺癌' : 'Lung adenocarcinoma'
    b.standard = zh ? '肺叶切除术' : 'Lobectomy'
    b.medical[0].item = b.standard
    b.message = zh
      ? '先请胸外科评估手术条件。能否手术和 EGFR-TKI 适用性需结合术后病理判断。'
      : 'The type of surgery and EGFR targeted therapy both depend on postoperative pathology.'
    reconcileDecision(r, zh ? 'zh' : 'en', b.disease)
    assert.match(b.message, zh ? /胸外科.*如果接受手术.*术后病理.*EGFR/ : /first step.*After surgery.*EGFR/i)
    assert.doesNotMatch(b.message, /能否手术和 EGFR|both depend/)
    const once = b.message
    reconcileDecision(r, zh ? 'zh' : 'en', b.disease)
    assert.equal(b.message, once)
  }
})
