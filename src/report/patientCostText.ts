import type { Budget } from './patientContext.js'

// Relative cost is only established if every other interval ends below
// this one. A partial list, a tie or overlapping intervals cannot prove it.
export function definiteLargest<T extends { cny: readonly number[] | null }>(rows: readonly T[]) {
  if (!rows.length || rows.some(r => !r.cny || r.cny.length !== 2 ||
      !r.cny.every(Number.isFinite) || r.cny[0] < 0 || r.cny[1] <= 0 || r.cny[0] > r.cny[1])) return
  return rows.find((r,i) => rows.every((other,j) => i === j || r.cny![0] > other.cny![1]))
}

// Only monetary rankings. A high clinical risk, a possible future procedure,
// and variation in a price are not evidence of relative expense.
export const expenseRanking = /大头|较主要(?:的?一项|费用|开支|支出)|(?:费用|开支|支出|花费|占比|金额)(?:的|通常)?(?:最大|最高)|最大(?:一项|项|(?:的|潜在)?(?:开支|支出|费用|花费|开销|一笔))|预算[里中]最大的|(?:是|为|占)(?:这次|本次)?主要(?:开支|费用|支出|开销|一项)|主要(?:开支|费用|支出|花费)(?:预计|通常)?(?:集中)?(?:在|为|是)|占比最高|\b(?:(?:largest|biggest|main|major|highest)(?: (?:expected|likely|medical|uncertain|controllable|overall|single|hospital|potential|future|priced|estimated|treatment)){0,3} (?:costs?|items?|expenses?|charges?|share|part|spend(?:ing)?|fees?)|most expensive|maior (?:custo|despesa|parcela)|terbesar|paling besar)\b/i

// The main bill may have a known largest item. Conditional services are
// outside that comparison, so don't rank them as though they were priced.
export function describeExtraCosts(text:string,locale:string) {
  if(locale==='zh')return text
    .replace(/(?:最贵|最高|最大)(?:的|一笔)?(?:额外|附加|新增|另付|额外增加)(?:开支|费用|支出)(?:通常|可能|预计)?(?:来自|包括|是|为)/g,'额外费用可能来自')
    .replace(/(?:额外|另收|附加|新增)(?:费用|开支|支出)(?:中|里)?(?:最贵|最高|最大)(?:的|一项)?(?:可能|通常)?(?:来自|包括|是|为)/g,'额外费用可能来自')
  if(locale==='en')return text
    .replace(/\b(?:the )?(?:biggest|highest|largest|most expensive) (?:potential |possible |likely )?(?:extra|additional|optional) (?:costs?|charges?|fees?|expenses?) (?:usually |typically |may |can )?(?:comes? from|include[sd]?|are|is)\b/gi,'Additional costs may include')
  return text
}

// Overlapping ranges cannot establish a ranking. Preserve the cost driver
// and any conditions, without presenting an unpriced service as included.
export function removeUnfoundedRanking(text:string, locale:string) {
  text=describeExtraCosts(text,locale)
  if(!expenseRanking.test(text))return text
  if(locale==='zh')return text
    .replace(/(^|[。；，])最大一笔未知(?:花费|开支|费用)(?:是|为)([^。，；]{2,31})(?=[。；，]|$)/g,'$1如需$2，请先了解具体费用')
    .replace(/(^|[。；，])(?:最大(?:的|一笔|一项)?(?:花费|费用|开支|支出)|主要(?:支出|花费|开支))(?:是|为)([^。，；]{2,31})(?=[。；，]|$)/g,'$1$2会影响预算')
  if(locale==='en')return text.replace(/(^|[.?!;] )The (?:largest|biggest|main) (?:expense|cost) is ([^.,;\n]{2,62})(?=[.,;]|$)/gi,
    (_s,lead,item)=>lead+'The budget depends on the cost of '+item)
  return text
}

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
  const leading = definiteLargest(b.medical)
  if (!stale.test(captions[0]) && !(expenseRanking.test(captions[0]) && (b.medical.length===1 || !leading ||
      ![leading.item,leading.chartLabel].some(name => name && captions[0].includes(name))))) return
  const priced = b.medical.filter(r => r.cny)
  if (!priced.length) {
    if (b.standard) captions[0] = b.standard
    return
  }
  const partial = priced.length !== b.medical.length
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
  'costAdvice', 'patientReminders', 'reminders', 'fee', 'medicalNote', 'quoteNote', 'costFactors',
])
const otherFields = new Set([
  'captions', 'note', 'faq', 'warning', 'interpretation', 'tech', 'solution', 'advancedAnswer', 'highlights', 'answer', 'disclaimer', 'value', 'uncertainty',
])
const finance = /[费价钱款元]|预算|套餐|合计|计[入收]|按次计|计量|打包|试算|估算|相加|重复计|加总|常规方案叠加|叠加计|不重复列|则不重复|不列金额|\b(?:charges?|pric(?:e|es|ing)|estimates?|budgets?|fees?|payments?|billing|bills?|packages?|bundl\w*|costs?|totals?|tariffs?|subtotals?|separate scenario|included services|unpriced handling|[A-Z]{3} \d+)\b/i

