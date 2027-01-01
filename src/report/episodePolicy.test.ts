import { alignConsultation, consultationListing, namedClinicExample } from './pricing/initialConsultation.js'
import { internationalVisits, chinaDay } from './pricing/internationalVisits.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from './aningBudget.js'
import { budgetScope } from './comparisonScope.js'
import { reconcileScenarios } from './priceScenarios.js'
import { type GeneratedReport } from './types.js'
import { sources, type Evidence } from './pricing/catalog.js'
import { projects } from './pricing/projects.js'
import { courseLookups, reconcileCourse, separateParticleOptions } from './pricing/courseBudget.js'
import { courseSources } from './pricing/courseSources.js'
import { alignEpisodeCopy, type Episode, type Language, reconcileJointEpisode } from './pricing/episode.js'
import { restoreDailyLiving, livingNames, tripAllowance } from './pricing/living.js'
import { applyOptionalRates } from './pricing/optional.js'
import { patientScope } from './pricing/patientScope.js'
import { applyVisitSheet, officeSheets } from './pricing/providerSheet.js'
import { alignVisitDescription } from './pricing/visitItems.js'
import { ensureCellProduct } from './pricing/stageBudget.js'
import { freeView } from '../partners/freeView.js'

type Data=GeneratedReport['aning']
type Budget=Data['budget']
const langs:Language[]=['zh','en','id','ms','pt']
const now=()=>new Date().toISOString()
const old='2020-01-01T00:00:00Z'
const digest='c'.repeat(64)
const line=(item:string, cny:Episode['alternativeCny']=[100,200],note=''):Episode['medical'][number]=>({item,cny,note})
const make=(standard:string,...medical:Episode['medical']):Episode=>({
  standard,medical,standardNote:'公立医院普通部全额自费',alternative:'',alternativeNote:'',
  alternativeCny:null,extras:[],costAdvice:'',reminders:['出行自费预算。','视就诊安排而定。','国际门诊另计。']
})
const ref=(id:string,url:string)=>({id,url,digest,checkedAt:now(),summary:'scope',summaryEn:'scope'})
const evidence=():Evidence=>({status:'matched',records:[],missing:[],flags:[],references:[
  ref('nhsaProton',courseSources.nhsaProton.url),ref('npcStandardCourse',courseSources.npcStandardCourse.url),
  ref('xhVision',officeSheets.xhVision.url)
]})
const optional:Record<Language,string>={zh:'可能化疗',en:'Contrast CT if needed for extent',id:'Pemeriksaan tambahan jika perlu',ms:'Ujian lanjut bersyarat',pt:'Biópsia se necessário'}
const basic:Record<Language,string>={zh:'初诊',en:'Consultation',id:'Konsultasi awal',ms:'Konsultasi awal',pt:'Consulta inicial'}
test('a possible repeat scan remains conditional when the first scan is already in the bill',()=>{
  for (const lang of ['zh','en'] as const) {
    const name=lang==='zh'?'放疗定位检查':'CT simulation'
    const b=make(basic[lang],line(name))
    b.extras=[line(name,null,lang==='zh'?'如需重新检查时另计。':'Only if a repeat scan is needed.')]
    b.reminders=[basic[lang],basic[lang],basic[lang]]
    const a={budget:b,pricing:evidence()} as unknown as Data
    patientScope(a,lang)
    assert.match(a.budget.patientReminders![2],lang==='zh'?/重做放疗定位检查/:/repeat of CT simulation/)
    assert.deepEqual(total(b.medical),[100,200])
  }
})
for(const lang of langs)test('patient visit has one scope and no unverified add-on amount in '+lang,()=>{
  const b=make(basic[lang],line(basic[lang]),line(optional[lang],[5000,9000]))
  b.standardNote=basic[lang]
  b.reminders=[basic[lang],basic[lang],basic[lang]]
  const e=evidence()
  reconcileScenarios(b,lang,e,basic[lang])
  assert.deepEqual(total(b.medical),[100,200])
  assert.equal(b.extras?.[0].cny,null)
  const a=structuredClone({budget:b,pricing:e}) as unknown as Data
  patientScope(a,lang)
  assert.deepEqual(a.budget.extras,[])
  assert.ok(a.budget.patientReminders?.[2].toLocaleLowerCase(lang).includes((lang==='zh'?'化疗':optional[lang]).toLocaleLowerCase(lang)))
  assert.equal(a.budget.reminders.length,3)
  const once=structuredClone(a)
  patientScope(a,lang)
  assert.deepEqual(a,once)
  assert.equal(b.extras?.length,1)
})

test('a conditional component cannot delete the complete base service',()=>{
  const b=make('Visit',line('Consultation'),line('Labs and EMG if needed'))
  reconcileScenarios(b,'en',evidence())
  assert.equal(b.medical.length,2)
  assert.deepEqual(total(b.medical),[200,400])
  const c=make('Visit',line('Consultation'),line('Biopsy and cytology, if indicated',[1000,3400],'Conditional add-on'))
  reconcileScenarios(c,'en',evidence())
  assert.deepEqual(total(c.medical),[100,200])
})

test('fees with their own triggers are excluded, including separately priced legacy rows',()=>{
  const conditions:Record<Language,string>={
    zh:'按次计，必要时才做。', en:'One scan; only if the findings warrant it.',
    id:'Satu kali; hanya bila lanjut operasi.', ms:'Setiap sesi, hanya jika perlu.',
    pt:'Uma vez, apenas se for necessário.',
  }
  for(const lang of langs) {
    const c=make(basic[lang],line(basic[lang]),line('MRI',[180,520],conditions[lang]))
    c.medical[1].billing='separate'
    reconcileScenarios(c,lang,evidence())
    assert.deepEqual(total(c.medical),[100,200],lang)
    assert.equal(c.extras![0].item,'MRI')
    assert.equal(c.extras![0].cny,null)
    const before=structuredClone(c)
    reconcileScenarios(c,lang,evidence())
    assert.deepEqual(c,before)
  }
  for(const note of ['增强扫描另计，是否加做增强由医生决定。','Includes routine labs; add tests only if indicated.',
    'Routine MRI. Contrast only if needed.','Termasuk tes darah; EMG hanya bila indikasi klinis.']) {
    const c=make('Visit',line('Consultation'),line('Tests',[100,300],note))
    reconcileScenarios(c,'en',evidence())
    assert.deepEqual(total(c.medical),[200,500])
  }
})

test('a consultation excluding new tests keeps existing record review and moves the new tests',()=>{
  const b=make('Konsultasi opini kedua',line('Konsultasi'),line('Peninjauan MRI yang ada'),
    line('MRI dengan kontras'),line('Panel AFP'),line('Evaluasi praoperasi'))
  b.standardNote='Termasuk konsultasi dan peninjauan berkas; tidak termasuk tes, operasi, obat.'
  reconcileScenarios(b,'id',evidence())
  assert.deepEqual(total(b.medical),[200,400])
  assert.deepEqual(b.extras!.map(x=>x.item),['MRI dengan kontras','Panel AFP','Evaluasi praoperasi'])
  const h=make('Segunda opinião',line('Consulta'),line('Hemograma'))
  h.standardNote='Inclui um hemograma. Exclui exames adicionais.'
  reconcileScenarios(h,'pt',evidence())
  assert.equal(h.medical.length,2)
})

test('a follow-up solely for deferred results does not inflate the visit, caption or FAQ',()=>{
  const b=make('专科门诊初诊',line('门诊医事服务费'),line('膝关节磁共振MRI',[400,900],'必要时才做。'),
    line('复诊看结果'),line('血液检查',[110,300],'按项目计，非人人必做。'))
  b.standardNote='只含一次门诊问诊查体及医生认为必要的基础检查与复诊。'
  b.costAdvice='这次主要支出是膝关节磁共振MRI。'
  b.guide={captions:['磁共振是主要支出'],faq:[['这份估价含什么？','包括问诊查体与复诊看结果。']]} as Budget['guide']
  reconcileScenarios(b,'zh',evidence())
  assert.deepEqual(total(b.medical),[100,200])
  assert.deepEqual(b.extras?.map(r=>r.item),['膝关节磁共振MRI','复诊看结果','血液检查'])
  assert.doesNotMatch(JSON.stringify([b.standardNote,b.costAdvice,b.guide]),/磁共振|复诊/)
})

