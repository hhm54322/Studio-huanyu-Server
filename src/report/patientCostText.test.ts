import { strict as assert } from 'node:assert'
import test from 'node:test'
import { freeView } from '../partners/freeView.js'
import type { GeneratedReport } from './types.js'
import { coveredServices } from './guideReview.js'
import type { Budget } from './patientContext.js'
import { patientWording } from './patientWording.js'
import { alignIncludedCharges, patientCostText } from './patientCostText.js'
import { consultationOnly, inconsistentScope, visitCharge } from './serviceScope.js'

test('patient copy keeps eligibility, scope, amounts and exclusions and drops arithmetic instructions', () => {
  for (const [lang, old, expected] of [
    ['zh','如果需要复查，套餐为 3,800 元，含两次门诊。与前面的费用有重叠，不要相加。药品另计。',
      '如果需要复查，套餐为 3,800 元，含两次门诊。药品另计。'],
    ['zh','两笔钱不要相加：初诊复核已有报告，手术需要住院。','初诊复核已有报告，手术需要住院。'],
    ['zh','若复核后适合治疗，费用约 3 万至 5 万元，不与常规方案相加。','若复核后适合治疗，费用约 3 万至 5 万元。'],
    ['en','Only if eligible, CNY 4,000. This overlaps the budget above. Do not add the two. Travel is separate.',
      'Only if eligible, CNY 4,000. Travel is separate.'],
    ['en','The visit costs CNY 1,250.50 and includes one scan. Do not add these figures.',
      'The visit costs CNY 1,250.50 and includes one scan.'],
    ['en','A visit includes one review; treatment is quoted separately and must not be added to the standard total.',
      'A visit includes one review; treatment is quoted separately.'],
  ]) {
    const actual = patientCostText(old,'planComparison',lang)
    assert.equal(actual,expected)
    assert.equal(patientCostText(actual,'planComparison',lang),actual)
  }
})

test('clinical cautions, protected intake, original evidence and dispensing instructions are left intact',()=>{
  for(const [locale,field,copy] of [
    ['zh','alternativeNote','是否叠加同步化疗，要等医生评估。既往放疗区域可能有重叠。'],
    ['zh','faq','这两种药不宜一起服用，副作用可能叠加。'],
    ['zh','need','我想知道两笔费用能不能相加。'],
    ['en','note','The scans overlap. Do not add supplements before the procedure.'],
    ['en','solution','Do not add them. Contact your clinician about these medicines.'],
    ['en','costAdvice','For emergency care do not add a delay.'],
    ['en','fee','Only the initial consultation, CNY 2,100. Extra tests are charged separately.'],
  ]) assert.equal(patientCostText(copy,field,locale),copy)
  const raw = {disease:'测试',need:'两项费用不能相加吗？',aning:{
    budget:{planComparison:'仅做门诊时先看初诊费，两者不相加。',medical:[{item:'初诊',cny:[600,900]}]},
    pricing:{records:[{note:'报价分别为 600、900 元，两者不相加。'}]},
  }}
  const view=structuredClone(raw) as unknown as GeneratedReport
  patientWording(view,'zh')
  assert.equal(view.aning.budget.planComparison,'仅做门诊时先看初诊费。')
  assert.deepEqual(view.aning.pricing,raw.aning.pricing)
  assert.deepEqual(view.aning.budget.medical,raw.aning.budget.medical)
  assert.equal(view.need,raw.need)
})

