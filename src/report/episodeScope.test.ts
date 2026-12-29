import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'
import { applyVisitSheet, confirmEyeSheet, officeSheets, needsOfficeSheet } from './pricing/providerSheet.js'
import { clinicalServices } from './pricing/serviceEvidence.js'
import { scoreRequest, restoreReadiness } from './archiveReadiness.js'
import { patientScope } from './pricing/patientScope.js'
import { total } from './aningBudget.js'
import { reconcileScenarios } from './priceScenarios.js'
import { cleanReportCopy } from './reportCopy.js'
type Quote=Parameters<typeof reconcileScenarios>[0]
const row=(item:string, cny:Quote['alternativeCny']=null,note='')=>({item,cny,note})
const evidence=(id='xhVision',url=officeSheets.xhVision.url):Evidence=>({
  status:'no_match',flags:[],missing:[],records:[],references:[{
    id,url,digest:'a'.repeat(64),checkedAt:new Date().toISOString(),summary:'service',summaryEn:'service',
  }],
})
const mk=(items:string[],note:string):Quote=>({
  standard:'Eye exam',standardNote:note,alternative:'',alternativeNote:'',alternativeBasis:'variable',
  costAdvice:'',alternativeCny:null,medical:items.map(n=>row(n)),extras:[],
})
const eyes=['普通门诊诊查费','视力、眼压、裂隙灯、眼底镜检查','验光与矫正视力测定']
const zh=()=>mk(eyes,'公立三级医院普通部自费')
const need='右眼视力下降，希望先做初诊检查。'
const sheet='上海交通大学医学院附属新华医院 物价编码 项目名称 除外内容 单价'+[
 ['011102020010000','门诊诊查费(普通门诊)','次',25],
 ['012403000010000','视力检查费(普通)','次',6],
 ['012403000040000','显然验光费','次',13],
 ['012403000050000','眼压检查费','单侧',9],
 ['012403000210000','眼底镜检查费','单侧',13],
 ['012403000310000','裂隙灯检查费','次',9],
].map(([code,item,unit,cny])=>'<tr><td>'+code+'</td><td>'+item+'</td><td></td><td>'+unit+'</td><td>'+cny+'.00</td></tr>').join('')

