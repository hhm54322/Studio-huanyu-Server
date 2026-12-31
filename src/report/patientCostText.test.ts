import { strict as assert } from 'node:assert'
import test from 'node:test'
import { freeView } from '../partners/freeView.js'
import type { GeneratedReport } from './types.js'
import { patientWording } from './patientWording.js'
import { patientCostText } from './patientCostText.js'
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
