import type { Budget } from './patientContext.js'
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
  const sets = new Map(lines.map((row) => [row, members([row.item,row.note].join('\n'))]))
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

// Some price lists describe two mutually exclusive billing arrangements
// on the same page: an episode, and components billed only outside it.
// A per-image or per-visit figure is never an extra course total.
const packageLabel=/套餐|整项|全程|全疗程|一次住院|打包|一揽子|\b(?:package|bundle|course|complete episode|single admission)\b/i
const invoicedCondition=/(?:仅当|仅在|如|若|当)(?:医院|机构|院方|门诊|诊所|该院|套餐|包价|本院|当地医院|原方案|疗程|手术费)?[^，,。；;]{0,37}(?:另行计费|另收费|单列收费|分开计费|单独(?:收|计)费|不包[含括]|未(?:包)?含)|\b(?:if|when|where) (?:the |a |your )?(?:hospital|centre|center|clinic|provider|facility|package|bundle|plan|course) (?:bills?|invoices?|prices?|charges?|lists?) [^,.;]{0,70}(?:separately|outside the (?:course|package))|\b(?:when|if|where) (?:(?:the |a |your )?(?:hospital|clinic|provider|facility|centre|center|package|course|fee|bundle) (?:(?:does not|doesn['’]t) (?:include|cover)|excludes?)|(?:it is |they are )?(?:not included in|billed separately|charged separately))\b/i
const billUnit=/^(?:(?:charged|billed|applies|payable|pay|costs?)\b|(?:only )?(?:when|where|if)\b|per (?:session|image|visit|unit)|仅|按|如|若|当|每)/i
const serviceNames=[
  /靶区(?:勾画|勾勒)|target (?:delineation|contouring)/i,
  /放疗计划设计|radiotherapy treatment planning|radiation treatment planning/i,
  /放疗期间.{0,6}(?:复查|复诊)|on[- ]treatment (?:radiotherapy |clinic )*reviews?/i,
  /计划验证|plan verification/i,
  /影像引导放疗|图像引导放疗|\bIGRT\b|image.guided (?:radiation therapy|radiotherapy)/i
]

export function reconcilePackageFees(b:Pick<Budget,'medical'|'standardNote'|'extras'>,lang:string) {
  if((lang!=='en'&&lang!=='zh')||b.medical?.length<2)return false
  const condition=(r:Line)=>billUnit.test(r.note?.trim()||'')&&invoicedCondition.test(r.note)&&
    !/[。；;]|\.\s+\p{Lu}/u.test(r.note.trim().replace(/[.。]$/,''))
  const bases=b.medical.filter(r=>r.cny && r.billing!=='conditional'&&r.billing!=='included'&&
    !condition(r)&&packageLabel.test(r.item)&&
    (positive.test(r.item)||/套餐|整项|全程|全疗程|打包|\b(?:package|bundle|full|complete)\b/i.test(r.item+' '+r.note)))
  if(bases.length!==1)return false
  const base=bases[0]
  const covered=[base.item,base.note,b.standardNote].join('\n')
    .split(/[。；;.!?\n]/).filter(s=>positive.test(s)&&!excluded.test(s)).join(' ')
  let changed=false
  b.medical=b.medical.filter(row=>{
    if(row===base||!condition(row)||row.billing==='historical'||!row.item||/升级|再次|第二疗程|\b(?:upgrade|second course)\b/i.test(row.item))return true
    const included=members(covered).has(normalized(row.item)) ||
      serviceNames.some(re=>re.test(row.item)&&re.test(covered)&&!extra.test(row.item))
    if(!included){
      const extras=b.extras??=[]
      if(!extras.some(x=>x.item===row.item)){
        // A draft accepts 16 optional rows, the normalized report allows
        // space for reclassified items from the original medical rows.
        extras.push({...row,cny:null,billing:'conditional'})
      }
    }
    changed=true
    return false
  })
  return changed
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
            // An exclusion can introduce a long comma-separated list.
            // Follow the last inclusion/exclusion in this clause instead
            // of truncating it at the first comma or a character count.
            const statement=before.split(/\b(?:but|however|whereas|while)\b|但是|但|另按|而是/iu).at(-1)!
            const switchWords=statement.match(/不(?:包含|包括|含|适用)|未(?:包含|含|计入)|排除|包含|包括|含有|计入|按(?:照)?(?:上述|所选)?(?:渠道)?收费|\b(?:exclude[sd]?|excluding|not included|does not (?:cover|include)|without|includes?|covers?|billed (?:at|for)|based on|charged at)\b/gi)
            if (/^(?:不|未|排除|exclud|not included|does not|without)/i.test(switchWords?.at(-1)??''))return false
            if (/(?:若|如果|转入|升级|改住|改为|upgrade|move to|transfer to|\bif\b)/i.test(before) &&
                /另计|另收|加收|另付|extra|additional|charged separately/i.test(after)) return false
            return true
          },
        ),
    )
  )
}
