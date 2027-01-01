import { z } from 'zod'
import { team } from './aningSchema.js'

// One contract for the original draft and the small correction request.
// A correction never echoes a malformed paragraph or asks for valid fields.
const card = { title: '短标题', description: '一句说明' }
const shape: Record<Exclude<keyof typeof team.shape, 'selection' | 'hospitals'>, unknown> = {
  roles: Array(5).fill(card),
  support: Array(2).fill({role:'岗位',department:'部门',duty:'协助事项',why:'原因'}),
  timeline: Array(4).fill({time:'阶段',title:'动作',description:'用途'}),
  duration:'行程安排', preparation:Array(5).fill({title:'已有资料',description:'用途，中文十八字内'}),
  optional:'与就诊问题有关的已有材料', background:'直接影响本次判断的病史信息', teamOverview:'先找哪类医生、能帮你判断什么', upgradeIntro:'待解决的问题',
  costFactors:'关键收费项', upgrade:'专业评估能帮助核对什么', quoteNote:'变动原因', requiredRecords:'收费评估受理条件',
  advancedQuestion:'患者关于备选技术的问题', advancedAnswer:'如何判断', family:'一句给家人的建议',
  requiredTests:'已有检查',teamCaption:'团队标题',rolesHeading:'分工标题',coordination:'协作方式',
}
// Administrative intake rules are supplied by reviewMaterials from the
// actual preparation list. Do not ask a clinical model to invent them.
const optionalKeys = new Set(['quoteNote','requiredRecords','requiredTests','teamCaption','rolesHeading','coordination'])
export function pathwayShape(fields?:string[]){
  return Object.fromEntries(Object.entries(shape).filter(([key])=>
    fields ? fields.includes(key) : !optionalKeys.has(key)))
}

const brief=z.string().trim().min(1).max(240)
const pair=z.union([
  z.object({title:brief,description:brief}).strict(),
  z.object({title:brief,purpose:brief}).strict().transform(v=>({title:v.title,description:v.purpose})),
  z.tuple([brief,brief]).transform(([title,description])=>({title,description})),
])
const sentence=z.union([
  brief, pair.transform(v=>v.title+' — '+v.description),
  z.object({description:brief}).strict().transform(v=>v.description),
])
const prose=z.union([sentence,z.array(sentence).min(1).max(6).transform(v=>v.join(' · '))])

// Only convert complete, equivalent representations. No placeholders, no
// loss of changes to a patient's clinical history and no truncating prose.
export function pathwayFields(value: unknown, fields?:string[]) {
  if (!value || Array.isArray(value) || typeof value!=='object') return value
  const out:Record<string,unknown>={...value}
  for (const key of ['background','upgrade','optional','requiredTests','requiredRecords']){
    if(typeof out[key]!=='object') continue
    const converted=prose.safeParse(out[key])
    if(converted.success)out[key]=converted.data
  }
  // Some providers volunteer a service requirement anyway. Preserve a useful
  // optional record, but never treat an invented prerequisite as a billable
  // medical decision or send it back for a second completion.
  if (Object.hasOwn(out, 'requiredRecords') && (
    !team.shape.requiredRecords.safeParse(out.requiredRecords).success ||
    /必须|需带齐|先备齐|先收集|带全|齐全后|才能申请|方可受理|must (?:bring|gather|collect|upload)|required (?:before|to apply)/iu.test(String(out.requiredRecords))
  )) delete out.requiredRecords
  // Equivalent action/purpose pairs occur in mixed-language JSON even
  // when all displayed values are in the requested language.
  if (Array.isArray(out.timeline)) out.timeline = out.timeline.map(step=>{
    if (!step || typeof step!=='object' || Array.isArray(step)) return step
    const pick = (keys:string[]) => {
      const matches=keys.filter(k=>Object.hasOwn(step,k) && typeof step[k]==='string' && step[k].trim())
      return matches.length===1 ? step[matches[0]] : undefined
    }
    const time=pick(['time','stage','时间','阶段'])
    const title=pick(['title','action','标题','动作'])
    const purpose=pick(['purpose','用途','目的'])
    const description=pick(['description','detail','说明','描述'])
    // A named phase is a usable heading when the description is
    // complete. The timeline already owns the chronological labels.
    if (time && description && !title && Object.keys(step).length===2 &&
        time.trim()!==description.trim() &&
        /行前|出发前|初诊|抵达|面诊|评估|复查|随访|后续|返程|回国|before travel|arrival|consultation|assessment|follow[- ]?up|later care|return home/i.test(time) &&
        !/\d|(?:一|二|三|四|五|六|七|八|九|十)(?:天|周|月|日)/u.test(time))
      return {time,title:time,description}
    if (!time || Object.keys(step).length!==3) return step
    if (title && (description || purpose)) return {time,title,description:description || purpose}
    if (!title && description && purpose && description!==purpose)
      return {time,title:description,description:purpose}
    return step
  })
  if (Array.isArray(out.preparation)){
    const materials=out.preparation.filter(v=>v!=null && v!=='')
    const all=z.array(pair).min(5).max(10).safeParse(materials)
    if(all.success){
      const cards=all.data.slice(0,5)
      const extra=all.data.slice(5).filter((v,i)=>!all.data.slice(0,i+5).some(r=>r.title===v.title&&r.description===v.description))
      if (!extra.length) out.preparation=cards
      else if ((!fields || fields.includes('optional')) && (typeof out.optional==='string' || out.optional==null)) {
        // Additional existing records belong in the design's "if available"
        // list. Keep each purpose intact. Reject overflow instead of clipping.
        const more=extra.map(r=>r.title+' — '+r.description)
        const combined=[out.optional,...more].filter(Boolean).join(' · ')
        if (team.shape.optional.safeParse(combined).success) {
          out.preparation=cards
          out.optional=combined
        }
      }
    }
  }
  return out
}
