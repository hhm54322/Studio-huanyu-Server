import test from 'node:test'
import assert from 'node:assert/strict'
import { caseFacts, markerConflict, partnerInquiry, referralSubject } from './caseFacts.js'
import { caseIssues, conflictingClaim, repairConditionalNotes } from './caseConsistency.js'
import { requestedSpecialty, specialtyConflict } from './briefCatalogue.js'
import { medicationMonths } from './clinicalIntent.js'
import { ambiguousCharges, mixedLine, reconcileInclusions } from './includedServices.js'
import { assessmentRequested, treatmentBudgetRequested } from './serviceScope.js'
import { primary } from './pricing/clinicalResources.js'
import { specifiesSite } from './archiveStage.js'

test('a procedure as a future requirement is not a statement of completed care',()=>{
  const pending=caseFacts('胰腺癌。尚未手术或化疗。')
  for(const text of ['在已手术并由医生根据术后病理决定方案后实施。','在已完成手术后再评估有无化疗需要。','Only after the patient has completed surgery and a review.']){
    assert(!caseFacts(text).prior.includes('surgery'),text)
    assert(!conflictingClaim(text,pending),text)
  }
  for(const text of ['已经做过手术。','患者已手术并出现感染。'])
    assert(caseFacts(text).prior.includes('surgery'),text)
})

test('an inpatient amount cannot span international and VIP wards',()=>{
  const row=(item:string,note='')=>({item,note,cny:[20,30] as [number,number]})
  assert(mixedLine(row('肺叶切除（国际医疗部/特需自费住院）')))
  assert(mixedLine(row('Surgery','International / VIP services combined')))
  assert(!mixedLine(row('Surgery','Excludes international / VIP services')))
  assert(!mixedLine(row('国际部自费住院','升级特需病房另计。')))
  assert(!mixedLine(row('住院','按普通病房收费；若升级特需/国际医疗部，费用另计。')))
  assert(mixedLine(row('国际部/特需住院手术，不含药费')))
})

test('a request to rule out disease is neither confirmation nor a completed exclusion', () => {
  for (const [disease, key] of [
    ['乳腺癌', 'breast_cancer'],
    ['口腔癌', 'oral_cancer'],
    ['肺癌', 'lung_cancer'],
  ] as const) {
    for (const q of [
      '排除' + disease,
      '尚未排除' + disease,
      disease + '不能完全排除',
      '能否排除' + disease,
    ]) {
      assert.deepEqual(caseFacts(q).suspected, [key], q)
      assert.deepEqual(caseFacts(q).reported, [], q)
      assert.deepEqual(caseFacts(q).denied, [], q)
    }
    for (const q of ['已排除' + disease, '检查已经排除' + disease, '排除了' + disease, disease + '被排除'])
      assert.deepEqual(caseFacts(q).denied, [key], q)
  }
  for (const s of [
    'Rule out lung cancer',
    'Lung cancer cannot be ruled out',
    'Lung cancer has not been excluded',
    'We could not exclude lung cancer',
  ])
    assert.deepEqual(caseFacts(s).suspected, ['lung_cancer'], s)
  for (const s of ['Lung cancer has been ruled out', 'Lung cancer was excluded', 'Lung cancer ruled out'])
    assert.deepEqual(caseFacts(s).denied, ['lung_cancer'], s)
})

