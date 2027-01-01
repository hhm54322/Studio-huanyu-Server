import {
  alignEpisodeAdvice,
  alignFractionTiming,
  beyondInitialStage,
  changeOfStage,
  restrictStageAdditions,
} from './episodeAdvice.js'
import type { GeneratedReport } from './types.js'
import {
  alignVisitInclusions,
  surgicalConsultation,
  specialtyQuestion,
  medicationMonths,
  invalidAlternative,
  unsupportedLungOption,
  isNextPhase,
  lung,
  metabolicDepartment,
  metabolicReferral,
  lungSurgicalVisit,
  stageOneNpc,
  prognosisQuestion,
} from './clinicalIntent.js'
import { caseFacts, conflictsWithLesionSite } from './caseFacts.js'
import { expenseRanking } from './patientCostText.js'
import { oralCancer } from './pricing/serviceTopics.js'
import { careDirection } from './careDirection.js'
import { alignUnquotedOption } from './pricing/unquotedOption.js'

type Data = GeneratedReport['aning']
type Budget = Data['budget']
type Language = 'zh' | 'en'
const breast = /乳腺|乳房|保乳|乳癌|breast|mastectomy|lumpectomy/i
const pancreas = /胰腺|胰头|胰十二指肠|pancrea|whipple/i
const priceUnavailable =
  /无法(?:给出|提供|做出)?(?:可靠|具体|准确)?(?:费用)?估算|不(?:提供|列出?)(?:具体)?金额|不列(?:明|出)?(?:具体)?费用|cannot (?:estimate|provide (?:a |an )?(?:cost |reliable )?estimate)|no (?:cost )?estimate (?:is )?available/i

// An institutional affiliation is not a clinical referral. A conflicting
// directory record cannot populate the preview or the selection summary.
export function alignSpecialties(a: Data, lang: Language) {
  const { team: t, budget: b } = a
  const subject = [b.disease, b.standard].join(' ')
  if (metabolicReferral(subject)) return
  const zh = lang === 'zh'
  const service = pancreas.test(subject)
    ? zh
      ? '肝胆胰外科'
      : 'Hepatopancreatobiliary surgery'
    : breast.test(subject)
      ? zh
        ? '乳腺外科'
        : 'Breast surgery'
      : careDirection(b, lang)
  if (!service || !t?.hospitals?.length) return
  const unrelated = oralCancer.test(subject)
    ? new RegExp(
        metabolicDepartment.source +
          String.raw`|牙科|牙体牙髓|牙周科|种植牙|口腔(?:种植|修复|正畸|全科)|\b(?:dental (?:care|implant(?:s|ology)?|clinic|surgery)|dentist(?:ry)?|endodontics|orthodontics)\b`,
        'i',
      )
    : metabolicDepartment
  let changed = false
  for (const h of t.hospitals) {
    const doc = h.doctors?.[0]
    const questionForTeam = specialtyQuestion(doc?.department || h.profile || '', b.standard, lang)
    if (questionForTeam) {
      const describesOperation = /(?:切除|清扫|手术切口|移除|吻合|重建术|手术入路|resect|remov(?:e|es|al|ing)|dissect|surgical technique|incision)/i
      if (describesOperation.test(h.tech || '')) h.tech = questionForTeam
      if (doc && describesOperation.test(doc.why || '')) doc.why = questionForTeam
    }
    const fields = [
      'tech',
      'profile',
      'reason',
      'fit',
      'highlight',
      'choiceSummary',
      'level',
      'serviceLabel',
      'mdt',
    ] as const
    if (
      !fields.some((k) => unrelated.test(h[k] || '')) &&
      !h.doctors.some((d) => unrelated.test(d.department))
    )
      continue
    // Keep real positive comorbidity notes if the actual department is relevant.
    if (!unrelated.test([h.profile, h.doctors[0]?.department, h.choiceSummary].join(' '))) continue
    const question = breast.test(subject)
      ? zh
        ? '带上病理和影像，咨询能否保乳、淋巴结如何评估以及术后是否需要放疗。'
        : 'Ask whether breast conservation is possible and how the pathology affects lymph node assessment and radiation.'
      : pancreas.test(subject)
        ? zh
          ? '带上增强影像和病理，咨询肿瘤与周围血管的关系是否影响手术选择。'
          : 'Ask how the tumour relates to nearby vessels and what this means for surgery. Bring contrast scans and pathology.'
        : zh
          ? '可就' + b.standard + '咨询' + service + '，先了解现有资料能否支持下一步决定。'
          : 'Ask ' + service + ' which records can help assess ' + b.standard + '.'
    h.doctors = [{ department: service, role: service, duty: question, why: question }]
    h.contacts = [service]
    for (const k of fields)
      if (unrelated.test(h[k] || ''))
        h[k] = ['profile', 'level', 'serviceLabel', 'highlight'].includes(k) ? service : question
    h.profile = service
    h.choiceSummary = h.name + ' · ' + question
    changed = true
  }
  if (changed && unrelated.test(t.selection)) {
    const site = t.hospitals[0]
    t.selection = zh
      ? '可先向' + site.name + '咨询' + service + '。' + (site.reason || site.tech)
      : 'Start with ' + site.name + ' for ' + service + '. ' + (site.reason || site.tech)
  }
}

