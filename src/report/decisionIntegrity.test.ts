import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  invalidAlternative,
  isNextPhase,
  stageOneNpc,
  separateReviewOption,
  specialtyQuestion,
  lungSurgicalVisit,
  medicationMonths,
  unsupportedLungOption,
} from './clinicalIntent.js'
import { dental } from './pricing/projects.js'
import { pathwayContext } from './pricing/scopePrompt.js'
import { careDirection } from './careDirection.js'
import { requestedSpecialty } from './briefCatalogue.js'
import { alignTravelParty, shortVisitAllowance, standardLiving } from './pricing/living.js'
import { clarifySelfPayChannel, consultationOption } from './serviceScope.js'
import { caseFacts } from './caseFacts.js'
import { reconcileDecision } from './decisionIntegrity.js'
import { matchesReference } from './pricing/references.js'
import { reconcileInclusions } from './includedServices.js'
import { restoreBudgetCopy } from './aningBudget.js'
import { recoverBudget } from './sectionRecovery.js'
import { budgetScope, scoringService } from './comparisonScope.js'
import type { GeneratedReport } from './types.js'
import { clinicGuides, describeAccess, accessSources } from './pricing/clinicAccess.js'
import { patientWording, caseLabel } from './patientWording.js'
import { removeUnfoundedRanking } from './patientCostText.js'
import { withoutBilledQuantity, durationPhrase, unfinishedSentence } from './guideCards.js'
import { priceConsultationBeforeSurgery } from './pricing/initialConsultation.js'
import { reconcileScenarios } from './priceScenarios.js'
import { institutionName } from './aningSchema.js'

test('adjuvant is the role of treatment, not a competing drug class',()=>{
  for(const [locale,text,match] of [
    ['zh','术后用靶向还是辅助治疗，要请医生判断。',/术后是否需要辅助靶向治疗/],
    ['en','Ask whether to use targeted therapy or adjuvant therapy.',/targeted therapy as adjuvant treatment/],
    ['zh','请医生评估选择靶向治疗还是辅助化疗。',/靶向治疗还是辅助化疗/],
  ] as const){
    const report={disease:'',aning:{team:{upgradeIntro:text}}} as unknown as GeneratedReport
    patientWording(report,locale)
    assert.match(report.aning.team.upgradeIntro!,match)
  }
})

test('case titles do not cut a stage or diagnosis inside nested parentheses',()=>{
  const a='乳腺癌（左乳浸润性导管癌II级，IA期 T1cN0M0，ER阳性、PR阳性、HER2阴性）；尚未接受治疗'
  assert.equal(caseLabel(a,'zh'),a)
  const b='疑似胰腺病变【影像描述（头部，低密度）】。希望咨询外科医生，了解费用。'
  assert.equal(caseLabel(b,'zh'),'疑似胰腺病变【影像描述（头部，低密度）】')
  assert.equal(caseLabel('Lung cancer (upper lobe, stage II); the question concerns surgery','en'),
    'Lung cancer (upper lobe, stage II) (for review)')
})

test('single-patient local expenses do not promise insurance coverage for treatment',()=>{
  for(const lang of ['zh','en'] as const){
    const request=lang==='zh'?'想了解看病费用和行程':'I want to discuss the cost and trip.'
    const living=standardLiving(lang,request)!
    assert.equal(living.length,4)
    assert.equal(standardLiving(lang,lang==='zh'?'住深圳':'Staying in Beijing'),undefined)
    assert.equal(standardLiving(lang,lang==='zh'?'家属同行':'With my family'),undefined)
    const old={living:structuredClone(living)}
    old.living[3].note=lang==='zh'?'含签证及覆盖本次住院治疗的商业保险':'Visa and insurance that covers your hospital stay.'
    old.living[3].cny=[1200,2600]
    alignTravelParty(old,lang,request)
    assert.deepEqual(old.living,living)
    old.living[3].note=lang==='zh'?'不覆盖本次治疗':'Does not cover treatment.'
    const previous=structuredClone(old)
    alignTravelParty(old,lang,request)
    assert.deepEqual(old,previous)
  }
})

test('referrals match the requested service, not a negative history or a medicine', () => {
  for (const text of [
    '胰头肿块，无糖尿病',
    '乳腺癌，内分泌治疗',
    'Breast cancer on endocrine therapy',
    'Pancreatic cancer, no diabetes',
    'thyroid cancer surgery',
    '甲状腺癌根治',
    '乳腺癌，合并糖尿病',
  ]) {
    assert.equal(matchesReference('btEndo', text), false, text)
  }
  for (const [id, zh, en] of [
    ['btEndo', '糖尿病复查', 'Diabetes review'],
    ['btBreastSurgery', '保乳手术评估', 'Breast cancer on endocrine therapy'],
    ['btPancreasSurgery', '胰头肿块，无糖尿病', 'Pancreatic adenocarcinoma, no history of diabetes'],
    ['btThyroidSurgery', '甲状腺癌根治', 'Papillary thyroid cancer'],
  ])
    for (const text of [zh, en]) assert.equal(matchesReference(id, text), true, text)
  assert.equal(matchesReference('btThyroidSurgery', '甲状腺结节，咨询能否排除甲状腺癌'), false)
})