test('one current issuer must verify every code, name, exclusion, unit and price',()=>{
  assert(confirmEyeSheet(sheet))
  for(const changed of [sheet+sheet,sheet.replace('13.00','13.01'),sheet.replace('单侧','次'),
    sheet.replace('<td></td>','<td>材料</td>'),sheet.replace('显然','散瞳'),sheet.replace('新华','其他'),
    sheet.replace('012403000010000','012403000010001'),'<script>'+sheet+'</script>'])
    assert.equal(confirmEyeSheet(changed),false)
})
for(const [locale,question,note,items] of [
 ['zh',need,'公立三级医院普通部自费',eyes],
 ['en','My right eye has blurred vision','general outpatient',['General outpatient consultation','Visual acuity, tonometry, slit-lamp exam and ophthalmoscopy','Manifest refraction']],
 ['ms','Penglihatan mata kiri kabur','klinik biasa',['Konsultasi pesakit luar biasa','Ketajaman penglihatan, tekanan mata, lampu celah dan oftalmoskopi','Refraksi subjektif']],
 ['id','Penglihatan mata kiri kabur','poli umum',['Konsultasi rawat jalan umum','Ketajaman visual, tonometri, lampu celah dan oftalmoskopi','Refraksi subjektif']],
 ['pt','Visão no olho direito','consulta geral',['Consulta geral','Acuidade visual, tonometria, lâmpada de fenda e oftalmoscopia','Refração manifesta']],
] as [string,string,string,string[]][]) {
  test(locale+' · verify whole visit even after changing order, refuse partial substitutions',()=>{
    const b=mk([...items].reverse(),note)
    const e=evidence()
    assert(needsOfficeSheet({need:question,aning:{budget:b}}))
    assert.equal(applyVisitSheet(b,locale,e,question),true)
    assert.deepEqual(b.medical.map(x=>x.cny),[[13,13],[37,37],[25,25]])
    assert.deepEqual(total(b.medical),[75,75])
    assert.equal(e.budgetBasis?.source,'xhVision')
    const once=structuredClone(b)
    applyVisitSheet(b,locale,e,question)
    assert.deepEqual(b,once)
    const less=mk(items.slice(1),note)
    assert(!applyVisitSheet(less,locale,evidence(),question))
    assert.equal(total(less.medical),null)
  })
}
test('no mismatched channels, institutions, quantities, existing prices or stale source',()=>{
  for(const wrong of ['左眼和右眼','双眼','上海其他医院','杭州','儿童','专家号','国际部','散瞳','北大','协和','private clinic',
    'kedua mata','ambos os olhos','both eyes','international clinic','invoice','正式报价','医院已报价']) {
    const b=zh()
    assert.equal(applyVisitSheet(b,'zh',evidence(),need+wrong),false,wrong)
    assert.equal(total(b.medical),null)
  }
  for(const mod of [{checkedAt:new Date(Date.now()-8*86400000).toISOString()},{url:'https://example.org/'},{digest:'fake'}]){
    const e=evidence()
    Object.assign(e.references![0],mod)
    assert(!applyVisitSheet(zh(),'zh',e,need))
  }
  for(const mod of [{note:'眼底照相'},{cny:[130,180]},{item:'显然验光加散瞳'},{billing:'included'}]){
    const b=zh()
    Object.assign(b.medical[2],mod)
    assert(!applyVisitSheet(b,'zh',evidence(),need))
  }
})
test('the office budget replaces all former example rows and related copy together',()=>{
  const b=zh()
  b.costAdvice='门诊费按北京三级医院普通门诊的公开参考价计入'
  b.medical[0]=row('普通门诊医事服务费',[50,50],'其他门诊公开计价示例')
  b.medical.push(row('OCT与视野检查',null,'是否加做由医生决定'))
  assert(reconcileScenarios(b,'zh',evidence(),need))
  assert.deepEqual(total(b.medical),[75,75])
  assert.deepEqual(b.extras?.map(x=>x.item),['OCT与视野检查'])
  assert.doesNotMatch(JSON.stringify(b),/北京/)
})
test('a scoped Beijing charge cannot select a Shanghai tariff, even during a source outage',()=>{
  const b=zh()
  b.medical[0]=row('普通门诊医事服务费',[50,50],'北京三级医院普通门诊参考价')
  reconcileScenarios(b,'zh',evidence(),need)
  assert.equal(total(b.medical),null)
  assert.doesNotMatch(JSON.stringify(b),/新华医院/)
})
test('restore only insufficient v4 reports with fresh, matched care evidence',()=>{
  const model=()=>({score:null,need:'鼻咽癌初治',aning:{budget:{score:null,standard:'常规IMRT',
    scoreBasis:{version:4,status:'insufficient'}},world:{routes:[]}}} as unknown as GeneratedReport)
  const refs=evidence('btImrt',clinicalServices.btImrt.url).references!
  const r=model()
  restoreReadiness(r,refs)
  assert.equal(typeof r.score,'number')
  assert.equal(r.aning.budget.score,r.score)
  assert(!scoreRequest(r))
  const before=structuredClone(r)
  restoreReadiness(r,[])
  assert.deepEqual(r,before)
  for(const action of [
    (r:GeneratedReport)=>{r.need='腰椎间盘突出'},
    (r:GeneratedReport)=>{r.aning.budget.standard='质子放疗'},
    (r:GeneratedReport)=>{Object.assign(r.aning,{alert:'urgent'})},
    (r:GeneratedReport)=>{Object.assign(r.aning.budget.scoreBasis!,{status:'mismatch'})},
    (_:GeneratedReport,f:typeof refs)=>{f[0].url='https://example.org/'},
    (_:GeneratedReport,f:typeof refs)=>{f[0].checkedAt=new Date(Date.now()-9*86400000).toISOString()},
  ]){
    const q=model(),f=structuredClone(refs)
    action(q,f)
    restoreReadiness(q,f)
    assert.equal(q.score,null)
  }
})
test('preserve clinical conditions without a second unpriced table or a false full total',()=>{
  const incomplete=zh()
  incomplete.medical=[row('手术',[100,300]),row('必要耗材')]
  incomplete.extras=[row('基因检测扩展panel',[700,900]),row('PET-CT')]
  const r=cleanReportCopy({aning:{budget:{...incomplete,reminders:['适用范围','浮动因素','不含PET-CT。']}}} as unknown as GeneratedReport,'zh')
  patientScope(r.aning,'zh')
  const b=r.aning.budget
  assert.equal(total(b.medical),null)
  assert.equal(b.medical.length,2)
  assert.deepEqual(b.extras,[])
  assert.equal(b.patientReminders?.length,3)
  assert.match(b.patientReminders![2],/扩展基因检测组合/)
  assert.equal(b.patientReminders![2].split('PET-CT').length,2)
  assert.doesNotMatch(b.patientReminders![2],/panel|700|900|待核实/)
})