test('preserves separate family, suspected and denied conditions and proposed care in both languages', () => {
  for (const complaint of [
    '父亲患肺癌。活检确诊胰腺导管腺癌ⅠA期（T1N0M0）。无糖尿病，疑似甲状腺癌。尚未手术、化疗或放疗。希望来华评估胰十二指肠切除及术后辅助化疗。',
    'My father had lung cancer. Biopsy confirmed stage IA pancreatic ductal adenocarcinoma (T1 N0 M0) without diabetes. Suspected thyroid cancer. No prior surgery, chemotherapy or radiation. I want to discuss Whipple resection and adjuvant chemotherapy.',
  ]) {
    const facts = caseFacts(complaint)
    assert.deepEqual(facts.reported, ['pancreatic_cancer'])
    assert.deepEqual(facts.familyOnly, ['lung_cancer'])
    assert.deepEqual(facts.denied, ['diabetes'])
    assert.deepEqual(facts.suspected, ['thyroid_cancer'])
    assert.deepEqual(facts.stage, ['IA'])
    assert.deepEqual(facts.tnm, ['T1N0M0'])
    assert.deepEqual(facts.prior, [])
    assert.deepEqual(facts.notReceived, ['surgery', 'chemotherapy', 'radiation'])
    assert.deepEqual(facts.requested, ['surgery', 'chemotherapy'])
    assert.equal(facts.conflictingHistory, false)
    assert.equal(requestedSpecialty('other', complaint), 'pancreatic_cancer')
    for (const line of [
      '你合并糖尿病。',
      'You have lung cancer.',
      'You already received chemotherapy.',
      '病理证实甲状腺癌。',
      '患者已接受手术。',
      'stage IVB',
      'T3N0M0',
    ])
      assert.ok(conflictingClaim(line, facts), line)
    for (const line of [
      '如果复核提示Ⅱ期再讨论。',
      '请带好既往检查资料。',
      'Your father had lung cancer.',
      'If you have diabetes, tell your surgeon.',
      'Review for suspected thyroid cancer.',
      'Surgery and possible postoperative chemotherapy',
      'cT1N0M0',
    ])
      assert.equal(conflictingClaim(line, facts), undefined, line)
  }
})
test('stage and pathology grade, biomarker separators, and actual treatment chronology remain distinct', () => {
  const zh = caseFacts(
    '左乳浸润性导管癌Ⅱ级。分期IA期，ER、PR阳性，HER2阴性，Ki-67 15%。已行手术，未接受放疗。希望了解内分泌治疗。',
  )
  const en = caseFacts(
    'Stage IA grade II breast cancer. ER/PR-positive, HER2-negative, Ki-67 15%. I had surgery but no radiotherapy. Seeking endocrine therapy.',
  )
  for (const facts of [zh, en]) {
    assert.deepEqual(facts.stage, ['IA'])
    assert.deepEqual(facts.prior, ['surgery'])
    assert.deepEqual(facts.notReceived, ['radiation'])
    assert.deepEqual(facts.requested, ['endocrine'])
    assert.equal(facts.markers.length, 4)
    const draft = {
      disease: 'Stage IB',
      opening: 'Your HER2-positive cancer',
      tech: 'ER- PR-',
      timing: 'If further surgery is needed',
      records: 'No prior surgery',
      schedule: [{ title: 'Ki-67 50%' }],
    }
    assert.deepEqual(
      caseIssues(draft, facts).map((x) => x.field),
      ['disease', 'opening', 'tech', 'records', 'schedule'],
    )
    for (const m of ['HER2阴性', 'HER2-negative', 'ER阳性', 'PR+', 'Ki67 15%'])
      assert.equal(conflictingClaim(m, facts), undefined)
  }
  assert.equal(markerConflict('EGFR exon 19 deletion', 'EGFR 19外显子缺失'), false)
  assert.equal(markerConflict('EGFR L858R', 'EGFR阴性'), true)
  assert.equal(markerConflict('EGFR L858R', 'EGFR阳性'), false)
  assert.ok(caseFacts('I have completed surgery. I have had no prior treatment.').conflictingHistory)
  assert.ok(caseFacts('肺癌，T2N1M0，出现远处转移。').conflictingHistory)
  assert.equal(caseFacts('浸润性导管癌Ⅱ级；尚未分期').stage.length, 0)
  assert.deepEqual(caseFacts('既往行肺叶切除，术后未化疗，希望来华复查。').prior, ['surgery'])
  assert.deepEqual(caseFacts('胰头肿瘤待排。').reported, [])
  assert.deepEqual(caseFacts('肺腺癌未见远处转移。').reported, ['lung_cancer'])
  const scan = caseFacts('胰腺癌，肝肺无转移。')
  assert.equal(scan.distantMetastases, 'unspecified')
  assert.deepEqual(scan.spread, [
    { site: 'liver', status: 'denied' },
    { site: 'lung', status: 'denied' },
  ])
})
test('scope checks apply to a different condition and do not promote a planned treatment into history', () => {
  const facts = caseFacts('母亲患类风湿关节炎。确诊股骨头坏死，尚未手术，拟行全髋关节置换手术。')
  assert.deepEqual(facts.reported, ['femoral_head_necrosis'])
  assert.deepEqual(facts.prior, [])
  assert.deepEqual(facts.requested, ['surgery'])
  assert.equal(conflictingClaim('根据你已做过手术的情况。', facts), '尚未接受的治疗')
  for (const name of [
    '药物一至两个月',
    '靶向药每月',
    '三到五个月用药',
    'drug treatment for one to two months',
    'tablets for 1-3 months',
    'Medication price per month',
  ])
    assert.equal(medicationMonths(name), undefined, name)
})
type Row = { item: string; note: string; cny: number[] | null }
const row = (item: string, note = ''): Row => ({ item, note, cny: [200, 700] })
test('comma-delimited bundles preserve distinct scopes and resolve nesting without depending on row order', () => {
  for (const [lang, items] of [
    [
      'zh',
      [
        row('手术套餐', '含手术操作、麻醉，住院费和检查，不含耗材。'),
        row('麻醉费'),
        row('住院费', '含护理'),
        row('护理'),
        row('耗材'),
        row('检查费'),
        row('追加检查费'),
      ],
    ],
    [
      'en',
      [
        row('Surgery', 'Includes surgeon fees, anaesthesia, admission, and tests, but not supplies.'),
        row('anaesthesia'),
        row('Admission', 'Includes nursing'),
        row('nursing'),
        row('supplies'),
        row('tests'),
        row('additional tests'),
      ],
    ],
  ] as const) {
    for (let offset = 0; offset < items.length; offset++) {
      const rows = structuredClone([...items.slice(offset), ...items.slice(0, offset)])
      assert.ok(reconcileInclusions(rows, lang))
      assert.deepEqual(
        rows.map((r) => r.item).sort(),
        [items[0], items[4], items[6]].map((r) => r.item).sort(),
      )
      assert.equal(reconcileInclusions(rows, lang), false)
    }
  }
})
test('a circular or inconsistent bundle cannot choose a price according to row order', () => {
  for (const rows of [
    [row('AB', 'includes BC'), row('BC', 'includes CD'), row('CD', 'includes AB')],
    [row('Surgery', 'includes tests'), row('Admission', 'includes tests'), row('tests')],
    [row('tests'), { item: 'Tests', note: '', cny: [400, 500] }],
  ]) {
    assert.ok(ambiguousCharges(rows, 'en'))
    assert.ok(reconcileInclusions(rows, 'en'))
    assert.ok(rows.every((r) => !r.cny))
    assert.equal(reconcileInclusions(rows, 'en'), false)
  }
  const repeat = [row('麻醉费'), row('麻醉费')]
  assert.ok(reconcileInclusions(repeat, 'zh'))
  assert.equal(repeat.length, 1)
})

