import { oralCancer, oropharyngealCancer } from './pricing/serviceTopics.js'
import { joinSpreadLists, spreadConflict, spreadFindings, type Spread } from './metastaticSites.js'

// These are assertions in the intake, never conclusions from generated text.
// Keep clause polarity and time separate. No names, addresses or document text
// belong in the structured representation, in logs or in reusable knowledge.
const conditions = {
  pancreatic_cancer:
    /胰(?:腺|头|体尾)(?:导管)?(?:腺癌|癌)|\b(?:pancreatic (?:ductal |head )?(?:cancer|adenocarcinoma|carcinoma)|PDAC|cancer of the (?:head of the )?pancreas)\b/i,
  nasopharyngeal_cancer:
    /鼻咽(?:部)?(?:非角化(?:性|型)?|鳞状细胞|低分化)?(?:鳞癌|癌)|\bnasopharyngeal (?:cancer|carcinoma)|\bNPC\b/i,
  lung_cancer:
    /肺(?:腺癌|鳞癌|癌|鳞状细胞癌)|\b(?:NSCLC|SCLC|lung (?:adenocarcinoma|carcinoma|cancer)|adenocarcinoma of the lung)\b/i,
  breast_cancer:
    /乳(?:腺|房)?(?:浸润性|侵袭性)?(?:导管|小叶)?癌|乳(?:房|腺|[.0-9cm])[^。;\n]{0,52}(?:浸润性|侵袭性)(?:导管|小叶)癌|\bbreast (?:cancer|carcinoma|adenocarcinoma)\b/i,
  liver_cancer: /肝(?:细胞)?癌|\b(?:hepatocellular carcinoma|liver cancer|HCC)\b/i,
  lymphoma: /淋巴瘤|\b(?:DLBCL|PMBCL|lymphoma)\b/i,
  thyroid_cancer: /甲状腺(?:乳头状|滤泡性|髓样|未分化)?癌|\bthyroid (?:cancer|carcinoma)\b/i,
  glioma: /胶质(?:母细胞)?瘤|\b(?:glioma|glioblastoma)\b/i,
  meningioma: /脑膜瘤|\bmeningioma\b/i,
  myeloma: /多发性骨髓瘤|\bmultiple myeloma\b/i,
  prostate: /前列腺(?:腺)?癌|\bprostate (?:adenocarcinoma|cancer)\b/i,
  cervix: /宫颈(?:鳞|腺)?癌|\bcervical (?:carcinoma|cancer)\b/i,
  colorectal_cancer: /结直肠(?:腺)?癌|\bcolorectal (?:cancer|adenocarcinoma)\b/i,
  rectum: /(?<!结)直肠(?:腺)?癌|\brectal (?:cancer|adenocarcinoma)\b/i,
  oesophagus: /食管(?:鳞|腺)?癌|\b(?:oe|e)sophageal (?:cancer|carcinoma)\b/i,
  chordoma: /脊索瘤|\bchordoma\b/i,
  chondrosarcoma: /软骨肉瘤|\bchondrosarcoma\b/i,
  oral_cancer: oralCancer,
  oropharynx: oropharyngealCancer,
  b_all:
    /B(?:细胞|系)?急性淋巴细胞白血病|急性B(?:淋巴细胞|细胞)白血病|\b(?:B-ALL|B[- ]cell acute lymphoblastic leuka?emia)\b/i,
  end_stage_hip_oa:
    /终末期髋(?:关节)?骨关节炎|\bend[- ]stage (?:hip osteoarthritis|osteoarthritis of the hip)\b/i,
  hip_dysplasia: /髋关节发育不良|\b(?:hip dysplasia|developmental dysplasia of the hip)\b/i,
  traumatic_arthritis: /创伤性关节炎|\bpost[- ]traumatic arthritis\b/i,
  cervical_spondylosis: /颈椎病|\bcervical spondylosis\b/i,
  lumbar_spondylolisthesis: /腰椎滑脱|\blumbar spondylolisthesis\b/i,
  spine_degeneration: /脊柱退变|\b(?:spinal degeneration|degenerative spine disease)\b/i,
  knee_osteoarthritis: /膝(?:关节)?骨关节炎|\bknee osteoarthritis\b/i,
  rheumatoid_arthritis: /类风湿(?:性)?关节炎|\brheumatoid arthritis\b/i,
  femoral_head_necrosis: /股骨头坏死|\b(?:osteonecrosis|avascular necrosis) of (?:the )?femoral head\b/i,
  spinal_stenosis: /椎管狭窄|\bspinal stenosis\b/i,
  disc_herniation: /腰椎间盘突出|\blumbar disc herniation\b/i,
  diabetes: /糖尿病|\bdiabet(?:es|ic)\b/i,
  hypertension: /高血压|\b(?:hypertension|high blood pressure)\b/i,
} as const
// The intake and the fee request must recognise the same named procedures,
// including questions that never use the generic words "surgery" or "手术".
export const surgicalProcedure =
  /手术|开刀|换(?:一个|一侧|双侧|单侧|[左右]侧?)?(?:膝盖|膝关节|髋关节)|保乳|(?:叶|段|根治|肿瘤|肿物|肿块|胰十二指肠|乳房|乳腺|甲状腺|前列腺|肺|全胃|胃|肝|结肠|直肠|胆囊|子宫|卵巢|肾|膀胱)切除|切除术|(?:髋|膝|关节)置换|\b(?:surgery|surgical resection|operation|resection|[a-z]+ectomy|whipple|arthroplasty|breast[- ]conservation|(?:knee|hip) replacement)\b/i
