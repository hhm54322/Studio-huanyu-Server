import { shanghaiCentre } from './centreIdentity.js'
import { reviewedPackage, type CourseOffer } from './internationalCart.js'
import { paediatricRequest } from './serviceTopics.js'
import type { GeneratedReport } from '../types.js'
import type { ArchiveIntake } from '../archiveReadiness.js'
import type { Evidence } from './catalog.js'
import { patientCopy, type PatientLanguage } from '../patientContext.js'
import { approvedReference } from './references.js'
import { cart } from './projects.js'
import { hasOtherSite } from './providerSheet.js'

type Site = GeneratedReport['aning']['team']['hospitals'][number]
type Source = NonNullable<Evidence['references']>[number]

// A hospital may publish a conditional price for a specific service before
// a treatment decision. Only that hospital's own card can carry the notice.
// No numerical field is returned to the budget or the comparison engine.
// Early records often called the product "cell collection and preparation".
// Look up a notice for those names too, then attach only to an actual course.
const courseLine = (x:{item:string}) => cart.test(x.item) ||
  /细胞(?:采集与制备|制备|回输|输注|产品|制剂)|cell(?:ular)? (?:product|manufactur|infusion|collection and preparation)|infusão de células|infus(?:i)? sel/iu.test(x.item)
const site = (h:Site) =>
  /^(?:上海(?:市)?|Shanghai )?(?:嘉会国际(?:医院|肿瘤中心|细胞治疗中心)|Jiahui International (?:Hospital|Cancer Cent(?:er|re)|Cell Therapy Cent(?:er|re))|Centro Internacional de Câncer Jiahui|Pusat Kanker Internasional Jiahui|Pusat Kanser Antarabangsa Jiahui)$/iu.test(h.name?.trim()) &&
  /^(?:上海市?|Shanghai|Xangai)$/iu.test(h.city?.trim())
const lymphoma = /(?:弥漫性?)?大\s*B\s*细胞淋巴瘤|滤泡(?:性|型)?淋巴瘤|套细胞淋巴瘤|\b(?:DLBCL|LBCL|large B[- ]cell lymphoma|follicular lymphoma|mantle cell lymphoma|linfoma (?:difuso de grandes células B|folicular|de células do manto)|limfoma (?:sel B besar|folikular|sel mantel))\b/iu
const recurrence = /复发|难治|耐药|relaps|refractor|refratári|recidiv|recaída|recorrente|kambuh|refraktori|berulang/iu
const other = /阿基仑赛|奕凯达|纳基奥仑赛|西达基奥仑赛|axicabtagene|axi[- ]cel|Yescarta|Kymriah|Breyanzi|cilta[- ]cel|tisagenlecleucel|lisocabtagene|Carvykti|tecartus|brexucabtagene|trial|investigational|试验|初治|未复发|未确诊|医保(?:报销|结算)|过往账单|历史价格|newly diagnosed|first.line only|疑似|排除|怀疑|suspected|rule out|possible lymphoma|no relaps|without relapse|not relapsed|exclud|不考虑|不接受|不适合|拒绝|不含药费|仅问医院费|仅评估|仅问初诊|assessment only|consultation only|不在上海|只考虑其他|202[0-6]\s*(年|[-/.]\d)|prior (?:bill|invoice)/iu

// The patient's own request is decisive. Do not infer subtype from a
// recommended hospital, a model-suggested product or the Figma illustration.
export function noticeFor(raw:unknown, input?:ArchiveIntake) {
  const r=raw as GeneratedReport|undefined, b=r?.aning?.budget
  if(!r || !b || !r.aning.team?.hospitals?.some(site) ||
    !cart.test(b.standard||'') || !b.medical?.some(courseLine) ||
    b.schedule?.reviewOnly || b.schedule?.planningOnly) return
  const q=[input?.chiefComplaint || r.need, input?.careNeedOther].filter(Boolean).join(' ')
  if(!cart.test(q) || !lymphoma.test(q) || !recurrence.test(q) || paediatricRequest(input?.dateOfBirth,q) ||
    other.test([q,b.disease,b.standard].join(' '))) return
  const remainder=q.replace(/(?:上海(?:市)?|Shanghai )?(?:嘉会国际医院|嘉会国际肿瘤中心|嘉会|Jiahui(?: International (?:Hospital|Cancer Cent(?:er|re)))?)/gi,'')
    .replace(/(?:hospital (?:charges|fees|costs)|医院(?:费|收费|开支|成本))/gi,'')
  if(hasOtherSite(remainder)||/SinoUnited|曜影|JICC only|PUMCH|Ruijin|华山|瑞金|协和|上海之外/iu.test(remainder))return
  return 'shRelmaIntl' as const
}

