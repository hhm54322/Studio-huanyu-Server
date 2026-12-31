import type { Budget } from './patientContext.js'

// Captions may predate a hospital tariff or a change to the visit being
// priced. Replace stale availability claims with a fact from the final rows.
// A high upper bound alone does not make an item the largest expense.
export function alignCostCaption(b: Budget, locale: string) {
  const captions = b.guide?.captions
  if (!captions?.[0] || !b.medical?.length || (locale !== 'zh' && locale !== 'en')) return
  const zh = locale === 'zh'
  const stale = zh
    ? /暂缺价|缺少报价|未(?:标价|定价|报价|计价|列价)|(?:价[格钱]?|费用?|金额|总价|总额)(?:暂时?|尚)?(?:待定|未定|未知|不明|缺失|待核实|待询|暂缺|还?无法(?:估算|确定))|总价.{0,4}定不了/
    : /\bunpriced\b|\b(?:not (?:yet )?(?:priced|quoted)|no (?:cost|fee|price|quote) available)\b|\b(?:prices?|fees?|costs?|quote|total)\b.{0,24}\b(?:unknown|undetermined|unavailable|pending|missing|not (?:yet )?(?:known|available))\b/i
  if (!stale.test(captions[0])) return
  const priced = b.medical.filter(r => r.cny)
  if (!priced.length) return
  const partial = priced.length !== b.medical.length
  const leading = priced.find(r => priced.every(other => r === other || r.cny![0] > other.cny![1]))
  const item = leading?.chartLabel || leading?.item
  if (!partial && item && item.length <= (zh ? 23 : 57)) {
    captions[0] = priced.length === 1
      ? item
      : zh ? '主要开支是' + item : 'The largest expense is ' + item
  } else {
    captions[0] = partial
      ? zh ? '小计仅含下方列出金额的项目' : 'The subtotal covers the items with prices below'
      : zh ? '本次医疗费用，食宿和交通另计' : 'Medical care only. Lodging, meals and transport are separate.'
  }
}

// Earlier prompts asked for arithmetic instructions. Keep the visit, eligibility,
// price, unit and exclusions. Only edit explanations on the detached patient
// view. In particular, combining treatments is not the same as adding prices.
const budgetFields = new Set([
  'planComparison', 'standardDescription', 'alternativeDescription', 'standardNote', 'alternativeNote',
  'costAdvice', 'patientReminders', 'reminders', 'fee', 'medicalNote',
])
const otherFields = new Set([
  'captions', 'note', 'faq', 'warning', 'interpretation', 'tech', 'solution', 'advancedAnswer', 'highlights', 'answer', 'disclaimer', 'value', 'uncertainty',
])
const finance = /[费价钱款元]|预算|套餐|合计|计[入收]|按次计|计量|打包|试算|估算|相加|重复计|加总|常规方案叠加|叠加计|不重复列|则不重复|不列金额|\b(?:charges?|pric(?:e|es|ing)|estimates?|budgets?|fees?|payments?|billing|bills?|packages?|bundl\w*|costs?|totals?|tariffs?|subtotals?|separate scenario|included services|unpriced handling|[A-Z]{3} \d+)\b/i

