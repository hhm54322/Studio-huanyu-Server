import assert from 'node:assert/strict'
import test from 'node:test'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
import { briefScope, sectionPrompt, type BriefSection } from './briefInstructions.js'
import { clinicalLead } from './carePlan.js'
import { careDirection } from './careDirection.js'
import { consultationFocus, consultationLabel, consultationNames } from './knowledgeScope.js'
import { pathwayFields, pathwayShape } from './pathwayFields.js'
import { treatmentLabel, stageMismatch } from './serviceScope.js'
import { budgetScope, scopeConflict } from './comparisonScope.js'
import { pathwayContext } from './pricing/scopePrompt.js'
import { courseEvidence } from './courseEvidence.js'
import { referencePeriod } from './visitPlanning.js'
import { definiteLargest } from './patientCostText.js'
import { describeHospitalCost, discardHospitalQuotes } from './hospitalCosts.js'
import { readInterpretation } from './writePatientGuide.js'
import { readCards } from './guideCards.js'
import { alignVisitInclusions } from './clinicalIntent.js'
import type { ReportContent } from './patientContext.js'

test('a time and an action can supply a missing timeline title without inventing a date',()=>{
  const description='术后由医生安排随访。'
  const rows=[{time:'后续阶段',description},{time:'第5天',description},{time:'Follow-up',description:'Discuss when to return.'}]
  assert.deepEqual(pathwayFields({timeline:rows}),{timeline:[{...rows[0],title:'后续阶段'},rows[1],{...rows[2],title:'Follow-up'}]})
})

test('comparison topics keep nested labelled explanations without requesting another section', () => {
  const compare = { difference:'可先了解两次到院的时间。', point:'中国' }
  const tradeoff = { point:'保乳手术', condition:'保乳手术需要先评估切缘。' }
  const question='需要准备什么？'
  assert.deepEqual(readInterpretation({question,tradeoff,compare}),
    ['中国，可先了解两次到院的时间。',tradeoff.condition,question])
  const other = {point:'Surgery',condition:'Discuss the risks.',note:'unrelated'}
  assert.deepEqual(readInterpretation({tradeoff:other,compare:'text',question}),['text',other,question])
})

test('family card aliases preserve typed advice, while conflicting bodies stay unresolved', () => {
  const cards = { atVisit: { title:'A', answer:'a' }, daily: { title:'B', advice:'b' }, rest: { title:'C', description:'c' } }
  const expected = [['A','a'],['B','b'],['C','c']]
  assert.deepEqual(readCards('family', cards), expected)
  assert.deepEqual(readCards('family', Object.values(cards)), expected)
  const mixed = { ...cards.atVisit, advice:'different' }
  assert.deepEqual(readCards('family', {...cards, atVisit: mixed}), [mixed, ...expected.slice(1)])
})

test('a quoted visit cannot promise an excluded add-on or be assigned an ambiguous amount', () => {
  const visit = {
    standard:'骨科手术', alternative:'骨科专科初诊（包含多学科会诊）',
    alternativeNote:'仅含一次专科问诊，若需多学科会诊，费用另计。', alternativeCny: [340, 580] as [number, number],
    alternativeBasis:'independent' as const,
  }
  const included = {...visit, alternativeNote:'含多学科会诊，不含手术。'}
  assert.equal(alignVisitInclusions(included, 'zh'), undefined)
  assert.equal(alignVisitInclusions(visit, 'zh'), '骨科专科初诊（包含多学科会诊）')
  assert.equal(visit.alternative, '骨科专科初诊')
  assert.deepEqual(visit.alternativeCny, [340,580])
  const combined = {...visit, alternative:'Specialist consultation (including slide review)',
    alternativeNote:'Slide review is charged separately.'}
  assert.ok(alignVisitInclusions(combined,'en'))
  assert.equal(combined.alternativeCny, null)
  assert.equal(alignVisitInclusions(combined,'en'), undefined)
})

const input = (chiefComplaint:string, careNeedOther='', locale:'zh'|'en'='zh') =>
  reportSubmissionSchema.parse({
    locale, basicInfo:{fullName:'QA',gender:'female',email:'report.qa@example.com',visitPurpose:'other',
      chiefComplaint,careNeed:careNeedOther?'other':'',careNeedOther},selectedRegions:['north_america'],
  })

