import {approvedReference} from './references.js'
import {cellReview} from './cellScope.js'
import {clinicLabel} from './cellVisit.js'
import {relmaRate,appliesToInfusion} from './relmaNotice.js'
export {requestedInternationalCourse} from './cellScope.js'
import { shanghaiCentre } from './centreIdentity.js'
import {programmeExample} from './planningSources.js'
import { reviewedPackage, type CourseOffer } from './internationalCart.js'
import type { GeneratedReport } from '../types.js'
import type { ArchiveIntake } from '../archiveReadiness.js'
import type { Evidence } from './catalog.js'
import { patientCopy, type PatientLanguage } from '../patientContext.js'
import { cart } from './projects.js'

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
// Service descriptions use their own evidence. A research profile never
// qualifies a centre to offer an infusion or to quote a treatment package.
type ServiceSource = 'shJiahui' | 'nkHeme'
function serviceSource(h: Site): ServiceSource | undefined {
  if (typeof h?.name!=='string' || typeof h.city!=='string') return
  if (site(h)) return 'shJiahui'
  if (/^(?:天津市第一中心医院|Tianjin First Central Hospital)$/iu.test(h.name?.trim()) &&
      /^(?:天津市?|Tianjin)$/iu.test(h.city?.trim())) return 'nkHeme'
}
export function serviceRequests(raw: unknown, lang: string): ServiceSource[] {
  if (lang !== 'zh' && lang !== 'en') return []
  const a=(raw as GeneratedReport | undefined)?.aning
  if (!Array.isArray(a?.team?.hospitals) || !cart.test([a.budget?.disease,a.budget?.standard].join(' '))) return []
  return [...new Set(a.team.hospitals.flatMap(h => {
    const id=serviceSource(h)
    return id ? [id] : []
  }))]
}
function describeService(r: GeneratedReport, lang: PatientLanguage, refs: Source[]) {
  for (const id of serviceRequests(r,lang)) {
    const [record,duplicate]=refs.filter(ref => ref.id===id)
    if (!record || duplicate || !approvedReference(id,record.url) || !/^[a-f0-9]{64}$/i.test(record.digest)) continue
    const age=Date.now()-Date.parse(record.checkedAt)
    if (!Number.isFinite(age) || age<0) continue
    const cards=r.aning.team.hospitals.filter(h => serviceSource(h)===id)
    if (cards.length!==1) continue
    const h=cards[0]
    if (id==='shJiahui') {
      h.profile=lang==='zh' ? '嘉会国际肿瘤中心接诊过来自海外的淋巴瘤和骨髓瘤患者。' :
        'The centre has treated international patients with lymphoma or myeloma.'
      h.tech=lang==='zh' ? '可请团队评估是否适合 CAR-T 治疗。询价时，可分别了解药品费和住院等医疗服务费。' :
        'Ask the team whether CAR-T is an option for you and what you would pay for the cell product and for hospital care.'
    } else {
      h.profile=lang==='zh' ? '医院血液科有医生从事 CAR-T 相关研究。' :
        'Doctors in the haematology department study CAR-T therapies.'
      h.tech=lang==='zh' ? '先把病理和既往治疗记录交给血液科，了解医院是否接诊你这一类型的患者，以及能否安排回输。' :
        'Share your pathology and treatment history with haematology. Ask whether the hospital accepts cases like yours and can arrange an infusion.'
    }
  }
}

export function attachProviderNotice(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake) {
  // Remove previously rendered notices before matching the current sources.
  // Clearing these labels never deletes a clinician's unlabelled fee.
  for(const h of r.aning?.team?.hospitals??[]){
    if((site(h)&&/倍诺达|Carteyva/i.test(h.feeLabel??''))||
       (shanghaiCentre(h)&&/国际患者套餐|International package|Package example/i.test(h.feeLabel??''))){
      h.fee=''
      delete h.feeLabel
      if(shanghaiCentre(h)&&/CNY|万元/.test(h.tech))h.tech=h.profile
    }
  }
  // A previously rendered copy cannot serve as evidence for a new read.
  const b=r.aning?.budget
  if(!b)return
  if(/^倍诺达药费是多少|^How much is the Carteyva medication/.test(b.guide?.faq?.[2]?.[0]??'')){
    b.guide!.faq[2]=lang==='zh'?['哪些费用需要分开询问？','选定制剂后，请医院分别列出药品和采集、回输及观察的费用。']:
      ['Which charges should I ask about?','Request separate figures for the selected product and hospital care, including collection, infusion and monitoring.']
  }
  describeService(r,lang,refs)
  attachCourse(r,lang,refs,input)
  attachProduct(r,lang,refs,input)
}

