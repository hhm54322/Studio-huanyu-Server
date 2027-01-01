import { consultationTopics } from './consultationTopics.js'
import { diseases, type KnowledgeDisease } from './knowledgeBase.js'
import { caseFacts, differentPrimary, type CaseFacts } from './caseFacts.js'

// Intake labels identify the requested service only. This directory contains
// no default fee, score, schedule, outcome or automatic choice of treatment.
type Specialty = Pick<KnowledgeDisease, 'label' | 'treatment' | 'direction' | 'hospitals'>
// Stable identifiers belong to the intake, translations to the same directory
// that owns fees and service evidence. Never key a topic by its array position.
const intakeTopics: Record<string, string> = {
  end_stage_hip_oa: '终末期髋骨关节炎',
  knee_osteoarthritis: '膝骨关节炎',
  rheumatoid_arthritis: '类风湿关节炎',
  femoral_head_necrosis: '股骨头坏死',
  hip_dysplasia: '发育性髋关节发育不良',
  traumatic_arthritis: '创伤性关节炎',
  hip_replacement: '全髋关节置换',
  knee_replacement: '全膝关节置换',
  disc_herniation: '腰椎间盘突出',
  spinal_stenosis: '椎管狭窄',
  lumbar_spondylolisthesis: '腰椎滑脱',
  spine_degeneration: '脊柱退变',
  cervical_spondylosis: '颈椎病',
  endoscopic_decompression: '椎间孔镜微创减压',
  lumbar_fusion: '腰椎融合',
  dlbcl: '复发难治弥漫大B细胞淋巴瘤',
  pmbcl: '原发纵隔大B细胞淋巴瘤',
  hgbl: '高级别B细胞淋巴瘤',
  transformed_fl: '滤泡性淋巴瘤转化',
  b_all: 'B细胞急性淋巴细胞白血病',
  myeloma: '多发性骨髓瘤',
  mantle_cell: '套细胞淋巴瘤',
  t_cell: 'T细胞恶性肿瘤',
  cart: 'CAR-T细胞治疗',
  nasopharyngeal_cancer: '鼻咽癌',
  head_neck: '头颈部肿瘤',
  oropharynx: '口咽癌',
  prostate: '前列腺癌',
  breast_cancer: '乳腺癌',
  nsclc: '非小细胞肺癌',
  sclc: '小细胞肺癌',
  pancreatic_cancer: '胰腺癌',
  liver_cancer: '肝癌',
  oesophagus: '食管癌',
  rectum: '直肠癌',
  cervix: '宫颈癌',
  skull_base_chordoma: '颅底脊索瘤',
  chondrosarcoma: '软骨肉瘤',
  meningioma: '脑膜瘤',
  glioma: '胶质瘤',
  childhood_cancer: '儿童肿瘤',
  proton_therapy: '质子治疗',
  ion_therapy: '重离子治疗',
  single_implant: '单颗种植牙',
  lower_all_on_4: '下颌All-on-4',
  lower_all_on_6: '下颌All-on-6',
}
const labels = new Map(consultationTopics.map((row) => [row[0], row]))
export function briefTopic(purpose: string) {
  if (!Object.hasOwn(intakeTopics, purpose)) return
  const row = labels.get(intakeTopics[purpose])
  if (row) return [row[0], row[1]] as const
}
export function briefSpecialty(key: string): Specialty | undefined {
  if (Object.hasOwn(diseases, key)) {
    const { label, treatment, direction, hospitals } = diseases[key]
    return { label, treatment, direction, hospitals }
  }
  const row = briefTopic(key)
  if (!row) return
  return { label: row[0], treatment: '', direction: '', hospitals: [] }
}

// Only an explicit case statement can contradict the selected service.
// Related consultations, personal history and comparison queries are allowed.
export function specialtyConflict(purpose: string, question: string, facts: CaseFacts = caseFacts(question)) {
  const selected = briefSpecialty(purpose)
  if (!selected || purpose === 'other' || facts.reported.length !== 1) return false
  if (
    /既往(?:病史|诊断|曾)?|家族史|第二原发|同时咨询|另(?:外)?咨询|\b(?:history of|second primary|also asking|previously treated)\b/i.test(
      question,
    )
  )
    return false
  const stated = caseFacts(selected.label)
  if (!differentPrimary(facts, stated)) return false
  return (
    facts.denied.includes(stated.reported[0]) ||
    /确诊|病理(?:证实|显示|诊断)|活检(?:证实|显示)|本人患|我(?:患有|得了)|\b(?:diagnosed with|biopsy confirmed|pathology confirmed|I have)\b/i.test(
      question,
    )
  )
}

