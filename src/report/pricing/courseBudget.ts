import { outsideGeneralClinic } from './selfPay.js'
import { withoutGenericRequest } from '../archiveStage.js'
import { sources } from './catalog.js'
import type { GeneratedReport } from '../types.js'
import { primary } from './clinicalResources.js'
import { courseSourceUrl, type CourseSource } from './courseSources.js'
import { currentReference, hasOtherSite } from './providerSheet.js'
import { replaceNotes, type Episode, type EpisodeEvidence, type Language } from './episode.js'

const imrt=/IMRT|调强(?:适形)?(?:放疗|放射治疗)|intensity.modulated|intensidade modulada/i
const proton=/质子|pr[oó]ton/i
const heavy=/重离子|碳离子|(?:carbon|heavy)[ -]ion|ion (?:berat|karbon)|íons? (?:de carbono|pesados?)/i
const beam=/照射|质子(?:放疗)?(?:治疗实施|核心疗程)|irradiation|pencil beam|penyinaran|irradiação/i
const incompatible=/大分割|立体定向|姑息|短程|复发|再照射|再次照射|二程|多疗程|混合照射|双疗程|全身照射|单次治疗|术中放疗|hypofraction|stereotactic|palliative|short.course|re.irradiation|recurren|second course|multiple courses|combined beam|hipofracion|retrata|recidiva|curso curto|hipofraks|kursus singkat|berulang|VMAT|TOMO|SBRT|SRS|IMPT/i
const special = (s: string) => outsideGeneralClinic(s) || /报价单|发票|账单|invoice|quotation/i.test(s)
const ordinary=/普通部|公立普通|公立三级|public (?:tertiary |hospital )?(?:general|ordinary)|hospital público|rumah sakit (?:umum|pemerintah)|hospital awam/i
const plan=/计划|定位|planning|simulation|plane[jr]amento|simula[cç]|perancangan|perencanaan/i
const legacy=/含北京照射(?:计价|封顶)示例\s*·\s*|仅基础照射按北京公示标准示例计算|照射按北京基本项计费上限演算|常规分割计价示例|含北京照射示例|不超过\s*\d+次时按\s*\d+次计/i
// Match only the retired comparison itself. Keep adjacent exclusions, even
// if more than one tariff or a translated discrepancy note was attached.
const retiredIntro=/(?:仅核对基本项收费上限。|按预算假设\s*\d+\s*次核算基本项，非治疗建议。|Base cap only\.|Hanya batas biaya dasar\.|(?:Hanya )?Had (?:caj )?asas sahaja\.|Apenas o limite da tarifa básica\.|(?:Illustrative billing only|Hanya contoh penagihan|Contoh pengebilan sahaja|Apenas exemplo de (?:cobrança|faturamento)),?\s*\d+\s*(?:sessions?|sessões|sesi|kali)\.|(?:tarif|caj).{0,16}(?:ilustrasi|contoh).{0,28}\d+\s*(?:sesi|kali)\.)/
// Compare on the retired annotation format, never on a finite set of
// city names. An issuer can include a parenthesized hospital or subdistrict.
const retiredRate=/[^。.!?；;，,、\n¥￥$]{1,125}?(?:[¥￥$]|CNY|RMB)\s*\d+(?:[,.]\d+)*/
const retiredWarning=/(?:与部分公示标准有差异，请核实分割方式、加收及接诊渠道。|Difference: verify add-ons, fractionation and payer\.|Ada perbedaan\. Periksa biaya tambahan, fraksinasi, dan pihak pembayar\.|Terdapat perbezaan\. Semak caj tambahan, fraksinasi dan pihak pembayar\.|Beza: sahkan tambahan, pembahagian dos dan (?:pihak )?pembayar\.|Há divergência\. Verifique os adicionais, o fracionamento e o responsável pelo pagamento\.)/
const capComparison=new RegExp(
  '\\s*'+retiredIntro.source+'\\s*'+retiredRate.source+'(?:[、，,]\\s*'+retiredRate.source+')*[。. ]?(?:\\s*'+retiredWarning.source+')?', 'gi',
)
const excluded=/(?:[不未](?:包)?含|排除|除外|[不未]包括|非(?:常规)?(?:特需|国际部)|exclud(?:es?|ing)|not includ|without |sem |não inclui|tidak termasuk|mengecualikan|tanpa )[\s\S]*?(?=[。.;；]|[，,]\s*(?:但|另|并|也|包含|含|包括|but\b|includ)|$)/gi
const offered=(s:string)=>s.replace(excluded,'')
export const withoutRateComparison=(s:string)=>s.replace(capComparison,'').trim()
const joins=/定位|计划|化疗|门诊|住院|检查|支持|加收|麻醉|引导|混合|复查|成像|影像|含其他|planning|simulation|inpatient|imaging|support|assessment|admission|package|hospital|combo|combined|quimio|avaliação|pemeriksaan|termasuk|套餐|打包/i

