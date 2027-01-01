import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from './aningBudget.js'
import { importArchiveItems, lookupArchive } from './archiveInput.js'
import { archiveCaption } from './archiveLocale.js'
import { specifiesSite } from './archiveStage.js'
import { restoreEpisode } from './archiveEstimates.js'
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
  restoreEpisode(a,'zh',enquiry)
  assert.deepEqual(total(a.budget.medical),[115000,162000])
  assert.equal(a.budget.medical.length,1)
  assert.equal(a.pricing?.budgetBasis?.basis,'inpatient-iqr')
  assert.equal(a.pricing?.budgetBasis?.sample,432)
  assert.equal(a.pricing?.budgetBasis?.median,135400)
  assert.match(a.budget.standardNote,/2021–2025/)
  assert.equal(a.world.routes[0].local,null)
  assert.equal(a.pricing?.budgetBasis?.kind,'self-pay')
  const after=structuredClone(a)
  restoreEpisode(a,'zh',enquiry)
  assert.deepEqual(a,after)
})
test('never substitute an ordinary surgery scenario on a different scope or over an existing charge',()=>{
  for(const context of ['深圳','指定医院','仅咨询费用','在国际部','拒绝手术','已有肝转移','要求腹腔镜','希望做机器人手术','已有手术后复查记录']){
    const a=surgery()
    restoreEpisode(a,'zh',enquiry+'，'+context)
    assert.equal(total(a.budget.medical),null,context)
  }
  for(const change of ['named','narrower','priced','alternative','conditional','other language']){
    const a=surgery(),b=a.budget
    if(change==='named')b.standardNote='华南某医院收费'
    if(change==='narrower')b.medical=b.medical.filter(x=>x.item!=='术后住院')
    if(change==='priced')b.medical[0].cny=[200,500]
    if(change==='alternative')b.alternativeCny=[70,90]
    if(change==='conditional')b.medical[0].billing='conditional'
    const before=structuredClone(a)
    restoreEpisode(a,change==='other language'?'en':'zh',enquiry)
    assert.deepEqual(a,before,change)
  }
})

test('a negative finding cannot mask a separate positive finding or a new question',()=>{
  for(const finding of ['无远处转移','未见淋巴结及远处转移','PET-CT没有明确肝转移证据']){
    const a=surgery()
    a.budget.medical[3].billing='bundlable'
    restoreEpisode(a,'zh',finding+'。'+enquiry)
    assert.deepEqual(total(a.budget.medical),[115000,162000])
    assert(a.budget.medical.every(r=>r.billing==='separate'))
    for(const change of ['本次又发现肺转移','不排除远处转移','分期为Ⅳ期','T3N2M1']){
      const x=surgery()
      restoreEpisode(x,'zh',finding+'，'+change+'。'+enquiry)
      assert.equal(total(x.budget.medical),null,change)
    }
  }
})

