import {z} from 'zod'

const code=z.string().trim().min(1).max(96)
const value=z.number().positive().finite().max(1e9)
export const amountPair=z.tuple([value,value]).refine(([a,b])=>a<=b)
const terms=z.array(code).nonempty().max(20)
export const estimate=z.object({
  kind:z.literal('estimate'),country:z.literal('CN'),currency:z.literal('CNY'),
  channel:z.literal('self-pay'),unit:code,quantity:z.number().int().positive(),
  site:z.literal('single-centre'),included:terms,excluded:terms,
  anchor:z.number().positive().max(1e9).nullable(),
  total:amountPair,
}).strict()
export const scenario=z.object({
  estimate,source:code,digest:z.string().regex(/^[a-f0-9]{64}$/),band:code,scope:z.string().length(64),
}).strict()
export type Scenario=z.infer<typeof scenario>
export type Estimate=z.infer<typeof estimate>
export type Request={
  condition:string
  treatment:string
  scope:string
  unit:string
  quantity:number
  included:string[]
  excluded:string[]
  constraints:string[]
  anchor:string|null
  // The patient hasn't chosen a hospital or medicine. No named quote is inferred.
  alternatives:boolean
}
export type Band={
  id:string
  anchor:[number,number]|null
  total:[number,number]
}
export type Reference={
  id:string;url:string;digest:string;checkedAt:string
  treatment:string;scope:string;unit:string;quantity:number
  included:string[];excluded:string[]
  precision:number;bands:Band[]
}
export function sameSet(a:string[],b:string[]){
  return a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(x=>b.includes(x))
}
export function sameScope(intent:Request,ref:Reference){
  return intent.treatment===ref.treatment&&intent.scope===ref.scope&&intent.unit===ref.unit&&
    intent.quantity===ref.quantity&&sameSet(intent.included,ref.included)&&sameSet(intent.excluded,ref.excluded)
}