test('an archived missing-price caption follows the settled lines without upgrading a subtotal', () => {
  for (const [locale, label, before, expected] of [
    ['zh','复核','病理复核暂缺价','主要开支是复核'],
    ['zh','专科治疗','治疗费未定，总价需医院确认','主要开支是专科治疗'],
    ['en','Consultation','Consultation fee not yet quoted','The largest expense is Consultation'],
  ]) {
    const view = {disease:'QA',aning:{budget:{
      guide:{captions:[before,'stay','visit','course']},
      medical:[{item:'A',chartLabel:label,cny:[1500,2000]},{item:'B',cny:[300,500]}],
    }}} as unknown as GeneratedReport
    const b = view.aning.budget
    patientWording(view,locale)
    assert.deepEqual(b.guide!.captions,[expected,'stay','visit','course'])
    b.guide!.captions[0] = before
    b.medical[1].cny = null
    patientWording(view,locale)
    assert.match(b.guide!.captions[0],/小计|subtotal/)
    b.guide!.captions[0] = before
    b.medical[1].cny = [1200,1800]
    patientWording(view,locale)
    assert.doesNotMatch(b.guide!.captions[0],/主要开支|largest/)
    b.guide!.captions[0] = '照射次数未定'
    patientWording(view,locale)
    assert.equal(b.guide!.captions[0],'照射次数未定')
  }
})

test('a package note describes the service without turning clinical repetition into a price', () => {
  assert.equal(patientCostText('含定位与验证；若打包则不重复列。','medicalNote','zh'),
    '含定位与验证。可先确认套餐是否包含这项服务。')
  assert.equal(patientCostText('含复诊影像；与基线检查不重复','medicalNote','zh'),
    '含复诊影像，不含基线检查的费用')
  assert.equal(patientCostText('含复诊影像；与基线检查不重复','note','zh'),
    '含复诊影像；与基线检查不重复')
  assert.equal(patientCostText('仅作说明：治疗费取决于术式，本次不列金额，需评估后另算。','alternativeNote','zh'),
    '治疗费取决于术式，评估后可再估算。')
  assert.equal(patientCostText('先评估，甲术与乙术不叠加。','planComparison','zh'),
    '先评估，手术费用取决于选择甲术还是乙术。')
  assert.equal(patientCostText('含2次检查和复诊，不与常规方案叠加。','alternativeNote','zh'),
    '含2次检查和复诊。')
  const warning = '请遵医嘱，不重复用药。'
  assert.equal(patientCostText(warning,'medicalNote','zh'),warning)
})

test('a consultation-only fee covers review, not separately performed tests or preparation for surgery',()=>{
  for (const [locale,standard,standardNote,visit,lab,preop] of [
    ['zh','仅做专科初诊','仅含问诊与已有资料复核，不含治疗','专科初诊及影像复核','血常规','术前麻醉与心肺评估'],
    ['en','Second-opinion consultation only','Includes review of reports, excludes treatment','Specialist consultation and MRI review','Blood tests','Preoperative anesthesia and cardiopulmonary assessment'],
  ]){
    assert(consultationOnly(standard))
    assert(visitCharge(visit))
    for (const unrelated of [lab,preop,'MRI','CT scan','Consultation + blood tests','会诊及抽血']){
      assert(!visitCharge(unrelated),unrelated)
      assert(inconsistentScope({standard,standardNote,medical:[{item:visit,cny:[400,600]},{item:unrelated,cny:[100,200]}]}))
    }
    const medical = [visit,lab,preop].map((item,i)=>({item,note:item,cny:i?[100,200]:[400,600]}))
    const budget={standard,standardNote,alternative:'',alternativeNote:'',uncertainty:'',disease:'QA',reminders:[],medical}
    const input={aning:{budget,rate:5,team:{hospitals:[],timeline:[]},world:{routes:[{country:'China',method:standard,tech:'QA'}]}}}
    const {aning:a}=freeView(input,locale) as GeneratedReport
    assert.deepEqual(a.budget.medical,[medical[0]])
    assert.deepEqual(a.world.routes[0].local,[400,600])
    assert.deepEqual(a.world.routes[0].usd,[400,600].map(v=>Math.round(v/a.rate)))
    assert.doesNotMatch(a.budget.costAdvice,/已从合计中剔除|charge falls outside/)
    assert.equal(input.aning.budget.medical.length,3)
  }
  for(const name of ['Assessment only','Preoperative testing','Consultation and tests','初诊加影像检查','仅评估','门诊含术前检查']){
    assert.equal(consultationOnly(name),false)
  }
})

