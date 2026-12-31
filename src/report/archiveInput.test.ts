import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from './aningBudget.js'
import { importArchiveItems, lookupArchive } from './archiveInput.js'
import { archiveCaption } from './archiveLocale.js'
import { specifiesSite } from './archiveStage.js'
import { restoreEmptyEstimate } from './archiveEstimates.js'
import { consultationQuestion } from './consultationQuestion.js'
import { reconcileStages } from './pricing/stageBudget.js'
import type { Episode } from './pricing/episode.js'
import { freeView } from '../partners/freeView.js'
import type { GeneratedReport } from './types.js'

const flat = () => ({
  id:'archive',date:'2026年2月',score:100, generatedBy:'llm',
  disease:'乳腺癌', need:'乳腺癌术后，想复核治疗方案。',
  countries:[{name:'China',fee:'CNY 1'},{name:'United States',fee:'USD 2'}],
  hospitals:[{name:'北京大学肿瘤医院',city:'北京',department:'乳腺外科',reason:'费用待核实'}],
  concerns:[], treatment:'与前面的费用有重叠，不要相加。', subtitle:'旧说明',
  plan:{direction:'评估',totalCost:'CNY 900,000',breakdown:[
    {item:'资料复核',cost:'￥1,500（~$208）'}, {item:'自选项目',cost:'US$300'}]},
}) as unknown as GeneratedReport

test('flat records run through current care guidance without reusing rankings, claims, totals or other markets',()=>{
  const source=flat(),original=structuredClone(source)
  const lookup=lookupArchive(source,'zh') as GeneratedReport
  assert.deepEqual(source,original)
  assert.notEqual(lookup,source)
  assert.equal(lookup.score,null)
  assert.equal(lookup.aning.world.routes.every(r=>!r.local && !r.usd),true)
  assert.deepEqual(total(lookup.aning.budget.medical),[2700,8300])
  const shown=freeView(source,'zh') as GeneratedReport
  assert.deepEqual(source,original)
  assert.equal(shown.aning.budget.guide?.faq.length,7)
  assert.equal(shown.aning.budget.guide?.family.length,3)
  assert.equal(shown.aning.team.timeline.length,4)
  assert.equal(shown.aning.team.hospitals.length,1)
  assert.doesNotMatch(JSON.stringify(shown),/900,000|旧说明|不要相加|待核实|与前面的费用/)
  assert.match(shown.aning.budget.message,/术后病理/)
  importArchiveItems(lookup,'zh')
  assert.deepEqual(total(lookup.aning.budget.medical),[2700,8300])
})

test('the archive accepts a single CNY amount with a USD gloss but rejects unrelated amounts and summaries',()=>{
  const r=flat()
  r.disease=''
  const fields=['￥1,500（~$208）','CNY 3,000–4,000 (approx. $430–570)','USD 999','CNY 900 + 100',
    '9–150','CNY 8,000-200','¥0','¥1,00','¥12,000/次','￥400（另加$17）']
  r.plan.breakdown=fields.map((cost,i)=>({item:'Service '+i,cost}))
  importArchiveItems(r)
  assert.deepEqual(r.aning.budget.medical.map(r=>r.cny),[[1500,1500],[3000,4000],...Array(8).fill(null)])
  assert.equal(total(r.aning.budget.medical),null)
})

test('the English view localises historical captions and retains uncertainty about an incomplete diagnosis',()=>{
  const r=flat()
  r.need='Breast cancer second opinion after surgery'
  const result=freeView(r,'en') as GeneratedReport
  assert.equal(r.date,'2026年2月')
  assert.equal(result.date,'2026-02')
  const {budget,team,world}=result.aning
  assert.doesNotMatch(JSON.stringify([result.disease,budget.message,budget.guide,team,world]),/\p{Script=Han}/u)
  assert.match(budget.message,/pathology/i)
  assert.equal(archiveCaption('Newly diagnosed acute my','en','acute myeloid leukemia'),'Acute myeloid leukemia')
  for(const text of ['','My relative has AML','Rule out AML'])assert.doesNotMatch(archiveCaption('newly diagnosed acute my','en',text),/myeloid/i)
  assert.doesNotMatch(archiveCaption('牙科：半口缺牙（修复方式还','zh'),/（/)
  assert.match(archiveCaption('乳腺癌','zh','乳房有个肿块'),/^症状评估/)
})