test('oral malignancies are separate from dentistry across intake, providers and fees', () => {
  for (const disease of ['口腔癌手术','牙龈鳞癌','Oral cancer surgery','Oral cavity squamous cell carcinoma','Cancer of the tongue']) {
    assert.deepEqual(caseFacts(disease).reported, ['oral_cancer'], disease)
    assert.equal(requestedSpecialty('other',disease), 'head_neck', disease)
    assert.equal(requestedSpecialty('dental',disease), 'head_neck', disease)
    assert.equal(matchesReference('pkuNeck',disease), true, disease)
    assert.equal(matchesReference('imsDental','牙科，'+disease), false, disease)
    const plan=disease+'，下颌重建，植入种植体'
    assert.equal(dental.test(plan), false)
    assert.doesNotMatch(pathwayContext(plan).join(' '), /按牙位/)
    for (const locale of ['zh','en'] as const) {
      const standard=locale==='zh'?'头颈外科手术':'Head and neck surgery'
      const stale=locale==='zh'?'口腔种植科':'Dental care'
      const hospital={name:'Hospital',profile:stale,reason:stale,doctors:[{department:stale}]}
      const data={ team:{hospitals:[hospital],selection:stale}, budget:{disease,standard,alternative:'',medical:[{item:'x',cny:[100,200]}]},world:{routes:[{}]} }
      reconcileDecision({aning:data} as unknown as GeneratedReport,locale)
      assert.equal(hospital.doctors[0].department,locale==='zh'?'头颈肿瘤专科':'Head and neck oncology')
      assert.ok(!JSON.stringify(data.team).includes(stale))
    }
  }
  for(const s of ['oral chemotherapy for breast cancer', '母亲患口腔癌', '排除口腔癌', 'No oral cancer'])
    assert.ok(!caseFacts(s).reported.includes('oral_cancer'), s)
  assert.equal(requestedSpecialty('dental','口腔癌术后希望修复缺牙'), 'other')
  assert.equal(requestedSpecialty('dental','父亲患口腔癌。我想补牙'), 'dental')
  assert.equal(careDirection({disease:'Incidental lung nodule',standard:''},'en')==='Dental care',false)
  assert.equal(dental.test('incidental finding'),false)
  assert.ok(dental.test('single dental implant'))
})

test('clinical sources require the actual specialty and population', () => {
  for(const [id,text] of [
    ['btHeartClinic','心内科与心胸外科 瓣膜病'],
    ['btHeartClinic','Cardiology for complex arrhythmias'],
    ['ttNeuro','神经外科 脊髓疾病'],
    ['ttNeuro','Neurosurgery for a cerebrovascular lesion'],
    ['ttNeuro','Pediatric brain tumor'],
    ['imsTcm','慢病调理'],
    ['imsSupport','肿瘤辅助治疗'],
    ['pkuUrology','Inoperable kidney cancer'],
    ['imsDental','牙科 儿童齿科'],
    ['tjuSpine','脊柱转移瘤'],
  ])assert.equal(matchesReference(id,text),false,id+' '+text)
  for(const [id,text] of [
    ['btNeuro','cerebrovascular lesions'],['btCardiac','Heart valve disease'],
    ['btHeartClinic','冠心病'],['ttNeuro','成人脑膜瘤'],['pkuRenalClinic','肾癌（无法手术者）'],
    ['pkuSupportCare','Supportive cancer treatment'],['btChronicCare','慢病管理'],
    ['pumchRareCare','Rare diseases'],['shChildDental','儿童齿科'],
    ['btCordClinic','Spinal cord disorders'],['btSpinalMetastases','脊柱转移瘤'],['shChildNeuro','儿童脑肿瘤'],
  ])assert.equal(matchesReference(id,text),true,id+' '+text)
})

test('a second stage is distinct from an alternative and does not imply prior surgery', () => {
  assert(isNextPhase('胰十二指肠切除术', '术后辅助化疗'))
  assert(isNextPhase('Pancreatic resection', 'Postoperative adjuvant chemotherapy'))
  assert(!isNextPhase('Lung surgery', 'Robot-assisted resection'))
  assert(invalidAlternative('立体定向体部放疗加术后辅助靶向治疗', '肺腺癌'))
  assert(invalidAlternative('SBRT plus postoperative targeted therapy', 'NSCLC, no prior surgery'))
  assert(!invalidAlternative('SBRT plus postoperative targeted therapy', 'NSCLC with prior surgery'))
  assert(invalidAlternative('SBRT', 'NSCLC T2bN1M0'))
  assert(!invalidAlternative('SBRT', 'NSCLC T1N0M0'))
  assert(!invalidAlternative('切除术加术后放疗', '乳腺癌'))
  assert(stageOneNpc('鼻咽非角化性癌（自述Ⅰ期）'))
  assert(stageOneNpc('stage I nasopharyngeal cancer'))
  for (const s of ['stage II NPC', '鼻咽癌并非I期，II期', '鼻咽癌，排除I期', '乳腺癌I期', 'NPC, not stage I'])
    assert.equal(stageOneNpc(s), false, s)
})

test('a stale specialty in a second directory slot must not replace the first conflict', () => {
  for (const locale of ['zh', 'en']) {
    const zh = locale === 'zh'
    const bad = zh ? '内分泌与代谢科' : 'Endocrinology and diabetes'
    const h = {
      name: 'Clinic',
      profile: bad,
      tech: bad,
      choiceSummary: bad,
      reason: bad,
      doctors: [{ department: bad }, { department: 'Screening' }],
    }
    const data = {
      team: { hospitals: [h], selection: bad },
      budget: {
        disease: zh ? '乳腺癌' : 'Breast cancer',
        standard: zh ? '保乳术' : 'Breast conserving surgery',
        alternative: '',
        medical: [{ item: 'x', cny: [100, 200] }],
      },
      world: { routes: [{}] },
    }
    reconcileDecision({ aning: data } as unknown as GeneratedReport, locale)
    assert.equal(h.doctors[0].department, zh ? '乳腺外科' : 'Breast surgery')
    assert.ok(!JSON.stringify(data.team).includes(bad))
  }
})

test('scope is based on billed services, including actual medication and excluding planning alone', () => {
  for (const [name, item, scope] of [
    ['放疗前评估与放疗定位', '放疗定位与计划设计', 'planning'],
    ['专科评估', 'ALK靶向药一个月量', 'treatment'],
    ['Assessment', 'First month of medication', 'treatment'],
  ]) {
    assert.equal(
      budgetScope({ standard: name, standardNote: '', medical: [{ item, cny: [10, 20] }] } as Parameters<
        typeof budgetScope
      >[0]),
      scope,
    )
  }
})

