import assert from 'node:assert/strict'
import test from 'node:test'
import { sectionObject, sectionFields, recoverBudget } from './sectionRecovery.js'
import { auditGuide, type DraftProblem } from './auditGuide.js'
import { ReviewPass } from './reviewProtocol.js'
import { needsAntecedent, recoverPurpose } from './clinicalPurpose.js'
import { reviewCopy } from './writePatientGuide.js'
import { assumesPriorTests, patientQuestions, replyMatchesTopic } from './patientQuestions.js'
import { describeExtraCosts } from './patientCostText.js'
import { briefScope } from './briefInstructions.js'
import { alignDecisionFacts, decisionPoint, neutralQuote, unsupportedSequence } from './carePlan.js'
import { impliesSingleTrip } from './clinicalDetails.js'
import { caseFacts } from './caseFacts.js'
import { conflictingClaim } from './caseConsistency.js'
import type { ReportContent } from './patientContext.js'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
import { createMedicalLlmUsageMetrics, runWithMedicalLlmUsageMetrics } from './medicalLlmProvider.js'
import { pathwayFields, pathwayShape } from './pathwayFields.js'
import { team } from './aningSchema.js'
import { discussionTopic, groundPreparation } from './visitRecords.js'

test('no previous testing does not turn a conversation into a document or duplicate a limitation',()=>{
  for(const [lang,request,items] of [
    ['zh','走路受影响，没有做过任何检查。',['近期影像化验','日常影响','就诊诉求','旧检查资料','用药清单']],
    ['en','I have not had any tests.',['Recent imaging reports','Impact on daily activities','My goals','Previous scans','Current medications']],
  ] as const){
    const a={team:{preparation:items.map(title=>({title,description:'Description'}))},budget:{standard:'Initial consultation'}} as unknown as ReportContent
    groundPreparation(a,lang,request,caseFacts(request))
    const titles=a.team.preparation.map(r=>r.title)
    assert.equal(new Set(titles).size,5)
    assert(!titles.includes(items[0])&&!titles.includes(items[3]))
    assert(titles.every(discussionTopic))
    assert.equal(titles.filter(t=>/日常|daily activities/iu.test(t)).length,1)
    assert.equal(titles[4],items[4])
  }
  assert(!discussionTopic('Dental bite records'))
  assert(!discussionTopic('用药记录'))
})

test('preparation respects actual symptoms and available treatment records across specialties',()=>{
  for(const [lang,intake,title,keep] of [
    ['zh','牙齿矫正需要多久','疼痛位置',false],
    ['zh','右腿麻木但不疼，想问康复安排。','疼痛部位和程度',false],
    ['zh','右腿有放射痛，想问治疗选择。','疼痛程度',true],
    ['zh','没有做过活检，想来华复核病情。','病理切片',false],
    ['zh','带病理结果咨询复诊安排。','病理报告',true],
    ['en','How much for dental implants in China?','Location of painful teeth',false],
    ['en','I live in Spain. Can I book an appointment?','Pain diary',false],
    ['en','No back pain. My arm goes numb.','Location of pain',false],
    ['en','I have shoulder pain with exercise.','Location of pain',true],
    ['en','I have not had a biopsy.','Pathology slides',false],
    ['en','I had a biopsy. Do I need a new one?','Biopsy results',true],
  ] as const){
    const other={title:'MRI',description:'Dated images'}
    const a={budget:{standard:'Specialist visit'},team:{
      preparation:[{title,description:'Purpose'},structuredClone(other)],optional:title,
    }} as unknown as ReportContent
    groundPreparation(a,lang,intake,caseFacts(intake))
    assert.equal(a.team.preparation[0].title===title,keep,intake)
    assert.deepEqual(a.team.preparation[1],other)
    assert.equal(a.team.optional.includes(title),keep)
    const once=structuredClone(a)
    groundPreparation(a,lang,intake,caseFacts(intake))
    assert.deepEqual(a,once)
  }
})

