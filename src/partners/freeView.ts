import { isCalculatedCopy } from '../report/pricing/estimateReview.js'
import { reflectPaymentChoice } from '../report/paymentGuidance.js'
import { lookupArchive } from '../report/archiveInput.js'
import { assessmentRequest } from '../report/archiveAssessment.js'
import { pairSource } from '../report/pricing/consultationPair.js'
import {courseLookups} from '../report/pricing/courseBudget.js'
import {retrieve,selectSources} from '../report/pricing/retrieve.js'
import type {Evidence} from '../report/pricing/catalog.js'
import { needsOfficeSheet } from '../report/pricing/providerSheet.js'
import { primaryVisitListing } from '../report/pricing/visitExample.js'
import { consultationListing } from '../report/pricing/initialConsultation.js'
import { needsRoutineRate } from '../report/pricing/officeVisit.js'
import { clinicalService } from '../report/pricing/serviceEvidence.js'
import { patientScope } from '../report/pricing/patientScope.js'
import { reportServices } from '../report/reportServices.js'
import { patientWording } from '../report/patientWording.js'
import { scoreRequest, type ArchiveIntake } from '../report/archiveReadiness.js'
import { careDirection } from '../report/careDirection.js'
import { patientLanguage } from '../report/patientContext.js'
import { cleanReportCopy } from '../report/reportCopy.js'
import { needsCentreVolumes } from '../report/centreVolumes.js'
import { safetyStatus } from '../report/triageAdvice.js'
import { lookupVolumes } from '../report/pricing/centres.js'
import { screeningMenu } from '../report/pricing/screeningMenu.js'
import { requestedComparisons, resetForeignQuotes } from '../report/pricing/comparisonVisit.js'
import { clinicGuides, describeAccess } from '../report/pricing/clinicAccess.js'
import { syncSiteSummary } from '../report/billingNotes.js'
import { prepareSiteLookup } from '../report/providerGuidance.js'
import { shanghaiCentre } from '../report/pricing/centreIdentity.js'
import { attachProviderNotice, noticeRequests, serviceRequests } from '../report/pricing/providerNotice.js'
import {lockedPortrait} from './preview.js'
import type { PartnerMatch } from './match.js'
import { dentalDirectory } from '../report/pricing/departmentProfiles.js'
import { isConsultationDepartment, isVisitListing } from '../report/pricing/internationalVisits.js'
import { normalizeSavedReport, needsVisitReferences } from '../report/savedReport.js'
import type { GeneratedReport } from '../report/types.js'
import { beamQuestion, isPlanningForBeam, showBeamExample } from '../report/pricing/radiationExample.js'
import { archivedVisitReferences, beamReferences, isProfile } from '../report/pricing/references.js'
import { profileNames } from '../report/pricing/teamEvidence.js'
import { pool } from '../db/pool.js'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
const locked: Record<string, [string, string, string]> = {
  ru: [
    'Специалист',
    'Сведения о враче доступны в профессиональном отчёте',
    'Приём подтверждает больница',
  ],
  mn: [
    'Мэргэжлийн эмч',
    'Эмчийн мэдээллийг мэргэжлийн тайлангаас үзнэ үү',
    'Эмнэлэг үзлэгийн цагийг баталгаажуулна',
  ],
  zh: ['专科医生', '专业报告解锁专家信息', '接诊安排由医院确认'],
  en: [
    'Specialist',
    'Unlock specialist details in the professional report',
    'Availability is confirmed by the hospital',
  ],
  id: [
    'Dokter spesialis',
    'Buka detail spesialis melalui laporan profesional',
    'Jadwal dikonfirmasi rumah sakit',
  ],
  ms: [
    'Pakar',
    'Buka maklumat pakar melalui laporan profesional',
    'Jadual disahkan oleh hospital',
  ],
  pt: [
    'Especialista',
    'Consulte os dados do especialista no relatório profissional',
    'Disponibilidade sujeita à confirmação do hospital',
  ],
}
const directoryNames = [
  ...profileNames(),
  ...Object.values(dentalDirectory).flatMap((p) => [
    p.zh.split(' · ')[1],
    p.en.split(' · ')[1],
  ]),
  'Zhou Lili',
]
const protectedRef = (id: string) =>
  isProfile(id) || isConsultationDepartment(id) || isVisitListing(id) || id === 'spineNav' || !!clinicalService(id) || Object.hasOwn(dentalDirectory, id)