function chinese(text: string, field: string) {
  if (budgetFields.has(field)) {
    text=text.replace(/以上为未报价的，按/g,'按')
      .replace(/(按[^。；，]{2,32}疗程)估。/g,'$1估算。')
      .replace(/^同一自费下的备选评估[；，]/, '另一种选择也是自费评估。')
      .replace(/^同一自费下，假设医生/, '自费就诊时，如果医生')
      .replace(/因缺少可核实的分次与单价，治疗总价暂无法合理估计/g, '治疗费用取决于实际次数和每次的收费')
  }
  if (field==='planComparison') {
    text=text.replace(/^本评估只给/, '本次评估仅包括')
      .replace(/([，；])([^，；。]{1,12}术)与([^，；。]{1,12}术)不叠加(?=[。；]|$)/g,
        '$1手术费用取决于选择$2还是$3')
  }
  // An alternative described as a separate option can still share diagnostics
  // with the standard one. Never infer that shared services are excluded.
  if ((field==='alternativeDescription'||field==='alternativeNote') &&
      /为备选方案|不是常规替代/.test(text) && !/禁忌|风险|用药|毒性|副作用/.test(text)) {
    text=text.replace(/[，；]不与[^，；。\d]{1,16}(?:治疗|疗法|放疗|化疗)叠加(?=[，；。]|$)/g,'')
      .replace(/[，；]不与(?:质子|重离子)叠加(?=[，；。]|$)/g,'')
  }
  if(!/相加|叠加|重叠|不重复|重复(?:计|收)|不列金额|两笔钱|合并计|不纳入常规合计|累加|加总|加在一起|算两次/.test(text))return text
  return text
    .replace(/^仅作说明[：:](?=[^。]+不列金额)/, '')
    .replace(/[，；]本(?:次)?不计入治疗费，故不列金额(?=[。；]|$)/g, '。本次预算不含治疗费')
    .replace(/[，；]本次不列金额，需评估后另算/g, '，评估后可再估算')
    .replace(/[，；](?:若)?(?:已)?打包(?:进|在|入)([^，；。]{1,14})则不重复(?:列项?|计费)?(?=[。；]|$)/g, '。可先确认$1的费用是否包含这项服务')
    .replace(/[，；](?:若)?打包则不重复(?:列项?|计费|收费)?(?=[。；]|$)/g, '。可先确认套餐是否包含这项服务')
    .replace(/[，；]若合并住院已含项目则不重复(?=[。；]|$)/g, '。如需住院，可先了解住院费已包含哪些服务')
    .replace(/(?:这次)?先看两笔钱[：:]|两笔钱(?:不能|不要|不可|请勿)相加[：:，]/g, '')
    .replace(/你只能按最终选定的一种术式做预算/g, '手术费用取决于最后选用的术式')
    .replace(/(?:两种情况分别估算|(?:与|和)(?:前面|上面|上表|表内|上述|以上)(?:的)?(?:费用|金额|预算)(?:有|部分)?重叠)[，。]?(?:请)?(?:不要|勿|不可|不能)(?:再|重复)?(?:相加|累加)[。！]?/g, '')
    .replace(/(?:[，；]但)?(?:请)?(?:不要|勿|不可|不能)(?:再|重复)?(?:把|将)?(?:两种方案费用|两类术式费用|两项费用|两笔费用|两项金额|两个价格)(?:直接)?(?:相加|加在一起)(?=[。！]|$)/g, '')
    .replace(/(?:，|；)?(?:两者|二者)(?:只选一种|服务范围不同|都是独立总价)，(?:不能?|不可|请勿)相加(?:，也不是推荐你选哪一种)?/g, '')
    .replace(/[，；](?:但)?(?:两者|二者|费用|两个方案|两种方案|两笔费用)?(?:不能?|不可|不要|请勿|无需|也不)(?:再|重复)?(?:叠加|相加|累加|加总|合并计[算价])(?:比较|计算)?(?=[，；。]|$)/g, '')
    .replace(/[，；](?:不是推荐[，、])?(?:也)?不与(?:常规(?:方案|术式)?|基础方案|评估费|表内(?:金额|费用)|前述(?:金额|费用))(?:相加|叠加)(?=[，；。]|$)/g, '')
    .replace(/别把“([^”]+加收)”和“([^”]+费)”当成两笔独立手术相加；它们是同一次手术的计费差异/g, '“$1”指同一次手术可能额外收取的费用')
    .replace(/[，；](?:若[^，；。]{0,14})?打包(?:在[^，；。]{1,9}|入[^，；。]{1,9})?则不重复(?:计费?|收取?)/g, '。可向医院了解套餐是否包含这项服务')
    .replace(/[，；]与[^，；。]{1,24}(?:不重复计费?|[无不]重叠)(?=[，；。]|$)/g, '')
    .replace(/(?:通常)?不重复计入([^，；。]{1,14})(?=[，；。]|$)/g, '可向医院询问$1是否已包含这项服务')
    .replace(/([^，；。]{1,10}方案)不重复计此项/g, '可先了解$1是否已包含这项服务')
    .replace(/按项目与是否重复计/g,'费用取决于检查项目和次数')
    .replace(/并叠加同步化疗增量/g, '另含同步化疗费用')
    .replace(/不纳入常规合计/g,'的费用单独列出')
    .replace(/不叠加计入常规预算，仅作同范围比较/g,'的费用另列，适合哪种方案由医生评估')
    .replace(/可比在常规([^，；。]{1,10})上叠加([^，；。]+)适用费/g,'在常规$1费用之外，还包括$2费用')
    .replace(/^[。！]+|[，；](?=[。！])/g,'')
}