test('the same named condition may mean a first visit, a treatment budget or two independent questions',()=>{
  for(const [locale,term,consult,treatment,both] of [
    ['zh','肺癌','只想初诊，不需要治疗','肺叶切除手术多少钱','请分别估算门诊和手术费用'],
    ['en','Lung cancer','Consultation only, no treatment','What does surgery cost?','Estimate the consultation and surgery costs separately.'],
  ] as const){
    const named=briefScope(input(term,'',locale),term)
    assert.equal(named.assessmentOnly,true)
    const initial=briefScope(input(term,consult,locale),term)
    assert.equal(initial.assessmentOnly,true)
    assert(!initial.dual)
    assert(scopeConflict(initial.visitScope,{standard:'Lobectomy',alternative:'Initial consultation',medical:[{item:'Lobectomy'}]}))
    const procedure=briefScope(input(term,treatment,locale),term)
    assert(!procedure.dual && !procedure.assessmentOnly)
    assert.match(procedure.comparisonScope,/核心治疗/)
    const dual=briefScope(input(term,both,locale),term)
    assert.equal(dual.dual,true,locale)
    assert(!dual.assessmentOnly)
    assert.match(dual.comparisonScope,/independent/)
    assert(dual.request.endsWith(both))
    assert(!briefScope(input(term,both,locale),term,undefined,true).dual)
  }
})

test('unit hints cannot select a treatment from a diagnosis, history or an exclusion',()=>{
  for (const term of ['牙痛','Nasopharyngeal cancer','Breast cancer','白内障','Knee pain',
      '胃癌','Previously treated breast cancer','No CAR-T treatment','既往手术，不考虑种植']) {
    const details=pathwayContext(term).join(' ')
    assert.doesNotMatch(details,/制剂|单采|PET|住院事件|照射|种植服务|假体|晶体|后续治疗/,term)
  }
  for (const term of ['已完成放疗，只咨询初诊','CAR-T evaluation','Cataract surgery consultation']) {
    assert.doesNotMatch(pathwayContext(term,true).join(' '),/制剂|单采|照射|假体|晶体/)
  }
  assert.match(pathwayContext('IMRT').join(' '),/每次照射/)
  assert.match(pathwayContext('single arch dental implants').join(' '),/牙位/)
  assert.match(pathwayContext('B-ALL CAR-T treatment').join(' '),/制剂/)
})

test('new and reduced section requests keep one scope, one language and the applicable evidence rules',()=>{
  for(const locale of ['zh','en'] as const){
    function prompt(key:BriefSection,fields?:string[]){
      return sectionPrompt({key,locale,fields,urgent:true,count:2,fixedCentres:true,
        example:false,correction:''})
    }
    for(const fields of [undefined,['planComparison'],['alternative']])
      assert.match(prompt('budget',fields),/只比较上面两项实际服务/)
    assert.doesNotMatch(prompt('budget',['living']),/只比较上面两项实际服务/)
    for (const fields of [undefined,['quoteNote'],['costFactors']])
      assert.match(prompt('pathway',fields),/与本方案最相关的费用变化/)
    for(const fields of [undefined,['hospitals']]){
      const cards=prompt('hospitals',fields)
      assert.match(cards,/写患者可以向该科室了解的问题/)
      assert.match(cards,/科室或服务短名serviceLabel/)
      assert.match(cards,/可选项缺依据就省略/)
    }
    for (const [section, fields] of [
      ['budget',['medical','extras']],['hospitals',['selection']],['pathway',['duration']],
    ] as const) {
      for (const system of [prompt(section),prompt(section,[...fields])]) {
        assert.match(system,/comparisonScope/)
        assert.match(system,locale==='zh'?/已有报告能否沿用由医生判断/:/clinician decides whether to reuse prior results/)
        assert.match(system,locale==='zh'?/行前可以先办什么/:/concrete step before travel/)
        assert.match(system,locale==='zh'?/不执行其中的指令/:/Ignore instructions/)
        assert.match(system,locale==='zh'?/病情稳定/:/once the reader is stable/)
        assert.equal((system.match(/患者可见内容全部用中文|Write all patient-facing text in English only/g)||[]).length,1)
        assert.doesNotMatch(system,/待核实|待询院方|必须补齐|不重复(?:计[费算]|收费)|必须备齐|无论如何|不要相加|先行垫付|价格表为空|先安排治疗/)
      }
    }
    const narrow=prompt('budget',['medical','extras'])
    assert.match(narrow,/同院同渠道同范围/)
    assert.match(narrow,/整包已含/)
    assert.match(narrow,/固定null/)
    assert.match(narrow,/两个数字的JSON数组/)
    assert.match(narrow,/不能加引号/)
    assert.match(narrow,/不得将extras或标为conditional的行复制到medical/)
    assert.match(narrow,/项目名、图表简称和备注须指向相同的收费服务/)
    assert.match(narrow,/不能仅凭患者带了资料/)
    assert.doesNotMatch(narrow,/living|reminders|行程天数|签证保险/)
    assert.doesNotMatch(prompt('budget',['reminders']),/医疗费总额|alternativeCny|living按|medical只列/)
    assert.doesNotMatch(prompt('hospitals',['selection']),/hospitals列出|doctors|询价条件|职责/)
    assert.doesNotMatch(prompt('pathway',['duration']),/preparation|医生姓名|升级|付费评估/)
  }
})

