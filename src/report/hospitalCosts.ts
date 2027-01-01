import { budgetScope } from './comparisonScope.js'
import { patientCopy, type PatientLanguage, type ReportContent } from './patientContext.js'
import { definiteLargest } from './patientCostText.js'
import { productItem } from './pricing/benchmarks.js'
import { unfinishedSentence } from './guideCards.js'

type Hospital = ReportContent['team']['hospitals'][number]
const money = /[￥¥$€£]|(?:CNY|RMB|USD|SGD|JPY|GBP)\s*[\d,.]|[\d０-９.,]+\s*(?:万|元)|(?:[零一二三四五六七八九十千万百几数]+)(?:万元|千元)|\d{3,}/iu
const boilerplate = /待[询定估核]|核价|报价单|索取|暂(?:无|缺)|未取得|未公布|询价条件|仅可按|分项报价|未列|待报价|inquiry condition|quote (?:only|pending)|no (?:hospital )?quote|price on request|pricing to be confirmed|itemi[sz]ed quote|^—$/i
const internal = /模型|口径|系统|计入|重叠|核算|去重|相加|两笔|一起(?:算|付|收)|pay (?:for )?both|add (?:them|the costs) (?:up|together)|[加扣]减|官网|公示价|参考来源|https?:|placeholder|model(?:led)? (?:estimate|output)|tariff|overlap|add (?:it|them|these)|double.count|deduct/i

// The only numeric offers on a card are rebuilt from current, matched
// hospital evidence. Never propagate an amount (or its caption) from prose.
export function discardHospitalQuotes(team: Pick<ReportContent['team'], 'hospitals'>) {
  for (const h of team.hospitals) {
    if (money.test(h.fee) || /^\s*[\d０-９]/.test(h.fee) || internal.test(h.fee) ||
        (h.feeLabel && (money.test(h.feeLabel) || internal.test(h.feeLabel)))) {
      // Keep a separate, non-monetary condition from an archived note.
      h.fee = (h.fee || '').split(/[；;。]|\.\s/).find(part =>
        !money.test(part) && !internal.test(part) &&
        /按.{1,30}询价|另(?:计|收费)|quote after|charged separately/i.test(part))?.trim() || ''
      delete h.feeLabel
    }
  }
}

// A record used to draw up an estimate is not a prerequisite for booking
// or a factor in the price of a single consultation.
function conditionalQuestion(text: string, stage: ReturnType<typeof budgetScope>, lang: PatientLanguage) {
  if (!/需按|需凭|携.{1,24}询价|需带|按.{1,24}询价|quote (?:only )?after/i.test(text)) return
  if (lang !== 'zh' && lang !== 'en') return
  const zh = lang === 'zh'
  const treatment = stage === 'treatment'
  if (treatment && /靶区|target area/i.test(text))
    return zh ? '照射范围和次数确定后，放疗费包括定位和制订计划吗？'
      : 'Once the target area and number of sessions are known, does the fee cover simulation and planning?'
  const records = [
    /病理|切片|patholog/i.test(text) && (zh ? '病理' : 'pathology'),
    /影像|imaging/i.test(text) && (zh ? '影像' : 'imaging'),
    /磁共振|MRI/i.test(text) && (zh ? '磁共振' : 'MRI'),
    /分型|亚型|subtype/i.test(text) && (zh ? '分型' : 'subtype'),
    /分期|stag(?:e|ing)/i.test(text) && (zh ? '分期' : 'staging'),
  ].filter(Boolean).join(zh ? '和' : ' and ')
  if (records) {
    if (treatment) return zh ? '如果' + records + '结果改变了治疗方案，哪些费用会变？'
      : 'Which costs would change if the ' + records + ' results changed the treatment plan?'
    return zh ? '如有' + records + '报告，初诊时查看这些报告是否另收费？'
      : 'Does the first visit fee cover discussing any existing ' + records + ' reports?'
  }
  if (/疗程|治疗次数|course/i.test(text)) return treatment
    ? zh ? '疗程确定后，哪些费用按次收，哪些按整个疗程收？' : 'Which fees are per session and which cover the full course?'
    : zh ? '初诊后如需制定治疗方案，这项服务另收费吗？' : 'If I need a treatment plan after the visit, is that charged separately?'
}