function submitted(r:GeneratedReport,input?:ArchiveIntake){
  return [input?.chiefComplaint||r.need,input?.careNeedOther].filter(Boolean).join(' ')
}
function profileFor(r:GeneratedReport,input?:ArchiveIntake){
  if(!r?.aning?.budget||r.aning.alert)return
  return cellReview(submitted(r,input),input?.dateOfBirth)
}
export function noticeFor(raw:unknown,input?:ArchiveIntake){
  const r=raw as GeneratedReport
  if(profileFor(r,input)?.showDrug&&r.aning.team?.hospitals?.some(site))return 'shRelmaIntl' as const
}
export function noticeRequests(raw:unknown,input?:ArchiveIntake){
  const r=raw as GeneratedReport
  const requests:('imsBlood'|'imsLymphoma'|'shSinoCourse'|'shRelmaIntl')[]=[]
  const profile=profileFor(r,input)
  const source=r?.aning?.pricing?.budgetBasis?.source
  if(profile?.listing&&!input?.hasRecords)requests.push(profile.listing)
  if(profile?.showDrug)requests.push('shRelmaIntl')
  if(profile?.listing||profile?.showOffer||source==='shSinoCourse')requests.push('shSinoCourse')
  return requests
}

function attachProduct(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake){
  const profile=profileFor(r,input)
  if(!profile?.showDrug)return
  const id='shRelmaIntl'
  const b=r.aning.budget
  const visit=(lang==='zh'||lang==='en')&&b.standard===clinicLabel(lang)
  if(!visit&&b.medical?.some(m=>m.cny&&cart.test(m.item)))return
  if(!visit&&!b.medical?.some(x=>cart.test(x.item)&&!x.cny&&/制剂|产品|药品|药费|制备|product|preparat|preparação|produto|produk|pembuatan|pengeluaran|ubat|obat/i.test(x.item)))return
  const [record,duplicate]=refs.filter(x=>x.id===id)
  if(!record||duplicate)return
  const n=relmaRate(record)
  const matched=r.aning.team.hospitals.filter(site)
  if(!n||matched.length>1)return
  const q=submitted(r,input)
  if(!appliesToInfusion(q,n.effective))return
  const tx=patientCopy(lang)
  const amount='CNY '+n.cny.toLocaleString('en-US')
  const label=tx('成人倍诺达预计药费','Estimated Carteyva drug cost for adults',
    'Custo estimado do medicamento Carteyva para adultos','Perkiraan biaya obat Carteyva untuk dewasa','Anggaran kos ubat Carteyva untuk dewasa')
  const start=new Date(n.effective+'T00:00:00Z')
  const formatted=(locale:string)=>start.toLocaleDateString(locale,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
  const fee=tx('符合条件的国际患者自'+formatted('zh')+'起回输，预计药费约'+n.cny.toLocaleString('en-US')+'元。采集、住院等服务另计。',
    'For eligible international patients infused from '+formatted('en-GB')+', the medicine alone is estimated at '+amount+'. Collection and hospital care are separate.',
    'Para pacientes elegíveis com infusão a partir de '+formatted('pt')+', cerca de '+amount+' apenas pelo medicamento. Internação à parte.',
    'Untuk pasien yang memenuhi syarat dengan infus mulai '+formatted('id')+', sekitar '+amount+' untuk obat saja. Rawat inap terpisah.',
    'Bagi pesakit yang layak dengan infusi mulai '+formatted('ms')+', kira-kira '+amount+' untuk ubat sahaja. Kemasukan ke hospital berasingan.')
  if(matched.length){
    matched[0].feeLabel=label
    matched[0].fee=profile.unspecified&&lang==='zh'?
      '这项药价仅供咨询倍诺达时参考，需先由血液科确认淋巴瘤亚型和适用条件。'+fee:
      profile.unspecified&&lang==='en'?
      'Your subtype and eligibility for this product need specialist review. '+fee:fee
  }else if(profile.relma&&(lang==='zh'||lang==='en')&&b.guide?.faq?.[2]&&
      !b.medical.some(m=>m.cny&&cart.test(m.item))){
    // The patient has named the drug. Keep the notice at its own issuer,
    // never on another provider's card or in the treatment subtotal.
    b.guide.faq[2]=lang==='zh'?['倍诺达药费是多少？','上海嘉会国际医院公布的是成人倍诺达药费。'+fee]:
      ['How much is the Carteyva medication?','Jiahui International Hospital published a drug-only estimate for adults. '+fee]
  }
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
function attachCourse(r:GeneratedReport,lang:PatientLanguage,refs:Source[],input?:ArchiveIntake){
  const profile=profileFor(r,input)
  if(!profile?.showOffer)return
  const visit=(lang==='zh'||lang==='en')&&r.aning.budget.standard===clinicLabel(lang)
  if(!visit && (r.aning.budget.schedule?.reviewOnly||r.aning.budget.schedule?.planningOnly||
    !cart.test(r.aning.budget.standard)||!r.aning.budget.medical.some(courseLine)))return
  const [source,duplicate]=refs.filter(x=>x.id==='shSinoCourse')
  if(!source || duplicate)return
  const offer=reviewedPackage(source)
  if(!offer||!programmeExample(refs,profile.disease))return
  const {published,label,total,product,admissions}=courseAmounts(lang,offer)
  const age=Date.now()-Date.parse(source.checkedAt)
  if(!Number.isFinite(age)||age<0)return
  const h=r.aning.team.hospitals.find(shanghaiCentre)
  const tx=patientCopy(lang)
  const b=r.aning.budget
  if(!h||r.aning.team.hospitals.filter(shanghaiCentre).length!==1)return
  // Use the current centre's terms, not a generic ranking or an older case
  // description. A records review does not establish eligibility for therapy.
  if (lang==='zh' || lang==='en') {
    const zh=lang==='zh'
    h.profile=zh
      ? '医院为国际患者提供 CAR-T 治疗，从采集细胞到回输后观察，分两次住院完成。'
      : 'International patients receive CAR-T care in two hospital stays, one for cell collection and one for infusion and monitoring.'
    h.fit=zh
      ? '希望先了解能否接受 CAR-T 治疗、需要准备多少费用的患者。'
      : 'People who want to check eligibility and treatment costs before travelling.'
    h.reason=zh
      ? '出发前可免费评估病历。如果符合治疗条件，医院可提供分项报价，方便你提前安排预算。'
      : 'The hospital can review your records at no charge before you travel. If you are eligible, you can get an itemised quote before booking flights.'
    h.choiceSummary=h.name+(zh?' · 出发前先评估病历和治疗费用':' · Check eligibility and costs before travelling')
  }
  // These two stays overlap the cost table. State the total and components
  // together on this card. Do not change the ledger, routes or length of stay.
  h.feeLabel=tx(`国际患者套餐（${label}）`,`International package · ${label}`,
    `Pacote internacional · ${label}`,`Paket internasional · ${label}`,`Pakej antarabangsa · ${label}`)
  h.fee=tx(`约 ${total}，含 CAR-T 制剂和两次住院的医疗费。`,
    `About ${total} for the CAR-T product and care during both hospital stays.`,
    `${total} se houver indicação. Há itens em comum com o orçamento acima. Não some os dois valores.`,
    `${total} jika memenuhi syarat. Sebagian biaya sudah ada di anggaran di atas. Jangan jumlahkan keduanya.`,
    `${total} jika layak. Ada kos yang sama dalam bajet di atas. Jangan campurkan kedua-dua jumlah.`)
  h.tech=tx(`制剂约 ${product}。两次住院的医疗服务费共 ${admissions}，含采集 2 天、回输和观察 21 天。桥接治疗、并发症处理、额外住院、后续复诊及差旅生活费另计。`,
    `The package includes the CAR-T product (${product}) and ${admissions} for both stays (2 days for collection, 21 for infusion and monitoring). Bridging therapy, complications, extra days, follow-up, travel and living costs are separate.`,
    `O pacote inclui o produto CAR-T (${product}) e ${admissions} pelas duas internações (2 dias para coleta e 21 para infusão e observação). Terapia de ponte, complicações, dias extras, retornos, viagem e estadia são à parte.`,
    `Paket mencakup produk CAR-T (${product}) dan ${admissions} untuk dua kali rawat inap (2 hari untuk pengambilan sel, 21 hari untuk infus dan pemantauan). Terapi penghubung, komplikasi, hari tambahan, kontrol, perjalanan dan biaya hidup terpisah.`,
    `Pakej termasuk produk CAR-T (${product}) dan ${admissions} bagi dua kemasukan (2 hari untuk pengambilan sel, 21 hari untuk infusi dan pemantauan). Terapi perantara, komplikasi, hari tambahan, susulan, perjalanan dan sara hidup dikira berasingan.`)
  if(lang==='zh'||lang==='en'){
    const zh=lang==='zh'
    const threshold=profile.myeloma?(zh?
      '至少三线全身治疗史，包括蛋白酶体抑制剂和免疫调节剂':
      'at least three prior lines of systemic treatment including a proteasome inhibitor and an immunomodulatory drug'):
      (zh?'至少两线全身治疗史':'at least two prior lines of systemic treatment')
    const condition=zh?'中心通常要求'+threshold+'，须经专科评估后选择制剂。':'The centre generally requires '+threshold+'. Its team selects the product after review.'
    h.fit=condition
    if(profile.disease==='dlbcl'){
      h.profile=zh?'曜影为复发或难治的弥漫大 B 细胞淋巴瘤提供多种细胞治疗选择。需结合新病理和既往治疗反应评估。':
        'SinoUnited offers several CAR-T options for relapsed or refractory diffuse large B-cell lymphoma. The team reviews the latest biopsy and previous treatment responses.'
    }
    if(profile.disease==='ball'){
      h.profile=zh?'上海曜影医院为复发或难治的成人 B 细胞急性淋巴细胞白血病患者提供纳基奥仑赛治疗评估。':
        'Shanghai SinoUnited Hospital assesses adults with relapsed or refractory B-ALL for treatment with CNCT19.'
    }
    if(visit){
      h.feeLabel=zh?'院方历史套餐（'+label+'）':'Published package · '+label
      h.fee=zh?'当时约 '+total+'，含制剂和两次住院医疗费。选药后请该院重新报价。':
        'The historical package was about '+total+' for the product and both admissions. Ask for a new quote after product selection.'
    }
    if(visit&&b.guide?.faq?.[2]){
      const title=zh?'如何分别预算制剂和住院费用？':'How do the product and hospital costs break down?'
      const scope=profile.disease==='dlbcl'?
        (zh?'弥漫大 B 细胞淋巴瘤有多种制剂可选。':'Several products are used for diffuse large B-cell lymphoma. '):
        profile.disease==='ball'?(zh?'成人 B 细胞急性淋巴细胞白血病需先核对骨髓和免疫分型结果。':
          'For adult B-ALL, the team first reviews marrow and immunophenotyping results. '):''
      const split=zh?'上海曜影医院 '+published+' 的国际患者套餐中，制剂为 '+product+'，两次住院合计 '+admissions+'，当时总价为 '+total+'。':
        'In '+published+', Shanghai SinoUnited Hospital listed '+product+' for the product and '+admissions+' for both admissions, totalling '+total+'. '
      const limits=profile.disease==='dlbcl'?
        (zh?'原套餐没有按制剂列出现价。选药后请医院按预计回输日重新分项报价。':
          'These historical figures do not give current prices for each product. Request an itemised quote for the selected product and infusion date.'):
        (zh?'请按所选制剂确认现价。若仍缺一项价格，已知部分只能作为小计。':
          'Confirm current prices for the selected product. If either charge is missing, the known amount is only a subtotal.')
      b.guide.faq[2]=[title,scope+split+limits]
      // Do not repeat the package beside the patient's clinic bill.
      // The programme, its date and the split stay on its own card and FAQ.
    }
  }
  if(offer.journey)h.wait=tx(
    '首次来沪约一周。采集后如医生同意，可回家等候制备约 3 至 4 周，再来回输。出院后何时能飞由医生评估。',
    'Plan about a week for the first visit. If your doctor agrees, you can wait at home for 3–4 weeks while the cells are prepared, then return for infusion. Ask when you can fly after discharge.',
    'A primeira viagem dura cerca de uma semana. Com autorização médica, você pode aguardar o preparo em casa por 3 a 4 semanas e voltar para a infusão. Confirme quando poderá voar após a alta.',
    'Kunjungan pertama sekitar seminggu. Dengan izin dokter, Anda bisa pulang selama 3–4 minggu saat sel disiapkan, lalu kembali untuk infus. Tanyakan kapan aman terbang setelah keluar dari rumah sakit.',
    'Lawatan pertama sekitar seminggu. Dengan izin doktor, anda boleh pulang selama 3–4 minggu sementara sel disediakan, kemudian kembali untuk infusi. Tanya bila anda boleh terbang selepas discaj.')
}