test('the public preview has no private staffing task and ignores unsolicited roster errors',()=>{
  assert(!('support' in pathwayShape()))
  assert(!('support' in pathwayShape(['support','preparation'])))
  const schema=team.pick({roles:true,support:true})
  const roles=Array.from({length:5},(_,i)=>({title:'Specialty '+i,description:'Review findings.'}))
  for(const support of [undefined,null,{},'unknown',[{department:'Incomplete'}],[]])
    assert.deepEqual(schema.parse(pathwayFields({roles,support})),{roles,support:[]})
  assert(!schema.safeParse(pathwayFields({roles:roles.slice(1)})).success)
})

test('a bad edit to either end of a list only repairs that line, preserving unrelated clinical text',async()=>{
  for(const locale of ['en','zh'] as const)for(const first of [true,false])for(const local of [true,false]){
    const source=locale==='zh'?['核对范围。','比较行程。','了解随访。']:['Check the scope.','Compare the visits.','Discuss follow-up.']
    const draft={interpretation:[...source]}
    const bad=first?0:2
    const sibling=locale==='zh'?'询问哪些复查可以在当地做。':'Ask which tests can be arranged near home.'
    let checks=0
    const locations:DraftProblem[]=[]
    const check=()=>{
      checks++
      locations.length=0
      return reviewCopy(draft,locale,'',[],false,undefined,false,[],[],(path,reason,other)=>
        locations.push({path,reason,other})).filter(k=>k==='interpretation')
    }
    const ranges:number[][]=[]
    await auditGuide({draft},{},locale,check,async({messages})=>{
      const {reviewLines,errors}=JSON.parse(messages[1].content)
      ranges.push(reviewLines.map(([id]:[number])=>id))
      if(ranges.length===1)return JSON.stringify({edits:[{id:1,text:sibling},{id:bad,text:source[2-bad]}]})
      assert(errors.length===1&&errors[0].startsWith('ID '+bad+' '))
      return '{"edits":[]}'
    },check(),{question:()=>undefined,problems:()=>locations,
      fromPlan:path=>local&&path==='interpretation.'+bad?source[bad]:undefined})
    assert.deepEqual(ranges,local?[[0,1,2]]:[[0,1,2],[bad]])
    assert(checks>=3)
    assert.deepEqual(draft.interpretation,[source[0],sibling,source[2]])
  }
})

test('a price caption in the visit card and a short repeated answer each identify their own position',()=>{
  const found:string[]=[]
  const faq=Array.from({length:7},(_,i)=>[['如何联系？','看什么科？','何时复诊？','在哪挂号？','怎么预约？','费用多少？','留多久？'][i],
    ['发邮件。','挂专科。','医生安排。','发邮件。','网上约。','按项目。','看检查。'][i]])
  const draft={faq,captions:['医疗估算','费用和检查','出发前向门诊确认预约','按检查结果安排']}
  reviewCopy(draft,'zh','',[],false,undefined,false,[],[],(key)=>found.push(key))
  assert(found.includes('faq.3.1'))
  assert(found.includes('captions.1'))
  assert(!found.includes('faq.0.1'))
})

test('an interrupted group retains the preceding verdict privately and retries only unresolved original IDs',async()=>{
  const lines=Array.from({length:80},()=> 'Initial wording.')
  const original=[...lines],metrics=createMedicalLlmUsageMetrics()
  const calls:number[][]=[]
  await runWithMedicalLlmUsageMetrics(metrics,()=>auditGuide({lines},{},'en',()=>[],async({messages})=>{
    const ids=JSON.parse(messages[1].content).reviewLines.map(([id]:[number])=>id)
    calls.push(ids)
    assert.deepEqual(lines,original)
    if(calls.length===1)return '{"edits":['
    if(calls.length===2)return '{"edits":[{"line_id":"4","replacement":"Check the timing."}]}'
    if(calls.length===3)throw Error('Incomplete medical response')
    if(calls.length===4)return '{"edits":[]}'
    if(calls.length===5)return '{"edits":{"70":"Ask about follow-up."}}'
    throw Error('unexpected repeat')
  }))
  assert.deepEqual(calls.map(g=>[g[0],g.length]),[[0,80],[0,40],[40,40],[40,20],[60,20]])
  assert.deepEqual(metrics.reviewRecovery?.map(s=>[s.reason,s.groupsDone]),[['json',0],['incomplete',1]])
  assert.equal(lines[4],'Check the timing.')
  assert.equal(lines[70],'Ask about follow-up.')
  assert.equal(lines.filter(s=>s!=='Initial wording.').length,2)
})

