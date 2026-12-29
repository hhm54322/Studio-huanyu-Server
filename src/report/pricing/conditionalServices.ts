import type {Episode, Language} from './episode.js'
import {cart} from './projects.js'
import {evaluationOnly} from '../comparisonScope.js'

// A condition on the whole fee can follow a unit. "Add contrast if
// indicated" does not make the entire CT conditional. Nor is "only if
// billed separately" an indication for another clinical service.
const indication=/^(?:só (?:se|quando)|(?:repetid[oa]s?|repetir|indicad[oa]s?) (?:só |apenas )?se|se (?:houver indicação|indicad[oa]s?|necessári[oa]s?)\b|mediante indicação|only (?:if|when)|(?:if|when) (?:clinically )?(?:indicated|required|needed|necessary)|(?:repeat(?:ed)?|performed|ordered|done) (?:only )?if|(?:jika|bila|apabila) (?:diperlukan|perlu|ada indikasi|diindikasikan|disarankan|doktor|dokter)|(?:diulang|dilakukan) (?:hanya )?(?:jika|bila|apabila)|按需使用|未必需要|非人人需要|可能为[零0]|若发生.{0,15}(?:才|时)|需要时才)/i
const qualifier=/^(?:sem |without |no |tidak |不含|不包括)|(?:separately (?:billed|charged)|cobrad[ao] à parte|dicaj berasingan|ditagih terpisah|另收|另计)/i
const ordered=/^(?:[^;,。；，]{1,64} )?(?:conforme indicação clínica|when clinically indicated|apenas por indicação médica|hanya atas (?:arahan|indikasi) (?:doktor|dokter))$/i
const complications=/^(?:并发症(?:处理|处置|救治)|急救备用|重症监护备用|(?:care for|management of|treatment of) (?:severe )?complications|complication (?:management|treatment)|reserva para complicações|tratamento de complicações|(?:penanganan|rawatan|perawatan) komplikasi)/i
export function onlyIfNeeded(item:string,note:string) {
  if(complications.test(item) && !/评估|筛查|检查|screen|assess|avaliação|penilaian|evaluasi/i.test(item))return true
  const parts=note.split(/[。；;，.!?\n]/)
  return parts.some((p,i)=>{
    const s=p.trim()
    // The antecedent of a later condition can be a follow-up, a second
    // test or a new investigation. Keep the initial examination intact.
    if(i && /^(?:repeat if|repetir se|repetid[ao]s? se|jika perlu |apabila perlu |按需使用)/i.test(s))return false
    return !qualifier.test(s) && (indication.test(s) ||
      (ordered.test(s) && !/plus | add |adicional|tambahan|extra /i.test(s)))
  })
}

// The clinical sources are indexed in wholeSources. Only private review
// receives conditions. No drug, collection or conditioning price can be
// inferred by splitting the cost of a course that includes bridging therapy.
const bridge=/桥接(?:治疗|处理|化疗)|bridging (?:therapy|treatment|chemotherapy)|(?:terapia|tratamento|quimioterapia) (?:de )?ponte|(?:terapi|rawatan|kemoterapi) (?:penghubung|jembatan|jambatan|perantara)/i
const notIncluded=/不含|未含|另计|不包括|排除|exclud|not included|separately|tidak termasuk|ditagih terpisah|dicaj berasingan|não inclui|à parte/i
const lymph=/清淋|淋巴(?:细胞)?清除|预处理化疗|lymphodeplet|conditioning chemotherapy|linfodeple|limfodeple|pengurangan limfosit/i
const collection=/细胞采集|单采|apheresis|cell collection|coleta|aférese|pengumpulan|pengambilan/i
const complication=/重症监护|ICU\b|intensive care|terapia intensiva|rawatan rapi|perawatan intensif/i
const hospital=/住院|admission|inpatient|hospitali[sz]|internação|rawat inap|kemasukan ke hospital/i
const reserve=/^(?:toxicity management|toxicidade|不良反应处理|毒性处理|penanganan toksisitas|rawatan ketoksikan)/i
const infusion=/回输|输注|infusion|infusão|\binfus\b|infusi/iu
const monitor=/监测|监护|monitoring|monitoramento|monitorização|pemantauan/iu
const reactionTreatment=/并发症(?:处置|治疗|处理)|(?:神经毒性|细胞因子风暴|不良反应)(?:处理|处置|治疗)|(?:management|treatment) of (?:toxicity|complications)|tocilizumab|托珠单抗|tratamento (?:de |da )?(?:toxicidade|complicações)|penanganan (?:toksisitas|komplikasi)|rawatan (?:ketoksikan|komplikasi)/iu
const care={
  zh:['细胞回输与住院观察','常规监测与支持','并发症治疗','不重复计入回输费已含的生命体征监护。'],
  en:['Cell infusion and observation in hospital','Routine monitoring and support','Treatment of complications','Excludes vital signs monitoring already covered by the infusion fee.'],
  pt:['Infusão e observação hospitalar','Monitoramento e suporte de rotina','Tratamento de complicações','Não inclui a monitorização dos sinais vitais já coberta pela taxa de infusão.'],
  id:['Infus sel dan observasi di rumah sakit','Pemantauan dan dukungan rutin','Penanganan komplikasi','Tidak termasuk pemantauan tanda vital yang sudah tercakup dalam biaya infus.'],
  ms:['Infusi sel dan pemerhatian di hospital','Pemantauan dan sokongan rutin','Rawatan komplikasi','Tidak termasuk pemantauan tanda vital yang sudah diliputi oleh caj infusi.'],
}
const duringInfusion=(item:string)=>infusion.test(item) &&
  !/pre[- ]?infusion|post[- ]?infusion|(?:输注|回输)[前后]|(?:antes|após) (?:a |da )?infusão/iu.test(item)