test('a planning extension belongs to the selected visit, not both scenarios',()=>{
  const b=make('评估与第二意见',line('专科会诊'),line('放疗定位与计划设计',[500,700]))
  b.alternative='评估加放疗定位方案设计'
  b.alternativeNote='另含定位与计划，不含照射'
  b.alternativeCny=[600,900]
  reconcileScenarios(b,'zh',evidence())
  assert.equal(budgetScope(b),'consultation')
  assert.deepEqual(total(b.medical),[100,200])
  assert.deepEqual(b.alternativeCny,[600,900])
  const c=make('质子放疗评估与计划',line('放疗定位与计划设计（IMRT）'))
  c.standardDescription='按疗程实施，含定位与支持'
  alignVisitDescription(c,'zh')
  assert.doesNotMatch(c.standard,/质子/)
  assert.match(c.standardDescription,/不含照射/)
})

test('different beams cannot price each other or one combined treatment option',()=>{
  for(const lang of langs){
    const b=make('常规放疗',line('影像复核'))
    b.alternative='质子或重离子治疗评估'
    b.alternativeNote='含评估、定位计划和照射'
    b.alternativeCny=[320000,690000]
    assert.deepEqual(courseLookups({aning:{budget:b},need:'鼻咽癌'}).refs,['nhsaProton'])
    const e=evidence()
    separateParticleOptions(b,lang,e,'鼻咽癌')
    assert.equal(b.alternativeCny,null)
    assert.match(b.alternativeNote,/17/)
    assert.match(b.alternativeNote,/20/)
    e.references![0].checkedAt=old
    separateParticleOptions(b,lang,e,'鼻咽癌')
    assert.match(b.alternativeNote,/17.*20/)
    assert.deepEqual(total(b.medical),[100,200])
  }
  const b=make('专科评估',line('影像复核'))
  b.alternative='质子或重离子可行性评估'
  b.alternativeNote='仅含评估与计划，不含照射。'
  b.alternativeCny=[4000,9000]
  separateParticleOptions(b,'zh',evidence(),'鼻咽癌')
  assert.deepEqual(b.alternativeCny,[4000,9000])
})

test('a government course guide is neither a short-course rate nor an admission',()=>{
  const plan=()=>make('质子放疗完整疗程',line('定位计划'),line('质子照射',[90000,160000],'按全疗程估算'))
  for (const need of ['鼻咽癌短程','特需病房','上海某医院质子治疗','只做3次照射','立体定向放疗','repeat re-irradiation']){
    const b=plan()
    reconcileCourse(b,'zh',evidence(),need)
    assert.deepEqual(b.medical[1].cny,[90000,160000],need)
  }
  const b=plan(), e=evidence()
  assert(reconcileCourse(b,'zh',e,'鼻咽癌，尚未治疗'))
  assert.deepEqual(total(b.medical),[170100,170200])
  assert.equal(e.budgetBasis?.source,'nhsaProton')
  e.references![0].checkedAt=old
  reconcileCourse(b,'zh',e,'鼻咽癌，尚未治疗')
  assert.deepEqual(total(b.medical),[170100,170200])
  e.references![0].checkedAt='invalid'
  reconcileCourse(b,'zh',e,'鼻咽癌，尚未治疗')
  assert.equal(total(b.medical),null)
  for (const name of ['质子照射与住院','质子照射与定位费用套餐','质子照射与化疗']){
    const c=plan();c.medical[1].item=name
    reconcileCourse(c,'zh',evidence(),'鼻咽癌')
    assert.deepEqual(total(c.medical),[90100,160200])
  }
  const c=plan();c.medical[1].note='医院报价已签字，按疗程估算'
  reconcileCourse(c,'zh',evidence(),'鼻咽癌')
  assert.deepEqual(total(c.medical),[90100,160200])
})

const ordinary=()=>{
  const e=evidence()
  e.records=[{id:'bj',date:sources.bj.date,issuer:'北京',scope:'常规分割',url:sources.bj.url,
    digest,checkedAt:now(),items:[{source:'bj',code:'LADZ0003',method:'imrt',currency:'CNY',unit:'session',amount:1900,maxUnits:24}]}] as Evidence['records']
  return e
}
test('a general department ceiling can inform a form-only enquiry without supplying the entire charge',()=>{
  const example=()=>make('公立医院普通部 IMRT 常规方案',line('定位与计划'),line('IMRT全疗程照射',[8000,95000],'常规分割计价示例。计费24次，未包含加收，不代表实际账单。'))
  for(const lang of ['zh','en'] as const) {
    const b=example(), e=ordinary()
    reconcileCourse(b,lang,e,'')
    assert.equal(b.medical[1].cny,null)
    assert.equal(total(b.medical),null)
    assert.match(b.medical[1].note,/45,600/)
    assert.match(b.medical[1].note,/基础照射|basic radiation delivery/)
    assert.doesNotMatch(b.medical[1].note,/33次|33 sessions/)
    assert.equal(e.budgetBasis?.kind,'partial')
    e.records[0].checkedAt=old
    reconcileCourse(b,lang,e,'')
    assert.match(b.medical[1].note,/45,600/)
    e.records[0].checkedAt='invalid'
    reconcileCourse(b,lang,e,'')
    assert.doesNotMatch(b.medical[1].note,/45,600/)
    assert.equal(total(b.medical),null)
  }
  for(const request of ['', '初治鼻咽癌，常规分割33次']) {
    const b=example()
    b.medical[1].note+='不含定位，但包含图像引导。'
    reconcileCourse(b,'zh',ordinary(),request)
    assert.equal(b.medical[1].cny,null)
    assert.doesNotMatch(b.medical[1].note,/45,600/)
  }
  for(const channel of ['上海','国际部','中山医院','特需','短程','复发','大分割','重离子']) {
    const b=example()
    b.standard=channel+b.standard
    reconcileCourse(b,'zh',ordinary(),'')
    assert.equal(total(b.medical),null)
    assert.doesNotMatch(b.medical[1].note,/45,600/,channel)
  }
})

test('a declared fraction count takes precedence over an example and conflicts cannot price a course',()=>{
  const course=()=>make('IMRT常规分割全疗程',line('放疗定位与计划'),line('IMRT照射',null))
  for(const source of ['scope','row','item']){
    const b=course()
    if(source==='scope')b.standardNote+='，预计30次IMRT照射'
    else if(source==='item')b.medical[1].item='30次IMRT照射'
    else b.medical[1].note='常规分割，约30次照射，按计费24次计算'
    reconcileCourse(b,'zh',ordinary(),'初次确诊鼻咽癌')
    assert.equal(b.medical[1].cny,null)
    assert.match(b.medical[1].note,/最高为45,600/)
    assert.match(b.medical[1].note,/30次/)
    assert.doesNotMatch(b.medical[1].note,/33次/)
  }
  for(const conflicting of ['20次','30至33次']){
    const b=course()
    b.standardNote+='，30次照射'
    reconcileCourse(b,'zh',ordinary(),'初次确诊鼻咽癌，计划照射'+conflicting)
    assert.equal(b.medical[1].cny,null)
  }
  const b=course()
  b.standardNote+='，30次照射'
  b.medical[1].note='33次照射'
  reconcileCourse(b,'zh',ordinary(),'初次确诊鼻咽癌')
  assert.equal(b.medical[1].cny,null)
})