test('both scoring paths use the consultation for planning alone and the delivered service otherwise', () => {
  for (const [standard, charge] of [
    ['专科初诊与放疗定位', '放疗定位与计划'],
    ['Consultation and radiation planning', 'Radiation planning'],
  ]) {
    const b = { standard, medical: [{ item: charge, cny: [500, 900] }] }
    const service = scoringService(b)
    assert.equal(service.assessment, true)
    assert.doesNotMatch(service.standard, /放疗|radiation/i)
    const treatment = {
      ...b,
      standard: '调强放疗',
      medical: [...b.medical, { item: '放疗照射', cny: [20000, 40000] }],
    }
    assert.deepEqual(scoringService(treatment), { assessment: false, standard: treatment.standard })
  }
})

test('explicit inclusions are counted once, exclusions and different scopes survive', () => {
  for (const [lang, item, note, duplicate] of [
    ['zh', '麻醉费', '按次计，含手术操作、麻醉和手术室费用', true],
    ['zh', '麻醉费', '可能包含麻醉费', false],
    ['zh', '耗材费', '不包含耗材', false],
    ['zh', '手术耗材及吻合器', '含普通耗材', false],
    ['en', 'Anaesthesia', 'Includes anaesthesia and supplies', true],
    ['en', 'Anaesthesia', 'Does not include anaesthesia', false],
    ['en', 'Anaesthesia', 'May include anaesthesia', false],
  ] as const) {
    const rows = [
      { item: 'Surgery', note, cny: [300, 500] },
      { item, note: '', cny: [10, 20] },
    ]
    assert.equal(reconcileInclusions(rows, lang), duplicate)
    assert.equal(rows.length, duplicate ? 1 : 2)
    assert.equal(reconcileInclusions(rows, lang), false)
  }
})

test('incomplete pricing is split by scope and every group owns only its own keys', async () => {
  const shape = { standard: '', medical: [], living: [], extras: [], costAdvice: '' }
  const result = await recoverBudget(shape, {}, async (group, known) => {
    if ('medical' in group)
      return JSON.stringify({ standard: 'Visit', medical: [{ item: 'Visit', cny: [40, 80] }] })
    assert.equal(known.standard, 'Visit')
    return JSON.stringify({ ...group, standard: 'Wrong', medical: [{ cny: [1, 2] }] })
  })
  assert.deepEqual(JSON.parse(result!).medical, [{ item: 'Visit', cny: [40, 80] }])
  for (const broken of ['{"medical":[{"cny":[500,6', '{}', 'not json'])
    assert.equal(await recoverBudget(shape, {}, async () => broken), undefined)
})

test('an unsafe alternative does not force regeneration of a qualified operation or inherit the original price', () => {
  for (const [locale, standard, alternative, history] of [
    ['zh', '肺叶切除手术', '立体定向体部放疗加术后辅助靶向治疗', '肺腺癌 T2bN1M0'],
    [
      'en',
      'Lobectomy and lymph node dissection',
      'SBRT plus postoperative targeted therapy',
      'NSCLC T2bN1M0',
    ],
  ]) {
    const row = {
      standard,
      alternative,
      alternativeCny: [10000, 20000] as [number, number],
      alternativeNote: 'delivered treatment',
      medical: [{ item: standard, cny: [30000, 65000] }],
    }
    assert.equal(separateReviewOption(row, history, locale), true)
    assert.equal(row.standard, standard)
    assert.deepEqual(row.medical, [{ item: standard, cny: [30000, 65000] }])
    assert.match(row.alternative, /专科评估|specialist consultation/)
    assert.equal(row.alternativeCny, null)
    assert.equal(separateReviewOption(row, history, locale), false)
  }
})

test('a mixed-channel item inside the ledger cannot be approved by a clean heading', async () => {
  const { mixedLine } = await import('./includedServices.js')
  const { isolateMixedCharges } = await import('./archiveEstimates.js')
  for (const note of [
    '一般手术，普通部或国际部自费。',
    'One episode in a tertiary hospital general or international channel, self-pay.',
  ]) {
    const record = { item: 'Surgery', note, cny: [20, 80] }
    assert(mixedLine(record))
    const a = {
      budget: {
        medical: [record],
        standard: 'Surgery',
        standardNote: 'One surgery',
        alternative: '',
        alternativeNote: '',
      },
      world: { routes: [] },
      pricing: {},
    } as unknown as GeneratedReport['aning']
    isolateMixedCharges(a, 'en', 'Named Hospital')
    assert.equal(a.budget.medical[0].cny, null)
  }
  assert(!mixedLine({ item: '手术', note: '普通部自费，不含国际部服务费。', cny: [20, 80] }))
})

test('open surgical episode is indivisible and unrelated appointments are not repriced', async () => {
  const { isolateMixedCharges } = await import('./archiveEstimates.js')
  const option = {
    item: 'Whipple procedure',
    note: 'Self-pay through a general or international channel.',
    cny: [1, 2],
  }
  const data = {
    budget: {
      standard: 'Open Whipple procedure',
      alternative: 'MDT assessment',
      medical: [option],
      alternativeCny: [5000, 10500],
      extras: [],
    },
    world: { routes: [] },
    pricing: {},
  } as unknown as GeneratedReport['aning']
  const request = 'Pancreatic cancer. I am considering Whipple surgery. No distant metastasis.'
  for (const suffix of [
    ' at Named Hospital',
    ' private clinic',
    ' with vascular resection',
    ' recurrent cancer',
  ]) {
    const test = structuredClone(data)
    isolateMixedCharges(test, 'en', request + suffix)
    assert.equal(test.budget.medical[0].cny, null)
  }
  isolateMixedCharges(data, 'en', request)
  assert.equal(data.budget.medical.length, 1)
  assert.deepEqual(data.budget.medical[0].cny, [115000,162000])
  assert.equal(data.budget.alternativeCny,null)
  assert.match(data.budget.standardNote,/one admission/i)
  assert.match(data.budget.medical[0].note,/432 patients/)
  const saved = structuredClone(data)
  isolateMixedCharges(data, 'en', request)
  assert.deepEqual(data, saved)
})

