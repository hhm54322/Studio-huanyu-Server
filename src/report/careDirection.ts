import { patientCopy, type Budget, type PatientLanguage } from './patientContext.js'
import { lungSurgicalVisit } from './clinicalIntent.js'
import { referralSubject } from './caseFacts.js'
import { consultationTerms } from './knowledgeScope.js'
import { preservationVisit } from './dentalVisit.js'
import { oralCancer, peripheralVaricosities } from './pricing/serviceTopics.js'

// This is the *requested specialty*. It is never evidence of a particular
// doctor's identity, programme, current practice, eligibility or availability.
export function careDirection(b: Pick<Budget,'standard'|'disease'>, lang: PatientLanguage) {
  const tx=patientCopy(lang)
  // The same directory entry has one specialty independent of display
  // language. Only literal catalogue names are expanded; never translate
  // or reinterpret a patient's own account of symptoms or exclusions.
  const service=consultationTerms(b.standard)
  const condition=consultationTerms(b.disease)
  const subject=[service||b.standard,condition||b.disease].join(' ')
  const directory=[service,condition].join(' ')
  if(!/排除|疑似|可能|rule out|possible|suspected/i.test(subject) && /甲状腺(?:乳头状|髓样|滤泡|未分化)?(?:癌|肿瘤)|thyroid (?:cancer|carcinoma|tumou?r)/i.test(subject))
    return tx('甲状腺肿瘤外科','Thyroid cancer surgery','Cirurgia oncológica da tiroide','Bedah kanker tiroid','Pembedahan kanser tiroid')
  if(/胰腺|胰头|胰十二指肠|pancrea|whipple/i.test(subject))
    return tx('肝胆胰外科与肿瘤科','Hepatopancreatobiliary surgery and oncology','Cirurgia hepatopancreatobiliar e oncologia','Bedah hepatopankreatobilier dan onkologi','Pembedahan hepatopankreatobiliari dan onkologi')
  if(peripheralVaricosities.test(subject))
    return tx('血管外科','Vascular surgery','Cirurgia vascular','Bedah vaskular','Pembedahan vaskular')
  if(/高危人群肿瘤早筛/.test(directory) || /体检|健康筛查|check[- ]?up|health screen|pemeriksaan (?:kesehatan|kesihatan|asas)|saringan kesihatan/i.test(subject))
    return tx('健康管理中心','Health screening','Medicina preventiva','Pemeriksaan kesehatan','Saringan kesihatan')
  const npc=/鼻咽癌|nasopharyngeal|nasofaring|nasofarínge/iu.test(subject)
  if(npc)return tx('鼻咽癌与头颈肿瘤评估','Nasopharyngeal and head and neck oncology','Oncologia de nasofaringe, cabeça e pescoço','Onkologi nasofaring, kepala, dan leher','Onkologi nasofarinks, kepala dan leher')
  // A site-specific malignancy takes precedence over the broad dental
  // and facial-reconstruction vocabulary.
  if(oralCancer.test(referralSubject([b.standard,b.disease].join('，'))) || /头颈部?(?:肿瘤|鳞(?:状细胞)?癌)|口咽(?:部)?(?:鳞状细胞|鳞)?癌|head[ -](?:and[ -])?neck (?:squamous[- ]cell )?(?:cancer|carcinoma|tumou?r)|oropharyngeal (?:cancer|carcinoma)|\bHNSCC\b/i.test(subject))
    return tx('头颈肿瘤专科','Head and neck oncology','Oncologia de cabeça e pescoço','Onkologi kepala dan leher','Onkologi kepala dan leher')
  // A service in the directory can suggest a first contact. These terms
  // must not match an incidental mention in a patient's history.
  if(/癫痫|帕金森病|老年痴呆|三叉神经痛/.test(directory))
    return tx('神经内科','Neurology','Neurologia','Neurologi','Neurologi')
  if(/妇科肿瘤|卵巢肿瘤|子宫内膜癌|宫颈癌/.test(directory))
    return tx('妇科肿瘤专科','Gynaecologic oncology','Oncologia ginecológica','Onkologi ginekologi','Onkologi ginekologi')
  if(/盆底疾病|生殖相关疾病|子宫切除/.test(directory))
    return tx('妇产科','Obstetrics and gynaecology','Ginecologia e obstetrícia','Obstetri dan ginekologi','Obstetrik dan ginekologi')
  if(/颌面/.test(directory))
    return tx('口腔颌面外科','Oral and maxillofacial surgery','Cirurgia bucomaxilofacial','Bedah mulut dan maksilofasial','Bedah mulut dan maksilofasial')
  if(/创面修复|术后重建/.test(directory))
    return tx('修复重建外科','Reconstructive surgery','Cirurgia reconstrutiva','Bedah rekonstruksi','Pembedahan rekonstruktif')
  if(/难治性胃肠病/.test(directory))
    return tx('消化内科','Gastroenterology','Gastroenterologia','Gastroenterologi','Gastroenterologi')
  if(/间质性肺病/.test(directory))
    return tx('呼吸内科','Respiratory medicine','Pneumologia','Pulmonologi','Perubatan respiratori')
  if(/儿童齿科/.test(directory))
    return tx('儿童口腔科','Paediatric dentistry','Odontopediatria','Kedokteran gigi anak','Pergigian kanak-kanak')
  if(/脊髓疾病/.test(directory))
    return tx('脊髓疾病评估','Spinal cord assessment','Avaliação da medula espinhal','Evaluasi sumsum tulang belakang','Penilaian saraf tunjang')
  if(/儿童先天疾病/.test(directory))
    return tx('儿科','Paediatrics','Pediatria','Pediatri','Pediatrik')
  if(/肝胆胰肿瘤|肝门部肿瘤|肝切除|胆囊切除|胆囊结石|胰十二指肠切除/.test(directory))
    return tx('肝胆胰外科','Hepatobiliary and pancreatic surgery','Cirurgia hepatobiliopancreática','Bedah hepatopankreatobilier','Pembedahan hepatopankreatobiliari')
  if(/结肠切除|胃部分切除/.test(directory))
    return tx('胃肠外科','Gastrointestinal surgery','Cirurgia gastrointestinal','Bedah saluran cerna','Pembedahan gastrousus')
  if(/胸腺瘤/.test(directory)||lungSurgicalVisit(b.disease,b.standard))
    return tx('胸外科','Thoracic surgery','Cirurgia torácica','Bedah toraks','Pembedahan toraks')
  if(/眼眶血管瘤/.test(directory) || /视力下降|视物模糊|眼科|白内障|青光眼|屈光|眼底|视觉障碍|视网膜|oftalm|ophthalm|cataract|catarata|katarak|glauco|retin[aá]|glaukoma|blurred vision|visual loss|gangguan penglihatan/i.test(subject))
    return tx('眼科','Ophthalmology','Oftalmologia','Oftalmologi','Oftalmologi')
  // A nodule being evaluated for malignancy is not an established cancer.
  // Keep the organ-specific service even when the narrative asks about cancer.
  if(/甲状腺(?:结节|肿块|病变|专科)|thyroid (?:nodul|mass|lump|evaluation|clinic)|n[oó]dulo (?:da |de )?tire[oó]ide|nodul tiroid/i.test(subject))
    return tx('甲状腺专科','Thyroid care','Especialista em tireoide','Spesialis tiroid','Pakar tiroid')
  if(/风湿免疫|类风湿(?:性)?关节炎|rheumatoid arthritis|artrite reumatoide|artritis reumatoid/i.test(subject))
    return tx('风湿免疫科','Rheumatology','Reumatologia','Reumatologi','Reumatologi')
  if(preservationVisit(subject))
    return tx('牙体牙髓科','Endodontics','Endodontia','Konservasi gigi','Endodontik')
  if(/牙(?:科|齿|周|列|根|冠|缺失)|口腔|种植[体牙]|缺牙|植牙|植体|半口|单颌|全颌|全口|正畸|齿科|All[\s‐‑–-]*on[\s‐‑–-]*[46]|\bdental\b|gigi|tooth|teeth|prótese dent|dentári|dentes|odontolog/i.test(subject))
    return tx('口腔专科','Dental care','Odontologia','Kedokteran gigi','Pergigian')
  if(/CAR[\s‑–-]*T\b|淋巴瘤|骨髓瘤|白血病|血液科|造血干细胞|[BT]细胞恶性肿瘤|[bt][ -]cell malignanc|lymphoma|l[yi]mfoma|myeloma|mieloma|leu[kc][eê]mia|leukaemia|h[ae]+matolog/i.test(subject))
    return tx('血液科','Haematology','Hematologia','Hematologi','Hematologi')
  if(/食管癌|食道癌|esophageal|oesophageal|es[oô]fago|esofagus/i.test(subject))
    return tx('食管肿瘤评估','Oesophageal oncology','Oncologia do esôfago','Onkologi esofagus','Onkologi esofagus')
  if(/室管膜瘤|脑肿瘤|胶质瘤|脑膜瘤|ependymoma|ependimoma|brain tumou?r|glioma|meningioma/i.test(subject) && /小儿|儿童|p[aæ]?ediatric|pediatric|child(?:hood)?|anak|kanak|pediátr/i.test(subject))
    return tx('儿童神经肿瘤评估','Paediatric neuro-oncology','Neuro-oncologia pediátrica','Neuro-onkologi anak','Neuro-onkologi kanak-kanak')
  if(/脑转移瘤|脑胶质母细胞瘤/.test(directory) || /胶质瘤|脑膜瘤|脑肿瘤|颅内肿瘤|颅内病变|glioma|men[ií]ngioma|brain tumou?r|tumor (?:cerebral|otak)/i.test(subject))
    return tx('神经肿瘤评估','Neuro-oncology','Neuro-oncologia','Neuro-onkologi','Neuro-onkologi')
  if(/颅底(?:肿瘤|脊索瘤)|脑血管病变|神经外科|脑动静脉畸形|垂体瘤|听神经瘤|skull[- ]base (?:tumou?r|chordoma)|neurosurg|neurocirurg|bedah saraf|pembedahan saraf/i.test(subject))
    return tx('神经外科','Neurosurgery','Neurocirurgia','Bedah saraf','Pembedahan saraf')
  if(/儿童肿瘤|儿童恶性|(?:childhood|p[a]?ediatric) (?:cancer|tumou?r)|tumor infantil|tumor (?:anak|kanak-kanak)/i.test(subject))
    return tx('儿童肿瘤专科','Paediatric oncology','Oncologia pediátrica','Onkologi anak','Onkologi kanak-kanak')
  if(/肉瘤|sarcoma|sarkoma/i.test(subject))
    return tx('肉瘤多学科评估','Multidisciplinary sarcoma review','Avaliação multidisciplinar de sarcomas','Evaluasi multidisiplin sarkoma','Penilaian sarkoma pelbagai disiplin')
  if(/肺癌|肺腺癌|肺部肿瘤|肺结节|NSCLC|lung (?:cancer|tumou?r)|pulmão|kan[ks]er paru/i.test(subject))
    return tx('肺部肿瘤评估','Thoracic oncology','Oncologia torácica','Onkologi toraks','Onkologi toraks')
  // A main breast operation followed by radiation still requires a
  // breast-surgery assessment. Endocrine therapy is not endocrinology.
  if(/保乳(?:手术|术|切除)|乳房(?:全)?切除|乳腺(?:癌)?(?:手术|切除)|lumpectomy|mastectomy|breast[- ]conserving surgery/i.test(b.standard) &&
    !/术后复查|术后随访|切除后|follow[- ]?up|after (?:a )?(?:mastectomy|lumpectomy)/i.test(b.standard))
    return tx('乳腺外科','Breast surgery','Cirurgia de mama','Bedah payudara','Pembedahan payudara')
  if(/乳腺|乳房|左乳|右乳|乳癌|breast|mama\b|payudara/i.test(subject))
    return tx('乳腺专科','Breast care','Mastologia','Spesialis payudara','Pakar payudara')
  if(/肾癌（无法手术者）/.test(directory))
    return tx('泌尿肿瘤内科','Genitourinary medical oncology','Oncologia clínica geniturinária','Onkologi medis genitourinari','Onkologi perubatan genitourinari')
  if(/肾部分切除|肾癌/.test(directory) || /膀胱(?:癌|肿瘤)|前列腺|泌尿外科|泌尿系肿瘤|bladder (?:cancer|carcinoma|tumou?r)|prostat|urology/i.test(subject))
    return tx('泌尿外科','Urology','Urologia','Urologi','Urologi')
  if(/椎体血管瘤/.test(directory) || /脊柱|腰椎|颈椎|椎管狭窄|椎间孔镜|脊髓|椎间盘|spinal|spine|lumbar|spondyloli|spondylos|lombar|tulang belakang|coluna vertebral/i.test(subject))
    return tx('脊柱专科','Spine care','Especialista em coluna','Spesialis tulang belakang','Pakar tulang belakang')
  if(/骨科|股骨头|髋|膝|关节置换|femoral head|hip osteoarthritis|joint replacement|创伤(?:性|后)关节炎|post[ -]?traumatic arthritis|hip (?:surgery|replacement|pain|arthritis)|knee|arthroplasty|lutut|quadril|joelho|panggul|pinggul|ort[ho]op|ortop/i.test(subject))
    return tx('骨科','Orthopaedics','Ortopedia','Ortopedi','Ortopedik')
  if(/冠心病|心房|冠脉|冠状动脉|心脏|心律失常|心血管|心内科|瓣膜病|atrial (?:mass|tumou?r)|cardiology|cardiovascular|cardiac|coronary|cardíac|coronári|jantung|koroner|koronari/i.test(subject))
    return tx('心血管专科','Cardiovascular care','Cardiologia','Kardiologi','Kardiologi')
  if(/放射治疗|放疗|质子治疗|重离子|carbon[- ]ion therapy|IMRT|SBRT|radiotherapy|radioterapia|radioterapi|pr[oó]ton/i.test(subject))
    return tx('放疗科','Radiation oncology','Radioterapia','Radioterapi','Radioterapi')
  if(/肝癌|肝转移瘤/.test(directory) && !/结直肠癌/.test(directory))
    return tx('肝脏肿瘤专科','Liver oncology','Oncologia hepática','Onkologi hati','Onkologi hati')
  if(/直肠癌|胃癌|消化道早癌/.test(directory))
    return tx('胃肠肿瘤专科','Gastrointestinal oncology','Oncologia gastrointestinal','Onkologi saluran cerna','Onkologi gastrousus')
  if(/转移|肿瘤|黑色素瘤/.test(directory) || /癌|恶性肿瘤|实体肿瘤|难治性?肿瘤|肿瘤(?:免疫|辅助)治疗|c[aâ]ncer|carcinoma|kan[ks]er|solid tumou?r|malignant (?:neoplasm|tumou?r)|tumor maligno/i.test(subject))
    return tx('肿瘤专科','Oncology','Oncologia','Onkologi','Onkologi')
  if(/内分泌|糖尿病|甲状腺功能|甲亢|甲减|血糖|endocri|endokri|diabet|kencing manis|thyroid (?:function|disorder)|fungsi (?:tiroid|kelenjar tiroid)|glic[eê]mia|gula (?:dalam )?darah|hipotireoid|hipertireoid/iu.test(subject))
    return tx('内分泌科','Endocrinology','Endocrinologia','Endokrinologi','Endokrinologi')
  // Broad requests specify the purpose, not a proven aetiology, anatomical
  // site, eligibility for a procedure or a department at a named hospital.
  if(/复杂创伤修复/.test(directory))
    return tx('创伤修复评估','Trauma reconstruction assessment','Avaliação de reconstrução após trauma','Evaluasi rekonstruksi setelah trauma','Penilaian rekonstruksi selepas trauma')
  if(/衰老干预/.test(directory))
    return tx('衰老相关健康评估','Ageing and health assessment','Avaliação de saúde e envelhecimento','Penilaian kesehatan dan penuaan','Penilaian kesihatan dan penuaan')
  if(/罕见病/.test(directory))
    return tx('罕见病评估','Rare disease assessment','Avaliação de doenças raras','Evaluasi penyakit langka','Penilaian penyakit jarang berlaku')
  if(/慢病调理/.test(directory))
    return tx('慢病管理','Chronic disease management','Cuidados com doenças crônicas','Pengelolaan penyakit kronis','Pengurusan penyakit kronik')
  if(/手术后复发监测/.test(directory))
    return tx('术后复查','Postoperative follow-up','Seguimento pós-operatório','Tindak lanjut pascaoperasi','Susulan selepas pembedahan')
  if(/海绵状血管瘤/.test(directory))
    return tx('血管畸形评估','Vascular malformation assessment','Avaliação de malformações vasculares','Evaluasi malformasi pembuluh darah','Penilaian malformasi vaskular')
  if(nonspecific.test(subject)||/原因不明|症状待查|of unknown cause|unexplained (?:fatigue|pain|weight loss)/i.test(subject))
    return tx('全科医学科','General medicine','Clínica geral','Kedokteran umum','Perubatan am')
}

export const nonspecific = /不明原因|全科医学|全科初评|general (?:practice|medicine|assessment)|unexplained symptoms|medicina geral|perubatan am|(?:kedokteran|pemeriksaan|penilaian) umum|keluhan yang belum jelas|gejala yang (?:belum|tidak)|avaliação geral/i
