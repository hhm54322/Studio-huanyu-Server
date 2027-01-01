import { spreadConflict } from './metastaticSites.js'
import {
  caseFacts,
  differentPrimary,
  markerConflict,
  markerValue,
  sameStage,
  type CaseFacts,
} from './caseFacts.js'

const conditional =
  /(?:若|如果|假如|能否|有无|是否|需排除|待排除|还需排查|一旦|可能为|复核后发现|无论|假设|例如|必要时|可能需要|排查|\b(?:if|whether|in case|should you|rule out|may need|unless|for example|depending on)\b)/i
const current =
  /(?:你|您|患者|病人|自述|病理证实|尚未治疗|从未治疗|未接受过|未做过|显示|提示|已确诊|合并|伴有|患有|根据.{0,7}资料|\b(?:you|your|patient|reported|confirmed|has|diagnosed with|known|with concomitant|no prior|treatment[- ]na[iï]ve|untreated)\b)/i
const finished =
  /(?:已(?:经)?(?:做过?|接受|完成|行|切除|进行|用过|手术|放疗|化疗)|曾(?:经)?(?:行|做过?|接受)|既往(?:曾|有|行|接受|做)|已经做过|\b(?:underwent|received|completed|previously had|already had|history of)\b)/i
const factPattern =
  /分期|[0-4一二三四IVABC]期|T[01234X][A-D]?\s*N[0-3X]|stage\s*[0-4IV]|ALK|EGFR|HER-?2|(?:ER|PR|Ki-?67|KRAS|BRAF|ECOG|PD-L1)(?![a-z])/i
const unobstructed = (s: string) => s.replace(/^(?:[CYP]{1,2})(?=T)/, '')
const detail = (s: string) => s.replace(/^(?:I{1,3}|IV|0)(?=[ABC]|$)/, '')
function stageChanged(known: string, claim: string) {
  return !sameStage(known, claim) || detail(claim).length > detail(known).length
}
function conflict(s: string, facts: CaseFacts, identity: boolean) {
  // A later question cannot shield an assertion that precedes it. In
  // “you have stage IV, ask whether ...”, the stage still needs checking.
  // Keep a hypothetical condition and everything it governs together.
  const qualifier = conditional.exec(s)
  if (qualifier) {
    const head = s.slice(0, qualifier.index)
    if (!/[,，:：]|\b(?:and|but|so|then)\b/i.test(head)) return
    s = head.replace(
      /(?:[,，:：]\s*|\s+(?:and|but|so|then)\s+)(?:请|先|建议|可|要|需要|确认|询问|向|跟|问|医生|专科|再|讨论|判断|考虑|决定|you|ask|whether|the|check|your|doctor|team|\s)*$/i,
      '',
    )
  }
  if (!s.trim()) return
  const personal = identity || current.test(s)
  if (!personal && !factPattern.test(s) && !finished.test(s)) return
  // Do not infer medical history from billing units, generic instructions,
  // hypothetical next steps or a review of the patient's old records.
  const stated = caseFacts(s)
  if (identity && differentPrimary(facts, stated)) return '主要病种'
  if (facts.pancreaticSite && stated.pancreaticSite && facts.pancreaticSite !== stated.pancreaticSite)
    return '病灶部位'
  if (facts.stage.length && stated.stage.some((a) => facts.stage.every((b) => stageChanged(b, a))))
    return '分期'
  if (facts.tnm.length && stated.tnm.some((t) => !facts.tnm.some((u) => unobstructed(t) === unobstructed(u))))
    return 'TNM'
  if (stated.markers.some((a) => facts.markers.some((b) => markerConflict(a, b)))) return '分子检测或体力状态'
  // Keep an IHC reading distinct from a definitive HER2 result.
  const markers = facts.markers.map(markerValue)
  if (
    markers.some((m) => m?.key === 'HER2IHC' && m.value === '2+') &&
    !markers.some((m) => m?.key === 'HER2') &&
    stated.markers.some((m) => markerValue(m)?.key === 'HER2')
  )
    return 'HER2 检测结论'
  function historyConflict(t: CaseFacts['prior'][number], status: 'prior' | 'negative') {
    const described = stated.treatmentSites?.filter((x) => x.treatment === t && x.status === status)
    const opposite = facts.treatmentSites?.filter(
      (x) => x.treatment === t && x.status === (status === 'prior' ? 'negative' : 'prior'),
    )
    if (!described?.length || !opposite?.length) return true
    return described.some((x) => opposite.some((y) => y.organ === x.organ && x.side === y.side))
  }
  if (
    finished.test(s) &&
    stated.prior.some(
      (t) => facts.untreated || (facts.notReceived.includes(t) && historyConflict(t, 'prior')),
    )
  )
    return '尚未接受的治疗'
  if (!personal) return
  if (
    stated.notReceived.some((t) => facts.prior.includes(t) && historyConflict(t, 'negative')) ||
    (stated.untreated && facts.prior.length)
  )
    return '既往治疗'
  const absent = [...facts.denied, ...facts.familyOnly]
  if (stated.reported.some((k) => absent.includes(k)) || stated.comorbidities.some((k) => absent.includes(k)))
    return '否认项或家族史'
  if (spreadConflict(facts.spread ?? [], stated.spread ?? [])) return '转移部位'
  if (
    stated.distantMetastases !== 'unspecified' &&
    facts.distantMetastases !== 'unspecified' &&
    stated.distantMetastases !== facts.distantMetastases
  )
    return '远处转移'
  if (stated.denied.some((k) => facts.reported.includes(k) || facts.comorbidities.some((c) => c === k)))
    return '已述病史'
  if (
    stated.reported.some((k) => facts.suspected.includes(k) && !facts.reported.includes(k)) &&
    /已确诊|确诊为|确诊的|病理证实|confirmed|diagnosed/i.test(s)
  )
    return '未确诊病变'
}