test('a lung operation uses a verified surgical department for that site and visit only', () => {
  for (const lang of ['zh', 'en'] as const) {
    const zh = lang === 'zh'
    const site = {
      name: zh ? '北京大学肿瘤医院' : 'Peking University Cancer Hospital',
      city: zh ? '北京' : 'Beijing',
      doctors: [{ department: 'oncology' }],
      tech: 'Medication choice',
      fit: 'Medication history',
    }
    const budget = {
      disease: zh ? '右肺腺癌' : 'Lung cancer',
      standard: zh ? '胸腔镜右上肺叶切除' : 'Right upper lobectomy',
    }
    const report = { aning: { budget, team: { hospitals: [site] } } } as unknown as GeneratedReport
    const id = 'pkuThoracicSurgery',
      guide = accessSources[id]
    const refs = [
      {
        id,
        url: guide.url,
        summary: guide.zh,
        summaryEn: guide.en,
        digest: 'b'.repeat(64),
        checkedAt: new Date().toISOString(),
      },
    ]
    assert.ok(clinicGuides(report).includes(id))
    describeAccess(report, lang, [])
    assert.equal(site.doctors[0].department, 'oncology')
    describeAccess(report, lang, refs)
    assert.equal(site.doctors[0].department, zh ? '胸外一科' : 'Thoracic Surgery I')
    assert.match(site.tech, zh ? /切除范围/ : /extent of resection/)
    assert.match(site.fit, zh ? /能否手术/ : /surgery/)
    site.city = 'Shanghai'
    assert.ok(!clinicGuides(report).includes(id))
  }
  // A radiology finding may label the case even when the requested procedure
  // identifies the organ. Do not let a descriptive title change the referral.
  for (const [finding, procedure] of [
    ['右上肺肿块伴同侧肺门淋巴结肿大', '胸腔镜右上肺叶切除及淋巴结清扫术'],
    ['左肺下叶占位', '左下肺段切除'],
    ['右下叶病灶', '肺叶切除术'],
    ['Pulmonary mass', 'VATS right upper lobectomy'],
    ['Left lung lesion', 'Surgical resection'],
    ['Right upper lobe mass', 'Thoracoscopic lobectomy'],
  ]) assert.equal(lungSurgicalVisit(finding, procedure), true, procedure)
  for (const [finding, procedure] of [
    ['肺部肿块', '肺叶切除术后辅助治疗'],
    ['Family history of lung cancer', 'Thyroid lobectomy'],
    ['Thyroid mass', 'Right lobectomy'],
    ['肺部病灶', '拒绝手术，仅评估放疗'],
    ['肺部结节', '甲状腺切除术'],
    ['Lung lesion', 'Consultation after lung resection'],
  ]) assert.equal(lungSurgicalVisit(finding, procedure), false, procedure)
  for (const value of [
    '肺切除术后复查',
    '肺癌术后靶向治疗',
    '不能手术，肺癌放疗',
    'ALK targeted therapy',
    'Follow-up after lobectomy',
    'non-surgical treatment',
  ])
    assert.equal(lungSurgicalVisit('NSCLC', value), false, value)
  assert.equal(lungSurgicalVisit('乳腺癌', '手术切除'), false)
  for (const title of ['经评估可耐受手术后，行右上肺叶切除加淋巴结清扫','待确认适合手术后，安排胸腔镜肺段切除','VATS lobectomy after a fitness assessment'])
    assert.equal(lungSurgicalVisit('NSCLC', title), true)
})

test('the planned pulmonary service survives different word order, titles and unspecified laterality', () => {
  for (const side of ['', '左', '右']) {
    for (const finding of ['结节', '占位', '肿块', '病灶']) {
      const title = side + '肺' + finding
      for (const plan of ['评估肺叶切除', '肺段切除术', '胸腔镜下肺楔形切除', '胸外科评估'])
        assert.ok(lungSurgicalVisit(title, plan), title + plan)
      for (const plan of ['术后复查', '保守治疗', '仅咨询放疗', '肺切除后辅助用药'])
        assert.ok(!lungSurgicalVisit(title, plan), title + plan)
    }
  }
  for (const site of ['left lung', 'right lung', 'pulmonary', 'upper lobe']) {
    for (const finding of ['mass', 'nodule', 'lesion']) {
      const title = site + ' ' + finding
      for (const plan of ['VATS segmentectomy', 'Evaluate for lobectomy', 'Thoracic surgery assessment'])
        assert.ok(lungSurgicalVisit(title, plan), title + plan)
      for (const plan of ['Surveillance after lobectomy', 'Follow-up after lung resection', 'Non-surgical options'])
        assert.ok(!lungSurgicalVisit(title, plan), title + plan)
    }
  }
})

test('inconsistent or nested prose is recoverable without adopting a second bill or changing the clinical facts', () => {
  for (const zh of [true, false]) {
    const scope = zh ?
      {standard:'右膝关节置换手术',alternative:'骨科初诊：面诊复核影像和手术适应证。',standardNote:'含常规耗材。',alternativeNote:'仅限一次问诊。'} :
      {standard:'Knee replacement surgery',alternative:'Specialist consultation, to discuss surgical eligibility',standardNote:'Includes supplies.',alternativeNote:'One visit.'}
    const facts = caseFacts('No prior surgery.')
    const medical = [{item:scope.standard, cny:[27500,46000]}]
    for (const value of [{...scope,medical:[{cny:[1,2]}]},['wrong'],null,'',zh?'该患者已手术。':'You have completed surgery.']) {
      const draft = {...scope, medical, planComparison:value, standardDescription:{description:scope.standardNote}}
      restoreBudgetCopy(draft, facts, zh?'zh':'en')
      assert.equal(draft.medical, medical)
      assert.deepEqual(draft.medical[0].cny, [27500,46000])
      assert.equal(draft.standardDescription, scope.standardNote)
      assert.match(String(draft.planComparison), zh?/初诊.*手术预算/:/visit.*surgical estimate/)
    }
  }
})