// A medically inapplicable scenario has no comparable foreign price.
// Remove that scenario, never reassign its amount to a different service.
function removeInvalidOption(report: GeneratedReport, lang: Language, subject: string) {
  const { budget: b, world: w } = report.aning
  const changedStage = beyondInitialStage(b, subject)
  if (!changedStage && !invalidAlternative(b.alternative, subject)) return
  const previous = b.alternative
  const zh = lang === 'zh'
  const next = changedStage
    ? changeOfStage(lang)
    : zh
      ? '请带上影像和病理，由专科团队先判断手术条件。若不能手术，需结合分期重新讨论治疗选择。'
      : 'Bring the imaging and pathology for a surgical assessment. If surgery is unsuitable, the team can discuss other options based on the stage.'
  b.alternative = ''
  b.alternativeCny = null
  b.alternativeNote = ''
  delete b.alternativeBasis
  delete b.alternativeDescription
  b.singlePlan = true
  delete b.planComparison
  const remove = new Set<number>()
  w.routes.forEach((r, i) => {
    if (
      i > 0 &&
      (r.method === previous ||
        invalidAlternative(r.method, subject) ||
        (changedStage && /化疗|放化疗|chemother|chemoradi/i.test(r.method)) ||
        (i === 1 && r.country === w.routes[0].country))
    )
      remove.add(i)
  })
  w.routes = w.routes.filter((_, i) => !remove.has(i))
  if (report.countries?.length === w.routes.length + remove.size)
    report.countries = report.countries.filter((_, i) => !remove.has(i))
  w.interpretation = (w.interpretation || []).filter(
    (s) => !s.includes(previous) && !/立体定向|SBRT|SABR|两种方案|both options/i.test(s),
  )
  if (changedStage) {
    w.interpretation = w.interpretation.filter((s) => !/化疗|放化疗|chemother|chemoradi/i.test(s))
    if (w.interpretation.length >= 3) w.interpretation.splice(1, 1)
  }
  if (!w.interpretation.includes(next)) w.interpretation.push(next)
  b.uncertainty = next
}

function alignDiscussedOptions(report: GeneratedReport, lang: Language, subject: string) {
  const { budget: b, team: t, world: w } = report.aning
  const site = caseFacts(subject).pancreaticSite
  const invalid = (s?: string) =>
    !!s && (conflictsWithLesionSite(s, site) || unsupportedLungOption(s, subject))
  const zh = lang === 'zh'
  const question = zh
    ? '应该先确认哪些条件再选择治疗？'
    : 'What should I clarify before deciding on treatment?'
  const answer = site
    ? zh
      ? '肝胆胰外科会看影像上的病灶位置、与周围血管的关系和有无转移，再结合身体状况判断能否切除。'
      : 'The pancreatic surgery team can assess the tumour location, nearby blood vessels, possible spread and your fitness for surgery before recommending an operation.'
    : zh
      ? '价格高低不能决定哪种治疗更适合你。请胸外科和肿瘤科结合影像及淋巴结情况，先判断能否手术，再讨论治疗顺序。'
      : 'Cost alone cannot determine which option suits you. Ask the thoracic surgeon and oncology team to review the scans and lymph nodes before deciding on surgery or the order of treatment.'
  const review = site
    ? zh
      ? '可以先请肝胆胰外科看已有影像，了解肿瘤与血管的关系会怎样影响手术范围和住院费用。'
      : 'Ask the pancreatic surgery team to review the scans you have and explain how nearby vessels affect the extent and cost of surgery.'
    : zh
      ? '先带好影像和病理资料，向胸外科确认淋巴结情况会怎样影响手术选择。'
      : 'Take the scans and pathology reports to ask how lymph node findings affect surgical options.'
  const fix = (q: string, a: string) => [invalid(q) ? question : q, answer] as [string, string]
  if (invalid(t.advancedAnswer) || invalid(t.advancedQuestion))
    [t.advancedQuestion, t.advancedAnswer] = fix(t.advancedQuestion, t.advancedAnswer)
  for (const pair of b.guide?.faq ?? [])
    if (invalid(pair[0]) || invalid(pair[1])) [pair[0], pair[1]] = fix(...pair)
  for (const pair of report.concerns ?? [])
    if (invalid(pair.concern) || invalid(pair.solution))
      [pair.concern, pair.solution] = fix(pair.concern, pair.solution)
  if (w.interpretation?.some(invalid))
    w.interpretation = [...new Set(w.interpretation.map((line) => (invalid(line) ? review : line)))]
  if (report.highlights?.some(invalid))
    report.highlights = [...new Set(report.highlights.map((line) => (invalid(line) ? review : line)))]
  for (const key of [
    'message',
    'uncertainty',
    'planComparison',
    'costAdvice',
    'next',
    'standardDescription',
    'alternativeDescription',
  ] as const) {
    const text = b[key]
    if (text && invalid(text))
      b[key] = text
        .split(/(?<=[。！？]|[.!?](?=\s|$))/u)
        .map((sentence) => (invalid(sentence) ? review : sentence))
        .join(zh ? '' : ' ')
  }
}