test('locating mistakes is not approval of the flagged lines, including after malformed corrections',async()=>{
  for(const valid of [true,false]){
    const draft={opening:'Discuss your concerns.',priority:'Original advice.'},sets:number[][]=[]
    const run=auditGuide({draft},{},'en',()=>[],async ({messages})=>{
      const ids=JSON.parse(messages[1].content).reviewLines.map(([id]:[number])=>id)
      sets.push(ids)
      assert.equal(draft.priority,'Original advice.')
      if(sets.length===1)return '{"error":"try again"}'
      if(sets.length===2){
        assert.match(messages[0].content,/flagged/)
        return '{"flagged":[1]}'
      }
      assert.deepEqual(ids,[1])
      return valid&&sets.length===4?'{"edits":[{"id":1,"text":"Discuss the next step at the visit."}]}':'{"edits":[]}'
    })
    if(valid)await run
    else await assert.rejects(run,/SEMANTIC_REVIEW_FAILED/)
    assert.deepEqual(sets,[[0,1],[0,1],[1],[1]])
    assert.equal(draft.priority,valid?'Discuss the next step at the visit.':'Original advice.')
  }
})

test('splitting a long report keeps a title beside the content it describes and preserves every original ID',async()=>{
  const input=Array.from({length:126},(_,i)=>[i,'team.preparation.'+Math.floor(i/2)+(i%2?'.description':'.title'),'Item'] as const)
  const initial=new ReviewPass(input,true)
  const seen:number[]=[]
  let failed=false
  const receive=()=>initial.collect(async rows=>{
    assert.equal(rows[0][0]%2,0)
    assert.equal(rows.length%2,0)
    if(!failed){failed=true;return '{"edits":['}
    seen.push(...rows.map(row=>row[0]))
    return '{"edits":[]}'
  })
  await assert.rejects(receive(),/json/)
  assert.deepEqual(await receive(),[])
  assert.deepEqual(seen,input.map(r=>r[0]))
})

test('a partial review keeps corrected lines and requests only missed or copied IDs, in either language',async()=>{
  for(const lang of ['en','zh'] as const){
    const original=lang==='zh'
      ? '家里如有既往报告和影像资料，可以带到门诊，请医生结合症状判断哪些结果可以沿用。就诊结束前，请确认还需要等哪些结果、何时能再次和医生沟通。如果回国以后才能收到报告，还要了解如何拿到原件和把结果转给本地医生。'
      : 'Bring the reports you have to your appointment and ask which results you can use and when follow-up might be helpful.'
    const corrected=lang==='zh'?'如有检查报告，可以带上一起讨论。':'If you have reports, bring them to discuss your options.'
    const lines=Array.from({length:124},()=>original)
    const before=[...lines]
    const calls:number[][]=[],metrics=createMedicalLlmUsageMetrics()
    await runWithMedicalLlmUsageMetrics(metrics,()=>auditGuide({lines},{},lang,()=>[],async({messages})=>{
      const {reviewLines,requiredDecisionIds}=JSON.parse(messages[1].content)
      const ids:number[]=reviewLines.map(([id]:[number])=>id)
      calls.push(ids)
      assert.deepEqual(lines,before)
      switch(calls.length){
        case 1:return JSON.stringify({edits:[{id:1,text:corrected}]})
        case 2:return '{"success":true,"choices":[]}'
        case 3:return JSON.stringify({flagged:ids.slice(0,12)})
        case 4:
          assert.deepEqual(requiredDecisionIds,ids)
          assert.match(messages[0].content,/"confirmed"/)
          assert.doesNotMatch(messages[0].content,/Correct every supplied ID|每个编号提供/)
          return JSON.stringify({edits:[{id:ids[0],text:corrected},{id:ids[1],text:original}],
            confirmed:ids.slice(2,-2)})
        case 5:
          assert.deepEqual(requiredDecisionIds,ids)
          return JSON.stringify({edits:[{id:ids[0],text:corrected}],confirmed:ids.slice(1)})
        case 6:return '{"edits":[]}'
      }
      throw Error('unexpected repeat')
    }))
    assert.deepEqual(calls.map(g=>g.length),[62,62,31,12,3,31])
    assert.deepEqual(calls[4],[63,72,73])
    assert.deepEqual(metrics.reviewRecovery?.map(r=>r.reason),['shape','identified','missing-replacement'])
    assert.deepEqual(lines.flatMap((line,i)=>line!==before[i]?[i]:[]),[1,62,63])
  }
})