// Only change a claim that having a record removes a test or its charge.
// Keep dates, specimen type and exclusions. A discount amount, a prior
// decision or a warning about clinically necessary repeats is not such a claim.
function reuseRecords(text: string) {
  const advice = /可(?:以|部分|申请互认|能)?(?:免(?:做|除)?|减免|减少|降低|减项|避免|省去|省|少做)(?:部分)?(?:重复|重做|重拍|重取)?(?:染色|检查|取样|取材|活检|扫描|拍片|检测|复核|复查|制片|重取|血检|制备|费用)?费?$/
  return text.replace(/(^|[，；。：])([^，；。：]{2,64})(?=，|；|。|$)/g, (whole, sep: string, clause: string) => {
    const claim = clause.replace(/(?:需医院确认|以(?:接诊方认定|院方)为准)$/,'').match(advice)
    if (!claim || !claim.index) return whole
    const context = clause.slice(0, claim.index)
    if (/[不未否勿无免除需应]|医院确认|院方确认|医生确认|[％%￥¥元]/.test(context.replace('免疫组化',''))) return whole
    if (context === '中文原件') return sep + '可先问哪些中文原件需要翻译'
    if (/^\d+个?月内互认$/.test(context)) return sep + '可请医生判断' + context.slice(0,-2) + '的检查结果能否沿用'
    if (/^(?:海外|境外|外院|当地)已做且在有效期内$/.test(context))
      return sep + '有效期内的' + context.slice(0,2) + '检查结果能否沿用，由接诊医生判断'
    if (!/影像|图像|片|DICOM|(?:CB|PE)?CT|MRI|造影|镜检|报告|结果|资料|^材料齐全$|病理|免疫组化|化验/.test(context)) return whole
    const raw = context.replace(/^(?:若有?|如有?|自带|带齐|带上|已带|带|已有)/,'')
      .replace(/(?:可用|齐全|齐|完整|清晰|合规|质量合格|质合格|合格|已做|可核验则|可互认时)$/,'')
    if (!raw || /^(?:含|包括|不含|医生)|^[，。；]|医院(?:已|同意)/.test(raw)) return whole
    const subject = raw.replace(/病理(?=$|和影像|与影像)/,'病理资料').replace(/全景片?或CBCT$/,'全景片或CBCT影像')
      .replace(/^(?:片|合格片|原始片)$/,'原片').replace(/^(?:资料|材料)$/,'已有检查结果')
      .replace(/^(?:原始|合格)?DICOM$/,'$&影像').replace(/^(MRI|CT|CBCT|原始造影)$/,'$1影像')
      .replace(/(镜检)(?=与图像)/,'$1结果')
    const action = claim[0]
    if (/染色/.test(action)) return sep + '可请医生根据' + subject + '判断哪些染色需要重做'
    if (/取样|取材|重取|活检/.test(action)) return sep + '医生看过' + subject + '后再判断是否需要重新取样'
    if (/制片|制备/.test(action)) return sep + '可请医生根据' + subject + '判断是否需要重新制片'
    if (/血检/.test(action)) return sep + '医生会结合' + subject + '判断哪些血检需要重做'
    if (/重拍|拍片|扫描/.test(action) || (/影像|图像|CBCT|DICOM|MRI|造影/.test(subject) && !/病理|化验|切片|镜检/.test(subject)))
      return sep + '如有' + subject + '，可请医生判断是否需要重拍'
    return sep + subject + '能否沿用，由接诊医生判断'
  }).replace(/(由接诊医生判断|判断是否需要重拍|判断是否需要重新取样|判断是否需要重新制片)，(?:以接诊方认定为准|由接诊方认定|以院方为准|但不能保证减免)/g,'$1')
    .replace(/(判断是否需要重新制片|判断是否需要重新取样|判断是否需要重拍)，否则费用上浮/g,'$1，如有需要，费用可能增加')
    .replace(/(由接诊医生判断|判断是否需要重拍|判断哪些染色需要重做)，(?:缺资料|未带)(?:会|则)?(上调|上浮|需补做|需补检)/g,
      (_, before, outcome) => before + (outcome.startsWith('上') ? '。如需补做，费用可能增加' : '。资料不全时可能需要补做'))
}