// Surgical findings inform the operation. A final postoperative pathology
// report informs later decisions, not the operation that already happened.
function alignSurgicalSequence(report: GeneratedReport, locale: Language, need: string) {
  const { budget: b, team: t } = report.aning
  if (!/手术|切除|保乳|\bwhipple\b|surgery|resection|ectomy/i.test(b.standard)) return
  const zh = locale === 'zh'
  const reversed =
    /(?:术后|切除后)(?:的)?(?:最终)?病理(?:结果|报告)?(?:会|将|可|可能)?(?:改变|决定|影响)(?:本次|此次)?(?:手术方式|术式|手术范围)|\b(?:final |post[- ]?operative )pathology(?: results?)? (?:can |will |may )?(?:determine|change) (?:the )?(?:type of (?:operation|surgery)|surgical approach)\b/i
  // Do not tell a patient that a test available only after an operation
  // decides whether that same operation can happen. Preserve the actual
  // specialist and the question asked when the two decisions were joined.
  if (b.message) {
    const intro = b.message.split(/(?<=[。！？]|[.!?](?=\s|$))|\n/u)[0]
    // Older introductions sometimes mix endocrine selection with surgery.
    if (/绝经|menopaus/i.test(intro) && !/内分泌|hormon|endocrine/i.test(intro)) {
      const lead = surgicalConsultation(need,caseFacts(need),locale)
      if (lead) b.message = lead + b.message.slice(intro.length)
    }
    const first =
      /能否手术|是否手术|手术方式|术式|可否切除|operability|whether (?:to operate|surgery is possible)|type of surgery/i
    const later = /化疗|放疗|用药|辅助治疗|靶向|TKI|radiation|adjuvant|chemotherapy|targeted therapy/i
    const merged =
      /术后病理(?:结果)?(?:判断|决定|确定)|术中(?:情况)?(?:判断|决定)|(?:based on|depend(?:s)? on|after reviewing).{0,40}(?:surgical findings|postoperative pathology)/i
    const sentences = b.message.split(/(?<=[。；！？]|[.!?](?=\s|$))/u)
    b.message = sentences
      .map((sentence, i) => {
        const before = sentences[i - 1] ?? ''
        const next = sentences[i + 1] ?? ''
        if (first.test(next) && merged.test(next) && later.test(next))
          return sentence.replace(/，再定术后(?:辅助)?(?:靶向|化疗|用药)方案。$/u, '。')
        if (!first.test(sentence) || !later.test(sentence) || !merged.test(sentence)) return sentence
        const introduced =
          first.test(before) || /手术条件|能否做|能不能做|assess.*(?:surgery|operation)/i.test(before)
        const step = introduced
          ? ''
          : zh
            ? '术前先评估能否手术。'
            : 'The first step is to assess whether surgery is possible. '
        if (/EGFR/i.test(sentence) && /靶向|TKI|targeted therapy/i.test(sentence))
          return (
            step +
            (zh
              ? '如果接受手术，肿瘤科会结合术后病理和 EGFR 检测结果，判断是否适合辅助靶向治疗。'
              : 'After surgery, the oncology team can review the pathology and EGFR results to assess whether adjuvant targeted treatment is appropriate. ')
          )
        const chemo = /化疗|chemotherapy/i.test(sentence)
        return (
          step +
          (zh
            ? '如果接受手术，再结合术后病理和恢复情况评估是否需要' + (chemo ? '化疗。' : '后续治疗。')
            : 'If surgery goes ahead, the pathology and your recovery will guide decisions about ' +
              (chemo ? 'chemotherapy. ' : 'further treatment. '))
        )
      })
      .join('')
  }
  // Check both directions of the relationship wherever the two decisions
  // are joined. A positive margin can lead to a later operation, but a
  // postoperative report cannot decide eligibility for the initial surgery.
  const beforeSurgery = /(?:保乳|切除|手术)(?:手术|术)?(?:能否|是否|可否)(?:实施|进行|可行|适合)|(?:能否|是否|可否|是否能|是否可以)(?:做|行|选择|接受|进行|实施)?(?:保乳|手术|切除|置换|移植)|(?:保乳|手术|切除)(?:可行性|适应证|条件)|(?:首次|本次|初次)(?:手术|术式|切除范围)|最终术式|whether (?:you (?:can|should) (?:have|undergo) |to (?:choose|have|perform) )?(?:surgery|breast conservation|lumpectomy|resection)|(?:surgical|operative) eligibility|choice of (?:surgery|operation)/i
  const finalResult = /术后(?:的)?(?:最终)?(?:病理|结果)|切除后(?:的)?病理|(?:术中)?切缘(?:和|及|与)(?:切除)?标本病理|(?:final|post[- ]?operative|post[- ]?surgical) (?:surgical )?pathology/i
  const backwards = (s:string) => {
    if (reversed.test(s)) return true
    if (!beforeSurgery.test(s) || !finalResult.test(s) ||
        /再次手术|二次手术|补充手术|追加手术|再次切除|切缘阳性后|further surgery|additional surgery|re[- ]?(?:operation|excision)/i.test(s)) return false
    // Two separate decisions in one sentence have an explicit change of
    // stage. A list such as "scans, margins and final pathology" does not.
    if (/(?:术前|术中).{0,55}[，,。；]\s*(?:再|并|而|然后|若|如需|如果)?(?:根据|结合|看|由)?术后.{0,36}(?:后续|追加|辅助|复查|用药|放疗|化疗|治疗安排)|before surgery.{0,80}(?:after surgery|then|later treatment|adjuvant)/i.test(s)) return false
    return /由|取决于|结合|决定|根据|影响|依据|depends? on|determines?|based on|will guide|informs?/i.test(s)
  }
  const conserving = /保乳|lumpectomy|breast[- ]conserv/i.test(b.standard)
  // A comparison can accidentally apply one operation's eligibility test
  // to both. Use the distinct clinical descriptions, keeping the cost contrast.
  if (!b.singlePlan && b.standardDescription && b.alternativeDescription &&
      b.standardDescription !== b.alternativeDescription && b.planComparison) {
    const shared = /^(?:(?:两种|两项|两个)(?:术式|手术|方案|选择)(?:都|均)?(?:仅|只)(?:在|适用)|both (?:options|operations|procedures|surgeries) (?:are (?:possible |suitable )?only|require)\b)/i
    const separate = b.planComparison.split(/(?<=[。；;]|[.!?](?=\s|$))\s*|(?<=二选一|选择其一)[，,]\s*/u)
    const conditions = b.standardDescription + ' ' + b.alternativeDescription
    const excluded = separate[0].match(/(?:无|没有|排除)([\p{Script=Han}]{1,10}禁忌)|no contraindications? to ([a-z -]+)/iu)
    const contradictory = excluded?.[1]
      ? ['有', '存在', '伴'].some(word => conditions.includes(word + excluded[1]))
      : excluded?.[2] && /(?:contraindicated|contraindications? (?:are present|exist)|cannot undergo)/i.test(conditions)
    if (contradictory && separate.length > 1 && shared.test(separate[0]) &&
        !/[¥￥$]|[万千百]?元|\b(?:USD|CNY|RMB)\b/i.test(separate[0]) &&
        /费用|收费|另计|另付|另收|住院|重建|放疗|cost|charge|admission|radiation|reconstruction/i.test(separate[1])) {
      b.planComparison = separate.slice(1).join(zh ? '' : ' ')
    }
  }
  const sequence = conserving
    ? zh ? '能否保乳要先结合术前影像、活检结果和病灶范围评估。术后再根据切缘、淋巴结和病理结果讨论后续治疗。'
      : 'The breast surgeon can assess breast conservation using your scans, biopsy and the extent of disease. Surgical margins, lymph node findings and final pathology guide later treatment.'
    : zh ? '术前检查帮助医生判断能否手术，术中所见可能调整手术范围。术后病理和恢复情况用于制定后续治疗与复查计划。'
      : 'The team assesses suitability before surgery and may adjust the extent of surgery during the operation. Final pathology and recovery guide further treatment and follow-up.'
  const reconcile = (text:string) => text.replace(/[^\n。！？；;.!?]+(?:[。！？；;.!?]|$)/gu,
    s=>backwards(s) ? s.slice(0,s.length-s.trimStart().length)+sequence : s)
  // Preserve distinct purposes. A sound eligibility statement can stand on
  // its own. The comparison explains sequence; reminders explain cost.
  const clinicalCondition = (text:string) => {
    const valid = text.split(/(?<=[。！？；;]|[.!?](?=\s|$))/u)
      .filter(s=>!backwards(s)).map(s=>s.trim()).filter(Boolean).join(zh?'':' ')
    return valid && /适用|可耐受|符合|可切除|eligib|suitable|resectable|fit for|if\b/i.test(valid)
      ? valid.replace(/[；;]$/,zh?'。':'.') : reconcile(text)
  }
  for(const field of ['standardDescription','alternativeDescription','planComparison','message','costAdvice'] as const) {
    const value=b[field]
    if (value && backwards(value))
      b[field] = field.endsWith('Description') ? clinicalCondition(value) : reconcile(value)
  }
  for(const list of [b.patientReminders,b.reminders,report.aning.world.interpretation])
    if(list) for(let i=0;i<list.length;i++) if(backwards(list[i])) {
      list[i]=list===report.aning.world.interpretation ? reconcile(list[i]) : zh
        ? '如果术中需要调整切除范围或住院时间延长，手术和住院费用会随之变化。'
        : 'Changes in the extent of surgery or a longer admission may change the hospital bill.'
    }
  for(const step of t.timeline || []) {
    if (!step.description || !b.medical.some(m=>m.cny)) continue
    step.description = step.description
      .replace(/([；，])费用按项目另计，(?=住院|行程|停留|时间)/gu,'$1')
      .replace(/([a-z])\.\s*Fees are charged separately by item\./giu,'$1.')
  }
  for(const pair of [...(b.guide?.faq || []), ...(b.guide?.family||[])])
    if(pair[1] && backwards(pair[1])) pair[1]=reconcile(pair[1])
  if (backwards(b.uncertainty || '')) {
    b.uncertainty = zh
      ? '术前评估和术中情况会影响手术范围和住院费用。术后再结合病理结果和恢复情况，决定后续治疗与复查安排。'
      : 'The surgical plan and cost depend on the assessment and findings during surgery. The final pathology and your recovery guide further treatment and follow-up.'
    if (backwards(report.disclaimer || '')) report.disclaimer = b.uncertainty
  }
  if (
    b.medical.some((m) => m.cny) &&
    /(?:本次|这里|本报告)(?:仅|只)(?:说明|介绍|列出).{0,24}(?:服务)?范围|\b(?:only (?:the )?scope of services|only describes? the scope)\b/i.test(
      t.quoteNote || '',
    )
  ) {
    t.quoteNote = zh
      ? '向医院核对手术住院预算时，可以问清哪些耗材已包含，以及延长住院按什么标准收费。'
      : 'When checking the surgical estimate, ask which supplies it includes and how extra days in hospital are charged.'
  }
}