test('an explicit recheck cannot clear a local error or reuse a decision from outside the group',async()=>{
  for(const bad of [
    {confirmed:[1],edits:[]},
    {confirmed:[1],edits:[{id:1,text:'Changed.'}]},
    {confirmed:[0],edits:[]},
    {confirmed:[1,1],edits:[]},
    {confirmed:[1],edits:[],error:'refused'},
  ]){
    let n=0
    const draft={opening:'Initial wording.',priority:'Original advice.'}
    await assert.rejects(auditGuide({draft},{},'en',()=>['priority'],async()=>{
      if(++n===1)return 'INVALID'
      if(n===2)return '{"flagged":[1]}'
      return JSON.stringify(bad)
    },['priority']),/SEMANTIC_REVIEW_FAILED/)
    assert.equal(draft.priority,'Original advice.')
  }
})

test('a detached sentence cannot replace the whole explanation after a paragraph is shortened',()=>{
  for(const [lang,detached,intact] of [
    ['en','Ask whether the specialist can review them at the appointment.','Bring your latest scans so the specialist can review them at your visit.'],
    ['en','Compare them at your consultation before choosing a treatment.','List the options and compare them with the specialist.'],
    ['zh','到院后，请医生比较两者，判断是否适合你的情况。','门诊医生会对照两次影像结果，比较两者的变化。'],
    ['zh','请先让医生复核这些，再判断是否需要到院面诊。','可以将现有资料带去面诊，请医生复核这些资料。'],
  ] as const){
    assert(needsAntecedent(detached,lang),detached)
    assert(!needsAntecedent(intact,lang),intact)
    const b={message:detached,standard:'',medical:[]} as unknown as ReportContent['budget']
    assert.equal(recoverPurpose(b,lang,()=>false),undefined)
  }
  for(const s of ['It is worth discussing treatment choices.','You can review these records with a specialist.',
    'Bring any scans you have. Ask whether a specialist can review them at the visit.']){
    assert(!needsAntecedent(s,'en'))
  }
})

test('two reported events do not establish an ordering or a trial, even in a question',()=>{
  assert(!unsupportedSequence('Can my plan be changed after the first appointment?',''))
  for(const [lang,request,assertion,question,upgrade] of [
    ['zh','曾用过靶向药。本次复查提示复发。','复发后用过靶向药','哪些结果会影响医生的建议？','进一步确认入组条件。'],
    ['zh','去年换过药，这个月刚做了手术。','术后已经换了方案','什么情况需要调整方案？','核对试验招募条件。'],
    ['en','I tried another drug. I had my operation later.','After surgery I tried another drug','what results affect my options?','Assess eligibility for enrolment.'],
  ] as const){
    const past=assertion+(lang==='zh'?'，':', ')+question
    assert(unsupportedSequence(past,request))
    assert(!unsupportedSequence(past,assertion))
    const answer='Clinical decision'
    const a={budget:{standard:'Specialist review',medical:[],guide:{faq:[[],[],[],[],[past,answer]]}},
      team:{advancedQuestion:past,advancedAnswer:answer,upgrade}} as unknown as ReportContent
    alignDecisionFacts(a,lang,request)
    assert.equal(a.team.advancedQuestion.toLowerCase(),question.toLowerCase())
    assert.equal(a.budget.guide!.faq[4][0],a.team.advancedQuestion)
    assert.equal(a.budget.guide!.faq[4][1],answer)
    assert.notEqual(a.team.upgrade,upgrade)
    const once=structuredClone(a)
    alignDecisionFacts(a,lang,request)
    assert.deepEqual(a,once)
    a.team.upgrade=upgrade
    alignDecisionFacts(a,lang,request+' Clinical trial')
    assert.equal(a.team.upgrade,upgrade)
  }
})