const prefix=/^(?:含北京照射(?:计价|封顶)示例\s*·\s*|仅基础照射按北京公示标准示例计算，其他项目为估算；不代表医院报价或治疗建议。|照射按北京基本项计费上限演算。)/
const words={
  zh:{
    single:'按公立医院普通部自费、同一适应证一个完整质子疗程估算。',
    proton:'仅含一个完整疗程的质子照射。定位、计划和检查另列。',
    missing:'需按照射技术、分次和加收项目向放疗中心询价。',
  },
  en:{
    single:'Self-pay estimate for one complete proton course for one indication in a public general department.',
    proton:'Estimate for one complete course of proton irradiation only. Simulation, planning and tests are separate.',
    missing:'Ask the centre for the technique, number of fractions and surcharges.',
  },
  ms:{
    single:'Anggaran bayaran sendiri bagi satu kursus proton lengkap untuk satu indikasi di jabatan biasa hospital awam.',
    proton:'Anggaran kos sinaran proton satu kursus lengkap sahaja. Simulasi, perancangan dan ujian berasingan.',
    missing:'Semak teknik, bilangan pecahan dan caj tambahan dengan pusat radioterapi.',
  },
  id:{
    single:'Perkiraan biaya pribadi untuk satu rangkaian proton lengkap bagi satu indikasi di layanan umum rumah sakit pemerintah.',
    proton:'Perkiraan biaya satu rangkaian penyinaran proton lengkap saja. Simulasi, perencanaan dan tes terpisah.',
    missing:'Tanyakan teknik, jumlah fraksi dan biaya tambahan kepada pusat radioterapi.',
  },
  pt:{
    single:'Estimativa particular para um ciclo completo de prótons para uma indicação na ala geral de um hospital público.',
    proton:'Estimativa para um ciclo completo de irradiação com prótons. Simulação, planejamento e exames à parte.',
    missing:'Peça ao centro os valores segundo a técnica, o número de frações e os adicionais.',
  },
}

const specifiedDose=/大分割|低分割|每次剂量|单次剂量|部分疗程|多个疗程|每次\s*\d|仅\s*(?:\d+|[一二三四五六七八九])次|(?:\d+(?:\.\d+)?)\s*Gy|hypofraction|boost only|sessão única|pecahan besar|fraksi besar/i
const bound=/正式报价|书面报价|收据|发票|价格清单|结算单|账单显示|按院方|门诊公示|医院公示|医院报价|医院价目|专属报价|accepted quote|hospital (?:quote|quotation|tariff)|price sheet|invoice|hospital bill|sebut harga hospital|penawaran rumah sakit|cotação do hospital/i
const namedInstitution=/(?:协和|同济|瑞金|华山|仁济|中山|肿瘤|华西|附属|总|第一|第二|第三|四五[一二])医院|[\p{Script=Han}]{2,12}(?:医学中心|医学院附属)|\b(?:at|from)\s+(?:the\s+)?[\p{Lu}][\p{L} .-]{1,60}\s+(?:Hospital|Clinic|Centre|Center)\b/u
// Some old records stored an explicitly labelled billing ceiling in
// the amount column. It has no patient quantity. Strip that illustration
// only in a working copy, never a named, independently priced line.
export function withoutIllustrativeLimit<T extends Pick<Episode,'standard'|'standardNote'|'medical'>>(b:T): T {
  if (!prefix.test(b.standard) || !prefix.test(b.standardNote || '') || !imrt.test(b.standard)) return b
  const priced = b.medical.filter(r=>r.cny)
  if (priced.length !== 1) return b
  const [row]=priced
  if (!beam.test(row.item) || joins.test(row.item) || !/常规分割计价示例/.test(row.note) ||
      !/仅演示达到计费上限时的费用/.test(row.note) || !/不代表实际账单/.test(row.note) ||
      /实际付款|实际收费|正式报价|已支付|已缴|票据|发票|收据/.test(row.note)) return b
  return { ...b, standard:b.standard.replace(prefix,''), standardNote:b.standardNote?.replace(prefix,''),
    medical:b.medical.map(r=>r===row ? {...r,cny:null,note:''} : r) }
}

