type Line = { item: string; note: string; cny: number[] | null; billing?: string }
const excluded =
  /(?:不(?:包含|包括|含|计|一定)|未(?:包含|包括|含|计)|并非|除外|另(?:外|计|收|算)|可能|如果|若|是否|视情况|部分医院|\b(?:not|no|excluding|excludes?|excluded|separat\w*|extra|may|if|might|could|whether|optional(?:ly)?|sometimes|without)\b)/i
const positive = /(?:已含|包含|包括|涵盖|含|\b(?:includes?|including|covers?)\b)/i
const extra = /追加|额外|再次|第二|加做|\b(?:additional|repeat|extra|second)\b/i
const normalized = (s: string) =>
  s
    .normalize('NFKC')
    .trim()
    .replace(/(?:费用?| fees?)$/i, '')
    .trim()
    .toLowerCase()

// Parse only explicit, unconditional membership lists. Do not drop a line
// because a note about a different dose, unit or subsequent visit mentions it.
function members(note: string) {
  const names = new Set<string>()
  for (const sentence of (note ?? '').normalize('NFKC').split(/[;。!?\n]|(?<!\d)\.(?=\s|$)/)) {
    let active = false
    for (const clause of sentence.split(
      /,|(?:但|以及|并且)(?=[不未另])|\s+(?:but|and)\s+(?=not|exclu|without)/i,
    )) {
      if (excluded.test(clause)) {
        active = false
        continue
      }
      const start = clause.match(positive)
      if (start) active = true
      if (!active) continue
      const scope = start ? clause.slice(start.index! + start[0].length) : clause
      for (const item of scope.replace(/^[:\s]+|^\s*and\s+/i, '').split(/、|和|以及|及|与|\s+and\s+/i)) {
        const name = normalized(item.replace(/^and\s+/i, ''))
        if (name.length >= 2) names.add(name)
      }
    }
  }
  return names
}

function inclusionGraph(lines: Line[]) {
  const sets = new Map(lines.map((row) => [row, members(row.note)]))
  const parents = new Map<Line, Line[]>()
  for (const row of lines) {
    if (!row.cny || extra.test(row.item + ' ' + row.note)) continue
    const name = normalized(row.item)
    const group = lines.filter(
      (other) =>
        row !== other &&
        other.cny &&
        (!other.billing || ['separate', 'bundlable'].includes(other.billing)) &&
        sets.get(other)!.has(name),
    )
    if (group.length) parents.set(row, group)
  }
  return parents
}

function inclusions(lines: Line[]) {
  const parents = inclusionGraph(lines)
  const remove = new Set<Line>()
  const ambiguous = new Set<Line>()
  // Resolve chains before mutating prices, independently of row order.
  // A circular dependency or two unrelated packages covering the same
  // component cannot establish a safe total by picking the first package.
  for (const row of parents.keys()) {
    const pending = new Set<Line>()
    const roots = new Set<Line>()
    const connected = new Set<Line>()
    let cycle = false
    function visit(node: Line) {
      if (pending.has(node)) {
        cycle = true
        return
      }
      if (connected.has(node)) return
      connected.add(node)
      const targets = parents.get(node)
      if (!targets) {
        roots.add(node)
        return
      }
      pending.add(node)
      targets.forEach(visit)
      pending.delete(node)
    }
    visit(row)
    if (cycle || roots.size !== 1) connected.forEach((node) => ambiguous.add(node))
    else remove.add(row)
  }
  const seen = new Map<string, Line>()
  for (const row of lines) {
    if (!row.cny || extra.test(row.item + ' ' + row.note)) continue
    const name = normalized(row.item)
    const first = seen.get(name)
    if (!first) {
      seen.set(name, row)
      continue
    }
    if (first.note === row.note && first.billing === row.billing && String(first.cny) === String(row.cny))
      remove.add(row)
    else {
      ambiguous.add(first)
      ambiguous.add(row)
    }
  }
  return { remove, ambiguous }
}
export function ambiguousCharges(lines: Line[], lang: string) {
  return ['en', 'zh'].includes(lang) && inclusions(lines).ambiguous.size > 0
}
export function reconcileInclusions(lines: Line[], lang: string) {
  if (!['en', 'zh'].includes(lang)) return false
  const { remove, ambiguous } = inclusions(lines)
  for (const row of ambiguous) {
    row.cny = null
    remove.delete(row)
  }
  for (let i = lines.length - 1; i >= 0; i--) if (remove.has(lines[i])) lines.splice(i, 1)
  return ambiguous.size > 0 || remove.size > 0
}

// A range spanning two admission channels is not a single self-pay case.
// Keep this separate from wording which merely *excludes* the other clinic.
const blended =
  /(?:国际(?:医疗)?(?:部|门诊|中心)|international(?: medical)?(?: clinic| department)?)\s*(?:或|和|及|[/／、]|or |and )\s*(?:特需|VIP\b)|(?:特需(?:部|门诊|病房)?|VIP(?: clinic| ward)?)\s*(?:或|和|及|[/／、]|or |and )\s*(?:国际(?:医疗)?(?:部|门诊|中心)|international\b)|(?:普通(?:部|门诊|病区)|常规门诊)\s*(?:或|和|及|\/|、)\s*(?:特需(?:部|门诊)?|国际(?:医疗)?(?:部|门诊))|(?:国际部|国际门诊|特需门诊)\s*(?:或|和|及|\/|、)\s*普通(?:部|门诊)|\b(?:regular|general|standard)(?: (?:clinic|department|channel))?\s*(?:or|and|\/)\s*(?:international|VIP|private) (?:services?|outpatient|departments?|clinics?|channels?)\b|\b(?:private|international|vip)(?: (?:clinic|department|channel))?\s*(?:or|and|\/)\s*(?:general|regular) (?:clinic|department|channel)s?\b/i
export function mixedLine(line: Line) {
  return (
    !!line.cny &&
    [line.item, line.note].some((text) =>
      (text || '')
        .split(/[。；;.]/)
        .some(
          (part) => {
            const label = blended.exec(part)
            if (!label) return false
            const before = part.slice(0,label.index)
            const after = part.slice(label.index+label[0].length)
            // A separate upgrade in the same sentence does not change the
            // selected ward or its price. An unrelated exclusion after the
            // mixed-channel title must not authorise it.
            if (/(?:不含|排除|未含|不适用|exclude[sd]?|not included|does not cover)[^，,]{0,38}$/i.test(before)) return false
            if (/(?:若|如果|转入|升级|改住|改为|upgrade|move to|transfer to|\bif\b)/i.test(before) &&
                /另计|另收|加收|另付|extra|additional|charged separately/i.test(after)) return false
            return true
          },
        ),
    )
  )
}