test('a conditional treatment decision is not evidence for a single trip',()=>{
  for(const s of ['若评估合适，可以一次行程完成两个阶段。','所有治疗可在同一趟完成。',
    'If eligible, you can finish both stages in a single trip.','One stay will be enough for the full course.'])
    assert(impliesSingleTrip(s),s)
  for(const s of ['请医生确认能否一次行程完成。','并不代表一次就能完成。','不要只听“一次完成”的宣传。',
    'Ask whether you can complete these steps in one visit.','You cannot finish both stages in one trip.'])
    assert(!impliesSingleTrip(s),s)
  for(const standard of ['放射治疗','单颌固定修复','Hip replacement','Cell therapy']){
    const lang=/\p{Script=Han}/u.test(standard)?'zh':'en'
    const claim=lang==='zh'?'争取一次行程完成全部治疗。':'You can finish treatment in one visit.'
    const medical=[{item:standard,cny:[100,400]}]
    const a={budget:{standard,medical,planComparison:claim},team:{duration:claim},world:{interpretation:['fee',claim,'clinician']}} as unknown as ReportContent
    alignDecisionFacts(a,lang,'')
    assert(!JSON.stringify(a).includes(claim))
    assert.equal(a.world.interpretation[0],'fee')
    assert.equal(a.world.interpretation[2],'clinician')
    assert.deepEqual(a.budget.medical[0].cny,[100,400])
  }
})

test('program error markers cannot match a part of a clinical word',()=>{
  for(const term of ['malignancy','pregnancy','malignant','financing','annuloplasty','maintenance']){
    const opening='Your specialist can discuss '+term+' with you at the visit.'
    assert(!reviewCopy({opening},'en',term).includes('opening'),term)
  }
  for(const marker of ['NaN','undefined','null']){
    assert(reviewCopy({opening:'The cost is '+marker+'.'},'en','').includes('opening'))
    assert(reviewCopy({opening:'参考费用为'+marker+'元。'},'zh','').includes('opening'))
  }
})

test('a follow-up question cannot legitimise a pre-visit answer',()=>{
  for(const [lang,earlier,later] of [
    ['zh','初诊时可带既往检查报告，问医生能否沿用。','让医生写清复查时间和项目，再将结果交给当地医生。'],
    ['en','Ask whether an earlier scan will be accepted at the first consultation.','Ask who to contact when the results are available.'],
    ['en','The specialist will check if existing reports are sufficient.','The plan includes wound checks, physiotherapy and periodic reviews.'],
    ['zh','你可以先预约初诊，确认病历要求。','将意见和诊疗记录交给主管医生，询问症状变化时如何处理。'],
  ] as const){
    assert(!replyMatchesTopic(5,earlier,lang),earlier)
    assert(replyMatchesTopic(5,later,lang),later)
  }
  assert(replyMatchesTopic(1,'One operation and a surgical admission.','en'))
  assert(replyMatchesTopic(4,'是否合适取决于切除范围和身体状况。','zh'))
  assert(replyMatchesTopic(4,'如身体不便，可以请家属陪同。','zh','','家人能陪同吗？'))
  assert(replyMatchesTopic(3,'Options differ in the approach and cost.','en','','How do countries compare?'))
})

test('unpriced extras cannot borrow a ranking from the main bill',()=>{
  for(const [lang,claim,item] of [
    ['zh','最大的额外开支是复查。','复查'],
    ['en','The biggest extra costs come from new tests if the specialist recommends them.','new tests'],
    ['en','The largest additional charge is a second reading of the scan.','second reading'],
  ]){
    const line=describeExtraCosts(claim,lang)
    assert(line.includes(item))
    assert.doesNotMatch(line,/biggest|largest|最大/i)
  }
})

test('unknown classifications do not confirm or deny a disease, actual denials still conflict',()=>{
  for(const [diagnosis,incomplete,denial] of [
    ['Lymphoma','No personal estimate without confirmed lymphoma subtype','You do not have lymphoma.'],
    ['Breast cancer','No confirmed breast cancer subtype.',"You don't have breast cancer."],
    ['已确诊淋巴瘤','尚未明确淋巴瘤分型。','你没有淋巴瘤。'],
  ]){
    const history=caseFacts(diagnosis)
    assert(history.reported.length)
    assert.deepEqual(caseFacts(incomplete).denied,[])
    assert.deepEqual(caseFacts(incomplete).reported,[])
    assert(!conflictingClaim(incomplete,history))
    assert(conflictingClaim(denial,history))
  }
  const combined=caseFacts('I have lung cancer, but no confirmed lung cancer stage.')
  assert.deepEqual(combined.reported,['lung_cancer'])
  assert.deepEqual(combined.denied,[])
})