test('a broader colorectal diagnosis with liver involvement is not narrowed to rectum or primary liver cancer', () => {
  for (const text of ['结直肠癌肝转移', 'Colorectal cancer with liver metastases']) {
    const facts = caseFacts(text)
    assert.deepEqual(facts.reported, ['colorectal_cancer'])
    assert.equal(facts.distantMetastases, 'reported')
    assert.notEqual(requestedSpecialty('other', text), 'rectum')
  }
})

test('the selected direction is not a confirmed diagnosis and structured history preserves negatives', () => {
  for (const sample of [
    '咨询方向为乳腺癌\n自述分期 IA\n已有治疗 尚未手术',
    'Consultation topic – Breast cancer\nReported stage IA\nTreatment history – No prior surgery',
  ]) {
    const facts = caseFacts(sample)
    assert.deepEqual(facts.reported, [])
    assert.deepEqual(facts.stage, ['IA'])
    assert.deepEqual(facts.prior, [])
    assert.deepEqual(facts.notReceived, ['surgery'])
  }
  assert.deepEqual(caseFacts('已有治疗 放疗和化疗').prior, ['chemotherapy', 'radiation'])
  assert.equal(caseFacts('Treatment history – None').untreated, true)
})

test('a surgical row describes the proposed method, without transplanting it to an evaluation or another organ', async () => {
  const { clinicalDetails } = await import('./clinicalDetails.js')
  const { treatmentStage } = await import('./patientContext.js')
  for (const [method, description] of [
    ['胸腔镜右上肺叶切除加纵隔淋巴结清扫', /病理检查/],
    ['Whipple', /pancreatic head/],
    ['Lumpectomy with sentinel node biopsy and whole-breast radiotherapy', /Sentinel node/],
    ['保乳术及术后放疗', /周围少量组织/],
  ] as const) {
    const clinical = clinicalDetails(method, treatmentStage(method), /[一-龥]/u.test(method) ? 'zh' : 'en')
    assert.match(clinical!.tech, description)
    assert.doesNotMatch(clinical!.outcome, /[？?]/)
  }
  assert.doesNotMatch(clinicalDetails('Whipple', 'consultation', 'en')?.tech ?? '', /removes the pancreatic/)
  assert.doesNotMatch(clinicalDetails('Thyroid lobectomy', 'surgery', 'en')?.tech ?? '', /lung/)
})