function conventionalCount(need:string, scope:string, note:string, count:number|null|undefined, example:boolean){
  const plan=[need,scope,offered(note)].join(' ')
  if(specifiedDose.test(plan))return
  const declared=Array.from(need.normalize('NFKC').matchAll(/(\d+)\s*(?:次(?:照射|放疗|治疗|分割)?|(?:fractions?|sessions?|fraksi|pecahan|sessões)\b)/gi))
  if(declared.length>1 || /[0-9]\s*(?:到|至|[-–~])\s*[0-9]+\s*(?:次|fractions?|sessions?)|[一二三四五六七八九十百]+次(?:照射|放疗|分割)/i.test(need))return
  // An explicit course length in the chosen scope outranks a generic
  // example. Never infer a fraction count from a billing limit in the note.
  const inScope=[scope,offered(note)].join(' ').normalize('NFKC')
    .replace(/(?:计费(?:上限)?|最多收费|收费上限|封顶|bill(?:ing|able) (?:limit|cap)|charged for|billed for)\s*(?:为|是|of|at)?\s*\d+\s*(?:次|(?:fractions?|sessions?)\b)/gi,'')
  if(/\d\s*(?:至|到|[-–~])\s*\d+\s*(?:次|fractions?|sessions?)/i.test(inScope))return
  const sessions=[...inScope.matchAll(/(?<!\d|计费\s*)(\d+)\s*(?:次\s*(?:IMRT\s*)?(?:照射|放疗|分割)|(?:fractions?|sessions?)\b)/gi)]
  const amounts=new Set(sessions.map(r=>Number(r[1])))
  if(declared.length)amounts.add(Number(declared[0][1]))
  if(amounts.size>1)return
  const stated=amounts.values().next().value
  if(stated!==undefined && count!=null && count!==stated)return
  const conventional=/常规分割|standard fractionation|conventional fractionation|fracionamento convencional|fraksinasi konvensional|pecahan konvensional/i.test(plan)
  if(stated!==undefined && !conventional)return
  const n=stated ?? count ?? (primary(need) && example ? 33 : undefined)
  if(n===undefined || !Number.isSafeInteger(n) || n<1 || n>365)return
  // Without an explicitly conventional plan only the verified example is
  // applicable. The tariff's billing limit never determines a session count.
  if(!conventional && !(primary(need) && example && n>=33 && n<=35))return
  return n
}

// An estimated amount cannot bypass a known cap. Only independently
// itemised conventional basic delivery qualifies, never a package, planning,
// additional guidance, a different fractionation, or the cost of a course.
const basicDelivery=/(?:基础|基本)照射|basic (?:imrt |beam )?(?:irradiation|delivery)|irradiação básica|penyinaran (?:asas|dasar)/i
function separateBasic(row: Episode['medical'][number]){
  const text=offered(row.item+' '+(row.note??'').replace(capComparison,''))
  return imrt.test(row.item) && basicDelivery.test(text) && !/(?:套餐|打包|定位费|计划费|含加收|含影像引导|含图像引导|bundle|package|including (?:planning|guidance)|together with|pacote|pake[dt])/i.test(text)
}

export function courseLookups(raw: unknown, complaint?:string|null){
  const r=raw as GeneratedReport|undefined
  const b=r?.aning?.budget
  const refs:CourseSource[]=[]
  if(!r || !b?.standard || !Array.isArray(b.medical))return {refs,beijing:false}
  const interest=complaint || r.need || ''
  if(proton.test(b.alternative)||heavy.test(b.alternative)||proton.test(interest)&&heavy.test(interest))refs.push('nhsaProton')
  if(!b.medical.some(x=>beam.test(x.item)))return {refs,beijing:false}
  const beijing=imrt.test(b.standard) && (legacy.test(b.standard+' '+b.standardNote) ||
    b.medical.some(row=>beam.test(row.item) && legacy.test(row.note)) ||
    b.medical.some(row=>beam.test(row.item) && (!row.cny || separateBasic(row))) || r.aning.pricing?.budgetBasis?.source==='bj')
  if(beijing && primary(interest))refs.push('npcStandardCourse')
  if(proton.test(b.standard) && ordinary.test(b.standardNote) && !refs.includes('nhsaProton'))refs.push('nhsaProton')
  return {refs,beijing}
}
// An ordinary clinic may publish a ceiling for one service. It does not
// establish an individual treatment schedule or a charge for all care.
const referenceIntro = {
  zh:'北京公立医院普通部常规分割调强放疗的基础照射费，每个疗程最高为',
  en:'For conventional IMRT in a Beijing public hospital general department, basic radiation delivery is capped at CNY ',
}
function generalServiceTitle(s:string) {
  // Only an unqualified ordinary service may carry a city illustration.
  // A named centre or a geographical qualifier is not an open enquiry.
  const title=s.replace(prefix,'').normalize('NFKC').trim()
  const generic=title
    .replace(/(?:中国)?(?:公立(?:三级(?:甲等)?|三甲)?医院(?:普通部)?|公立(?:三级|三甲)|普通部|普通门诊)/g,'')
    .replace(/\b(?:(?:a |the )?(?:public |tertiary |general |ordinary )+(?:hospital|department|clinic))\b/gi,'')
  if(hasOtherSite(generic))return false
  return !/(?:院区|分院|医院|诊所|\b(?:hospital|centre|center|clinic)\b)/i.test(generic) &&
    !/^[\u4e00-\u9fff]{2,12}(?=(?:公立|普通部|三甲))/u.test(title.replace(/^(?:中国|国内|在华)/,'').replace(/^公立(?:三级(?:甲等)?|三甲)?医院/,''))
}
function basicReference(lang:'zh'|'en', amount:number) {
  const value=amount.toLocaleString('en-US')
  return referenceIntro[lang]+value+(lang==='zh'
    ? '元。实际费用取决于照射次数，影像引导等加收项目另计。'
    : ' per course. The actual cost depends on the number of sessions. Image guidance and other surcharges are separate.')
}