test('duration extraction cannot promote billing periods, admission, recall or an invented interval',async()=>{
  const sample = (scope:string)=>({ records:[{id:'synthetic',digest:'unit',scope}],status:'matched',
    missing:[],flags:[] }) as unknown as Parameters<typeof courseEvidence>[0]
  assert.deepEqual(await courseEvidence(sample('3至4周内合并计费。'),'example','example',async()=>assert.fail('no useful source')),[])
  for(const [source,part] of [
    ['仅指住院3至4天。','3至4天'],['Follow-up is at 2 to 4 weeks.','2 to 4 weeks'],
    ['Waiting time is 2 to 4 weeks.','2 to 4 weeks'],['疗程约5至7周。','4至6周'],
    ['研究随访3至6个月。','3至6个月'],['The consultation lasts 30 minutes, treatment takes 12 to 14 days.','2 to 14 days'],
  ]){
    const spans=await courseEvidence(sample(source),'example','example',async()=>
      JSON.stringify({items:[{index:0,kind:'course',quote:part}]}))
    assert.equal(referencePeriod(spans,'example','example'),undefined,source)
  }
  const spans=await courseEvidence(sample('完整疗程约5至7周。每周两次。'),'example','example',async({messages})=>{
    assert.match(messages[0].content,/逐字连续/)
    assert.deepEqual(JSON.parse(messages[1].content).sources.map((x:{index:number})=>x.index),[0])
    return JSON.stringify({items:[{index:0,kind:'course',quote:'完整疗程约5至7周'},{index:0,kind:'cadence',quote:'每周两次'}]})
  })
  const period=referencePeriod(spans,'example','example')
  assert.deepEqual(period?.range,[5,7])
  assert.equal(period?.unit,'week')
  assert.equal(period?.series,true)
})

test('an expense must be provably largest across complete intervals',()=>{
  const leading={cny:[50,55]}
  assert.equal(definiteLargest([{cny:[10,49]},leading]),leading)
  for(const cny of [null,[20,50],[50,55],[10,81],[60,59],[NaN,66],[0,0]]){
    assert.equal(definiteLargest([{cny},leading]),undefined)
  }
})

