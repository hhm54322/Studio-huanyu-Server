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
  const line = {item:'打包检查',cny:[1000,1500],note:'示例'}
  let uploadStatus = ''
  let missingDuration = false
  let patchedDuration = false
  let shortPatches = 0
  let incompleteNotes = 0
  let invalid = false
  let worldCalls = 0
  let repairWorld = false
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    const { messages } = JSON.parse(String(options.body))
    const sys = messages[0].content
    const facts = JSON.parse(messages.at(-1).content)
    if (facts.context) uploadStatus = facts.context.uploadStatus
    let result
    if (facts.correctionContext?.fields?.includes('interpretation')) {
      assert.ok(facts.correctionContext.routes.length>=2)
      result={interpretation:['修正一','修正二','修正三'],routes:[],warning:'不可覆盖'}
    } else if (facts.mandatoryRows) {
      worldCalls++
      result = {
        warning:'核实', interpretation:repairWorld ? null : ['一','二','三'],
        routes:facts.mandatoryRows.slice(invalid ? 1 : 0).map(({ country }: {country:string}) => ({
          country, method:'评估', currency:'USD', local:null,usd:null,tech:'核对',wait:'预约',days:null,
          outcome:'依据不足',experience:'翻译',scores:[null,5,null,null,4],
        })),
      }
    } else if (sys.includes('factors')) {
      result = {
        disease:facts.disease, message:'先评估',next:'核实资料',uncertainty:'需面诊',
        stay:'三天',stayDays:3,firstVisit:'按预约',course:'门诊',standard:'检查',standardNote:'含检查',standardDescription:'说明检查目的',
        alternative:'复查',alternativeNote:'按需',alternativeCny:null,medical:[line],extras:[],
        factors:{access:25,pathway:16,logistics:12,readiness:9},
        living:repeat(4,i=>({...line,item:'生活'+i,cny:[50,80]})), costAdvice:'先询价',reminders:['一','二','三'],
      }
    } else if (sys.includes('hospitals')) {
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
    if (incompleteNotes>0 && result && 'reminders' in result) {
      incompleteNotes--
      if(facts.correctionContext) {
        assert.deepEqual(facts.correctionContext.fields,['reminders'])
        return Response.json({choices:[{message:{content:JSON.stringify({reminders:[],medical:[]})}}]})
      }
      result={...result,reminders:[]}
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
    locale:'zh', basicInfo:{fullName:'QA',gender:'female',visitPurpose,
      chiefComplaint:visitPurpose==='dental'?'牙痛伴发热':'咨询评估'},selectedRegions:['north_america'],
  })
  for (const purpose of Object.keys(diseases)) {
    const result = await generateReport(input(purpose),'QA')
    const data = aningSchema.parse(result.aning)
    assert.equal(result.generatedBy,'llm')
    assert.deepEqual(data.world.routes[0].local,[1000,1500])
    assert.equal(data.budget.score,5)
    assert.equal(data.budget.scoreBasis?.checks.request,true)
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
      assert.ok(data.alert)
    }
  }
  incompleteNotes=3
  const fixedNotes=aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.equal(incompleteNotes,0)
  assert.ok(fixedNotes.budget.reminders.includes('三'))
  assert.equal(fixedNotes.budget.medical.length,1)
  missingDuration=true
  const repaired=aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.ok(patchedDuration)
  assert.equal(repaired.team.duration,'含出发准备与回国随访的规划时间 · 核对后的时长')
  assert.equal(repaired.team.family,'陪同')
  shortPatches=2
  const retried=aningSchema.parse((await generateReport(input('dental'),'QA')).aning)
  assert.equal(retried.team.family,'陪同')
  assert.equal(retried.team.duration,'含出发准备与回国随访的规划时间 · 核对后的时长')
  shortPatches=4
  await assert.rejects(generateReport(input('dental'),'QA'),/Invalid report section pathway/)
  assert.equal(shortPatches,1)
  missingDuration=false
  const uploaded = input('dental')
  uploaded.parsedFiles.push({originalName:'QA',mimeType:'text/plain',parser:'test',status:'failed',text:'',summary:'',metadata:{}})
  assert.ok((await generateReport(uploaded, 'QA')).aning)
  assert.equal(uploadStatus, 'unreadable')
  repairWorld = true
  const patchedWorld = (await generateReport(input('dental'),'QA')).aning!
  assert.equal(patchedWorld.world.interpretation[0],'修正一')
  assert.ok(patchedWorld.world.routes.length >= 2)
  assert.ok(!patchedWorld.world.warning.includes('不可覆盖'))
  repairWorld = false
  invalid = true
  worldCalls = 0
  await assert.rejects(generateReport(input('dental'),'QA'), /Invalid report section world/)
  assert.equal(worldCalls,2)
})