test('preserve the stated ward and number of travellers when reconciling planning assumptions',()=>{
  const plan={standard:'单侧住院手术',standardNote:'含手术和麻醉。',medical:[{item:'单次手术住院',note:'国际门诊或同等自费渠道的普通部单侧单次住院费用；若改住特需或国际医疗部，费用另计。',cny:[50000,80000] as [number,number]}]}
  assert.equal(clarifySelfPayChannel(plan,'zh'),true)
  assert.match(plan.medical[0].note,/^普通部自费.*特需.*另计/)
  assert.deepEqual(plan.medical[0].cny,[50000,80000])
  for(const lang of ['zh','en'] as const){
    const b={living:shortVisitAllowance(lang)}
    const single=structuredClone(b.living[2])
    b.living[2].note=lang==='zh'?'患者及一名陪护的日常三餐':'Daily meals for a patient and a companion'
    b.living[2].cny=[200,510]
    alignTravelParty(b,lang,lang==='zh'?'家属同行':'With a companion')
    assert.deepEqual(b.living[2].cny,[200,510])
    alignTravelParty(b,lang,lang==='zh'?'需要治疗':'Looking for care')
    assert.deepEqual(b.living[2].cny,single.cny)
  }
})

test('surgical cards respect the consultation scope and the actual treating department', () => {
  assert.equal(consultationOption('骨科初诊及术前评估门诊，用于复核影像，判断手术适应证，不含手术费用。'),true)
  assert.equal(consultationOption('Specialist consultation, to assess surgical eligibility'),true)
  assert.equal(consultationOption('术前初诊，含手术及住院费用'),false)
  assert.equal(consultationOption('Consultation and surgery'),false)
  assert.equal(consultationOption('专科初诊及手术可行性评估（自费）'),true)
  assert.equal(consultationOption('专科初诊及手术可行性评估加手术'),false)
  assert.equal(specialtyQuestion('胸外科','肺叶切除','zh'), undefined)
  assert.match(specialtyQuestion('肺癌内科评估','肺叶切除','zh')!,/用药/)
  assert.match(specialtyQuestion('Medical oncology','Breast surgery','en')!,/medicines/)
})

test('a priced supply is never labelled as assessment alone or automatically one month', () => {
  for (const [item, months] of [
    ['ALK靶向药三个月', 3],
    ['内分泌药11个月', 11],
    ['Medication for two months', 2],
    ['one-month supply of tablets', 1],
  ] as const) {
    assert.equal(medicationMonths(item), months)
    assert.equal(
      budgetScope({
        standard: '专科评估',
        standardNote: '',
        medical: [{ item, cny: [10, 20] }],
      } as Parameters<typeof budgetScope>[0]),
      'treatment',
    )
  }
  assert.equal(medicationMonths('药物评估后一个月复查'), undefined)
  assert.equal(medicationMonths('药物费', '不含一个月药量'), undefined)
  assert.equal(medicationMonths('药物费', '按一个月药量估算'), 1)
  const b = {
    disease: '肺腺癌',
    standard: 'ALK阳性IIIA期靶向治疗评估与用药',
    standardNote: '',
    alternative: '放化疗与免疫巩固',
    uncertainty: '',
    planComparison: '',
    schedule: { reviewOnly: true },
    medical: [{ item: 'ALK靶向药三个月', cny: [5, 7] }],
    guide: { captions: [''] },
  }
  reconcileDecision(
    { aning: { budget: b, team: { hospitals: [] }, world: { routes: [{}] } } } as unknown as GeneratedReport,
    'zh',
  )
  assert.ok(!b.schedule.reviewOnly && !('firstMonthIncluded' in b))
  assert.match(b.guide.captions[0], /3个月/)
  assert.match(b.planComparison, /不同/)
  assert.match(b.uncertainty, /单凭/)
})

test('fee notes remain complete when a quantity reminder follows an old qualification', () => {
  for (const [lang, note, expected] of [
    [
      'zh',
      '按周期和药品规格计，方案未定前仅为情景假设 预约前可以先问清这笔费用包括几次。',
      '按周期和药品规格计，方案未定前为预算参考。预约前可以先问清这笔费用包括几次。',
    ],
    [
      'en',
      'Charged per cycle Ask how many sessions this price covers.',
      'Charged per cycle. Ask how many sessions this price covers.',
    ],
  ]) {
    const r = { disease: '', medical: [{ note, cny: [8, 13] }] }
    for (let i = 0; i < 2; i++) {
      patientWording(r as unknown as GeneratedReport, lang)
      assert.equal(r.medical[0].note, expected)
    }
  }
})