type Ref = { id: string; url: string; checkedAt?:string; digest?:string; planningDays?:number[]; stagingDays?:number[] }
export type UnlockedExpert = {
  name: string
  hospital: string
  department: string
  title: string
  focus: string
  portrait: string | null
  evidence: Array<{ source: string; checkedAt: string; facts: Record<string, string> }>
  source: 'partner_directory'
  availabilityConfirmed: false
}
// Project a separate public copy. The signed-in reviewer keeps the source report.
export function freeView(
  raw: unknown,
  locale: string,
  otherNames: string[] = [],
  visits: Awaited<ReturnType<typeof archivedVisitReferences>> = [],
  input?: ArchiveIntake,
  tariffs: Evidence['records'] = [],
  volumes?: Evidence['volumes'],
  scoreRates?:Evidence,
) {
  if (!raw || typeof raw !== 'object') return raw
  // Resolve exact legacy translations before cleaning individual words.
  const archived = structuredClone(raw) as GeneratedReport
  const normalized = normalizeSavedReport(archived, locale, visits, input, tariffs, volumes,scoreRates)
  const result = (normalized ?? cleanReportCopy(archived, locale)) as Record<string, any>
  const [specialist, upgrade, confirm] = locked[locale] ?? locked.en
  // Some archives know the month only. Preserve that precision without
  // leaking the source language into a localized issue date.
  if(locale!=='zh' && typeof result.date==='string'){
    const date=result.date.trim().match(/^(\d{4})年(0?[1-9]|1[0-2])月(?:(0?[1-9]|[12]\d|3[01])日?)?$/u)
    if(date)result.date=[date[1],date[2].padStart(2,'0'),date[3]?.padStart(2,'0')].filter(Boolean).join('-')
  }
  const data = result.aning
  patientScope(data, locale, input?.chiefComplaint || normalized?.need || '')
  if(data?.budget?.scoreBasis){delete data.budget.scoreBasis.audit;delete data.budget.scoreBasis.spans}
  const refs: Ref[] = data?.pricing?.references ?? []
  const privateLinks = refs
    .filter((r) => protectedRef(r.id))
    .map((r) => r.url)
    .filter(Boolean)
  if (data?.pricing) {
    // The public client uses the itinerary references and the research
    // samples. A unit tariff or an unapproved source is not a patient quote.
    data.pricing = {
      studySamples: data.pricing.studySamples,
      references: refs.filter(r => !protectedRef(r.id)).map(
        ({id,url,checkedAt,digest,planningDays,stagingDays}) => ({id,url,checkedAt,digest,planningDays,stagingDays}),
      ),
    }
  }
  if (data?.budget?.reminders)
    data.budget.reminders = data.budget.reminders.filter(
      (v: string) => !privateLinks.some((url) => v.includes(url)),
    )
  const direction=data?.budget && patientLanguage(locale) ? careDirection(data.budget,locale) : undefined
  const sites=data?.team?.hospitals ?? []
  for (const h of sites) {
    const subject = String(h.doctors?.[0]?.department || specialist)
    h.doctors = [
      { role: specialist, department: subject, duty: upgrade, why: confirm },
    ]
    h.contacts = [direction||specialist]
    // In the summary the cards are no longer adjacent to the hospital
    // names. Tie the writer's reason to a unique site before masking.
    if(sites.length>1 && h.choiceSummary && h.name && !h.choiceSummary.includes(h.name)){
      const uniqueCity=h.city && sites.filter((x:{city:string})=>x.city===h.city).length===1
      if(!uniqueCity || !h.choiceSummary.includes(h.city))
        h.choiceSummary=[uniqueCity?h.city:h.name,h.choiceSummary].join(' · ')
    }
  }
  // Named staffing plans are private. The preview consumes team.roles.
  if (data?.team?.support) data.team.support=[]
  delete result.previewPeople
  delete result.expertPreviews
  if (Array.isArray(result.packages) || data?.budget) {
    result.packages = safetyStatus(result)==='mismatch' ? [] : reportServices(locale)
  }
  delete result.experts
  delete result.expertMatches
  const names = [
    ...new Set(
      [...directoryNames, ...otherNames].filter(
        (s) => s && s.trim().length >= 2,
      ),
    ),
  ]
  const mask = new RegExp(
    names
      .sort((a, b) => b.length - a.length)
      .map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|'),
    'giu',
  )
  // Also remove names duplicated in summaries, translated cards and legacy projections.
  const patient = JSON.parse(
    JSON.stringify(result, (key, value) => {
      if (
        /^(?:doctorName|doctorId|expertName|expertId|portrait|doctorPhoto|photoUrl|publications|doctorUrl|expertUrl)$/i.test(
          key,
        )
      )
        return undefined
      if (typeof value !== 'string') return value
      if (key==='profile') {
        // Legacy cards sometimes embedded a physician link outside the
        // source list. Preserve the verified department and remove the link.
        value=value.replace(/\s*(?:[·•|]\s*)?(?:院方资料|来源|医院官网|医院资料|source|fonte|sumber)?\s*[:：]?\s*(?:https?:\/\/|www\.)[^\s，。；]+/giu,'').trim()
        if (!value) return specialist
      }
      if (
        privateLinks.some((url) => value.includes(url)) ||
        /\/dental\/doctors\//i.test(value)
      )
        return upgrade
      if (/^https?:\/\//.test(value)) return value
      // Two adjacent words can span a roster name in any language. Only
      // skip an exact, independently reconstructed, non-person fee sentence.
      // A copied or extended note with even one extra word is still masked.
      if(data?.budget&&isCalculatedCopy(data.budget,value))return value
      // A romanized name may span two unrelated words (e.g. "ahli yang").
      // Keep masking standalone names, including those next to Chinese text.
      const masked = value.replace(mask, (match:string, offset:number) => {
        const insideWords = /^[a-z]+(?: +[a-z]+)+$/i.test(match)
          && /[a-z]/i.test(value[offset - 1] ?? '')
          && /[a-z]/i.test(value[offset + match.length] ?? '')
        return insideWords ? match : specialist
      })
      if (key==='profile') {
        // A redacted name is not a useful statement about the faculty.
        const overview=masked.replace(/，(?:专家|医生)名录含\s*专科医生[。.]?$/,'')
          .replace(/\s*·\s*(?:专科医生|specialist|especialista|dokter spesialis|pakar)\s*(?=·)/gi,' ')
          .replace(/\s*·\s*(?:专科医生|specialist|especialista|dokter spesialis|pakar)\s*[.。]?$/i,'')
          .replace(/\s+Faculty includes (?:a |the )?specialist\.?$/i,'').trim()
        if(overview) return overview
      }
      return masked
    }),
  )
  patientWording(patient, locale)
  if(patientLanguage(locale) && safetyStatus(patient)!=='mismatch'){
    attachProviderNotice(patient,locale,visits,input)
    describeAccess(patient,locale,visits,input)
    syncSiteSummary(patient)
  }
  reflectPaymentChoice(patient,locale,input)
  return patient
}
type PreviewSite={name:string, city:string}
export function previewLinks(raw: unknown, visible: PreviewSite[]) {
  const stored = raw as {
    previewPeople?: Array<{ person: string; hospitalIndex: number }>
    aning?: {team?: {hospitals?: PreviewSite[]}}
  }
  const people = Array.isArray(stored.previewPeople) ? stored.previewPeople : []
  const used = new Set<string>()
  return people.flatMap(link=>{
    const previous = stored.aning?.team?.hospitals?.[link.hospitalIndex]
    if(!previous || !Number.isInteger(link.hospitalIndex) || !link.person || used.has(link.person))return []
    const index=visible.findIndex(h=>(h.name===previous.name && h.city===previous.city) ||
      (shanghaiCentre(previous) && shanghaiCentre(h)))
    if(index<0)return []
    used.add(link.person)
    return [{person:link.person,hospitalIndex:index}]
  })
}

export async function publicReport(raw: unknown, locale: string, input?: ArchiveIntake) {
  raw=lookupArchive(structuredClone(raw),locale,input)
  resetForeignQuotes(raw as GeneratedReport)
  if(safetyStatus(raw,input)==='mismatch'){
    const roster=await pool.query("SELECT data->>'name' AS name,data->>'english' AS english FROM partner_people")
    return freeView(raw,locale,roster.rows.flatMap(r=>[r.name,r.english]),[],input)
  }
  const intake=assessmentRequest(raw,input)
  const query = scoreRequest(raw, input)
  const planning = needsVisitReferences(raw)
  const office = needsOfficeSheet(raw, input?.chiefComplaint)
  const submitted=[input?.chiefComplaint || (raw as GeneratedReport | undefined)?.need,input?.careNeedOther].filter(Boolean).join(' ')
  const consultation = pairSource(raw) ?? intake?.listing ?? primaryVisitListing(raw,input) ?? consultationListing(raw, submitted)
  const screening=screeningMenu.match(submitted) || input?.visitPurpose==='premium_checkup'
  const notices=[...noticeRequests(raw,input), ...serviceRequests(raw,locale)]
  const comparisons=requestedComparisons(raw,input)
  const access=clinicGuides(prepareSiteLookup(raw,locale))
  const courses = courseLookups(raw,input?.chiefComplaint)
  const tariffs: ('bj'|'bjVisit')[] = []
  if(courses.beijing)tariffs.push('bj')
  if(intake||needsRoutineRate(raw))tariffs.push('bjVisit')
  // This local source snapshot is for evidence scoring only. Do not
  // replace a historic self-pay bill with a tariff from a different clinic.
  const activeSources=query?selectSources(query.intent+' '+query.standard,false,[]):[]
  const [roster,details,rates,volumes] = await Promise.all([
    pool.query("SELECT data->>'name' AS name,data->>'english' AS english FROM partner_people"),
    planning || query || office || courses.refs.length || consultation || screening || notices.length || comparisons.length || access.length
      ? archivedVisitReferences(query,planning,office,courses.refs,consultation,screening,notices,comparisons,access) : [],
    retrieve([...new Set([...tariffs,...activeSources])]),
    needsCentreVolumes(raw) ? lookupVolumes() : [],
  ])
  const view = freeView(
    raw,
    locale,
    roster.rows.flatMap((r) => [r.name, r.english]),
    details,
    input,
    rates.records.filter(r=>tariffs.some(id=>r.id===id)),
    volumes,
    query?rates:undefined,
  )
  if (view?.aning?.team?.hospitals) {
    const ids = previewLinks(raw,view.aning.team.hospitals)
    const [role, upgrade] = locked[locale] ?? locked.en
    // Preview directions are anonymous, never drawn from unfiltered biographies.
    const departments = view.aning.team.hospitals.map(
      (h: { doctors: Array<{ department: string }> }) =>
        h.doctors[0].department,
    )
    view.expertPreviews = await Promise.all(
      Array.from(
        { length: Math.min(3, ids.length || view.aning.team.hospitals.length) },
        async (_, i) => ({
          role,
          hospitalIndex: ids[i]?.hospitalIndex ?? i,
          department: departments[ids[i]?.hospitalIndex ?? i] ?? role,
          locked: true,
          upgrade,
          portrait: (ids[i] && await portrait(ids[i].person)) || lockedPortrait,
        }),
      ),
    )
  }
  const bill=view?.aning?.budget
  // A published alternative must be rechecked on reopen. It is never
  // merged with the international consultation or used to raise a score.
  if(bill?.medical?.length && !view.aning?.alert && isPlanningForBeam(bill) &&
      beamQuestion(submitted,input?.dateOfBirth))
    showBeamExample(bill,locale,submitted,await beamReferences(),input?.dateOfBirth)
  return view
}
// Only private, operator-provisioned portraits. No public original URL, EXIF, or identity in preview.
export async function portrait(
  person: string,
  full = false,
  dir = process.env.PARTNER_PORTRAIT_DIR,
) {
  if (!dir || !/^[a-z0-9-]{1,50}$/.test(person)) return null
  try {
    const raw = await readFile(join(dir, person + '.jpg'))
    const img = sharp(raw, { limitInputPixels: 16000000 }).rotate()
    const jpg = full
      ? await img.resize(360, 420).jpeg().toBuffer()
      : await sharp(await img.resize(10, 10).removeAlpha().toColourspace('srgb').png().toBuffer())
          .resize(120, 120)
          .blur(10)
          .jpeg()
          .toBuffer()
    return 'data:image/jpeg;base64,' + jpg.toString('base64')
  } catch {
    return null
  }
}

// A short-lived working set is passed by the generator, never returned in a public payload.
export async function unlockedExperts(matches: PartnerMatch[], locale: string): Promise<UnlockedExpert[]> {
  const ids = matches.slice(0, 3).map((m) => m.roleId)
  if (!ids.length) return []
  const { rows } = await pool.query(
    `SELECT p.id,p.data->>'name' AS name,p.data->>'english' AS english,
 s.data->>'name' AS hospital,s.data->>'english' AS hospital_en,r.data->>'department' AS department,r.data->>'title' AS title,r.data->>'focus' AS focus,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('source',url,'checkedAt',checked_at,'facts',facts) ORDER BY kind)
 FROM partner_evidence e WHERE e.role_id=r.id AND e.status='有对应记录' AND e.checked_at>now()-interval '30 days'
 AND e.role_revision=r.revision AND e.site_revision=s.revision AND e.person_revision=p.revision),'[]') AS evidence
 FROM partner_roles r JOIN partner_people p ON p.id=r.person JOIN partner_sites s ON s.id=r.site
 WHERE r.id=ANY($1::text[]) AND r.data->>'active'='true' AND s.data->>'active'='true' AND p.data->>'active'='true'
 AND s.data->>'cooperating'='true' AND p.data->>'cooperating'='true' ORDER BY array_position($1::text[],r.id)`,
    [ids],
  )
  return Promise.all(
    rows.map(async (r) => ({
      name: locale === 'zh' ? r.name : r.english || r.name,
      hospital: locale === 'zh' ? r.hospital : r.hospital_en || r.hospital,
      department: String(r.department || ''),
      title: String(r.title || ''),
      focus: String(r.focus || ''),
      portrait: await portrait(r.id, true),
      evidence: (r.evidence || []) as UnlockedExpert['evidence'],
      source: 'partner_directory' as const,
      availabilityConfirmed: false,
    })),
  )
}