export function attachProviderNotice(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake) {
  // Rebuild the reading aid after all clinical and price calculations.
  // A previously rendered copy cannot serve as evidence for a new read.
  const b=r.aning?.budget
  if(!b)return
  // A previously rendered example contains the then-current date and
  // price. Remove just this sentence group, even after a price revision.
  const example=courseExample(lang,'\0','\0').split('\0')
    .map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('[^\\n]{1,72}')
  if(b.planComparison)b.planComparison=b.planComparison.replace(new RegExp(example+'$'),'').trimEnd()
  attachCourse(r,lang,refs,input)
  const id=noticeFor(r,input)
  // Refresh even if the archive carried an old drug price. Only the
  // reconciled ledger can tell whether today's subtotal excludes the drug.
  if(!id||!r.aning.budget.medical.some(x=>cart.test(x.item) && !x.cny &&
    /制剂|产品|药品|药费|制备|product|preparat|preparação|produto|produk|pembuatan|pengeluaran|ubat|obat/i.test(x.item)))return
  const [record,duplicate]=refs.filter(x=>x.id===id)
  if(duplicate)return
  if(!record || !approvedReference(id,record.url) || !/^[a-f0-9]{64}$/i.test(record.digest))return
  const age=Date.now()-Date.parse(record.checkedAt)
  if(!Number.isFinite(age)||age<0||age>6*3600000)return
  const matched=r.aning.team.hospitals.filter(site)
  if(matched.length!==1)return
  const tx=patientCopy(lang)
  const h=matched[0]
  h.feeLabel=tx('倍诺达®预计药费（成人）','Estimated Carteyva® drug cost for adults',
    'Custo estimado do medicamento Carteyva® para adultos',
    'Perkiraan biaya obat Carteyva® untuk dewasa','Anggaran kos ubat Carteyva® untuk dewasa')
  h.fee=tx('若医生确认适用，2027年1月1日起回输约30万元。仅药费，未计入小计。',
    'About CNY 300,000 if eligible for infusion on or after 1 Jan 2027. Drug only, outside the subtotal.',
    'Cerca de CNY 300.000 se houver indicação para infusão a partir de 1 de janeiro de 2027. Só o medicamento, fora do subtotal.',
    'Sekitar CNY 300.000 jika memenuhi syarat untuk infus mulai 1 Januari 2027. Hanya obat, di luar subtotal.',
    'Kira-kira CNY 300,000 jika layak menerima infusi mulai 1 Januari 2027. Ubat sahaja, di luar jumlah kecil.')
}