function previousTests(text: string) {
  return text
    .replace(/\bprior records (?:may|can|will) avoid repeat consult(?:ation)?(?=[.;]|$)/gi, 'ask if the doctor can use your records or needs to see you again')
    .replace(/\b((?:prior|recent|existing|uploaded|outside|original|previous)(?: [a-z-]+){0,3} (?:films|images|records|results|reports|slides)) (?:may|can|will) (?:reduce|avoid|eliminate) repeat(?:s| (?:testing|imaging|tests?|consult(?:ation)?))?(?=[.;]|$)/gi,
      (_, records: string) => 'ask the doctor whether ' + records + ' can be used')
    .replace(/\bbring ([^.;]{1,80}) to avoid repeat(?:s| tests?| testing| imaging)?(?=[.;]|$)/gi,
      'bring $1 so the doctor can check what can be used')
    .replace(/avoid duplicate draws by bringing (.{1,40}?)(?=[.;]|$)/gi,
      'bring $1 so the doctor can decide which blood tests are needed')
    .replace(/repeats depend on brought records/gi, 'ask the doctor which prior results can be used')
    .replace(/may be reduced if verified (.+?) are accepted(?=[.;]|$)/gi, 'ask which $1 the doctor can use')
}

// An archival short title can mention a second service that the detailed
// item explicitly excludes. Only resolve an exact, unqualified exclusion.
// A later check abroad, a repeat test or an upgrade is a different service.
export function alignIncludedCharges(rows: Budget['medical'], locale: string) {
  if ((locale !== 'zh' && locale !== 'en') || !Array.isArray(rows)) return
  const zh = locale === 'zh'
  for (const row of rows) {
    if (!row?.cny || !row.note || !row.item) continue
    const title = row.item.match(zh ? /^(.{2,})(?:与|和|及|、|\+)([\u4e00-\u9fff]{2,12})$/
      : /^(.{3,}) (?:and|&|\+) ([a-z][a-z -]{2,32})$/i)
    if (!title || rows.some(other => other.item === title[1])) continue
    const service = title[2].toLowerCase()
    const parts = row.note.toLowerCase().split(/[，。；,.;]/).map(s => s.trim())
    const included = parts.filter(s => zh ? /^(?:包?含|包括)/.test(s) : /^(includes?|covers?) /.test(s))
    if (!included.length || row.note.toLowerCase().split(service).length !== 2 || included.some(s => s.includes(service))) continue
    const excluded = parts.some(s => zh
      ? s === '不含' + service || (s.startsWith(service) && /^(?:另计|另算|另收|单独收费)$/.test(s.slice(service.length)))
      : s === 'excludes ' + service || (s.startsWith(service + ' ') &&
         /^ (?:is |are )?(?:(?:billed|charged) separately|excluded|not included)$/.test(s.slice(service.length))))
    if (!excluded) continue
    row.item = title[1].trim()
    if (row.chartLabel?.toLowerCase().includes(service)) row.chartLabel = row.item
  }
}

