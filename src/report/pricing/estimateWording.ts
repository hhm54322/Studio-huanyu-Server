import {linkedIllustration} from './publishedExample.js'
import {courseContract,readIllustration,historicalExample} from './courseEstimate.js'
import type {Evidence} from './catalog.js'
import {feeHash} from './feeLedger.js'
import type {Intent} from './planScope.js'
import {methods} from './projects.js'

type Lang='zh'|'en'
type Proof=NonNullable<NonNullable<Evidence['assessment']>['planning']>
type Example={preview:string;coverage:string;proof:Proof}
const amount=(range:number[],lang:Lang)=>{
  const thousands=(n:number)=>n.toLocaleString('en-US')
  const wan=lang==='zh'&&range.every(n=>n>=10000&&n%100===0)
  const words=[...new Set(range)].map(n=>wan?String(n/10000):thousands(n))
  return (lang==='en'?'CNY ':'')+words.join(lang==='zh'?' 至 ':'–')+(lang==='zh'?(wan?' 万元':' 元'):'')
}
export function treatmentExample(i:Intent,lang:Lang,firstVisit=true):Example|undefined{
  const s=courseContract(i)
  if(!s||i.programme)return
  const zh=lang==='zh'
  const plan=readIllustration(i)
  if(!plan){
    const doc=historicalExample(i)
    if(!doc)return
    const date=new Date(doc.published)
    const when=zh?date.getUTCFullYear()+' 年 '+(date.getUTCMonth()+1)+' 月':
      date.toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})
    const price=doc.usd.toLocaleString('en-US')
    return {
      proof:{role:'historical-example',scope:s.key,record:doc.digest,source:doc.id,authority:doc.sections,
        currency:'USD',amount:[doc.usd,doc.usd],unit:'course',quantity:1},
      preview:zh?when+'公布的一份中国医院国际部匿名报价中，一次 CAR-T 疗程约 '+price+' 美元。你的病理亚型和靶点还需复核，适用制剂可能不同。下表只列初诊。':
        'In one anonymous Chinese hospital quote published in '+when+', a CAR-T course was about USD '+price+'. Your subtype and target markers can change the product options and cost. The table covers the first visit only.',
      coverage:zh?'该案例含采集、细胞制备、清淋、回输、住院监测、规定检查和部分副作用处置预留费。入院前评估、桥接治疗、延长住院、出院带药和差旅另计。':
        'The example included collection, manufacturing, conditioning, infusion, inpatient observation, tests and a reserve for side effects. Pre-admission assessment, bridging, extra days, take-home medicines and travel were separate.',
    }
  }
  if(plan.kind!=='conditional-self-pay')return
  const proof:Proof={role:plan.kind,scope:s.key,record:feeHash(plan),source:plan.response,authority:plan.authority,
    currency:plan.currency,amount:plan.cny,unit:plan.unit,quantity:plan.quantity,duration:plan.days}
  const cost=amount(plan.cny,lang)
  if(s.group==='cell'){
    const product=amount(plan.parts.find(p=>p.code==='product')!.cny,lang)
    const stages=plan.parts.filter(p=>p.code!=='product')
    const services=amount([0,1].map(k=>stages.reduce((v,p)=>v+p.cny[k],0)),lang)
    const alternative=linkedIllustration(i)
    if(alternative){
      const {component:r,proof:extra}=alternative
      const drug=amount([r.cny],lang),other=amount(extra.services,lang),episode=amount(extra.amount,lang)
      const separate=firstVisit?(zh?'下表单列初诊。':'The first visit is separate.'):
        (zh?'下表单列评估。':'The assessment is separate.')
      return {
        proof:{...proof,conditional:extra},
        preview:zh?'分型和靶点会影响预算。以'+r.scopeZh+'为例，若已接受至少两线治疗且医生确认适用'+r.productZh+'，按'+r.centreZh+'公布的国际患者药费约 '+drug+'、同院专用病房住院 '+extra.duration+' 天估算，其他医疗费约 '+other+'，一次疗程合计约 '+episode+'。'+separate:
          'The subtype and target markers affect cost. For example, if an adult with '+r.scopeEn+' qualifies for '+r.productEn+' after at least two lines of therapy, a course could cost about '+episode+'. This uses the international drug estimate of '+drug+' from '+r.centre+' and about '+other+' for care there, including '+extra.duration+' days in a dedicated ward. '+separate,
        coverage:zh?'另一种自费示例按制剂约 '+product+'、常规住院 '+plan.days+' 天估算，其他医疗费约 '+services+'，合计约 '+cost+'。两例均含治疗前检查、采集、清淋、回输和常规住院监测，桥接治疗、并发症处置及额外住院另计。':
          'A separate self-pay example totals about '+cost+', with '+product+' for the product and '+services+' for care including '+plan.days+' days of routine inpatient care. Both examples cover treatment tests, collection, conditioning, infusion and routine inpatient monitoring. Bridging therapy, complications and extra inpatient days are separate.',
      }
    }
    return {
      proof,
      preview:zh?'若分型、靶点和既往治疗符合条件，成人在中国自费做一次 CAR-T，按常规住院共 '+plan.days+' 天估算，治疗约 '+cost+'，已含制剂。'+(firstVisit?'下表单列本次初诊。':'下表单列本次评估。'):
        'If the subtype, target markers and treatment history support CAR-T, one self-pay course for an adult in China could cost about '+cost+', including the cell product and '+plan.days+' days of routine inpatient care. '+(firstVisit?'The table covers the first visit separately.':'The table covers the assessment separately.'),
      coverage:zh?'其中制剂费暂按 '+product+'估算，治疗前检查、采集、清淋、回输和常规住院监测合计约 '+services+'。制剂选择会影响总价，桥接治疗、并发症处置及延长住院另计。':
        'This assumes about '+product+' for the cell product and '+services+' for treatment tests, collection, conditioning, infusion and routine inpatient monitoring. The product choice affects the total. Bridging therapy, complications and extra days are separate.',
    }
  }
  const names={proton:['质子放疗','proton therapy'],carbon:['重离子放疗','carbon-ion radiotherapy'],
    imrt:['调强放疗','intensity-modulated radiotherapy'],...methods}
  const name=names[i.treatment as keyof typeof names]?.[zh?0:1]?.replace(/\/(次|单侧)$| per (procedure|side)$/i,'')
  if(!name)return
  if(s.group==='radiation')return {
    proof,
    preview:zh?'若评估后选择'+name+'，按成人门诊 '+plan.days+' 次照射估算，一疗程自费约 '+cost+'。下表单列本次评估。':
      'If recommended after assessment, an adult outpatient course of '+name+' with '+plan.days+' fractions could cost about '+cost+'. The table covers the assessment separately.',
    coverage:zh?'含模拟定位、计划设计与验证、照射和常规引导。住院、手术、药物治疗或额外加量另计。':
      'Includes simulation, planning, verification and treatment delivery. Admission, surgery, systemic therapy and extra boosts are separate.',
  }
  return {
    proof,
    preview:zh?'若评估后选择'+name+'，成人单部位手术按常规住院 '+plan.days+' 天估算，自费约 '+cost+'。下表单列本次评估。':
      'If recommended after assessment, '+name+' for an adult at one site with '+plan.days+' days in a shared ward could cost about '+cost+'. The assessment is listed separately.',
    coverage:zh?'含术前检查、手术麻醉、标准耗材和常规住院费用。特殊材料、重症监护、并发症处置或延长住院另计。':
      'Includes preoperative tests, surgery, anaesthesia, standard materials and routine inpatient care. Special devices, intensive care, complications and additional days are separate.',
  }
}