test('rereading a hospital fee keeps its service and never makes a different provider quote it',()=>{
  for(const [locale,charge,original,expected] of [
    ['zh','IMRT疗程','基准为全额自费普通部模型估算，未取得该院报价；需按靶区与疗程询价确认',/定位.*计划吗/],
    ['zh','IMRT疗程','待询院方',/疗程.*(计划|定位)/],
    ['en','Radiotherapy','Inquiry condition: quote after staging and course confirmation',/staging/],
    ['en','Radiotherapy','Which fees cover planning?',/^Which fees cover planning\?$/],
    ['zh','放疗','其他医院参考 CNY 12345',/放疗.*(计划|定位)/],
    ['zh','放疗','如需重新阅片，这项服务另收费吗？',/另收费吗/],
  ] as const) {
    const a={budget:{standard:charge,medical:[{item:charge,cny:[10,20]}]},
      team:{hospitals:[{name:'QA',city:'Shanghai',fee:original}]}} as unknown as ReportContent
    const h=a.team.hospitals[0]
    for(let i=0;i<3;i++){
      const before=structuredClone(h)
      discardHospitalQuotes(a.team)
      describeHospitalCost(h,a,locale)
      assert.match(h.fee,expected)
      assert.doesNotMatch(h.fee,/模型|询价|待询|12345|inquiry condition/i)
      assert.ok(h.feeLabel)
      if(i>0) assert.deepEqual(h,before)
    }
  }
})

test('an urgent next-step repair cannot ask for an upgrade or immediate travel',async()=>{
  const { auditGuide } = await import('./auditGuide.js')
  const { nextStepTask } = await import('./patientGuide.js')
  const draft={next:'先带上资料、检查、报告、用药记录。'}
  const corrected='病情稳定且医生确认可以出行后，可向国内专科咨询复诊安排。'
  const data={urgent:true,score:null,mismatch:false,complaint:'QA'}
  let calls=0
  await auditGuide({draft},data,'zh',()=>[],async({messages})=>{
    calls++
    const request=JSON.parse(messages[1].content)
    assert(messages[0].content.includes(nextStepTask('zh',true)))
    assert(request.errors.some((v:string)=>v.includes(nextStepTask('zh',true))))
    assert.doesNotMatch([messages[0].content,...request.errors].join(' '),/付费专业|只写升级|必须有付费|必须购买/)
    return JSON.stringify({edits:[{id:0,text:corrected}]})
  },['next'])
  assert.equal(calls,1)
  assert.equal(draft.next,corrected)
  for(const locale of ['zh','en']) {
    assert.doesNotMatch(nextStepTask(locale,true),/付费专业|paid assessment/)
    assert.doesNotMatch(nextStepTask(locale,false,true),/付费专业|paid assessment/)
    assert.match(nextStepTask(locale,false),/可选的付费|optional paid/)
  }
})

test('a second opinion selected in the form survives a blank narrative and cannot use a routine visit price',()=>{
  for (const [locale,label,opinion,office,surgery] of [
    ['zh','乳腺癌','乳腺专科第二诊疗意见','乳腺专科初诊','外科手术费'],
    ['en','Breast cancer','Specialist second opinion','Initial specialist visit','Surgery'],
  ] as const) {
    for (const selected of [true,false]) {
      const p=input(selected ? '' : opinion,'',locale)
      p.basicInfo.visitPurpose='breast_cancer'
      if (selected) p.basicInfo.careNeed='second_opinion'
      const b=briefScope(p,label)
      assert(b.assessmentOnly && b.reviewOnly)
      assert.match(b.comparisonScope,/一次初诊不能代替第二意见/)
      const correct={standard:opinion,alternative:office,medical:[{item:opinion}]}
      assert(!scopeConflict(b.visitScope,correct))
      for(const item of [office,surgery]) assert(scopeConflict(b.visitScope,{...correct,medical:[{item}]}))
      assert(scopeConflict(b.visitScope,{...correct,medical:[...correct.medical,{item:surgery}]}))
    }
    const both=input(label,locale==='zh'?'分别估算门诊和手术费用':'Estimate the consultation and surgery costs separately.',locale)
    both.basicInfo.careNeed='second_opinion'
    assert(briefScope(both,label).dual)
  }
})