test('a treatment phase or reconstruction stage cannot replace a cancer stage', () => {
  const facts = caseFacts('左乳浸润性导管癌，IA期，既往未治疗，拟行保乳术。')
  for (const text of [
    '二期重建',
    '同期或二期乳房重建',
    '第二期自体组织乳房再造',
    '二期颅骨缺损修复',
    '二期种植体植入',
    'Stage II breast reconstruction',
    'A stage 2 soft-tissue repair',
    '如果不能保乳，可讨论同期或二期重建。',
    '计划分二期手术',
    'Ⅰ期临床试验',
    'stage II reconstruction',
    'Stage III trial',
  ]) {
    assert.deepEqual(caseFacts(text).stage, [], text)
    assert.equal(conflictingClaim(text, facts), undefined)
  }
  for (const s of ['你的肿瘤为Ⅱ期。','二期乳腺癌手术','乳腺癌二期手术','Stage II breast cancer surgery'])
    assert.equal(conflictingClaim(s,facts),'分期',s)
  assert.deepEqual(caseFacts('I期乳腺癌，同期或二期乳房重建。').stage,['I'])
})

test('a combined plan retains the breast surgery referral before subsequent radiation', async () => {
  const { careDirection } = await import('./careDirection.js')
  assert.equal(
    careDirection({ disease: '右乳浸润性导管癌', standard: '保乳手术与前哨活检及术后放疗' }, 'zh'),
    '乳腺外科',
  )
  assert.equal(
    careDirection(
      { disease: 'Invasive ductal carcinoma', standard: 'Lumpectomy, sentinel node biopsy and radiation' },
      'en',
    ),
    'Breast surgery',
  )
})

test('a diagnosis and an immediately following request are not the same event', () => {
  for (const text of [
    '我确诊胰头癌IA期想咨询胰十二指肠切除。',
    'I have stage IA pancreatic cancer and want to discuss Whipple surgery.',
  ]) {
    const f = caseFacts(text)
    assert.deepEqual(f.reported, ['pancreatic_cancer'])
    assert.deepEqual(f.stage, ['IA'])
    assert.deepEqual(f.requested, ['surgery'])
    assert.deepEqual(f.prior, [])
    assert.ok(specialtyConflict('breast_cancer', text, f))
    for (const key of ['pancreatic_cancer', 'other', 'proton_therapy', 'ion_therapy'])
      assert.equal(specialtyConflict(key, text, f), false, key)
    assert.equal(caseIssues({ disease: 'Breast cancer' }, f)[0]?.reason, '主要病种')
  }
  for (const text of [
    '我确诊肺腺癌，疑似乳腺癌，想咨询保乳。',
    '肺癌既往病史，另咨询乳腺专科。',
    'Family history of lung cancer. I have a lump.',
  ])
    assert.equal(specialtyConflict('breast_cancer', text), false)
  assert.equal(specialtyConflict('nsclc', '确诊肺癌，想咨询手术'), false)
  assert.equal(specialtyConflict('rectum', '已确诊结直肠癌'), false)
  assert.equal(specialtyConflict('lumbar_spondylolisthesis', '病理证实椎管狭窄。'), false)
  assert.equal(specialtyConflict('breast_cancer', '我的病理显示肺腺癌，并非乳腺癌。'), true)
})

