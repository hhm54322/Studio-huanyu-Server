import test from 'node:test'
import assert from 'node:assert/strict'
import { auditGuide } from './auditGuide.js'
import { alignGuideQuestions, decisionCard, distinguishApproach, questionsFromPlan } from './guideReview.js'
import { openingFromPlan } from './briefOpening.js'
import { reviewCopy } from './writePatientGuide.js'
import { englishFaqIssue } from './patientQuestions.js'
import type { ReportContent } from './patientContext.js'

test('a procedure can be a question in its own words without a checklist of topic keywords',()=>{
  assert(!englishFaqIssue(4,'Can I have a crown now?','The dentist checks bone and gum healing first.','Abutment and crown'))
  assert(!englishFaqIssue(4,'Would ablation work for me?','Location and size matter.','Ablation of the liver lesion'))
  assert(englishFaqIssue(4,'How long must I stay in China?','The treatment team schedules the return.','Radiotherapy'))
  assert(englishFaqIssue(4,'Would ablation work for me?','It takes 4 days.','Ablation of the liver lesion'))
  assert(englishFaqIssue(4,'Where are the hotels?','Near the station.','Hip surgery'))
})

const item=(name:string,indication:string)=>({
  budget:{disease:'',standard:name,standardDescription:indication,stay:'',medical:[{item:name,cny:[100,200]}]},
  team:{advancedQuestion:'How long do I have to stay in China?',advancedAnswer:'The schedule depends on your treatment.'}
}) as unknown as ReportContent

test('a complete care plan supplies seven reviewed questions without rewriting the bill or requiring a hospital list',()=>{
  const examples=[
    ['en','Radiotherapy','The radiation oncologist reviews the location of the tumour and previous treatment.'],
    ['en','Implant restoration','The dentist checks the bone available to support a dental implant.'],
    ['zh','关节置换术','医生会结合影像、疼痛和行走能力判断手术是否适合。']
  ] as const
  for(const [lang,name,why] of examples){
    const zh=lang==='zh'
    const a=item(name,why)
    a.budget.standardNote=zh?'包含手术及住院期间的基础护理。':'The estimate covers the planned care and its preparation.'
    const trip:[string,string]=zh?['来华要预留多久？','预留面诊和复查时间，确认返程安排。']
      :['How long should I allow in China?','Allow for the first visit and review before booking the trip home.']
    const before=structuredClone(a)
    const faq=questionsFromPlan(a,lang,'',trip)
    assert(faq)
    assert.equal(faq.length,7)
    assert.equal(faq[1][1],a.budget.standardNote)
    assert.equal(faq[4][1],why)
    assert.deepEqual(faq[6],trip)
    assert.deepEqual(a,before)
    assert(!reviewCopy({faq},lang,'',[name]).includes('faq'))
  }
})

test('a valid final itinerary step does not trigger its own duplicate FAQ correction',()=>{
  for(const lang of ['zh','en'] as const){
    const zh=lang==='zh'
    const a=item(zh?'关节置换术':'Joint replacement',zh?'医生结合影像和症状判断手术是否合适。':'The surgeon will consider your mobility and symptoms.')
    const trip:[string,string]=zh?['来华要预留多久？','先确认门诊日期再安排行程。']:['How long should I allow in China?','Check the visit date first.']
    a.team.timeline=Array.from({length:4},(_,i)=>({time:'ABCD'[i],title:'abcd'[i],description:'wxyz'[i]}))
    for(const line of [zh?'请医生说明适合返程的条件，并和当地医生约好复查时间和复查项目。':'Arrange a local review and check how to follow up at home.',
        questionsFromPlan(a,lang,'',trip)![5][1]]){
      a.team.timeline[3].description=line
      const faq=questionsFromPlan(a,lang,'',trip)
      assert.ok(faq)
      assert.notEqual(faq[5][1],line)
      assert(!reviewCopy({faq,timeline:a.team.timeline},lang,'',[a.budget.standard]).includes('timeline'))
    }
  }
})

test('a malformed opening may use the actual clinical purpose, never part of a truncated paragraph',()=>{
  const a=item('Specialist visit','Specialist review')
  const lines=['The visit can clarify whether the scan needs review.','The specialist must first see the images.']
  assert.equal(openingFromPlan(lines,a.budget,'en'),lines.join(' '))
  assert.equal(openingFromPlan(lines[0].repeat(15),a.budget,'en',lines[0]),lines[0])
  assert(!openingFromPlan({text:lines[0]},a.budget,'en','We can guarantee a visit within 2 days.'))
})

