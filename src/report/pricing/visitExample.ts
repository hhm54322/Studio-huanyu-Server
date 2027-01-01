import type { ArchiveIntake } from '../archiveReadiness.js'
import { consultationTopic } from '../consultationTopics.js'
import { consultationNames, selectedTopic } from '../knowledgeScope.js'
import { patientCopy, triageOnly, type PatientLanguage, type Budget } from '../patientContext.js'
import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { departments } from './consultationPair.js'
import { consultationFee } from './initialConsultation.js'
import { chinaDay, internationalVisits, isVisitListing } from './internationalVisits.js'
import { hasOtherSite } from './providerSheet.js'
import { paediatricRequest } from './serviceTopics.js'

type Listing = keyof typeof internationalVisits
type Reference = NonNullable<Evidence['references']>[number]
type Example = NonNullable<Evidence['visitExample']>
const listings = Object.keys(internationalVisits) as Listing[]
const excluded = /(?:不含|不包括|未含|除外|不包含|另计项目|exclud(?:es?|ing)|without|does not include|not including|não inclui|sem |tanpa|tidak (?:termasuk|mencakup|meliputi))[^。.;；]*/giu
const extraService = /[+＋]|加做|加检查|补查|检查(?!报告|结果|记录)|检测|会诊|分期检查|验血|化验|体检|超声|增强|钼靶|抽血|病理复|病理阅|重阅|切片|骨髓|穿刺|疫苗|药费|处方费|药品|内镜|内窥镜|心电图|基因检测|护理费|手术计划|诊疗方案制定|定制方案|活检|免疫组化|影像复|治疗费|手术费|手术方案设计|床位|住院|套餐|第二意见|复诊|多学科|远程|在线|视频|两次|二次|多次|[2-9]\s*次|\b(?:MDT|MRI|CBCT|CT|PET|PET-CT|lab|tests?|imaging|scans?|biopsy|staging|ultrasound|work-?up|second opinion|review of slides|tele\w+|remote|online|virtual|follow.up|repeat|screening|drug|medication|prescription|surgical planning|treatment planning|endoscopy|mammogra\w+|vaccine|blood work|X-ray|Xray|marrow|ECG|slide review|multidisc\w*|surgery fee|hospitalization|treatment fee|package|exames?|segunda opinião|biópsia|retorno|internação|parecer|cirurgia e|pemeriksaan tambahan|ujian|tes|tindakan|rawat inap|pendapat kedua|opini kedua|biopsi|daring|dalam talian|susulan)\b/iu
const initialVisit = /初诊|首次(?:到院|就诊|问诊|专科|门诊)|首诊|first (?:\w+ ){0,4}(?:visit|appointment|consultation)|initial (?:\w+ ){0,4}(?:visit|appointment|consultation)|primeira consulta|consulta inicial|(?:konsultasi|kunjungan|lawatan|rundingan) (?:\w+ ){0,3}(?:pertama|awal)/iu
const feeItem = /诊查费|挂号费|初诊费|门诊费|初诊|问诊费|门诊(?:专科)?诊查|咨询费|consultation|(?:outpatient|specialist|first|initial) visit|consulta|konsultasi|kunjungan|lawatan|rundingan/iu
const requestConflict = /家族史|排除|否认|不考虑|指定|只考虑|普通门诊|社保|医保|保险|私立|和睦家|嘉会|华西|瑞金|复旦|中山|鼎植|浙大|中南|301|家人患|PUMCH|Jiahui|United Family|Dingzhi|Fudan|Ruijin|West China|Mount Elizabeth|Gleneagles|Raffles|\bVIP\b|subsid|insur|seguro|asuransi|family history|ruled out|negative for|no evidence of|histórico familiar|riwayat keluarga|sejarah keluarga|second opinion|segunda opinião|pendapat kedua|opini kedua|远程|第二意见|二次意见|复诊|病理会诊|线上|online|teleconsult|remot[eo]|follow.up|daring|dalam talian|susulan/iu
const international = /国际(?:部|自费|门诊|医疗|患者)|外籍|境外自费|internationa[l]|internacional|internasional|antarabangsa/iu
const ordinary = /普通门诊|普通号|普通初诊|普通专科|general outpatient|ordinary|standard clinic|ambulatório geral|klinik umum|klinik biasa/iu