test('a cap constrains charges, never the prescribed fraction count',()=>{
  const plan=()=>make('IMRT常规分割全疗程',line('放疗定位与计划'),line('IMRT照射',null))
  for(const n of [20,24,33]){
    const b=plan(); b.imrtSessions=n
    reconcileCourse(b,'zh',ordinary(),'鼻咽癌，常规分割'+n+'次')
    assert.equal(b.medical[1].cny,null)
    assert.equal(total(b.medical),null)
    assert.match(b.medical[1].note,new RegExp('最多计费'+Math.min(n,24)+'次'))
    assert.match(b.medical[1].note,new RegExp(String(n)+'次'))
  }
  for(const request of ['短程治疗','仅5次','低分割','总计20次','可能25到30次','单次剂量3Gy']){
    const b=plan();b.imrtSessions=33
    reconcileCourse(b,'zh',ordinary(),'鼻咽癌，'+request)
    assert.equal(total(b.medical),null,request)
  }
  const b=plan(),e=ordinary()
  e.references=[]
  reconcileCourse(b,'zh',e,'鼻咽癌')
  assert.equal(total(b.medical),null)
  reconcileCourse(b,'zh',ordinary(),'初次确诊鼻咽癌')
  assert.match(b.medical[1].note,/33次/)
  const c=plan()
  reconcileCourse(c,'zh',ordinary(),'乳腺癌')
  assert.equal(total(c.medical),null)
})

test('an old comparison cannot put irradiation prices into planning or erase exclusions',()=>{
  const examples:Record<Language,[string,string,string]>={
    zh:['含定位。','仅核对基本项收费上限。北京市 ¥45,600、常德市 ¥30,000。与部分公示标准有差异，请核实分割方式、加收及接诊渠道。','不含化疗。'],
    en:['Planning only.', 'Base cap only. Beijing CNY 45,600, Changde CNY 30,000. Difference: verify add-ons, fractionation and payer.', 'Drugs excluded.'],
    pt:['Planejamento.', 'Apenas o limite da tarifa básica. Pequim CNY 45.600. Há divergência. Verifique os adicionais, o fracionamento e o responsável pelo pagamento.', 'Sem medicamentos.'],
    ms:['Perancangan.', 'Had caj asas sahaja. Beijing CNY 45,600. Beza: sahkan tambahan, pembahagian dos dan pembayar.', 'Ubat tidak termasuk.'],
    id:['Perencanaan.', 'Hanya batas biaya dasar. Beijing CNY 45.600. Ada perbedaan. Periksa biaya tambahan, fraksinasi, dan pihak pembayar.', 'Tanpa obat.'],
  }
  for(const lang of langs){
    const [start,comparison,after]=examples[lang]
    const row=line('Planning',[100,200],start+' '+comparison+' '+after)
    const b=make('Planning',row)
    reconcileCourse(b,lang,ordinary(),'')
    assert.equal(row.note,start+' '+after,lang)
    assert.deepEqual(row.cny,[100,200])
  }
  const b=make('公立三级医院普通部鼻咽癌根治性IMRT常规基准情景',
    line('放疗定位与计划'),line('IMRT照射',[30000,66500],
    '按常规根治性分割约30至35次、每次约1500至1900元模型估算；参考公开单次指导价且不超过24次时按24次计；不含定位计划、加收与化疗。 仅核对基本项收费上限。北京市 ¥45,600。'))
  reconcileCourse(b,'zh',ordinary(),'刚确诊鼻咽癌，未提供病理和分期资料，希望了解来华治疗。')
  assert.deepEqual(b.medical[0].cny,[100,200])
  assert.equal(b.medical[1].cny,null)
  assert.match(b.medical[1].note,/最高为45,600/)
  assert.match(b.medical[1].note,/33次.*24次/)
  assert.doesNotMatch(b.medical[1].note,/不超过|1500|¥45,600/)
})

test('an ordinary eye visit becomes invalid as a whole if laterality or the sheet changes',()=>{
  for(const need of ['双眼','北京同仁医院右眼','儿童右眼','右眼']){
    const b=make('视力检查',line('普通门诊诊查费',null),line('视力、眼压、裂隙灯、眼底镜检查',null),line('验光与矫正视力测定',null))
    const e=evidence()
    assert(applyVisitSheet(b,'zh',e,'右眼视力下降，希望先做初诊检查。'))
    assert.deepEqual(total(b.medical),[75,75])
    if(need==='右眼'){
      e.references![2].checkedAt=old
      assert(applyVisitSheet(b,'zh',e,'右眼视力下降，希望先做初诊检查。'))
      assert.deepEqual(total(b.medical),[75,75])
      e.references![2].checkedAt='invalid'
    }
    assert(applyVisitSheet(b,'zh',e,need+'视力下降，希望先做初诊检查。'))
    assert(b.medical.every(r=>!r.cny))
    assert.equal(e.budgetBasis?.kind,'partial')
    assert.doesNotMatch(b.standardNote,/新华/)
  }
})

test('a matching number is not provider identity, and one ward stay is not any ward stay',()=>{
  const e=evidence()
  e.records=[{id:'zjuHip',url:projects.zjuHip.url,items:[]}] as unknown as Evidence['records']
  const plan=()=>make('Primary total hip replacement',line('Hip surgery package',[39000,39000],'Includes standard preoperative tests, routine nursing and a standard ward. The implant is separate.'),line('Standard implant',null))
  const b=plan()
  b.standardNote='International self-pay'
  b.medical[0].note='Hospital-issued custom package'
  assert(!reconcileJointEpisode(b,'en',e,'one hip replacement'))
  for (const mismatch of ['six nights','11 nights','4-5 nights','a private room','four nights','bilateral','revision','六晚','6晚','tujuh malam','seis noites','at Another Hospital']){
    const c=plan();c.standardNote='Self-pay'
    reconcileJointEpisode(c,'en',structuredClone(e),'one right hip replacement '+mismatch)
    assert.equal(total(c.medical),null,mismatch)
  }
  const c=plan();c.standardNote='Self-pay'
  assert(reconcileJointEpisode(c,'en',e,'one right hip replacement and one hospital stay'))
  assert.deepEqual(total(c.medical),[59000,100000])
})

test('a renewed joint offer needs the current issuer, exact tariff, dates and implant exclusion',()=>{
  const meta=projects.zjuHip
  const year=Number(chinaDay(Date.now()).slice(0,4))
  const offer:Evidence['records'][number]={
    id:'zjuHip',url:'https://en.z2hospital.com/list/'+'b'.repeat(32)+'.html',
    date:meta.date,issuer:meta.name,scope:meta.scope,checkedAt:now(),digest,validThrough:(year+1)+'-12-31',
    items:[{source:'zjuHip',method:'hip',amount:40000,unit:'case',currency:'CNY',code:'Standard'},
      {source:'zjuHip',method:'robotHip',amount:65000,unit:'case',currency:'CNY',code:'Robot'}],
  }
  const request='ZJU one right hip replacement'
  const run=(records:Evidence['records'],amount=40000,need=request)=>{
    const b=make('Primary total hip replacement',line('Hip surgery package',[amount,amount],'Five standard ward nights'),line('Standard implant',null))
    b.standardNote='International self-pay'
    const e=evidence(); e.records=records
    assert(reconcileJointEpisode(b,'en',e,need))
    assert.equal(b.medical[1].cny,null)
    assert.equal(e.budgetBasis?.kind,'partial')
    return b.medical[0].cny
  }
  assert.deepEqual(run([offer]),[40000,40000])
  assert.deepEqual(run([{...offer,checkedAt:old}]),[40000,40000])
  assert.equal(run([offer],39000),null)
  assert.equal(run([offer],40000,request+' after insurance'),null)
  assert.equal(run([offer],40000,request+' at another hospital'),null)
  assert.equal(run([],39000),null)
  assert.equal(run([offer,offer]),null)
  for(const change of [
    {url:projects.zjuKnee.url},{url:'https://example.org/x'}, {validThrough:undefined},
    {validThrough:(year-1)+'-12-31'}, {scope:'includes implant'}, {checkedAt:'invalid'},
    {issuer:'different'}, {items:[offer.items[1]]},
  ]) assert.equal(run([{...offer,...change}]),null)
})

