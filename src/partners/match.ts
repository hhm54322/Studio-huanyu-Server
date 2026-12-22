import { pool } from '../db/pool.js'
import { hip, knee, cart, spine, dental } from '../report/pricing/projects.js'

export type Candidate = { name: string; city: string; service: string }
type Role = {
  id: string
  person: string
  site: string
  hospital: string
  city: string
  department: string
  focus: string
  technique: string
  priority: number
  sitePriority: number
  corroborated: boolean
}
export type PartnerMatch = {
  hospital: Candidate
  roleId: string
  personId: string
  department: string
  subject: string
}
type Topic = [string, RegExp, RegExp?]
// Shared vocabulary, independent of the partner roster. None of these terms selects a doctor.
const topics: Topic[] = [
  [
    '乳腺癌',
    /乳腺癌|breast (?:cancer|carcinoma)|kan[ks]er payudara|câncer (?:de|da) mama/i,
    /乳腺(?:恶性)?肿瘤|乳腺癌/,
  ],
  [
    '鼻咽癌',
    /鼻咽癌|nasopharyngeal (?:cancer|carcinoma)|kan[ks]er nasofaring|câncer de nasofaringe/i,
  ],
  [
    '胰腺癌',
    /胰腺癌|pancreatic (?:cancer|adenocarcinoma)|kan[ks]er pankreas|câncer de pâncreas/i,
  ],
  [
    '胃癌',
    /胃癌|(?:stomach|gastric) (?:cancer|adenocarcinoma)|kan[ks]er (?:perut|lambung)|câncer (?:de estômago|gástrico)/i,
  ],
  [
    '结直肠癌',
    /结直肠癌|结肠癌|直肠癌|(?:colorectal|colon|rectal) (?:cancer|adenocarcinoma)|kan[ks]er kolorektal|câncer colorretal/i,
  ],
  ['肺癌', /肺癌|lung (?:cancer|carcinoma)|kan[ks]er paru|câncer de pulmão/i],
  [
    '肝癌',
    /肝癌|肝细胞癌|liver cancer|hepatocellular carcinoma|kan[ks]er hati|câncer de fígado/i,
  ],
  [
    '前列腺癌',
    /前列腺癌|prostate cancer|kan[ks]er prostat|câncer de próstata/i,
  ],
  ['淋巴瘤', /淋巴瘤|lymphoma|limfoma/i],
  ['骨髓瘤', /骨髓瘤|myeloma|mieloma/i],
  ['白血病', /白血病|leuka?emia|leucemia/i],
  ['食管癌', /食管癌|esophageal cancer|oesophageal cancer/i],
  ['宫颈癌', /宫颈癌|cervical cancer/i],
  ['膝关节置换', knee, /膝.{0,28}置换|关节置换.{0,12}膝/],
  ['髋关节置换', hip, /髋.{0,28}置换|关节置换.{0,12}髋/],
  ['脊柱', spine, /脊柱|腰椎|椎间盘/],
]
const modalities: Topic[] = [
  ['细胞治疗', cart],
  ['粒子放疗', /质子|重离子|proton (?:therapy|beam)|carbon.ion/i],
  [
    '药物治疗',
    /药物治疗|化疗|靶向治疗|免疫治疗|chemotherapy|immunotherapy|drug therapy|terapia medicamentosa|kemoterapi/i,
    /药物治疗|化疗|免疫|靶向|肿瘤内科|新药/,
  ],
  [
    '外科治疗',
    /手术|外科|切除|根治术|清扫术|成形术|重建术|surgery|surgical|resection|mastectomy|lumpectomy|cirurgia|ressecção|pembedahan|operasi/i,
    /外科|切除|手术|根治术|清扫术|成形术|重建术|置换/,
  ],
  ['放疗', /放疗|放射治疗|radiotherapy|radiation therapy|radioterapia|IMRT/i],
  ['融合', /融合|fusion|TLIF/i],
  ['内镜', /椎间孔镜|endoscopic|\bUBE\b/i, /内镜|椎间孔镜|UBE/],
]
const excluded =
  /家族史|家人患|排除|未确诊|否认|未患|并非|不需要|不考虑|family history|ruled? out|not diagnosed|negative for|no evidence of|without surgery|sem diagnóstico|belum didiagnosis/i
