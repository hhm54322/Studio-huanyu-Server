import { belongsToAnotherStage } from '../episodeAdvice.js'
import type { GeneratedReport } from '../types.js'
import { livingNames } from './living.js'
import { precisionClaim, unprovenPriceBasis } from './feeText.js'

type Data = GeneratedReport['aning']
type Budget = Data['budget']
const copy = {
  zh: {
    basis: '本次按所列项目估算自费支出，实际收费以接诊机构的方案为准。',
    factor: '已有资料能否直接使用，会影响需要补做的检查和费用。',
    condition: '若涉及{items}，先确认是否需要、是否另收费。',
    separate: '本次只计入表内项目，后续治疗按实际方案另算。',
  },
  en: {
    basis: 'The estimate covers the self-pay services listed. Your provider will confirm the actual fees.',
    factor: 'The cost of further tests depends on which of your existing results the team can use.',
    condition: 'If applicable, check for additional charges for {items}.',
    separate: 'This estimate covers the listed services. Further treatment depends on your care plan.',
  },
  id: {
    basis:
      'Perkiraan ini mencakup biaya pribadi untuk layanan yang tercantum. Fasilitas kesehatan akan memastikan biayanya.',
    factor: 'Biaya pemeriksaan tambahan tergantung pada hasil pemeriksaan sebelumnya yang masih dapat digunakan.',
    condition: 'Tanyakan apakah {items} diperlukan dan dikenai biaya tambahan.',
    separate:
      'Perkiraan ini hanya mencakup layanan yang tercantum. Biaya pengobatan selanjutnya mengikuti rencana dokter.',
  },
  ms: {
    basis:
      'Anggaran ini meliputi bayaran sendiri untuk perkhidmatan yang disenaraikan. Pihak hospital akan mengesahkan caj sebenar.',
    factor: 'Kos pemeriksaan tambahan bergantung pada keputusan ujian terdahulu yang boleh digunakan.',
    condition: 'Semak sama ada {items} diperlukan dan dikenakan caj tambahan.',
    separate:
      'Anggaran ini hanya meliputi perkhidmatan yang disenaraikan. Kos rawatan seterusnya bergantung pada pelan rawatan.',
  },
  pt: {
    basis: 'A estimativa cobre os serviços indicados em regime particular. A instituição confirmará os valores.',
    factor: 'O custo de novos exames depende dos resultados anteriores que a equipe puder utilizar.',
    condition: 'Confirme se há necessidade e cobrança adicional para {items}.',
    separate: 'Esta estimativa inclui os serviços indicados. O tratamento posterior depende do plano médico.',
  },
}

const key = (s: string) =>
  s
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{Letter}\p{Number}]/gu, '')
const metadata = /https?:|www\.| · |核对资料|^可行性评分|^Model feasibility/i
const replaced =
  /已从合计中剔除|charge falls outside|cobrança fora do âmbito|di luar (?:cakupan|skop)|^按条件另计|^Conditional extra|^Total medical|^医疗与生活合计/i
const currency =
  /[¥￥$€£]|\b(?:CNY|RMB|USD|SGD|GBP|JPY)\s*[\d.,]+|\d\s*万?\s*(?:元(?!素)|人民币|美元|美金|CNY|USD|RMB)/i

// When the short reminder already lists these same unpriced conditions,
// expand it in place. Never use a substring to drop a charge or to infer
// coverage. Keep separate qualifications, quantities and extra sentences.
function expandConditions(text:string,labels:string[],list:string,lang:string){
  if(!list||labels.length<2||labels.some(s=>/[。；;.!?？！]/u.test(s)))return
  const zh=lang==='zh'
  const short=zh?text.match(/^([^。，；！？]{3,76}?)(?:按需|需|可能)?(?:另计|另收费|另行收费)[。]?$/u)?.[1]:
    lang==='en'?text.match(/^([^.;!?]{6,155}?) (?:may cost extra|cost extra|are charged separately|are billed separately)[.]?$/iu)?.[1]:undefined
  if(!short)return
  const parts=short.split(zh?/、/u:/,\s*(?:and )?|\s+and\s+/iu)
  const norm=(s:string)=>key(s).replace(/[和及与]/gu,'')
  if(parts.length!==labels.length||!parts.every((part,i)=>{
    const name=norm(part)
    return name.length>=(zh?3:5)&&norm(labels[i]).includes(name)
  }))return
  return zh?'如需'+list+'，请先确认另付的费用。':
    'If you need '+list+', ask about the additional cost before booking.'
}