// The selected purpose is a submitted fact even if the optional narrative was blank.
// Names from the suggested hospitals or from comparison rows are never a search query.
export function submittedVisit(report:GeneratedReport, input?:ArchiveIntake) {
  const purpose=input?.visitPurpose
  const selected=selectedTopic(purpose,'zh')?.topic ?? ''
  const request=[input?.chiefComplaint?.trim() || report.need,input?.careNeedOther].filter(Boolean).join(' ').trim()
  return {selected,request,text:[selected,request].filter(Boolean).join(' ')}
}

export function simpleVisitLabel(text:string) {
  const value=(text||'').normalize('NFKC').trim()
    .replace(/\b(?:breast|vascular|thoracic|general) surgery (?=(?:outpatient |specialist )?(?:visit|appointment|consultation|clinic))/gi,'specialist ')
  return initialVisit.test(value) && !extraService.test(value) &&
    !/同日|联合|(?:与|加|及|和)(?!已有|现有|既往|资料|病历|报告)|(?: and | with | plus | e | com | dan | dengan )(?!((?:an? |the )?specialist|(?:existing |prior )?(?:medical )?(?:records?|reports?)|revi(?:ew|são)|especialista|pakar|dokter|spesialis|tinjauan|semakan))|二诊|(?:两|多|[2-9])次|(?:(?:two|three|multiple|[2-9]) (?:visits?|consultations?))/iu.test(value) &&
    !/手术|疗程|治疗|理疗|放疗|化疗|种植|修复|切除|置换|surgery|implant|treatment|procedure|radiother|infusion|therapy|course|tratamento|cirurgia|pengobatan|rawatan|operasi|pembedahan|terapi/iu.test(value)
}

export function singleVisitBudget(b:Budget) {
  if(b.medical?.length!==1 || !simpleVisitLabel(b.standard) || b.screeningOffers || b.schedule?.planningOnly)return false
  const line=b.medical[0]
  if(line.billing && line.billing!=='separate')return false
  if(!feeItem.test(line.item) || extraService.test(line.item) || !simpleVisitLabel(b.standard+' '+line.item))return false
  const included=[line.note,b.standardNote].map(v=>(v||'').replace(excluded,'')).join(' ')
  return !extraService.test(included) &&
    !/复核病理|重读|病理切片|阅片|review of (?:pathology|scans)|slide review|pathology review|tinjauan patologi|semakan patologi|revisão de lâminas/iu.test(included)
}

// Exclude named providers in the estimate as well as the intake. Remove
// generic descriptions of the *channel* only, never a city or a proper name.
function namesProvider(value:string){
  const text=value.replace(/随医院(?:与专科)?变动|各医院不同|医院而异|国际门诊所在医院|(?:price|fee)s? (?:depends? on|var(?:y|ies) by) hospital\b|(?:not |isn.t )a hospital quote|\binternational (?:outpatient )?clinic\b|\bhospital international department\b/giu,' ')
  return hasOtherSite(text) || /和睦家|嘉会|华西|瑞金|复旦|中山|鼎植|浙大|中南|PUMCH|Jiahui|United Family|Dingzhi|Fudan|Ruijin|West China|Mount Elizabeth|Gleneagles|Raffles/iu.test(value)
}

const matchListing=(topic:string)=>listings.filter(id=>internationalVisits[id].match(topic))
const names=consultationNames.map(([name,...translations])=>({name,translations:translations.map(s=>s.toLowerCase())}))
function namedTopics(text:string){
  const key=text.toLowerCase()
  return [consultationTopic(text),...names.filter(row=>row.translations.some(s=>s.length>3 && key.includes(s))).map(r=>r.name)].join(' ')
}

