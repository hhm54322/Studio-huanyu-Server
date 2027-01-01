import type { PatientLanguage } from './patientContext.js'

// A fallback for a visit with no usable clinical question in the saved answer.
// Ask about a decision. A specialty selection alone cannot establish disease,
// previous treatment, availability of tests or fitness to travel.
export function consultationQuestion(topic: string, request: string, lang: PatientLanguage) {
  if (lang !== 'zh' && lang !== 'en') return
  const choose = (zh: string, en: string) => lang === 'zh' ? zh : en
  const review = /第二(?:诊疗)?意见|二诊|原(?:来|有)(?:的)?建议|复核方案|second opinion|review (?:of )?(?:my |the )?(?:plan|recommendation)/i.test(request)
  const surgery = /手术|切除|surgery|surgical|resection|operab/i.test(request)
  const postoperative = /术后|做过手术|切除后|after (?:my |a )?(?:surgery|resection|mastectomy)|post[- ]?op\b|had (?:a |an )?(?:mastectomy|surgery|resection)/i.test(request) &&
    !/如果|假如|尚未|未做|还没|没有|未曾|拒绝|不想|不做|无手术史|\b(?:if|not|never|before|without)\b/i.test(request)
  const cancer = /癌|恶性肿瘤|肉瘤|淋巴瘤|白血病|骨髓瘤|脊索瘤|cancer|carcinoma|sarcoma|chordoma|lymphoma|leuk[a]?emia|myeloma|\b(?:AML|PMBCL|DLBCL)\b/i.test(topic)
  if (/症状评估|原因待查|症状咨询|symptom assessment/i.test(topic)) return choose(
    '先说说症状从什么时候开始、最近有何变化。我们可以帮你了解在中国先看哪个科，已有检查能否帮助医生判断原因。',
    'Tell us when the symptoms started and what has changed. We can help you identify a clinic in China and ask which existing results could clarify the cause.')
  if (postoperative && cancer) return choose(
    '如果手边有手术记录和术后病理，可以请专科医生对照原来的建议，看看哪些结果会影响后续治疗，复查能否在当地完成。',
    'If you have the operation and pathology reports, ask which findings might change the proposed follow-up care and which checks you can have close to home.')
  if (/体检|健康筛查|health check|check[- ]?up/i.test(topic)) return choose(
    '告诉我们最近一次体检做了什么、现在最担心什么。可以先请体检中心对照原来的结果，说明这次值得补查哪些项目、哪天能解读报告。',
    'What would you like this check-up to clarify? We can ask the centre which of your previous results it can use, what else it suggests and when you can discuss the results.')
  if (/正畸|矫正牙|orthodont/i.test(topic)) return choose(
    '想改善牙齿排列还是咬合？可以先问正畸医生要多久复诊一次、回国后由谁接着调整，再决定是否适合跨国治疗。',
    'Tell the orthodontist what you would like to change about your teeth or bite. Ask how often adjustments would be needed and who could continue care after you return home.')
  if (/心(?:房|脏|血管).{0,6}(?:占位|肿瘤)|(?:atrial|cardiac) (?:mass|tumou?r)/i.test(topic)) return choose(
    '如有心脏超声或其他影像，可请医生先看占位的位置和影响，判断是否需要外科会诊、就诊时间该怎么安排。出行前先让当地医生评估安全性。',
    'If you have an echocardiogram or other scans, ask how the location of the mass affects the need and timing for a surgical opinion. Check with your local doctor before travelling.')
  if (/移植|transplant/i.test(request) && /血液|白血病|淋巴瘤|骨髓瘤|leuk[a]?emia|lymphoma|myeloma|blood disorder|\bAML\b/i.test(topic)) return choose(
    '可以先问血液科，哪些检查和治疗记录会影响移植评估、什么时候需要面诊。不要为了等候回复而推迟当地治疗。',
    'Ask the haematology team which findings and treatment records would affect a transplant assessment, and when an in-person visit might help. Continue local care while you wait.')
  if (/分子|突变|基因|靶向|EGFR|mutation|targeted therapy/i.test(request) && cancer) return choose(
    '如有基因检测报告和用药记录，可以先请肿瘤科看具体检测结果和用药反应，问清哪些选择值得比较、还缺哪些信息。',
    'If you have a molecular test report or medication history, ask which findings and treatment responses might change the options worth considering.')
  if (/结节|nodule|乳腺肿瘤|breast (?:mass|tumou?r)/i.test(topic) && !review) return choose(
    '如果有前后两次检查结果，可以请医生比较大小和影像特征的变化，再问清是继续观察、补做检查，还是需要讨论治疗。',
    'If you have earlier and recent scans, ask the specialist to compare the findings. What would favour monitoring, further tests or a discussion of treatment?')
  if (/乳腺|乳房|breast/i.test(topic) && /肿块|结节|lump|nodule/i.test(request) && !/确诊|diagnosed/i.test(request)) return choose(
    '如有乳腺超声或其他影像，可先请乳腺专科看看哪些发现需要进一步检查。单凭肿块不能判断性质。',
    'A lump alone does not establish a diagnosis. If you have a scan report, ask the breast specialist which findings warrant further assessment.')
  if (review && /报告|检查结果|影像|片子|病历|资料|病理|\b(?:reports?|test results?|records?|imaging|images?|scans?|MRI|CT|biopsy|pathology)\b/iu.test(request)) return choose(
    '如有检查结果或原来的治疗建议，可带去面诊。请专科医生解释哪些发现支持目前的选择、哪些会改变建议，以及是否值得另约复核。',
    'You can bring any results or prior advice to the appointment. Ask which findings support the options under discussion, what could change the recommendation and whether a separate review would help.')
  if (review) return choose(
    '可以先把原来的治疗建议和你最犹豫的一点告诉我们，请中国医生说明哪些判断一致、哪些地方有不同选择，以及原因。',
    'Share the original recommendation and the part you are unsure about. Ask the specialist in China where the two opinions agree, what alternatives exist and why.')
  if (!cancer && !/血液病|blood disorder/i.test(topic)) return
  if (surgery) return choose(
    '如有近期影像和病理报告，可以先问外科医生，目前能否判断适不适合手术，哪些结果会改变手术方式或治疗顺序。',
    'If you have recent scans or pathology reports, ask whether they are enough to assess surgery and what could change the procedure or the order of treatment.')
  if (/白血病|淋巴瘤|骨髓瘤|leuk[a]?emia|lymphoma|myeloma|blood disorder|\b(?:AML|PMBCL|DLBCL)\b/i.test(topic)) return choose(
    '可以先请血液科复核分型和已有检查，问清之前的治疗反应会怎样影响下一步选择。正在接受的治疗不要因等待咨询而耽误。',
    'Ask the haematology team to review the subtype and available results. If you have had treatment, ask how your response might affect the next options. Continue local care while you wait.')
  if (/放疗|质子|重离子|radiation|radiotherapy|proton/i.test(request)) return choose(
    '如有影像或以前的放疗记录，可先问放疗科哪些方案值得比较，各要到院多少次，哪些安排可以出发前确认。',
    'If you have scans or prior radiation records, ask the radiation team which options are worth comparing, how many visits each might involve and what can be arranged before travel.')
  return choose(
    '如有病理或影像报告，可以先请医生看现有资料能说明什么、还缺什么。再问清不同方案的治疗目标、可能获益和对日常生活的影响。',
    'Ask what your current reports can establish and what is still missing. Compare the goal, likely benefits and impact on daily life for each option before deciding whether to travel.')
}