export function requestedSpecialty(
  purpose: string | undefined | null,
  question: string,
  facts: CaseFacts = caseFacts(question),
) {
  const selected = purpose && briefSpecialty(purpose) ? purpose : 'other'
  // "Other" was the only available selection for several earlier forms.
  // Don't turn a family history, symptom, metastasis or diagnostic question
  // into a cancer diagnosis. A patient with multiple primaries needs review.
  if (facts.reported.length !== 1 || facts.conflictingHistory) return selected
  if (selected === 'dental' && facts.reported[0] === 'oral_cancer') {
    // Previous oncologic treatment can affect restoration. Do not preselect a
    // routine dental package or assume an active tumour after treatment.
    return /术后|治疗后|既往|after (?:treatment for )?oral (?:cavity )?cancer|history of/i.test(question)
      ? 'other'
      : 'head_neck'
  }
  if (selected !== 'other') return selected
  const key = facts.reported[0]
  // An oral primary needs a head and neck team. It does not imply routine
  // dentistry or establish a different anatomical primary such as oropharynx.
  if (key === 'oral_cancer') return 'head_neck'
  // A generic diagnosis does not establish tumour location.
  if (
    key === 'chordoma' &&
    /颅底脊索瘤|skull[- ]base chordoma|chordoma of the skull base|clival chordoma/i.test(question)
  )
    return 'skull_base_chordoma'
  return briefSpecialty(key) ? key : selected
}

// Resolve explicit consultation topics to a department, not to a procedure.
// Only the score's evidence query may expand these terms. Never use an alias
// as evidence of a fee, diagnosis or suitability for a treatment.
const consultationServices: [RegExp, string][] = [
  [
    /椎管狭窄|颈椎病|椎间盘突出|腰椎滑脱|脊柱退变|椎间孔镜|腰椎融合|spinal stenosis|cervical spondylosis|disc herniation|spondylolisthesis/i,
    '脊柱外科',
  ],
  [
    /脊髓疾病|室管膜瘤|脑膜瘤|胶质瘤|meningioma|ependymoma|brain tumou?r|spinal cord (?:tumou?r|disorder)|ketumbuhan otak/i,
    '神经外科',
  ],
  [
    /颌面修复|牙齿美白|全瓷牙冠|根管治疗|儿童齿科|龋齿|牙髓炎|齿科|dental crown|teeth whitening|root canal|p(?:a)?ediatric dent/i,
    '牙科',
  ],
  [
    /avascular necrosis of (?:the )?femoral head|osteonecrosis of (?:the )?femoral head|股骨头坏死/i,
    '股骨头坏死',
  ],
  [/\b(?:PMBCL|DLBCL|HGBL|lymphoma)\b|原发纵隔大\s*B\s*细胞/i, '淋巴瘤'],
  [
    /pancreatic (?:head |ductal )?(?:cancer|adenocarcinoma|carcinoma)|cancer of the (?:head of the )?pancreas|胰(?:头|腺)(?:导管)?腺?癌|\bPDAC\b/i,
    '胰腺癌',
  ],
  [/prostate (?:cancer|adenocarcinoma)|前列腺癌/i, '前列腺癌'],
  [/(?:sigmoid )?colon (?:cancer|adenocarcinoma)|colorectal cancer|结直肠癌|结肠癌/i, '结直肠癌'],
  [/gastric (?:cancer|adenocarcinoma)|stomach cancer|胃癌/i, '胃癌'],
  [/thyroid nodul|甲状腺结节/i, '甲状腺结节'],
  [/肺鳞癌|肺腺癌|lung adenocarcinoma|\bNSCLC\b/i, '肺癌'],
]
export function serviceInquiry(topic: string, previousHeading = '') {
  const own = consultationServices.filter(([match]) => match.test(topic))
  // Some pre-structured archives preserved only an organ and generic treatment
  // keywords in the request. Use their existing consultation title only for
  // this limited evidence search, never to select or confirm a treatment.
  const generic =
    !!previousHeading &&
    !own.length &&
    !topic.replace(
      /\b(?:stage\s*[IV0-4]+[abc]?|pancreatic|prostate|colorectal|gastric|colon|cancer|therapy|surgery|medical|treatment|specialist|appointment|costs?|estimates?|budget|consultation|review|in|for|and|china|hospitals?|options?|of|the|diagnosis|resection|chemotherapy|whipple)\b|[\s,，.\-]/gi,
      '',
    )
  const matches = generic ? consultationServices.filter(([match]) => match.test(previousHeading)) : own
  return matches.length === 1 && !topic.includes(matches[0][1]) ? topic + ' ' + matches[0][1] : topic
}