test('subtotals cannot advertise a full course or rank a medicine without its price', () => {
  for (const zh of [true, false]) {
    const drug = zh ? '化疗药物及给药' : 'Chemotherapy drugs and administration'
    const old = zh
      ? '本次按自费完成放疗加同步化疗的阶段估算，不含粒子治疗。'
      : 'The estimate covers radiation and medication, excluding proton treatment.'
    const clinical = zh ? '先复核影像和病理。' : 'Review the scans and pathology.'
    const b = {
      disease: zh ? '鼻咽癌' : 'Nasopharyngeal cancer',
      standard: zh ? '放化疗' : 'Chemoradiation',
      alternative: '',
      message: clinical + '\n' + (zh ? '主要花费集中在药物。' : 'The largest expense is medication.'),
      medical: [
        { item: zh ? '放疗' : 'Radiation', cny: [150, 300] },
        { item: drug, cny: null },
      ],
      standardDescription: clinical + old,
      patientReminders: [old],
      reminders: [old],
    }
    const r = {
      aning: { budget: b, team: { hospitals: [] }, world: { routes: [{}] } },
    } as unknown as GeneratedReport
    for (let i = 0; i < 2; i++) {
      reconcileDecision(r, zh ? 'zh' : 'en')
      for (const s of [b.standardDescription, b.reminders[0], b.patientReminders[0], b.message]) {
        assert.ok(!s.includes(old))
        assert.doesNotMatch(s, /主要花费|largest expense/)
        assert.equal(s.toLowerCase().split(drug.toLowerCase()).length, 2)
      }
      assert.ok(b.standardDescription.startsWith(clinical))
      assert.match(b.standardDescription, /不含粒子治疗|also excludes proton/)
    }
  }
})

test('early NPC messaging distinguishes staging tests from a change in treatment', () => {
  for (const zh of [true, false]) {
    const b = {
      disease: zh ? '鼻咽癌I期' : 'Stage I nasopharyngeal cancer',
      standard: 'IMRT',
      alternative: '',
      message: zh
        ? '病理复查。同步化疗、PET-CT或住院是可能加项。'
        : 'Check staging. Optional add-ons include chemotherapy, PET-CT or admission.',
      medical: [{ item: 'IMRT', cny: [150, 300] }],
      uncertainty: '',
    }
    const r = {
      aning: { budget: b, team: { hospitals: [] }, world: { routes: [{}] } },
    } as unknown as GeneratedReport
    reconcileDecision(r, zh ? 'zh' : 'en')
    assert.match(b.message, /PET-CT/)
    assert.doesNotMatch(b.message, /化疗|chemotherapy/i)
    assert.match(b.uncertainty, /不作为常规|not routine/)
  }
})

test('sentence checks catch orphaned qualifiers without deleting the service or limitations', () => {
  for (const value of [
    '本次按自费估算，照射次数只是常见情景假设。',
    '按需复查。住院天数仅为常规情景假设。',
  ]) {
    const r = { reminders: [value] }
    for (let i = 0; i < 2; i++) {
      patientWording(r as unknown as GeneratedReport, 'zh')
      assert.doesNotMatch(r.reminders[0], /情景|假设/)
      assert.match(r.reminders[0], /(?:次数|天数)仅供参考/)
      assert.equal(unfinishedSentence(r.reminders[0], 'zh'), false)
    }
  }
  assert.equal(unfinishedSentence('照射次数只是常见。下一步请咨询医生。', 'zh'), true)
  assert.equal(unfinishedSentence('Check your records. The cost depends on.', 'en'), true)
  assert.equal(unfinishedSentence('Which services does the package include?', 'en'), false)
  assert.equal(unfinishedSentence('The cost depends on hospital stay.', 'en'), false)
  assert.equal(unfinishedSentence('主要费用包括手术和住院。', 'zh'), false)
})

test('a standalone first consultation can quote only the very same, separately billed visit', () => {
  for (const lang of ['zh', 'en'] as const) {
    const zh = lang === 'zh'
    const clinical = zh ? '肺腺癌 T2bN1M0' : 'NSCLC T2bN1M0'
    const surgery = zh ? '肺叶切除' : 'Lobectomy'
    const invalid = zh ? '立体定向体部放疗加术后辅助靶向治疗' : 'SBRT plus postoperative targeted therapy'
    const consult = {
      item: zh ? '胸外科国际门诊初诊' : 'First specialist consultation',
      note: zh
        ? '一次问诊查体并阅读你带来的影像和病理报告'
        : 'One specialist visit to discuss existing records',
      cny: [700, 1500] as [number, number],
      billing: 'separate' as const,
    }
    const base = {
      standard: surgery,
      standardNote: '',
      alternative: invalid,
      alternativeCny: [10000, 20000] as [number, number],
      alternativeNote: '',
      costAdvice: '',
      extras: [],
      medical: [consult, { ...consult, item: surgery, note: '', cny: [5000, 10000] as [number, number] }],
    }
    for (const early of [true, false]) {
      const b = structuredClone(base)
      if (early) assert.ok(separateReviewOption(b, clinical, lang))
      assert.equal(priceConsultationBeforeSurgery(b, lang, clinical), true)
      assert.deepEqual(b.alternativeCny, consult.cny)
      assert.deepEqual(b.medical, base.medical)
      assert.match(b.alternativeNote, /已包含这次初诊费|already includes this visit/)
      assert.equal(priceConsultationBeforeSurgery(b, lang, clinical), false)
      b.medical[0].note += zh ? '，含新开检查' : ' including new tests'
      assert.equal(priceConsultationBeforeSurgery(b, lang, clinical), true)
      assert.equal(b.alternativeCny, null)
    }
    for (const addition of zh
      ? ['，安排复诊', '，含病理会诊', '，套餐含活检', '，另含11次复查', '，书面意见', '，医保报销后']
      : [
          ' and a follow-up',
          ' and a written report',
          ' with new tests',
          ' and a biopsy',
          ' via teleconsultation',
        ]) {
      const b = structuredClone(base)
      b.medical[0].note += addition
      assert.equal(priceConsultationBeforeSurgery(b, lang, clinical), false, addition)
    }
    const b = structuredClone(base)
    b.medical.push(consult)
    assert.equal(priceConsultationBeforeSurgery(b, lang, clinical), false)
  }
})

