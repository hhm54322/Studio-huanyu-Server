import {processPrefix} from './pricing/legacyNotice.js'
import {olderComparisons,reviewEstimate} from './pricing/estimateReview.js'
import { invalidAlternative } from './clinicalIntent.js'
import { screeningByIntake } from './screening.js'
import { discardHospitalQuotes } from './hospitalCosts.js'
import { definiteLargest } from './patientCostText.js'
import { applyVisitExample } from './pricing/visitExample.js'
import { addComparisonVisit, resetForeignQuotes } from './pricing/comparisonVisit.js'
import { applyPatientContent } from './patientContent.js'
import { restoreAssessment, restoreBilledAssessment } from './archiveAssessment.js'
import { refreshPair,restoreDiscussion } from './pricing/consultationPair.js'
import { clearUnsupportedOffer } from './patientComparison.js'
import { cleanReportCopy } from './reportCopy.js'
import { patientLanguage, type PatientLanguage } from './patientContext.js'
import { applyTriageAdvice } from './triageAdvice.js'
import {reportExchange} from './pricing/exchange.js'
import {reconcileRoutePrices} from './routeReview.js'
import {restoreDailyLiving, tripAllowance} from './pricing/living.js'
import { alignVisitDescription } from './pricing/visitItems.js'
import {isVisitListing} from './pricing/internationalVisits.js'
import { alignConsultation } from './pricing/initialConsultation.js'
import { restoreReadiness, type ArchiveIntake } from './archiveReadiness.js'
import { selectedTopic } from './knowledgeScope.js'
import { restoreEpisode, isolateMixedCharges } from './archiveEstimates.js'
import { archiveVisit, withoutGenericRequest } from './archiveStage.js'
import { importArchiveItems, restoreReferral } from './archiveInput.js'
import { finishComparison } from './marketDecision.js'
import { reconcileBillingNotes, syncBillingSummary } from './billingNotes.js'
import { separatePathCharges } from './pricing/exclusivePaths.js'
import { reconcileScenarios, describeDual } from './priceScenarios.js'
import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'
import { describeItinerary } from './visitCalendar.js'
import { benchmarkInDate } from './pricing/references.js'
export { needsVisitReferences } from './visitCalendar.js'
import { total } from './aningBudget.js'
import { contradictoryRoute, budgetScope, evaluationOnly } from './comparisonScope.js'
import { excludesPricedItem, excludesIntervention, interventionCharge, consultationOnly, treatmentLabel, visitCharge,recordsBeforeTreatment,preTravelOption } from './serviceScope.js'
import { alignImplantOptions } from './implantSite.js'
import { restoreRequestedVisit } from './requestedVisit.js'
import { courseBoundElsewhere, restoreCourseQuote, retireWithdrawnCourse } from './pricing/publishedCourse.js'
import { restoreServiceBudget } from './pricing/serviceGuide.js'
import { reportTerms } from './reportTerms.js'
import { archiveTerm } from './archiveTerms.js'

type Data = GeneratedReport['aning']
type Sources = NonNullable<Evidence['references']>
type Details = Data['budget']
const copy = {
  zh: '这笔预算只涵盖本次就诊的项目。医生建议的后续检查或治疗可能另收费。',
  en: 'This estimate covers the current visit. Further tests or treatment recommended by your doctor may cost extra.',
  id: 'Biaya di luar cakupan tidak dijumlahkan. Konfirmasikan rinciannya dengan rumah sakit.',
  ms: 'Caj di luar skop tidak dimasukkan dalam jumlah. Sahkan butiran dengan hospital.',
  pt: 'A cobrança fora do âmbito indicado foi excluída do total. Confirme os itens com o hospital.',
}
const assessmentLabels: Record<string,string> = {
  zh:'仅评估', en:'Assessment only', pt:'Apenas avaliação', id:'Hanya evaluasi', ms:'Penilaian sahaja',
}
const separateScenarios: Record<string,string> = {
  zh:'如果此次只做评估，可以先看评估费用。医生确认适合治疗后，再按建议的治疗方案准备预算。',
  en:'For an assessment alone, use the assessment estimate. If your doctor recommends treatment, use the estimate for that treatment.',
  pt:'Os valores das opções são independentes. Não os some. Se fizer apenas a avaliação, considere só os itens de avaliação. O médico confirmará se o tratamento é indicado.',
  id:'Biaya setiap pilihan dihitung terpisah. Jangan menjumlahkannya. Untuk evaluasi saja, lihat hanya biaya evaluasi. Dokter akan memastikan apakah pengobatan diperlukan.',
  ms:'Anggaran setiap pilihan berasingan. Jangan jumlahkannya. Untuk penilaian sahaja, rujuk caj penilaian sahaja. Doktor akan mengesahkan sama ada rawatan sesuai.',
}