const treatments = {
  surgery: surgicalProcedure,
  transplant: /移植|\btransplant(?:ation)?\b/i,
  cellular: /细胞治疗|CAR[- ]?T(?![a-z])|\bcell therapy\b/i,
  implant: /种植牙|牙齿种植|\bdental implant(?:s|ation)?\b/i,
  chemotherapy: /化疗|化学治疗|\b(?:chemo(?:therapy)?|R[-‐‑ ]?CHOP)\b/i,
  radiation: /放疗|放射治疗|\b(?:IMRT|RT|SBRT|SABR|radiation|radiotherapy)\b/i,
  endocrine: /内分泌(?:治疗|用药)|\b(?:endocrine|hormon(?:e|al)) (?:therapy|treatment)\b/i,
  targeted: /靶向(?:治疗|用药|药)|\btargeted (?:therapy|treatment)\b/i,
  immune: /免疫治疗|\bimmunotherapy\b/i,
} as const
type Condition = keyof typeof conditions | 'metastases'
type Treatment = keyof typeof treatments
const family =
  /家族(?:史|病史|中?有)|家人有|(?:母亲|父亲|爸爸|妈妈|家属|祖母|祖父|姐姐|哥哥|妹妹|弟弟)(?:曾|患|有|确诊|被诊断)|\b(?:family history of|(?:mother|father|brother|sister|grandmother|grandfather) (?:had|has|was diagnosed))\b/i
const denied =
  /(?:否认|从未|没(?:有)?(?:做过?|动过?|接受过?|进行过?|用过|开过刀)|并非|不是|未(?:曾|经|见|患|发现|接受|做过?|行|治疗|用药|手术|化疗|放疗)|排除了|已(?:经)?排除|没有|不伴|无(?!痛|创|法|症状|需|关|效|菌|明显不适))|\b(?:no|without|denies|negative for|never|has not|have not|not yet|not treated|hasn.t|haven.t|ruled out)\b/i
const ask =
  /(?:希望|想|咨询|打算|能否|是否|计划|拟(?:行|接受|做|来华|来中国)|准备(?:来华|来中国)|(?<!不|未|暂不)考虑(?:来华|来中国|手术|做|接受|行)|请问|建议行|评估能否|需要咨询)|\b(?:wish|want|ask|considering|seeking|plan(?:ned|ning)?|could|would|can I|can we|interested|advised|recommended|wants|wishes|plans|hopes?|consider)\b/i
// Refusing or excluding a service says nothing about having received it
// previously. Do not treat the verb "want" in a refusal as consent.
export const declinedTreatment =
  /拒绝|不考虑|不(?:安排|准备|做|动|开|实施|进行|计划)(?:任何|接受|做|动|开|接受任何)?(?:住院|开刀|刀|手术|治疗|化疗|放疗|移植|切除|置换|种植)|\b(?:not ready (?:for|to (?:have|undergo))|hold off on|postpone|defer) (?:an? |the )?(?:surgery|treatment|operation|therapy|procedure)\b|不接受|不希望|不打算|不想|不(?:宜|能|适合)手术|\b(?:declin(?:e[sd]?|ing)|(?:do(?:es)? not|do(?:es)?n['’]t|would not|wouldn['’]t) (?:want|like|wish|plan)|not (?:considering|eligible for|interested in|planning))\b/i
const previous =
  /(?:已(?:经)?(?:做|接受|完成|行|切除|用过|手术|放疗|化疗)|既往(?:曾|有|行|接受|做)|做过|术后(?:至今|已|\d)|曾接受|曾经(?:行|接受|做过)|曾行|曾做|已进行|既往做过)|\b(?:had|underwent|received|completed|prior|previous|previously|status post|history of|(?:was|were) (?:performed|completed)|(?:months?|years?) ago)\b/i
const uncertain =
  /(?:疑似|怀疑|可能为|尚未确诊|待排|排查|(?:不能|无法|未能|尚未|拟|需|为|要|能否|可否)(?:完全)?排除|(?<!已)(?<!已经)排除(?!了))|\b(?:possible|suspected|rule out|unconfirmed|(?:cannot|can.t|could not|unable to) (?:yet )?(?:exclude|rule out)|(?:cannot|could not|can.t|has not) (?:yet )?(?:be|been) (?:ruled out|excluded))\b/i
const stage =
  /(?:\bstage\s*|分期(?:为)?\s*)(IV|III|II|I|[0-4])([ABC]?[123]?)(?![A-Z0-9])|(?<![A-Z0-9])([一二三四]|IV|III|II|I|[0-4])([ABC]?[123]?)\s*期(?!间)/gi