export function reconcileCourse(b:Episode,lang:Language,e:EpisodeEvidence|undefined,need:string){
  const t=words[lang]
  // Old tariff comparisons were appended to both planning and delivery rows.
  // They are not the origin of an independently itemised estimate.
  for(const row of b.medical)if(row.note)row.note=row.note.replace(capComparison,'').trim() || row.item
  const oldReference=b.medical.filter(r=>r.note && Object.values(referenceIntro).some(s=>r.note.startsWith(s)))
  for(const r of oldReference) {
    r.cny=null
    r.note=t.missing
  }
  if(!e)return oldReference.length>0
  const previous=e.budgetBasis?.source
  const standard=imrt.test(b.standard)
  const particle=proton.test(b.standard)
  if(!standard && !particle || e.budgetBasis?.basis==='tariff')return false
  const prior=legacy.test([b.standard,b.standardNote,...b.medical.map(r=>r.note)].join(' '))
  const prequalified=previous==='bj'||previous==='nhsaProton'
  const units=b.medical.filter(x=>beam.test(x.item) && (standard?imrt:proton).test(x.item))
  if(!prior && !prequalified && !particle && !units.some(r=>!r.cny || separateBasic(r)))return false
  const obsolete='费用描述涉及不同收费渠道，未取得同一渠道报价，请分别向普通部和国际门诊询价。'
  if(b.standardNote?.startsWith(obsolete)){
    const text=b.standardNote.slice(obsolete.length)
    if(/普通部[、，]\s*国际患者/.test(text) && !special(offered(text)))b.standardNote=text
  }
  const bNote=b.standardNote??''
  const scope=offered(b.standard+' '+bNote)
  const selfPay=ordinary.test(scope) || prior || prequalified
  const separate=units.length===1 && !joins.test(units[0].item) &&
    b.medical.some(x=>x!==units[0] && plan.test(x.item)) &&
    !b.medical.some(x=>x!==units[0] && beam.test(x.item) && (imrt.test(x.item)||proton.test(x.item)))
  const count=b.imrtSessions
  const issued=[b.standard,bNote,...b.medical.map(r=>r.item+' '+r.note)].join('。')
  const tied=namedInstitution.test(issued) || bound.test(issued.replace(/(?:不是|并非|未取得|未获|不代表|非|没有)(?:接诊)?(?:医院|院方)?(?:正式|书面)?报价|not (?:a |an )?(?:formal )?hospital (?:quotation|quote)/gi,''))
  const ordinaryScope=!tied && !hasOtherSite(need) && !special(scope+' '+need) &&
    !b.medical.some(r => outsideGeneralClinic(r.item, offered(r.note || ''))) && selfPay &&
    !incompatible.test(b.standard+' '+need) && separate && !/再照射|复发|姑息|追加疗程|2个疗程|短程|大分割|多疗程/.test(scope) &&
    !/疾病未定|国际特需|特需价格|正式报价单|实际账单金额|专属报价|fixed quote|hospital quotation/i.test(scope) &&
    !b.medical.some(r=>/医院公示|医院报价|医院价目|hospital (?:quote|tariff)|(?:上海|北京|烟台|济宁|益阳|常德).{0,12}(?:收费|公示|参考价)/i.test(r.note) && r!==units[0])
  const eligible=!!need && ordinaryScope
  // Retire the old presentation before applying any current calculation, even
  // when today’s data or the patient's requested channel makes it ineligible.
  if(prior){
    b.standard=b.standard.replace(prefix,'')
    b.standardNote=bNote.replace(prefix,'')
  }
  const source=(id:CourseSource)=>e.references?.find(r=>r.id===id && currentReference(r,courseSourceUrl(id,r.url)))
  const target=units[0]
  if(ordinaryScope && standard && !particle && !/碳离子|重离子|立体定向|carbon.ion/i.test(b.standard)){
    const doc=e.records?.find(r=>r.id==='bj' && r.date===sources.bj.date && currentReference(r,sources.bj.url))
    const rows=doc?.items.filter(x=>x.source==='bj' && x.method==='imrt' && x.code==='LADZ0003' &&
      x.currency==='CNY' && x.unit==='session' && x.amount===1900 && x.maxUnits===24)
    // Discard the inverted cap formula without losing the independently
    // stated fractionation method. The tariff never supplies the dose count.
    // A retired per-session price example was sometimes embedded in the
    // row. It is neither a prescription nor part of the selected plan.
    const method=target.item+' '+target.note
      .replace(/不超过\s*\d+次时按\s*\d+次计/g,'')
      .replace(/约?\s*\d+\s*(?:至|到|[–~-])\s*\d+次[、，]\s*每次[^。；\n]{1,45}模型估算/g,'')
    const qty=conventionalCount(need,scope,method,count,!!source('npcStandardCourse'))
    const bundled=/套餐|打包|专属|私立|限价合同|(?:含|包括)(?:定位|计划|图像|影像|加收)|bundle|package|combined|includes? (?:planning|simulation|guidance)/i.test(offered(method))
    // A form-only archive lacks a clinical request. Keep the delivery
    // charge out of the subtotal, even when we know a basic tariff. Show
    // that tariff solely for the actual modality and general channel.
    if(!need && (lang==='zh'||lang==='en') && doc && rows?.length===1 &&
        (prior || prequalified || !target.cny) && ordinary.test(scope) &&
        !specifiedDose.test(method) && !incompatible.test(offered(issued)) &&
        !bundled && generalServiceTitle(b.standard)) {
      target.cny=null
      target.note=basicReference(lang,rows[0].amount * rows[0].maxUnits!)
      e.budgetBasis={kind:'partial',source:doc.id,checkedAt:doc.checkedAt,digest:doc.digest}
      return true
    }
    if(eligible && !bundled && doc && rows?.length===1 && qty &&
        (prior||prequalified||!target.cny||separateBasic(target))){
      const billed=Math.min(qty,rows[0].maxUnits!)
      // A municipal maximum permits lower actual charges. Even when the
      // number of fractions is known it cannot supply an invoice amount.
      target.cny=null
      target.note=(lang==='zh'||lang==='en')
        ? basicReference(lang,rows[0].amount*rows[0].maxUnits!)+' '+
          (lang==='zh'?'若照射'+qty+'次，基础照射最多计费'+billed+'次。':
           'For '+qty+' sessions, at most '+billed+' basic sessions are billable.')
        :t.missing
      e.budgetBasis={kind:'partial',source:doc.id,checkedAt:doc.checkedAt,digest:doc.digest}
      return true
    }
  }
  if(eligible && particle && !standard && !/重离子|carbon.ion/i.test(b.standard) &&
    !/短程|立体定向|补量|仅一次照射|单次(?!完整|全疗程)|二次照射|boost|single session|\b\d{1,2}\s*(?:fractions|sessions)\b|\d{1,2}次照射/i.test(offered([need,b.standardNote,target.note].join(' '))) &&
    (/全程|完整|根治|疗程|治疗期|期内复查|course|curso|ciclo|kursus|rangkaian/i.test(scope+' '+target.item+' '+offered(target.note)) ||
      /总疗程|完整疗程|full course|complete course|curso completo|ciclo completo|kursus penuh|rangkaian lengkap/i.test(b.course ?? '') &&
      /含[^。；]*照射|includes?.{0,40}irradiation|inclui.+irradiação|termasuk.{0,38}penyinaran/i.test(scope)) &&
    !b.medical.some(r=>r!==target && /图像引导|影像引导|固定费|IGRT|image.guidance|beam delivery/i.test(r.item))){
    const doc=source('nhsaProton')
    // The NHSA explicitly describes an approximate full-course amount.
    // A local ceiling, a single fraction or an admission total is insufficient.
    const unbound=/情景|估算|暂估|估计|按.{0,24}估|未定|未确认|待确认|浮动|estimate|scenario|perkiraan|anggaran|estimativa/i.test(target.note)
    const extras=/加收|特殊|另加|含化疗|含定位|含住院|extra fee|surcharge|includes? (?:planning|admission)/i.test(offered(target.note))
    if(doc && !extras && (!target.cny || prequalified || unbound)){
      target.cny=[170000,170000]
      target.note=t.proton
      replaceNotes(b,t.single)
      e.budgetBasis={kind:'self-pay',source:doc.id,checkedAt:doc.checkedAt,digest:doc.digest}
      return true
    }
  }
  if(prior||prequalified||oldReference.length){
    for(const row of b.medical)if(legacy.test(row.note)||row===target){
      row.cny=null
      row.note=t.missing
    }
    e.budgetBasis={kind:'partial'}
    return true
  }
  return false
}

