import {chargeContext,chargeChanges,type ChargeContext} from './chargeContext.js'
export {chargeContext,chargeChanges,type Stage,type ChargeContext} from './chargeContext.js'
import {cellProfile} from './cellScope.js'
import {cart,hip,knee} from './projects.js'
import {hasOtherSite} from './providerSheet.js'
import {paediatricRequest} from './serviceTopics.js'
import {caseFacts} from '../caseFacts.js'
import {topicFor} from './discovery.js'

export type Intent={
  treatment:string;condition:string;unit:string;quantity:number;population:'adult'|'child'|'unspecified'
  illustration?:boolean;duration?:number
  programme?:{id:string;provider:string;department:string;product:string;indication:string;channel:string;facility:string;ward:'dedicated';terms:string}
  clinical?:{disease:string;subtype:string|null;course:'relapsed-or-refractory'|'not-specified'}
  history?:ReturnType<typeof billingHistory>
  context:ChargeContext;restriction:'unspecified'|'selected'|'excluded';knownSubtype:boolean
  constraints:string[];purpose:'visit'|'course'|'remaining'|'historic'|'specified'
}
// Forward only canonical facts, never patient narrative or free-text cost
// guesses. A procedure (for example, IMRT) is not the underlying diagnosis.
export function billingHistory(need:string){
  const h=caseFacts(need)
  const reported=h.reported.filter(d=>!h.denied.includes(d)&&!h.familyOnly.includes(d))
  const unambiguous=reported.length===1&&!h.conflictingHistory
  return {diagnosis:unambiguous?reported[0]:null,suspected:h.suspected,conflict:h.conflictingHistory,
    stage:unambiguous?h.stage:[],tnm:unambiguous?h.tnm:[],
    previous:h.prior,notReceived:h.notReceived,requested:h.requested}
}
export function planningIntent(need:string,birth?:string|null,topic?:string):Intent|undefined{
  const context=chargeContext(need)
  const cell=cellProfile(need,birth)
  const isCell=cart.test(need)
  let treatment=isCell?'CAR-T':topicFor(need)??topic
  // The discovery index includes several variants of joint replacement.
  // Its order must not silently turn a conventional operation into a robot-assisted one.
  const robot=/机器人|robot(?:ic)?[- ]?(?:assist(?:ed)?|guided)?/iu.test(need)
  if(!isCell&&hip.test(need)!==knee.test(need)){
    treatment=hip.test(need)?(robot?'robotHip':'hip'):(robot?'robotKnee':'knee')
  }
  if(!treatment)return
  const product=cell?.namedProduct
  const constraints:string[]=[]
  if(cell?.lines!==undefined)constraints.push('lines-'+cell.lines)
  if(cell?.transformed)constraints.push('transformed')
  // Forward a requested product by its clinical name only when actually
  // named. A missing brand is not permission to select one for the user.
  if(cell?.relma&&cell.namedProduct)constraints.push('mentions-relma-cel')
  if(cell?.namedProduct&&!cell.relma)constraints.push('specific-product')
  if(cell?.poorFit||cell?.tooFew)constraints.push('eligibility-limited')
  if(context.unconfirmedB)constraints.push('subtype-unconfirmed')
  if(context.targetConflict)constraints.push('target-not-confirmed')
  if(cell?.rejectedProduct)constraints.push('product-excluded')
  const negative=cell?.rejectedProduct||/不适用|不能用|拒绝|药物过敏|allergic to|not eligible for|cannot receive/i.test(need)
  const selected=!!product||(cell?cell.selectedSite:hasOtherSite(need))
  const purpose=context.historical?'historic':context.visits||cell?.strictReview?'visit':
    context.late||Object.values(context.stages).includes('completed')?'remaining':
    chargeChanges(context)||selected||negative||!cell&&isCell?'specified':'course'
  // The price task needs to know the disease even when the subtype is
  // unknown. Use the same normalised clinical facts as the consultation.
  const clinical:Intent['clinical']=cell?{
    disease:cell.myeloma?'multiple myeloma':cell.disease==='ball'?'B-cell acute lymphoblastic leukaemia':'lymphoma',
    subtype:cell.unspecified?null:cell.disease,
    course:cell.recurrent?'relapsed-or-refractory':'not-specified',
  }:undefined
  const history=cell?undefined:billingHistory(need)
  // A named firm quote is a different request from a planning estimate.
  // Do not generalise requests for a particular provider, negotiated rate,
  // specific location or a subset of the complete encounter.
  const exact=/只(?:需|想|要|看|接受|提供|问|了解){0,4}(?:医院|院方|正式|书面|准确)(?:报价|价格|收费)|不要估算|\b(?:no estimates?|binding quote|only (?:a |an? )?(?:formal|firm|written) (?:price|quote))\b/i.test(need)
  const techniques=[/质子(?!泵)|proton (?:beam|therap|radi)/i,/重离子|carbon[- ]ion/i,/调强(?:放射治疗|放疗)|\bIMRT\b/i]
  const ambiguity=techniques.filter(re=>re.test(need)).length>1||/翻修|再次手术|多节段|双侧|双髋|双膝|全身照射|(?:不想|不用|拒绝)(?:用)?机器人|(?:同时|联合).{0,8}(?:植入|切除|手术)|\b(?:bilateral|revision|multilevel|repeat operation|both knees|both hips|without a? ?robot|no robot|reirradiation|second course)\b/i.test(need)
  const counts=new Set([...need.matchAll(/(\d+)\s*(?:次(?:照射|放疗|放射治疗)|天(?:普通病房)?住院|fractions?\b|inpatient days?\b|days? in (?:a ward|hospital))|(?:住院|放疗|照射)(?:约|预计|共|计划)?\s*(\d+)\s*(?:天|次)/gi)]
    .map(m=>Number(m[1]||m[2])))
  const [duration]=counts
  const illustration=!exact&&!ambiguity&&counts.size<=1&&(!counts.size||duration>=1&&duration<=365)&&
    (cell?cell.comparison&&!cell.showOffer:!isCell&&!selected&&!(hip.test(need)&&knee.test(need)))

  return {clinical,history,...(illustration&&{illustration}),...(duration&&{duration}),treatment,condition:cell?.disease??history?.diagnosis??(isCell?'unclassified':topic??treatment),unit:'course',quantity:1,
    population:paediatricRequest(birth,need)?'child':birth?'adult':'unspecified',
    context,restriction:negative||context.excludedB?'excluded':selected?'selected':'unspecified',
    knownSubtype:!!cell&&!cell.unspecified,constraints,purpose}
}