test('relevant conditions across the catalogue are distinguished from the requested procedure', () => {
  for (const [key, cn, en] of [
    ['spine_degeneration', '脊柱退变', 'degenerative spine disease'],
    ['cervical_spondylosis', '颈椎病', 'cervical spondylosis'],
    ['hip_dysplasia', '髋关节发育不良', 'hip dysplasia'],
    ['traumatic_arthritis', '创伤性关节炎', 'post-traumatic arthritis'],
    ['b_all', 'B细胞急性淋巴细胞白血病', 'B-cell acute lymphoblastic leukemia'],
    ['oropharynx', '口咽癌', 'oropharyngeal cancer'],
  ])
    for (const text of [cn, en]) {
      assert.deepEqual(caseFacts(text).reported, [key], text)
      assert.deepEqual(caseFacts('疑似' + text).suspected, [key])
      assert.equal(requestedSpecialty('other', text), key)
    }
})

test('long treatment lists preserve polarity and timing when a separate sentence asks for costs', () => {
  for (const text of [
    '尚未手术、化疗、放疗或内分泌治疗。想咨询保乳手术、术后放疗和内分泌治疗。请提供预计费用和住院天数。',
    'No prior surgery, chemotherapy, radiation or endocrine therapy. I would like an assessment for breast conserving surgery, postoperative radiation and endocrine therapy. Please advise on costs, hospital days and overall stay.',
  ]) {
    const facts = caseFacts(text)
    assert.deepEqual(facts.notReceived, ['surgery', 'chemotherapy', 'radiation', 'endocrine'])
    assert.deepEqual(facts.requested, ['surgery', 'radiation', 'endocrine'])
    assert.equal(facts.prior.length, 0)
    assert.ok(treatmentBudgetRequested(text), text)
    assert.equal(assessmentRequested(text), false, text)
  }
  for (const text of [
    'No previous surgery. I would like an assessment for lung surgery. Please advise on estimated costs, hospital stay and time in China.',
    'I have not had surgery yet. I want to discuss lobectomy and adjuvant therapy. What would the operation cost? Please include hospital days.',
    '尚未治疗。希望评估手术及术后辅助治疗。预计费用和住院时间是多少？',
  ])
    assert.equal(treatmentBudgetRequested(text), true, text)
  for (const text of [
    'I would like an assessment for surgery. What is the cost of the consultation only?',
    'No prior surgery. I want an evaluation only. What are the costs and hospital stay?',
    'I need an assessment for CAR-T therapy. What does that appointment cost?',
    '既往手术，现在只想评估，初诊多少钱？',
    'I want to discuss surgery. Please exclude surgery. What is the consultation fee?',
  ])
    assert.equal(treatmentBudgetRequested(text), false, text)
})

test('negative staging statements do not erase the primary course and a subsequent positive finding still wins', () => {
  for (const s of [
    '鼻咽癌T1N0M0，无颈淋巴结和远处转移。希望接受IMRT',
    'Nasopharyngeal carcinoma. No cervical nodes or distant metastases.',
    'Non-metastatic nasopharyngeal cancer without recurrence.',
  ])
    assert.equal(primary(s), true, s)
  for (const s of [
    '鼻咽癌，初诊无远处转移，现在出现远处转移',
    'Nasopharyngeal cancer. Recurrent disease.',
    'Nasopharyngeal carcinoma T2N1M1',
    'Nasopharyngeal cancer. No previous recurrence. Now has distant metastases.',
  ])
    assert.equal(primary(s), false, s)
})

test('clinical stage, length of hospital stay and hospital recommendations are not named providers', () => {
  for (const s of [
    'Clinical stage I. Which hospitals, costs and duration?',
    'Please advise on hospitals, doctors, estimated costs and hospital days.',
    'Please recommend hospitals, treatment costs, hospital stay and total time in China.',
  ])
    assert.equal(specifiesSite(s), false, s)
  for (const s of [
    'Ruijin Hospital stay',
    'Costs at Sunflower Clinic',
    'Lincoln Hospital',
    'Fudan University Shanghai Cancer Center',
    '指定医院',
  ])
    assert.equal(specifiesSite(s), true, s)
})