const roman: Record<string, string> = {
  '1': 'I',
  '2': 'II',
  '3': 'III',
  '4': 'IV',
  一: 'I',
  二: 'II',
  三: 'III',
  四: 'IV',
}
const markersIn = (sentence: string) => {
  // In "HER2-negative" a hyphen is punctuation. A standalone '-' is a result.
  const text = sentence.replace(
    /(?<![A-Z])(ER|PR)\s*[/、]\s*(PR|ER)\s*([- ]?(?:positive|negative)|阳性|阴性|[+-])/gi,
    '$1$3 $2$3',
  )
  return [
    ...text.matchAll(
      /(?<![a-z])(?:HER-?2\s*(?:IHC|免疫组化)?\s*[:：]?\s*[0-3]\s*\+|(?:ALK|EGFR|HER-?2|ER|PR|P16|PD-L1|KRAS|BRAF|Ki-?67|ECOG)(?![a-z])\s*(?:融合|重排|突变|TPS)?\s*[:：]?\s*(?:阳性|阴性|[-‐‑ ]?(?:positive|negative)\b|[+-](?![a-z0-9])|\d{1,3}(?:\.\d+)?\s*%|[A-Z]\d{2,4}[A-Z]|\d{1,2}外显子缺失|exon \d{1,2} del(?:etion)?|[0-5]\b))/gi,
    ),
  ].map((m) => m[0].trim())
}
const tnmPattern = /(?:[cyp]{0,2}T(?:[0-4x][a-d]?|is))\s*N[0-3x][a-c]?\s*M[01x](?:[a-c][12]?)?/gi
const tnmKey = (value: string) => value.replace(/\s+/g, '').toUpperCase()

// Some complete clinical identifiers span more than one number. Compare
// both endpoints in order, never authorise either number in isolation.
// This is a temporary copy for the numeric check, not a rewrite of a finding.
const level=/(?<![a-z0-9])([CTLS])(\d{1,2})\s*[-‐‑–—/]\s*([CTLS]?)(\d{1,2})(?![a-z0-9%％]|\.\d)/gi
const gleason=/(?<![a-z0-9])(?:gleason(?:\s*(?:score|pattern|评分|分级))?|格[里利]森(?:评分|分级)?)\s*[:：]?\s*([1-5])\s*\+\s*([1-5])(?![a-z0-9%％]|\.\d)/gi
export function withoutReportedPairs(text:string,intake:string){
  if(!/\d/.test(text))return text
  const source=intake.normalize('NFKC')
  let checked=text.normalize('NFKC')
  for(const pattern of [level,gleason]){
    const key=(parts:string[])=>pattern===level
      ? (parts[0]+parts[1]+'/'+(parts[2]||parts[0])+parts[3]).toUpperCase()
      : parts[0]+'+'+parts[1]
    if(!checked.match(pattern))continue
    const seen=new Set([...source.matchAll(pattern)].map(m=>key(m.slice(1))))
    checked=checked.replace(pattern,(_match,...args)=>{
      const before=checked.slice(0,args.at(-2))
      const amount=/(?:[¥￥$€£]|CNY|RMB|USD|费用|价格|剂量|dosage|cost|price)\s*[:：]?\s*$/i.test(before)
      // An unmatched pair must not subsequently pass as two standalone
      // identifiers just because both were mentioned elsewhere.
      return !amount&&seen.has(key(args))?' ':' 0 '
    })
  }
  return checked
}

// Remove only a complete, explicitly reported staging code from a temporary
// copy for numeric validation. Never authorize a new prefix, stage or suffix.
export function withoutReportedTNM(text: string, intake: string) {
  if (!intake || !text.match(tnmPattern)) return text
  const facts = caseFacts(intake)
  if (facts.conflictingHistory || facts.tnm.length !== 1) return text
  return text.replace(tnmPattern, (code, offset) => {
    if (/[a-z0-9]/i.test(text[offset - 1] ?? '') ||
        /[a-z0-9%％]/i.test(text[offset + code.length] ?? '')) return code
    return tnmKey(code) === facts.tnm[0] ? ' ' : code
  })
}

// Only for checking numeric claims in narrative. The original report and
// the patient's result are never modified. A percentage without the exact
// supplied lab name, unit and value remains subject to the numeric guard.
export function withoutStatedResult(text: string, intake: string) {
  if (
    !/[%％]/.test(text) ||
    !/[%％]/.test(intake) ||
    /治愈|疗效|生存|成功率|有效率|缓解率|复发|概率|风险|赔付|折扣|报销|费用|价格|预算|[¥$￥]|survival|cure|outcome|response rate|success|risk|probability|recur|discount|price|cost|cover(?:ed|age)|reimburs/i.test(
      text,
    )
  )
    return text
  const values = caseFacts(intake).markers
  const normalize = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toUpperCase()
  return text.replace(
    /(?<![a-z0-9])(?:PD-L1|KI-?67|ER|PR)\s*(?:TPS)?\s*[:：]?\s*(\d{1,3}(?:\.\d+)?)\s*[%％]/gi,
    (s, n: string) =>
      Number(n) <= 100 &&
      values.some((value) => normalize(value) === normalize(s)) &&
      !values.some((value) => markerConflict(s.normalize('NFKC'), value))
        ? ' '
        : s,
  )
}

export function markerValue(marker: string) {
  const intensity = marker.match(/^HER-?2\s*(?:IHC|免疫组化)?\s*[:：]?\s*([0-3])\s*\+$/i)
  if (intensity) return { key: 'HER2IHC', value: intensity[1] + '+' }
  const match = marker
    .toUpperCase()
    .match(/^(ALK|EGFR|HER-?2|ER|PR|P16|PD-L1|KRAS|BRAF|KI-?67|ECOG)\s*(?:融合|重排|突变|TPS)?\s*:?\s*(.*)/u)
  if (!match) return
  const value = match[2].replace(/\s+/g, '')
  const polarity = /^(?:阳性|[-‐‑]?POSITIVE|\+)$/.test(value)
    ? '+'
    : /^(?:阴性|[-‐‑]?NEGATIVE|-)$/.test(value)
      ? '-'
      : undefined
  return {
    key: match[1].replace('-', ''),
    value: polarity ?? value.replace(/^(?:EXON)?(\d+)(?:外显子缺失|DEL(?:ETION)?)$/, 'DEL$1'),
  }
}
export function markerConflict(a: string, b: string) {
  const first = markerValue(a),
    second = markerValue(b)
  if (!first || !second || first.key !== second.key || first.value === second.value) return false
  if ([first.value, second.value].includes('+')) return [first.value, second.value].includes('-')
  return true
}
export function sameStage(a: string, b: string) {
  const major = (x: string) => x.replace(/[A-C]\d?$/, '')
  return a === b || (major(a) === major(b) && (major(a) === a || major(b) === b))
}
const terms = <T extends string>(catalog: Record<T, RegExp>, clause: string) =>
  (Object.keys(catalog) as T[]).filter((key) => catalog[key].test(clause))
