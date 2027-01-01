// Record only disease spread stated in the intake. A scan of one organ
// does not determine the status of any other organ or the overall M stage.
const organs = {
  bone: /骨|\b(?:bones?|ribs?|osseous|skeletal)\b/i,
  brain: /脑|颅内|\b(?:brain|cerebral|intracranial)\b/i,
  liver: /肝|\b(?:liver|hepatic)\b/i,
  lung: /肺|\b(?:lung|lungs|pulmonary)\b/i,
  adrenal: /肾上腺|\badrenal\b/i,
  peritoneum: /腹膜|\bperitone(?:um|al)\b/i,
}
type Site = keyof typeof organs
export type Spread = { site: Site | 'distant'; status: 'reported' | 'denied' | 'suspected' }

const place = '(?:颅内|脑部?|肝脏?|肺部?|肋骨|髂骨|骨骼?|肾上腺|腹膜)'
const en =
  '(?:brain|intracranial|cerebral|liver|hepatic|lungs?|pulmonary|bones?|ribs?|osseous|skeletal|adrenal|peritoneum|peritoneal)'
const sites = place + '(?:(?:和|与|及|或|、)?' + place + '){0,6}'
const organsEn = en + '(?:\\s+(?:and |or |nor )?' + en + '){0,6}'
const finding = new RegExp(
  '(?:远处|远端|' +
    sites +
    ')(?:(?:均|都)?(?:未发现|未见|无|没有|有|可见|存在))?(?:明显|明确|多发|单发)?转移' +
    '|\\b(?:' +
    organsEn +
    '|distant)\\s+metastas(?:is|es)\\b' +
    '|转移(?:到|至)' +
    sites +
    '(?!门|周|旁|附近|引流|淋巴|髓)' +
    '|\\b(?:metastas(?:is|es) (?:in|to)|metastatic to|metastasi[sz]ed to) (?:the )?' +
    organsEn +
    '\\b' +
    '|\\bmetastatic disease\\b',
  'gi',
)
const list = new RegExp(
  '(' +
    place +
    '),\\s*(?=(?:和|与|及|或)?' +
    place +
    '(?:[,、]|转移|未见转移))' +
    '|\\b(' +
    en +
    '),\\s*(?=(?:(?:and|or|nor) )?' +
    en +
    '(?:,| (?:and|or|nor|metastas)))',
  'gi',
)

export function joinSpreadLists(text: string) {
  // Preserve "no brain, liver or lung metastases" during clause splitting.
  return text.replace(list, (_, cn: string, eng: string) => (cn ? cn + '、' : eng + ' '))
}

export function spreadFindings(clause: string, question: boolean): Spread[] {
  const out: Spread[] = []
  let last = 0
  for (const hit of clause.matchAll(finding)) {
    const start = hit.index!
    const before = clause.slice(last, start)
    last = start + hit[0].length
    const after = clause.slice(last)
    // "No pain from bone metastases" negates the symptom, not the
    // metastasis. Treatment history is also distinct from scan findings.
    const polarity = before.replace(
      /\b(?:not (?:yet )?treated for|(?:no|without) (?:pain|symptoms?) (?:from|due to|attributed to))\s*$/i,
      '',
    )
    const possible =
      /(?:不能|未能|无法|尚未|没有)(?:完全)?排除|不除外|可疑|疑似|考虑|排查|待排|疑有|\b(?:suspected|possible|rule out|cannot exclude|can't exclude|may have|might have)\b/i.test(
        polarity,
      ) || /^(?:可能|待排|可疑| (?:cannot be excluded|suspected))/i.test(after)
    const denied =
      /未见|无|未发现|没有|排除|否认|未提示|未(?:发生)?转移(?:到|至)|\b(?:no|neither|without|negative for|denies|(?:not|never)(?: been)?(?= metastasi[sz]ed to))\b/i.test(
        polarity + hit[0],
      ) || /^(?:已排除|阴性| (?:were |was |are |is )?(?:ruled out|not seen|absent))/i.test(after)
    if (question && !possible && !denied) continue
    const status = possible ? 'suspected' : denied ? 'denied' : 'reported'
    const locations = (Object.keys(organs) as Site[]).filter((k) => organs[k].test(hit[0]))
    if (!locations.length) out.push({ site: 'distant', status })
    else for (const site of locations) out.push({ site, status })
  }
  return out
}

export const spreadConflict = (a: readonly Spread[], b: readonly Spread[]) =>
  a.some(
    (x) =>
      x.status !== 'suspected' &&
      b.some(
        (y) =>
          y.status !== 'suspected' &&
          x.status !== y.status &&
          (x.site === y.site || (x.status === 'denied' ? x : y).site === 'distant'),
      ),
  )