// Shorten lists of unpriced possibilities only. Keep unmatched procedures
// verbatim. These labels may never be used to identify a price or compute a sum.
function optionalLabels(items: string[], lang: string) {
  if ((lang !== 'zh' && lang !== 'en') || items.length < 6 || items.join('').length < (lang === 'zh' ? 82 : 205))
    return items
  const names = items.map((item) => {
    // Drop illustrative lists only. A qualifier describing quantity, a
    // named institution, laterality, inclusions or a trigger changes scope.
    const title = item
      .replace(
        /\s*[（(]((?:例如|如[^\s果需有]|e\.g\.\s*|for example\b|such as\b)[^()（）]+)[）)]$/iu,
        (extra, list: string) =>
          /单侧|双侧|单颌|双颌|不含|除外|仅限|医院|院区|按.{1,8}(?:计费|另计)|\d+(?:次|天|周|个)|\b(?:per|each|only|excluding|bilateral|unilateral|hospital|site|facility|if|when)\b/i.test(
            list,
          )
            ? extra
            : '',
      )
      .trim()
    if (title.length < 4 || !title) return item
    if (lang === 'zh') {
      // Only well-defined, non-priced accessory services are grouped.
      // Keep the main service name when an unpriced add-on has a long
      // list of examples. Never drop a condition, quantity or qualifier.
      const examples = title.match(/^(.{4,})[（(]([^()（）]+等)[）)]$/u)
      if (
        examples &&
        /、/.test(examples[2]) &&
        !/限定|含|不含|除外|按|需|限|仅|医院|院区|单侧|双侧|单颌|双颌|[0-9]/.test(examples[2])
      )
        return examples[1]
      const images = title.match(
        /^影像(?:复阅|重读|复核)[（(]((?:[\u3400-\u9fff]{1,4})?[A-Za-z0-9/-]+(?:、[A-Za-z0-9/-]+)*)原始影像[）)]$/u,
      )
      if (images) return images[1] + '影像复核'
      if (/^术中(?:特殊|专用)?耗材(?:[与及、和](?:吻合器|钉仓|缝线|止血材料))+等?$/.test(title)) return '术中耗材'
      if (/^术后(?:(?:镇痛|抗感染|止吐|支持|止痛)[与、及和]?)+用药$/.test(title)) return '术后用药'
      if (/^(?:国际医疗部|院内)?(?:翻译|口译)(?:与|和|及)?陪诊(?:服务)?$/.test(title)) return '翻译陪诊'
      if (/^(?:术前|放疗前|化疗前)(?:常规)?(?:检查|化验)(?:与|和|及)麻醉评估$/.test(title))
        return title.replace('常规', '')
      if (/^病理切片复阅/.test(title)) return title.replace('病理切片复阅', '病理复阅')
    }
    return title
  })
  return [...new Set(names)]
}