// A chart caption only identifies a billing line. A question needs the full
// service and a useful distinction: what one visit, unit or package buys.
// Use the department's stated focus only to select a question, never a price.
function serviceQuestion(h: Hospital, a: ReportContent, item: string, lang: 'zh'|'en') {
  const b=a.budget
  const zh=lang==='zh'
  const focus=[h.highlight,h.serviceLabel].filter(Boolean).join(' ')
  const area=[focus,h.profile,h.tech].filter(Boolean).join(' ')
  const subject=[b.standard,item].join(' ')
  const phase=budgetScope(b)
  const secondOpinion=/第二(?:诊疗)?意见|二次诊疗意见|second[- ](?:medical )?opinion/i
  if(secondOpinion.test(item) || (phase==='consultation' && secondOpinion.test(b.standard)))
    return zh ? '第二意见多少钱？费用包括书面建议和一次答疑吗？'
      : 'How much is a second opinion? Does it include written advice and a follow-up discussion?'
  if(phase==='consultation') {
    if(/初诊|问诊|门诊|诊查费|first (?:specialist )?(?:visit|consultation)|initial (?:specialist )?consultation|outpatient|consultation fee|specialist consultation/i.test(item) &&
       !/病理会诊|重新阅片|影像复核|医生会诊|multidisciplinary|pathology review|imaging review/i.test(item)) {
      if(/多学科|\bMDT\b|multidisciplinary/i.test(focus))
        return zh ? '专科初诊多少钱？如需多学科会诊，费用另算吗？'
          : 'How much is the first specialist visit? Would a multidisciplinary review cost extra?'
      if(/病理复核|切片|病理会诊|pathology review|slide review/i.test(area))
        return zh ? '初诊看已有病理报告多少钱？如需重看切片，另收费吗？'
          : 'What does a first visit to discuss my pathology report cost? Is slide review extra?'
      if(/影像|原片|imaging|scans?/i.test(area))
        return zh ? '初诊多少钱？请医生解读已有影像报告要另付费吗？'
          : 'How much is the first visit? Does it cover discussing my imaging report?'
      return zh ? '一次初诊多少钱？费用包括解读已有报告吗？'
        : 'How much is the first visit? Does it include discussing my existing reports?'
    }
  }
  if(phase==='planning')return zh ? '本次评估和制订方案多少钱？如需补做检查，哪些另收费？'
    : 'How much do assessment and planning cost? Which additional tests would cost extra?'
  if(phase==='treatment') {
    // Pick inclusions from actual services, not the patient's diagnosis.
    const items=b.medical.map(r=>r.item.replace(/(?:不含|未含|除外|不包括|\bexclud(?:es|ing)|without).*$/i,'')).join(' ')
    if(/CAR[\s‑–-]?T\b/i.test(subject) && /制剂|药品|采集|回输|(?:cell|CAR[\s‑–-]?T) product|infusion|collection/i.test(item))
      return zh ? '如果适合做 CAR-T，制剂、回输和住院分别多少钱？'
        : 'If I qualify for CAR-T, how much would the cell product, infusion and hospital stays each cost?'
    if(/膝关节置换|髋关节置换|\b(?:knee|hip) replacement/i.test(items+' '+b.standard) &&
       /手术|置换|surgery|surgical|replacement/i.test(items) && /假体|植入物|implant|prosthes/i.test(items+' '+(b.standardNote||'').split(/不含|除外|exclud/i)[0]))
      return zh ? '这次关节置换预计多少钱？手术和假体各占多少？'
        : 'How much would the joint replacement cost? Could you itemize the surgery and implant fees?'
    if(/人工晶体|人工晶状体|intraocular lens/i.test(items) && /白内障手术|晶体植入|cataract surgery/i.test(items))
      return zh ? '每只眼的手术费是多少？包括哪种人工晶体和几次复诊？'
        : 'What is the cost per eye? Which lens and how many follow-up visits does that include?'
    if(/IMRT|放疗|照射|质子治疗|proton therapy|radiotherap|beam delivery|irradiation|radiation therapy/i.test(item) &&
       !/评估|可行性|评审|咨询|评定|assessment|consultation|evaluation/i.test(item)) {
      const method=/IMRT|调强/i.test(item)?'IMRT':/质子|proton/i.test(item)?(zh?'质子治疗':'proton therapy'):(zh?'放疗':'radiotherapy')
      const sessions=item.match(/(?<![\d.])([1-9]\d?)\s*(?:次(?:照射|放疗)?|fractions?\b)/i)?.[1]
      const course=zh ? method+(method==='IMRT'?' ':'')+(sessions?'照射 '+sessions+' 次':'一个疗程')
        : (sessions?sessions+' sessions':'a course')+' of '+method
      return zh ? course+'多少钱？包括定位和制订计划吗？'
        : 'What is the cost of '+course+'? Does it include simulation and treatment planning?'
    }
    if(/手术|切除|减压|\b(?:surgery|surgical|resection)\b/i.test(items) &&
       /麻醉|ana?esthesia/i.test(items) && /住院|病房|\b(?:stay|ward|inpatient)\b/i.test(items))
      return zh ? '手术、麻醉和住院各多少钱？如果延长住院，每天多花多少？'
        : 'How much would surgery, anesthesia and a hospital stay each cost? What would an extra night cost?'
    if(/单颌|半口|single[- ]arch|one arch/i.test(item) && /种植|修复|implant|teeth|denture|prosthe/i.test(subject))
      return zh ? '单颌修复多少钱？包括临时牙和最终假牙吗？'
        : 'How much is treatment for one arch? Does it include temporary and final teeth?'
  }
  // Do not turn a service name into an assertion about coverage at the site.
  const name=item.trim().replace(/[。.!！?？]+$/,'').replace(/(?:手术|检查|评估|治疗|复核|会诊|耗材)费$/,s=>s.slice(0,-1))
  if(!name || boilerplate.test(name) || money.test(name) || internal.test(name) ||
      name.length>(zh?32:60) || (zh ? !/\p{Script=Han}/u.test(name) && /[a-z]{4}/.test(name) : /\p{Script=Han}/u.test(name)))
    return zh ? '这次就诊预计多少钱？哪些项目单独收费？'
      : 'How much should I budget for this visit? Which services would cost extra?'
  const en=name.replace(/^[A-Z](?=[a-z])/,s=>s.toLowerCase())
  if(!zh) {
    if(/\b(?:fee|cost|charge)s?\b/i.test(en))
      return 'Could you break down the '+en+'? What would I pay separately?'
    if(/\bpackage\b/.test(en))
      return 'What does the package include? Which services would cost extra?'
    if(/\b(?:review|assessment|consultation|workup|visit|checkup)\b/.test(en))
      return 'How much is the '+en+'? Can you use my existing results?'
  }
  if(/检查|评估|影像|阅片|会诊|复核|[检化]验|\b(?:CT|CBCT|MRI|tests?|assessment|imaging|review|workup)\b/i.test(name))
    return zh ? name+'多少钱？已有的检查结果可以用吗？'
      : 'How much is the '+en+'? Can you use my existing results?'
  if(/植体|基台|假体|耗材|\b(?:implant|prosthe|hardware)/i.test(name))
    return zh ? name+'多少钱？操作费另收吗？'
      : 'How much is the '+en+'? Is the procedure billed separately?'
  if(/住院|病房|\b(?:stay|ward|inpatient)\b/i.test(name))
    return zh ? name+'预计多少钱？如果住院时间延长，费用怎么算？'
      : 'What is the cost of '+en+'? What would an extra night cost?'
  if(/手术|麻醉|切除|减压|置换|\b(?:surg|operation|anaesth|anesth|replacement|resection)/i.test(name))
    return zh ? name+'预计多少钱？术后复诊是否另收费？'
      : 'What is the cost of '+en+'? Are follow-up visits extra?'
  return zh ? name+'多少钱？哪些项目需要单独付费？'
    : 'What would you charge for '+en+'? What would cost extra?'
}