const requestedCourse = /淋巴瘤|急性\s*B\s*淋巴细胞白血病|B\s*细胞急性淋巴细胞白血病|多发性骨髓瘤|\b(?:DLBCL|PMBCL|B[- ]ALL|lymphoma|linfoma|limfoma|multiple myeloma|mieloma múltiplo|mieloma multipel|mieloma berbilang|B[- ]cell acute lymphoblastic leuk[ae]+mia)\b/iu
const unrelatedCourse = /(?:^|[^非])霍奇金淋巴瘤|(?<!non[ -])\bhodgkin['’s ]*lymphoma|(?:\bT[- ]?cell\s+lymphoma|T\s*细胞淋巴瘤)|(?:NK|T)\s*淋巴瘤|伯基特|Burkitt|NK[- ]?T|T[- ]ALL|allogeneic|异体|off[- ]the[- ]shelf|not a candidate|does not qualify|without (?:the )?(?:cells|product)|drug only|product only|仅药费|只问药|仅问制剂|自体移植费用|不含住院|não (?:quero|aceito)|tidak (?:ingin|mahu|sesuai)|hanya (?:pemeriksaan|konsultasi)|apenas (?:a )?(?:consulta|avaliação)|嘉会|Jiahui|PUMCH|JICC|Ruijin|华山|瑞金|协和|不去上海|不考虑上海|not (?:in )?Shanghai|only (?:a |an )?(?:assessment|consultation)/iu
const genericHospital = /(?:hospital (?:charges|fees|costs|stays?|admissions?|services?|bills?)|(?:住院|医院)(?:费|收费|开支|成本|支出)|(?:custos|taxas|despesas) hospitalares|(?:biaya|kos|caj) (?:rumah sakit|hospital))/gi
function courseRequested(raw:unknown,input?:ArchiveIntake){
  const r=raw as GeneratedReport|undefined,b=r?.aning?.budget
  if(!r || !b || b.schedule?.reviewOnly || b.schedule?.planningOnly ||
     !cart.test(b.standard||'') || !b.medical?.some(courseLine) ||
     r.aning.team?.hospitals?.filter(shanghaiCentre).length!==1)return false
  const q=[input?.chiefComplaint||r.need,input?.careNeedOther].filter(Boolean).join(' ')
  // A broad lymphoma question can get a conditional *example* at this
  // provider, never a diagnosis, prediction of eligibility or drug selection.
  if(!cart.test(q) || !requestedCourse.test(q) || !recurrence.test(q) || paediatricRequest(input?.dateOfBirth,q))return false
  const topic=[q,b.disease,b.standard].join(' ').replace(/CAR[\s‐‑–-]?T(?:[- ]?cell|细胞)?/gi,'')
  if(other.test(topic) || unrelatedCourse.test(topic))return false
  const rest=q.replace(/(?:上海市?\s*|Shanghai\s+)?(?:曜影(?:医院|医疗)?|SinoUnited(?: Health| Hospital)?)(?:\s*国际\s*CAR-T\s*中心| International CAR-T Cent(?:er|re))?/gi,'')
    .replace(genericHospital,'')
  return !hasOtherSite(rest)
}
export function noticeRequests(raw:unknown,input?:ArchiveIntake){
  const notices:('shRelmaIntl'|'shSinoCourse')[]=[]
  const drug=noticeFor(raw,input)
  if(drug)notices.push(drug)
  if(courseRequested(raw,input))notices.push('shSinoCourse')
  return notices
}


function courseAmounts(lang:PatientLanguage,offer:CourseOffer){
  const [year,month]=offer.published.split('-').map(Number)
  const date=new Date(Date.UTC(year,month-1,1))
  const short=new Intl.DateTimeFormat(lang,{month:'short',timeZone:'UTC'}).format(date)
  const published=lang==='zh' ? `${year} 年 ${month} 月` :
    new Intl.DateTimeFormat(lang,{month:'long',year:'numeric',timeZone:'UTC'}).format(date)
  const label=lang==='zh' ? published : `${short} ${year}`
  const amount=([lo,hi]:[number,number])=>{
    const values=lo===hi?[lo]:[lo,hi]
    if(lang==='zh')return values.map(v=>v/10000).join(' 万至 ')+' 万元'
    const formatter=new Intl.NumberFormat(lang==='pt'||lang==='id'?'pt-BR':'en-US')
    return 'CNY '+values.map(v=>formatter.format(v)).join('–')
  }
  return {published,label,total:amount(offer.total),product:amount(offer.product),
    admissions:amount([offer.admissions,offer.admissions])}
}
function courseExample(lang:PatientLanguage,price:string,month:string){
  return patientCopy(lang)(
    `若适合治疗，上海曜影医院的国际患者套餐约 ${price}，含制剂和两次住院。请单独参考，不与表内金额相加。另收费项目见第 4 节（${month}价格）。`,
    `If eligible, you can use Shanghai SinoUnited Hospital’s ${month} package as a separate guide. ${price} covers the product and two admissions. Do not add it to the table. See section 4 for exclusions.`,
    `Se houver indicação, o pacote do Hospital SinoUnited de Xangai de ${month} custa ${price} pelo produto e duas internações. Não some esse valor à tabela. Veja o que fica de fora na seção 4.`,
    `Jika memenuhi syarat, paket Rumah Sakit SinoUnited Shanghai pada ${month} sebesar ${price} mencakup produk dan dua kali rawat inap. Jangan tambahkan ke angka di tabel. Biaya di luar paket ada di bagian 4.`,
    `Jika layak, pakej Hospital SinoUnited Shanghai pada ${month} berharga ${price} termasuk produk dan dua kemasukan ke hospital. Jangan tambah kepada angka dalam jadual. Lihat bahagian 4 untuk kos di luar pakej.`)
}
function attachCourse(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake){
  if(!courseRequested(r,input))return
  const [source,duplicate]=refs.filter(x=>x.id==='shSinoCourse')
  if(!source || duplicate)return
  const offer=reviewedPackage(source)
  if(!offer)return
  const {published,label,total,product,admissions}=courseAmounts(lang,offer)
  const age=Date.now()-Date.parse(source.checkedAt)
  if(!Number.isFinite(age)||age<0||age>6*3600000)return
  const h=r.aning.team.hospitals.find(shanghaiCentre)!
  const tx=patientCopy(lang)
  const b=r.aning.budget
  if(b.medical.some(x=>!x.cny && courseLine(x)))
    b.planComparison=[b.planComparison,courseExample(lang,total,published)].filter(Boolean).join(' ')
  // These two stays overlap the cost table. State the total and components
  // together on this card. Do not change the ledger, routes or length of stay.
  h.feeLabel=tx(`国际患者套餐（${label}）`,`International package · ${label}`,
    `Pacote internacional · ${label}`,`Paket internasional · ${label}`,`Pakej antarabangsa · ${label}`)
  h.fee=tx(`若分型和病情符合条件，约 ${total}。与前面的费用有重叠，不要相加。`,
    `${total} if eligible. This overlaps the budget above. Do not add the two.`,
    `${total} se houver indicação. Há itens em comum com o orçamento acima. Não some os dois valores.`,
    `${total} jika memenuhi syarat. Sebagian biaya sudah ada di anggaran di atas. Jangan jumlahkan keduanya.`,
    `${total} jika layak. Ada kos yang sama dalam bajet di atas. Jangan campurkan kedua-dua jumlah.`)
  h.tech=tx(`套餐含 CAR-T 制剂 ${product}，以及采集住院 2 天、回输和观察住院 21 天的医疗服务费共 ${admissions}。桥接治疗、并发症处理、额外住院、后续复诊及差旅生活费另计。`,
    `The package includes the CAR-T product (${product}) and ${admissions} for both stays (2 days for collection, 21 for infusion and monitoring). Bridging therapy, complications, extra days, follow-up, travel and living costs are separate.`,
    `O pacote inclui o produto CAR-T (${product}) e ${admissions} pelas duas internações (2 dias para coleta e 21 para infusão e observação). Terapia de ponte, complicações, dias extras, retornos, viagem e estadia são à parte.`,
    `Paket mencakup produk CAR-T (${product}) dan ${admissions} untuk dua kali rawat inap (2 hari untuk pengambilan sel, 21 hari untuk infus dan pemantauan). Terapi penghubung, komplikasi, hari tambahan, kontrol, perjalanan dan biaya hidup terpisah.`,
    `Pakej termasuk produk CAR-T (${product}) dan ${admissions} bagi dua kemasukan (2 hari untuk pengambilan sel, 21 hari untuk infusi dan pemantauan). Terapi perantara, komplikasi, hari tambahan, susulan, perjalanan dan sara hidup dikira berasingan.`)
  if(offer.journey)h.wait=tx(
    '首次来沪约一周。采集后如医生同意，可回家等候制备约 3 至 4 周，再来回输。出院后何时能飞由医生评估。',
    'Plan about a week for the first visit. If your doctor agrees, you can wait at home for 3–4 weeks while the cells are prepared, then return for infusion. Ask when you can fly after discharge.',
    'A primeira viagem dura cerca de uma semana. Com autorização médica, você pode aguardar o preparo em casa por 3 a 4 semanas e voltar para a infusão. Confirme quando poderá voar após a alta.',
    'Kunjungan pertama sekitar seminggu. Dengan izin dokter, Anda bisa pulang selama 3–4 minggu saat sel disiapkan, lalu kembali untuk infus. Tanyakan kapan aman terbang setelah keluar dari rumah sakit.',
    'Lawatan pertama sekitar seminggu. Dengan izin doktor, anda boleh pulang selama 3–4 minggu sementara sel disediakan, kemudian kembali untuk infusi. Tanya bila anda boleh terbang selepas discaj.')
}