export const productOnly=/^(?:CAR[\s‑–-]?T(?:药品或制剂费|制剂费|药品费| cell product| product)|produto celular CAR-T|produk sel CAR-T)$/i
const wording={
 zh:{bridge:'桥接治疗',lymph:'清淋化疗',collection:'细胞单采',admission:'住院与常规监测',icu:'重症监护与并发症处置',ask:'请向接诊中心询问本项目的独立自费金额。'},
 en:{bridge:'Bridging therapy',lymph:'Lymphodepleting chemotherapy',collection:'Leukapheresis',admission:'Admission and routine monitoring',icu:'Intensive care and complication management',ask:'Ask the centre to quote this service separately from treatment needed only in certain cases.'},
 pt:{bridge:'Terapia de ponte',lymph:'Quimioterapia de linfodepleção',collection:'Leucaférese',admission:'Internação e monitoramento de rotina',icu:'Terapia intensiva e tratamento de complicações',ask:'Peça ao centro o preço deste serviço separado de eventuais tratamentos adicionais.'},
 id:{bridge:'Terapi penghubung',lymph:'Kemoterapi limfodeplesi',collection:'Leukaferesis',admission:'Rawat inap dan pemantauan rutin',icu:'Perawatan intensif dan penanganan komplikasi',ask:'Minta rincian biaya layanan ini secara terpisah dari terapi tambahan bila diperlukan.'},
 ms:{bridge:'Terapi penghubung',lymph:'Kemoterapi limfodeplesi',collection:'Leukaferesis',admission:'Kemasukan ke hospital dan pemantauan rutin',icu:'Rawatan rapi dan pengurusan komplikasi',ask:'Minta pusat rawatan menyatakan caj ini secara berasingan daripada rawatan tambahan yang mungkin diperlukan.'},
}
export function splitCellConditions(b:Episode,lang:Language){
  if(!cart.test(b.standard) || evaluationOnly(b.standard))return false
  const t=wording[lang]
  const [observed,support,management,separate]=care[lang]
  const hasInfusion=b.medical.some(row=>duringInfusion(row.item))
  let changed=false
  for (const row of b.medical){
    const name=row.item
    if(row.billing==='included' || row.billing==='conditional')continue
    if(row.cny && (monitor.test(name) || hospital.test(name)) && !lymph.test(name) && !collection.test(name)){
      // Routine observation and a contingent intervention cannot share
      // the price of a mixed bundle. Keep the required item in the ledger.
      const mixed=(row.note||'').split(/[;；。.!?]/).some(s=>reactionTreatment.test(s) && !notIncluded.test(s) &&
        !/另收|不计|未计入|without|separate fee|extra charge|paid separately|à parte|tambahan/iu.test(s)) ||
        /(?:CRS|ICANS).{0,42}按实际触发/.test(row.note)
      if(mixed){
        const extras=b.extras??=[]
        if(!extras.some(other=>reactionTreatment.test(other.item)))
          extras.push({item:management,cny:null,billing:'conditional',note:t.ask})
        row.item=hospital.test(name)?(duringInfusion(name)?observed:t.admission):support
        row.note=t.ask
        row.cny=null
        row.billing='separate'
        delete row.chartLabel
        changed=true
        continue
      }
      if(hasInfusion && !infusion.test(name) && monitor.test(name) && !row.note.includes(separate) &&
          /住院|常规|支持|inpatient|routine|supportive|rotina|suporte|rawat inap|rutin|hospital/iu.test(name+' '+row.note)){
        const end=lang==='zh'?(/[。]$/.test(row.note)?'':'。'):(/[.!?]$/.test(row.note)?' ':'. ')
        row.note=row.note.trim()+end+separate
        changed=true
      }
    }
    const bridging=bridge.test(name) || (!notIncluded.test(row.note) && bridge.test(row.note))
    const ward=hospital.test(name) && (complication.test(name) ||
      (complication.test(row.note) && !notIncluded.test(row.note) &&
       /含.{0,25}ICU|includes?.{0,28}(?:ICU|intensive care)|inclui.{0,30}terapia intensiva|termasuk.{0,32}(?:rawatan rapi|perawatan intensif)/i.test(row.note)))
    if(!bridging && !ward){
      if(reserve.test(name) && !/monitoring|监测|监护|monitoramento|pemantauan/i.test(name)) {
        row.billing='conditional'
        changed=true
      }
      continue
    }
    // This is a scope correction, not a proportional allocation of the charge.
    const mandatory=[...(lymph.test(name)?[t.lymph]:[]),...(collection.test(name)?[t.collection]:[]),...(ward?[t.admission]:[])]
    if(!mandatory.length){
      if (bridge.test(name) && !/产品|制剂|回输|输注|手术|product|surgery|infusion|produto|infusão|produk|pembedahan|infus/i.test(name)) {
        row.billing='conditional'
        changed=true
      }
      continue
    }
    const extras=b.extras??=[]
    for (const item of [...(bridging?[t.bridge]:[]),...(ward?[t.icu]:[])]){
      if(extras.some(r=>r.item===item || (item===t.bridge&&bridge.test(r.item))))continue
      extras.push({item,cny:null,billing:'conditional',note:t.ask})
    }
    row.item=mandatory.join(' + ')
    row.note=t.ask
    row.cny=null
    row.billing='separate'
    delete row.chartLabel
    changed=true
  }
  return changed
}