// Audit prompts and older answers can contain editing instructions instead
// of a cost explanation. Match the action on figures, not warnings about
// combining drugs, therapies or procedures.
// These are whole editorial clauses, never arbitrary text up to the
// next punctuation. An exclusion, a conditional service or a clinical
// prohibition ("do not combine the medications") belongs to the patient.
const internalClause = /(?:^|[，,；;。！？\n])\s*(?:(?:这两笔|两笔|两项|两种方案的?)?(?:费用|金额|价格|报价|小计|总价)?(?:不应|不能|不宜|请勿|不要|不可|切勿|无需|不必)(?:再|直接|简单|重复|自行|一起){0,3}(?:相加|累加|加总|合并计价|合并计算费用)|(?:以免|防止|避免|不要|无需|请勿)(?:再)?重复(?:计费|收费|计价|计入(?:总价|合计))|(?:因(?:缺少|没有|缺乏|未获得)(?:同院|同范围|相同范围|同一范围|相应|可靠|公开){0,2}(?:的)?(?:收费|报价|价格|计价)?依据)?(?:本次(?:评估|报告)?|本评估|此处|这里)?(?:暂时?|因此|故)?不(?:再)?列(?:具体)?(?:金额|价格|报价))(?=\s*(?:[，,；;。！\n]|$))/gu
const internalEnglish = /(?:^|[,;.!]\s+)(?:(?:to )?(?:avoid|prevent) (?:double[- ]counting|duplicate (?:charges|billing))|(?:please )?(?:do not|don['’]t|never) (?:directly )?(?:add|sum|combine) (?:up )?(?:the |these |those |both )?(?:two )?(?:costs|charges|prices|estimates|subtotals|totals|figures|amounts)(?: (?:together|directly))?|(?:this (?:estimate|report) )?(?:does not (?:list|show|include) (?:an? |the )?(?:amount|price)|no (?:amount|price) (?:is )?(?:listed|shown)))(?=[,;.!]|$)/gi

function accountingAside(text:string,locale:string) {
  if (locale!=='zh')return !!text.match(internalEnglish)
  if(!text.match(internalClause))return false
  // Do not rephrase restrictions on combining doses or medicines.
  return !/剂量|毫克|用药安全|两种药|药效|毒性|副作用|辐射量|放射区域|重叠照射|化疗药物不能/.test(text) ||
    /收费|计费|金额|计价|费用|价格|预算|估算|自费|总价|元[，；。]/.test(text)
}

function withoutAccountingAside(text:string,locale:string) {
  const zh=locale==='zh'
  const clauses=zh?internalClause:internalEnglish
  const next=zh?/^[，,；;。！]/:/^[,;.!]/
  return text.replace(clauses,(part:string,offset:number)=>{
    const last=text[offset+part.length]||''
    if(!offset)return ''
    const separator=part[0]
    if(!last || !next.test(last))return /[。！.!]/.test(separator)?separator:''
    return (/[。！.!]/.test(separator) && /[，,；;]/.test(last)) || (/[;；]/.test(separator) && /[，,]/.test(last))?separator:''
  }).replace(/^[，,；;。！.! ]+/,'').replace(/([。！.!])[，,；;]\s*|([;；])[，,]\s*/g,zh?'$1$2':'$1$2 ')
}

export function bookkeepingInstruction(text:string) {
  if (accountingAside(text,'zh') || accountingAside(text,'en')) return true
  return /(?:费用|金额|报价|总价|单项价|两笔钱|两个方案|与前面).{0,20}(?:不要|请勿|不可|不能|切勿|不应|避免)(?:再|直接|重复)?(?:相加|叠加计|累计|累加|加总|合并计算|加在一起)|(?:不要|请勿|别|禁止|不可|不能|不应|切勿)(?:再)?(?:把|将).{0,26}(?:费用|金额|单项价|两种方案|两笔钱).{0,12}(?:相加|拼成|加总|累加|加在一起|直接合并)|不要默认纳入|不要重复计费|不作加总|算进常规方案|(?:不要|请勿|不应|不能|不可)相加[。！!]|(?:do not|don['’]t|never|must not|should not|rather than) (?:add|sum|combine) (?:these|the two|both|those|them|the (?:fees|costs|estimates|totals)) (?:prices?|costs?|fees?|amounts?|estimates?|totals?|figures?|together)|(?:avoid|prevent) double[- ]counting\b|\b(?:fees?|prices?|amounts?|estimates?|costs?|totals?|options?|baseline|separately|prices? above)\b[^.?!]{0,100}\b(?:are |is |should |must )?not (?:be )?(?:added|combined|summed)(?: together| (?:with|to) (?:the |this )?(?:base|standard|total))\b/i.test(text)
}

export function patientChargeName(name:string) {
  return name.replace(/^((?:同步|同期|辅助)?(?:放疗|化疗))增量$/,'$1费用')
}

function chinese(text: string, field: string) {
  text=text.replace(/(次照射)的(?=；|，|。|$)/g,'$1')
    .replace(/(?:目前|因)?缺少同(?:院|范围)自费依据[，,]总价暂不能估(?:计|算)?[，,]需向有该技术的中心核实适应证与收费/g,'可先让放疗中心评估是否适合，再了解整个疗程的自费金额')
    .replace(/；(?:目前|因)?缺少同(?:院|范围)自费依据[，,]总价暂不能估(?:计|算)?/g,'。预约前可以先了解全程费用包括哪些项目')
    .replace(/按周期和药品规格计费，方案未定暂不能估/g,'药费取决于药名、规格和治疗周期，确定用药后可按处方估算')
    .replace(/另计且价格待核/g,'另计')
    .replace(/间隔另核/g,'复查时间由医生根据病情决定')
    .replace(/国际自费另核/g,'国际门诊的自费价格需单独询问')
    .replace(/另核(?=[。，；]|$)/g,'的费用需单独询问')
    .replace(/(^|[。；])([^。，；]{2,52}?)(?:均|尚)?未定价，无法比较金额大小[；。]/g,'$1$2的收费会因方案而异。')
    .replace(/[，；](?:未定价|没有价格的)项目不比较金额(?=[。；]|$)/g,'')
    .replace(/目前不计入，只在触发时另算/g,'如有需要，费用另计')
    .replace(/时触发(?=[；，。]|$)/g,'时才考虑')
    .replace(/，不把未核实的([^，。；]+)算进常规方案/g,'，不含$1费用')
    .replace(/；目前未确认适用，故不列疗程总价/g,'。医生评估后，可进一步了解整个疗程的费用')
    .replace(/；本栏只作独立备选，不与常规([^，；。]+)叠加/g,'。可请医生比较这一选择与常规$1的利弊')
    .replace(/；([^；。]{1,18})方式未定故为独立/g,'。费用还取决于采用$1的方式')
  if (field === 'medicalNote' || field === 'patientReminders' || field === 'reminders')
    text = reuseRecords(text)
  if (field === 'medicalNote' || field === 'note') {
    text = text.replace(/(^|[；。])跨度(?:来自|依据[：为])([^：；。]+)(?:：|(?=[。；]|$))/g,
      (whole, sep, reason: string) => {
        const factor = reason.replace(/(?:差异大?|不同)$/,'')
          .replace(/^仅做(.+?)与加做(.+?)之间$/,'做$1时是否还需要$2')
          .replace(/^(.+?)为主与(.+?)为主$/,'主要乘坐$1还是$2')
          .replace(/项目组合多少与是否重复/,'检查项目的数量和复查次数')
        return sep + '费用取决于' + factor + (whole.endsWith('：') ? '。' : '')
      })
  }
  if(field==='medicalNote')text=text
    .replace(/([；，])按(?:实际(?:发生|处理项目|项目|需要)|项目)另计(?=。|$)/g,'$1按所需项目计费')
    .replace(/([；，])(?:打包时不再单列|打包与否影响是否单列)(?=。|$)/g,'。可先确认套餐是否包含这项服务')
    .replace(/[；，]不与([^，；。\d]{1,18}(?:检查|计划|项目))重复(?=[。；]|$)/g,(_,service:string)=>'，不含'+service.replace(/\//g,'和')+'的费用')
    .replace(/^按实际发生计[；，](?=含)/,'')
    .replace(/[；，]按实际发生(?:计费|浮动|计)?(?=[，；。]|$)/g,'')
    .replace(/^(?:核心费用[，、])?(?:占大头|占比最高)[，、]?(?=.{1,20}\d)/,'')
    .replace(/[，；]未询价(?=。|$)/g,'，这里为估算费用')
    .replace(/另列增量/g,'根据需要另计')
  if(['standardNote','alternativeNote','standardDescription','alternativeDescription','upgrade','planComparison','costAdvice','value'].includes(field)) {
    text=text.replace(/^仅在医生确认不宜手术后启用，/,'如果医生评估后认为不适合手术，可再讨论这一方案。费用')
      .replace(/(^|[，；。])可比(仅)?含/g,'$1这项估算$2包含')
      .replace(/触发条件为([^；。]+?)(?:医生|医师)建议/g,'如医生在$1建议加做')
      .replace(/；按项计费，假设与常规方案同一家医院/g,'，可请接诊医院按开单项目列出费用')
      .replace(/需先由([^；。]{1,20})确认触发条件/g,'医生会结合$1判断是否适用')
      .replace(/([A-Z]{2,12})触发条件/g,'什么情况下需要$1')
      .replace(/(同期|同步)?(放疗|化疗)增量/g,'$1$2费用')
      .replace(/、含化疗费用与/g,'、是否含化疗费用与')
      .replace(/(适应证|适用条件)与费用需另核/g,'的适用条件和具体费用可在评估时一并询问')
  }
  if(field==='costAdvice') {
    text=text.replace(/最大不确定在([^，。]+)，治疗费用现在无法估/g,'治疗费用取决于$1')
      .replace(/不要把不同医院的单项价拼成总价。/g,'')
      .replace(/目前只作为可选项另列，先别把它们算进常规方案/g,'如有需要，费用另计')
      .replace(/，完整评估前不要把单次([^，。]+)价格当成全程价/g,'。评估后可问清$1需要几次、整个疗程多少钱')
      .replace(/(?:是否可|能否)(?:用|凭)(?:原|既有|外院)资料(?:减免|免重复)/g,'能否沿用已有结果')
      .replace(/再决定([^，。]+?)等增量是否触发/g,'再请医生判断是否需要$1')
      .replace(/是否可比打包/g,'能否一起报价')
      .replace(/，因为这[二三四五六七八九]项决定方案是否成立与总费用区间/g,'')
      .replace(/再确认([^，。；]+)触发条件/g,'再请医生判断何时需要$1')
      .replace(/是否触发/g,'是否需要')
      .replace(/(植骨|住院|复查|化疗)是否需要(?=[，。；])/g,'是否需要$1')
      .replace(/仅在备选栏评估，不与常规[^，。]+互算/g,'是另一种选择，是否适合需由医生评估')
      .replace(/你现在最该先(?:确认|问)的是[：:]?/g,'可以先问清')
      .replace(/可以先问清我能否/g,'可以先问问医生，你能否')
      .replace(/最影响总价的是/g,'影响费用的因素包括')
      .replace(/是影响收费的一项因素，需先向机构确认/g,'会影响费用')
      .replace(/可以先问清的?([^，。；]*?)是否叠加/g,'可以先问清$1是否需要')
      .replace(/(^|。)你现在最该(?:询价|核)(?:实)?的是[：:]?/g,'$1预约前可以问清')
      .replace(/预约前可以问清同一家医院普通部[：:]/g,'预约前可以问问医院普通部，')
      .replace(/先询价的项目应是/g,'可以先了解这些费用，包括')
      .replace(/是否叠加同步化疗/g,'是否需要同步化疗')
  }
  if(field==='costAdvice' || field==='reminders' || field==='patientReminders' || field==='faq') {
    text=text.replace(/（假设增量）/g,'')
      .replace(/(化疗|放疗|住院)增量/g,'$1')
      .replace(/并发症极端开支/g,'严重并发症的救治费')
      .replace(/住院类增量/g,'额外住院费')
      .replace(/才会产生相应增量；先等医生确认必要性/g,'才会产生相应的额外费用')
      .replace(/是另算的增量，不能和常规方案混在一起|都按需要另算，不能并进常规方案|是可选增量，只有医生评估需要时才加入总预算/g,'如有需要，费用另计')
      .replace(/不含项目：([^，；。]{1,18})已单列(?:为可选)?增量[，；]不含/g,'$1如有需要，费用另计。预算也不含')
      .replace(/，避免同一服务算两次/g,'')
      .replace(/先询价时先问清/g,'询价时先问清')
      .replace(/对总价影响最大的是([^；。]+?)，其次是/g,'影响费用的因素包括$1，以及')
      .replace(/对总价影响最大的是/g,'影响费用的因素包括')
  }

  if (budgetFields.has(field)) {
    text=text.replace(/以上为未报价的，按/g,'按')
      .replace(/(按[^。；，]{2,32}疗程)估。/g,'$1估算。')
      .replace(/^同一自费下的备选评估[；，]/, '另一种选择也是自费评估。')
      .replace(/^同一自费下，假设医生/, '自费就诊时，如果医生')
      .replace(/因缺少可核实的分次与单价，治疗总价暂无法合理估计/g, '治疗费用取决于实际次数和每次的收费')
  }
  if (field==='faq' && expenseRanking.test(text)) {
    text=text.replace(/^([^，。；]{1,20}?)(?:常|通常)?占大头，按(?:您|你)这种自费估算，含/,'这份$1自费预算包含')
      .replace(/^(未[^，。；]{1,12})只能粗估，最大项通常是[^，。；]+，确认方案后才算数。/,'$1时只能先做估算，费用会随方案调整。')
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
    .replace(/并叠加同步化疗(?:增量|费用)?/g, '另含同步化疗费用')
    .replace(/不纳入常规合计/g,'的费用单独列出')
    .replace(/不叠加计入常规预算，仅作同范围比较/g,'的费用另列，适合哪种方案由医生评估')
    .replace(/在常规([^，；。]{1,10})上叠加([^，；。]+)(?:适用|使用)费/g,'除常规$1费用外，还包括$2费用')
    .replace(/仅限有设备中心/g,'需选择具备相应设备的医院')
    .replace(/^[。！]+|[，；](?=[。！])/g,'')
}

function english(text: string) {
  text=text.replace(/, so you should compare them side by side rather than add them together(?=[.!]|$)/gi,'')

    .replace(/For the assessment-only scenario,/gi,'For an assessment alone,')
  text=text.replace(/^Budget scenario only, not a hospital quote; public tertiary general department, full self-pay, (.+?) scope, excludes (.+?)\./i,
        'This estimate is for a self-pay $1 in a standard clinic at a public tertiary hospital. It excludes $2.').replace('self-pay second-opinion in','self-pay second opinion in')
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

// English archives used scenario labels and appended a disclaimer to
// nearly every line. Keep the condition, payer, visit and excluded care.
// Never strip a restriction like "not a quote for surgery" or replace a
// clinical use of "scenario" such as a worst-case outcome.
export function patientEstimate(text:string,field?:string) {
  if (!field || /https?:\/\//i.test(text))return text
  const budget=budgetFields.has(field) || ['quoteNote','outcome','captions','method','standard','alternative','interpretation'].includes(field) ||
    (['faq','advancedAnswer','uncertainty'].includes(field) && /not a (?:formal )?quote\b/i.test(text))
  const plan=budget || ['tech','experience','upgrade','title','message','disease','advancedAnswer','faq','description','fit'].includes(field)
  if(!plan)return text
  const copy=budget && /^(?:estimate|budget|self-pay)\b/.test(text)?text[0].toUpperCase()+text.slice(1):text
  if (!/\b(?:scenarios?|quot(?:e|ation)s?)\b/i.test(copy))return copy
  const option=copy
    .replace(/^Approve cost scenario$/i,'Review your budget')
    .replace(/\. This is an evaluation-planning scenario, not a diagnosis or treatment plan\.$/i,'.')
    .replace(/\b(Self-pay|Self-funded) planning scenarios?\b/gi,(phrase,payer)=>payer+(phrase.endsWith('s')?' estimates':' estimate'))
    .replace(/\b(cost|budget|planning) scenarios?\b/gi,(phrase,basis)=>{
      const term=basis.toLowerCase()==='cost' ? 'cost estimate':'estimate'
      return (/^[A-Z]/.test(phrase) ? term[0].toUpperCase()+term.slice(1) : term)+(phrase.endsWith('s')?'s':'')
    })
    .replace(/^(?:the )?same self-paid scenario as the conventional scenario/i,'The same self-pay services as the conventional option')
    .replace(/\b(public hospital|international[- ](?:outpatient|channel|patient)|self-pay|general department) scenario\b/gi,'$1 estimate')
    .replace(/(What findings would make )([^?]{1,110}?) scenario worth considering/gi,(_,lead,name)=>lead+name.replace(/^[A-Z](?=[a-z])/, (c:string)=>c.toLowerCase())+' worth considering')
    .replace(/\b(?:worst[ -]case|best[ -]case|clinical|urgent|emergency|possible|hypothetical|diagnostic|high-risk) scenarios?\b|\bscenarios?\b/gi,
      token=>/^scenarios?$/i.test(token) ? (token.endsWith('s')?'options':'option') : token)
    .replace(/\ba (option|estimate)\b/gi,'an $1')
  if(!budget)return option
  // Only strip redundant qualifications in fields identified as estimates.
  // Keep statements about an outstanding quote or a lack of eligibility.
  const short=option
    .replace(/^[Ee]stimate(?: only)?; no hospital quote (?:has been )?obtained and no uploaded records were read\.$/,'The estimate uses the information you provided. A review of your records could change it.')
    .replace(/, not (?:a |an )?(?:formal |hospital |official )*quot(?:e|ation)s? or (?:a )?(treatment prices?|promise of (?:availability|eligibility)|(?:personal )?treatment recommendation|price guarantee)\./gi,(_,scope)=>/treatment prices?/i.test(scope)?'. Treatment costs are separate.':'. This is not a '+scope+'.')
    .replace(/(^|[.!?] )(?:(?:This|It) is )?[Nn]ot (?:a |an )?(?:formal |official |hospital )*quot(?:e|ation)s?\.(?: |$)/g,'$1')
    .replace(/(?:[;,] (?:and )?(?:it is |is )?)not (?:a |an )?(?:formal |official |hospital )*quot(?:e|ation)s?(?=[.;]|, and |$)/gi,'')
    .replace(/(?:; |^|(?<=[.!?] ))no (?:formal |official |hospital )*quot(?:e|ation) has been obtained(?=[.;]|$)/gi,'')
    .replace(/\b(estimate|estimates) only(?=[,.;]|$)/gi,'$1')
    .replace(/\b(?:This|It) is an? estimate, not a quote, and does not include /g,'The estimate excludes ')
    .replace(/^[.,; ]+/, '').replace(/ +([.;,])/g,'$1').replace(/ {2,}/g,' ').trim()
  if(!short)return 'We can help you request an estimate from the hospital.'
  if(/\d/.test(option) && !/\b(?:estimat\w*|approximate\w*|budget\w*|assum\w*|expect\w*|about|roughly|indicative)\b/i.test(short))return option
  return short
}

export function patientCostText(text: string, field: string | undefined, locale: string) {
  if (!field || (locale !== 'zh' && locale !== 'en') ||
      ['name','patientName','need','item','url','chiefComplaint','careNeedOther'].includes(field))return text
  if(budgetFields.has(field))text=describeExtraCosts(text,locale)
  const aside = accountingAside(text,locale)
  if (!(aside || budgetFields.has(field) || (field==='upgrade' && /化疗增量|放疗增量/.test(text)) || otherFields.has(field) && (finance.test(text) || (field==='note' && /跨度(?:依据|来自)/.test(text)) || (field==='faq' && /化疗增量|假设增量|相应增量|大头|最大项/.test(text))))) return text
  // Only rewrite a billing qualification on a priced line. Preserve clinical
  // instructions about repeat doses, examinations or treatments.
  const detail = field === 'medicalNote' && locale === 'zh'
    ? text.replace(/[，；]与([^，；。\d]{1,18}(?:检查|计划|项目))不重复(?=[。；]|$)/g, '，不含$1的费用')
    : field === 'medicalNote' && locale === 'en' ? previousTests(text) : text
  let updated = locale === 'zh' ? chinese(detail, field) : english(detail)
  if(aside)updated=withoutAccountingAside(updated,locale)
  // Clarify what alternatives mean after removing their arithmetic suffix.
  if(field==='costAdvice')updated=locale==='zh'
    ? updated.replace(/^(?:常规方案是|本次是)([^，。]+)，备选是([^。]+)。([^。]*。)?若资料齐全，先看常规方案栏；若缺([^，。]+)，先看备选栏。/,
        '可以先做$1。如果还不清楚$4，医生会判断是否需要$2。$3')
    : updated.replace(/The (\w+(?:[- ]\w+){0,2}) option is a separate scenario\./gi,'For the $1 option, ask which fees would change.')
      .replace(/\bscenarios are alternatives for the same\b/gi,'options are alternatives for the same')

  if (text === updated || !text.trim() || /https?:\/\//i.test(text) || text.match(/\d+/g)?.join() !== updated.match(/\d+/g)?.join())return text
  if (!updated.trim())return locale === 'zh'
    ? '比较费用时，先看每种方案包括哪些服务。'
    : 'Check which services each option covers when comparing costs.'
  return updated.trim()
}