// Independent estimates for a common consultation can be compared. Two
// different treatment modalities never form the ends of one price range.
// A published upper bound must remain prose, never an amount in a total.
const particleCopy={
  zh:['先请放疗科根据病理、分期和影像判断两种技术是否适用。','如果适合做粒子放疗，公立医院一个疗程的参考费用为质子约 17 万元，重离子在 20 万元以内。可请接诊中心确认是否另收评估、定位和计划费。','请接诊中心按适用技术分别列出评估和治疗费用。','重离子放疗评估与完整疗程','质子放疗评估与完整疗程'],
  en:['Ask the radiation oncology team to review your pathology, stage and scans for each option.','If suitable, one course at a public hospital is about CNY 170,000 for proton therapy or up to CNY 200,000 for heavy-ion therapy. Ask whether assessment, simulation and planning are included.','Ask the centre to price assessment and treatment separately for each suitable technique.','Assessment and a full course of heavy-ion radiotherapy','Assessment and a full course of proton radiotherapy'],
  ms:['Minta pakar radioterapi menilai laporan patologi, tahap penyakit dan imej bagi setiap pilihan.','Anggaran kos satu kursus radioterapi di hospital awam ialah kira-kira CNY 170,000 untuk proton dan sehingga CNY 200,000 untuk ion berat. Ini untuk radioterapi sahaja.','Minta pusat rawatan mengasingkan kos penilaian dan rawatan bagi setiap teknik yang sesuai.','Penilaian dan satu kursus penuh radioterapi ion berat','Penilaian dan satu kursus penuh radioterapi proton'],
  id:['Minta dokter radioterapi menilai hasil patologi, stadium, dan pencitraan untuk setiap pilihan.','Perkiraan biaya satu rangkaian radioterapi di rumah sakit pemerintah sekitar CNY 170,000 untuk proton dan hingga CNY 200,000 untuk ion berat. Angka ini hanya mencakup radioterapi.','Minta pusat layanan merinci biaya evaluasi dan terapi secara terpisah untuk setiap teknik yang sesuai.','Evaluasi dan satu rangkaian lengkap radioterapi ion berat','Evaluasi dan satu rangkaian lengkap radioterapi proton'],
  pt:['Peça à equipe de radioterapia que avalie a patologia, o estágio e as imagens para cada opção.','A estimativa para um ciclo de radioterapia em um hospital público é de cerca de CNY 170.000 com prótons e até CNY 200.000 com íons pesados. Os valores cobrem apenas a radioterapia.','Peça ao centro os custos separados da avaliação e do tratamento para cada técnica indicada.','Avaliação e ciclo completo de radioterapia com íons pesados','Avaliação e ciclo completo de radioterapia com prótons'],
}
const particleCourseTitle = {
  zh:'质子或重离子放疗（一个疗程）',
  en:'Proton or heavy-ion therapy (one course)',
  ms:'Radioterapi proton atau ion berat (satu kursus)',
  id:'Radioterapi proton atau ion berat (satu rangkaian)',
  pt:'Radioterapia com prótons ou íons pesados (um ciclo)',
}
const particleAssessment = {
  zh:'粒子放疗适用性评估',
  en:'Assessment for particle therapy',
  ms:'Penilaian kesesuaian radioterapi zarah',
  id:'Penilaian kelayakan radioterapi partikel',
  pt:'Avaliação para radioterapia com partículas',
}
const consultTitle=/(?:评估(?:情景|方案)?|assessment|evaluation|avaliação|penilaian|evaluasi)$/i
const fullDelivery=/含[^；。]{0,38}(?:全疗程|照射|治疗实施)|包括[^；。]{0,32}治疗|includes?.{0,42}(?:irradiation|radiation delivery|full course)|inclui.{0,34}irradiação|(?:termasuk|meliputi).{0,38}penyinaran/i
const commonReview=/(?:不含|不包括|未含)(?:实际|后续|正式|完整)?(?:放疗|粒子|质子|重离子)?(?:全?疗程)?(?:治疗|照射)|仅含(?:评估|复核)|只含评估|exclud(?:ing|es) (?:treatment|irradiation)|assessment only|sem irradiação|apenas avaliação|tanpa penyinaran|hanya (?:untuk )?(?:penilaian|evaluasi)/i
const treatmentWords=/照射|首针|治疗实施|(?:全|完整|粒子(?:放疗)?)疗程|疗程(?:情景|费用|核心|照射|复查)|(?:评估|定位|计划)[与加和、]治疗|irradiation|radiation delivery|(?:full|complete|one) (?:proton |carbon.ion |radiation )?course|curso completo|ciclo completo|irradiação|penyinaran|satu kursus|kursus penuh|satu rangkaian|rangkaian lengkap/i
const singleGuidance={
  zh:['在公立医院做一个疗程的质子放疗，费用约为17万元。','公立医院一个疗程的重离子放疗费用上限为20万元。','可请接诊中心确认评估、定位和计划是否另收费。','是否适合质子或重离子放疗，要由放疗科医生评估。'],
  en:['At a public hospital, a course of proton radiation costs about CNY 170,000. ','Allow up to CNY 200,000 for one course of heavy-ion radiation at a public hospital. ','Ask whether the centre charges separately for assessment, simulation and planning.','A radiation oncologist can assess whether proton or heavy-ion therapy is suitable for you.'],
  ms:['Kos satu kursus radioterapi proton di hospital awam ialah sekitar CNY 170,000. ','Had kos satu kursus radioterapi ion berat di hospital awam ialah CNY 200,000. ','Ini hanya meliputi radioterapi. Tanya pusat rawatan tentang kos penilaian, simulasi dan perancangan.','Semak kesesuaian dan kos setiap pilihan radioterapi secara berasingan.'],
  id:['Biaya satu rangkaian radioterapi proton di rumah sakit pemerintah sekitar CNY 170,000. ','Batas biaya satu rangkaian radioterapi ion berat di rumah sakit pemerintah adalah CNY 200,000. ','Tarif ini hanya untuk radioterapi. Tanyakan biaya evaluasi, simulasi, dan perencanaan ke pusat layanan.','Periksa kelayakan dan biaya setiap pilihan radioterapi secara terpisah.'],
  pt:['Em um hospital público, reserve cerca de CNY 170.000 por ciclo de radioterapia com prótons. ','Em um hospital público, o limite é de CNY 200.000 por ciclo de radioterapia com íons pesados. ','O valor abrange apenas a radioterapia. Consulte o centro sobre avaliação, simulação e planejamento.','Verifique a indicação e os custos de cada opção de radioterapia separadamente.'],
}

