import { test } from 'node:test'
import assert from 'node:assert/strict'

// Isolate providers, price refresh and expert DB. No production credentials or records.
process.env.HUANYU_ENV_FILE = '/dev/null'
process.env.REPORT_PRICE_LOOKUP = 'false'
process.env.DATABASE_URL = 'postgres://localhost:1/unused'
process.env.MEDICAL_LLM_API_KEY = 'stub'
process.env.MEDICAL_LLM_BASE_URL = 'https://model.invalid'

test('one structured pipeline for every intake, including package prices, urgency and invalid sections', async t => {
  const { generateReport } = await import('./generator.js')
  const { diseases } = await import('./knowledgeBase.js')
  const { reportSubmissionSchema } = await import('../validators/reportSubmission.js')
  const { aningSchema } = await import('./aningSchema.js')
  const repeat = <T>(n: number, f: (index: number) => T) => Array.from({length:n}, (_, i) => f(i))
  const task = {title:'资料',description:'核实条件'}
  const doctor = {role:'专科医生',department:'专科',duty:'评估',why:'核对资料'}
  const line = {item:'打包检查',cny:[1000,1500],note:'已含检查和结果解读。'}
  let uploadStatus = ''
  let missingDuration = false
  let incompletePathway=false
  let fieldPatches=0
  let patchedDuration = false
  let shortPatches = 0
  let incompleteNotes = 0
  let exerciseSurgicalConflict = false
  let surgicalBudgets = 0
  let scopeMode: 'off' | 'fix' | 'repeat' = 'off'
  let scopeRepairs = 0
  let missingGuideLines = 0
  let dropEditorialCopy = false
  let rejectedBudget = false
  const recoveredGroups: string[][]=[]
  const guideRetries: number[] = []
  const prompts: {system:string; facts:Record<string,any>}[]=[]
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    const { messages } = JSON.parse(String(options.body))
    const sys = messages[0].content
    const facts = JSON.parse(messages.at(-1).content)
    prompts.push({system:sys, facts})
    if (facts.context) uploadStatus = facts.context.uploadStatus
    if(facts.reviewLines) return Response.json({choices:[{message:{content:'{"edits":[]}'}}]})
    if(facts.requiredJSON){
      if(dropEditorialCopy){
        assert(!facts.fields.includes('uncertainty'))
        assert(!facts.fields.includes('timeline'))
        return Response.json({choices:[{message:{content:'{}'}}]})
      }
      const rows=(n:number)=>repeat(n,i=>['问题'+'甲乙丙丁戊己庚'[i],'解答'])
      const guide={courseTitle:'检查周期',captions:['检查范围','行程安排','提前预约门诊','分步评估'],
        opening:facts.facts.score==null?(facts.facts.urgent?'在中国，牙体牙髓科可结合检查和牙片判断牙根是否受累、患牙能否保留。':'先核实专科能否接诊。'):'可行性评分为'+facts.facts.score+'分',priority:exerciseSurgicalConflict?'本次预算含手术和麻醉，住院天数会影响费用。在华停留需预留术前评估、住院和复查时间，医生评估恢复情况后才能决定返程日期。':facts.facts.urgent?'牙髓是否感染会影响补牙还是根管治疗的选择。':'先咨询',next:facts.facts.urgent ? '现在可咨询国内专科医生，了解保牙的费用和复诊次数。' : '先确认手头材料能否用于付费专业版，核对费用并匹配医院。',uncertainty:'还需面诊',
        interpretation:['一','二','三'],timeline:repeat(4,()=>({...task,time:'预约'})),duration:'行程摘要',
        faq:[['语言不通怎么办？','预约时可说明翻译需求。'],['需要多少费用？','先分开看医疗费和生活预算。'],['还有额外收费吗？','问清哪些检查另算。'],['怎么选医院？','找能接诊的科室。'],['比较什么方案？','请医生判断是否适合。'],['如何复查？','与当地医生约好复诊。'],['何时出发？','先确认预约。']],family:[...rows(2),['自己','轮换休息']],serviceIntro:['先看材料','当面交流','联合讨论']}
      if (missingGuideLines && facts.requiredJSON.interpretation) {
        assert.deepEqual(Object.keys(facts.requiredJSON.interpretation), ['compare', 'tradeoff', 'question'])
        guideRetries.push(facts.round)
        if (facts.round) assert.deepEqual(facts.fields, ['interpretation'])
        const interpretation = --missingGuideLines
          ? {compare:'先问检查是否含复诊费用。', question:'请问医生哪些结果会影响下一步？'}
          : {question:'请问医生哪些结果会影响下一步？', tradeoff:'问清拿到结果后是否需要再次面诊。', compare:'先问检查是否含复诊费用。'}
        return Response.json({choices:[{message:{content:JSON.stringify({...guide, interpretation})}}]})
      }
      return Response.json({choices:[{message:{content:JSON.stringify(guide)}}]})
    }
    let result
    if (facts.requiredShape) {
      if(rejectedBudget){
        rejectedBudget=false
        return Response.json({choices:[{message:{content:'{"medical":[{"item":"诊查费","cny":[3,4'}}]})
      }
      if(dropEditorialCopy && facts.correctionContext)
        recoveredGroups.push(Object.keys(facts.requiredShape))
      result = {
        disease:facts.disease, message:'先评估',next:'核实资料',uncertainty:'需面诊',
        schedule:{trips:[[3,3]],arrival:null,treatmentDays:[1,1],continuous:true},stay:'三天',stayDays:3,firstVisit:'按预约',course:'门诊',standard:'检查',standardNote:'含检查',standardDescription:'说明检查目的',
        alternative:'复查',alternativeNote:'按需',alternativeCny:null,medical:[line],extras:[],
        factors:{access:25,pathway:16,logistics:12,readiness:9},
        living:repeat(4,i=>({item:['住宿','交通','餐饮','签证保险'][i],cny:[50,80],note:['按一晚估算','市内公交','一日三餐','单次预留'][i]})), costAdvice:'追加检查时可能另收费。',reminders:['涵盖初诊时的评估。','补充检查可能增加费用。','交通费另算。'],
      }
      if(exerciseSurgicalConflict){
        surgicalBudgets++
        Object.assign(result,{
          disease:'肺腺癌',standard:'胸腔镜肺叶切除术',standardNote:'自费估算，含手术费和麻醉费。其他项目另计。',
          medical:[{item:'胸腔镜肺叶切除术',note:'按次计费，含麻醉。',cny:[82000,121000]}],
          alternative:'立体定向体部放疗加术后辅助靶向治疗',alternativeCny:[42200,99600],
          alternativeNote:'全疗程照射，不含手术。',alternativeDescription:'不手术时选择放疗。',
          reminders:['手术和麻醉。','术中情况影响费用。','术后用药另计。'],course:'手术住院',
        })
      }
    } else if (facts.outputKeys?.root?.some((key:string) => ['hospitals','selection'].includes(key))) {
      const candidates = facts.reviewedCentres ?? [{name:'复旦大学附属中山医院',city:'上海'}]
      result = {selection:'按需', hospitals:candidates.map(({name,city}: {name:string;city:string})=>({
        name,city,level:'专科',volume:'专科',wait:'预约',fee:'询价',profile:'机构',tech:'技术',mdt:'会诊',
        international:'翻译',fit:'复查',choiceSummary:'复查可咨询该院',contacts:['门诊'],reason:'专科',doctors:[doctor],
      }))}
    } else {
      result = {roles:repeat(5,()=>task),support:[doctor],timeline:repeat(4,()=>({...task,time:'预约'})),
        duration:'三天',preparation:repeat(5,()=>task),optional:'既往',background:'背景',upgrade:'评估',upgradeIntro:'需核对的资料',coordination:'分工协作',requiredRecords:'已有病历',
        advancedQuestion:'疑问',advancedAnswer:'核实',family:'陪同'}
    }
    if (scopeMode !== 'off' && result && 'reminders' in result) {
      if (facts.correctionContext) {
        scopeRepairs++
        assert.deepEqual(facts.correctionContext.fields, ['standardNote', 'reminders'])
        assert.deepEqual(Object.keys(facts.requiredShape), facts.correctionContext.fields)
        assert.equal(facts.requiredShape.reminders.length, 3)
        assert.equal(facts.correctionContext.medical[0].item,'打包检查')
        if (scopeMode === 'fix')
          return Response.json({choices:[{message:{content:JSON.stringify({
            standardNote:'自费估算含打包检查，不含交通。', reminders:['已包括打包检查。','补充检查需另收费。','不含交通。'],
            medical: [{...line,cny:[1,2]}],
          })}}]})
      }
      result={...result,standardNote:'不含打包检查。',reminders:['已包含结果解读。','补充检查需另收费。','不含打包检查。']}
    }
    if (incompleteNotes>0 && result && 'reminders' in result) {
      incompleteNotes--
      if(facts.correctionContext) {
        assert.deepEqual(facts.correctionContext.fields,['reminders'])
        assert.deepEqual(Object.keys(facts.requiredShape), ['reminders'])
        return Response.json({choices:[{message:{content:JSON.stringify({reminders:[],medical:[]})}}]})
      }
      result={...result,reminders:['一','二','三']}
    }
    if (incompletePathway && result && 'timeline' in result) {
      if(!facts.correctionContext) {
        result={...result,preparation:[...result.preparation, {title:'incomplete'}],background:null,upgrade:[]}
      } else {
        assert.deepEqual(facts.correctionContext.fields,['preparation','background','upgrade'])
        assert.deepEqual(Object.keys(facts.requiredPathway),facts.correctionContext.fields)
        assert.equal(facts.requiredPathway.preparation.length,5)
        assert.equal(facts.correctionContext.previous,undefined)
        assert.ok(!sys.includes('support 为2个'))
        if(!fieldPatches++)return Response.json({choices:[{finish_reason:'length',message:{content:'{"preparation":['}}]})
        result={requiredPathway:{preparation:repeat(5,()=>task),background:'相关病史',upgrade:'核对专科方向',family:'不得覆盖'}}
      }
    }
    if (dropEditorialCopy && result && 'timeline' in result && 'preparation' in result) {
      result.preparation[0]={title:'1. 近期3次影像报告',description:'帮助比较变化。'}
      result.timeline[1]={time:'初诊时',title:'到院看诊',description:'已经安排7天后手术。'}
    }
    if (missingDuration && result && 'timeline' in result) {
      if (facts.correctionContext) {
        assert.deepEqual(facts.correctionContext.fields,['duration'])
        assert.equal(facts.correctionContext.timeline.length,4)
        assert.deepEqual(facts.outputKeys.root,['duration'])
        if (shortPatches>0) {
          shortPatches--
          return Response.json({choices:[{message:{content:'}'}}]})
        }
        patchedDuration=true
        result={duration:'核对后的时长',family:'不得覆盖'}
      }else result={...result,duration:undefined}
    }
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]})
  })
  const input = (visitPurpose: string) => reportSubmissionSchema.parse({
    locale:'zh', basicInfo:{fullName:'QA',gender:'female',email:'report.qa@example.com',visitPurpose,
      chiefComplaint:visitPurpose==='dental'?'牙痛伴发热':'咨询评估'},selectedRegions:['north_america'],
  })
  for (const purpose of Object.keys(diseases)) {
    const result = await generateReport(input(purpose),'QA')
    const data = aningSchema.parse(result.aning)
    assert.equal(result.generatedBy,'llm')
    assert.deepEqual(data.world.routes[0].local,[1000,1500])
    assert.deepEqual(data.world.routes.map(r=>r.method), [data.budget.standard,data.budget.alternative,data.budget.standard,data.budget.alternative])
    assert.ok(Number.isInteger(data.budget.score))
    assert.equal(data.budget.scoreBasis?.version,5)
    assert.doesNotMatch(data.budget.message,/可行性评分/)
    if(purpose==='dental')assert.equal(data.budget.score,0)
    assert.equal(result.score,data.budget.score)
    assert.equal(data.budget.standardDescription,'说明检查目的')
    if (purpose==='nasopharyngeal_cancer') {
      assert.deepEqual(data.team.hospitals.map(site=>site.name),
        ['中山大学肿瘤防治中心','复旦大学附属肿瘤医院','中国医学科学院肿瘤医院'])
      assert.match(data.team.hospitals[0].choiceSummary!,/鼻咽/)
      assert.ok(data.team.hospitals.every(site=>site.doctors.length>0&&site.doctors[0].department))
    } else {
      assert.equal(data.team.hospitals[0].choiceSummary,'复查可咨询该院')
      assert.deepEqual(data.team.hospitals[0].contacts,['门诊'])
    }
    assert.equal(data.team.coordination,'分工协作')
    assert.equal(data.team.requiredRecords,'已有病历')
    assert.equal(data.team.requiredTests,undefined)
    assert.equal(data.team.upgradeIntro,'需核对的资料')
    assert.equal(data.budget.standardNote,'含检查')
    if (purpose==='dental') {
      assert.equal(data.team.hospitals.length,1)
      assert.match(data.team.hospitals[0].name,/鼎植/)
      assert.match(data.alert??'',/牙医/)
      assert.match(data.budget.message,/保留|保住/)
      assert.match(data.budget.next,/国内.*(?:费用|多少钱)/)
      assert.ok(data.budget.medical.length && data.world.routes.length && data.team.timeline.length)
      assert.doesNotMatch(data.budget.message,/先在当地|安排跨境/)
    }
  }
  const {freeView}=await import('../partners/freeView.js')
  const insured=input('breast_cancer')
  insured.basicInfo.insurance='AIA (亚太)'
  const withPlan=await generateReport(insured,'QA')
  assert.equal(withPlan.checkInsurance,true)
  const opened=freeView(withPlan,'zh') as typeof withPlan
  assert.match(opened.aning.budget.patientReminders!.join(' '),/按自费估算.*保单/)
  assert.equal(opened.checkInsurance,undefined)
  assert.doesNotMatch(JSON.stringify(opened),/AIA|保险报销.{0,5}\d+%|直付网络|Coverage results|Direct Pay/)
  const selfPay=input('breast_cancer')
  selfPay.basicInfo.insurance='无保险/自费'
  const paidByPatient=await generateReport(selfPay,'QA')
  assert.equal(paidByPatient.checkInsurance,undefined)
  const reopened=freeView(paidByPatient,'zh') as typeof paidByPatient
  assert.doesNotMatch(JSON.stringify(reopened),/具体保单|语言障碍|不会中文|中文沟通有障碍|直付网络|Coverage results|Direct Pay/)
  assert.deepEqual(reopened.aning.budget.medical,opened.aning.budget.medical)
  // Damage the price payload and drop the editorial response in the same
  // submission. All clinical and price checks still have to run, including
  // independent review of the assembled guide. There is no second POST.
  const start=prompts.length
  rejectedBudget=dropEditorialCopy=true
  const assembled=(await generateReport(selfPay,'QA')).aning
  dropEditorialCopy=false
  assert(!rejectedBudget)
  assert(recoveredGroups.length>=2)
  assert.equal(recoveredGroups.filter(g=>g.includes('medical')).length,1)
  assert.deepEqual(assembled.budget.medical,paidByPatient.aning.budget.medical)
  assert(assembled.budget.uncertainty)
  assert.equal(assembled.budget.guide?.faq.length,7)
  assert.equal(assembled.team.timeline.length,4)
  assert.doesNotMatch(JSON.stringify(assembled.team.timeline),/近期3次|7天后/)
  assert(prompts.slice(start).some(p=>p.facts.reviewLines?.length))
  assert(!prompts.slice(start).some(p=>p.facts.requiredJSON && p.facts.round))
  scopeMode='fix'
  const corrected = aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.equal(scopeRepairs,1)
  assert.equal(corrected.budget.standardNote,'自费估算含打包检查，不含交通。')
  assert.deepEqual(corrected.world.routes[0].local,[1000,1500])
  scopeMode='repeat'
  await assert.rejects(generateReport(input('dental'),'QA'),/Invalid report section budget/)
  assert.equal(scopeRepairs,3)
  scopeMode='off'
  incompleteNotes=3
  const fixedNotes=aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.equal(incompleteNotes,0)
  assert.equal(fixedNotes.budget.reminders.length,3)
  assert.match(fixedNotes.budget.reminders.join(' '),/交通费另算|机票和在华食宿另作预算/)
  assert.deepEqual(fixedNotes.budget.medical[0].cny,[1000,1500])
  assert.equal(fixedNotes.budget.medical.length,1)
  missingDuration=true
  const repaired=aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.ok(patchedDuration)
  assert.equal(repaired.team.duration,'先确认初诊和取结果的日期。')
  assert.equal(repaired.team.family,'陪同')
  shortPatches=2
  const retried=aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.equal(retried.team.family,'陪同')
  assert.equal(retried.team.duration,repaired.team.duration)
  shortPatches=4
  await assert.rejects(generateReport(input('dental'),'QA'),/Invalid report section pathway/)
  assert.equal(shortPatches,1)
  missingDuration=false
  incompletePathway=true
  const patchedPath=aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.equal(fieldPatches,2)
  assert.equal(patchedPath.team.family,'陪同')
  assert.equal(patchedPath.team.preparation.length,5)
  assert.equal(patchedPath.team.background,'相关病史')
  incompletePathway=false
  const uploaded = input('dental')
  uploaded.parsedFiles.push({originalName:'QA',mimeType:'text/plain',parser:'test',status:'failed',text:'',summary:'',metadata:{}})
  assert.ok((await generateReport(uploaded, 'QA')).aning)
  assert.equal(uploadStatus, 'unreadable')
  missingGuideLines = 3
  const repairedGuide = await generateReport(input('dental'), 'QA')
  assert.deepEqual(guideRetries, [0, 1, 2])
  assert.deepEqual(repairedGuide.aning.world.interpretation, ['先问检查是否含复诊费用。', '问清拿到结果后是否需要再次面诊。', '请问医生哪些结果会影响下一步？'])
  assert.deepEqual(repairedGuide.highlights, repairedGuide.aning.world.interpretation)
  missingGuideLines = 4
  await assert.rejects(generateReport(input('dental'), 'QA'), /REPORT_COPY_STRUCTURE: interpretation/)
  assert.equal(missingGuideLines, 1)
  missingGuideLines = 0
  const multiple=input('dental')
  multiple.selectedRegions=['north_america','japan_korea']
  const rebuilt=(await generateReport(multiple,'QA')).aning!.world
  assert(rebuilt.routes.every(r=>r.days===null && r.scores.every(score=>score===null)))
  assert.deepEqual(rebuilt.routes.map(r=>r.country),['中国','中国','美国','美国','日本','日本'])
  assert.ok(rebuilt.routes.slice(2).every(r=>r.local===null && r.usd===null))
  assert.ok(prompts.every(p=>!p.facts.mandatoryRows))
  exerciseSurgicalConflict = true
  const surgery=input('lung_cancer')
  surgery.basicInfo.chiefComplaint='肺腺癌IIB期 T2bN1M0，未做手术，拟评估手术住院预算、科室及停留时间。'
  const operated=aningSchema.parse((await generateReport(surgery,'QA-SURGERY')).aning)
  assert.equal(surgicalBudgets,1)
  assert.equal(operated.budget.standard,'胸腔镜肺叶切除术')
  assert.deepEqual(operated.budget.medical[0].cny,[82000,121000])
  assert.equal(operated.budget.alternativeCny,null)
  assert.doesNotMatch(JSON.stringify(operated),/立体定向体部放疗加术后辅助靶向治疗|42200|99600/)
  exerciseSurgicalConflict = false
  const passes = new Set<string>()
  for (const {system,facts} of prompts) {
    if(facts.context?.specialty){
      assert.deepEqual(Object.keys(facts.context).sort(),
        ['caseFacts','guidance','materials','medicalEvidence','mismatch','priorities','specialty','uploadStatus','urgent'])
      assert.doesNotMatch(JSON.stringify(facts.context),/可参考的数值线索|按当前病种、治疗强度和资料完整度生成区间/)
    }
    const policy = [system,facts.comparisonScope,facts.context?.guidance,facts.context?.priorities,
      facts.billingUnits,facts.instruction].flat().join(' ')
    assert.doesNotMatch(policy,/待询院方|待核实|仅写询价条件|标明合作机构|常规为完整IMRT|假设经评估可手术|必须补齐资料|先补充诊断|估价能信到什么程度|为什么会多花钱|不要相加|不重复(?:计[费算]|收费)|签证保险备用金/)
    assert.ok((system.match(/患者可见内容全部用中文/g) || []).length <= 1)
    if (facts.requiredShape) {
      passes.add('budget')
      assert.equal(facts.pricingScope,undefined)
      assert.equal(facts.appointmentScope,undefined)
      assert.ok(facts.comparisonScope)
      assert.doesNotMatch(system,/reviewedCentres|mandatoryRows|selection|回答三条|医院定位/)
      if (facts.correctionContext) {
        passes.add('budget repair')
        assert.deepEqual(Object.keys(facts.requiredShape).sort(), [...facts.correctionContext.fields].sort())
        assert.doesNotMatch(system,/以下键全部必填|请完整重写/)
      }
    } else if (facts.requiredPathway) {
      passes.add('pathway')
      assert(!('support' in facts.requiredPathway))
      assert.ok(facts.careScope?.service&&facts.careScope?.includes&&facts.careScope?.items.length)
      assert(!JSON.stringify(facts.careScope).includes('"cny"'))
      if (facts.correctionContext) {
        passes.add('pathway repair')
        assert.deepEqual(Object.keys(facts.requiredPathway).sort(),[...facts.correctionContext.fields].sort())
        assert.doesNotMatch(system,/必须完整重写|roles 为5个|selection|mandatoryRows/)
      }
    } else if (facts.outputKeys?.hospitalFields) {
      passes.add('hospitals')
      assert.match(system,/临床专长/)
      assert.doesNotMatch(system,/前后跑|按原有时间线|mandatoryRows|合计费用/)
    } else if (facts.requiredJSON) {
      passes.add('guide')
      assert.deepEqual(Object.keys(facts.requiredJSON),facts.fields)
      if (facts.round) {
        passes.add('guide repair')
        if (!facts.fields.includes('faq')) assert.doesNotMatch(system,/每项按question和answer/)
      }
    } else if (facts.reviewLines) {
      passes.add('review')
      assert.match(system,/edits/)
    }
  }
  for (const name of ['budget','budget repair','hospitals','pathway',
    'pathway repair','guide','guide repair','review']) assert.ok(passes.has(name),name)
})