export function primaryVisitListing(raw:unknown,input?:ArchiveIntake) {
  if (input?.careNeed==='second_opinion')return
  const report=raw as GeneratedReport|undefined, a=report?.aning,b=a?.budget
  if(!report || !a || !b || triageOnly(b) || (b.scoreBasis && 'status' in b.scoreBasis && b.scoreBasis.status==='urgent') || a.pricing?.consultationPair)return
  const scope=a.pricing?.visitExample ? {...b,medical:b.medical.map(line=>({...line,note:''}))} : b
  if(!singleVisitBudget(scope))return
  if(b.medical[0].cny && !a.pricing?.visitExample)return
  const {selected,request,text}=submittedVisit(report,input)
  if(!text || paediatricRequest(input?.dateOfBirth,text) || requestConflict.test(request) || hasOtherSite(request))return
  const label=b.standard+' '+b.medical[0].item
  const service=[label,b.standardNote,scope.medical[0].note].join(' ')
  if(ordinary.test(label) || namesProvider(service) || !international.test(service))return
  const requested=matchListing(namedTopics(request))
  const chosen=matchListing(selected)
  const ids=[...new Set([...requested,...chosen])]
  if(ids.length!==1)return
  const listing=ids[0]
  const documented=matchListing(namedTopics(b.disease||report.disease||''))
  if(documented.length && !documented.includes(listing))return
  return listing
}

function clinicParts(site:Example,lang:PatientLanguage) {
  const tx=patientCopy(lang)
  const department=tx(site.department,...departments[site.department])
  const hospital=tx('北京协和医院','Peking Union Medical College Hospital','Hospital da Faculdade de Medicina da União de Pequim',
    'Rumah Sakit Peking Union Medical College','Hospital Kolej Perubatan Kesatuan Peking')
  const campus=site.west ? tx('西院国际门诊','West Campus international clinic','ambulatório internacional do campus oeste',
    'klinik internasional kampus barat','klinik antarabangsa kampus barat') :
    tx('国际门诊','International clinic','ambulatório internacional','klinik internasional','klinik antarabangsa')
  return { hospital, campus, department }
}

function clinicTitle(site:Example,lang:PatientLanguage) {
  const {hospital,campus,department}=clinicParts(site,lang)
  return lang==='zh'?hospital+campus+' · '+department:[hospital,campus,department].join(' · ')
}

