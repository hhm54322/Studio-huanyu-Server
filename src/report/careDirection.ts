import { patientCopy, type Budget, type PatientLanguage } from './patientContext.js'
import { preservationVisit } from './dentalVisit.js'
import { peripheralVaricosities } from './pricing/serviceTopics.js'

// This is the *requested specialty*. It is never evidence of a particular
// doctor's identity, programme, current practice, eligibility or availability.
export function careDirection(b: Pick<Budget,'standard'|'disease'>, lang: PatientLanguage) {
  const tx=patientCopy(lang)
  const subject=[b.standard,b.disease].join(' ')
  if(peripheralVaricosities.test(subject))
    return tx('血管外科','Vascular surgery','Cirurgia vascular','Bedah vaskular','Pembedahan vaskular')
  if(/体检|健康筛查|check[- ]?up|health screen|pemeriksaan (?:kesehatan|kesihatan|asas)|saringan kesihatan/i.test(subject))
    return tx('健康管理中心','Health screening','Medicina preventiva','Pemeriksaan kesehatan','Saringan kesihatan')
  const npc=/鼻咽癌|nasopharyngeal|nasofaring|nasofarínge/iu.test(subject)
  if(npc)return tx('鼻咽癌与头颈肿瘤评估','Nasopharyngeal and head and neck oncology','Oncologia de nasofaringe, cabeça e pescoço','Onkologi nasofaring, kepala, dan leher','Onkologi nasofarinks, kepala dan leher')
  if(/视力下降|视物模糊|眼科|白内障|青光眼|屈光|眼底|视觉障碍|视网膜|oftalm|ophthalm|cataract|catarata|katarak|glauco|retin[aá]|glaukoma|blurred vision|visual loss|gangguan penglihatan/i.test(subject))
    return tx('眼科','Ophthalmology','Oftalmologia','Oftalmologi','Oftalmologi')
  if(preservationVisit(subject))
    return tx('牙体牙髓科','Endodontics','Endodontia','Konservasi gigi','Endodontik')
  if(/牙(?:科|齿|周|列|根|冠)|口腔|种植体|缺牙|植牙|植体|半口|单颌|全颌|全口|All[\s‐‑–-]*on[\s‐‑–-]*[46]|dental|gigi|tooth|teeth|prótese dent|dentári|dentes|odontolog/i.test(subject))
    return tx('口腔专科','Dental care','Odontologia','Kedokteran gigi','Pergigian')
  if(/CAR[\s‑–-]*T\b|淋巴瘤|骨髓瘤|白血病|血液科|造血干细胞|lymphoma|l[yi]mfoma|myeloma|mieloma|leu[kc][eê]mia|leukaemia|h[ae]+matolog/i.test(subject))
    return tx('血液科','Haematology','Hematologia','Hematologi','Hematologi')
  if(/食管癌|食道癌|esophageal|oesophageal|es[oô]fago|esofagus/i.test(subject))
    return tx('食管肿瘤评估','Oesophageal oncology','Oncologia do esôfago','Onkologi esofagus','Onkologi esofagus')
  if(/室管膜瘤|ependymoma|ependimoma/i.test(subject) && /小儿|儿童|p[aæ]?ediatric|pediatric|anak|kanak|pediátr/i.test(subject))
    return tx('儿童神经肿瘤评估','Paediatric neuro-oncology','Neuro-oncologia pediátrica','Neuro-onkologi anak','Neuro-onkologi kanak-kanak')
  if(/胶质瘤|脑膜瘤|脑肿瘤|颅内肿瘤|颅内病变|glioma|men[ií]ngioma|brain tumou?r|tumor (?:cerebral|otak)/i.test(subject))
    return tx('神经肿瘤评估','Neuro-oncology','Neuro-oncologia','Neuro-onkologi','Neuro-onkologi')
  if(/肉瘤|sarcoma|sarkoma/i.test(subject))
    return tx('肉瘤多学科评估','Multidisciplinary sarcoma review','Avaliação multidisciplinar de sarcomas','Evaluasi multidisiplin sarkoma','Penilaian sarkoma pelbagai disiplin')
  if(/肺癌|肺腺癌|肺部肿瘤|肺结节|NSCLC|lung (?:cancer|tumou?r)|pulmão|kan[ks]er paru/i.test(subject))
    return tx('肺部肿瘤评估','Thoracic oncology','Oncologia torácica','Onkologi toraks','Onkologi toraks')
  if(/乳腺|breast|mama\b|payudara/i.test(subject))
    return tx('乳腺专科','Breast care','Mastologia','Spesialis payudara','Pakar payudara')
  if(/前列腺|prostat/i.test(subject))
    return tx('泌尿外科','Urology','Urologia','Urologi','Urologi')
  if(/脊柱|腰椎|颈椎|椎间孔镜|脊髓|椎间盘|spinal|spine|lumbar|lombar|tulang belakang|coluna vertebral/i.test(subject))
    return tx('脊柱专科','Spine care','Especialista em coluna','Spesialis tulang belakang','Pakar tulang belakang')
  if(/骨科|股骨头|髋|膝|关节置换|hip (?:surgery|replacement|pain|arthritis)|knee|arthroplasty|lutut|quadril|joelho|panggul|pinggul|ort[ho]op|ortop/i.test(subject))
    return tx('骨科','Orthopaedics','Ortopedia','Ortopedi','Ortopedik')
  if(/冠心病|心房|冠脉|冠状动脉|心脏|cardiac|coronary|cardíac|coronári|jantung|koroner|koronari/i.test(subject))
    return tx('心血管专科','Cardiovascular care','Cardiologia','Kardiologi','Kardiologi')
  if(/放射治疗|放疗|质子治疗|重离子|IMRT|SBRT|radiotherapy|radioterapia|radioterapi|pr[oó]ton/i.test(subject))
    return tx('放疗科','Radiation oncology','Radioterapia','Radioterapi','Radioterapi')
  if(/癌|恶性肿瘤|c[aâ]ncer|carcinoma|kan[ks]er|malignant|maligno/i.test(subject))
    return tx('肿瘤专科','Oncology','Oncologia','Onkologi','Onkologi')
  if(/内分泌|糖尿病|甲状腺功能|甲亢|甲减|血糖|endocri|endokri|diabet|kencing manis|thyroid (?:function|disorder)|fungsi (?:tiroid|kelenjar tiroid)|glic[eê]mia|gula (?:dalam )?darah|hipotireoid|hipertireoid/iu.test(subject))
    return tx('内分泌科','Endocrinology','Endocrinologia','Endokrinologi','Endokrinologi')
}

export const nonspecific = /不明原因|全科医学|全科初评|general (?:practice|medicine|assessment)|unexplained symptoms|medicina geral|perubatan am|(?:kedokteran|pemeriksaan|penilaian) umum|keluhan yang belum jelas|gejala yang (?:belum|tidak)|avaliação geral/i
