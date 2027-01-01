import type { z } from 'zod'
import { team } from './aningSchema.js'
import type { estimate } from './aningBudget.js'
import { clinicalSite, resolveClinicalKey } from './clinicalNames.js'
import { referralCards } from './institutionalTeams.js'
import { patientCopy, patientLanguage } from './patientContext.js'
import { sectionFields } from './sectionRecovery.js'

type Plan=z.infer<typeof estimate>
type Entry=z.infer<typeof team>['hospitals'][number]
type Centre={name:string;city:string}
const row=team.shape.hospitals.element
const doctor=row.shape.doctors.element
const fields={name:'',city:'',department:'',level:'',volume:'',wait:'',fee:'',profile:'',tech:'',mdt:'',
  international:'',fit:'',reason:'',doctors:[{role:'',department:'',duty:'',why:''}]}
export const hospitalKeys=Object.keys(fields)
const optional=['levelLabel','volumeLabel','feeLabel','serviceLabel','highlight','choiceSummary','contacts'] as const
const text=(value:unknown)=>typeof value==='string'?value.trim():''
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)

// Only name + city + department establish a contact. A catchment area,
// hospital grade, generic speciality or the next row cannot fill a gap.
export function hospitalFields(raw:unknown,lang:string,plan:Plan,centres?:readonly Centre[]){
  const source=Array.isArray(raw)?{hospitals:raw}:sectionFields(raw,{hospitals:[fields]},['outputKeys','result','data'])
  const rows=source.hospitals
  if(!Array.isArray(rows)&&!record(rows))return {}
  const entries=Array.isArray(rows)?rows:[rows]
  const hospitals=entries.map(v=>{
    if(!record(v))return v
    const h=sectionFields(v,fields,[])
    const identity=row.pick({name:true,city:true}).safeParse(h)
    if(!identity.success)return h
    const site=identity.data
    if(centres)resolveClinicalKey(site,centres,lang)
    Object.assign(h,site)
    const people=Array.isArray(h.doctors)?h.doctors:record(h.doctors)?[h.doctors]:[]
    const valid=people.flatMap(person=>{
      const parsed=doctor.safeParse(person)
      return parsed.success?[parsed.data]:[]
    })
    const first=people[0]
    const department=text(h.department)||text(valid[0]?.department)||(record(first)?text(first.department):'')
    if(!department)return h
    const basic=lang==='zh'||lang==='en'?referralCards([{...site,department}],plan,lang)[0]:undefined
    if(valid.length)h.doctors=valid.slice(0,5)
    else if(basic)h.doctors=basic.doctors
    if(basic){
      for(const k of ['level','profile','tech','mdt','international','fit','reason'] as const){
        if(!row.shape[k].safeParse(h[k]).success)h[k]=basic[k]
      }
    }
    for(const k of optional)if(!row.shape[k].safeParse(h[k]).success)delete h[k]
    for(const k of ['fee','wait','volume'] as const)if(!row.shape[k].safeParse(h[k]).success)delete h[k]
    return h
  })
  return {hospitals}
}

// The overview is a projection of the accepted list, not a second
// independently generated choice of provider. Never read a proposed
// summary, list position or price to decide which department to display.
export function hospitalChoice(hospitals:Entry[],lang:string){
  if(!patientLanguage(lang)||!hospitals.length)throw Error('Missing clinical referral')
  const tx=patientCopy(lang)
  const named=hospitals.map(h=>{
    const name=clinicalSite(h.name,lang)?.name??h.name
    const department=h.doctors[0].department
    return name+' · '+department
  })
  const intro=hospitals.length===1?
    tx('可以先联系以下科室，了解初诊能解决什么问题。','Ask this team what the first appointment can establish.',
      'Pergunte a esta equipe o que a primeira consulta pode esclarecer.',
      'Tanyakan kepada tim ini apa yang dapat diketahui pada konsultasi pertama.',
      'Tanya pasukan ini tentang perkara yang boleh dinilai pada lawatan awal.'):
    tx('根据上面各科室的专长，先联系最能解答你当前问题的一家。','Start with the team whose focus best matches your main question.',
      'Comece pela equipe mais adequada à sua questão principal.',
      'Mulailah dengan tim yang paling sesuai dengan pertanyaan utama Anda.',
      'Mulakan dengan pasukan yang paling sesuai dengan persoalan utama anda.')
  const value=intro+' '+named.join(' / ')
  return team.shape.selection.safeParse(value).success?value:intro
}