test('old writing cues are removed without asserting a diagnosis or changing clinical cautions',()=>{
  for(const [locale,uncertainty,expected] of [
    ['zh','最大变数是骨量不足需植骨或改期负重；用CBCT和医生面诊测量消除。',
      '如果骨量不足，是否需要植骨或改期负重。医生可结合CBCT和面诊测量进一步判断。'],
    ['zh','最大变数是能否消除疼痛。用影像检查无法消除。','能否消除疼痛。用影像检查无法消除。'],
    ['zh','用药后如未消除疼痛，请按医嘱复诊。','用药后如未消除疼痛，请按医嘱复诊。'],
    ['zh','最大的未知是能否保留患牙。谁能确认：医生面诊后判断。','能否保留患牙。医生面诊后判断。'],
    ['en','The key unknown is whether a second visit is needed.','Whether a second visit is needed.'],
    ['en','Treatment cannot eliminate every risk.','Treatment cannot eliminate every risk.'],
  ] as const) {
    const faq = locale==='zh' ? [['检查结果变化，为什么会多花钱？','如果需要额外检查，先问清收费。']] : []
    const example = {disease:'QA',aning:{budget:{uncertainty,guide:{faq}}}} as unknown as GeneratedReport
    for (let n=0;n<2;n++) {
      patientWording(example,locale)
      assert.equal(example.aning.budget.uncertainty,expected)
      if (locale==='zh') assert.deepEqual(faq,[['检查结果不同，哪些情况可能需要另付费？','如果需要额外检查，先问清收费。']])
    }
  }
})

test('item name, short label and estimate describe only the billed service', () => {
  const zh = { item:'治疗期间支持与复查', chartLabel:'支持复查', cny:[4000,12000] as [number,number],
    note:'按实际发生计；含血检、营养与口腔管理，复查另计' }
  const en = { item:'First visit and imaging', chartLabel:'Visit & imaging', cny:[250,600] as [number,number],
    note:'Includes a consultation. Imaging is billed separately.' }
  for (const [row, locale, expected] of [[zh,'zh','治疗期间支持'],[en,'en','First visit']] as const) {
    const original=structuredClone(row)
    for(let pass=0;pass<2;pass++) {
      alignIncludedCharges([row],locale)
      assert.deepEqual(row,{...original,item:expected,chartLabel:expected})
    }
  }
  assert.equal(patientCostText(zh.note,'medicalNote','zh'),'含血检、营养与口腔管理，复查另计')
  for(const [item,note,locale] of [
    ['术后处理与复查','含在院复查，回国后复查另计。','zh'],
    ['护理与检查','含两次检查，检查另计。','zh'],
    ['治疗与康复','含手术，长期康复另计。','zh'],
    ['Consultation and imaging','Covers the visit. Repeat imaging is billed separately.','en'],
    ['Consultation and tests','Includes two tests. Additional tests are extra.','en'],
  ]) {
    const row={item,note,cny:[100,250] as [number,number]}
    alignIncludedCharges([row],locale)
    assert.equal(row.item,item)
  }
})

test('repeat testing is a clinical decision, not a discount based on carrying records',()=>{
  for (const [note,expected] of [
    ['带6个月内规范影像可减少重复。',/6个月内规范影像.*判断是否需要重拍/],
    ['已有外院切片可免重取。',/外院切片.*判断是否需要重新取样/],
    ['资料齐可免重复。',/已有检查结果能否沿用/],
    ['已带资料可免部分重复血检。',/医生会结合已有检查结果判断哪些血检/],
    ['含会诊与免疫组化；已带原切片与报告可免重复制片。',/免疫组化；.*原切片与报告.*是否需要重新制片/],
  ] as const) {
    const out=patientCostText(note,'medicalNote','zh')
    assert.match(out, expected)
    assert.equal(patientCostText(out,'medicalNote','zh'),out)
  }
  for(const note of ['已带定位资料通常不能免重复。','哪种影像可以免做？','不含免疫组化。','根据病情判断是否需要重新检查。'])
    assert.equal(patientCostText(note,'medicalNote','zh'),note)
  for(const note of ['One visit; prior DICOM images may avoid repeats.', 'Includes a blood panel; avoid duplicate draws by bringing recent results.']) {
    const copy = patientCostText(note,'medicalNote','en')
    assert.match(copy,/doctor/)
    assert.match(copy,/DICOM images|recent results/)
    assert.equal(patientCostText(copy,'medicalNote','en'),copy)
  }
  const excluded = 'The surgeon confirmed there is no charge. Repeat testing is billed separately.'
  assert.equal(patientCostText(excluded,'medicalNote','en'),excluded)
})

