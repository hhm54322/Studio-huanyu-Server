import type { GeneratedReport } from './types.js'
import type { Evidence } from './pricing/catalog.js'
import { approvedReference } from './pricing/references.js'
import { budgetScope } from './comparisonScope.js'
import { patientCopy, patientLanguage, phaseCopy, triageOnly, visitStage, type PatientLanguage } from './patientContext.js'

type Sources = NonNullable<Evidence['references']>
type Days = [number, number]

function valid(days?: Days): days is Days {
  return !!days && days.length === 2 && days.every(n => Number.isSafeInteger(n) && n > 0) && days[0] <= days[1]
}
function source(r: Sources[number]) {
  return (r.id === 'consultationStay' || r.id === 'consultationArrival' || r.id === 'oncologyArrival') &&
    approvedReference(r.id, r.url) && !!r.checkedAt && valid(r.planningDays)
}
export function needsVisitReferences(raw: unknown) {
  const a = (raw as GeneratedReport | undefined)?.aning
  if (!a?.budget?.standard || triageOnly(a.budget)) return false
  const refs = a.pricing?.references?.filter(source) ?? []
  return !refs.some(r => r.id === 'consultationStay') || !refs.some(r => r.id !== 'consultationStay')
}

function duration(days: Days, lang: PatientLanguage) {
  const tx = patientCopy(lang)
  return [...new Set(days)].join('–') + tx('天', days[1] === 1 ? ' day' : ' days', days[1] === 1 ? ' dia' : ' dias', ' hari', ' hari')
}