test('older multiplication can only be reversed if all billed units reconcile',()=>{
  const makeLiving=()=>({
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false},
    living:[line('住宿',[3000,8000],'CNY 300–800 × 10 天 · 单人间'),
      line('交通',[500,1200],'CNY 50–120 × 10 天 · 市内'),
      line('餐饮',[1000,2500],'CNY 100–250 × 10 天 · 三餐'),line('签证与保险',[500,1500])],
    stay:'仅停留3至7天',reminders:[],
  } as unknown as Budget)
  const b=makeLiving()
  restoreDailyLiving(b,'zh','初诊检查')
  assert.equal(b.schedule?.dailyLiving,true)
  assert.deepEqual(total(b.living.slice(0,3)),[450,1170])
  assert.deepEqual(b.living[3].cny,[500,1500])
  const saved=structuredClone(b);restoreDailyLiving(b,'zh','初诊检查')
  assert.deepEqual(b,saved)
  const c=makeLiving();c.living[0].cny![0]++
  restoreDailyLiving(c,'zh','初诊检查')
  assert(!c.schedule?.dailyLiving)
  const d=makeLiving();d.living.reverse();restoreDailyLiving(d,'zh','初诊检查')
  assert(!d.schedule?.dailyLiving)
  b.living[0].item='Akomodasi per malam';b.living[1].item='Transportasi lokal per hari'
  livingNames(b,'id')
  assert.deepEqual(b.living.slice(0,2).map(r=>r.item),['Akomodasi','Transportasi lokal'])
})

test('the product requires its own verified price in every subtype and language',()=>{
  for(const lang of langs){
    for(const condition of ['B-ALL','lymphoma','复发淋巴瘤']){
      const b=make('CAR-T '+condition,line('Leukapheresis'),line('Anti-CD19 CAR-T cell product',[1290000,1290000]),line('Infusion'))
      assert(ensureCellProduct(b,lang))
      assert.equal(total(b.medical),null)
      assert.equal(b.medical.length,3)
      assert.deepEqual(b.medical[0].cny,[100,200])
      assert.equal(b.medical[1].cny,null)
      const saved=structuredClone(b)
      ensureCellProduct(b,lang)
      assert.deepEqual(b,saved)
    }
  }
  const b=make('CAR-T assessment only',line('Consultation'))
  assert(!ensureCellProduct(b,'en'))
  assert.deepEqual(total(b.medical),[100,200])
})

test('exclude ambiguous manufacture once and itemise the independent evaluation from that same visit',()=>{
  const b=make('CAR-T细胞治疗评估与回输',line('专科评估'),line('病理复核'),line('出院前评估'),
    line('细胞采集与制备',[300000,600000],'含细胞制备与质控'),line('药品覆盖范围核对',null),line('回输与监测'))
  b.alternative='CAR-T治疗评估后实施'
  b.alternativeCny=[900000,1800000]
  const e=evidence()
  reconcileScenarios(b,'zh',e,'想了解CAR-T评估与费用')
  assert.equal(budgetScope(b),'treatment')
  assert.deepEqual(b.alternativeCny,[200,400])
  assert.equal(total(b.medical),null)
  assert.equal(b.medical.filter(r=>!r.cny).length,1)
  assert.match(b.medical.find(r=>!r.cny)!.item,/采集.*制备.*制剂/)
  const saved=structuredClone(b)
  reconcileScenarios(b,'zh',e,'想了解CAR-T评估与费用')
  assert.deepEqual(b,saved)
})

test('an explicit second choice and a real consultation price are never replaced with a derived total',()=>{
  for(const [alternative,need] of [['Transplant','compare CAR-T and transplant assessment'],['Specialist second opinion','CAR-T assessment and costs']]){
    const b=make('CAR-T therapy',line('Specialist assessment'),line('Infusion'))
    b.alternative=alternative
    b.alternativeCny=[3000,4000]
    reconcileScenarios(b,'en',evidence(),need)
    assert.deepEqual(b.alternativeCny,[3000,4000])
    assert.equal(b.alternative,alternative)
  }
})

test('retired unit receipts do not remove a condition or escape through the public API',()=>{
  const b=make('Evaluation',line('Visit'))
  b.extras=[line('Optional review',[120,120],'CNY 120')]
  const e=evidence()
  e.optionalPrices=[{item:'Optional review',unit:'specimen',source:'old',url:'https://example.org/test',cny:[120,120]}]
  applyOptionalRates(b,'en',e,'Evaluation')
  assert.equal(b.extras.length,1)
  assert.equal(b.extras[0].cny,null)
  const raw={need:'Evaluation',aning:{budget:b,pricing:{...e,records:[{item:'obsolete amount'}],flags:['old amount']}}}
  const before=structuredClone(raw)
  const publicData=freeView(raw,'en',[])
  assert.doesNotMatch(JSON.stringify(publicData),/CNY 120|old amount|obsolete amount/)
  assert.equal(publicData.aning.budget.patientReminders.length,3)
  assert.deepEqual(publicData.aning.budget.extras,[])
  assert.deepEqual(before,raw)
})

test('medical and price vocabulary remains local to each report, including links',()=>{
  const copy=(value:string,lang:Language)=>freeView({message:value},lang,[]).message
  assert.equal(copy('Kantor mitra, bukan kutipan resmi.','id'),'Klinik mitra, bukan penawaran biaya resmi.')
  assert.equal(copy('Senario, semak dokter. Jadwal pasien setelah operasi.','ms'),'Senario, semak dengan doktor. Jadual pesakit selepas pembedahan.')
  assert.equal(copy('Kutipan jurnal https://example.org/kutipan','id'),'Kutipan jurnal https://example.org/kutipan')
  assert.equal(copy('Planeamento e internamento.','pt'),'Planejamento e internação.')
  assert.equal(copy('Cenário de autosserviço, cancro.','pt'),'Cenário de pagamento particular, câncer.')
  assert.equal(copy('Konsultasi, mandiri penuh.','id'),'Konsultasi, pembayaran pribadi penuh.')
  const duplicate=copy('Uma vez. Com extras.1“Plano escrito” apresenta risco de cobrança duplicada; apenas um item deve ser mantido.','pt')
  assert.match(duplicate,/Plano escrito.*pagar duas vezes/)
  assert.doesNotMatch(duplicate,/extras\.1|mantido/)
})

test('a radiation cap is neither an evaluation price nor an entire hospital alternative',()=>{
  for(const lang of langs){
    for(const [title,note,expected,wrong] of [
      ['质子放疗完整疗程','可比含定位、计划和照射，不含化疗及并发症治疗。','17','20'],
      ['重离子放疗完整疗程','含评估、定位计划和照射。','20','17'],
    ]){
      const b=make('IMRT',line('IMRT'))
      b.alternative=title
      b.alternativeNote=note
      b.alternativeCny=[300000,600000]
      const e=evidence()
      separateParticleOptions(b,lang,e,'鼻咽癌')
      assert.equal(b.alternativeCny,null)
      assert.ok(b.alternativeNote.includes(expected) && !b.alternativeNote.includes(wrong))
      e.references![0].checkedAt=old
      separateParticleOptions(b,lang,e,'鼻咽癌')
      assert.ok(b.alternativeNote.includes(expected) && !b.alternativeNote.includes(wrong))
    }
  }
  for(const note of ['首针3.5万元，后续按次，单项上限17万元，不含定位计划与支持治疗。',
    'Hanya untuk penilaian kelayakan; anggaran kasar satu kursus.']){
    const b=make('IMRT',line('IMRT'))
    b.alternative='质子或重离子治疗评估'
    b.alternativeNote=note
    b.alternativeCny=[170000,170000]
    separateParticleOptions(b,'zh',evidence(),'鼻咽癌')
    assert.equal(b.alternativeCny,null)
    assert.match(b.alternativeNote,/质子约.*17.*重离子.*20/)
  }
})

test('the visit label stays limited after reconciling the actual planning items',()=>{
  const b=make('常规IMRT评估与复核',line('病理复核'),line('放疗定位与计划'))
  b.standardNote='公立三级医院普通部自费情景估算，非正式报价。仅含评估复核，不含完整放疗与化疗。'
  b.standardDescription='放疗按疗程实施，含定位与支持'
  assert.equal(budgetScope(b),'planning')
  alignVisitDescription(b,'zh')
  assert.match(b.standardNote,/定位与计划设计/)
  assert.equal(budgetScope(b),'planning')
})