const distinct = <T>(values: T[]) => [...new Set(values)]
// Only a stated recipient of the enquiry can replace the writer as the
// patient. An isolated reference to a relative remains family history.
function forWhom(text: string) {
  const relative =
    /母亲|父亲|爸爸|妈妈|祖母|祖父|姐姐|哥哥|妹妹|弟弟|\b(?:mother|father|brother|sister|grandmother|grandfather)\b/gi
  const named = distinct((text.match(relative) ?? []).map((s) => s.toLowerCase()))
  if (!named.length) return text
  const explicit =
    /(?:替|帮|给|为|带|陪)(?:我(?:的)?|我的)?(母亲|父亲|妈妈|爸爸|姐姐|哥哥|妹妹|弟弟|祖母|祖父)(?=[，,。；\s]|咨询|了解|问|预约|申请|来|去|到|看|找|安排)|(?:患者|病人)(?:本人)?(?:是|为)(?:我(?:的)?)?(母亲|父亲|爸爸|妈妈|姐姐|哥哥|妹妹|弟弟|祖母|祖父)|\b(?:asking (?:for|about)|on behalf of|patient is|care for|treatment for|appointment for|bringing|bring|enquiring (?:for|about)) my (mother|father|brother|sister|grandmother|grandfather)\b/gi
  const recipients = distinct([...text.matchAll(explicit)].map((m) => (m[1] || m[2] || m[3]).toLowerCase()))
  const proxy =
    named.length === 1 &&
    /(?:带|为|帮|替|陪)[他她](?:来华|来中国|去中国|看病|就医|问诊|咨询|联系医院)|\b(?:care|treatment|appointment|second opinion) for (?:him|her)\b/i.test(
      text,
    )
  const subject = recipients.length === 1 ? recipients[0] : !recipients.length && proxy ? named[0] : undefined
  if (!subject) return text
  return text.replace(relative, (name) =>
    name.toLowerCase() === subject ? (/[a-z]/i.test(name) ? 'patient' : '患者') : name,
  )
}
function clauses(text: string) {
  // Do not break decimal measurements or a list of treatments after a negative.
  return (
    forWhom(text.normalize('NFKC'))
      .replace(/(?<=\S)(?=(?:适合|适用于|仅限)(?:已|既往|接受过))/g, '，')
      .replace(
        /\s+(?=(?:for|in) (?:patients|people|those) who (?:have |had )?(?:completed|received|undergone))/gi,
        '，',
      )
      .replace(/、(?=(?:但|再|仍|还|现)?(?:需要|拟行|建议|计划|准备|考虑|可能需|尚未|未接受))/g, '，')
      .replace(
        /\s+(?=and\s+(?:now\s+)?(?:(?:I|we|he|she)\s+)?(?:needs?|requires?|will need|may need|has been advised to|wants?|wish(?:es)?|hopes? to|plans? to|(?:am |are |is )?considering)\b)/gi,
        '，',
      )
      .replace(/(?<=[\u3400-\u9fff])(?=(?:而我|我本人|但我)(?:确诊|患有|未|已|无|有|是))/g, '，')
      .replace(
        /(?<=[\u3400-\u9fffA-Za-z0-9)])(?=(?:未见|尚未|未接受|未做过|未治疗|无(?:远处|淋巴|合并|糖尿|高血)))/gu,
        '，',
      )
      .replace(/\s+(?=(?:without|no history of|but no|and no|with no|and has not)\b)/gi, '，')
      // A history followed immediately by a request has two different times.
      // Keep "I have stage II ... and want ..." separate from "I want ...".
      .replace(
        /(?<=[\u3400-\u9fffA-Za-z0-9)])(?<!不|没|不再|没有)(?=想(?:咨询|了解|知道|做|问|去|来|接受)|请问|拟行|希望|打算|计划(?:做|接受|来华))/gu,
        '，',
      )
      .replace(
        /(?<!\bnot|n['’]t)\s+(?=(?:and\s+)?(?:(?:I|we|he|she)\s+)?(?:want(?:s)?|plan(?:s|ning)?|considering|would like|wish(?:es)?|hope(?:s)?)\s+(?:to\s+)?(?:discuss|learn|visit|seek|know|ask|have|get|undergo|travel|come|treatment|care|surgery|a consult)\b)/gi,
        '，',
      )
      .split(
        /[,，。;；!?\n]|\.(?!\d)|(?=但(?:是)?|不过|然而|(?<!无|否认|不|未)合并(?!症)|\b(?:but|however|seeking|would like|with confirmed)\b)/iu,
      )
      .map((v) => v.trim())
      .filter(Boolean)
  )
}