// An initial appointment, a stay for consultation with tests and a clinical
// interval have distinct clocks. No intake flow here selects a date. Archived
// proposed trips are not bookings and do not determine costs or length of stay.
export function describeItinerary(report: GeneratedReport, locale: string, extra: Sources = []) {
  const a = report.aning
  if (!a?.budget || triageOnly(a.budget) || !patientLanguage(locale)) return
  const {budget:b,team,world} = a
  const tx = patientCopy(locale)
  const normal = !!b.standard && Array.isArray(b.medical)
  const schedule = b.schedule ??= { trips: [], arrival: null, treatmentDays: null, continuous: false }
  if (normal) {
    const scope = budgetScope(b)
    if (scope === 'planning') schedule.planningOnly = true
    else delete schedule.planningOnly
    if (scope === 'consultation') {
      schedule.reviewOnly = true
      delete b.imrtSessions
    } else delete schedule.reviewOnly
    if (scope !== 'treatment') delete schedule.reference
    schedule.trips = []
    schedule.arrival = null
    schedule.continuous = false
    const p = schedule.reference
    if (!p || p.staged || p.healing) schedule.treatmentDays = null
    else {
      const factor = p.unit === 'week' ? 7 : p.unit === 'month' ? 30 : 1
      schedule.treatmentDays = [p.range[0] * factor, p.range[1] * factor]
    }
  }
  const refs = a.pricing?.references?.filter(source) ?? []
  const oncology = refs.find(r => r.id === 'oncologyArrival')
  const visit = oncology ?? refs.find(r => r.id === 'consultationArrival') ??
    extra.find(r => r.id === 'consultationArrival' && source(r))
  const stay = [...refs,...extra].find(r => r.id === 'consultationStay' && source(r))
  // A check made in the course of reading a different record must not silently
  // change this person's specialty or appointment requirements.
  if (visit || stay) {
    const pricing: Evidence = a.pricing ??= {status:'no_match', records:[], missing:[], flags:[]}
    pricing.references = [
      ...(pricing.references ?? []).filter(r => !['oncologyArrival','consultationStay','consultationArrival'].includes(r.id)),
      ...(visit ? [visit] : []), ...(stay ? [stay] : []),
    ]
  }
  const review = !!schedule.reviewOnly
  const planning = !!schedule.planningOnly
  const stage = normal ? visitStage(b) : review ? 'consultation' : 'treatment'
  const phase = phaseCopy(stage, locale)
  const first = visit?.planningDays && duration(visit.planningDays, locale)
  const window = stay?.planningDays && duration(stay.planningDays, locale)
  const prior = oncology
    ? tx('行前完成病历预审和远程会诊', 'With a records review and video consultation before travel', 'Com análise dos documentos e videoconsulta antes da viagem', 'Setelah peninjauan rekam medis dan konsultasi video sebelum berangkat', 'Selepas semakan rekod dan konsultasi video sebelum berlepas')
    : tx('行前已约好门诊', 'With an appointment arranged before travel', 'Com a consulta agendada antes da viagem', 'Dengan janji yang dibuat sebelum berangkat', 'Dengan temu janji yang dibuat sebelum berlepas')
  const landing = first
    ? tx('抵达后约' + first, 'About ' + first + ' after arrival', 'Cerca de ' + first + ' após a chegada', 'Sekitar ' + first + ' setelah tiba', 'Kira-kira ' + first + ' selepas tiba')
    : tx('按预约时间面诊', 'Attend at the agreed time', 'Consulta na data combinada', 'Sesuai jadwal konsultasi', 'Mengikut janji temu')
  const visitText = first ? prior + ' · ' + landing :
    tx('请门诊确认具体日期后再定行程。', 'Get the clinic date before you travel.', 'Confirme a data da consulta antes de viajar.', 'Pastikan tanggal konsultasi sebelum berangkat.', 'Sahkan tarikh temu janji sebelum bertolak.')
  if (first || b.firstVisit) b.firstVisit = landing
  if (first && review) {
    if (world?.routes?.[0]) world.routes[0].wait = visitText
    if (report.countries?.[0]) report.countries[0].wait = visitText
  }
  const stayText = window
    ? tx('初诊和按需补查预计' + window + '，后续治疗另排。', 'Allow ' + window + ' for consultation and any tests. Plan treatment separately.', 'Reserve ' + window + ' para consulta e eventuais exames. Planeje o tratamento à parte.', 'Sediakan ' + window + ' untuk konsultasi dan tes bila perlu. Jadwalkan pengobatan secara terpisah.', 'Peruntukkan ' + window + ' bagi konsultasi dan ujian jika perlu. Rancang rawatan secara berasingan.')
    : tx('先确认初诊和取结果的日期。', 'Confirm when you can see the doctor and get the results.', 'Confirme as datas da consulta e dos resultados.', 'Pastikan tanggal konsultasi dan hasil pemeriksaan.', 'Sahkan tarikh konsultasi dan keputusan ujian.')
  if (normal || review) {
    b.stay = stayText
    team.duration = review ? stayText : phase.decision
    if (report.plan) report.plan.duration = team.duration
  }
  if (!schedule.reference && normal) {
    b.course = phase.rhythm
    if (b.guide?.captions) {
      b.guide.courseTitle = tx('就诊节奏','Care schedule','Etapas do atendimento','Tahap perawatan','Peringkat penjagaan')
      b.guide.captions[3] = tx('按面诊时确定的方案安排', 'Timing depends on the plan agreed at the visit', 'Datas definidas de acordo com o plano da consulta', 'Jadwal mengikuti rencana saat konsultasi', 'Jadual mengikut pelan semasa konsultasi')
    }
  }
  if (review && valid(oncology?.stagingDays)) {
    const d = duration(oncology.stagingDays, locale)
    b.course = tx('如需补充分期检查，约需' + d, 'Extra staging tests, if needed, take about ' + d, 'Exames adicionais de estadiamento, se indicados, levam cerca de ' + d, 'Tes stadium tambahan bila perlu sekitar ' + d, 'Ujian penentuan peringkat tambahan jika perlu sekitar ' + d)
    if (b.guide) b.guide.courseTitle = tx('补充分期检查','Additional staging tests','Exames de estadiamento','Tes penentuan stadium','Ujian penentuan peringkat')
  }
  if (team.timeline?.[1]) team.timeline[1].time = landing
  if (report.plan?.timeline?.[1]) report.plan.timeline[1].time = landing
  if (!normal || team.timeline?.length !== 4) return
  const times=visitSteps(locale,!!(b.scoreBasis && 'status' in b.scoreBasis && b.scoreBasis.status==='urgent'),landing)
  for (const [i,row] of team.timeline.entries()) row.time = times[i]
  if (report.plan?.timeline?.length === 4)
    for (const [i,row] of report.plan.timeline.entries()) row.time = times[i]
}

export function visitSteps(locale:PatientLanguage,urgent:boolean,landing:string){
  const tx=patientCopy(locale)
  return [
    urgent
      ? tx('医生确认适合出行后','Once a clinician clears you to travel','Após liberação médica para viajar',
          'Setelah dokter menyatakan Anda aman bepergian','Selepas doktor mengesahkan anda sesuai untuk perjalanan')
      : tx('出发前', 'Before travel', 'Antes de viajar', 'Sebelum berangkat', 'Sebelum berlepas'),
    landing,
    tx('拿到评估意见后', 'After the assessment', 'Após a avaliação', 'Setelah evaluasi', 'Selepas penilaian'),
    tx('返程前及回国后', 'Before and after returning home', 'Antes e depois do regresso', 'Sebelum dan sesudah pulang', 'Sebelum dan selepas pulang'),
  ]
}