test('previous records do not guarantee a fee waiver or automatically remove an examination',()=>{
  for(const [copy,body] of [
    ['含验血和心电图；3个月内互认可减免。',/3个月内.*能否沿用/],
    ['按切片与染色项计费；原报告完整可减免部分复核。',/原报告能否沿用/],
    ['按部位计，已有清晰影像可免做。',/判断是否需要重拍/],
    ['按页数和语种计费，中文原件可减免。',/哪些中文原件需要翻译/],
    ['含切片复核；外院资料可减免部分重复染色。',/哪些染色需要重做/],
    ['按次计，既往1个月内合规报告可部分免做。',/1个月内合规报告能否沿用/],
  ] as const){
    const out=patientCostText(copy,'medicalNote','zh')
    assert.match(out,body)
    assert(out.startsWith(copy.split(/[；，]/)[0]))
    assert.doesNotMatch(out,/减免|免做/)
    assert.equal(patientCostText(out,'medicalNote','zh'),out)
  }
  for(const v of ['医院确认可减免200元。','按次计，复诊时携带原报告可减免50%。','应急手术前能否免做检查，由医生判断。'])
    assert.equal(patientCostText(v,'medicalNote','zh'),v)
  const raw='按部位计，已有清晰影像可免做。'
  assert.equal(patientCostText(raw,'need','zh'),raw)
})

test('cost advice, optional fees and clinical augmentation remain distinct on first and repeat visits',()=>{
  for (const [locale,field,source,expected] of [
    ['zh','patientReminders','若涉及骨增量或化疗增量，先确认是否另收费。','若涉及骨增量或化疗，先确认是否另收费。'],
    ['zh','patientReminders','术后可能需要软组织增量。','术后可能需要软组织增量。'],
    ['zh','costAdvice','常规方案是门诊，备选是补充检查，两者只选一种，不相加。若资料齐全，先看常规方案栏；若缺分型，先看备选栏。','可以先做门诊。如果还不清楚分型，医生会判断是否需要补充检查。'],
    ['en','costAdvice','The assisted option is a separate scenario and should not be added to the conventional total.',
      'For the assisted option, ask which fees would change.'],
    ['en','costAdvice','The choices are alternatives for the same procedure, so you should compare them side by side rather than add them together.',
      'The choices are alternatives for the same procedure.'],
  ]){
    const text=patientCostText(source,field,locale)
    assert.equal(text,expected)
    assert.equal(patientCostText(text,field,locale),text)
  }
})

test('the coverage answer names actual services and keeps treatment visible on a long bill',()=>{
  for(const [lang,lines,check] of [
    ['zh',['病理复核','头颈部MRI','放疗定位与计划','IMRT全疗程照射','同步化疗增量','影像复查'],/IMRT全疗程照射、同步化疗费用/],
    ['en',['A specialist consultation to discuss all available records','Pre-treatment dental and blood tests',
      'CBCT of the lower jaw and full dental imaging','Lower-jaw All-on-4 implant placement',
      'Fixed provisional prosthesis','Final prosthesis','Routine surgical anesthesia','Postoperative follow-up consultation and imaging'],/lower-jaw All-on-4 implant placement/],
  ] as const) {
    const b={standard:'QA',medical:lines.map(item=>({item,cny:[500,900]}))} as unknown as Budget
    const result=coveredServices(b,lang)
    assert.match(result,check)
    assert.doesNotMatch(result,/QA|核实|增量|estimate covers the listed|largest/)
    assert(result.length<=380)
  }
})

