import test from 'node:test'
import assert from 'node:assert/strict'
import { consultationTopics } from './consultationTopics.js'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
import { pairedVisits,internationalVisits,chinaDay } from './pricing/internationalVisits.js'
import { pairRequest,pairedRates,bindPair,refreshPair,explainPair,visitSections,discussionRequest } from './pricing/consultationPair.js'
import { readReference, referenceVersion } from './pricing/references.js'
import { interventionAtVisit,singleVisitDescription } from './visitStageCheck.js'
import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'
import { localizeStrings } from './reportLocale.js'
import { budgetScope } from './comparisonScope.js'

const now=new Date().toISOString()
const tomorrow=chinaDay(Date.now()+86400000)
function clinic(title:string,fee:number,date=tomorrow){
  return '<td class="ith1">'+title+'</td><td><table class="table2"><th>'+date+
    '<br>日</th><td>门诊诊查费</td><td>'+fee+'</td><td></td><td></td></table></td>'
}
function doctor(name:string,dept:string,rows:string,specialty='淋巴瘤'){
  return '<tr class="tr2"><td>'+name+'</td><div class="td">'+dept+'</div><span>'+specialty+
    '</span><td class="tab-box td2">'+rows+'</td></tr>'
}
const header='搜索“淋巴瘤” 医生 科室 特长 门诊信息 '
const standard=clinic('血液科门诊',80)
const intl=clinic('国际医疗(血液科)',900)
const direct=doctor('private physician','血液科',standard+intl)
const listing='imsLymphoma'
const directory=header+direct+doctor('other','血液科',clinic('血液科门诊',100)+clinic('国际医疗(血液科)',1200))
const receipt=async()=> (await readReference(listing,async()=>({
  doc:directory,digest:'a'.repeat(64),checkedAt:now,
})))!
const input=(chiefComplaint:string,locale='zh')=>reportSubmissionSchema.parse({
  locale,basicInfo:{fullName:'Test Person',gender:'other',visitPurpose:'other',email:'test@example.invalid',chiefComplaint},
  selectedRegions:['europe'],
})
test('the same public directory may show different departments, campuses, online services and individual doctors',async()=>{
  const parse=(s:string)=>pairedVisits(listing,header+s,now)
  assert.equal(parse(direct).length,1)
  assert.equal(parse(direct+doctor('extra','血液科',clinic('特需血液科门诊1',999)+intl)).length,1)
  for(const v of [
    doctor('A','血液科',standard)+doctor('B','血液科',intl),
    doctor('A','血液科',standard+intl,'贫血'),
    doctor('A','血液内科',standard+intl),
    doctor('A','血液科',standard+clinic('血液科门诊(西院国际医疗)',800)),
    doctor('A','血液科',standard+clinic('国际医疗(血液内科)',800)),
    doctor('A','血液科',clinic('血液科互联网诊疗',75)+intl),
    doctor('A','血液科',clinic('血液科门诊',80,'2020.02.12')+intl),
    doctor('A','血液科',standard+intl.replace('门诊诊查费','病理诊断费')),
    doctor('A','血液科',standard.replace('80</td>','0</td>')+intl),
  ])assert.deepEqual(parse(v),[])
  const ref=await receipt()
  assert.doesNotMatch(JSON.stringify(ref),/private physician/)
  assert.deepEqual(pairedRates(listing,[ref])?.regular,[80,100])
  assert.deepEqual(pairedRates(listing,[ref])?.international,[900,1200])
})
test('changing, contradictory and withdrawn rate pairs cannot share the previous price',async()=>{
  const ref=await receipt()
  const checked = Date.parse(ref.checkedAt)
  assert.deepEqual(pairedRates(listing,[ref],checked+21600010)?.international,[900,1200])
  assert.equal(pairedRates(listing,[ref],checked+9*86400000),undefined)
  assert.equal(pairedRates(listing,[ref,ref]),undefined)
  assert.equal(pairedRates(listing,[ref],Date.now(),'骨科'),undefined)
  for(const patch of [
    {digest:'broken'},{url:internationalVisits.imsLung.url},{checkedAt:new Date(Date.now()+60000).toISOString()},
    {visitRates:[]},{visitPairs:[]},{visitSheets:[{}]},
  ])assert.equal(pairedRates(listing,[{...ref,...patch} as typeof ref]),undefined)
  const invalid=structuredClone(ref)
  invalid.visitPairs![0].international[0].cny=5
  assert.equal(pairedRates(listing,[invalid]),undefined)
  const revised=structuredClone(ref)
  revised.visitPairs![0].regular[0].cny=65
  assert.notEqual(referenceVersion(revised),referenceVersion(ref))
  assert.equal(referenceVersion(ref),referenceVersion({...ref,checkedAt:tomorrow}))
  assert.notEqual(referenceVersion(ref),referenceVersion({...ref,visitPairs:[]}))
  assert.deepEqual(pairedRates(listing,[revised])?.regular,[65,100])
  const pair=pairedRates(listing,[ref])!
  const direct=visitSections(pair,'淋巴瘤','zh')
  const a={budget:direct.budget,team:direct.sites,world:{routes:[{},{}]},
    pricing:{references:[ref],records:[],flags:[],missing:[],status:'no_match'} as Evidence} as unknown as GeneratedReport['aning']
  bindPair(a,pair)
  a.budget.guide={captions:[],faq:[['',''],['旧问题','旧解释']]} as unknown as NonNullable<typeof a.budget.guide>
  explainPair(a,'zh')
  const qa=a.budget.guide!.faq[1]
  assert.match(qa[0],/诊查费.*包括什么/)
  assert.match(qa[1],/一次专科问诊.*另收费/)
  assert.doesNotMatch(qa.join(''),/一起算|相加|旧问题|旧解释/)
  assert.match(a.team.hospitals[0].fee,/80–100/)
  refreshPair(a,[revised],'zh')
  assert.deepEqual(a.budget.medical[0].cny,[65,100])
  assert.deepEqual(a.world.routes[0].local,[65,100])
  refreshPair(a,[],'zh')
  assert.equal(a.budget.medical[0].cny,null)
  assert.equal(a.budget.alternativeCny,null)
  assert.equal(a.world.routes[0].local,null)
  assert.equal(a.world.routes[1].local,null)
  assert.doesNotMatch(a.team.hospitals[0].fee,/CNY/)
  refreshPair(a,[ref],'zh')
  assert.deepEqual(a.budget.medical[0].cny,[80,100])
  for(const mismatch of [
    (x:typeof a)=>x.team.hospitals[0].name='其他医院',
    (x:typeof a)=>x.team.hospitals[0].city='上海',
    (x:typeof a)=>x.team.hospitals[0].level='骨科',
    (x:typeof a)=>x.pricing!.consultationPair!.department='另一门诊',
    (x:typeof a)=>x.budget.medical[0].item='专科门诊与影像检查',
    (x:typeof a)=>x.budget.medical.push({...x.budget.medical[0]}),
    (x:typeof a)=>x.budget.medical.splice(0),
    (x:typeof a)=>x.budget.alternative='含复核病理',
  ]){
    const copy=structuredClone(a)
    mismatch(copy)
    refreshPair(copy,[ref],'zh')
    explainPair(copy,'zh')
    assert.equal(copy.pricing?.budgetBasis?.kind,'partial')
    assert.ok(copy.budget.medical.every(s=>s.cny===null))
    assert.equal(copy.budget.alternativeCny,null)
    assert.ok(copy.world.routes.every(r=>r.local===null && r.usd===null))
    assert.doesNotMatch(copy.team.hospitals[0].fee,/CNY/)
  }
})
test('price one visit in five languages, with alternative channels, no extra tests and a separate travel budget',async()=>{
  const pair=pairedRates(listing,[await receipt()])!
  for(const [i,locale] of (['zh','en','id','ms','pt'] as const).entries()){
    const q=['淋巴瘤初诊费用','First consultation for lymphoma, cost','Biaya konsultasi pertama limfoma',
      'Kos lawatan pertama limfoma','Primeira consulta para linfoma, custo'][i]
    const req=pairRequest(input(q,locale))
    assert.equal(req?.listing,listing,q)
    const {budget:b}=visitSections(pair,req!.topic.label,locale)
    assert.equal(budgetScope(b),'consultation')
    assert.equal(b.medical.length,1)
    assert.equal(b.alternativeBasis,'independent')
    assert.deepEqual(b.medical[0].cny,[80,100])
    assert.deepEqual(b.alternativeCny,[900,1200])
    assert.equal(b.living.length,4)
    assert.equal(b.schedule?.dailyLiving,true)
    if(locale!=='zh')assert.doesNotMatch(JSON.stringify(b),/\p{Script=Han}/u)
    const data={pricing:{references:[pair.ref]},medical:b.medical}
    assert.deepEqual(await localizeStrings(data,locale,async()=>assert.fail('no translation of evidence')),data)
  }
  for(const topic of consultationTopics){
    assert.equal(pairRequest(input(topic[0]+'初诊和治疗费用')),undefined)
    assert.equal(pairRequest(input(topic[1]+' first visit and surgery cost','en')),undefined)
  }
  for(const q of ['淋巴瘤治疗','淋巴瘤初诊和检查费用','淋巴瘤初诊和第二意见','淋巴瘤初诊已有资料复核','淋巴瘤初诊病理会诊',
    '淋巴瘤北京大学肿瘤医院初诊费用','淋巴瘤初诊费用，外籍儿童','不考虑淋巴瘤初诊费用'])
    assert.equal(pairRequest(input(q)),undefined,q)
})
test('patients can ask for a second opinion while asking to price just the appointment',async()=>{
  const cases=[
    ['en','breast_cancer','I have breast cancer and would like a second opinion. How much does one consultation cost?','imsBreast'],
    ['zh','myeloma','多发性骨髓瘤，想听听第二意见。面诊一次多少钱？','imsBlood'],
    ['zh','prostate','前列腺癌，还没定治疗方案。想问问第二意见，挂号看一次多少钱？','imsUrinary'],
    ['en','prostate','A biopsy confirmed prostate cancer. Before deciding on radiotherapy, can I ask for a second opinion? What would the visit cost?','imsUrinary'],
  ] as const
  for(const [lang,visitPurpose,chiefComplaint,listing] of cases){
    const p={visitPurpose,chiefComplaint,insurance:'无保险/自费'}
    assert.equal(discussionRequest(p,lang)?.listing,listing,chiefComplaint)
    const form=input(chiefComplaint,lang)
    Object.assign(form.basicInfo,p)
    assert.equal(pairRequest(form)?.listing,listing,chiefComplaint)
    for(const change of [{hasRecords:true},{insurance:'direct settlement'},{dateOfBirth:chinaDay(Date.now())},
      {visitPurpose:'hip_replacement'},{careNeed:'treatment'}])assert.equal(discussionRequest({...p,...change},lang),undefined)
    for(const addon of ['书面意见','病理会诊','北京肿瘤医院','加做检查','远程','还想问治疗费','MDT','a formal report',
      'written opinion','online consultation','pathology slide review','at a hospital in Shanghai','How much is surgery?',
      'How much for the consultation plus imaging?','a follow-up visit','at PUMCH']){
      assert.equal(discussionRequest({...p,chiefComplaint:chiefComplaint+' '+addon},lang),undefined,addon)
    }
  }
  const pair=pairedRates(listing,[await receipt()])!
  for(const lang of ['zh','en'] as const){
    const {budget:b,sites}=visitSections(pair,lang==='zh'?'淋巴瘤':'Lymphoma',lang,true)
    assert.equal(budgetScope(b),'consultation')
    assert.equal(b.medical.length,1)
    assert.equal(b.medical[0].item,b.standard)
    assert.deepEqual(b.medical[0].cny,[80,100])
    assert.deepEqual(b.alternativeCny,[900,1200])
    assert.equal(b.alternativeBasis,'independent')
    assert.match(b.standard,/普通门诊|regular clinic/i)
    assert.match(b.alternative,/国际门诊|international clinic/i)
    assert.match(b.standardNote,/书面第二意见|written second opinion/i)
    assert.match(b.alternativeNote,/书面第二意见|written second opinion/i)
    if(lang==='en')assert.doesNotMatch(JSON.stringify(b),/\p{Script=Han}/u)
    if(lang==='en')Object.assign(sites.hospitals[0],{name:'Peking Union Medical College Hospital',city:'Beijing'})
    const extra=lang==='en'?'Ask whether the visit includes a written second opinion.':'先问诊查费是否已含另约的切片复阅。'
    const untouched=lang==='en'?'Ask whether to bring the original slides.':'问清面诊要不要带病理切片。'
    const timeline=[extra,untouched].map(description=>({description}))
    const a={budget:b,team:{...sites,timeline},world:{routes:[{},{}]},pricing:{}} as unknown as GeneratedReport['aning']
    bindPair(a,pair)
    explainPair(a,lang)
    assert.match(timeline[0].description,/书面意见|written opinion/)
    assert.doesNotMatch(timeline[0].description,/是否已含|whether the visit includes/)
    assert.equal(timeline[1].description,untouched)
    refreshPair(a,[pair.ref],lang)
    assert.deepEqual(b.medical[0].cny,[80,100])
    assert.deepEqual(b.alternativeCny,[900,1200])
  }
})
test('a discussion about treatment does not mean that it is included in the visit',()=>{
  for(const text of ['术后护理','Surgery and wound care','Operasi dan kontrol awal',
    'Pembedahan emulsifikasi ultrasonik','Mengganti seluruh permukaan sendi lutut','Tratamento com cirurgia e radioterapia'])
    assert.equal(interventionAtVisit(text),true,text)
  for(const text of ['确认是否需要手术。','It does not include implant surgery.',
    'Avaliar se a cirurgia será necessária.','Dokter menilai apakah operasi diperlukan.',
    'Berbincang sama ada pembedahan diperlukan.','Thoracic surgery'])
    assert.equal(interventionAtVisit(text),false,text)
  assert.ok(singleVisitDescription('One outpatient specialist visit'))
  assert.equal(singleVisitDescription('Complete knee replacement'),false)
})