// Only a current, scope-matched component reference may show a number
// alongside an alternative that has no whole-visit estimate.
export function hasParticleReference(a:GeneratedReport['aning'],lang:Language) {
  const {alternative:name,alternativeNote:note}=a.budget
  if (!a.pricing?.references?.some(r=>r.id==='nhsaProton' &&
    currentReference(r,courseSourceUrl('nhsaProton',r.url)))) return false
  const p=proton.test(name), h=heavy.test(name)
  if (consultTitle.test(name) || commonReview.test(name)) return false
  if(p && h)return name===particleCourseTitle[lang] && note===particleCopy[lang][1]
  const t=singleGuidance[lang]
  return (p || h) && note===t[h?1:0]+t[2]
}

// During initial work-up the plan and the scans can still be open. Answer
// an explicit comparison request separately from the consultation bill.
export function particleQuestion(a:GeneratedReport['aning'],lang:'zh'|'en',request:string) {
  const b=a.budget
  if(!b.guide?.faq?.[2]||a.alert||!proton.test(request)||!heavy.test(request)||
    !/费用|预算|价格|多少钱|cost|price|budget/i.test(request)||
    /只(?:问|想|估|看).{0,5}(?:检查|评估)|仅(?:需|想|问)?评估|只问初诊|assessment only|consultation only|不(?:做|要|问|考虑|适合)|decline|excluding|without/i.test(request)||
    !/会诊|评估|意见|assessment|consultation|opinion/i.test(b.standard)||
    !b.medical.some(r=>!r.cny&&/影像|磁共振|MRI|CT|imaging|scan/i.test(r.item))||
    !a.pricing?.references?.some(r=>r.id==='nhsaProton'&&currentReference(r,courseSourceUrl('nhsaProton',r.url)))||
    special(request+' '+offered(b.standard+' '+b.standardNote))||incompatible.test(request)||
    hasOtherSite(withoutGenericRequest(request))||namedInstitution.test(b.standard)||hasParticleReference(a,lang))return
  b.guide.faq[2]=[lang==='zh'?'如果适合做粒子放疗，疗程费大概多少？':
    'If particle therapy is suitable, what could one course cost?',particleCopy[lang][1]]
}