test('a withdrawn option cannot survive in highlights, cost comments or a saved answer', () => {
  for (const lang of ['zh', 'en'] as const) {
    const zh = lang === 'zh'
    const disease = zh ? '肺腺癌 T2bN1M0' : 'NSCLC stage IIB, T2bN1M0'
    const advice = zh
      ? '不一定。可以比较胸腔镜手术和立体定向放疗。'
      : 'No. Compare thoracic surgery and SBRT.'
    const comparison = zh
      ? '若不适合手术或想先控制局部病灶，可评估立体定向放疗。'
      : 'If not suitable for surgery, ask about SBRT.'
    const question = zh ? '技术越贵是不是就越合适？' : 'Is a higher price always better?'
    const b = {
      disease,
      standard: zh ? '肺叶切除' : 'Lobectomy',
      alternative: '',
      medical: [{ item: 'procedure', cny: [1200, 1500] }],
      guide: { faq: [[question, advice]] },
      costAdvice: comparison,
    }
    const r = {
      aning: {
        budget: b,
        team: { hospitals: [], advancedAnswer: advice, advancedQuestion: question },
        world: { routes: [{}], interpretation: [comparison] },
      },
      concerns: [{ concern: question, solution: advice }],
    } as unknown as GeneratedReport
    reconcileDecision(r, lang)
    assert.doesNotMatch(JSON.stringify(r), /立体定向|SBRT/)
    assert.equal(b.guide.faq[0][0], question)
    assert.equal(r.aning.team.advancedAnswer, b.guide.faq[0][1])
    assert.equal(unsupportedLungOption('SBRT for a brain metastasis', disease), false)
    assert.equal(unsupportedLungOption('SBRT is not recommended here', disease), false)
    assert.equal(unsupportedLungOption('SBRT', 'NSCLC T1N0M0'), false)
  }
})

test('conditional zero ranges cannot inflate an uncomplicated surgery or imply that a review is free', () => {
  const base = {
    standard: 'Single-level lumbar decompression',
    standardNote: 'Includes routine care, excludes implants if later needed.',
    alternative: '',
    alternativeNote: '',
    alternativeCny: null,
    costAdvice: 'Review the cost for the chosen technique.',
    extras: [],
    medical: [
      { item: 'Procedure', note: 'Single level', cny: [5000, 8000] },
      {
        item: 'Implants and surgical consumables',
        note: 'Zero if decompression alone; fixation materials may add cost.',
        cny: [0, 3000],
      },
    ],
  } as unknown as Parameters<typeof reconcileScenarios>[0]
  reconcileScenarios(base, 'en')
  assert.equal(base.medical.length, 1)
  assert.deepEqual(base.medical[0].cny, [5000, 8000])
  assert.equal(base.extras?.[0]?.item, 'Implants and surgical consumables')
  assert.equal(base.extras?.[0]?.cny, null)
  const consult = {
    ...base,
    standard: 'Consultation and review',
    standardNote: 'Estimate includes the consultation and a written second opinion. It excludes treatment.',
    alternative: '',
    extras: [],
    medical: [
      { item: 'Specialist consultation', note: 'One consultation', cny: [600, 3000] },
      {
        item: 'Records review',
        note: 'May be bundled with the visit or charged separately.',
        billing: 'bundlable',
        cny: [0, 1200],
      },
    ],
  } as unknown as Parameters<typeof reconcileScenarios>[0]
  reconcileScenarios(consult, 'en')
  const r = {
    aning: { budget: consult, team: { hospitals: [] }, world: { routes: [{}] } },
  } as unknown as GeneratedReport
  reconcileDecision(r, 'en')
  assert.equal(consult.medical.length, 2)
  assert.equal(consult.medical[1].cny, null)
  assert.match(consult.standardNote, /subtotal covers only specialist consultation/i)
  assert.doesNotMatch(consult.standardNote, /written second opinion/)
  assert.match(consult.standardNote, /excludes treatment/)
})

test('an individual supply period cannot imply a five-year medicine budget', () => {
  const b = {
    disease: '乳腺癌',
    standard: '保乳手术',
    alternative: '',
    standardNote: '内分泌药费按周期另算',
    reminders: ['不含五年内分泌药费。'],
    patientReminders: ['不含五年内分泌药费。'],
    medical: [
      { item: '保乳手术', note: '按次', cny: [20000, 35000] },
      { item: '内分泌治疗药物一个周期', note: '按一个月药量估，五年总药费另算。', cny: [500, 3000] },
    ],
  }
  const report = {
    aning: { budget: b, team: { hospitals: [] }, world: { routes: [{}] } },
  } as unknown as GeneratedReport
  reconcileDecision(report, 'zh')
  assert.equal(b.medical[1].item, '内分泌治疗药物一个月用量')
  assert.match(b.patientReminders[0], /已含首月/)
  assert.doesNotMatch(JSON.stringify(report), /五年/)
})

test('placeholder hospitals fail at intake, before generating contact cards', () => {
  for (const name of [
    '医院0',
    '医院 12',
    '示例医院',
    '某医院',
    'Specialty Hospital 1',
    'hospital A',
    'Test Hospital',
    'TBD',
  ])
    assert.equal(institutionName.safeParse(name).success, false, name)
  for (const name of [
    '北京协和医院',
    'Shanghai Children’s Hospital',
    'The First Affiliated Hospital, Zhejiang University School of Medicine',
  ])
    assert.equal(institutionName.safeParse(name).success, true, name)
})