// Break long lists at item boundaries. Checklists are conditional. An
// accessory can require a separate quote without being required care.
function groupedConditions(labels: string[], locale: string) {
  if ((locale !== 'zh' && locale !== 'en') || labels.length < 4) return
  const zh = locale === 'zh'
  const max = zh ? 62 : 155
  if (labels.join(' ').length < max) return
  const groups = [[], [], [], []] as string[][]
  for (const name of labels) {
    const group = /翻译|口译|邮寄|陪诊|病历资料|interpreter|translation|escort|mailing|postage|shipping/i.test(
      name,
    )
      ? 3
      : /复诊|复查|随访|康复|术后|治疗后|放疗后|并发症|post[- ]?op|after (?:care|surgery|treatment)|follow[- ]?up|rehab|complication/i.test(
            name,
          )
        ? 2
        : /术前|诊查|评估|检查|检测|监测|活检|病理|会诊|复阅|影像|第二意见|分期|血液|biopsy|pathology|scan|test|review|assessment|consultation|opinion|laboratory|imaging|\bCT\b|\bMRI\b/i.test(
              name,
            )
          ? 0
          : 1
    groups[group].push(name)
  }
  const sentences: string[] = []
  const fmt = new Intl.ListFormat(locale, { type: 'conjunction', style: 'long' })
  const templates = zh
    ? ['先问清{}是否另收费。', '如需{}，可请医院逐项估算。', '还可按需了解{}的费用。', '如需{}，可单独询价。']
    : [
        'Ask if there is a separate fee for {}.',
        'If you need {}, ask the team to itemise the cost.',
        'Ask what {} could cost if needed.',
        'Request a separate estimate for {} if needed.',
      ]
  for (const [idx, group] of groups.entries()) {
    let batch: string[] = []
    let first = true
    function append() {
      if (!batch.length) return
      const template = first
        ? templates[idx]
        : zh
          ? '如有需要，也可询问{}的费用。'
          : 'If relevant, also check the cost of {}.'
      sentences.push(template.replace('{}', () => fmt.format(batch)))
      first = false
      batch = []
    }
    for (const name of group) {
      if (batch.length >= 4 || fmt.format([...batch, name]).length > max) append()
      batch.push(name)
    }
    append()
  }
  return sentences.join(zh ? '' : ' ')
}

