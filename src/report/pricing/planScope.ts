import {cellProfile} from './cellScope.js'
import type {Request} from './planningTypes.js'

// Resolve restrictions from the patient's request, never from a suggested
// centre or a fee notice already attached to an older answer.
function cellIntent(need:string,birth?:string|null):Request|undefined{
  const p=cellProfile(need,birth)
  if(!p?.comparison||!p.listing||p.namedProduct||p.strictReview||p.poorFit||p.tooFew||
    /(?:不|没有|未曾|无)(?:再|出现)?复发|no (?:evidence of )?relapse|not relapsed|after infusion|回输后复查|已回输|医保报销|reimbursement/i.test(need))return
  const constraints=['adult example only','relapsed lymphoma','clinician must confirm a suitable subtype, target and prior therapy']
  if(p.lines!==undefined)constraints.push('prior lines: '+p.lines)
  if(p.transformed)constraints.push('histological transformation')
  return {condition:p.disease,treatment:'CAR-T',scope:'commercial-adult-lymphoma',unit:'course',quantity:1,
    constraints,alternatives:true,anchor:'cell-product',
    included:['workup','collection','cell-product','conditioning','infusion','inpatient-monitoring','routine-support'],
    excluded:['bridging','major-complications','extended-stay','travel']}
}

// Each procedure declares the scope its independent references actually
// cover. Ambiguous inputs continue through ordinary charge discovery.
const resolvers=[cellIntent]
export function planningIntent(need:string,birth?:string|null):Request|undefined{
  const matches=resolvers.map(resolve=>resolve(need,birth)).filter((v):v is Request=>!!v)
  return matches.length===1?matches[0]:undefined
}