function needs(disease: string, complaint: string) {
  const input = (disease + ' ' + complaint).normalize('NFKC').replace(/_/g, ' ')
  if (excluded.test(input) || dental.test(input)) return
  const diagnoses = topics.filter(([, pattern]) => pattern.test(input))
  const types = modalities.filter(([, pattern]) => pattern.test(input))
  if (diagnoses.length > 1) return
  // A targeted service without a diagnosis may locate a center, never infer a disease.
  if (!diagnoses.length && !cart.test(input)) return
  return { diagnoses, types }
}
export function rankPartners(
  rows: Role[],
  disease: string,
  complaint: string,
): PartnerMatch[] {
  const target = needs(disease, complaint)
  if (!target) return []
  const ranked = []
  for (const row of rows) {
    const expertise = [row.department, row.focus, row.technique].join(' ')
    if (
      !target.diagnoses.every(([, diagnosis, specialty]) =>
        (specialty ?? diagnosis).test(expertise),
      )
    )
      continue
    if (
      !target.types.every(([, intent, scope]) =>
        (scope ?? intent).test(expertise),
      )
    )
      continue
    const subject = [...target.diagnoses, ...target.types]
      .map(([label]) => label)
      .join(' · ')
    ranked.push({ row, subject })
  }
  ranked.sort(
    (a, b) =>
      b.row.priority - a.row.priority ||
      Number(b.row.corroborated) - Number(a.row.corroborated) ||
      b.row.sitePriority - a.row.sitePriority ||
      a.row.id.localeCompare(b.row.id),
  )
  const included = new Set<string>()
  return ranked
    .filter(({ row }) => {
      if (included.has(row.person)) return false
      included.add(row.person)
      return true
    })
    .map(({ row, subject }) => ({
      hospital: {
        name: row.hospital,
        city: row.city,
        service: '合作机构 · ' + subject + '方向咨询，需院方复核接诊条件',
      },
      roleId: row.id,
      personId: row.person,
      department: row.department,
      subject,
    }))
}
export function prioritize(matches: PartnerMatch[], others: Candidate[]) {
  const names = new Set<string>()
  return [...matches.map((m) => m.hospital), ...others]
    .filter((c) => {
      const key = c.name.trim()
      if (names.has(key)) return false
      names.add(key)
      return true
    })
    .slice(0, 3)
}
export async function partnerMatches(
  disease: string,
  complaint: string,
  blocked = false,
) {
  if (blocked || !needs(disease, complaint)) return []
  try {
    const { rows } =
      await pool.query<Role>(`SELECT r.id,r.person,r.site,s.data->>'name' AS hospital,s.data->>'city' AS city,
 r.data->>'department' AS department,r.data->>'focus' AS focus,p.data->'details'->>'technique' AS technique,
 (p.data->>'priority')::int AS priority,(s.data->>'priority')::int AS "sitePriority",
 EXISTS(SELECT 1 FROM partner_evidence e WHERE e.role_id=r.id AND e.status='有对应记录'
 AND e.kind IN ('医院专家介绍','门诊名单','科室名录') AND e.role_revision=r.revision AND e.site_revision=s.revision
 AND e.person_revision=p.revision AND e.checked_at>now()-interval '30 days') AS corroborated
 FROM partner_roles r JOIN partner_people p ON p.id=r.person JOIN partner_sites s ON s.id=r.site
 WHERE r.data->>'active'='true' AND p.data->>'active'='true' AND s.data->>'active'='true'
 AND p.data->>'cooperating'='true' AND s.data->>'cooperating'='true'`)
    return rankPartners(rows, disease, complaint)
  } catch (e) {
    console.warn(
      'Partner directory unavailable',
      (e as NodeJS.ErrnoException).code,
    )
    return []
  }
}

// A recommendation's reasons belong to that specific institution. Do not transfer
// them to a different name just to achieve the expected ordering.
export function matchesShortlist(
  expected: { name: string; city: string }[],
  actual: { hospital: string; city: string }[],
) {
  return (
    !!expected.length &&
    expected.length === actual.length &&
    expected.every((c) =>
      actual.some(
        (h) => c.name === h.hospital.trim() && c.city === h.city.trim(),
      ),
    )
  )
}
