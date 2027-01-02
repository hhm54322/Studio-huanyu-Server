import {chargeContext,chargeChanges,type ChargeContext} from './chargeContext.js'
export {chargeContext,chargeChanges,type Stage,type ChargeContext} from './chargeContext.js'
import {cellProfile} from './cellScope.js'
import {cart} from './projects.js'
import {hasOtherSite} from './providerSheet.js'
import {paediatricRequest} from './serviceTopics.js'
import {caseFacts} from '../caseFacts.js'
import {topicFor} from './discovery.js'

export type Intent={
  treatment:string;condition:string;unit:string;quantity:number;population:'adult'|'child'|'unspecified'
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
  const treatment=isCell?'CAR-T':topicFor(need)??topic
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
  return {clinical,history,treatment,condition:cell?.disease??history?.diagnosis??(isCell?'unclassified':topic??treatment),unit:'course',quantity:1,
    population:paediatricRequest(birth,need)?'child':birth?'adult':'unspecified',
    context,restriction:negative||context.excludedB?'excluded':selected?'selected':'unspecified',
    knownSubtype:!!cell&&!cell.unspecified,constraints,purpose}
}