export function referralSubject(text: string) {
  return clauses(text)
    .filter(
      (c) =>
        !family.test(c) &&
        !/(?:排除|排查|rule out|ruled out|cannot exclude|has been excluded)/i.test(c) &&
        (!denied.test(c) ||
          uncertain.test(c) ||
          /(?:无|未见).{0,12}转移.{0,5}(?:肺癌|乳腺癌|胰腺癌)|non[- ]?metastatic/i.test(c)),
    )
    .map((c) =>
      c.replace(
        /(?:内分泌|激素)(?:辅助)?(?:治疗|药物|用药|疗法|药|方案)|\b(?:endocrine|hormonal?) (?:therapy|treatment|medication|agents?|drugs?)\b/gi,
        ' ',
      ),
    )
    .join('，')
    .trim()
}

// Location is a patient fact. A proposed operation, its name in a comparison,
// a relative's history or an exclusion cannot establish where a lesion is.
function pancreaticSite(text: string) {
  if (!/胰|pancrea/i.test(text)) return
  const findings = text.replace(
    /胰(?:腺)?(?:头|体尾|体|尾)(?:部)?(?:未见|没有|未发现|无)(?:明确|明显|异常)?(?:病灶|占位|结节|肿块|异常)/gu,
    ' ',
  )
  const subject = referralSubject(findings)
    .replace(/胰(?:腺)?(?:头|体尾|体|尾)(?:部)?(?:肿瘤)?切除(?:术)?/gu, ' ')
    .replace(
      /\b(?:resection|excision) of (?:the )?(?:pancreatic (?:head|body|tail)|(?:head|body|tail) of (?:the )?pancreas)\b/giu,
      ' ',
    )
  if (
    /部位不明|位置未定|胰(?:腺)?头[、和与或及]?(?:胰)?(?:体|尾)|(?:head|body|tail) (?:and|or) (?:the )?(?:head|body|tail)/i.test(
      subject,
    )
  )
    return
  const head =
    /胰(?:腺)?头|胰(?:腺)?钩突|\b(?:pancreatic head|head of (?:the )?pancreas|uncinate process of (?:the )?pancreas)\b/i.test(
      subject,
    )
  const distal =
    /胰(?:腺)?(?:体|尾)|\b(?:pancreatic (?:body|tail)|(?:body|tail) of (?:the )?pancreas)\b/i.test(subject)
  if (head !== distal) return head ? ('head' as const) : ('body-or-tail' as const)
}

export function conflictsWithLesionSite(service: string, site: CaseFacts['pancreaticSite']) {
  if (!site || !service) return false
  const target = service.replace(
    /(?:不含|不包括|未做|未行|不做|排除|不考虑|不适用|excluding|excludes?|without|not including)\s*[^，,。.;；\n]*/gi,
    '',
  )
  return site === 'head'
    ? /胰(?:腺)?(?:体尾|体|尾|远端)(?:部)?(?:肿瘤)?切除|远端胰(?:腺)?切除|\bdistal (?:pancreatectomy|pancreatic resection)\b/i.test(
        target,
      )
    : /胰(?:头)?十二指肠切除|胰(?:腺)?头(?:部)?切除|\b(?:whipple|pancreat(?:ic)?oduodenectomy)\b/i.test(
        target,
      )
}

function clinicalText(text: string) {
  // Expand combined treatment names only for the clinical events. Keep
  // the original wording as the lookup key for services such as response
  // assessment after chemoradiotherapy.
  const source = text
    .replace(/(?:放化疗|化放疗)/g, '放疗和化疗')
    .replace(/\bchemo[- ]?radi(?:ation|otherapy)\b/gi, 'chemotherapy and radiation')
    .split(/\r?\n/)
    .filter((line) => !/^(?:咨询方向为|Consultation topic\s*[–-]\s*)/iu.test(line.trim()))
    .join('\n')
    .replace(
      /^(?:已有治疗|Treatment history\s*[–-])\s*(?:无|没有|尚未|none|untreated|no prior treatment)\s*$/gim,
      '未治疗',
    )
    .replace(
      /^(?:已有治疗|Treatment history\s*[–-])\s*(?!未|无|尚未|没有|no\b|none|not\b|never\b)/gim,
      '既往接受',
    )
  return joinSpreadLists(source.normalize('NFKC'))
}