test('an unrelated choice question is rebuilt from the actual service before review and keeps other answers',()=>{
  for(const [name,why] of [
    ['Restoration with a crown','The dentist checks how the gum and jawbone have healed before fitting the crown.'],
    ['Radiotherapy','The radiation oncologist reviews the location of the tumour and previous treatment.'],
    ['Total knee replacement','The surgeon compares the joint damage with your pain and walking ability.'],
  ]){
    const a=item(name,why)
    const rows:[string,string][]=[
      ['Is language support available?','Please ask for an interpreter.'],
      ['What is included in the estimate?','The listed service is included.'],
      ['What costs extra?','Extra visits may cost more.'],
      ['How can I choose a clinic?','Look at what the clinic offers.'],
      ['How long do I stay in China?','I only have a week off work.'],
    ]
    const original=structuredClone(rows)
    alignGuideQuestions(a,rows,'en')
    assert.deepEqual(rows.slice(0,4),original.slice(0,4))
    assert.equal(rows[4][1],why)
    assert.match(rows[4][0],/suits me/)
  }
})
test('recover only flagged lines from the reviewed plan; never accept an unreviewed or mismatched replacement',async()=>{
  const faq=[['How do I arrange an interpreter?','Ask the clinic about language support.']]
  const opening='The clinician can discuss which option fits your findings.'
  const draft={opening,faq:structuredClone(faq)}
  const other={line:'Review costs.'}
  let calls=0
  await auditGuide({draft,other},{},'en',()=>[],async()=>{
    calls++
    return JSON.stringify({edits:[{id:0,text:'It costs USD 75.'},{id:2,text:'Free in 24 hours.'},{id:3,text:'Compare costs.'}]})
  },[],{opening:()=>opening,question:n=>n===0?[faq[0][0],faq[0][1]]:undefined})
  assert.equal(calls,1)
  assert.deepEqual(draft,{opening,faq})
  assert.equal(other.line,'Compare costs.')
  await assert.rejects(auditGuide({draft},{},'en',()=>['opening'],async()=>'{"edits":[]}', ['opening'],
    {opening:()=> 'This is not a verified replacement.',question:()=>undefined}),/SEMANTIC_REVIEW_FAILED/)
  await assert.rejects(auditGuide({draft},{},'en',()=>[],async()=>'{"edits":[',[],
    {opening:()=>opening,question:()=>undefined}),/SEMANTIC_REVIEW_FAILED/)
})

test('eligibility must be assessed before discussing the approach, without removing valid conversion advice',()=>{
  for(const [lang,method,invalid,valid] of [
    ['en','Knee surgery','If surgery is indicated, consider arthroscopy, otherwise consider open surgery.','If access is adequate, use arthroscopy. Otherwise an open procedure may be considered.'],
    ['zh','腰椎间盘切除术','保守治疗失败可以考虑微创，否则就可能要开放手术。','如果能充分显露，可用微创入路，否则医生可能建议开放手术。'],
  ] as const){
    const a=item(method,'')
    a.team.advancedAnswer=invalid
    a.budget.disease=lang==='zh'?'腰椎间盘突出':'Knee pain'
    distinguishApproach(a,lang)
    assert.notEqual(a.team.advancedAnswer,invalid)
    assert.match(a.team.advancedAnswer,/手术指征|if surgery is appropriate/i)
    a.team.advancedAnswer=valid
    distinguishApproach(a,lang)
    assert.equal(a.team.advancedAnswer,valid)
  }
})

test('a failed edit to one question pair keeps successful edits but is checked as a whole',async()=>{
  const a=item('Tonsil cancer surgery','The surgeon looks at the extent of the tumour, prior treatment and the effect on swallowing.')
  const faq=Array.from({length:5},()=>['',''])
  faq[4]=['What determines suitability?','The specialist reviews the available findings.']
  const other={text:'Old wording.'}
  let calls=0
  await auditGuide({draft:{faq},other},{standard:a.budget.standard},'en',()=>[],
    async()=>{
      calls++
      return JSON.stringify({edits:[{id:0,text:'How long must I stay in China?'},{id:1,text:'A visit lasts 3 days.'},{id:2,text:'Improved wording.'}]})
    },[],{question:index=>index===4?decisionCard(a,'en'):undefined})
  assert.equal(calls,1)
  assert.equal(other.text,'Improved wording.')
  assert.equal(faq[4][1],a.budget.standardDescription)
  assert.doesNotMatch(faq[4].join(' '),/days|stay in China/)
})

test('neither a malformed review nor a bad substitute can approve a report',async()=>{
  for(const body of ['{"edits":[','{"edits":[]}']){
    const faq=Array.from({length:5},()=>['',''])
    faq[4]=['How long do I stay in China?','It takes 3 days.']
    const original=structuredClone(faq)
    await assert.rejects(auditGuide({draft:{faq}},{},'en',()=>[],async()=>body,[],
      {question:()=>['Is this treatment suitable?','You will be cured in 8 days.']}),/SEMANTIC_REVIEW_FAILED/)
    assert.deepEqual(faq,original)
  }
})