function stageAdvice(a: Data, lang: Language, subject: string) {
  const { budget: b, team: t } = a
  const zh = lang === 'zh'
  if (stageOneNpc(subject)) {
    // NCI Nasopharyngeal Carcinoma Treatment PDQ, treatment of stage I.
    const note = zh
      ? '如果复核仍为Ⅰ期，通常以放疗为主，化疗不作为常规加项。分期改变时再评估是否需要联合治疗。'
      : 'If stage I is confirmed, radiation is usually the main treatment. Chemotherapy is not routine at this stage. A change in stage calls for a new discussion.'
    b.uncertainty = note
    restrictStageAdditions(b, lang, subject)
    // A conditional list of possible additions can read like a routine order.
    // Keep staging tests visible, without suggesting chemo for stage I.
    if (b.message)
      b.message = b.message.replace(/[^。！？.!?\n]+[。.!?]?/gu, (sentence) => {
        if (
          !/(?:化疗|chemotherapy)/i.test(sentence) ||
          !/(?:加项|加做|可能(?:需要|增加)|视情况增加|optional|add[- ]?ons?|may (?:be added|include|need))/i.test(
            sentence,
          ) ||
          /分期(?:变化|改变|上调)|不含|未计入|不作为|不是常规|not routine|if (?:the )?stage changes|excludes?/i.test(
            sentence,
          )
        )
          return sentence
        const others = sentence.replace(
          /(?:同步|联合)?化疗[、，]|[、，或](?:同步|联合)?化疗|(?:concurrent )?chemotherapy,\s*|,\s*(?:or )?(?:concurrent )?chemotherapy\b/gi,
          '',
        )
        if (
          others !== sentence &&
          !/(?:化疗|chemotherapy)/i.test(others) &&
          /PET|住院|MRI|检查|hospital|admission|scan|tests?/i.test(others)
        )
          return others
        return zh
          ? '如果复核后分期有变，再讨论是否需要联合化疗。'
          : 'If staging changes after review, ask whether chemotherapy should be considered. '
      })
    if (/质子|proton/i.test(b.alternative))
      b.planComparison = zh
        ? '可请放疗科比较两种计划对肿瘤的覆盖和对周围器官的照射剂量，再判断选择质子治疗有无额外获益。'
        : 'Ask the radiation oncologist to compare tumour coverage and doses to nearby organs before considering any extra benefit of protons.'
    for (const r of t.roles || [])
      if (/化疗评估|chemotherapy assessment/i.test(r.title)) {
        r.title = zh ? '分期复核' : 'Staging review'
        r.description = note
      }
    const faq = b.guide?.faq
    if (faq?.length && !faq.some(([q]) => prognosisQuestion.test(q))) {
      const question: [string, string] = zh
        ? [
            '早期治疗的目标和预后如何？',
            'Ⅰ期鼻咽癌通常以治愈为目标。病理、影像分期和治疗后的复查结果有助于医生判断个人预后。',
          ]
        : [
            'What is the goal of treatment for early disease?',
            'Treatment for stage I nasopharyngeal cancer generally aims for cure. Pathology, scans and response to treatment help your team assess your individual outlook.',
          ]
      const i = faq.findIndex(([q]) => /语言|翻译|中文沟通|interpreter|language|communicat/i.test(q))
      if (i >= 0) faq[i] = question
      else if (faq.length < 7) faq.push(question)
      else if (!b.message.includes(question[1])) b.message += ' ' + question[1]
    }
  }
  if (
    lung.test(subject) &&
    /EGFR|基因|gene|mutation/i.test(b.uncertainty) &&
    /靶向.{0,15}(?:直接手术|优先|先于手术)|targeted.{0,26}(?:before|instead of) surgery/i.test(b.uncertainty)
  ) {
    b.uncertainty = zh
      ? '是否适合手术，需要先看影像分期、可切除性和心肺功能。单凭基因结果无法决定先用药还是先手术。'
      : 'Surgery depends on staging, resectability and heart and lung function. A gene result alone cannot determine treatment order.'
  }
  // Genotyping alone does not establish resectability or whether a
  // consolidation regimen is appropriate. NCI NSCLC PDQ, PMID 39260522.
  const plan = [b.disease, b.standard].join(' ').normalize('NFKC')
  if (
    lung.test(plan) &&
    /ALK(?:融合|重排)?阳性|ALK[- ]positive|ALK(?: gene)? (?:fusion|rearrangement)/i.test(plan) &&
    /III[ABC]?期|三期|stage (?:III|3)[ABC]?\b/i.test(plan) &&
    !/ALK阴性|ALK[- ]negative|IV[AB]?期|stage IV|术后|post[- ]?operative/i.test(plan) &&
    /靶向|targeted|ALK inhibitor/i.test(b.standard)
  ) {
    const review = zh
      ? '先请胸外科、肿瘤内科和放疗科结合影像及淋巴结情况判断能否手术，再讨论用药时机。'
      : 'Ask the thoracic surgeon, medical oncologist and radiation oncologist to review the scans and lymph nodes to assess operability before deciding when to use medication.'
    const scope = zh
      ? '表中的靶向药费只适用于专科确认用药后的相应时段。'
      : 'The drug budget applies only to the period shown and only if the team recommends targeted therapy.'
    b.standardDescription = review + scope
    b.uncertainty = zh
      ? 'ALK 阳性有助于选择药物，单凭这一结果无法确定是否先用靶向药。'
      : 'An ALK result can guide drug choice. It does not determine whether targeted therapy should come first.'
    if (/免疫|immunotherap|durvalumab/i.test(b.alternative)) {
      b.message = review + scope
      b.alternativeDescription = zh
        ? '若不能手术，可请团队评估放化疗。对 ALK 阳性患者，放化疗后是否加用免疫治疗需要单独权衡获益和风险。'
        : 'If surgery is unsuitable, discuss chemoradiation. With ALK-positive disease, the benefits and risks of adding immunotherapy afterwards need a separate review.'
      b.planComparison = zh
        ? '两种选择涉及不同治疗阶段。能否手术、治疗目标及身体状况都会影响方案选择。'
        : 'These options involve different phases of care. The choice depends on operability, the goal of treatment and overall health.'
    }
  }
  if (isNextPhase(b.standard, b.alternative)) {
    b.planComparison = zh
      ? '先评估能否手术。术后再结合病理结果和恢复情况，决定是否需要' +
        b.alternative.replace(/^术后/, '') +
        '。'
      : 'If surgery goes ahead, the team can advise on ' +
        b.alternative.replace(/^postoperative /i, '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) +
        ' after reviewing the final pathology and your recovery.'
    b.followingStage = true
  }
}

// An item without a price is not part of a subtotal. Keep the clinical
// sequence, any other exclusions, and the estimate for the priced services.
// Run on saved reports too, after the final set of billed items is known.
function alignSubtotal(b: Budget, lang: Language) {
  const excluded = b.medical.filter((row) => !row.cny).map((row) => row.item)
  if (!excluded.length || excluded.length === b.medical.length) return
  const zh = lang === 'zh'
  const names = (list: string[]) =>
    zh
      ? list.join('、')
      : new Intl.ListFormat('en', { type: 'conjunction' }).format(
          list.map((item) => item.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())),
        )
  const items = names(excluded)
  const summary = zh ? '医疗费小计不含' + items + '。' : 'The medical subtotal excludes ' + items + '.'
  if(excluded.some(s=>/影像|扫描|MRI|磁共振|PET[- ]?CT|imaging|scan/i.test(s))){
    b.costAdvice=zh?'先带上已有影像。确认需要补查的部位和检查方式后，我们可以帮你核对扫描费和造影剂费。':
      'Bring your existing scans. Once the specialist identifies the imaging needed, we can check the scan and contrast fees.'
  }
  if (
    excluded.some((line) =>
      /化疗药物|免疫治疗药物|靶向药|内分泌(?:治疗)?(?:起始)?(?:用药|药)|chemotherapy drug|(?:immunotherapy|endocrine|hormone|targeted) (?:medication|drug)/i.test(line),
    )
  ) {
    b.costAdvice = zh
      ? summary + '请专科确认用药方案、每次用量和预计次数，再核对药费、给药和复查分别要多少钱。'
      : summary +
        ' Ask about the medicines, dose and number of cycles, then check what administration and follow-up would cost.'
    if (
      b.planComparison &&
      /全程预算|全部治疗费用|complete treatment budget|entire treatment cost/i.test(b.planComparison)
    ) {
      b.planComparison = zh
        ? '如果还在比较治疗选择，可以先做专科评估。' + summary + '确定用药后再安排治疗预算。'
        : 'A specialist assessment can help compare options before committing to treatment. ' + summary
    }
  }
  const bundled = b.medical.filter((row) => !row.cny && row.billing === 'bundlable')
  if (bundled.length) {
    const billed = names(b.medical.filter((row) => row.cny).map((row) => row.item))
    const pending = names(bundled.map((row) => row.item))
    const scope = zh
      ? '本次小计只含' + billed + '。请先确认' + pending + '是否已含在内，另收时再了解费用。'
      : 'The subtotal covers only ' +
        billed +
        '. Ask whether the fee includes ' +
        pending +
        ' and what a separate charge would cost.'
    const other = b.standardNote?.match(zh ? /(?:不含|未计入|不包括)[^。]+/g : /\b(?:It )?excludes [^.]+/gi)
    b.standardNote = scope
    for (const phrase of other || [])
      if (!excluded.some((item) => phrase.includes(item))) {
        const note = zh ? phrase : phrase.replace(/^excludes /i, 'It excludes ')
        b.standardNote += (zh ? '' : ' ') + note + (zh ? '。' : '.')
      }
  }
  const coverage =
    /(?:本次|这份|本项|当前|本)?(?:预算|估算|小计|总额|费用|本次)(?:是|中)?(?:只)?(?:按|包括|包含|含|覆盖|涵盖|计入)|按.{0,46}(?:完成|疗程|自费).{0,36}(?:估算|计算|列出)|(?:budget|estimate|subtotal|costs?|price|total)\s+(?:is for|includes?|covers?|assumes?|allows? for|is based on)/i
  const exclusion =
    /不含|未含|不包括|未计入|不计入|除外|另计|另算|exclud|not included|does not include|separately/i
  const split = (text: string) => text.split(/(?<=[。！？；;]|\.(?=\s|$|[A-Z]))\s*/u).filter(Boolean)
  const reconcile = (text: string) => {
    if (!text) return text
    let changed = false
    const parts = split(text).map((part) => {
      if (!coverage.test(part)) return part
      if (exclusion.test(part) && excluded.every((item) => part.slice(part.search(exclusion)).includes(item)))
        return part
      const other = part.match(
        /(?:[，,]\s*)((?:不含|不包括|未计入|另计|除外|excluding|except for|not including).*)/i,
      )?.[1]
      changed = true
      if (other && !excluded.some((name) => other.includes(name))) {
        const detail = other.replace(/^(?:excluding|except for|not including)\s+/i, 'It also excludes ')
        return summary + (zh ? '也' : ' ') + detail
      }
      return summary
    })
    return changed ? [...new Set(parts)].join(zh ? '' : ' ').replace(/；(?=医疗费小计)/g, '。') : text
  }
  if (b.standardDescription) b.standardDescription = reconcile(b.standardDescription)
  for (const notes of [b.reminders, b.patientReminders]) if (notes?.length) notes[0] = reconcile(notes[0])
  if (b.message && expenseRanking.test(b.message)) {
    b.message = b.message
      .split('\n')
      .map((line) =>
        split(line)
          .map((part) => (expenseRanking.test(part) ? summary : part))
          .filter((v, i, a) => v !== summary || a.indexOf(v) === i)
          .join(zh ? '' : ' '),
      )
      .join('\n')
  }
}