test('a charge assumption never selects treatment for the patient, before or after wording changes',()=>{
  for(const term of ['做预算假设','估算费用','计价']){
    const team={quoteNote:'目前只能按你询问的治疗方案'+term+'。实际金额与住院时间有关。'} as ReportContent['team']
    neutralQuote(team,'zh')
    neutralQuote(team,'zh')
    assert.equal(team.quoteNote,'按治疗方案'+term+'。实际金额与住院时间有关。')
  }
})

test('money, service and payment scope are independent of form control and sentence order',()=>{
  for(const condition of ['knee pain','a thyroid nodule','a kidney stone']){
    for(const price of ['fee','fees','charge','cost','price']){
      const history='Surgery was mentioned for '+condition+'.'
      const visit='What is the '+price+' for reviewing my results at the first visit?'
      const treatment='What is the '+price+' for surgery and the hospital stay?'
      for(const question of [visit,treatment]){
        for(const [chiefComplaint,careNeedOther] of [
          [history,question],[question,history],[history+' '+question,''],[question+' '+history,''],
        ]){
          const form=reportSubmissionSchema.parse({locale:'en',selectedRegions:['north_america'],
            basicInfo:{fullName:'QA',gender:'female',email:'qa@example.invalid',visitPurpose:'other',chiefComplaint,careNeedOther}})
          const scope=briefScope(form,condition)
          assert(patientQuestions(chiefComplaint,careNeedOther).some(q=>q.name==='cost'))
          assert.equal(scope.treatment,question===treatment,scope.request)
          assert.equal(scope.assessmentOnly,question===visit,scope.request)
          assert(!scope.dual)
        }
      }
    }
  }
})

test('a question about reviewing records does not establish that a specimen exists',()=>{
  for(const disease of ['Brain lesion','Lung nodule','Breast cancer']){
    const a={budget:{disease,standard:'Second opinion consultation',medical:[]}} as unknown as ReportContent
    assert.match(decisionPoint(a,'en','I have a scan and my biopsy report.'),/images or slides/)
    assert.doesNotMatch(decisionPoint(a,'en','I have an MRI but have not had a biopsy.'),/slides/)
  }
})

test('a missing test and a missing upload are different facts for each section',()=>{
  for(const [none,missing,old,invite] of [
    ['没有做过任何检查。','没有上传报告。','请医生结合既往检查决定。','如有既往检查资料可以带来。'],
    ['No prior tests.','I have not uploaded my scans.','Bring your previous scans.','Bring previous scans if available.'],
  ]){
    assert(assumesPriorTests(old,none))
    assert(!assumesPriorTests(old,missing))
    assert(!assumesPriorTests(invite,none))
  }
})

test('a complete explanation of why an optional record helps is not rejected for length alone',async()=>{
  const description='如有影像资料，可以请医生对照症状变化，判断是否需要重新检查。'
  const teamCopy={preparation:[{title:'影像报告',description}]}
  let reviewed=false
  await auditGuide({teamCopy},{},'zh',()=>[],async({messages})=>{
    const request=JSON.parse(messages[1].content)
    reviewed=request.reviewLines.some((entry:string[])=>entry[2]===description)
    return '{"edits":[]}'
  })
  assert(reviewed)
  assert.equal(teamCopy.preparation[0].description,description)
})