test('Portuguese aliases retain daily rates and the allowance is once per trip',()=>{
  const b={
    schedule:{trips:[],arrival:null,treatmentDays:null,continuous:false,reviewOnly:true},
    living:[line('Acomodação',[6300,16800],'CNY 300–800 × 21 dias · Diária'),
      line('Transporte urbano',[840,2520],'CNY 40–120 × 21 dias · Transporte local'),
      line('Alimentação',[1680,4200],'CNY 80–200 × 21 dias · Refeições'),
      line('Reserva para visto e seguro',null)],
    stay:'3 a 7 dias',reminders:[],
  } as unknown as Budget
  restoreDailyLiving(b,'pt','Avaliação')
  assert.deepEqual(total(b.living.slice(0,3)),[420,1120])
  tripAllowance(b,'pt','Avaliação para a família')
  assert.equal(b.living[3].cny,null)
  tripAllowance(b,'pt','Avaliação')
  assert.deepEqual(b.living[3].cny,[400,1200])
  tripAllowance(b,'pt','Avaliação')
  assert.deepEqual(total(b.living.slice(0,3)),[420,1120])
  const c=Object.assign(make('Standard surgery',line('Surgical admission',[1000,2000],'Five standard-ward nights')),{
    living:[...b.living.slice(0,3),line('Visa and insurance reserve',null)],
    schedule:{trips:[],dailyLiving:true},
  }) as unknown as Budget
  tripAllowance(c,'en','one admission')
  assert.deepEqual(c.living[3].cny,[1500,5000])
})

test('an isolated increment or an undefined menu never becomes the alternative visit total',()=>{
  for(const [lang,alternative,note] of [
    ['zh','加做两项检查','在基准之外按次加做两项检查。'],
    ['zh','补充检查分期评估','具体项目以医生开单为准。'],
    ['en','More tests','Only the added check costs are listed separately.'],
    ['pt','Exames adicionais','Apenas os custos adicionais.'],
    ['ms','Ujian tambahan','Hanya caj tambahan.'],
    ['id','Pemeriksaan tambahan','Hanya biaya tambahan.'],
  ]){
    const b=make('Consultation',line('Consultation'))
    b.alternative=alternative;b.alternativeNote=note;b.alternativeCny=[500,800]
    reconcileScenarios(b,lang,evidence())
    assert.equal(b.alternativeCny,null,lang)
    assert.equal(b.alternativeNote,note)
    assert.equal(b.alternativeBasis,'variable')
    reconcileScenarios(b,lang,evidence())
    assert.equal(b.alternativeNote,note)
  }
  const visit=make('初诊',line('问诊费'))
  visit.alternative='初诊加眼部检查';visit.alternativeNote='含初次问诊、基础检查和两项专科检查各一次。'
  visit.alternativeCny=[200,480]
  reconcileScenarios(visit,'zh',evidence())
  assert.deepEqual(visit.alternativeCny,[200,480])
})

test('one treatment estimate excludes possible interventions in every language, even with a full original option list',()=>{
  const scenarios = {
    zh:['植骨','仅在骨量不足时需要。'],
    en:['Bone graft','Only when indicated.'],
    id:['Cangkok tulang','Hanya jika dokter menilai perlu.'],
    ms:['Cantuman tulang','Hanya jika perlu.'],
    pt:['Enxerto ósseo','Só se o exame mostrar perda óssea.'],
  }
  for(const lang of langs){
    const [name,note]=scenarios[lang]
    const b=make('Treatment',line('Treatment'),line(name,[4000,7000],note))
    b.extras=Array.from({length:16},(_,i)=>line('Extra '+i,null,'Check'))
    reconcileScenarios(b,lang,evidence())
    assert.deepEqual(total(b.medical),[100,200])
    assert.equal(b.extras.length,17)
    assert(b.extras.find(x=>x.item===name&&!x.cny))
  }
  for(const note of ['Baseline examination. Repeat if previous results expire.','Add contrast only if indicated.',
    'Consulta, panorâmica e registros; repetidos se não trouxer exames válidos.','含口腔护理、营养与对症支持，按需使用。']){
    const b=make('Visit',line('Visit'),line('Baseline', [300,400],note))
    reconcileScenarios(b,'en',evidence())
    assert.deepEqual(total(b.medical),[400,600])
  }
})

test('an unsplittable charge does not become the price of either conditioning or bridging alone',()=>{
  const together={
    zh:'桥接治疗及清淋化疗', en:'Bridging therapy and lymphodepleting chemotherapy',
    pt:'Terapia de ponte e quimioterapia de linfodepleção', id:'Terapi penghubung dan kemoterapi limfodeplesi',
    ms:'Terapi penghubung dan kemoterapi limfodeplesi',
  }
  for(const lang of langs){
    const b=make('CAR-T',line('Specialist assessment'),line(together[lang],[10000,50000]),
      line('CAR-T cell product',null),line('Infusion and inpatient monitoring'))
    const description={zh:'套餐包括细胞制剂',en:'Covers one course including the cell product',
      pt:'Inclui o produto celular',id:'Termasuk produk sel',ms:'Merangkumi produk sel'}[lang]
    b.standardDescription=description
    b.extras=[line('CAR-T cell product',[400000,500000])]
    const e=evidence()
    reconcileScenarios(b,lang,e,'CAR-T budget')
    assert.equal(b.medical.length,4)
    assert.equal(b.medical[1].cny,null)
    assert(b.standardNote.includes(b.medical[1].item))
    assert.notEqual(b.standardDescription,description)
    assert(b.standardDescription.includes('CAR-T'))
    const card={fee:'—',name:'Hospital'}
    alignEpisodeCopy({budget:b,team:{hospitals:[card]},pricing:e} as unknown as GeneratedReport['aning'],lang)
    if(lang==='zh')assert.match(card.fee,/CAR-T.*制剂.*回输.*住院.*分别多少钱？$/)
    else if(lang==='en')assert.match(card.fee,/CAR-T.*cell product.*infusion.*hospital stays.*cost\?$/)
    else assert.equal(card.fee,'CAR-T cell product')
    assert.doesNotMatch(card.fee,/\d|桥接|清淋|bridging|lymphodeplet/i)
    assert.equal(b.medical[2].cny,null)
    assert.deepEqual(b.medical[3].cny,[100,200])
    assert.equal(b.extras.length,1)
    assert.equal(b.extras[0].cny,null)
    assert(!b.extras.some(r=>r.item==='CAR-T cell product'))
    const once=structuredClone(b)
    reconcileScenarios(b,lang,e,'CAR-T budget')
    assert.deepEqual(b,once)
  }
})

test('separate complication management from routine monitoring without repricing a mixed bill',()=>{
  for (const [lang,item,condition] of [
    ['zh','CAR-T回输与住院监测','含回输操作、住院观察及细胞因子风暴与神经毒性处理'],
    ['en','Toxicity monitoring and supportive care','Monitoring and tocilizumab if needed.'],
    ['pt','Monitoramento de rotina','Inclui tratamento de complicações.'],
    ['id','Pemantauan rutin','Termasuk penanganan komplikasi.'],
    ['ms','Pemantauan rutin','Termasuk rawatan komplikasi.'],
  ] as const){
    const b=make('CAR-T cell therapy',line('Specialist review'),line(item,[3000,5000],condition),
      line('CAR-T cell product',null))
    reconcileScenarios(b,lang,evidence(),'CAR-T budget')
    const mixed=b.medical[1]
    assert.equal(mixed.cny,null,lang)
    assert.ok(mixed.note && b.standardNote.includes(mixed.item))
    assert.equal(b.extras?.length,1)
    assert.equal(b.extras?.[0].cny,null)
    assert.doesNotMatch(JSON.stringify(b),/3000|5000/)
    reconcileScenarios(b,lang,evidence(),'CAR-T budget')
    assert.equal(b.extras?.length,1)
  }
  const safe=make('CAR-T therapy',line('Cell infusion'),line('Inpatient monitoring',[320,560],
    'Routine support. Excludes treatment of complications.'),line('CAR-T cell product',null))
  for(let n=0;n<2;n++)reconcileScenarios(safe,'en',evidence(),'CAR-T budget')
  assert.deepEqual(safe.medical[1].cny,[320,560])
  assert.equal(safe.medical[1].note.match(/already covered/g)?.length,1)
})