// A dated roster can only price one doctor's visit. It cannot price the
// patient's other providers, new testing, slide reviews or treatment.
export function applyVisitExample(report:GeneratedReport,lang:PatientLanguage,refs:Reference[],input?:ArchiveIntake) {
  const a=report.aning,b=a.budget,tx=patientCopy(lang)
  const id=primaryVisitListing(report,input)
  const line=b.medical[0]
  if(a.pricing?.visitExample){
    delete a.pricing.visitExample
    if(line){
      line.cny=null
      line.note=''
    }
  }
  if(!id || !line)return
  const found=refs.filter(r=>r.id===id)
  if(found.length!==1)return
  const clinics=new Map<string,{department:string;west:boolean;entries:number}>()
  for(const rate of found[0].visitRates??[]){
    if(rate.date<chinaDay(Date.now()))continue
    if(!rate.clinic)return
    const west=rate.clinic.match(/^([^()]+)门诊\(西院国际医疗\)$/)
    const department=west?.[1]??rate.clinic.match(/^国际医疗\(([^()]+)\)$/)?.[1]
    if(!department || !internationalVisits[id].department.test(department))return
    clinics.set(rate.clinic,{department,west:!!west,entries:(clinics.get(rate.clinic)?.entries??0)+1})
  }
  const service=[b.standard,line.item,submittedVisit(report,input).request].join(' ')
  if(/乳腺内科|放疗科|放射科|(?:radiation|clinical) oncolog|oncologia (?:radioterápica|médica)|onkologi radiasi/iu.test(service))return
  const requested=Object.entries(departments).filter(([key,terms])=>
    service.includes(key) || terms.some(term=>new RegExp('(?<!\\p{L})'+term+'(?!\\p{L})','iu').test(service)))
  // A stated specialty always wins. For an unspecified first visit use
  // one clearly labelled example, never a mixture of department ranges.
  if(requested.length>1)return
  const departmentHint=requested[0]?.[0] ?? (id==='imsBreast'?'乳腺外科':undefined)
  const matched=[...clinics.values()].filter(o=>Object.hasOwn(departments,o.department) &&
    (!departmentHint || departmentHint===o.department)).sort((a,b)=>b.entries-a.entries)
  // Prefer the best documented clinic, independent of its price. If
  // coverage is tied, there is no basis for selecting one over the other.
  if(!matched.length || matched[0].entries===matched[1]?.entries)return
  const {department,west}=matched[0]
  const fee=consultationFee(id,refs,department,west?'west':undefined)
  if(!fee)return
  const site={listing:id,department,west,date:fee.date}
  const evidence=a.pricing??={status:'no_match',records:[],flags:[],missing:[]}
  evidence.visitExample=site
  line.cny=fee.cny
  line.billing='separate'
  const title=clinicTitle(site,lang)
  line.note=tx('以'+title+'为例。费用随出诊医生和日期变化，检查及病理会诊另计。',
    'Example: '+title+'. Fees vary by doctor and date. Tests and pathology consultations cost extra.',
    'Exemplo de consulta no '+title+'. O valor varia conforme o médico e a data. Exames e pareceres de patologia são cobrados à parte.',
    'Contoh di '+title+'. Biaya bergantung pada dokter dan tanggal. Tes dan konsultasi patologi dikenakan biaya terpisah.',
    'Contoh di '+title+'. Caj bergantung pada doktor dan tarikh. Ujian dan konsultasi patologi dicaj berasingan.')
  return title
}

// An example in the national comparison is not a price at every suggested
// hospital. Match one unambiguous department and read the very same active
// appointment rates again after final budget reconciliation.
export function showVisitAtClinic(report:GeneratedReport, lang:PatientLanguage, refs:Reference[]) {
  const a=report.aning, site=a.pricing?.visitExample
  if(!site || !isVisitListing(site.listing) || !Object.hasOwn(departments,site.department) ||
     a.pricing?.consultationPair || !singleVisitBudget({...a.budget,medical:a.budget.medical.map(row=>({...row,note:''}))}))return
  const line=a.budget.medical[0]
  if(!line.cny || line.billing!=='separate' || !line.note?.includes(clinicTitle(site,lang)))return
  const fee=consultationFee(site.listing, refs, site.department,site.west?'west':undefined)
  if(!fee || fee.date!==site.date || fee.cny.some((x,i)=>x!==line.cny![i]))return
  const { hospital,campus,department }=clinicParts(site,lang)
  const tx=patientCopy(lang)
  const city=tx('北京','Beijing','Pequim','Beijing','Beijing')
  const sites=a.team.hospitals.filter(h=>h.name===hospital && h.city===city &&
    [h.level,h.profile,h.serviceLabel,h.doctors?.[0]?.department].includes(department))
  if(sites.length!==1)return
  const h=sites[0]
  const details=[h.profile,h.serviceLabel,h.highlight,h.wait,h.level].join(' ')
  if(/东院|东单|普通门诊|特需门诊|east campus|general outpatient|private clinic/i.test(details) ||
     !site.west && /西院|west campus/i.test(details))return
  const amount=fee.cny[0]===fee.cny[1]?String(fee.cny[0]):fee.cny.join('–')
  h.feeLabel=campus+' · '+department
  h.fee=(lang==='zh'?amount+' 元':'CNY '+amount)+' · '+
    tx('一次初诊','First visit','Primeira consulta','Kunjungan pertama','Lawatan pertama')
}