function reconcileCharges(report: GeneratedReport, excluded: string, locale: PatientLanguage, need: string, extra: Sources) {
  const a = report.aning
  const {budget: b, world: w} = a
  const branches = separatePathCharges(b,locale)
  if (branches) {
    // A legacy sum of incompatible treatments has no comparable market.
    for (const [i,row] of w.routes.entries()) {
      clearUnsupportedOffer(row)
      delete row.visitQuote
      if (i<2 && /^(?:中国|china|tiongkok|cina|🇨🇳)/i.test(row.country)) {
        row.method=i?b.alternative:b.standard
        row.tech=(i?b.alternativeDescription:b.standardDescription) || ''
      }
    }
    w.interpretation=[]
    w.waitSummary=''
    b.reminders=[b.standardNote,b.planComparison!,b.costAdvice]
    delete b.patientReminders
  }
  const original = b.standard
  const priorAlternative = b.alternative
  // Remove only the retired system-generated comparison prefix. Preserve
  // the actual service definition, pricing assumptions and exclusions.
  for (const r of b.medical) {
    const note=r.note?.replace(processPrefix,'')
    if (note) r.note = note
  }
  const restricted = excludesIntervention(b.standardNote)
  const visitOnly = consultationOnly(b.standard)
  const assessment = visitOnly || restricted || /仅评估不含治疗|(?:仅含|仅限|只含|只做).{0,18}(?:评估|检查|会诊)|不含手术|assessment only|consultation only/i.test(b.standardNote)
  const secondary = /术中|术后|住院|重症监护|植体植入|固定修复体|牙冠|inpatient|postoperative|intensive care|perioperative|intraoperative|early outpatient follow-up|复查与随访评估/i
  const workupOnly = !/治疗情景含/.test(b.standardNote) && /仅评估不含治疗|仅含评估与筛查|仅含.{0,8}评估与检查|assessment only/i.test(b.standardNote)
  const outsideScope = (row: Details['medical'][number]) => (visitOnly && !visitCharge(row.item)) ||
    excludesPricedItem(b.standardNote, [row]) ||
    (restricted && !!row.cny && interventionCharge(row.item)) ||
    (workupOnly && /回输|细胞产品|制备|清除化疗|输注后|植骨|植体植入|固定修复体|早期复查与疗效评估|桥接或控制病情治疗|并发症监测与支持治疗|复查与随访评估|药品覆盖范围核对/.test(row.item))
  const conflict = b.medical.some(outsideScope)
  if (conflict) {
    const outside = b.medical.filter(row => outsideScope(row) ||
      (assessment && secondary.test(row.item)))
    // The archived original remains intact. Disputed items must not be
    // sold as optional extras or presented as zero-cost services.
    const kept = b.medical.filter(row => !outside.includes(row))
    if (kept.length) {
      b.medical = kept
      if (assessment && workupOnly && /治疗$/.test(b.standard)) b.standard = b.standard.replace(/与治疗$/, '')
    } else if (visitOnly) b.medical = [{item:b.standard, cny:null, note:excluded}]
    else b.medical = b.medical.map(row => ({...row, cny: null, note: excluded}))
    const stale = /合计|总计|总预算|医疗及生活|医疗与生活|total cost/i
    b.reminders = b.reminders.filter(t => !stale.test(t))
    b.patientReminders = [excluded, ...(b.patientReminders ?? []).filter(t => !stale.test(t) && t !== excluded)].slice(0, 3)
    const main = definiteLargest(kept)
    b.costAdvice = !main ? excluded :
      visitOnly && locale==='zh' ? '先把已有报告发给我们，我们可以帮你向专科确认还缺哪些资料。需要新做的检查另收费。' :
      visitOnly && locale==='en' ? 'We can ask the specialist which records to send in advance. Any new tests would cost extra.' :
      locale==='zh' ? assessment
        ? '这次评估中，“'+main.item+'”是主要开支之一。可以先把已有资料发给我们，了解哪些结果能直接用于这次就诊。'
        : '“'+main.item+'”是主要开支之一。预约前，我们可以帮你问清这项费用包含哪些服务，哪些需要另付。'
      : locale==='en' ? assessment
        ? 'A major cost is '+main.item+'. Share your reports with us so we can ask which results the specialist can use for this visit.'
        : 'A major cost is '+main.item+'. We can check which services this covers and what might cost extra before you book.'
      : excluded
  }
  if (b.medical.some(r => r.cny && /基台与固定修复/.test(r.item))) {
    b.standardNote = b.standardNote.replace(/仅评估不含治疗，(?=治疗情景含)/, '')
  }
  alignImplantOptions(b,need)
  discardHospitalQuotes(a.team)
  // The table owns optional units. Retire saved copies and sums derived
  // from the former assumption that every optional row was additive.
  b.reminders=b.reminders.filter(t=>!/^(?:按条件另计|Conditional extra|Tambahan bersyarat|Adicional condicional)\s*·/i.test(t))
  // Reject a procedure label on an assessment before matching any rates.
  const restored=restoreBilledAssessment(a,locale)
  const revised = reconcileScenarios(b, locale, a.pricing, need)
  if(priorAlternative!==b.alternative && invalidAlternative(priorAlternative,need)){
    // The original intervention and its international comparisons cannot
    // describe the new visit, even if they shared a site or a currency.
    for(const [i,r] of w.routes.entries()){
      if(i===0 || !(r.method===priorAlternative || invalidAlternative(r.method,need) ||
        (i%2===1 && w.routes[i-1]?.country===r.country)))continue
      clearUnsupportedOffer(r)
      delete r.visitQuote
      r.method=b.alternative
      if(i===1)r.tech=b.alternativeNote
    }
    w.interpretation=w.interpretation.filter(line=>!line.includes(priorAlternative) && !invalidAlternative(line,need))
    if(b.planComparison && !w.interpretation.includes(b.planComparison))w.interpretation.push(b.planComparison)
    if(b.uncertainty && invalidAlternative(b.uncertainty,need))b.uncertainty=b.planComparison||b.alternativeNote
  }
  // Use the bill after evidence matching. An itemised complete course may
  // already have a more specific title than a generic procedure label.
  b.standard=treatmentLabel(b)??b.standard
  const standalone = alignConsultation(report, locale as keyof typeof copy, need, extra)
  if (revised || standalone) {
    // Archived reminders may contain precomputed sums using the old base.
    b.reminders = b.reminders.filter(line => !/含此项的医疗合计|total medical|medical total with this item|total médico|total biaya medis|jumlah kos perubatan/i.test(line))
    // The interpretation is checked against the final scope below.
  }
  const scope = budgetScope(b)
  if (scope === 'treatment' && b.medical.some(r => interventionCharge(r.item)) && evaluationOnly(b.alternative || '') &&
      /第一笔|第二笔|第一种|第二种|first (?:option|estimate)|segunda opção|pilihan (?:kedua|pertama)|skenario (?:pertama|kedua)/i.test(b.planComparison ?? ''))
    describeDual(b, locale)
  const review = scope === 'consultation'
  const planningOnly = scope === 'planning'
  if (planningOnly) alignVisitDescription(b,locale as keyof typeof copy)
  // Mark an assessment of an operation as such on every priced row. It has
  // no comparable foreign procedure price, even if the procedure names match.
  // A verified visit is identified by the price source, stage and actual
  // charge, including translated titles. A generic suffix used to destroy
  // the visit identity and overwrite later treatment guidance on reopen.
  const binding=a.pricing?.budgetBasis
  const postedVisit=binding?.kind==='posted'&&!!binding.source&&isVisitListing(binding.source)&&
    b.singlePlan&&b.schedule?.reviewOnly&&b.medical.length===1&&visitCharge(b.medical[0].item)&&
    visitCharge(b.standard)&&!interventionCharge(b.standard)
  const limited = review && !postedVisit && !evaluationOnly(b.standard)
  const suffix = assessmentLabels[locale]
  const assessmentTitle = (s: string) => !s || /评估|复核|assessment|avaliação|penilaian|evaluasi/i.test(s) ? s : s + ' · ' + suffix
  const oldAlternative = b.alternative
  if (limited) b.standard = assessmentTitle(b.standard)
  // Restoring the first label must not suppress a different, independently
  // priced assessment of the second option.
  if ((limited || (restored && b.alternativeCny)) && b.alternativeNote &&
      budgetScope({standard:b.alternative, standardNote:b.alternativeNote, medical:[]}) === 'consultation')
    b.alternative = assessmentTitle(b.alternative)
  if (planningOnly || limited || (conflict && review)) {
    b.planComparison = b.standardNote
  } else if (scope === 'treatment' && b.planComparison &&
    /(?:本报告|本次|本方案).{0,55}不含治疗|this (?:report|estimate) excludes treatment|este relatório não inclui tratamento|laporan ini tidak (?:termasuk|mencakup|merangkumi) (?:rawatan|pengobatan)/i.test(b.planComparison)) {
    b.planComparison = separateScenarios[locale]
  }
  // A changed domestic scope cannot validate old international treatment
  // prices, even when the same short label appears in another country.
  const rescope = branches || restored || (conflict && review) || planningOnly || limited
  if (rescope) {
    w.interpretation = []
    w.waitSummary = ''
  }
  const key = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').replace(/^调强放疗\(IMRT\)$/i, 'IMRT').toLowerCase()
  for (const [i, r] of w.routes.entries()) {
    const domestic = i < 2 && /^(?:中国|china|tiongkok|cina|🇨🇳)/i.test(r.country)
    if (domestic && i===1 && priorAlternative!==b.alternative && key(r.method||'')===key(priorAlternative) &&
        b.alternativeCny) {
      r.method=b.alternative
      r.tech=b.alternativeNote
      r.outcome=r.wait=r.experience=''
      r.days=null
      r.scores=[null,null,null,null,null]
    }
    // Re-read the label after adding the assessment qualifier. Prices
    // must never depend on whether the report has already been opened.
    const same = domestic && !!r.method && (key(r.method) === key(i ? oldAlternative : original) ||
      (i===1 && key(r.method)===key(b.alternative)))
    if ((domestic && !same) || contradictoryRoute(r.method, r.tech)) {
      clearUnsupportedOffer(r)
      // A bundled alternative has no independent breakdown to support it.
      // Preserve the primary itemised estimate if only the comparison is wrong.
      if (same && i === 1) b.alternativeCny = null
      r.days = r.usd = r.local = null
      r.scores = [null, null, null, null, null]
      w.interpretation = []
      continue
    }
    if (rescope && !domestic) {
      r.days = r.usd = r.local = null
      r.scores = [null, null, null, null, null]
      clearUnsupportedOffer(r)
      continue
    }
    if (restored && same && !(i && b.alternativeCny)) {
      clearUnsupportedOffer(r)
      r.tech=i ? b.alternativeDescription || b.alternativeNote : b.standardDescription || b.standardNote
    } else if (same && (review || planningOnly)) {
      const note = i ? b.alternativeNote : b.standardNote
      // Use the actual scope instead of imported text about surgery.
      if (note && (rescope || /手术|切除|微创|显微镜|机器人|术后|开胸|lobectomy|surgical|resection|postoperative/i.test(r.tech)))
        r.tech = note
    }
    if (same) {
      r.method = i ? b.alternative : b.standard
      r.local = i ? b.alternativeCny : total(b.medical)
      if (!r.local) r.scores[0] = null
      r.currency = 'CNY'
      if (standalone && i===1) r.tech=b.alternativeNote
    }
  }
}