const initialVisit={
  en:['Lymphoma. As a self-paying international patient, I need a first specialist assessment and separately a treatment estimate in China.', 'First specialist assessment and records review','One outpatient specialist consultation with review of your existing reports. It does not include treatment or new tests.','Specialist consultation and records review','Cell infusion'],
  zh:['淋巴瘤，国际患者自费，想分别知道专科初诊和后续治疗费用。','专科初诊与资料审阅','门诊初诊看已有报告，不含新检查和治疗。','专科门诊和资料审阅','细胞回输'],
  pt:['Linfoma. Paciente internacional, primeira consulta particular e tratamento em separado, valores separadamente.', 'Consulta inicial com especialista','Uma consulta para avaliar laudos existentes. Não inclui novos exames ou tratamento.','Consulta e revisão dos laudos','Infusão celular'],
  id:['Limfoma. Pasien internasional, biaya sendiri untuk konsultasi spesialis pertama dan pengobatan secara terpisah.', 'Konsultasi spesialis pertama','Satu konsultasi dengan hasil yang sudah ada. Tidak termasuk pemeriksaan baru atau pengobatan.','Konsultasi dan tinjauan rekam medis','Infus sel'],
  ms:['Limfoma. Pesakit antarabangsa, bayaran sendiri untuk lawatan pakar pertama dan rawatan secara berasingan.', 'Penilaian pakar pesakit luar','Satu lawatan untuk menyemak laporan sedia ada. Tidak termasuk ujian baharu atau rawatan.','Penilaian pakar dan semakan rekod','Infusi sel'],
}
function visitCase(lang:Language) {
  const [request,alternative,alternativeNote,visit,treatment]=initialVisit[lang]
  const b=make(treatment,{...line(visit,[1600,5500],'Per visit'),billing:'separate'},line(treatment,[20000,35000]))
  Object.assign(b,{alternative,alternativeNote,alternativeCny:[1600,5500],alternativeBasis:'independent'})
  return {b,request,report:{aning:{budget:b}} as GeneratedReport}
}
const listed=()=>({...ref('imsLymphoma',internationalVisits.imsLymphoma.url),
  visitRates:[{date:chinaDay(Date.now()+86400000),cny:840,clinic:'国际医疗(血液科)'},
    {date:chinaDay(Date.now()+2*86400000),cny:1070,clinic:'国际医疗(血液科)'}]})
for(const lang of langs)test(lang+' · the dated consultation example belongs to the independent visit only',()=>{
  const {b,report,request}=visitCase(lang)
  assert.equal(consultationListing(report,request),'imsLymphoma')
  assert.ok(alignConsultation(report,lang,request,[listed()]))
  assert.deepEqual(b.alternativeCny,[840,1070])
  const listing=namedClinicExample('imsLymphoma',[listed()],lang)
  assert.equal(listing?.date,chinaDay(Date.now()))
  assert.equal(b.alternativeNote,listing?.note)
  assert.doesNotMatch(b.alternativeNote,/\d{4}-\d{2}-\d{2}|查询|checked|consultado em|diperiksa pada|disemak pada/)
  assert.match(b.alternativeNote,/北京协和医院|Peking Union Medical College Hospital|PUMCH/)
  assert.equal(b.medical.length,1)
  assert.deepEqual(total(b.medical),[20000,35000])
  const price=JSON.stringify(b)
  alignConsultation(report,lang,request,[listed()])
  assert.equal(JSON.stringify(b),price)
})
test('a clinic listing cannot stand for an assessment bundle, another provider or an expired fee',()=>{
  const {b,report,request}=visitCase('en')
  for(const s of [' at Jiahui',' at a private clinic',' in Guangzhou',' for a written report',' plus slide review',' with MDT',' for a family history',' as a follow-up',' through prior insurance coverage']){
    assert.equal(consultationListing(report,request+s),undefined,s)
  }
  const wrong=listed()
  for(const refs of [[],[wrong,wrong],[{...wrong,url:internationalVisits.imsBlood.url}],
      [{...wrong,visitRates:[{...wrong.visitRates[0],clinic:'国际医疗(营养科)'}]}],
      [{...wrong,visitRates:[{...wrong.visitRates[0],clinic:undefined}]}],
      [{...wrong,visitRates:[wrong.visitRates[0],{...wrong.visitRates[1],clinic:'血液科门诊(西院国际医疗)'}]}],
      [{...wrong,digest:''}],[{...wrong,checkedAt:old}],[{...wrong,visitRates:[{date:'2020-01-01',cny:890}]}],
      [{...wrong,visitRates:[{date:chinaDay(Date.now()+9*86400000),cny:1050}]}]]){
    assert.equal(alignConsultation(report,'en',request,refs),undefined)
    assert.deepEqual(b.alternativeCny,[1600,5500])
  }
  const other=request.replace('Lymphoma','Multiple myeloma')
  assert.equal(consultationListing(report,other),'imsBlood')
  assert.equal(alignConsultation(report,'en',other,[wrong]),undefined)
  const before=b.alternativeNote
  for(const more of ['Includes formal slide review. ','One additional blood test. ','Includes a written report. ','A multidisciplinary consultation. ']){
    b.alternativeNote=more+before
    assert.equal(consultationListing(report,request),undefined)
    assert.equal(alignConsultation(report,'en',request,[wrong]),undefined)
  }
  b.alternativeNote=before
  b.medical[0].billing='bundlable'
  assert.equal(alignConsultation(report,'en',request,[wrong]),undefined)
  assert.equal(b.medical.length,2)
})
test('a fee varying with panel or pathology review cannot survive as a single-doctor amount',()=>{
  for(const note of ['Per visit; varies by specialist or multidisciplinary format','Depends on whether pathology review is included.']){
    const {b,request,report}=visitCase('en')
    b.medical[0].note=note
    alignConsultation(report,'en',request,[])
    assert.equal(b.alternativeCny,null)
    assert.deepEqual(total(b.medical),[20000,35000])
    assert.doesNotMatch(JSON.stringify(b),/1600|5500/)
    assert.match(b.alternativeNote,/Ask the clinic/)
  }
})