// Conditions for a future service do not establish a treatment history.
// Only mask the prerequisite when classifying procedures. Diagnosis, stage
// and markers are still read from the original clause, as are other events.
function treatmentAssertions(clause: string) {
  // A completion verb may belong to an assessment rather than to the
  // procedure under discussion, even when both words occur in one clause.
  return clause
    .replace(/(?:既往|曾经?|已经?)?(?:接受(?:过)?|完成(?:了)?|做(?:过|了)?|进行(?:了)?|行)(?:的)?(?:相关|必要|术前|手术前|入院前|初步|既往|全部|本次|治疗前|放疗前|化疗前|手术适应证|手术可行性|心肺功能|心脏|病理|影像(?:学)?|基因|分子|肿瘤|临床|分期|各项|和|及|与|、){0,7}(?:评估|复核|检查|检测|化验|活检|会诊|咨询|筛查|诊断|分期)/gu, ' ')
    .replace(/\b(?:(?:had|have|has|already) )?(?:completed|underwent|received|had) (?:an? |the |your |their )?(?:(?:pre[- ]?operative|pre[- ]?op|fitness|surgical|pathology|staging|cardiac|initial|clinical|medical|functional|molecular|genetic|imaging) ){0,5}(?:assessment|evaluation|work[- ]?up|testing|tests?|clearance|biopsy|review|consultation|staging)\b/gi, ' ')
    .replace(/(?:仅|只)?在(?:患者)?(?:已经?|已完成|已接受)(?:完成|接受)?[^，,。；;]{1,64}?后(?:才可|方可|再|才|可)?(?=实施|进行|考虑|讨论|确定|安排|开始|评估|适用)/gu, ' ')
    .replace(/(?:必须|需要|须|需|应|要|仅)?以(?:患者)?(?:已经?|既往|先行|完成|接受过)[^，,。；;]{1,95}?(?:为|作为)(?:必要)?(?:前提|条件)/gu, ' ')
    .replace(/(?:前提(?:是|为)|条件是|仅?适用于?|仅限于?)(?:患者)?(?:已经?|曾经?|既往|先行|完成|接受过)[^，,。；;]{1,90}?(?=的(?:患者|人群)|者|时|$)/gu, ' ')
    .replace(/\b(?:provided (?:that )?|only (?:once|after) |contingent on |conditional (?:up)?on |requires? |(?:a )?prerequisite is (?:that )?)(?:(?:you|the patient) (?:have |has )?|having |prior )?(?:already |previously )?(?:had|undergone|completed|received)\b[^,;.]{1,105}?(?=\s+(?:but|and (?:you|the patient|she|he) (?:has|have|had))\b|[,;.]|$)/gi, ' ')
}

function* clinicalEvents(source: string) {
  let list: 'prior' | 'planned' | 'negative' | undefined
  for (const c of clauses(source)) {
    const relative = family.test(c)
    if (relative) list = undefined
    const declined = declinedTreatment.test(c)
    const question =
      !declined &&
      (ask.test(c) || (/(?<!不|未|暂不)考虑(?!诊断|可能|为)/.test(c) && surgicalProcedure.test(c)))
    const negative = denied.test(c) && !uncertain.test(c)
    const events = treatmentAssertions(c)
    const tx = terms(treatments, events)
    // Continue a treatment list across commas, irrespective of how many
    // characters the translated treatment names happen to have.
    const remainder = tx.reduce((s, key) => s.replace(treatments[key], ' '), events)
    const continuation =
      tx.length > 0 &&
      !question &&
      !previous.test(events) &&
      /^(?:\s|、|及|与|和|或|术后|辅助|治疗|术前|新辅助|联合|同步|(?:and|or|postoperative|post-operative|adjuvant|neoadjuvant|preoperative|systemic|concurrent|therapy|treatment|any|prior)\b)*$/i.test(
        remainder,
      )
    list = declined
      ? undefined
      : negative && tx.length
        ? 'negative'
        : question
          ? 'planned'
          : previous.test(events)
            ? 'prior'
            : continuation
              ? list
              : undefined
    yield { c, negative, question, tx, list, relative }
    if (relative || (!tx.length && !question)) list = undefined
  }
}

// Matching reads the same polarity and treatment lists as the report. Never
// ask one clinician to provide every modality in a patient's past history.
// Keep the original request for specialised terms (particles, fusion, etc.).
export function partnerInquiry(text: string) {
  const current: string[] = []
  for (const { c, negative, tx, list, relative } of clinicalEvents(clinicalText(text))) {
    if (relative || negative || list === 'negative' || list === 'prior' || uncertain.test(c)) continue
    if (declinedTreatment.test(c)) continue
    const service = c.replace(
      /手术后|切除后|(?:after|following) (?:surgery|resection|lobectomy|mastectomy)\b/gi,
      ' ',
    )
    current.push(service)
    // Directory entries use Chinese terms and group systemic treatments.
    if (treatments.surgery.test(service)) current.push('手术')
    if (tx.includes('radiation')) current.push('放疗')
    if (tx.some((t) => ['targeted', 'endocrine', 'immune', 'chemotherapy'].includes(t)))
      current.push('药物治疗')
  }
  return current.join(' ')
}

// A radiological impression is a possibility. "Considering treatment
// for ..." is a decision, not a statement that the diagnosis is uncertain.
function possibleFinding(before:string,after:string) {
  if(/^(?:的)?(?:治疗|手术|放疗|化疗|切除|用药|就诊)/.test(after))return false
  return /(?<!不|未|没|无需|暂不)(?:考虑|倾向于?|可能是|疑为|疑有)(?:是|为|有|可能为)?(?:[低中高级别分化早晚期左右双侧叶区部性原发继转移浸润]+)?$/.test(before)
    || /\b(?:suspicious for|suggestive of|may (?:be|represent)|could (?:be|represent)|concerning for|favou?rs?) (?:an? )?(?:(?:low|high)[ -]grade )?$/i.test(before)
}