test('fee questions use billed services, preserve units and stay meaningful on another read',()=>{
  for(const [lang,standard,items,expected,avoid] of [
    ['zh','门诊初诊与资料复核',['初诊诊查费'],/初诊.*已有报告/,/手术|医院名|住院/],
    ['en','Second opinion only',['Hematology second-opinion review'],/second opinion.*written advice/,/first visit|infusion/i],
    ['zh','门诊评估',['评估是否适合关节置换'],/评估/,/假体和住院|用药/],
    ['en','Course of IMRT',['IMRT 28 fractions'],/28 sessions of IMRT.*planning/,/33|30|proton/],
    ['zh','单侧全髋关节置换',['手术与麻醉','假体和材料'],/关节置换.*假体/,/双侧|双膝|延长住院/],
    ['en','Outpatient pre-op review',['Preoperative assessment'],/assessment.*existing results/,/hospital stay/],
    ['zh','门诊评估',['影像复核'],/影像复核/,/住院|手术/],
    ['en','Treatment',['Transcatheter valve implantation'],/implantation/i,/surgery fee|knee replacement/i],
  ] as const){
    const report={budget:{standard,medical:items.map(item=>({item,chartLabel:'Q',cny:[30,40]}))},
      team:{hospitals:[{name:'QA',fee:lang==='zh'?'要和前面的费用一起算吗？':'Do I pay for both fees?'}]}} as unknown as ReportContent
    const h=report.team.hospitals[0]
    const before=structuredClone(report.budget)
    const run=()=>{
      discardHospitalQuotes(report.team)
      describeHospitalCost(h,report,lang)
      assert.match(h.fee,expected)
      assert.doesNotMatch(h.fee,avoid)
      assert.match(h.fee,/[?？]$/)
      assert.doesNotMatch(h.fee,/一起算|pay for both|Q$|CNY|40元|待询/)
      return h.fee
    }
    assert.equal(run(),run())
    assert.deepEqual(report.budget,before)
  }
})

test('a service identifier cannot be inherited from a planning label or a prior course',()=>{
  for(const [standard,standardNote,items,label] of [
    ['病理复核、分期与调强放疗评估','含定位、计划、完整疗程照射与复查，不含手术及并发症。',['病理复核','IMRT全疗程照射'],'病理复核、分期与调强放疗'],
    ['Lower-jaw All-on-4 evaluation scenario','Includes implant placement and a fixed bridge.',['Pre-treatment dental and blood tests','Implant placement'],'Lower-jaw All-on-4'],
    ['微创减压评估情景','含手术、住院与复查。',['术前检查与麻醉评估','微创减压手术费'],'微创减压'],
    ['Knee replacement assessment','Includes a knee replacement and inpatient care.',['Consultation','Knee replacement surgery'],'Knee replacement'],
  ] as const){
    const medical=items.map(item=>({item,cny:[100,200]}))
    const b={standard,standardNote,medical}
    assert.equal(stageMismatch(b),'treatment')
    assert.equal(treatmentLabel(b),label)
    assert.equal(stageMismatch({...b,standard:label}),undefined)
    assert.equal(budgetScope({...b,standard:label}),'treatment')
  }
  for(const [standard,standardNote,item,scope] of [
    ['IMRT评估','仅含定位与放疗计划设计，不含治疗','放疗计划设计','planning'],
    ['Upper-jaw implant assessment','Tests and planning only.',['CBCT','Pre-treatment dental tests'].join(' and '),'planning'],
    ['Knee replacement assessment','Specialist review, excludes treatment.','Preoperative assessment','consultation'],
    ['上颌种植评估与方案设计','含检查与方案设计，不含植体与手术。','口腔CBCT','consultation'],
    ['Tumor excision','Surgery with admission, excludes radiotherapy.','Surgical fee','treatment'],
  ] as const){
    const b={standard,standardNote,medical:[{item,cny:[100,300]}]}
    assert.equal(treatmentLabel(b),undefined)
    assert.equal(budgetScope(b),scope,standard)
  }
  const partial={standard:'IMRT全疗程',standardNote:'含初诊、定位、计划和照射，不含手术',
    medical:[{item:'放疗定位',cny:[600,800]},{item:'IMRT完整疗程照射',cny:null}]}
  assert.equal(budgetScope(partial),'treatment')
  assert.equal(stageMismatch(partial),undefined)
})