import { eyeDigest, priceOfficeVisit, verifyBeijingEye } from './pricing/officeVisit.js'
const localEvidence=()=>{
  const e=evidence()
  const p=projects.bjVisit
  e.records.push({id:'bjVisit',issuer:p.name,url:p.url,date:p.date,scope:p.scope,checkedAt:now(),digest,items:[
    {source:'bjVisit',currency:'CNY',method:'visit',unit:'case',code:'AAAA0005',amount:50}
  ]})
  e.references!.push({...ref('bjVision',officeSheets.bjVision.url),digest:eyeDigest})
  return e
}
const officeTests: Record<Language,string[]>={
  zh:['北京三级医院普通门诊','右眼视力下降','普通门诊诊查费','初诊评估与病历记录','视力与眼压基础检查'],
  en:['Beijing general outpatient','Blurred vision in my right eye','General outpatient consultation','Initial history and exam','Visual acuity and tonometry'],
  pt:['Consulta geral em Pequim','Visão do olho direito','Consulta geral','Cadastro inicial','Acuidade visual e tonometria'],
  ms:['Klinik biasa di Beijing','Penglihatan mata kanan','Konsultasi pesakit luar biasa','Fi pendaftaran','Ketajaman penglihatan dan tonometri'],
  id:['Rawat jalan umum di Beijing','Penglihatan mata kanan','Konsultasi rawat jalan umum','Pendaftaran','Ketajaman visual dan tonometri'],
}
for(const lang of langs)test(lang+' · registration and records belong to the same standard visit, not the separate tests',()=>{
  const [note,request,visit,record,tests]=officeTests[lang]
  const e=localEvidence()
  const b=make(visit,line(visit),line(record),line(tests))
  b.standardNote=note
  assert(priceOfficeVisit(b,lang,e,request))
  assert.equal(b.medical.length,2)
  assert.deepEqual(total(b.medical),[59,59])
  assert.equal(e.budgetBasis?.source,'bjVision')
  const saved=structuredClone(b)
  assert(priceOfficeVisit(b,lang,e,request))
  assert.deepEqual(saved,b)
  e.references!.find(x=>x.id==='bjVision')!.checkedAt=old
  priceOfficeVisit(b,lang,e,request)
  assert.deepEqual(total(b.medical),[59,59])
  e.references!.find(x=>x.id==='bjVision')!.checkedAt='invalid'
  priceOfficeVisit(b,lang,e,request)
  assert.equal(total(b.medical),null)
})
const priceEye=()=>{
  const b=make('普通门诊',line('三级医院普通门诊医事服务费',[50,50],'北京三级医院普通门诊参考价。'),
    line('挂号与病历工本'),line('裂隙灯显微镜检查'),line('眼压测量'),line('眼底镜检查'))
  b.alternative='加做OCT与视野检查'
  b.alternativeNote='在初诊评估基础上含OCT和视野各一次；不含治疗、用药、住院及后续复查。'
  return b
}
test('one-eye budget includes the exact listed tests and an independent combined alternative only',()=>{
  const b=priceEye(),e=localEvidence()
  reconcileScenarios(b,'zh',e,'右眼视力下降')
  assert.deepEqual(total(b.medical),[76,76])
  assert.deepEqual(b.alternativeCny,[248,248])
  assert.equal(b.medical.length,4)
  assert.match(b.alternativeNote,/含本次初诊/)
  const prior=structuredClone(b)
  reconcileScenarios(b,'zh',e,'右眼视力下降')
  assert.deepEqual(b,prior)
  e.references!.find(x=>x.id==='bjVision')!.digest=digest
  reconcileScenarios(b,'zh',e,'右眼视力下降')
  assert.equal(total(b.medical),null)
  assert.equal(b.alternativeCny,null)
})
test('the current municipal annex cannot be inferred from a single neighbouring tariff or copied across providers',()=>{
  assert(!verifyBeijingEye('眼科类|使用说明|FEA01005|眼压检查费|单侧|5|',eyeDigest))
  for(const need of ['北京同仁医院右眼','上海右眼','双眼','左眼和右眼','私立医院右眼','儿童右眼','右眼国际部','右眼回弹测压','右眼购买纸质病历本']){
    const b=priceEye(),snap=structuredClone(b)
    assert.equal(priceOfficeVisit(b,'zh',localEvidence(),need),false,need)
    assert.deepEqual(b,snap)
  }
  for(const item of ['眼科检查套餐','眼底摄影','两次眼压测量','散瞳验光','眼部B超']){
    const b=priceEye()
    b.medical.push(line(item))
    assert(!priceOfficeVisit(b,'zh',localEvidence(),'右眼检查'))
  }
  for(const bad of ['url','date','checkedAt','digest'] as const){
    const e=localEvidence()
    e.records[0][bad]='expired'
    assert(!priceOfficeVisit(priceEye(),'zh',e,'右眼检查'))
  }
})
test('a second department with identical items uses the same estimate, a new test changes the scope',()=>{
  const b=make('骨科',line('三级医院普通门诊诊查费'),line('初诊评估与病历记录'),line('血液化验',[300,500]))
  b.alternative='运动医学门诊'
  b.alternativeNote='与基准同范围，仅科室方向不同，费用构成一致'
  b.alternativeCny=[100,300]
  const extra=structuredClone(b)
  extra.alternativeNote+='，另加一次复诊'
  for(const entry of [b,extra])assert(priceOfficeVisit(entry,'zh',localEvidence(),'膝关节初诊'))
  assert.deepEqual(b.alternativeCny,[350,550])
  assert.deepEqual(extra.alternativeCny,[100,300])
})
for(const [lang,tag] of [
  ['zh','仅核对基本项收费上限。未定地区（市中心）¥38,000、另一地区￥32,000。'],
  ['en','Base cap only. North County CNY 38,000, Second County CNY 32,000.'],
  ['id','Hanya batas biaya dasar. Daerah Barat CNY 38,000.'],
  ['ms','Had asas sahaja. Wilayah Barat CNY 38,000.'],
  ['pt','Apenas o limite da tarifa básica. Distrito Sul CNY 38,000.'],
] as const)test(lang+' · remove retired regional price comparisons, keep the surrounding service scope',()=>{
  const b=make('IMRT',line('IMRT',[41000,55000],'30 IMRT. '+tag+' MRI.'))
  reconcileScenarios(b,lang)
  assert.doesNotMatch(b.medical[0].note,/38,000|32,000|地区|County|Barat|Distrito/)
  assert.match(b.medical[0].note,/30 IMRT.*MRI/)
})

test('the drug itself and preparation are both identified outside the subtotal in each language',()=>{
  for(const locale of langs){
    const b=make('CAR-T lymphoma',line('CAR-T product preparation and release',null),line('Cell infusion'))
    b.medical[0].chartLabel='Preparation'
    ensureCellProduct(b,locale)
    assert.equal(b.medical[0].cny,null)
    assert.equal(b.medical[0].chartLabel,undefined)
    assert.match(b.medical[0].item,/细胞制剂|cell product|produto celular|produk sel/i)
    assert.match(b.medical[0].item,/放行|release|liberação|pelepasan/i)
    assert.deepEqual(b.medical[1].cny,[100,200])
    const first=structuredClone(b)
    ensureCellProduct(b,locale)
    assert.deepEqual(b,first)
  }
})

test('a verified republication preserves the national course scope, reference identity and expiry',async()=>{
  const {courseBulletinCopy:copy}=await import('./pricing/courseSources.js')
  const {approvedReference,readReference}=await import('./pricing/references.js')
  const {PublicSourceError}=await import('./pricing/publicDocument.js')
  const primary=courseSources.nhsaProton.url
  const fetchCopy=(text:string)=>readReference('nhsaProton',async(url,...options)=>{
    if(url===primary){
      assert.equal(options[4],4500)
      throw Object.assign(new Error('timeout'),{code:'ABORT_ERR'})
    }
    assert.equal(url,copy.url)
    return {doc:text,checkedAt:now(),digest}
  })
  const original=copy.verify.join(' ')
  const entry=await fetchCopy(original)
  assert.ok(entry)
  assert.equal(entry.url,copy.url)
  assert.ok(approvedReference('nhsaProton',entry.url))
  assert.ok(!approvedReference('nhsaProton',entry.url+'?campaign=1'))
  assert.ok(!approvedReference('npcStandardCourse',entry.url))
  for(const invalid of ['来源：国家医保局','生成日期：2026-04-24','17万元','按疗程设置封顶线','20万元以内'])
    assert.equal(await fetchCopy(original.replace(invalid,'')),null)
  for(const withdrawn of [true,false]){
    let calls=0
    assert.equal(await readReference('nhsaProton',async url=>{
      calls++
      assert.equal(url,primary)
      if(withdrawn)throw new PublicSourceError('http_410')
      return {doc:'调整价格',checkedAt:now(),digest}
    }),null)
    assert.equal(calls,1)
  }
  for(const [url,checkedAt,need,eligible] of [
    [entry.url,now(),'鼻咽癌，尚未治疗',true],
    [entry.url,old,'鼻咽癌，尚未治疗',true],
    [entry.url,'bad','鼻咽癌，尚未治疗',false],
    [entry.url+'?campaign=1',now(),'鼻咽癌，尚未治疗',false],
    [entry.url,now(),'上海某医院质子治疗',false],
    [entry.url,now(),'短程质子放疗',false],
    [entry.url,now(),'特需病房',false],
  ] as const){
    const e=evidence()
    e.references![0]={...entry,url,checkedAt}
    const b=make('质子放疗完整疗程',line('定位计划'),line('质子照射',[90000,160000],'按全疗程估算'))
    reconcileCourse(b,'zh',e,need)
    assert.equal(e.budgetBasis?.source==='nhsaProton',eligible,need)
    if(eligible)assert.deepEqual(total(b.medical),[170100,170200])
  }
})

