import {serviceTerms} from './planningSources.js'
import {publishedComponents} from './references.js'
import {chargeContext,type Intent} from './planScope.js'
import {courseContract,readIllustration} from './courseEstimate.js'
import {feeHash} from './feeLedger.js'

type Component=ReturnType<typeof publishedComponents>[number]
// The example describes a future, specified patient population, never a
// revised diagnosis for the patient. No phrase from the intake, fee from
// another institution, or price from this publication enters the service task.
function serviceIntent(r:Component,terms:string):Intent{
  const programme={id:r.id,provider:r.centre,department:r.department,channel:r.channel,product:r.product,indication:r.scope,facility:r.facility,ward:r.ward,terms}
  return {programme,illustration:true,treatment:r.treatment,condition:r.condition,quantity:1,unit:'course',
    population:'adult',knownSubtype:true,clinical:{disease:r.disease,course:'relapsed-or-refractory',subtype:r.condition},
    purpose:'course',restriction:'unspecified',constraints:['example-after-confirmed-eligibility'],
    context:chargeContext('')}
}
export function publishedScenario(i:Intent,available=publishedComponents()){
  if(i.programme||!i.clinical||i.clinical.course!=='relapsed-or-refractory'||i.duration||
    !courseContract(i)||i.context.ward.length||i.constraints.some(k=>!/^lines-\d+$/.test(k)))return
  const candidates=available.filter(r=>r.treatment===i.treatment&&r.disease===i.clinical?.disease&&
    (!i.knownSubtype||i.condition===r.condition))
  // Several alternatives need an explicit selection or a comparison.
  // Never resolve ambiguity by choosing the cheapest rate or first entry.
  if(candidates.length!==1)return
  const [component]=candidates
  const terms=serviceTerms(component.clinicalSource)
  if(!terms?.sections.inpatient||!terms.sections.billing)return
  return {component,request:serviceIntent(component,terms.digest)}
}
export function linkedIllustration(i:Intent){
  const example=publishedScenario(i)
  if(!example)return
  const {component,request}=example
  const services=readIllustration(request)
  if(!services||services.kind!=='services-only'||services.parts.some(v=>v.code==='product'))return
  // Each service belongs to this same centre, episode, medicine, channel
  // and clinical example. The updated component replaces only itself.
  const costs=services.cny.map(v=>v+component.cny)
  if(costs.some(n=>!Number.isSafeInteger(n)||n<=component.cny))return
  const amount:[number,number]=[costs[0],costs[1]]
  const proof={source:component.id,digest:component.digest,terms:request.programme!.terms,scope:services.scope,receipt:feeHash(services),
    product:component.cny,services:services.cny,duration:services.days,amount}
  return {component,services,proof}
}