// Returns a field category only. Never log the sentence or personal data.
// Called after schema validation and again on each proposed editorial patch.
export function conflictingClaim(value: unknown, facts: CaseFacts, identity = false): string | undefined {
  if (typeof value === 'string') {
    for (const s of value.normalize('NFKC').split(/[。；;！!?\n]|\.(?!\d)/)) {
      const issue = conflict(s, facts, identity)
      if (issue) return issue
    }
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) {
      const issue = conflictingClaim(v, facts, identity)
      if (issue) return issue
    }
  }
}

// A secondary, unpriced item can have a perfectly valid scope and one
// incorrect assertion in its explanation. After a failed correction, keep
// the item and all independent, consistent clauses. No amount or treatment
// order may be inferred. Priced services and conflicting items stay in review.
export function repairConditionalNotes(rows: unknown, history: CaseFacts, locale: string) {
  if (!Array.isArray(rows) || (locale !== 'en' && locale !== 'zh')) return
  for (const row of rows) {
    if (!row || row.cny !== null || row.billing !== 'conditional' ||
        typeof row.item !== 'string' || typeof row.note !== 'string') continue
    if (conflictingClaim(row.item,history)) {
      // Only detach a contradicted parenthetical assertion. A dose, side,
      // service or price cannot be inferred or borrowed from another row.
      const part = row.item.match(/^([^()（）]+?)[（(]([^()（）]+)[）)]$/u)
      if (part && !conflictingClaim(part[1],history) && conflictingClaim(part[2],history) &&
          /(?:患者|病人|您|你|确诊|已接受|you|patient|diagnosed)/iu.test(part[2]) &&
          !/(?:每|周期|剂量|疗程|左|右|单侧|双侧|per |dose|cycle|left|right|bilateral)/iu.test(part[2]))
        row.item=part[1].trim()
    }
    if (conflictingClaim(row.item,history) || !conflictingClaim(row.note,history)) continue
    const parts = row.note.split(/(?<=[。；;])|(?<=\.)\s+/u)
    const retained = parts.filter((part: string) => part.trim() && !conflictingClaim(part, history))
    const safe = retained.join(locale === 'zh' ? '' : ' ').trim()
    row.note = safe && !/^(?:因此|所以|由此|据此|故|因此建议|therefore|as a result|thus|so )/i.test(safe)
      ? safe
      : locale === 'zh'
        ? '由接诊医生判断是否需要。如需安排，请先确认项目和费用。'
        : 'Ask the specialist whether this is needed and what it would cost before arranging it.'
  }
}

export function caseIssues(section: Record<string, unknown>, history: CaseFacts) {
  const issues: { field: string; reason: string }[] = []
  for (const [field, value] of Object.entries(section)) {
    const reason = conflictingClaim(value, history, field === 'disease')
    if (reason) issues.push({ field, reason })
  }
  return issues
}