// Missing uploads alone say nothing about whether a specimen exists.
// A negative biopsy history does not cancel tissue from earlier surgery.
export function lacksSpecimen(text:string) {
  const s=text.normalize('NFKC')
  const absent=/(?:未|未曾|没|没有|从未|不曾)(?:做过?|行过?|接受过?|进行过?|做过任何|取过)?(?:组织|穿刺|病理)?活检|(?:没有|无|未取得)(?:组织标本|病理切片|病理标本)|(?:活检|组织取样)(?:还没|尚未|未曾|未)(?:做|进行)|\b(?:no|never|not yet|has(?:n't| not)|have(?:n't| not)|without|not had) (?:yet )?(?:had |undergone |a |an |any |prior |previous |tissue |needle |core |diagnostic ){0,6}(?:biops(?:y|ies)|tissue samples?|pathology slides?)\b|\bbiopsy (?:has )?(?:not (?:yet )?been (?:done|performed)|hasn't been done)/i
  if(!absent.test(s))return false
  return !s.split(/[。！？?!；;,，\n]/u).some(c=>!absent.test(c) &&
    /(?:已有|带有|有|保留|可提供|已做|做过|术后|有过)(?:外院|原始|既往|术后|穿刺|手术)?(?:病理(?:结果|切片|标本|报告)?|组织标本|活检)|(?:术后病理|活检)(?:证实|显示|确诊|结果|阳性)|\b(?:(?:have|had|brought|available|my|prior|previous|postoperative) (?:an? |the |my |prior |previous |surgical )?(?:pathology (?:slides?|specimens?|report)|biopsy)|biopsy (?:showed|confirmed|found|says|revealed))\b/i.test(c))
}

export function caseFacts(text: string) {
  const positive: Condition[] = [],
    denials: Condition[] = [],
    relatives: Condition[] = [],
    suspected: Condition[] = []
  const spread: Spread[] = []
  const prior: Treatment[] = [],
    planned: Treatment[] = [],
    notReceived: Treatment[] = []
  const treatmentSites: {
    treatment: Treatment
    organ: 'hip' | 'knee' | 'breast' | 'lung'
    side: 'left' | 'right'
    status: 'prior' | 'negative' | 'planned'
  }[] = []
  const stages: string[] = [],
    tnm: string[] = [],
    markers: string[] = []
  let untreated = false
  const source = clinicalText(text)
  for (const { c, negative, question, tx, list, relative } of clinicalEvents(source)) {
    const mentions = terms(conditions, c)
    if (relative) {
      relatives.push(...mentions)
      continue
    }
    for (const finding of spreadFindings(c, question)) {
      if (spread.some((s) => s.site === finding.site && s.status === finding.status)) continue
      spread.push(finding)
      if (finding.status === 'reported') positive.push('metastases')
      else if (finding.site === 'distant') {
        if (finding.status === 'denied') denials.push('metastases')
        else suspected.push('metastases')
      }
    }
    if (
      /尚未治疗|未曾?接受(?:过)?(?:任何)?治疗|未做过任何治疗|未治疗|初治未治|\b(?:untreated|treatment[- ]na[iï]ve|no prior treatment|no treatment (?:yet|to date))\b/i.test(
        c,
      )
    )
      untreated = true
    for (const key of mentions) {
      const hit = c.search(conditions[key])
      const before = c.slice(0, hit)
      const after = c.slice(hit + (c.match(conditions[key])?.[0].length ?? 0))
      // In "without a confirmed ... subtype" it is the classification
      // that is missing. It supplies no new positive or negative diagnosis.
      if (/^\s*(?:的?(?:病理|临床)?(?:分期|分型|分级|亚型)|(?:clinical |pathologic(?:al)? )?(?:subtype|stage|grade|classification)\b)/i.test(after) &&
          /(?:没有|尚未|还未|未能|未|无)(?:明确|确定|确认|查明|了解)?的?\s*$|\b(?:no|without|not have|do(?:es)?n['’]t have) (?:a )?(?:(?:confirmed|clear|known|established|definite|documented) )?$/i.test(before))continue
      if (/\b(?:do(?:es)? not|do(?:es)?n['’]t) have (?:a |an )?$/i.test(before)) {
        denials.push(key)
        continue
      }
      if (
        uncertain.test(before) || possibleFinding(before,after) ||
        /^\s*(?:待排|尚未确诊|可能性|(?:不能|无法|未能|尚未)(?:完全)?排除|(?:cannot|could not|can.t|has not) (?:yet )?(?:be|been) (?:ruled out|excluded))/i.test(
          after,
        )
      )
        suspected.push(key)
      else if (
        (denied.test(before) && !/(?:但|确诊|diagnosed with)/i.test(before)) ||
        /^\s*(?:已(?:经)?排除|被排除|(?:was |is |has been )?(?:ruled out|excluded)\b)/i.test(after)
      )
        denials.push(key)
      else if (!question) positive.push(key)
    }
    if (tx.length && list) {
      ;(list === 'negative' ? notReceived : list === 'planned' ? planned : prior).push(...tx)
      // A procedure on the opposite side is a different event. Recognise
      // laterality only if this clause names a single side and organ.
      const left = /(?:左(?:侧)?[髋膝乳肺]|\bleft[- ](?:sided )?(?:breast|lung|hip|knee)\b)/i.test(c)
      const right = /(?:右(?:侧)?[髋膝乳肺]|\bright[- ](?:sided )?(?:breast|lung|hip|knee)\b)/i.test(c)
      const organs = terms(
        {
          hip: /髋|\bhip\b/i,
          knee: /膝|\bknee\b/i,
          lung: /肺|\blung\b/i,
          breast: /乳腺|乳房|左乳|右乳|\bbreast\b/i,
        },
        c,
      )
      if (left !== right && organs.length === 1 && !/双侧|bilateral/i.test(c))
        for (const treatment of tx)
          treatmentSites.push({ treatment, organ: organs[0], side: left ? 'left' : 'right', status: list })
    }
    if (negative || question || uncertain.test(c) || /分期不明|stage unknown/i.test(c)) continue
    // A reconstruction stage, treatment cycle, or trial phase does not
    // describe the patient's disease stage.
    const staging = c.replace(
      /(?:第)?(?:[一二三四]|IV|III|II|I|[0-4])\s*期(?:(?:[\p{Script=Han}]{0,14}?)(?:重建|再造|修复|植入|种植|矫正|成形术|置换术|愈合|手术)|治疗|临床试验|试验)|\bstage\s*(?:IV|III|II|I|[0-4])\s+(?:[a-z-]+\s+){0,5}?(?:reconstruction|reconstructive surgery|repair|operation|surgery|implantation|trial)\b/giu,
      (match,index) => {
        // A procedure may include anatomy, material or approach between
        // the phase and its name. Keep an explicit diagnostic stage.
        const prefix = c.slice(0,index)
        return /癌|恶性|肿瘤|病变|疾病|确诊|诊断|患者|分期|病人|病理为|cancer|carcinoma|tumou?r|disease|patient|diagnos/i.test(match) ||
          /(?:癌|恶性肿瘤|病理分期|分期|确诊为?|诊断为?|肿瘤为|cancer is|diagnosed (?:as|with))\s*$/i.test(prefix)
          ? match : ' '
      },
    )
    for (const m of staging.matchAll(stage)) {
      const value = (m[1] || m[3]).toUpperCase()
      stages.push((roman[value] ?? value) + (m[2] || m[4] || '').toUpperCase())
    }
    for (const m of c.matchAll(tnmPattern)) tnm.push(tnmKey(m[0]))
    markers.push(...markersIn(c))
  }
  const relevant = referralSubject(source)
  if (
    /左乳|右乳|乳腺|乳房|\bbreast\b/i.test(relevant) &&
    /浸润性导管癌|侵袭性导管癌|invasive ductal carcinoma/i.test(relevant) &&
    !/疑似|可能为|怀疑|待排|suspected|rule out/i.test(relevant)
  )
    positive.push('breast_cancer')
  const diagnoses = distinct(positive)
  const comorbidities = diagnoses.filter((k) => k === 'diabetes' || k === 'hypertension')
  const main = diagnoses.filter((k) => !comorbidities.some((v) => v === k) && k !== 'metastases')
  const differentSides = (k: Treatment) => {
    const known = treatmentSites.filter((r) => r.treatment === k)
    const had = known.filter((r) => r.status === 'prior'),
      denied = known.filter((r) => r.status === 'negative')
    return (
      had.length > 0 &&
      denied.length > 0 &&
      had.every((h) => denied.every((n) => h.organ !== n.organ || h.side !== n.side))
    )
  }
  const conflict =
    stages.some((s) => stages.some((t) => !sameStage(s, t))) ||
    distinct(tnm.map((v) => v.replace(/^[CYP]+/, ''))).length > 1 ||
    markers.some((a) => markers.some((b) => markerConflict(a, b))) ||
    (tnm.some((t) => /M0$/.test(t)) && positive.includes('metastases')) ||
    (tnm.some((t) => /M1/.test(t)) && denials.includes('metastases')) ||
    spreadConflict(spread, spread) ||
    diagnoses.some((k) => denials.includes(k)) ||
    prior.some((k) => untreated || (notReceived.includes(k) && !differentSides(k)))
  const location = pancreaticSite(text)
  return {
    reported: main,
    ...(location ? { pancreaticSite: location } : {}),
    suspected: distinct(suspected),
    comorbidities,
    denied: distinct(denials),
    familyOnly: distinct(relatives).filter((key) => !diagnoses.includes(key)),
    stage: distinct(stages),
    tnm: distinct(tnm),
    markers: distinct(markers),
    untreated,
    ...(spread.length ? { spread } : {}),
    ...(treatmentSites.length ? { treatmentSites } : {}),
    prior: distinct(prior),
    notReceived: distinct(notReceived),
    ...(lacksSpecimen(source)&&!prior.includes('surgery')?{noSpecimen:true}:{}),
    requested: distinct(planned),
    conflictingHistory: conflict,
    distantMetastases:
      positive.includes('metastases') || tnm.some((s) => /M1/.test(s))
        ? 'reported'
        : denials.includes('metastases') || tnm.some((s) => /M0$/.test(s))
          ? 'denied'
          : 'unspecified',
  }
}
export type CaseFacts = ReturnType<typeof caseFacts>

// Compare specific disease groups only. A consultation for a treatment,
// symptom, related diagnosis or possible second primary is not a contradiction.
const groups: Partial<Record<Condition, string>> = {
  colorectal_cancer: 'colorectal',
  rectum: 'colorectal',
  hip_dysplasia: 'joint',
  end_stage_hip_oa: 'joint',
  traumatic_arthritis: 'joint',
  femoral_head_necrosis: 'joint',
  knee_osteoarthritis: 'joint',
  rheumatoid_arthritis: 'joint',
  disc_herniation: 'spine',
  spinal_stenosis: 'spine',
  cervical_spondylosis: 'spine',
  lumbar_spondylolisthesis: 'spine',
  spine_degeneration: 'spine',
  lymphoma: 'haematology',
  b_all: 'haematology',
  myeloma: 'haematology',
}
export function differentPrimary(facts: CaseFacts, claimed: CaseFacts) {
  if (facts.reported.length !== 1 || claimed.reported.length !== 1 || facts.conflictingHistory) return false
  const known = facts.reported[0],
    next = claimed.reported[0]
  if (facts.suspected.includes(next)) return false
  return (groups[known] ?? known) !== (groups[next] ?? next)
}