test('a request for options does not imply a named clinic, city or visit channel',()=>{
  for(const q of ['希望了解治疗可行性、医院医生、费用','去中国，了解医院、疗程和复查安排','推荐医院和费用','Which hospitals can I contact?'])
    assert.equal(specifiesSite(q),false,q)
  for(const q of ['上海，推荐医院','指定医院','只考虑广州的医院','去某某肿瘤医院、问费用','北京协和医院医生','Ruijin Hospital','recommend hospitals in Chengdu'])
    assert.equal(specifiesSite(q),true,q)
})

test('specialist questions follow the concern and do not infer a procedure from an organ name',()=>{
  assert.match(consultationQuestion('乳腺癌','术后想听第二意见','zh')!,/术后病理/)
  assert.doesNotMatch(consultationQuestion('乳腺癌','还没做手术，想问术后多久复查','zh')!,/术后病理/)
  assert.match(consultationQuestion('Lymphoma','Can a transplant be assessed?','en')!,/transplant/)
  assert.match(consultationQuestion('Gastric cancer','Would surgery be an option?','en')!,/surgery/)
  assert.match(consultationQuestion('健康体检','想复用去年的资料','zh')!,/补查/)
  assert.equal(consultationQuestion('眼科','想验光','zh'),undefined)
})

const empty=(disease:string,standard:string,names:string[])=>({
  budget:{disease,standard,standardNote:'自费评估',alternative:'',alternativeCny:null,
    medical:names.map(item=>({item,cny:null,note:''})),extras:[],living:[]},
  world:{routes:[{country:'中国',method:standard,local:[100,200],usd:[15,30]}]},
  pricing:{flags:['no_matched_episode_quotes']},
}) as unknown as GeneratedReport['aning']

const surgery=()=>empty('胰头癌','胰十二指肠切除术',['术前CT','术后病理','胰十二指肠切除术','麻醉','术后住院','复查'])
const enquiry='胰头癌手术，想了解医院、费用和住院时间'
test('a complete self-pay example replaces an empty episode as one unit, once, with no inherited comparison',()=>{
  const a=surgery()
  restoreEmptyEstimate(a,'zh',enquiry)
  assert.deepEqual(total(a.budget.medical),[116500,258000])
  assert.equal(a.budget.medical.length,7)
  assert.equal(a.world.routes[0].local,null)
  assert.equal(a.pricing?.budgetBasis?.kind,'self-pay')
  const after=structuredClone(a)
  restoreEmptyEstimate(a,'zh',enquiry)
  assert.deepEqual(a,after)
})
test('never substitute an ordinary surgery scenario on a different scope or over an existing charge',()=>{
  for(const context of ['深圳','指定医院','仅咨询费用','在国际部','拒绝手术','已有肝转移','要求腹腔镜','希望做机器人手术','已有手术后复查记录']){
    const a=surgery()
    restoreEmptyEstimate(a,'zh',enquiry+'，'+context)
    assert.equal(total(a.budget.medical),null,context)
  }
  for(const change of ['named','narrower','priced','alternative','conditional','other language']){
    const a=surgery(),b=a.budget
    if(change==='named')b.standardNote='华南某医院收费'
    if(change==='narrower')b.medical.pop()
    if(change==='priced')b.medical[0].cny=[200,500]
    if(change==='alternative')b.alternativeCny=[70,90]
    if(change==='conditional')b.medical[0].billing='conditional'
    const before=structuredClone(a)
    restoreEmptyEstimate(a,change==='other language'?'en':'zh',enquiry)
    assert.deepEqual(a,before,change)
  }
})

