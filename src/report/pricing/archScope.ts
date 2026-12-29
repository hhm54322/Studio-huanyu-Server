import { complexImplant } from '../dentalKnowledge.js'
import type { GeneratedReport } from '../types.js'
import { terms, type Languages } from './unitLabels.js'

type Report = GeneratedReport['aning']
type Row = Report['budget']['medical'][number]
const arch=/半口|单颌|整颌|上颌|下颌|all[ -]?on[ -]?[46]|single.arch|full.arch|satu rahang|separuh rahang|arcada/i
const implant=/种植|植体|all[ -]?on[ -]?[46]|implan/i
const evaluation=/评估|assessment|avaliação|penilaian|evaluasi/i
const assessmentItem=/检查|方案|CBCT|全景片|examination|consultation|panoram|pemeriksaan|konsultasi|perundingan|exame|consulta/i
const conditional=/^按需另计|^only if|^jika perlu|^se necessário/i
const temporaryExcluded=/临时牙按材料另算|temporary teeth extra|prótese provisória à parte|gigi sementara (?:terpisah|berasingan)/i

// Rejection signatures for mixed historical catalogue bands. Never feed
// either endpoint into a quote. A numerical match alone is insufficient.
function crossedPackages(name:string,amount:Row['cny']) {
  if(!amount || !(complexImplant.test(name) || (implant.test(name) && arch.test(name)))) return false
  const [lo,hi]=amount
  return (lo===98000 && hi===128000) || (hi===298000 && [98000,128000,198000].includes(lo))
}
const assessment=terms('按初诊检查、影像和方案设计计费，不含种植及修复。','Initial examination, imaging and planning only. Implant placement and restoration are separate.','Hanya pemeriksaan awal, pencitraan dan perencanaan. Implan dan restorasi terpisah.','Pemeriksaan awal, pengimejan dan perancangan sahaja. Implan dan pemulihan berasingan.','Inclui apenas avaliação inicial, exames de imagem e planejamento. Implante e restauração à parte.')
const separate=terms('种植修复须按影像评估后的植体、基台及固定修复范围单独计费。','Implant restoration depends on the fixtures, abutments and fixed prosthesis selected after imaging.','Biaya restorasi bergantung pada implan, abutmen dan prostesis tetap yang dipilih setelah pencitraan.','Caj pemulihan mengikut implan, abutmen dan prostesis tetap yang dipilih selepas pengimejan.','O valor depende dos implantes, pilares e prótese fixa definidos após os exames de imagem.')
const temporary=terms('仅拔除无法保留的牙，临时修复按材料另计。','Only for teeth that cannot be saved. Temporary restoration materials are separate.','Hanya untuk gigi yang tidak dapat dipertahankan. Bahan restorasi sementara terpisah.','Hanya untuk gigi yang tidak boleh diselamatkan. Bahan pemulihan sementara berasingan.','Somente para dentes sem possibilidade de recuperação. Materiais da restauração provisória à parte.')

// Called by the shared projection for both live generation and detached
// archive reads. The ledger and the domestic comparison must change together.
export function reconcileArchScope(a:Report,lang:keyof Languages) {
  const b=a.budget
  const [base,other]=a.world.routes
  if (lang==='pt' && implant.test(b.standard) && /exclui exames iniciais.*coroa definitiva/i.test(b.standardNote) &&
      b.medical.some(r=>r.cny && /consulta e exame/i.test(r.item)) &&
      b.medical.some(r=>r.cny && /prótese definitiva/i.test(r.item))) {
    b.standardNote='Estimativa particular por arcada, com exames, cirurgia, implantes, próteses provisória e definitiva e revisões. Exclui enxertos e serviços em outras clínicas.'
    b.alternativeNote=b.alternativeNote?.replace(/mesma exclusão de/i,'exclui')
  }
  const mixed=crossedPackages(b.alternative,b.alternativeCny)
  const procedures=b.medical.filter(r=>crossedPackages(r.item,r.cny))
  const split=procedures.length===1 && evaluation.test(b.standard) && implant.test(b.alternative) && arch.test(b.alternative)
  if(!mixed && !split) return
  // A copied catalogue comparison can survive in the team narrative
  // even after both numeric columns are updated. Keep non-price guidance.
  if (a.team?.selection) {
    const quote=/(?:[¥￥$]|CNY|RMB|USD|人民币)\s*\d|\d[\d,.]*\s*(?:万元?|人民币|元|yuan|renminbi|dollars?|dólares)/iu
    const sentences=a.team.selection.split(/(?<=[。！？])|(?<=[.!?])\s+/u)
    const rest=sentences.filter(t=>!quote.test(t))
    if (rest.length!==sentences.length) a.team.selection=rest.join(lang==='zh'?'':' ').trim() || b.planComparison || separate[lang]
  }
  if(split) {
    const rest=b.medical.filter(r=>r!==procedures[0])
    const options=rest.filter(r=>conditional.test(r.note) || r.billing==='conditional')
    const exams=rest.filter(r=>!options.includes(r))
    if(!exams.length || exams.some(r=>!r.cny || !assessmentItem.test(r.item)) ||
       (b.extras?.length??0)+options.length>16 || !a.rate) return
    b.medical=exams
    b.extras=[...(b.extras??[]),...options.map(r=>({...r,cny:null,billing:'conditional' as const,
      ...(temporaryExcluded.test(r.note) ? {cny:null,note:temporary[lang]} : {})}))]
    b.standardDescription=exams.map(r=>r.item).join(lang==='zh'?'、':' · ')
    b.standardNote=assessment[lang]
    b.alternativeDescription=procedures[0].note
    b.alternativeNote=separate[lang]
    b.costAdvice=b.planComparison || separate[lang]
    b.message=b.message?.replace('按半口种植修复情景做自费估算','估算初诊检查和方案设计费用')
    if (b.guide?.captions?.length) b.guide.captions[0]=b.standard
    if (base?.currency==='CNY') {
      base.local=exams.reduce<[number,number]>((p,r)=>[p[0]+r.cny![0],p[1]+r.cny![1]],[0,0])
      base.usd=[Math.round(base.local[0]/a.rate),Math.round(base.local[1]/a.rate)]
      base.tech=b.standardDescription
      base.experience=assessment[lang]
      const faq=b.guide?.faq?.find(([q])=>/准备多少费用|how much should I budget|quanto devo reservar|berapa (?:biaya|kos)/i.test(q))
      const cost='CNY '+[...new Set(base.local.map(v=>v.toLocaleString('en-US')))].join('–')
      if(faq)faq[1]=b.standard+' '+cost+(lang==='zh'?'。':'. ')+separate[lang]
    }
    if(other?.currency==='CNY'){
      other.tech=b.alternativeDescription
      other.wait='—'
      other.experience=separate[lang]
      other.days=null
    }
  }
  b.alternativeCny=null
  b.alternativeNote=b.alternativeNote?.replace(/^[^；;。]*?(?:298,?000|29\.8万|128,?000|12\.8万)[^；;。]*[；;。]\s*/,'') || separate[lang]
  if(other?.currency==='CNY'){
    other.local=other.usd=null
    other.scores=[null,null,null,null,null]
  }
}