test('a single consultation can explain the billed scope without promising new tests',()=>{
  const b={standard:'专科初诊',standardNote:'自费估算，只含一次专科初诊与已有资料阅读，不含新检查、切片重阅、会诊和治疗。',
    medical:[{item:'诊查费',cny:[600,900],note:'按次计，含问诊、查体和阅读已有报告。'}]} as unknown as Budget
  const scope=coveredServices(b,'zh')
  assert.match(scope,/含一次专科初诊与已有资料阅读/)
  assert.match(scope,/不含新检查、切片重阅、会诊和治疗/)
  b.standardNote='含检查'
  b.medical[0].note='按次计'
  assert.match(coveredServices(b,'zh'),/诊查费/)
  assert.doesNotMatch(coveredServices(b,'zh'),/含检查/)
})

test('archived estimate wording preserves figures, exceptions and clinical cautions across repeated reads', async()=>{
  const {patientEstimate,bookkeepingInstruction}=await import('./patientCostText.js')
  const note='The estimate includes a specialist visit. Not a hospital quote. It excludes new tests.'
  const clean=patientEstimate(note,'standardNote')
  assert.equal(clean,'The estimate includes a specialist visit. It excludes new tests.')
  assert.equal(patientEstimate(clean,'standardNote'),clean)
  for(const s of ['CNY 400, not a hospital quote.', 'This is not a quote for surgery.',
    'Consider the worst-case scenario with the specialist.','Only your clinician can explain this clinical scenario.']){
    assert.equal(patientEstimate(s,'standardNote'),s)
  }
  assert(bookkeepingInstruction('The two estimates are separate and are not added together.'))
  assert(!bookkeepingInstruction('The two medications should not be combined.'))
  const rough=patientEstimate('Estimate only; no hospital quote obtained and no uploaded records were read.','patientReminders')
  assert.equal(patientEstimate(rough,'patientReminders'),rough)
  assert.match(rough,/records/)
})

test('all patient explanations reject accounting asides, even outside the price table', async()=>{
  const {bookkeepingInstruction}=await import('./patientCostText.js')
  const fields=['faq','advancedAnswer','quoteNote','costFactors','costAdvice','alternativeNote',
    'standardDescription','planComparison','patientReminders','timeline','message','upgrade','requiredRecords','reason']
  const cases=[
    ['zh','含病理复核，全切重建另含耗材，不能直接相加。','含病理复核，全切重建另含耗材。'],
    ['zh','先问清这次治疗是否含药费，避免重复计费。','先问清这次治疗是否含药费。'],
    ['zh','含定位、计划与照射；不含手术及用药，因缺少同范围依据不列金额。','含定位、计划与照射；不含手术及用药。'],
    ['zh','费用和住院天数有关；本评估不列金额，付款前向院方确认包含项。','费用和住院天数有关；付款前向院方确认包含项。'],
    ['zh','方案视检查结果而定。两笔费用不应简单相加。药品另计。','方案视检查结果而定。药品另计。'],
    ['en','The plan covers two visits. Do not directly add the two estimates. Drugs are extra.','The plan covers two visits. Drugs are extra.'],
    ['en','The CNY 2,300 fee covers the first review, to avoid double counting.','The CNY 2,300 fee covers the first review.'],
  ]
  for (const field of fields)for(const [lang,raw,expected] of cases){
    assert(bookkeepingInstruction(raw),raw)
    const out=patientCostText(raw,field,lang)
    assert.equal(out,expected,field+' '+raw+' → '+out)
    assert(!bookkeepingInstruction(out))
    assert.equal(patientCostText(out,field,lang),out)
  }
  for(const [lang,copy] of [['zh','两种药的剂量，不能直接相加。'],['en','Do not combine the medications.']]){
    assert.equal(patientCostText(copy,'faq',lang),copy)
    assert(!bookkeepingInstruction(copy))
  }
})

