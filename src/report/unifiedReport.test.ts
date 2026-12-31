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
  let scopeMode: 'off' | 'fix' | 'repeat' = 'off'
  let scopeRepairs = 0
  let wrongMethod = false
  let invalid = false
  let worldCalls = 0
  let repairWorld = false
  let repairedWarnings = 0
  let missingGuideLines = 0
  const guideRetries: number[] = []
  let interruptComparison=false
  const routeBatches:string[][]=[]
  const prompts: {system:string; facts:Record<string,any>}[]=[]
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    const { messages } = JSON.parse(String(options.body))
    const sys = messages[0].content
    const facts = JSON.parse(messages.at(-1).content)
    prompts.push({system:sys, facts})
    if (facts.context) uploadStatus = facts.context.uploadStatus
    if(facts.reviewLines) return Response.json({choices:[{message:{content:'{"edits":[]}'}}]})
    if(facts.requiredJSON){
      const rows=(n:number)=>repeat(n,i=>['问题'+'甲乙丙丁戊己庚'[i],'解答'])
      const guide={courseTitle:'检查周期',timingLabels:['按阶段','按预约','复诊决定'],captions:['检查范围','行程安排','提前预约门诊','分步评估'],
        opening:facts.facts.score==null?(facts.facts.urgent?'在中国，牙体牙髓科可结合检查和牙片判断牙根是否受累、患牙能否保留。':'先核实专科能否接诊。'):'可行性评分为'+facts.facts.score+'分',priority:facts.facts.urgent?'牙髓是否感染会影响补牙还是根管治疗的选择。':'先咨询',next:facts.facts.urgent ? '现在可咨询国内专科医生，了解保牙的费用和复诊次数。' : '先确认手头材料能否用于付费专业版，核对费用并匹配医院。',uncertainty:'还需面诊',
        interpretation:repairWorld?['问清检查费是否包括报告解读。','修正二','修正三']:['一','二','三'],timeline:repeat(4,()=>({...task,time:'预约'})),duration:'行程摘要',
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
    if (facts.correctionContext?.fields?.includes('warning')) {
      repairedWarnings++
      assert.deepEqual(facts.correctionContext.fields,['warning'])
      assert.deepEqual(facts.outputKeys.root,['warning'])
      assert.doesNotMatch(sys,/waitSummary|interpretation/)
      assert.ok(facts.correctionContext.routes.length>=2)
      result={interpretation:['不可覆盖'],routes:[],warning:'各地均按一次门诊计算。'}
    } else if (facts.mandatoryRows) {
      worldCalls++
      if (interruptComparison) {
        routeBatches.push(facts.mandatoryRows.map((r:{country:string})=>r.country))
        if(routeBatches.length===1)return Response.json({choices:[{finish_reason:'abort',message:{content:'{"routes":['}}]})
      }
      result = {
        warning:repairWorld ? undefined : '核实', interpretation:repairWorld ? null : ['一','二','三'],
        routes:facts.mandatoryRows.slice(invalid ? 1 : 0).map(({ country, method }: {country:string;method:string}) => ({
          country, method:wrongMethod ? '肺叶切除' : method, currency:'USD', local:null,usd:null,tech:'核对',wait:'预约',days:null,
          outcome:'依据不足',experience:'翻译',scores:[null,5,null,null,4],
        })),
      }
    } else if (facts.requiredShape) {
      result = {
        disease:facts.disease, message:'先评估',next:'核实资料',uncertainty:'需面诊',
        schedule:{trips:[[3,3]],arrival:null,treatmentDays:[1,1],continuous:true},stay:'三天',stayDays:3,firstVisit:'按预约',course:'门诊',standard:'检查',standardNote:'含检查',standardDescription:'说明检查目的',
        alternative:'复查',alternativeNote:'按需',alternativeCny:null,medical:[line],extras:[],
        factors:{access:25,pathway:16,logistics:12,readiness:9},
        living:repeat(4,i=>({...line,item:['住宿','交通','餐饮','签证保险'][i],cny:[50,80]})), costAdvice:'追加检查时可能另收费。',reminders:['涵盖初诊时的评估。','补充检查可能增加费用。','交通费另算。'],
      }
    } else if (facts.outputKeys?.root?.some((key:string) => ['hospitals','selection'].includes(key))) {
      const candidates = facts.reviewedCentres ?? repeat(3,i=>({name:'医院'+i,city:'上海'}))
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
    assert.equal(data.budget.score,null)
    assert.equal(data.budget.scoreBasis?.version,4)
    assert.equal(result.score,data.budget.score)
    assert.equal(data.budget.standardDescription,'说明检查目的')
    assert.equal(data.team.hospitals[0].choiceSummary,'复查可咨询该院')
    assert.deepEqual(data.team.hospitals[0].contacts,['门诊'])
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
  assert.ok(fixedNotes.budget.reminders.includes('交通费另算。'))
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
  repairWorld = true
  const patchedWorld = (await generateReport(input('dental'),'QA')).aning!
  assert.equal(repairedWarnings,1)
  assert.equal(patchedWorld.world.interpretation[0],'问清检查费是否包括报告解读。')
  assert.ok(patchedWorld.world.routes.length >= 2)
  assert.ok(!patchedWorld.world.warning.includes('不可覆盖'))
  repairWorld = false
  missingGuideLines = 3
  const repairedGuide = await generateReport(input('dental'), 'QA')
  assert.deepEqual(guideRetries, [0, 1, 2])
  assert.deepEqual(repairedGuide.aning.world.interpretation, ['先问检查是否含复诊费用。', '问清拿到结果后是否需要再次面诊。', '请问医生哪些结果会影响下一步？'])
  assert.deepEqual(repairedGuide.highlights, repairedGuide.aning.world.interpretation)
  missingGuideLines = 4
  await assert.rejects(generateReport(input('dental'), 'QA'), /REPORT_COPY_STRUCTURE: interpretation/)
  assert.equal(missingGuideLines, 1)
  missingGuideLines = 0
  interruptComparison=true
  const multiple=input('dental')
  multiple.selectedRegions=['north_america','japan_korea']
  const rebuilt=(await generateReport(multiple,'QA')).aning!.world
  assert.equal(routeBatches.length,3)
  assert.deepEqual([...routeBatches[1],...routeBatches[2]],routeBatches[0])
  assert.equal(routeBatches[1].length%2,0)
  assert.deepEqual(rebuilt.routes.map(r=>r.country),routeBatches[0])
  assert(rebuilt.routes.every(r=>r.days===null && r.scores.every(score=>score===null)))
  interruptComparison=false
  wrongMethod = true
  await assert.rejects(generateReport(input('lung_cancer'),'QA'), /Invalid report section world/)
  wrongMethod = false
  invalid = true
  worldCalls = 0
  await assert.rejects(generateReport(input('dental'),'QA'), /Invalid report section world/)
  assert.equal(worldCalls,2)

  // Inspect what actually reaches the chat adapter, including retries and
  // second batches. Match by the payload contract, never a word in the prose.
  const passes = new Set<string>()
  for (const {system,facts} of prompts) {
    if(facts.context?.specialty){
      assert.deepEqual(Object.keys(facts.context).sort(),
        ['guidance','materials','medicalEvidence','mismatch','priorities','specialty','uploadStatus','urgent'])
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
    } else if (facts.mandatoryRows) {
      passes.add('world')
      assert.doesNotMatch(system,/selection|reviewedCentres|三条结论|补写解读/)
      if (!facts.outputKeys.root.includes('warning')) {
        passes.add('split')
        assert.deepEqual(facts.outputKeys.root,['routes'])
        assert.doesNotMatch(system,/waitSummary/)
      }
    } else if (facts.requiredPathway) {
      passes.add('pathway')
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
  for (const name of ['budget','budget repair','world','split','hospitals','pathway',
    'pathway repair','guide','guide repair','review']) assert.ok(passes.has(name),name)
})