test('a self-pay report uses the named channel, not nationality or an insurer settlement', () => {
  for (const request of [
    '外籍患者，普通部，全额自费，不含医保报销', '国际患者在普通部就诊',
    'International patient, full self-pay, no insurance reimbursement',
  ]) {
    const b=make('质子放疗完整疗程',line('定位计划'),line('质子照射',[90000,160000],'按全疗程估算'))
    const data=evidence()
    assert(reconcileCourse(b,'zh',data,request), request)
    assert.equal(data.budgetBasis?.source,'nhsaProton')
  }
  for (const request of [
    '只去国际医疗中心', '国际诊疗中心', '报销后个人自付', '医保支付标准',
    'international medical services', 'international outpatient clinic',
    'international patient center', 'international ward', 'after insurance',
  ]) {
    const b=make('质子放疗完整疗程',line('定位计划'),line('质子照射',[90000,160000],'按全疗程估算'))
    assert(!reconcileCourse(b,'zh',evidence(),request), request)
    assert(!priceOfficeVisit(priceEye(),'zh',localEvidence(),'右眼检查 '+request), request)
    const c=make('质子放疗完整疗程',line('定位计划',[100,200],request),line('质子照射',null))
    assert(!reconcileCourse(c,'zh',evidence(),'鼻咽癌'), request)
  }
})

test('a radiation tariff cannot overwrite an existing charge with a different whole treatment example',()=>{
  const b=make('鼻咽癌调强放疗（IMRT）',line('病理会诊',[430,470]),line('分期影像',null),line('EBV DNA',null),
    line('定位计划',null),line('IMRT照射',null),line('必要支持',null))
  b.standardNote='普通部自费，不含化疗。'
  const original=structuredClone(b.medical),e=ordinary()
  reconcileCourse(b,'zh',e,'初次活检确诊鼻咽癌，希望接受IMRT')
  assert.deepEqual(b.medical[0],original[0])
  assert.deepEqual(b.medical.map(r=>r.item),original.map(r=>r.item))
  assert.notEqual(e.budgetBasis?.source,'initial-npc-workup-imrt-v1')
  assert.equal(total(b.medical),null)
})

test('collector confirmation reads one publisher twice and never turns a withdrawal into a price',async()=>{
  const {courseBulletinCopy:copy}=await import('./pricing/courseSources.js')
  const {referenceReader}=await import('./pricing/references.js')
  const {PublicSourceError}=await import('./pricing/publicDocument.js')
  const primary=courseSources.nhsaProton.url,urls:string[]=[]
  let offline=true,adjusted=false
  const fetch=async(url:string)=>{
    urls.push(url)
    if(url===primary && offline)throw new PublicSourceError('timeout')
    const doc=(url===primary?courseSources.nhsaProton:copy).verify.join(' ')
    return {doc:adjusted ? doc.replace('17万元','19万元') : doc,digest,checkedAt:now()}
  }
  const read=referenceReader('nhsaProton',fetch)
  assert.equal((await read())?.url,copy.url)
  offline=false
  assert.equal((await read())?.url,copy.url)
  assert.deepEqual(urls,[primary,copy.url,copy.url])
  adjusted=true
  assert.equal(await read(),null)
  adjusted=false
  const next=referenceReader('nhsaProton',fetch)
  assert.equal((await next())?.url,primary)
  offline=true
  await assert.rejects(next())
  assert.deepEqual(urls.slice(-2),[primary,primary])
  assert.equal(await referenceReader('nhsaProton',async(url)=>{
    assert.equal(url,primary)
    throw Error('Document too large')
  })(),null)
  for(const reason of ['http_404','http_410','challenge','size_limit']){
    const seen:string[]=[]
    const removed=referenceReader('nhsaProton',async url=>{
      seen.push(url)
      throw new PublicSourceError(reason)
    })
    assert.equal(await removed(),null)
    assert.deepEqual(seen,[primary])
  }
})

test('clinical review, public course guidance and self-pay totals stay separate for both beams',()=>{
  for(const lang of ['zh','en'] as const){
    const zh=lang==='zh'
    const standard=zh?'IMRT治疗':'IMRT treatment'
    const b=make(standard,line(standard))
    b.alternative=zh?'质子或重离子治疗评估':'Proton or heavy-ion assessment'
    b.alternativeNote=zh?'仅在适应证和接诊条件允许时考虑，含定位、计划与照射。':'If eligible. Includes planning and irradiation.'
    b.alternativeCny=[350000,650000]
    const original=structuredClone(b),e=evidence(),need=zh?'鼻咽癌治疗':'Treatment for nasopharyngeal cancer'
    separateParticleOptions(b,lang,e,need)
    assert.match(b.alternative,/一个疗程|one course/i)
    assert.doesNotMatch(b.alternative,/评估|assessment/i)
    assert.match(b.alternativeNote,/17.*20/)
    assert.equal(b.alternativeCny,null)
    assert.deepEqual(b.medical,original.medical)
    const assessment=structuredClone(original)
    separateParticleOptions(assessment,lang,e,zh?'只想咨询粒子治疗评估费':'Assessment only')
    assert.doesNotMatch(assessment.alternativeNote,/17|20/)
    assert.equal(assessment.alternativeCny,null)
    const quote=structuredClone(original)
    quote.alternativeNote=zh?'仅含评估与复核，不含照射。':'Assessment only. Excludes irradiation.'
    quote.alternativeCny=[4500,6800]
    separateParticleOptions(quote,lang,e,zh?'仅评估':'Assessment only')
    assert.deepEqual(quote.alternativeCny,[4500,6800])
    assert.doesNotMatch(quote.alternativeNote,/17|20/)
    e.references![0].checkedAt=old
    separateParticleOptions(b,lang,e,need)
    assert.match(b.alternativeNote,/17.*20/)
    e.references![0].checkedAt='invalid'
    separateParticleOptions(b,lang,e,need)
    assert.doesNotMatch(b.alternativeNote,/17|20/)
  }
})

test('a single-beam opinion stays specific, and a cost enquiry alone does not make a full course a consultation',()=>{
  const b=make('IMRT',line('IMRT'))
  b.alternative='质子治疗完整疗程（仅适用性评估）'
  b.alternativeNote='仅含质子治疗适用性咨询与方案评估，不含疗程照射。'
  separateParticleOptions(b,'zh',evidence(),'鼻咽癌，咨询质子治疗')
  assert.match(b.alternative,/质子/)
  assert.doesNotMatch(b.alternativeNote,/两种技术|重离子|17万元/)
  b.alternative='质子放疗完整疗程'
  b.alternativeNote='包括定位和全疗程照射。'
  separateParticleOptions(b,'zh',evidence(),'鼻咽癌，只想咨询质子治疗全疗程的预算')
  assert.match(b.alternativeNote,/17万元/)
})

test('course guidance and its heading remain inseparable when the draft appends a caveat',async()=>{
  const {hasParticleReference}=await import('./pricing/courseBudget.js')
  for(const [lang,draft] of [
    ['zh','质子或重离子评估（不是推荐）'],
    ['en','Assessment of proton or heavy-ion therapy (if indicated)'],
  ] as const){
    const b=make('IMRT',line('IMRT'))
    b.alternative=draft
    b.alternativeCny=[300000,800000]
    b.alternativeNote=lang==='zh'?'仅在专科评估后考虑。':'Consider after specialist review.'
    const pricing=evidence()
    separateParticleOptions(b,lang,pricing,lang==='zh'?'鼻咽癌治疗':'Nasopharyngeal cancer treatment')
    assert.equal(b.alternativeCny,null)
    assert.match(b.alternative,/一个疗程|one course/i)
    assert.equal(hasParticleReference({budget:b,pricing}as unknown as Data,lang),true)
    b.alternative=draft
    assert.equal(hasParticleReference({budget:b,pricing}as unknown as Data,lang),false)
  }
})