test('a negative finding cannot mask a separate positive finding or a new question',()=>{
  for(const finding of ['无远处转移','未见淋巴结及远处转移','PET-CT没有明确肝转移证据']){
    const a=surgery()
    a.budget.medical[3].billing='bundlable'
    restoreEmptyEstimate(a,'zh',finding+'。'+enquiry)
    assert.deepEqual(total(a.budget.medical),[116500,258000])
    assert(a.budget.medical.every(r=>r.billing==='separate'))
    for(const change of ['本次又发现肺转移','不排除远处转移','分期为Ⅳ期','T3N2M1']){
      const x=surgery()
      restoreEmptyEstimate(x,'zh',finding+'，'+change+'。'+enquiry)
      assert.equal(total(x.budget.medical),null,change)
    }
  }
})

test('the IMRT example requires a full supported course and never substitutes for combined treatment',()=>{
  const npc=()=>empty('鼻咽癌','初次调强放疗',['病理','头颈MRI','EBV DNA','放疗定位','计划设计','IMRT照射','营养支持'])
  for(const q of ['鼻咽癌放疗','鼻咽癌放疗后复发','鼻咽癌，要放疗联合化疗','鼻咽癌放疗30次照射']){
    const a=npc()
    restoreEmptyEstimate(a,'zh',q)
    assert.deepEqual(total(a.budget.medical),q==='鼻咽癌放疗'?[55600,117400]:null,q)
  }
})
test('an initial work-up is never presented as the price of an unspecified drug regimen',()=>{
  const a=empty('鼻咽癌','化疗联合免疫治疗',['病理会诊','头颈MRI','EBV DNA','化疗联合免疫药物'])
  restoreEmptyEstimate(a,'zh','鼻咽癌化疗联合免疫治疗，了解医院、费用和周期')
  assert.deepEqual(total(a.budget.medical),[3200,8500])
  assert.doesNotMatch(a.budget.standard,/化疗|用药|免疫/)
  assert.match(a.budget.standardNote,/三项/)
  assert.equal(a.budget.alternativeCny,null)
  assert.equal(a.budget.schedule?.dailyLiving,true)
})

function course():Episode {
  return {standard:'新辅助治疗后手术',standardNote:'按国际门诊自费估算，包含新辅助用药、手术；不含并发症处理。',
    medical:['病理会诊','分期影像','术后病理','新辅助用药'].map((item,i)=>({item,note:'',cny:i<3?[100,200]:null})),
    alternative:'同步放化疗',alternativeCny:null,alternativeNote:'由专科评估',costAdvice:'',extras:[]}
}
test('the assessment is a distinct decision with priced, separate, pre-treatment services only',()=>{
  const b=course()
  assert.equal(reconcileStages(b,'zh',undefined,'需要先评估吗'),true)
  assert.deepEqual(b.alternativeCny,[200,400])
  assert.match(b.standardNote,/小计不含新辅助用药/)
  assert.match(b.standardNote,/并发症/)
  assert.doesNotMatch(b.standardNote,/包含新辅助用药/)
  assert.doesNotMatch(b.alternativeNote,/术后病理/)
  assert.equal(total(b.medical),null)
  const before=structuredClone(b)
  reconcileStages(b,'zh',undefined,'需要先评估吗')
  assert.deepEqual(b,before)
  for(const condition of ['included','conditional','bundlable','package','one item','explicit','priced'] as const){
    const b=course()
    if(condition==='one item') b.medical.shift()
    else if(condition==='package') b.medical[1].note='套餐内'
    else if(condition==='priced')b.alternativeCny=[1000,2000]
    else if(condition!=='explicit')b.medical[1].billing=condition
    const price=b.alternativeCny
    reconcileStages(b,'zh',undefined,condition==='explicit'?'也想了解同步放化疗':'来华评估')
    assert.equal(b.alternative,'同步放化疗',condition)
    assert.deepEqual(b.alternativeCny,price)
    assert.match(b.standardNote,/小计不含新辅助用药/)
  }
})