test('comparison labels cannot turn into sentence fragments, including on already projected records',async()=>{
  const { sanitizeReportText }=await import('./textSanitizer.js')
  for(const [initial,expected]of [
    ['同口径自费估算，含影像。','自费估算，含影像。'],
    ['可比自费估算，含影像。','自费估算，含影像。'],
    ['基台与临时修复是否可比包含？','基台与临时修复是否已包含？'],
    ['外院片不可比或需加做时费用上升。','外院片不可比或需加做时费用上升。'],
    ['可比较不同方案的风险。','可比较不同方案的风险。'],
    ['可比在常规检查基础上增加复查。','在常规检查基础上增加复查。'],
    ['可比不含住院费和药费。','不含住院费和药费。']
  ]){
    assert.equal(sanitizeReportText(initial),expected)
    assert.equal(sanitizeReportText(expected),expected)
    const r={disease:'就诊咨询',aning:{budget:{alternativeNote:initial}}} as unknown as GeneratedReport
    patientWording(r,'zh')
    assert.equal(r.aning.budget.alternativeNote,expected)
  }
})

test('raw generation fields and saved briefing labels lead to the same plain patient note on the first pass',()=>{
  for(const [raw,stored,expected]of [
    ['目前只有一种可比情景：先完成耳科初诊；另一种是确诊后再评估治疗，本次不列备选术式，alternativeCny为—。',
      '目前只有一种可比：先完成耳科初诊；另一种是确诊后再评估治疗，本次不列备选术式，未给出可靠报价。',
      '可以先完成耳科初诊。诊断明确后，再请医生比较适用的治疗方式和费用。'],
    ['方案由医生判断；本栏仅作同口径完整疗程情景，不是推荐。','方案由医生判断；本栏仅作可比完整疗程，不是推荐。','方案由医生判断。这里按一个疗程估算。'],
    ['仅在分期明确后可比；同一自费口径另估，不与评估费相加。','仅在分期明确后可比；同一自费另估。','分期明确后，可以再估算这项治疗的自费金额。'],
    ['含定位，不含照射；同口径情景估算。','含定位，不含照射；可比估算。','含定位，不含照射。'],
    ['可比在常规置换上叠加导航设备与耗材适用费。','在常规置换上叠加导航设备与耗材适用费。','除常规置换费用外，还包括导航设备与耗材费用。']
  ]) for(const copy of [raw,stored,expected]){
    const r={disease:'就诊咨询',aning:{budget:{alternativeNote:copy}}} as unknown as GeneratedReport
    patientWording(r,'zh')
    assert.equal(r.aning.budget.alternativeNote,expected,copy)
  }
})

test('legacy uncertainty and estimate labels are finished in a single projection',()=>{
  for(const [lang,field,raw,expected] of [
    ['zh','uncertainty','最大变数是分期与病理复核结果；需以病理复核、MRI/必要影像和医院书面确认消除，未核实前不承诺排期或疗效。','分期与病理复核结果。可参考病理复核、MRI/必要影像了解可选方案，具体时间请以医院回复为准。'],
    ['en','planComparison','The key difference is that this scenario covers evaluation and screening only, while a treatment scenario would add confirmed diagnosis, therapy and follow-up and cannot be priced from current materials.','This estimate covers evaluation and screening only. Once the diagnosis is clear, ask which treatments and follow-up visits you might need and what they would cost.'],
  ] as const){
    const view={disease:'Review',aning:{budget:{[field]:raw}}} as unknown as GeneratedReport
    patientWording(view,lang)
    assert.equal(view.aning.budget[field],expected)
    patientWording(view,lang)
    assert.equal(view.aning.budget[field],expected)
  }
})