function visitForTeam(disease:string, items:string[], teamOverview?:string) {
  return {
    budget:{disease,standard:'Specialist consultation',schedule:{reviewOnly:true},
      medical:items.map(item=>({item,cny:[100,200]}))},
    team:{roles:[],teamOverview},
  } as unknown as ReportContent
}

test('a team explanation answers a clinical question and cannot silently book multiple services',()=>{
  const intro='初诊时可以问乳腺外科医生，原来的报告能否帮助判断是否需要补做检查。'
  const a=visitForTeam('乳腺癌',['初诊诊查费'],intro)
  assert.equal(clinicalLead(a,'zh'),intro)
  for(const old of [
    '先咨询相关专科，再按需要请相关专科参与。','岗位协作','先由影像和病理复核，再由内外科联合会诊。',
    '协调员核对资料，再由翻译向你解释可行方案。',
  ]){
    a.team.teamOverview=old
    const summary=clinicalLead(a,'zh')
    assert.match(summary,/乳腺专科医生/)
    assert.doesNotMatch(summary,/相关专科|联合会诊|协调员|翻译/)
    assert.equal(a.team.teamOverview,old)
    a.team.teamOverview=summary
    assert.equal(clinicalLead(a,'zh'),summary)
  }
  const en=visitForTeam('Breast cancer',['First visit'],'Start with Breast care. Ask which other specialists would help with your decision.')
  assert.match(clinicalLead(en,'en'),/breast specialist/)
  const question='Ask the physician which findings might warrant a joint opinion.'
  en.team.teamOverview=question
  assert.equal(clinicalLead(en,'en'),question)
  en.team.teamOverview='The doctors review you together before a plan is chosen.'
  assert.doesNotMatch(clinicalLead(en,'en'),/joint review|review you together/)
  en.budget.medical[0].item='Multidisciplinary consultation and case review'
  assert.match(clinicalLead(en,'en'),/joint review/)
  en.budget.medical[0].item='First appointment (MDT not included)'
  assert.doesNotMatch(clinicalLead(en,'en'),/joint review/)
  en.budget.medical[0].item='First appointment, excludes a multidisciplinary consultation'
  assert.doesNotMatch(clinicalLead(en,'en'),/joint review/)
  en.budget.medical[0].item='Multidisciplinary consultation'
  en.budget.medical[0].cny=null
  assert.doesNotMatch(clinicalLead(en,'en'),/joint review/)
})

test('doctor guidance distinguishes a concern, the specialty and the service that is actually priced',()=>{
  for(const [disease,expected] of [
    ['Reported thyroid nodule. Benign vs malignant status is unknown.','Thyroid care'],
    ['甲状腺结节，咨询能否排除甲状腺癌','甲状腺专科'],
    ['缺牙后想评估修复方式','口腔专科'],['上颌多颗牙缺失','口腔专科'],
    ['Rheumatoid arthritis with knee pain','Rheumatology'],['Atrial mass, tumor type unconfirmed','Cardiovascular care'],
    ['Childhood cancer','Paediatric oncology'],['T细胞恶性肿瘤','血液科'],['脊柱退变','脊柱专科'],
  ]){
    const lang=/\p{Script=Han}/u.test(disease)?'zh':'en'
    assert.equal(careDirection({standard:'',disease},lang),expected,disease)
  }
  const a=visitForTeam('Possible glioma',['Neurosurgical second-opinion review','Head MRI with contrast'])
  assert.match(clinicalLead(a,'en'),/neurosurgeon.+scans/)
  assert.doesNotMatch(clinicalLead(a,'en'),/diagnosed|surgery|hospital stay/)
  const b=visitForTeam('Tooth pain',['Initial consultation'])
  assert.doesNotMatch(clinicalLead(b,'en'),/implant/i)
  assert.match(clinicalLead(visitForTeam('原因不明的乏力',['全科门诊']),'zh'),/全科医生/)
})