export function alignPriceAvailability(t: Data['team'], locale: Language) {
  const zh = locale === 'zh'
  for (const key of ['costFactors', 'quoteNote'] as const) {
    if (!priceUnavailable.test(t[key] || '')) continue
    const valid = (t[key] || '')
      .split(/[。；;]|\. +/)
      .filter((s) => s && !priceUnavailable.test(s))
      .join(zh ? '。' : '. ')
    t[key] = valid
      ? valid + (zh ? '。' : '.')
      : zh
        ? '费用按本次自费项目估算，实际金额取决于最终的诊疗安排。'
        : 'The estimate covers the listed self-pay services. Final costs depend on your care plan.'
  }
}

export function reconcileDecision(report: GeneratedReport, locale: string, request = '') {
  if (locale !== 'zh' && locale !== 'en') return
  const a = report.aning
  const { budget: b, team: t } = a
  const zh = locale === 'zh'
  const subject = [b.disease, request || report.need].join(' ')
  if (!b.standard || !b.medical?.length || !t?.hospitals || !a.world?.routes?.length) return
  // Computed fields are never trusted from a previous generation.
  delete b.followingStage
  delete b.firstMonthIncluded
  alignSpecialties(a, locale)
  removeInvalidOption(report, locale, subject)
  const broadTitle = alignVisitInclusions(b, locale)
  if (broadTitle) {
    const w = a.world
    w.routes.forEach((route, i) => {
      if (route.method !== broadTitle || i === 0) return
      // Foreign routes may echo the shared title. An independently priced
      // overseas service keeps its own scope, currency and source.
      if (route.country !== w.routes[0]?.country) {
        if (!route.local && !route.usd) route.method = b.alternative
        return
      }
      route.method = b.alternative
      route.tech = b.alternativeDescription || route.tech
      const card = report.countries?.length === w.routes.length ? report.countries[i] : undefined
      if (card) card.tech = route.tech
      if (!b.alternativeCny) {
        route.local = route.usd = null
        route.priceComparable = false
        if (card) card.fee = ''
      }
    })
    w.interpretation = w.interpretation?.map(s => s.replaceAll(broadTitle, b.alternative)) || []
  }
  alignDiscussedOptions(report, locale, subject)
  alignSurgicalSequence(report, locale, request || report.need || '')
  stageAdvice(a, locale, subject)
  alignEpisodeAdvice(report, locale, request || report.need || '')
  alignFractionTiming(a, locale, request || report.need || '')
  alignUnquotedOption(a, locale)
  const medical = b.medical.filter((r) => r.cny)
  if (!medical.length) return
  alignPriceAvailability(t, locale)
  for (const row of medical)
    if (row.billing === 'bundlable' && b.medical.length > 1) {
      row.note = row.note
        .replace(/[,，。；]?可能并入(?:手术)?打包(?:，需向院方确认)?[。]?/g, '。本次按单独收费估算。')
        .replace(
          /\bmay be bundled (?:with|into) (?:the )?(?:surgery|operation|package)\b/gi,
          'estimated separately here',
        )
    }
  const supplies = medical.map((row) => medicationMonths(row.item, row.note)).filter((n): n is number => !!n)
  const firstMonth = supplies.length > 0 && supplies.every((n) => n === 1)
  if (firstMonth) {
    // A stated month in the medicine row overrides an ambiguous cycle
    // label. Longer-term treatment is neither free nor already paid for.
    const continuing =
      /\b(?:long[- ]term|(?:one|two|three|four|five|\d+)[- ]year) (?:endocrine |targeted )?(?:medication|drug) costs?\b/i
    for (const row of medical) {
      if (medicationMonths(row.item, row.note) !== 1) continue
      if (zh && /(?:按|含|约)?(?:一|1)个月药量/.test(row.note)) {
        row.item = row.item.replace(/(?:一个|1个)周期$/, '一个月用量')
        if (row.chartLabel) row.chartLabel = row.chartLabel.replace(/(?:一个|1个)周期$/, '一个月用量')
      }
      row.note = (row.note || '')
        .replace(/(?:[一二三四五六七八九十\d]+年|长期)(?:总)?药费另算/g, '后续用药费用另计')
        .replace(
          /(?:five[- ]year|long[- ]term) medication costs? (?:are |is )?(?:extra|separate)/gi,
          'later refills cost extra',
        )
    }
    for (const notes of [b.reminders, b.patientReminders]) {
      if (!notes) continue
      for (let i = 0; i < notes.length; i++) {
        if (zh)
          notes[i] = notes[i].replace(
            /(?:不含|未计入|不包括)(?:[一二三四五六七八九十\d]+年|长期)(内分泌|靶向|治疗)?药费/g,
            '已含首月$1药费，后续用药另计',
          )
        else if (continuing.test(notes[i]))
          notes[i] = notes[i].replace(
            /(?:excludes?|does not include) (?:long[- ]term|(?:one|two|three|four|five|\d+)[- ]year) ((?:endocrine |targeted )?(?:medication|drug)) costs?/i,
            'includes the first month of $1 only',
          )
      }
    }
    b.standardNote = (b.standardNote || '')
      .replace(/(?:内分泌|靶向|治疗)?药(?:费|物)?按周期另算/g, '已含首月药费，后续用药另计')
      .replace(
        /medication (?:is )?billed separately per cycle/gi,
        'the first month of medication is included and later months are separate',
      )
  }
  if (supplies.length && b.schedule && /评估|初诊|assessment|consultation/i.test(b.standard)) {
    delete b.schedule.reviewOnly
    if (firstMonth) b.firstMonthIncluded = true
    else if (b.guide && new Set(supplies).size === 1)
      b.guide.captions[0] = zh
        ? '含评估和' + supplies[0] + '个月药费，后续用药另计'
        : 'Includes assessment and ' + supplies[0] + ' months of medication. Further treatment is separate.'
  }
  if (b.schedule?.planningOnly) {
    const scope = zh
      ? '本次包括专科评估与放疗定位计划，未计入后续照射费用。'
      : 'This estimate includes assessment and radiation planning. It excludes treatment delivery.'
    if (b.guide) b.guide.captions[0] = scope
  }
  const duration = b.schedule?.reference
  if (duration?.series && !duration.staged && !duration.healing && duration.unit === 'week') {
    const range = [...new Set(duration.range)].join('–')
    const stay = zh
      ? '若全程在华治疗，治疗本身约需' + range + '周。订票前还要和医院确认初诊、治疗准备和返程前复查的日期。'
      : 'If the entire course takes place in China, allow about ' +
        range +
        ' weeks for treatment itself. Also plan for assessment, preparation and a review before leaving.'
    t.duration = stay
    if (report.plan) report.plan.duration = stay
    const timing = b.guide?.faq?.find(([q]) =>
      /需要预留多久|停留多久|how long.{0,32}(?:stay|in china)/i.test(q),
    )
    if (timing) timing[1] = stay
  }
  // Adjuvant eligibility depends on the resection and postoperative findings.
  // Do not use a PD-L1 percentage as an EGFR indication. NCI NSCLC PDQ,
  // stages IB–IIIA, adjuvant targeted therapy for resected EGFR-mutated NSCLC.
  if (
    lungSurgicalVisit(b.disease, b.standard) &&
    !b.schedule?.reviewOnly &&
    !b.schedule?.planningOnly &&
    /术后.{0,12}靶向|adjuvant targeted|targeted (?:treatment|therapy) after/i.test(request) &&
    !/小细胞肺癌(?!.*非小细胞)|(?<!non[- ])\bsmall cell lung|不考虑.{0,10}靶向|拒绝.{0,10}靶向|decline.{0,10}targeted/i.test(
      request.replace(/非小细胞肺癌/g, '肺癌'),
    )
  ) {
    const facts = caseFacts(request)
    if (
      !facts.conflictingHistory &&
      facts.reported.includes('lung_cancer') &&
      facts.requested.includes('targeted') &&
      facts.distantMetastases === 'denied' &&
      facts.stage.length === 1 &&
      /^(?:IB|II[AB]?|IIIA)$/.test(facts.stage[0]) &&
      facts.markers.some((r) => /EGFR\s*(?:L858R|19外显子缺失|exon 19 del)/i.test(r))
    ) {
      const pair = b.guide?.faq?.[4]
      if (pair) {
        pair[0] = zh ? '手术后是否适合用靶向药？' : 'Could targeted therapy be an option after surgery?'
        pair[1] = zh
          ? '如果肿瘤能完整切除，肿瘤科会结合术后病理分期、淋巴结情况和 EGFR 检测结果，讨论是否适合辅助靶向治疗，以及是否需要化疗和如何安排先后顺序。'
          : 'If the tumour is completely removed, your oncologist can review the final stage, lymph nodes and EGFR result to discuss targeted therapy, whether chemotherapy is needed and how to sequence them.'
      }
      if (
        !b.medical.some((m) => /靶向|奥希替尼|targeted|osimertinib/i.test(m.item)) &&
        !(b.alternativeCny && /靶向|奥希替尼|targeted|osimertinib/i.test(b.alternative)) &&
        !/已含[^。；]{0,16}靶向|includes? (?:adjuvant )?targeted/i.test(b.standardNote)
      ) {
        const costs = b.guide?.faq?.[2]
        if (costs && costs !== pair) {
          costs[0] = zh
            ? '如果术后需要靶向治疗，费用怎么算？'
            : 'What should I budget for if targeted therapy is recommended?'
          costs[1] = zh
            ? '手术预算未计入术后靶向药费。确定药物和剂量后，可以请药房按每月用量列出自费药费，再向肿瘤科确认预计疗程和复查费用。我们可协助核对回国后如何续药。'
            : 'The surgery estimate excludes targeted therapy. Once the medicine and dose are known, ask the pharmacy for the monthly self-pay cost and your oncologist about duration and monitoring. We can help check how to continue treatment at home.'
        }
      }
    }
  }
  if (
    /whipple|pancreat(?:ic)?oduodenectomy|胰十二指肠切除/i.test(b.standard) &&
    !b.schedule?.reviewOnly &&
    !b.schedule?.planningOnly
  ) {
    if (
      /(?:术后|辅助).{0,12}化疗|(?:after|adjuvant|later|subsequent|postoperative).{0,18}chemotherapy|chemotherapy.{0,14}after/i.test(
        request,
      ) &&
      !b.followingStage &&
      !b.medical.some((row) => /化疗|chemotherapy/i.test(row.item))
    ) {
      const question = b.guide?.faq?.find(([q]) =>
        /费用增加|额外|另收|多花|cost extra|additional cost/i.test(q),
      )
      if (question) {
        question[0] = zh
          ? '术后化疗还需要准备哪些费用？'
          : 'What should I budget for if chemotherapy is advised after surgery?'
        question[1] = zh
          ? '手术住院预算未包含术后化疗。拿到术后病理后，可请肿瘤科列明每周期药物、给药和复查费用，以及预计周期数。我们可以协助核对哪些疗程可在回国后完成。'
          : 'The surgical estimate excludes chemotherapy. After pathology review, ask the oncologist for a cost per cycle covering drugs, administration and tests, and the expected number of cycles. We can help clarify which visits could take place at home.'
      }
    }
  }
  alignSubtotal(b, locale)
}