test('eligibility for a later service is not evidence of a completed procedure', () => {
  const history = caseFacts('尚未手术、化疗、放疗或靶向治疗。希望评估手术和术后用药。')
  for (const s of [
    '需以已手术及术后病理、分期和医生评估为前提；按实际处方剂量和月数另行计费。',
    '放疗评估以已完成手术及术后恢复为条件。',
    '后续康复仅适用于已完成手术的患者。',
    'Discuss therapy only after you have completed surgery and recovered.',
    'This option is contingent on having received chemotherapy.',
    'The next course requires prior completed radiation.',
  ]) {
    assert.deepEqual(caseFacts(s).prior, [], s)
    assert.deepEqual(caseIssues({extras:[{item:'可能发生的费用',note:s}]},history),[],s)
  }
  for (const s of [
    '您已手术，化疗以已完成手术为前提。', '需以已手术为前提，但患者已经接受化疗。',
    'You completed surgery. The next visit requires prior completed radiation.',
    'You have received chemotherapy, treatment is contingent on having completed surgery.',
  ]) assert.equal(conflictingClaim(s,history),'尚未接受的治疗',s)
})

test('only an unsupported note on an unpriced conditional service can be locally reconciled', () => {
  const history = caseFacts('未接受手术和放疗。')
  const bad = {item:'后续检查', note:'患者已手术。按实际项目计费。', cny:null, billing:'conditional'}
  const priced = {...bad, cny:[600,800]}
  const other = {...bad, item:'患者已接受放疗'}
  const detached = [{...bad,item:'病理复核（患者已接受放疗）'}]
  repairConditionalNotes(detached, history, 'zh')
  assert.deepEqual(detached, [{...bad,item:'病理复核',note:'按实际项目计费。'}])
  const good = {...bad, note:'以已完成手术为前提。由专科判断是否需要。'}
  const rows = [{...bad},{...priced},{...other},{...good}]
  repairConditionalNotes(rows,history,'zh')
  assert.deepEqual(rows,[{...bad, note:'按实际项目计费。'}, priced, other, good])
  assert.equal(caseIssues({extras:rows},history)[0].reason,'尚未接受的治疗')
})

test('a conditional question cannot mask an earlier factual contradiction', () => {
  const f = caseFacts('T3N2M0，III期鼻咽癌。尚未手术或放化疗。')
  for (const line of [
    '你目前是IV期，是否治疗要看复查。',
    '病理证实已是II期，需要评估是否等病理复核。',
    '你已手术，请确认是否需要化疗。',
    'Your cancer is stage II and we can check if you need follow-up.',
    'You have completed surgery, ask if you need radiation.',
  ])
    assert.ok(conflictingClaim(line, f), line)
  for (const line of [
    '如果复核后是IV期，再讨论治疗选择。',
    '请问病理复核后是否为IV期？',
    'You have stage III disease. Ask whether restaging is needed.',
    'If you have already had surgery, bring your records.',
  ])
    assert.equal(conflictingClaim(line, f), undefined, line)
})

test('long histories in both languages retain stage, combined therapy and the current question', () => {
  for (const input of [
    '确诊鼻咽癌，III期 T3N2M0，未见远处转移。' +
      '转诊材料包括既往影像、病理和化验报告。'.repeat(37) +
      '未接受手术或放化疗，希望了解同步放化疗。',
    'Stage III nasopharyngeal carcinoma T3 N2 M0 with no distant metastases. ' +
      'Imaging and pathology slides are available. '.repeat(34) +
      'No prior surgery or chemoradiation. Seeking concurrent chemoradiotherapy.',
  ]) {
    const f = caseFacts(input)
    assert.deepEqual(f.stage, ['III'])
    assert.deepEqual(f.tnm, ['T3N2M0'])
    assert.equal(f.distantMetastases, 'denied')
    assert.deepEqual(f.notReceived, ['surgery', 'chemotherapy', 'radiation'])
    assert.deepEqual(f.requested, ['chemotherapy', 'radiation'])
    assert.deepEqual(f.prior, [])
  }
  assert.equal(referralSubject('放化疗效果评估'), '放化疗效果评估')
  assert.equal(
    referralSubject('Chemoradiotherapy response assessment'),
    'Chemoradiotherapy response assessment',
  )
  const lymphoma = caseFacts('DLBCL. Completed six cycles of R-CHOP. Seeking CAR-T.')
  assert.ok(lymphoma.prior.includes('chemotherapy'))
  assert.deepEqual(lymphoma.requested, ['cellular'])
})