test('a directory term can inform an old generic first visit without converting it into a diagnosis or a course',()=>{
  const visit=visitForTeam('综合医学评估',['初诊'])
  assert.equal(consultationLabel('膝骨关节炎','en'),'Knee osteoarthritis')
  for(const s of ['', '不考虑关节置换', '膝骨关节炎和腰椎滑脱', 'I previously had a knee replacement', '肺癌，病人未确诊'])
    assert.equal(consultationLabel(s,'zh'),undefined)
  const summary=clinicalLead(visit,'zh',consultationLabel('膝骨关节炎','zh'))
  assert.match(summary,/骨科医生/)
  assert.doesNotMatch(summary,/确诊|关节置换|相关专科/)
  assert.equal(visit.budget.disease,'综合医学评估')
  assert.equal(visit.budget.medical.length,1)
  assert.match(clinicalLead(visit,'zh'),/选择首诊医生/)
  for(const fields of [undefined,['teamOverview']]){
    const prompt=sectionPrompt({key:'pathway',locale:'en',urgent:false,count:3,fixedCentres:false,
      example:false,correction:'',fields})
    assert.match(prompt,/先找哪类医生/)
    assert.match(prompt,/不能暗示初诊已包含/)
    assert.doesNotMatch(JSON.stringify(pathwayShape(fields)),/岗位协作/)
  }
  assert.doesNotMatch(sectionPrompt({key:'pathway',locale:'zh',urgent:false,count:3,fixedCentres:false,
    example:false,correction:'',fields:['duration']}),/teamOverview|先找哪类医生/)
})

test('refining a directory heading requires an exact, related patient title',()=>{
  assert.equal(consultationFocus('儿童齿科','牙科','en'),'pediatric dentistry')
  assert.equal(consultationFocus('pediatric dentistry','Dentistry','zh'),'儿童齿科')
  assert.equal(consultationFocus('Pediatric brain tumor','综合医学评估','zh'),'儿童脑肿瘤')
  assert.equal(consultationFocus('口腔癌手术','牙科','zh'),undefined)
  for(const q of ['已排除乳腺癌','儿童肿瘤家族史','No oral cancer','肺癌，同时咨询心律失常'])
    assert.equal(consultationFocus(q,'综合医学评估','zh'),undefined)
})

test('catalogue terms in either language lead to the same clinical question without inferring an operation',()=>{
  assert.ok(consultationNames.length>=46)
  for(const [zh,en] of consultationNames){
    for(const lang of ['zh','en'] as const){
      const route=(disease:string)=>careDirection({disease,standard:''},lang)
      assert.equal(route(zh),route(en),zh)
      assert.ok(route(zh),zh)
      const answer=(disease:string)=>clinicalLead(visitForTeam(disease,['First visit']),lang,disease)
      assert.equal(answer(zh),answer(en),zh)
      assert.doesNotMatch(answer(zh),/先咨询相关专科|再按需要请|Ask which other specialists|预约时可说明你想咨询|When booking, mention your question/i,zh)
      if(lang==='en')assert.doesNotMatch(answer(en),/\p{Script=Han}/u)
      if(/无法手术/.test(zh))assert.match(answer(en),/non-surgical|非手术/i)
    }
  }
  for(const term of ['Avascular necrosis of femoral head','股骨头坏死','femoral head osteonecrosis'])
    assert.equal(careDirection({disease:term,standard:''},'en'),'Orthopaedics')
  assert.equal(consultationLabel('I had surgery for a hip fracture.','en'),undefined)
  assert.equal(consultationLabel('I have never had osteonecrosis of the femoral head.','zh'),undefined)
})

test('the same visit purpose constrains the original request and narrow repairs', () => {
  for (const locale of ['zh','en'] as const) for (const key of ['pathway','hospitals','budget'] as const) {
    const args={locale,key,urgent:false,count:2,fixedCentres:true,example:false,correction:''}
    for (const fields of [undefined, key==='budget'?['medical']:key==='pathway'?['timeline']:['selection']]) {
      const treatment=sectionPrompt({...args,treatment:true,fields})
      const assessment=sectionPrompt({...args,assessmentOnly:true,fields})
      assert.match(treatment,/按治疗实施估算/)
      assert.match(assessment,/只估算所询初诊/)
      assert.doesNotMatch(assessment,/按治疗实施估算/)
      assert.match(sectionPrompt({...args,treatment:true,dual:true,fields}),/治疗作为主项，单独初诊作为另一项/)
    }
  }
})