function english(text: string) {
  if (!/\b(?:add(?:ed|ing)?|overlaps?|double[- ]count\w*|tariffs?|pay|unpriced handling|budgets|scenario|scenarios)\b/i.test(text))return text
  return text
    .replace(/[;,] the two are mutually exclusive and (?:must|should|can) not be added(?: together)?(?=\.|$)/gi,'')
    .replace(/\b[Tt]he standard(?: scenario)? (?:budgets|prices)(?= )/g, s=>s.startsWith('T')?'The first estimate covers':'the first estimate covers')
    .replace(/\b[Tt]he alternative(?: scenario)? (only )?(?:budgets|prices)(?= )/g,
      (s,only)=>(s.startsWith('T')?'The':'the')+' second estimate covers'+(only?' only':''))
    .replace(/The estimate assumes separate billing for the listed items\. Do not pay again for included services\. */gi, '')
    .replace(/(?:,? so you do not pay twice for the same (?:service|review)|,? so you do not double[- ]count (?:it|them))(?=\.|$)/gi,'')
    .replace(/This changes the total budget and whether you need a separate allowance for unpriced handling\./gi,'Ask which of these services the centre charges for separately.')
    .replace(/The unresolved decision is whether the cent(?:er|re) bundles (.+?) into the product price\./gi,'Check whether the product price includes $1.')
    .replace(/The standard and alternative scenarios are separate and should not be added together as one bill\. */gi, '')
    .replace(/([.;] )?(?:these (?:fees|prices|estimates|amounts)|the two (?:amounts|prices|figures|estimates)) (?:must not|should not|cannot) be (?:added|summed)(?: together)?[.!]/gi, (_,sep)=>sep||'')
    .replace(/Public base tariffs may cover different services from the self-pay estimate\. The difference is unverified\. */gi,'')
    .replace(/Confirm which services overlap with the base before estimating a combined cost\./gi,
      'If you need extra services, ask which ones your plan covers and which cost extra.')
    .replace(/The two choices are not added together:\s*pick /gi, 'Choose ')
    .replace(/This overlaps (?:the|your) (?:costs?|budget|estimate) (?:above|in the table)\. */gi,'')
    .replace(/If you compare ([\w -]+) and ([\w -]+), do not add the two totals together; choose one scenario\./gi,
      'The cost depends on whether you choose $1 or $2.')
    .replace(/(?:^|(?<=[.!?]) +)(?:please )?(?:do not|don’t|don't|never) add (?:the (?:two|estimates|totals|two estimates|two prices|two totals)|these (?:figures|costs|estimates|amounts)|them|it)(?: together| again| to the table(?: amounts)?)?[.!]/gi, '')
    .replace(/[,;] (?:it is an independent alternative|it is a separate scenario|independent scenario)(?: and must not be added to the standard total|, not added to standard)(?=[.;]|$)/gi, '')
    .replace(/[,;] (?:avoid double counting|not two procedures to add together|not added to (?:the )?(?:standard|surgical)(?: scenario| plan| budget| total)?|do not add it to the [\w -]+ total)(?=[.;]|$)/gi,'')
    .replace(/, so (?:you should not add them together|the two are not the same service and should not be added together)(?=[.;]|$)/gi,'')
    .replace(/,? and (?:(?:the two totals )?(?:must|should) not be added|is not added|are not added)(?: together(?: as (?:one bill|a single package))?| to (?:it|the (?:standard|conventional)(?: budget| total| estimate| price| plan)))(?=[.;]|$)/gi, '')
    .replace(/\b[Tt]he standard scenario\b/g, s=>s.startsWith('T')?'The first option':'the first option')
}

export function patientCostText(text: string, field: string | undefined, locale: string) {
  if (!field || (locale !== 'zh' && locale !== 'en') ||
      !(budgetFields.has(field) || otherFields.has(field) && finance.test(text))) return text
  // Only rewrite a billing qualification on a priced line. Preserve clinical
  // instructions about repeat doses, examinations or treatments.
  const detail = field === 'medicalNote' && locale === 'zh'
    ? text.replace(/[，；]与([^，；。\d]{1,18}(?:检查|计划|项目))不重复(?=[。；]|$)/g, '，不含$1的费用')
    : text
  const updated = locale === 'zh' ? chinese(detail, field) : english(detail)
  if (text === updated || !text.trim() || /https?:\/\//i.test(text) || text.match(/\d+/g)?.join() !== updated.match(/\d+/g)?.join())return text
  if (!updated.trim())return locale === 'zh'
    ? '比较费用时，先看每种方案包括哪些服务。'
    : 'Check which services each option covers when comparing costs.'
  return updated.trim()
}