test('the IMRT example requires a full supported course and never substitutes for combined treatment',()=>{
  const npc=()=>empty('鼻咽癌','初次调强放疗',['病理','头颈MRI','EBV DNA','放疗定位','计划设计','IMRT照射','营养支持'])
  for(const q of ['鼻咽癌放疗','鼻咽癌放疗后复发','鼻咽癌，要放疗联合化疗','鼻咽癌放疗30次照射']){
    const a=npc()
    restoreEpisode(a,'zh',q)
    assert.deepEqual(total(a.budget.medical),q==='鼻咽癌放疗'?[56944,60304]:q==='鼻咽癌放疗30次照射'?[51904,51904]:null,q)
  }
})
test('an initial work-up is never presented as the price of an unspecified drug regimen',()=>{
  const a=empty('鼻咽癌','化疗联合免疫治疗',['病理会诊','头颈MRI','EBV DNA','化疗联合免疫药物'])
  restoreEpisode(a,'zh','鼻咽癌化疗联合免疫治疗，了解医院、费用和周期')
  assert.deepEqual(total(a.budget.medical),[1160,1160])
  assert.doesNotMatch(a.budget.standard,/化疗|用药|免疫/)
  assert.match(a.budget.standardNote,/三项/)
  assert.equal(a.budget.alternativeCny,null)
  assert.equal(a.budget.schedule?.dailyLiving,true)
  assert.equal(a.budget.living.length,4)
  const prior=empty('鼻咽癌','化疗联合免疫治疗',['病理会诊','头颈MRI','EBV DNA','化疗联合免疫药物'])
  prior.budget.living=[{item:'住宿',cny:[3000,8000],note:'十天住宿合计。'}]
  restoreEpisode(prior,'zh','鼻咽癌化疗联合免疫治疗，了解医院、费用和周期')
  assert(!prior.budget.schedule?.dailyLiving)
  assert.deepEqual(prior.budget.living[0].cny,[3000,8000])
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

test('archived symptoms alone cannot establish that an operation or preoperative testing is needed',()=>{
  const r=flat()
  r.disease='乳腺癌'
  r.need='乳房有个肿块，想了解费用'
  r.plan.costBreakdown={coreMedical:{items:[{item:'术前检查与病理复核',cost:'CNY 2800',note:'乳腺术前检查'}]}} as typeof r.plan.costBreakdown
  importArchiveItems(r,'zh',{visitPurpose:'breast_cancer',chiefComplaint:r.need})
  assert.equal(r.aning.budget.standard,'专科初诊')
  assert.doesNotMatch(JSON.stringify(r.aning.budget.medical),/术前|2800/)
})

test('an old missing hospital can use a verified clinical service but never a different diagnosis, site or invalid record',async()=>{
  const {restoreReferral}=await import('./archiveInput.js')
  const {departmental}=await import('./pricing/departmentProfiles.js')
  for(const [id,condition,dept]of [['pkuUrology','prostate cancer',/urolog/i],['pkuDigestive','colorectal cancer',/gastrointestinal/i]] as const){
    const p=departmental[id]
    const ref={id,url:p.url,digest:'b'.repeat(64),summary:p.zh,summaryEn:p.en,checkedAt:new Date().toISOString()}
    const request='Diagnosed with '+condition
    const r=flat()
    r.hospitals=[]
    importArchiveItems(r,'en')
    r.aning.team.hospitals=[]
    const before=JSON.stringify(r.aning.budget)
    for(const alt of [request+' at Ruijin Hospital','My father had '+condition,'No history of '+condition,'Suspected '+condition,'Confirmed breast cancer']){
      restoreReferral(r,'en',[ref],alt)
      assert.equal(r.aning.team.hospitals.length,0,alt)
    }
    restoreReferral(r,'en',[{...ref,checkedAt:'invalid'}],request)
    assert.equal(r.aning.team.hospitals.length,0)
    restoreReferral(r,'en',[{...ref,checkedAt:'2020-11-05'}],request)
    assert.equal(r.aning.team.hospitals.length,1)
    assert.match(r.aning.team.hospitals[0].doctors[0].department,dept)
    assert.equal(JSON.stringify(r.aning.budget),before)
  }
})

test('invalid archived example lines are not pricing evidence and a structured treatment cannot become a single visit',async()=>{
  const {assessmentRequest}=await import('./archiveAssessment.js')
  const patient=flat()
  importArchiveItems(patient,'zh',{chiefComplaint:patient.need})
  const b=patient.aning.budget
  const consult='专科初诊与资料复核'
  Object.assign(b,{standard:consult,medical:[{item:'初诊诊查费',cny:[1000,1500],note:'示例'}],
    standardNote:'含检查',costAdvice:'先询价',alternativeCny:null,extras:[],
    reminders:['一','二','三','资料链接'],patientReminders:['一','二','三']})
  patient.need='类风湿关节炎'
  patient.aning.pricing=undefined
  assert.equal(assessmentRequest(patient)?.listing,'imsRheumatology')
  assert.equal(assessmentRequest(patient,{chiefComplaint:'请按指定医院提供就诊价格'}),undefined)
  assert.equal(assessmentRequest(patient,{hasRecords:true}),undefined)
  b.medical[0].note='按一个门诊号估算，含病历记录和查体。'
  assert.equal(assessmentRequest(patient),undefined)
  for(const version of [4,5]){
    Object.assign(b,{standard:'胰十二指肠切除术',scoreBasis:{version,status:'scored'},
      medical:[{item:'胰十二指肠切除术',note:'含手术、麻醉及住院',cny:[1,2]}]})
    assert.equal(assessmentRequest(patient,{chiefComplaint:'咨询评估'}),undefined)
  }
})

test('matching initial self-pay episodes have the same coverage and figures in English',()=>{
  const operation=()=>empty('Pancreatic cancer','Open Whipple procedure',['Contrast CT','Surgical pathology','Whipple procedure','Anaesthesia','Inpatient stay','Follow-up'])
  const primary=operation()
  restoreEpisode(primary,'en','Pancreatic cancer. Interested in the cost of an open Whipple procedure.')
  assert.deepEqual(total(primary.budget.medical),[115000,162000])
  assert.doesNotMatch(JSON.stringify(primary.budget.medical),/\p{Script=Han}/u)
  assert.match(primary.budget.standardNote,/chemotherapy after surgery/)
  assert.match(primary.budget.medical[0].note,/Middle half/i)
  for(const qualifier of ['at Shanghai Cancer Hospital','in a private clinic','after surgery','for recurrent disease','with liver metastases','using the robotic approach']) {
    const named=operation()
    restoreEpisode(named,'en','Pancreatic cancer. Whipple procedure '+qualifier)
    assert.equal(total(named.budget.medical),null,qualifier)
  }
  const npc=empty('Nasopharyngeal carcinoma','Conventional IMRT',[
    'Pathology review','Head and neck MRI','EBV DNA','Simulation','IMRT planning','IMRT delivery','Support'
  ])
  restoreEpisode(npc,'en','Nasopharyngeal carcinoma. Cost of a first course of IMRT.')
  assert.deepEqual(total(npc.budget.medical),[56944,60304])
  assert.doesNotMatch(JSON.stringify(npc.budget.medical),/\p{Script=Han}/u)
  const workup=empty('Nasopharyngeal carcinoma','Chemotherapy and immunotherapy',[
    'Pathology review','Head and neck MRI','EBV DNA','Chemotherapy and immunotherapy medicines and drugs'
  ])
  restoreEpisode(workup,'en','Nasopharyngeal cancer. I am considering chemotherapy and immunotherapy.')
  assert.deepEqual(total(workup.budget.medical),[1160,1160])
  assert.doesNotMatch(workup.budget.standard,/chemotherapy|immunotherapy/i)
  assert.match(workup.budget.standardNote,/three initial tests/)
  assert.equal(workup.budget.alternativeCny,null)
})

test('an adult budget example cannot overwrite a child’s request, a specified dose or a different clinic', () => {
  for (const text of ['16岁，', '儿童患者，', '']) {
    const data = surgery()
    restoreEpisode(data,'zh',text+enquiry,text ? null : new Date().toISOString().slice(0,10))
    assert.equal(total(data.budget.medical), null, text)
  }
  for (const [lang, label, items, request] of [
    ['zh','鼻咽癌常规调强放疗',['病理','头颈MRI','EBV DNA','放疗定位','计划','照射','营养支持'],'鼻咽癌，想来华做放疗'],
    ['en','Nasopharyngeal cancer IMRT',['Pathology','Head and neck MRI','EBV DNA','Simulation','Planning','IMRT delivery','Support'],'Nasopharyngeal cancer. Seeking IMRT.'],
  ] as const) {
    const make=()=>empty(label,label,[...items])
    for(const conflict of ['dose','explicit','course','site','paid']) {
      const a=make()
      if(conflict==='dose')a.budget.medical[5].note='50 Gy'
      if(conflict==='explicit')a.budget.standardNote=lang==='zh'?'照射20次':'20 fractions'
      if(conflict==='course')a.budget.imrtSessions=20
      if(conflict==='site')a.budget.medical[3].note=lang==='zh'?'仅国际病房':'For the international ward'
      if(conflict==='paid')a.budget.medical[0].cny=[410,430]
      const original=structuredClone(a)
      restoreEpisode(a,lang,request)
      assert.deepEqual(a,original,lang+' '+conflict)
    }
    const candidate=make()
    restoreEpisode(candidate,lang,request)
    assert.deepEqual(total(candidate.budget.medical),[56944,60304])
  }
})

test('a historic illustration is not an actual charge and cannot erase another amount or unsupported scope',()=>{
  const create=()=>{
    const a=empty('鼻咽癌','含北京照射封顶示例 · 常规IMRT完整疗程',['病理复核','分期影像','化验EBV','定位计划','IMRT照射','必要支持'])
    a.budget.standardNote='仅基础照射按北京公示标准示例计算，其他项目为估算；不代表医院报价或治疗建议。公立三级普通部自费。'
    const m=a.budget.medical
    m[1].note='含头颈MRI等'
    m[2].note='含血检和EBV DNA'
    m[4].cny=[45600,45600]
    m[4].note='常规分割计价示例。仅演示达到计费上限时的费用。不代表实际账单。'
    return a
  }
  const q='确诊鼻咽癌，未治疗，想了解来华治疗选择。'
  const a=create(), original=a.budget
  restoreEpisode(a,'zh',q)
  assert.equal(a.budget,original)
  assert.deepEqual(total(a.budget.medical),[56944,60304])
  for(const change of ['真实收费','一项已确认','剂量冲突','排除检查','个体渠道']){
    const x=create()
    if(change==='真实收费')x.budget.medical[4].note='实际收费，现有发票。'
    if(change==='一项已确认')x.budget.medical[0].cny=[1020,1020]
    if(change==='剂量冲突')x.budget.imrtSessions=15
    if(change==='排除检查')x.budget.medical[1].note='不含头颈MRI'
    const before=structuredClone(x)
    restoreEpisode(x,'zh',q+(change==='个体渠道'?'希望走国际部门诊。':''))
    assert.deepEqual(x,before,change)
  }
})