test('family history is distinct from an explicit request on behalf of a patient', () => {
  for (const input of [
    '替我母亲咨询。母亲患有IV期乳腺癌，已完成化疗。',
    '我母亲患有乳腺癌IV期，已完成化疗，我想带她来中国看病。',
    'I am asking for my mother. My mother has stage IV breast cancer. She has received chemotherapy.',
  ]) {
    const f = caseFacts(input)
    assert.deepEqual(f.reported, ['breast_cancer'], input)
    assert.deepEqual(f.stage, ['IV'])
    assert.deepEqual(f.familyOnly, [])
    assert.deepEqual(f.prior, ['chemotherapy'])
  }
  for (const input of [
    '家族有乳腺癌史。病理证实胰腺癌。',
    'Family history of breast cancer. Biopsy confirmed pancreatic cancer.',
  ]) {
    const f = caseFacts(input)
    assert.deepEqual(f.familyOnly, ['breast_cancer'])
    assert.deepEqual(f.reported, ['pancreatic_cancer'])
  }
})

test('side-specific joint surgery history survives a request for the other knee', () => {
  for (const s of [
    '左膝已做关节置换，右膝未手术。希望做右膝关节置换。',
    'I had left knee replacement. No prior surgery on the right knee. I want a right knee replacement.',
  ]) {
    const f = caseFacts(s)
    assert.equal(f.conflictingHistory, false)
    assert.ok(f.treatmentSites?.some((x) => x.side === 'left' && x.status === 'prior'))
    assert.ok(f.treatmentSites?.some((x) => x.side === 'right' && x.status === 'negative'))
    assert.ok(f.treatmentSites?.some((x) => x.side === 'right' && x.status === 'planned'))
    assert.equal(conflictingClaim('You received left knee replacement.', f), undefined)
    assert.equal(conflictingClaim('已完成右膝关节置换。', f), '尚未接受的治疗')
  }
})

test('an equivocal HER2 immunohistochemistry result cannot be relabelled as definite', () => {
  for (const text of ['乳腺癌，HER2 免疫组化2+。', 'Breast cancer. HER2 IHC 2+.']) {
    const f = caseFacts(text)
    assert.ok(conflictingClaim('HER2 阳性', f))
    assert.ok(conflictingClaim('HER2 negative', f))
    assert.equal(conflictingClaim('HER2 IHC 2+', f), undefined)
    assert.equal(conflictingClaim('Check whether the cancer is HER2-positive.', f), undefined)
  }
  assert.equal(conflictingClaim('HER2 negative', caseFacts('HER2 IHC 2+, HER2 negative by ISH.')), undefined)
})

test('a completed diagnostic test must not turn subsequent proposed therapy into treatment history', () => {
  for (const q of [
    '已完成病理与分期评估、需要根治性放疗。',
    '手术按已完成的术前评估和可切除分期讨论。',
    '化疗选择参考已经完成的基因检测。',
    'Surgery can be discussed using the completed preoperative assessment.',
    'I have completed a surgical assessment for surgery.',
    'The radiation plan depends on the patient having completed initial staging.',
    '调强放疗适合已完成病理与分期评估、需要根治性放疗的患者。',
    'IMRT is an option for patients who completed staging and now need radiation.',
    'Already had a biopsy and now needs radiation.',
  ]) {
    const f = caseFacts(q)
    assert.deepEqual(f.prior, [])
    assert.equal(conflictingClaim(q, caseFacts('未接受放疗')), undefined)
  }
  assert.deepEqual(caseFacts('患者已完成放疗、化疗。').prior.sort(), ['chemotherapy', 'radiation'])
  assert.deepEqual(caseFacts('患者已完成术前化疗，需讨论手术。').prior, ['chemotherapy'])
  assert.deepEqual(caseFacts('I completed surgery and had a follow-up assessment.').prior,['surgery'])
})