// The tariff source is checked when the eye episode is built. Both the
// facility and the city must match. A range is never replaced by its low end.
function singleEyeFee(h: Hospital, a: ReportContent) {
  const basis = a.pricing?.budgetBasis
  if (basis?.source !== 'xhVision' || basis.kind !== 'posted' ||
      !/^(?:上海(?:交通大学医学院附属)?新华医院|Xinhua Hospital(?:, Shanghai)?)$/i.test(h.name.trim()) ||
      !/^(?:上海市?|Shanghai)$/i.test(h.city?.trim())) return
  const rows = a.budget.medical
  if (rows.length < 2 || rows.some(r => !r.cny)) return
  const min = rows.reduce((n,r)=>n+r.cny![0],0)
  const max = rows.reduce((n,r)=>n+r.cny![1],0)
  return 'CNY ' + (min === max ? min : min + '–' + max)
}

export function describeHospitalCost(h: Hospital, a: ReportContent, lang: PatientLanguage) {
  const tx = patientCopy(lang)
  const b = a.budget
  const eye = singleEyeFee(h,a)
  if (eye) {
    h.feeLabel = tx('单眼初诊参考','Single-eye visit','Consulta para um olho','Kunjungan satu mata','Lawatan sebelah mata')
    h.fee = eye
    return
  }
  const query = tx('费用咨询','Fees to ask about','Custos a consultar','Biaya yang ditanyakan','Caj untuk ditanya')
  const extra = tx('可能另收费的项目','Possible extra charges','Possíveis despesas extras','Kemungkinan biaya tambahan','Kemungkinan caj tambahan')
  const raw = h.fee?.trim() || ''
  // A menu names the verified service. Its price is shown in the budget.
  const menu = tx('计费项目','Priced service','Serviço cobrado','Layanan yang dihitung','Perkhidmatan yang dikira')
  if (b.screeningOffers && h.feeLabel===menu && (raw===b.standard || raw===b.alternative)) return
  // A question or condition is not evidence of an extra charge. Some
  // archived cards already lost their predicate during label extraction.
  const incomplete = unfinishedSentence(raw,lang) ||
    /(?:是否|能否|有无|需不需要|会不会|可否|需要|以及|包括|取决于|\b(?:if|whether|are|is|and|or|include[sd]?|for|the))[\s。?？.]*$/iu.test(raw)
  const safe = raw && !incomplete && !money.test(raw) && !internal.test(raw) &&
    (lang === 'zh' ? !/\b(?:inquiry|estimate|consultation|hospital|quote|review)\b/i.test(raw) : !/\p{Script=Han}/u.test(raw))
  if (safe) {
    // A scope qualification can survive removal of a legacy status, but it
    // never proves the hospital will charge for the service.
    const separately = lang === 'zh' ? raw.match(/(?:^|[；。])([^；。]{2,54}?)另(?:计|收费|收)[。 ]*$/)?.[1] :
      lang === 'en' ? raw.match(/(?:^|[.;] )([^.;]{2,96}?) (?:(?:are|is) )?(?:charged separately|extra)[. ]*$/i)?.[1] : undefined
    const uncertain = /是否|能否|有无|需不需要|会不会|可否|如需|可能|问清|确认|咨询|请问|看看|哪些|如何|\b(?:if|whether|would|could|may|might|ask|check|confirm|does|do|will|which|what)\b|^(?:is|are)\b/iu.test(raw)
    if (separately && !uncertain && !boilerplate.test(separately) && !/不|已含|包括|included|no |not /i.test(separately)) {
      h.feeLabel = extra
      h.fee = separately
      return
    }
    if (!boilerplate.test(raw) && !uncertain && h.feeLabel === extra && !/[?？]$/.test(raw)) return
    if (!boilerplate.test(raw) && raw.length >= (lang==='zh'?8:18) && raw.length <= (lang==='zh'?54:120) && /[?？]$/.test(raw) &&
        /含|收费|另付|次数|套餐|加收|多少钱|另算|cover|included?|extra|charged?|per visit|how much|costs?|fees?|费用|按次收/i.test(raw)) {
      h.feeLabel = query
      return
    }
  }
  const missingProduct = a.pricing?.budgetBasis?.source === 'product-required'
    ? b.medical.find(r => !r.cny && productItem.test(r.item)) : undefined
  const line = missingProduct ?? b.medical.find(r => !r.cny) ?? definiteLargest(b.medical)
  // For overlapping intervals pick a service to discuss, without implying
  // it is the main expense or assigning the budget to this facility.
  const item = line || b.medical[0]
  h.feeLabel = query
  h.fee = conditionalQuestion(raw, budgetScope(b),lang) ||
    (lang==='zh'||lang==='en' ? serviceQuestion(h,a,item?.item || b.standard || '',lang) : item?.chartLabel || item?.item || b.standard)
}