test('the alternate service and scope survive withdrawal of an unverified price without claiming a quote', () => {
  for (const [lang, name, note, expected] of [
    ['zh', '放疗完整疗程自费估算', '因缺少现行整项价格，金额暂缺。', /定位、计划设计/],
    ['zh', '机器人辅助全膝置换', '自费估算，含置换及机械臂使用费。', /假体/],
    ['zh', '半口延期种植修复', '这项估算包含检查和植体。', /植体数量/],
    [
      'en',
      'Minimally invasive resection',
      'The estimate includes the base once plus extra supplies.',
      /anaesthesia/,
    ],
    ['en', 'Change in medication', 'Separate estimate for another drug regimen.', /dose/],
    ['en', 'Repeat imaging', 'Self-pay add-on estimate for tests after consultation.', /tests/],
  ] as const) {
    const a = {
      team: { hospitals: [] },
      budget: {
        disease: '',
        standard: 'Review',
        medical: [{ item: 'Review', cny: [30, 50] }],
        alternative: name,
        alternativeNote: note,
        alternativeCny: null,
      },
      world: { routes: [{ method: 'Review' }, { method: name, local: null }] },
    }
    const row = { aning: a } as unknown as GeneratedReport
    reconcileDecision(row, lang)
    assert.match(a.budget.alternativeNote, expected)
    assert.doesNotMatch(a.budget.alternative, /估算$/)
    assert.equal(a.budget.alternativeCny, null)
    assert.equal(a.world.routes[1].method, a.budget.alternative)
    const once = structuredClone(row)
    reconcileDecision(row, lang)
    assert.deepEqual(row, once)
    const priced = structuredClone(row)
    priced.aning.budget.alternativeCny = [60, 90]
    priced.aning.budget.alternativeNote = note
    reconcileDecision(priced, lang)
    assert.equal(priced.aning.budget.alternativeNote, note)
    assert.deepEqual(priced.aning.budget.alternativeCny, [60, 90])
  }
})

test('an assessment-only alternative cannot be called a full course in the plan or the comparison', () => {
  for (const [lang, name, note] of [
    ['zh', '质子治疗完整疗程（仅适用性评估）', '仅含方案评估，不含照射。'],
    ['en', 'Proton therapy full course (assessment only)', 'Consultation only. Excludes treatment delivery.'],
  ] as const) {
    const a = {
      team: { hospitals: [] },
      budget: {
        disease: '',
        standard: 'Review',
        medical: [{ item: 'Review', cny: [30, 50] }],
        alternative: name,
        alternativeNote: note,
        alternativeCny: null,
      },
      world: { routes: [{ method: 'Review' }, { method: name, local: null }] },
    }
    reconcileDecision({ aning: a } as unknown as GeneratedReport, lang)
    assert.match(a.budget.alternative, /适用性评估|assessment/)
    assert.doesNotMatch(a.budget.alternative, /完整疗程|full course/i)
    assert.equal(a.world.routes[1].method, a.budget.alternative)
  }
})

test('a number present in a stale alternative note cannot prove a component price', () => {
  for (const note of [
    '这是自费情景估算，含定位和照射。',
    '可比含放疗、定位计划及后续一次复查。',
    '费用约为17万元。',
    '在公立医院做一个疗程的质子放疗，费用约为17万元。仅指放疗项目，评估、定位和计划费用需向接诊中心另询。',
  ]) {
    const a = {
      team: { hospitals: [] },
      budget: {
        disease: '',
        standard: '初诊',
        medical: [{ item: '初诊', cny: [50, 100] }],
        alternative: '质子放疗',
        alternativeNote: note,
        alternativeCny: null,
      },
      world: { routes: [{}] },
    }
    reconcileDecision({ aning: a } as unknown as GeneratedReport, 'zh')
    assert.match(a.budget.alternativeNote, /定位、计划设计/)
    assert.doesNotMatch(a.budget.alternativeNote, /17万|估算|可比含/)
  }
})

test('an itemised radiation count may occur in a cost sentence but not a prescription or travel claim',()=>{
  const names=['调强放疗（IMRT）完整疗程，含定位、计划、验证及33次照射','30 fractions of IMRT']
  for(const v of ['本次预算含定位、计划、验证和33次调强放疗。','The estimate covers 30 IMRT fractions.'])
    assert.doesNotMatch(withoutBilledQuantity(v,names),/\d/)
  for(const v of ['本次预算含30天住院。','本次预算含24次调强放疗。','本次预算含定位。建议接受33次照射。','The estimate covers 30 mg.',
    'The estimate covers treatment. You should have 30 fractions.'])
    assert.match(withoutBilledQuantity(v,names),/\d/)
})

test('a verified supply label can be cited in a price comparison but never determine the return date', () => {
  const rows = ['ALK靶向药三个月', 'Third-line medication for three months', '免疫治疗约12个月']
  assert.equal(durationPhrase(withoutBilledQuantity('主要开支是ALK靶向药三个月', rows)), undefined)
  assert.equal(durationPhrase(withoutBilledQuantity('核对报价是否含“ALK靶向药三个月”。', rows)), undefined)
  assert.equal(
    durationPhrase(
      withoutBilledQuantity('Does the quote include "Third-line medication for three months"?', rows),
    ),
    undefined,
  )
  assert.equal(durationPhrase(withoutBilledQuantity('核对报价是否含“ALK靶向药六个月”。', rows)), '六个月')
  assert.equal(
    durationPhrase(withoutBilledQuantity('核对报价是否含“ALK靶向药三个月”。需停留两周。', rows)),
    '两周',
  )
  assert.equal(durationPhrase(withoutBilledQuantity('需要在华停留三个月。', rows)), '三个月')
  assert.equal(durationPhrase(withoutBilledQuantity('主要开支是ALK靶向药三个月', [])), '三个月')
})

test('uncertain costs do not acquire an unsupported ranking in an FAQ', () => {
  assert.equal(
    removeUnfoundedRanking('若住院还需另计；最大一笔未知花费是基因检测。', 'zh'),
    '若住院还需另计；如需基因检测，请先了解具体费用。',
  )
  assert.equal(
    removeUnfoundedRanking('最大花费是药物，具体药名和周期由医生决定。', 'zh'),
    '药物会影响预算，具体药名和周期由医生决定。',
  )
  assert.equal(
    removeUnfoundedRanking('The biggest cost is medication. Follow-up is extra.', 'en'),
    'The budget depends on the cost of medication. Follow-up is extra.',
  )
  assert.equal(removeUnfoundedRanking('问清药费是否是主要开支。', 'zh'), '问清药费是否是主要开支。')
})