test('directory requests follow the current service, including comma lists in either language', () => {
  for (const text of [
    '确诊肺癌。父亲患乳腺癌。尚未手术、化疗、放疗或靶向治疗。希望来华做肺叶切除。',
    'Lung cancer. Family history of breast cancer. No prior surgery, chemotherapy, radiation or targeted therapy. I want a lobectomy.',
    '确诊肺癌。\n已有治疗 放化疗\n希望手术。',
    'Lung cancer.\nTreatment history – chemoradiation\nConsidering surgery.',
  ]) {
    const request = partnerInquiry(text)
    assert.match(request, /手术/)
    assert.doesNotMatch(request, /乳腺|breast|放疗|化疗|靶向|药物治疗|radiation|chemotherapy/i, text)
  }
  for (const text of [
    '已做手术，想咨询术后辅助靶向治疗。',
    'I underwent surgery. I want to discuss adjuvant targeted treatment after surgery.',
  ]) {
    const request = partnerInquiry(text)
    assert.match(request, /药物治疗/)
    assert.doesNotMatch(request, /手术|surgery/i, text)
  }
  assert.match(partnerInquiry('希望来华质子放疗'), /质子放疗/)
  assert.match(partnerInquiry('咨询内分泌治疗'), /药物治疗/)
  assert.match(partnerInquiry('希望评估放化疗'), /放疗.*药物治疗/)
})

test('a negative scan at other sites cannot contradict M1 or an explicitly involved site', () => {
  for (const text of [
    '肺腺癌 IVA期 T2aN1M1b。骨转移，无脑肝转移。',
    '肺癌伴骨转移，但未见脑、肝转移。',
    'Lung cancer with bone metastases. No brain or liver metastases.',
    'Lung cancer with metastases to the bone. No brain, liver or lung metastases.',
  ]) {
    const f = caseFacts(text)
    assert.equal(f.conflictingHistory, false, text)
    assert.equal(f.distantMetastases, 'reported', text)
    assert.ok(
      f.spread?.some((r) => r.site === 'bone' && r.status === 'reported'),
      text,
    )
    for (const s of ['brain', 'liver'])
      assert.ok(
        f.spread?.some((r) => r.site === s && r.status === 'denied'),
        text,
      )
    assert.equal(conflictingClaim('您的影像未见脑转移。', f), undefined)
    assert.ok(conflictingClaim('您的检查显示肝转移。', f))
    assert.ok(conflictingClaim('You have no bone metastases.', f))
    assert.ok(conflictingClaim('您未见远处转移。', f))
  }
  for (const text of [
    'T2N1M1b，无远处转移。',
    'T1N0M0，骨转移。',
    '骨转移，复查无骨转移。',
    'Liver metastases. No hepatic metastases.',
  ]) {
    assert.equal(caseFacts(text).conflictingHistory, true, text)
  }
  assert.equal(caseFacts('T2N1M1b，未见脑转移。').conflictingHistory, false)
  assert.equal(caseFacts('肺癌，不能排除骨转移。').distantMetastases, 'unspecified')
  assert.deepEqual(caseFacts('T2aN1M1c2').tnm, ['T2AN1M1C2'])
})

test('localisation uses positive patient findings, not a relative, negative finding or proposed resection', () => {
  for (const text of [
    '胰头1.5厘米肿块，胰尾未见病灶。',
    'A mass in the head of the pancreas.',
    '胰腺头部癌，家属曾患胰尾癌。',
  ])
    assert.equal(caseFacts(text).pancreaticSite, 'head', text)
  for (const text of ['胰尾癌', 'Lesion in the pancreatic body.'])
    assert.equal(caseFacts(text).pancreaticSite, 'body-or-tail', text)
  for (const text of [
    '胰头和胰尾都有病灶。',
    'Whipple vs distal pancreatectomy?',
    '仅咨询胰体尾切除术。',
    '家族史有胰头癌。',
  ])
    assert.equal(caseFacts(text).pancreaticSite, undefined, text)
  assert.equal(conflictingClaim('你的胰尾癌需要进一步评估。', caseFacts('胰头癌'), true), '病灶部位')
})
