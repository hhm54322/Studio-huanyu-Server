import { cleanReportCopy } from '../report/reportCopy.js'
import {lockedPortrait} from './preview.js'
import type { PartnerMatch } from './match.js'
import { dentalDirectory } from '../report/pricing/departmentProfiles.js'
import { isConsultationDepartment, isVisitListing } from '../report/pricing/internationalVisits.js'
import { normalizeSavedReport, needsVisitReferences } from '../report/savedReport.js'
import type { GeneratedReport } from '../report/types.js'
import { archivedVisitReferences, isProfile } from '../report/pricing/references.js'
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
  isProfile(id) || isConsultationDepartment(id) || isVisitListing(id) || id === 'spineNav' || Object.hasOwn(dentalDirectory, id)
type Ref = { id: string; url: string }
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
) {
  if (!raw || typeof raw !== 'object') return raw
  // Resolve exact legacy translations before cleaning individual words.
  const archived = structuredClone(raw) as GeneratedReport
  normalizeSavedReport(archived, locale, visits)
  const result = cleanReportCopy(archived, locale) as Record<string, any>
  const [specialist, upgrade, confirm] = locked[locale] ?? locked.en
  const data = result.aning
  if(data?.budget?.scoreBasis?.version===4){delete data.budget.scoreBasis.audit;delete data.budget.scoreBasis.spans}
  const refs: Ref[] = data?.pricing?.references ?? []
  const privateLinks = refs
    .filter((r) => protectedRef(r.id))
    .map((r) => r.url)
    .filter(Boolean)
  if (data?.pricing) {
    data.pricing.references = refs.filter((r) => !protectedRef(r.id))
    data.pricing.flags = (data.pricing.flags ?? []).filter(
      (v: string) => !protectedRef(v.replace(/^missing_reference:/, '')),
    )
  }
  if (data?.budget?.reminders)
    data.budget.reminders = data.budget.reminders.filter(
      (v: string) => !privateLinks.some((url) => v.includes(url)),
    )
  for (const h of data?.team?.hospitals ?? []) {
    const subject = String(h.doctors?.[0]?.department || specialist)
    h.doctors = [
      { role: specialist, department: subject, duty: upgrade, why: confirm },
    ]
    h.contacts = [specialist]
  }
  if (data?.team?.support)
    data.team.support = data.team.support.map(
      (d: { role: string; department: string; duty: string; why: string }) => ({
        role: d.role,
        department: d.department,
        duty: d.duty,
        why: d.why,
      }),
    )
  delete result.previewPeople
  delete result.expertPreviews
  if(Array.isArray(result.packages)){
    for(const pack of result.packages){
      pack.price=''
      pack.originalPrice=''
    }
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
  return JSON.parse(
    JSON.stringify(result, (key, value) => {
      if (
        /^(?:doctorName|doctorId|expertName|expertId|portrait|doctorPhoto|photoUrl|publications|doctorUrl|expertUrl)$/i.test(
          key,
        )
      )
        return undefined
      if (typeof value !== 'string') return value
      if (
        privateLinks.some((url) => value.includes(url)) ||
        /\/dental\/doctors\//i.test(value)
      )
        return upgrade
      if (/^https?:\/\//.test(value)) return value
      // A romanized name may span two unrelated words (e.g. "ahli yang").
      // Keep masking standalone names, including those next to Chinese text.
      return value.replace(mask, (match, offset) => {
        const insideWords = /^[a-z]+(?: +[a-z]+)+$/i.test(match)
          && /[a-z]/i.test(value[offset - 1] ?? '')
          && /[a-z]/i.test(value[offset + match.length] ?? '')
        return insideWords ? match : specialist
      })
    }),
  )
}
export async function publicReport(raw: unknown, locale: string) {
  const roster = await pool.query(
    "SELECT data->>'name' AS name,data->>'english' AS english FROM partner_people",
  )
  const view = freeView(
    raw,
    locale,
    roster.rows.flatMap((r) => [r.name, r.english]),
    needsVisitReferences(raw) ? await archivedVisitReferences() : [],
  )
  if (view?.aning?.team?.hospitals) {
    const ids =
      (
        raw as {
          previewPeople?: Array<{ person: string; hospitalIndex: number }>
        }
      ).previewPeople ?? []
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