// The clinical plan retains every condition and its trigger for pricing review.
// The public report has three notes, not a second ledger of unconfirmed charges.
// Never move an incomplete required service out of the primary ledger here.
export function patientScope(data: Data | undefined, locale: string, request = '') {
  const b = data?.budget
  if (!b?.standard || !Array.isArray(b.medical) || !Array.isArray(b.reminders) || !Object.hasOwn(copy, locale))
    return
  const t = copy[locale as keyof typeof copy]
  livingNames(b, locale as keyof typeof copy)
  if (b.planComparison === b.standardNote || b.planComparison === b.alternativeNote) delete b.planComparison
  // A fee note is already printed on the price card. If an earlier draft
  // copied it into the clinical description, use the matching domestic
  // service's reviewed explanation, without changing any billing fields.
  if (locale === 'zh' || locale === 'en') {
    for (const [description, note, service] of [
      ['standardDescription','standardNote','standard'],
      ['alternativeDescription','alternativeNote','alternative'],
    ] as const) {
      const current = b[description], fee = b[note]
      if (!current || !fee || key(current)!==key(fee)) continue
      const route = data?.world?.routes?.find(r =>
        /^(?:中国|china\b|🇨🇳)/i.test(r.country) && r.method===b[service])
      const detail = [route?.tech, route?.outcome].find(text=>text && key(text)!==key(fee)
        && key(text)!==key(b[service]) && key(text)!==key(b.planComparison || '')
        && !currency.test(text) && !metadata.test(text))
      if (detail) b[description]=detail
      else delete b[description]
    }
  }
  const original = b.patientReminders ?? b.reminders.filter((s) => !metadata.test(s))
  const usable = original.slice(0, 3).map((text, i) => {
    const s = (text || '')
      .trim()
      .replace(new RegExp('^' + (i + 1) + '[.、)]\\s+'), '')
      .replace(/^(?:波动因素|费用变化因素|价格影响因素)[：:]\s*/, '')
      .replace(/^(?:不含项目|除外项)[：:]\s*(?=[^。]+(?:未计入|不在本次|未计费))/, '')
      .replace(/^(?:不含项目|除外项)[：:]\s*(?=不含|不包括)/, '')
    return !s ||
      replaced.test(s) ||
      currency.test(s) ||
      /https?:|www\./i.test(s) ||
      precisionClaim.test(s) ||
      unprovenPriceBasis.test(s)
      ? ''
      : s
  })
  const notes = [usable[0] || t.basis, usable[1] || t.factor, usable[2] || '']

  const pending: string[] = []
  const priced: NonNullable<Budget['extras']> = []
  for (const row of b.extras ?? []) {
    if (
      (locale === 'zh' || locale === 'en') &&
      belongsToAnotherStage(b, [b.disease, request].filter(Boolean).join(' '), row.item)
    )
      continue
    const proof = data?.pricing?.optionalPrices?.filter((r) => r.item === row.item)
    if (
      row.cny &&
      proof?.length === 1 &&
      proof[0].digest &&
      proof[0].checkedAt &&
      row.cny.every((n, i) => n === proof[0].cny[i])
    ) {
      priced.push(row)
      continue
    }
    const name = row.item.replace(/[.。]+$/, '').trim()
    // When the first test is in the plan, an additional charge may be
    // for repeating it. Keep that condition when the note is folded into
    // the reminder. Never reinterpret a quoted fee or a priced quantity.
    const repeat = !row.cny && /检查|定位|影像|化验|scan|test|imaging|simulation/i.test(name) &&
      !/重复|重做|补做|复查|重新|repeat|another|additional/i.test(name) &&
      /(?:需|要|如|若|须)(?:重新|再次)(?:检查|做|定位|拍|扫描|化验)|重做(?:检查|定位|影像)|(?:repeat|another) (?:scan|test|simulation|check)|must be repeated/i.test(row.note||'')
    const item = repeat && locale==='zh' ? '重做'+name :
      repeat && locale==='en' ? 'a repeat of '+name : name
    if (item!==name && name && b.guide?.faq?.[2]?.[1]?.includes(name) && !b.guide.faq[2][1].includes(item))
      b.guide.faq[2][1]=b.guide.faq[2][1].replace(name,()=>item)
    const token = key(item)
    if (
      !token ||
      currency.test(item) ||
      /https?:|www\./i.test(item) ||
      pending.some((s) => key(s) === token) ||
      key(notes[2]).includes(token)
    )
      continue
    // Expand a known exclusion in place, retaining the original coverage.
    // A substring of a broader charge is never sufficient to mark it priced.
    if (locale === 'zh' && /^不含(?:项目[：:]?)?/.test(notes[2])) {
      const base = item.replace(/^(?:同步(?=化疗$)|普通病房(?=住院$)|额外(?=PET[-/]CT$))/, '')
      const parts = notes[2].split(/([、，。])/)
      const i = parts.findIndex((s) => s.replace(/^不含(?:项目[：:]?)?/, '') === base)
      if (i >= 0 && base !== item) {
        parts[i] = parts[i].replace(base, item)
        notes[2] = parts.join('')
        continue
      }
    }
    pending.push(item.replace(/^\p{Lu}(?=\p{Ll})/u, (initial) => initial.toLocaleLowerCase(locale)))
  }
  if (b.extras) b.extras = priced
  if (pending.length) {
    const statements: string[] = []
    const names = pending.filter(name => {
      // A conditional clause already carries its own trigger. Only service
      // names need the conditional wording supplied by the surrounding list.
      const value = name.replace(/[。.!！？?；;]+$/u,'')
      if (locale==='zh' && /^(?:(?:治疗|检查|住院|手术|术|用药|复查|就诊)(?:前|中|后|期间))?(?:若|如|如果)(?:需|必须|需要|改为|改用|改做|出现|发生|加做)/u.test(value))
        statements.push(value+'，可请医院估算增加的费用。')
      else if (locale==='en' && /^(?:if|when) (?:the |your |you |a |an |additional |extra )/i.test(value))
        statements.push(value[0].toUpperCase()+value.slice(1)+', ask the hospital about the additional cost.')
      else return true
      return false
    })
    const labels = optionalLabels(names, locale)
    const list = new Intl.ListFormat(locale, {
      type: labels.some((item) => /或|\bor\b|\bou\b|\batau\b/i.test(item)) ? 'conjunction' : 'disjunction',
      style: 'long',
    }).format(labels)
    const expanded=expandConditions(notes[2],labels,list,locale)
    if(expanded)notes[2]=expanded
    else if (list) statements.unshift(groupedConditions(labels, locale) ?? t.condition.replace('{items}', () => list))
    const statement = statements.join(locale === 'zh' ? '' : ' ')
    if (locale === 'zh' && notes[2] && !/[。！？]$/.test(notes[2]))
      notes[2] = notes[2].replace(/[，；、]+$/, '') + '。'
    notes[2] = [notes[2], statement].filter(Boolean).join(locale === 'zh' ? '' : ' ')
  }
  b.patientReminders = [notes[0], notes[1], notes[2] || t.separate]
  // Never include the audit trail with obsolete totals in a patient download.
  b.reminders = [...b.patientReminders]
}