// Only the detached public copy is updated.
export function normalizeSavedReport(report: GeneratedReport, locale: string, extra: Sources, input?: ArchiveIntake, tariffs: Evidence['records'] = [], volumes?: Evidence['volumes'], scoreRates?:Evidence) {
  importArchiveItems(report,locale,input)
  resetForeignQuotes(report)
  if (report.aning?.pricing?.references) {
    report.aning.pricing.references = report.aning.pricing.references.filter(r=>benchmarkInDate(r))
  }
  extra=extra.filter(r=>benchmarkInDate(r))
  if (patientLanguage(locale) && applyTriageAdvice(report,locale,input) &&
      report.aning.budget.scoreBasis && 'status' in report.aning.budget.scoreBasis && report.aning.budget.scoreBasis.status==='mismatch')
    return cleanReportCopy(report,locale)
  const a = report.aning
  if (!a?.budget?.standard || !Array.isArray(a.budget.medical) || !a.world?.routes?.length ||
      !Array.isArray(a.team?.hospitals) || !a.team.timeline) return
  if (!patientLanguage(locale)) return
  const excluded = copy[locale]
  const inherited=a.pricing?olderComparisons(a.pricing,a.budget):[]
  const b = a.budget
  if ('score' in b) report.score = b.score
  // Early saved submissions may predate the pricing envelope.
  if (a.pricing) {
    a.pricing.records ??= []
    a.pricing.flags ??= []
    a.pricing.missing ??= []
  }
  const sheets = extra.filter(r=>['xhVision','bjVision','nhsaProton','npcStandardCourse','btScreen'].includes(r.id))
  if (sheets.length || tariffs.length) {
    const e: Evidence = a.pricing ??= {status: 'no_match', records: [], missing: [], flags: []}
    e.references = [...(e.references ?? []).filter(r=>!sheets.some(x=>x.id===r.id)), ...sheets]
    e.records = [...e.records.filter(r=>!tariffs.some(x=>x.id===r.id)), ...tariffs]
  }
  const request = [input?.visitPurpose==='premium_checkup' ? input.chiefComplaint ?? report.need : input?.chiefComplaint || report.need, input?.careNeedOther].filter(Boolean).join(' ')
  restoreReferral(report,locale,extra,request)
  restoreRequestedVisit(report,locale,request,input)
  if(input && a.pricing?.flags.includes(archiveVisit) && input.visitPurpose==='premium_checkup' &&
      !b.medical.some(r=>r.cny) && !input.hasRecords && !input.chiefComplaint?.trim()) {
    const offer=screeningByIntake(input,locale,extra)
    if(offer) {
      a.pricing.flags=a.pricing.flags.filter(f=>f!==archiveVisit)
      a.pricing.screeningExample=offer.variant
      Object.assign(b,offer.budget)
      Object.assign(a.team,offer.sites)
      report.disease=b.disease
      for(const [i,row] of a.world.routes.entries())row.method=i%2?b.alternative:b.standard
    }
  }
  if(!input?.hasRecords && input?.visitPurpose!=='premium_checkup'){
    // Form-only archives may contain an illustrative radiotherapy bill
    // but no free text. Match the selected category to the recorded
    // service. Never use an empty narrative as consent to a treatment.
    const topic=!request.trim()&&(locale==='zh'||locale==='en')?selectedTopic(input?.visitPurpose,locale):undefined
    const described=topic&&[topic.label,topic.topic].some(name=>b.disease?.toLowerCase().includes(name.toLowerCase()))
    const scope=request.trim()||(
      described&&/示例|情景|illustration|example/i.test(b.standard+' '+b.standardNote)&&
      /调强|IMRT|intensity.modulated/i.test(b.standard)?b.disease:'')
    restoreEpisode(a,locale,scope,input?.dateOfBirth)
  }
  isolateMixedCharges(a,locale,request,input?.dateOfBirth)
  const bound=courseBoundElsewhere(a)
  retireWithdrawnCourse(a,extra)
  const recordedService=b.standard
  const restoredVisit=restoreAssessment(report,locale,extra,input)
  const visit=a.pricing?.screeningExample?undefined:applyVisitExample(report, locale, extra, input)
  // Some early form-only submissions have no narrative. An explicitly
  // itemised visit can be checked against the archived service title.
  const rateRequest=request || (restoredVisit && evaluationOnly(recordedService) ? recordedService : '')
  reconcileCharges(report, excluded, locale, a.pricing?.flags.includes(archiveVisit) ? withoutGenericRequest(rateRequest) : rateRequest, extra)
  // Resolve the actual billed stage first. Some early records appended
  // treatment rows to an explicitly assessment-only charge description.
  if(!bound||['imsBlood','imsLymphoma','shSinoCourse'].includes(a.pricing?.budgetBasis?.source??''))restoreCourseQuote(report,locale,extra,request,input)
  restoreServiceBudget(report,locale,request,input)
  // Re-open old unbound estimates using the same intent as a new draft.
  // An inquiry about whether the clinic can accept records must not
  // change into an unsolicited purchase of a video or written opinion.
  if((locale==='zh'||locale==='en') && !a.alert && !a.pricing?.budgetBasis?.source && !b.singlePlan &&
     b.alternativeBasis==='independent' && budgetScope(b)==='treatment' &&
     /远程|在线|线上|视频|\b(?:remote|virtual|online|video|teleconsultation)\b/i.test(b.alternative) &&
     !/医院|诊所|中心|收费单|票据|\b(?:hospital|clinic|invoice|provider quote)\b/iu.test(
       b.alternative+' '+(b.alternativeNote||'').replace(/(?:不同|各家)医院|(?:different|various) (?:clinics|hospitals)/gi,'')) &&
     recordsBeforeTreatment(request,input?.careNeed)){
    const previous=b.alternative
    Object.assign(b,preTravelOption(locale))
    for(const [i,row]of a.world.routes.entries()){
      if(row.method!==previous && i!==1)continue
      clearUnsupportedOffer(row)
      delete row.visitQuote
      row.method=b.alternative
      row.tech=b.alternativeNote
    }
    a.world.interpretation=a.world.interpretation.map(s=>s.includes(previous)?b.alternativeNote:s)
  }
  const appointment=restoreDiscussion(report,locale,extra,input)
  refreshPair(a,appointment?[appointment]:extra,locale)
  reconcileRoutePrices(a,reportExchange(a.pricing?.exchange))
  if(a.pricing?.consultationPair){
    for(const [i,row] of a.world.routes.slice(0,2).entries()){
      const region=report.countries?.[i]
      if(region)region.fee=row.local ? row.currency+' '+row.local.join('–') : '—'
    }
  }
  a.team.hospitals = a.team.hospitals.filter((h,i,all) =>
    all.findIndex(row => row.name.trim() === h.name.trim() && row.city === h.city) === i).slice(0,3)
  for (const h of a.team.hospitals) {
    if (/^(待核实|待确认|待定)$/.test(h.name) && h.city && !h.city.includes('待')) h.name = h.city + ' · ' + h.name
  }
  restoreReadiness(report, extra, input,scoreRates)
  describeItinerary(report, locale, extra)
  restoreDailyLiving(b,locale as keyof typeof copy,request)
  tripAllowance(b,locale as keyof typeof copy,request)
  reconcileBillingNotes(a, locale)
  if (['pt','ms','id'].includes(locale)) {
    const translated = reportTerms(a, locale)
    report.aning = JSON.parse(JSON.stringify(translated, (_, v) =>
      typeof v === 'string' ? archiveTerm(v, locale) : v))
  }
  // Clean archived wording before deriving a second cell from that wording.
  Object.assign(report, cleanReportCopy(report, locale))
  applyPatientContent(report, locale, volumes,request,input,extra)
  const home=report.aning.world.routes[0]
  if(home){
    delete home.visitQuote
    if(visit && home.local && home.currency==='CNY')home.visitQuote={facility:visit,scope:'consultation'}
  }
  addComparisonVisit(report,locale,extra,input)
  finishComparison(report.aning,locale)
  if(report.aning.pricing)reviewEstimate(report.aning.budget,report.aning.pricing,inherited,{request,locale,birth:input?.dateOfBirth})
  syncBillingSummary(report)
  return report
}