test('transport variations cannot move, complete or invent financial data',async()=>{
  const row={item:'Visit',cny:[300,480]}
  const shape={medical:[{item:'',cny:[]}],standard:'',living:[],reminders:[]}
  const fields=Object.entries({standard:'Visit',medical:[row]})
  for(const sorted of [fields,fields.slice().reverse()]){
    const body=Object.fromEntries(sorted)
    for(const wrapped of [body,{success:true,data:{budget:body}},{code:200,result:{requiredShape:body}}]){
      for(const value of [JSON.stringify(wrapped),JSON.stringify(JSON.stringify(wrapped))]){
        const parsed=sectionFields(sectionObject(value),shape,['data','result','budget','requiredShape'])
        assert.equal(JSON.stringify(parsed.medical),JSON.stringify([row]))
        assert.equal(parsed.standard,'Visit')
      }
    }
  }
  assert.equal(sectionObject('{"medical":[{"cny":[300,48'),undefined)
  const result=await recoverBudget(shape,{},async group=>
    'medical' in group ? JSON.stringify({medical:[row],standard:'Visit'}) : '{"living":[')
  assert.deepEqual(JSON.parse(result!),{medical:[row],standard:'Visit'})
})

test('an explicit successful envelope may wrap a verdict, ambiguity cannot become approval',async()=>{
  const unchanged='Discuss the findings with your specialist.'
  const valid={edits:[]}
  for(const answer of [{code:200,data:{result:valid}},{status:'ok',result:{data:valid}}]){
    let calls=0
    await auditGuide({draft:{opening:unchanged}},{},'en',()=>[],async()=>{
      calls++
      return JSON.stringify(answer)
    })
    assert.equal(calls,1)
  }
  for(const answer of [{success:false,data:valid},{data:valid,result:valid},{status:'error',result:valid},
    {data:{...valid,approved:false}}, {result:{edits:[{id:100,text:'Other.'}]}}]){
    const draft={opening:unchanged}
    await assert.rejects(auditGuide({draft},{},'en',()=>[],async()=>JSON.stringify(answer)),/SEMANTIC_REVIEW_FAILED/)
    assert.equal(draft.opening,unchanged)
  }
})

test('format-only echoes require the exact position, original text and unique matching ID',async()=>{
  const rows=[[4,'faq.1.0','When?'],[5,'faq.1.1','Come back.']] as const
  for(const candidate of [
    {result:{corrections:[{lineId:5,position:'faq.1.1',original:'Come back.',newText:'Ask about return dates.'}]}},
    {edits:[[5,'faq.1.1','Ask about return dates.']]},
    {status:'success',edits:{5:{replacement:'Ask about return dates.'}}},
    {edits:{id:5,corrected_text:'Ask about return dates.'}},
  ]){
    const pass=new ReviewPass([...rows],false)
    assert.deepEqual(await pass.collect(async()=>JSON.stringify(candidate)),[{id:5,text:'Ask about return dates.'}])
  }
  for(const wrong of [
    {edits:[[5,'faq.1.0','Wrong field']]},{edits:[],flagged:[4]},
    {edits:[{id:5,originalText:'Changed.',text:'Wrong field'}]},
    {success:false,edits:[]},{edits:{5:{id:4,text:'Unclear.'}}},
    {corrections:[],edits:[{id:4,text:'Unclear.'}]},{error:'refused',edits:[]},
  ]){
    const pass=new ReviewPass([...rows],false)
    await assert.rejects(pass.collect(async()=>JSON.stringify(wrong)),/shape/)
  }
})
test('after two malformed envelopes switch tasks, require all decisions and retain the successful batches',async()=>{
  for(const lang of ['en','zh'] as const){
    const rows=Array.from({length:128},(_,i)=>[i,'group.'+i,lang==='en'?'Check the dates.':'请确认就诊时间。'] as const)
    const pass=new ReviewPass(rows,true)
    const tasks:string[]=[]
    const run=()=>pass.collect(async (batch,task)=>{
      tasks.push(task)
      if(tasks.length<=2)return '{"status":"bad response"}'
      if(task==='screen')return JSON.stringify({confirmed:batch.map(v=>v[0]),flagged:[]})
      if(task==='retry')return '{"flagged":[]}'
      return '{"edits":[]}'
    })
    await assert.rejects(run(),/shape/)
    await assert.rejects(run(),/shape/)
    assert.deepEqual(await run(),[])
    assert.deepEqual(tasks,['review','retry','screen','screen','retry','review'])
  }
  const pass=new ReviewPass([[0,'a','x'],[1,'b','y']],false)
  for(const bad of ['{}','{"status":"ok"}','{"confirmed":[0],"flagged":[]}'])
    await assert.rejects(pass.collect(async()=>bad),/shape/)
})
