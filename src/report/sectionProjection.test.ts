import test from 'node:test'
import assert from 'node:assert/strict'
import { hospitalChoice, hospitalFields } from './hospitalFields.js'
import { team } from './aningSchema.js'
import { estimate } from './aningBudget.js'
import { projectBudget, projectPathway } from './sectionProjection.js'
import { pathwayFields } from './pathwayFields.js'
import { shortVisitAllowance } from './pricing/living.js'

function visit(){
  return estimate.parse({
    disease:'Knee symptoms',standard:'Orthopaedic consultation',standardNote:'One visit to review the available medical records.',
    alternative:'Follow-up',alternativeNote:'A later visit if needed.',alternativeBasis:'variable',alternativeCny:null,
    firstVisit:'After booking',stay:'Appointment only',course:'Consultation',
    message:'Ask what could explain the symptoms.',next:'Discuss the assessment.',uncertainty:'Which findings will change the plan?',
    medical:[{item:'One specialist consultation',cny:[520,750],note:'Review of available records.'}],
    living:shortVisitAllowance('en'),extras:[],costAdvice:'Ask about fees for further tests.',
    reminders:['One specialist visit.','Repeat tests may cost extra.','Travel is separate.'],
  })
}
const directory=[{name:'北京大学人民医院',city:'北京'}]
const care={...directory[0],department:'Orthopaedics'}

test('derive the selection from the same validated hospital, even if a separate selection is absent or malformed',()=>{
  const plan=visit()
  for(const selection of [null,[],{},undefined,['Visit the wrong hospital.'],{first:'Different clinic'}]){
    const result=hospitalFields({selection,hospitals:[care]},'en',plan,directory)
    const list=team.shape.hospitals.parse(result.hospitals)
    assert.deepEqual(list.map(h=>[h.name,h.city,h.doctors[0].department]),[[care.name,care.city,care.department]])
    const text=hospitalChoice(list,'en')
    assert.match(text,/Peking University People's Hospital/)
    assert.match(text,/Orthopaedics/)
    assert.doesNotMatch(text,/wrong|Different|[一-龥]/iu)
    assert(!list[0].fee&&!list[0].wait&&!list[0].volume)
  }
  for(const missing of ['name','city','department']){
    const result=hospitalFields({hospitals:[{...care,[missing]:null}]},'en',plan,directory)
    assert(!team.shape.hospitals.safeParse(result.hospitals).success)
  }
})

test('a translated or wrapped provider is matched as a pair with its city and retains its clinical detail',()=>{
  const provider={...care,name:"Peking University People's Hospital",city:'Beijing',tech:'Assess joint movement.'}
  for(const raw of [[provider],{hospitals:provider},{data:{result:{hospitals:[provider]}}}]){
    const result=hospitalFields(raw,'en',visit(),directory)
    const [entry]=team.shape.hospitals.parse(result.hospitals)
    assert.equal(entry.city,'北京')
    assert.equal(entry.name,'北京大学人民医院')
    assert.equal(entry.tech,provider.tech)
    assert(!entry.fee)
  }
  const conflicting=hospitalFields({hospitals:[{...provider,city:'Shanghai'}]},'en',visit(),directory)
  assert.notEqual(conflicting.hospitals?.[0]?.city,care.city)
})

test('recover only presentation fields of a known episode, keeping the usable steps, without changing the bill',()=>{
  const plan=visit(),before=structuredClone(plan)
  const specialist={title:'Consult the specialist',description:'Ask about knee stiffness.'}
  const original={roles:[specialist],timeline:[null,{...specialist,time:'Appointment'},null,null],preparation:[specialist]}
  const service=team.omit({hospitals:true,selection:true})
  for(const field of Object.keys(service.shape)){
    const out=pathwayFields({...original,[field]:null}) as Record<string,unknown>
    projectPathway(out,plan,'en','What might explain limited knee movement?',true)
    const result=service.parse(out)
    if(field!=='roles')assert.deepEqual(result.roles[0],specialist)
    if(field!=='preparation')assert.deepEqual(result.preparation[0],specialist)
    if(field!=='timeline')assert.equal(result.timeline[1].description,specialist.description)
    assert.equal(result.timeline.length,4)
    assert.equal(result.preparation.length,5)
    assert.equal(result.roles.length,5)
    assert.equal(result.support.length,0)
  }
  assert.deepEqual(plan,before)
  const empty={}
  projectPathway(empty,plan,'en','I need a specialist visit.',true)
  assert(!service.safeParse(empty).success)
})

test('bad cost prose cannot change the episode, erase a second bill, or reconstruct missing facts',()=>{
  for(const key of ['costAdvice','course','reminders','medical','standard','standardNote','alternativeCny','disease']){
    const plan=visit()
    const original={...plan,alternativeCny:[700,900]}
    const draft:Record<string,unknown>={...original}
    delete draft[key]
    projectBudget(draft,'en',true,true)
    const result=estimate.safeParse(draft)
    if(!['costAdvice','course','reminders'].includes(key)){
      assert(!result.success,key)
      continue
    }
    assert(result.success,key)
    assert.deepEqual(result.data.medical,original.medical)
    assert.deepEqual(result.data.alternativeCny,original.alternativeCny)
    assert.deepEqual(result.data.living,original.living)
  }
})