export function separateParticleOptions(b:Episode, lang:Language, e:EpisodeEvidence|undefined, need:string){
  const t=particleCopy[lang]
  const {alternative:name,alternativeNote:note=''}=b
  let changed=false
  if(consultTitle.test(b.standard) && (proton.test(b.standard)||heavy.test(b.standard)) &&
      !(proton.test(b.standard)&&heavy.test(b.standard)) &&
      b.medical.some(r=>r.cny && beam.test(r.item) && (proton.test(r.item)||heavy.test(r.item))) &&
      !commonReview.test(b.standardNote)){
    b.standard=heavy.test(b.standard)?t[3]:t[4]
    changed=true
  }
  if(!proton.test(name) && !heavy.test(name))return changed
  const treatment=treatmentWords.test(offered(note))||fullDelivery.test(offered(note))
  const reviewOnly=commonReview.test(note) && !treatment
  if (reviewOnly) return changed
  // An assessment has its own scope. A price for delivering a course
  // cannot be attached to an eligibility check, in either language.
  const onlyAssessment=/(?:仅|只)(?:需|想|做|咨询|了解|要|含|接受){0,3}(?:粒子|质子|重离子|放疗|治疗|方案|适用性|可行性|专科|门诊|远程|术前){0,4}(?:评估|复核|问诊|会诊)(?!后|加|及|与|和|并|再)|\b(?:assessment|review|consultation|evaluation) only\b|\bonly (?:an? )?(?:assessment|consultation|evaluation)\b/i
  if (onlyAssessment.test(need) || onlyAssessment.test(name)) {
    if (treatment || treatmentWords.test(name) || b.alternativeCny || note===t[1]) {
      const paired=proton.test(name) && heavy.test(name)
      if (treatmentWords.test(name)) {
        const service=heavy.test(name)?(lang==='zh'?'重离子':'heavy-ion'):(lang==='zh'?'质子':'proton')
        b.alternative=paired?particleAssessment[lang]:lang==='zh'
          ? service+'放疗适用性评估' : lang==='en'
            ? 'Assessment for '+service+' therapy' : particleAssessment[lang]
      }
      b.alternativeCny=null
      delete b.alternativeBasis
      b.alternativeNote=lang==='zh'
        ? '可先请放疗科查看原始影像和病理，了解能否进一步评估及会诊费用。'
        : lang==='en'?'Ask the radiation oncology team which scans and pathology reports it can review and what a consultation costs.':t[0]
      delete b.alternativeDescription
      delete b.planComparison
      return true
    }
    return changed
  }
  const official=e?.references?.find(r=>r.id==='nhsaProton' && currentReference(r,courseSourceUrl('nhsaProton',r.url)))
  // An example for the first option is not a named destination for
  // the second. The request and second option keep their own limits.
  const primaryExample=e?.budgetBasis?.source==='xhImrt'&&e.budgetBasis.basis==='tariff'
  const context=offered([b.standard,primaryExample?'':b.standardNote,name,note].join('。'))
  const request=withoutGenericRequest(need.replace(/\ba hospital visit\b/gi,'a visit'))
  const unbound=!!(need && !hasOtherSite(request) && !special(need+' '+context) &&
    !incompatible.test(need+' '+offered(name+' '+note)) && !/指定|套餐|混合照射|combined beam|国际门诊|专属报价|fixed quote/i.test(context) &&
    !namedInstitution.test(context))
  const general=unbound && !!official
  if(proton.test(name) && heavy.test(name)){
    if(!b.alternativeCny && !treatment && note!==t[1] && note!==t[2])return changed
    b.alternativeCny=null
    delete b.alternativeBasis
    b.alternativeDescription=t[0]
    // Publish title and guidance as one unit. A caveat following the
    // old assessment label must not hide its scope from this check.
    if (general) b.alternative=particleCourseTitle[lang]
    b.alternativeNote=general?t[1]:t[2]
    if(b.planComparison && /质子|重离子|pr[oó]ton|ion berat/i.test(b.planComparison))delete b.planComparison
    return true
  }
  // An unitemised second course cannot inherit a charge ceiling or a lump
  // sum from a different channel. Give the applicable public indication in
  // the existing explanation, without creating an amount for the whole visit.
  const words=singleGuidance[lang]
  const guidance=words[heavy.test(name)?1:0]+words[2]
  const previous=Object.values(singleGuidance).some(([p,h,scope])=>note===p+scope || note===h+scope)
  const offeredCourse=treatment || treatmentWords.test(name)
  if(previous || (unbound && offeredCourse && !bound.test(offered(note).replace(
    /未取得(?:医院)?(?:正式)?报价|非(?:医院)?(?:正式)?报价|not (?:a |an )?(?:formal )?hospital (?:quotation|quote)/gi,'')))){
    if (consultTitle.test(name) && treatment)b.alternative=heavy.test(name)?t[3]:t[4]
    b.alternativeCny=null
    delete b.alternativeBasis
    b.alternativeNote=general?guidance:t[2]
    if(imrt.test(b.standard)||proton.test(b.standard)||heavy.test(b.standard))b.planComparison=words[3]
    return true
  }
  if(b.alternativeCny && consultTitle.test(name) && fullDelivery.test(offered(note)) &&
     !commonReview.test(note)){
    b.alternative=heavy.test(name)?t[3]:t[4]
    if(b.planComparison && /按.{0,8}评估|assessment only/i.test(b.planComparison))delete b.planComparison
    return true
  }
  return changed
}
