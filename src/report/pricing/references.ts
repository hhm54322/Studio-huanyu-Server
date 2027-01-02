import {readRelmaNotice,relmaPage,relmaRate,publishedRelmaComponent} from './relmaNotice.js'
import { oropharyngealCancer, paediatricRequest } from './serviceTopics.js'
import { metabolicReferral, specialtySubject } from '../clinicalIntent.js'
import { evidence } from './catalog.js'
import {courseBulletinCopy, courseSources, type CourseSource} from './courseSources.js'
import { screeningMenu, readScreeningMenu } from './screeningMenu.js'
import { ordinaryBeam, readBeamExample } from './radiationExample.js'
import { officeSheets, confirmEyeSheet } from './providerSheet.js'
import { clinicalService, clinicalServices } from './serviceEvidence.js'
import { verifyBeijingEye } from './officeVisit.js'
import { changedVisitNotice, chinaDay, emptyVisitGrid, consultationDepartments, consultationSheets, isConsultationDepartment, internationalVisits, isVisitListing, pairedVisits, visitEvidence } from './internationalVisits.js'
import {clinicalResources,clinicalResource,loadedArch,primary,imrt} from './clinicalResources.js'
import {cohortMatches,cohorts,isCohort,readStudy} from './cohorts.js'
import { technology } from './technology.js'
import { departmental, dentalDirectory } from './departmentProfiles.js'
import { publicDocument, PublicSourceError } from './publicDocument.js'
import { accessMarket, type Guide } from './marketAccess.js'
import { comparisonSource, comparisonSources, readVisitEvidence, isVisitTable, reportedRate, type ComparisonSource } from './visitProof.js'
import { isDentalGuide, type GuideKey } from './clinicGuideSources.js'
import { internationalCourse, readInternationalCourse } from './internationalCart.js'
import { publishedGuides } from './clinicPublication.js'
import { SourceStore } from './refresh.js'
import { hip, knee, cart, spine, dental, visible, applies } from './projects.js'
import type { Evidence } from './catalog.js'
type Ref = NonNullable<Evidence['references']>[number]
const joint = (s: string) => hip.test(s) || knee.test(s)
const particle = (s: string) => /质子|重离子|proton|(?:carbon|heavy)[ -]?ion/i.test(s)
const implantPlan = (s: string) => dental.test(s) && /种植|植体|implant|all[ -]?on/i.test(s)
export const isProfile = (id: string) =>
  Object.hasOwn(departmental, id) ||
  [
    'shParticle',
    'pkuAbdomen',
    'pkuHead',
    'pkuThorax',
    'pkuBreast',
    'shJiahui',
    'shInternational',
    'shSinoCourse',
    'qmuEndoscopy',
    'tjuJoint',
    'tjuSpine',
    'nkHeme',
    'xmuDental',
    'pkuSpine',
    'hnHeme',
    'shBreastPelvic',
    'shLung',
  ].includes(id)
const oncologyIntake = (s: string) => /癌|恶性肿瘤|淋巴瘤|白血病|cancer|carcinoma|NSCLC/i.test(s)
const monitors = {
  ...comparisonSources,
  btScreen:screeningMenu,
  shSinoCourse:internationalCourse,
  // Published international patient itineraries, never booked dates or population statistics.
  oncologyArrival: {
    url: 'https://chinamedservices.com/cancer-treatment-wait-times-china/',
    match: oncologyIntake,
    verify: ['CancerTreatmentWaitTimesinChina','FENGLININTERNATIONALMEDICALSERVICES','videoconsultation'],
    zh: '国际肿瘤就诊流程参考，适用于事先提交病历并安排会诊后抵华的患者。不是医院实际排期。',
    en: 'International cancer care itinerary after prior review and coordination. Not a booking or average wait.',
  },
  consultationArrival: {
    url: 'https://chinamedservices.com/china-medical-visa-faq/',
    match: (s: string) => !!s.trim() && !oncologyIntake(s),
    verify: ['MedicalVisaforTreatmentinChina','FENGLININTERNATIONALMEDICALSERVICES','confirmhospitalappointment'],
    zh: '行前已确认预约的国际患者抵达后首次面诊参考，不是实时号源或最长等待承诺。',
    en: 'International patient itinerary with an appointment arranged before travel. Not a live slot or a maximum wait.',
  },
  consultationStay: {
    url: 'https://chinamedservices.com/pre-china-hospital-consult-checklist/',
    match: (s: string) => !!s.trim(),
    verify: ['Pre-ConsultationChecklistforChineseHospitals','FENGLININTERNATIONALMEDICALSERVICES'],
    zh: '初诊及按需补充检查在华停留参考，不含手术和治疗，不与抵达后等待相加。',
    en: 'Stay for consultation with testing if needed. Excludes treatment. Do not add the arrival interval.',
  },
  ...officeSheets,
  xhBeam:ordinaryBeam,
  ...courseSources,
  ...consultationDepartments,
  ...internationalVisits,
  ...clinicalResources,
  ...Object.fromEntries(Object.entries(clinicalServices).map(([id, service]) => [id, {
    ...service, match: service.indication,
  }])) as { [K in keyof typeof clinicalServices]: typeof clinicalServices[K] & { match: (s: string) => boolean } },
  ...technology,
  ...cohorts,
  ...departmental,
  ...dentalDirectory,
  cnMisFusion: {
    facts:['clinicalFamily','inpatient','institution'] as const,
    url: 'https://pmc-oa-opendata.s3.amazonaws.com/PMC10088165.1/PMC10088165.1.xml',
    match: (s: string) =>
      applies('fusion', s) && !/多节段|双节段|两节段|[二两2三3]个?节段|multi[ -]?level/i.test(s),
    verify: [
      '103eligiblepatientswithLDDwhounderwentBE-LIF(n=46)andMIS-TLIF(n=57)',
      'August2020–March2021',
      'single-segmentlumbar',
      'Hospitalizationcosts(RMB)66813.68±3734.7958968.95±4757.98',
    ],
    zh: '2023 年中国单节段腰椎退变研究，2020–2021 年住院均费，双通道内镜融合 66,813.68 元、微创经椎间孔融合 58,968.95 元。仅供历史比较，不适用单纯减压或外籍报价',
    en: 'China 2023 single-level lumbar study, 2020–21 mean admission costs CNY 66,813.68 for BE-LIF and 58,968.95 for MIS-TLIF. Not decompression alone or an international price',
  },
  cnTeld: {
    facts:['clinicalFamily','inpatient','institution'] as const,
    url: 'https://pmc-oa-opendata.s3.amazonaws.com/PMC11751196.1/PMC11751196.1.xml',
    match: (s: string) =>
      applies('decompression', s) && /椎间孔镜|TELD|transforaminal endoscop/i.test(s),
    verify: [
      'January2019toDecember2020',
      'gradeIdegenerative',
      'averagetotalhospitalizationcostofTELD(groupA)was11,692.26±3508.74ChineseYuan(CNY)',
    ],
    zh: '安徽医科大学附属医院团队研究，2019–2020 年腰椎间盘突出合并 I 度退变性滑脱人群，经椎间孔镜摘除组平均住院费 11,692.26 元。仅作特定人群历史参考',
    en: 'Anhui Medical University study, 2019–20. Disc herniation with grade I degenerative spondylolisthesis, mean TELD admission CNY 11,692.26. Historical cohort only',
  },
  cnPeld: {
    facts:['clinicalFamily','inpatient','institution'] as const,
    url: 'https://pmc-oa-opendata.s3.amazonaws.com/PMC9251283.1/PMC9251283.1.xml',
    match: (s: string) =>
      applies('decompression', s) && /椎间孔镜|PELD|endoscopic lumbar discectomy/i.test(s),
    verify: [
      'fromOctober2015toOctober2017',
      'single‐levelLLDH',
      'PELDgroup(8319.2±2688.1CNY)',
      'totalhospitalizationcost',
    ],
    zh: '中国 2015–2017 年单节段巨大腰椎间盘突出研究，经皮内镜摘除组住院均费 8,319.20 元。特定病例历史资料，不含融合术对照',
    en: 'China, 2015–17 single-level large lumbar disc herniation study. Mean PELD admission CNY 8,319.20. Historical cohort, not fusion',
  },
  cnTrialNhl: {
    url: 'https://pmc-oa-opendata.s3.amazonaws.com/PMC7444226.1/PMC7444226.1.xml',
    match: (s: string) =>
      cart.test(s) && /非霍奇金|大\s*B\s*细胞|NHL|DLBCL|non[ -]?hodgkin|large B.cell/i.test(s),
    verify: [
      'fromJuly2015toMay2019',
      'theCAR-Tproductisfree',
      'NHL,n=34',
      'US$5,707(rangeUS$1,861–120,029)intheNHLcohort',
    ],
    zh: '2015–2019 年中国临床试验，CAR-T 制剂免费。34 名非霍奇金淋巴瘤患者住院费中位数 5,707 美元。严禁当作全程价或与商业药价相加',
    en: 'China 2015–19 trial with free CAR-T product, 34 non-Hodgkin lymphoma patients. Median inpatient cost USD 5,707. Never use as a full quote or add to a commercial product price',
  },
  shRelmaIntl: {
    component:publishedRelmaComponent,
    facts:['delivery', 'contact'] as const,
    url: relmaPage,
    // A drug bulletin may be requested by the verified patient intake.
    // Generic retrieval must not seed a drug choice in a lymphoma report.
    match: (_s:string)=>false,
    verify: [
      'Carteyva®(relmacabtageneautoleucel,relma-cel)',
      'threeindicationsinadultpatients:',
      'relapsedorrefractorylargeB-celllymphoma(r/rLBCL)',
      'relapsedorrefractoryfollicularlymphoma(r/rFL)',
      'relapsedorrefractorymantlecelllymphoma(r/rMCL)',
    ],
    zh:'嘉会国际医院成人瑞基奥仑赛国际患者药费公告，仅限药品。',
    en:'International relma-cel medication notice at Jiahui. Drug only.',
  },
  shJiahui: {
    url: 'https://www.jiahui.com/service/19',
    match: (s: string) => cart.test(s) && /淋巴瘤|骨髓瘤|lymphoma|myeloma|DLBCL/i.test(s),
    verify: [
      '已完成治疗并顺利出院的外籍淋巴瘤及骨髓瘤患者',
      'CAR-T费用主要包括药品费用和非药品费用两部分',
      '在嘉会国际肿瘤中心进行CAR-T治疗可通过商保、自费等方式结算',
    ],
    zh: '上海嘉会国际肿瘤中心公开资料有外籍淋巴瘤和骨髓瘤患者案例，支持商保、自费。CAR-T 费用分为药品和其他医疗服务两部分',
    en: 'Jiahui International Cancer Center, Shanghai. International lymphoma and myeloma cases, self-pay or private insurance. Request product and non-drug quotes separately',
  },
  cnOropharynx: {
    url: 'https://pmc-oa-opendata.s3.amazonaws.com/PMC8380358.1/PMC8380358.1.xml',
    match: (s: string) => /口咽癌|口咽鳞癌|oropharyn/i.test(s) && /质子|proton|IMPT/i.test(s),
    verify: [
      'Optimizingoropharyngealcancermanagement',
      'costofIMPTwasestimatedasbeing$50,000basedontherelevantchargestandardappliedinShanghai',
    ],
    zh: '2021 年中国口咽癌经济学研究以 50,000 美元作为调强质子治疗成本假设。限该研究模型，不是医院现价或鼻咽癌报价',
    en: 'China 2021 oropharyngeal cancer economic model assumed USD 50,000 for IMPT. Neither a current quote nor a nasopharyngeal benchmark',
  },
  usLung: {
    url: 'https://tlcr.amegroups.org/article/view/20754/html',
    match: (s: string) =>
      /非小细胞肺癌|NSCLC|non[ -]?small cell lung/i.test(s) && /质子|proton/i.test(s),
    verify: [
      '2014Medicarenon-facilityreimbursementrates',
      'PBT,IMRT,and3DCRTwas$41,061.80,$23,893.83,and$16,730.37',
      'locallyadvancednon-smallcelllungcancer',
    ],
    zh: '美国非小细胞肺癌研究按 2014 年 Medicare 费率模拟，局部晚期质子照射初始成本 41,061.80 美元。不能作为自费总额或个人分期依据',
    en: 'US model for locally advanced NSCLC, initial proton radiation cost USD 41,061.80 at 2014 Medicare rates. No individual staging or self-pay quote',
  },
  ukLung: {
    url: 'https://drjameswilson.co.uk/treatments/proton-beam-therapy/',
    match: (s: string) => /肺癌|肺腺癌|NSCLC|lung cancer/i.test(s) && /质子|proton/i.test(s),
    verify: [
      'ProtonBeamTherapyforLungCancerUK',
      'ProtonInternationalLondon',
      'Thisincludesyourinitialconsultation,treatmentplanningscans,thefullcourseofprotontherapy,chemotherapy,immunotherapyifneededandfollow-upappointments',
    ],
    zh: '英国伦敦 James Wilson 医生私诊肺癌质子方案参考 50,000–100,000 英镑，含初诊、计划、疗程、随访及按需系统治疗，不可与单纯照射费直接比价',
    en: 'London private practice, James Wilson, lung cancer proton care GBP 50,000–100,000. Includes initial consultation, planning, treatment, follow-up and systemic therapy as needed. Not irradiation alone',
  },
  sgArch: {
    url: 'https://casadental.com.sg/all-on-4-dental-implants-cost/',
    match: (s: string) => implantPlan(s) && applies('fixedArch', s),
    verify: [
      'CasaDental',
      'Thepackageincludestheimplants,full-archprosthesis,same-daytemporaryteethwheresuitable,medicationsandpost-opreviews',
      'Casesneedingfiveorsiximplantscostmore',
    ],
    zh: '新加坡 Casa Dental 单颌四植体套餐 20,000 新币起，另计 GST。含植体、整颌修复、适用时的临时牙、用药和术后复诊。未抵扣补贴',
    en: 'Singapore Casa Dental four implants per arch from SGD 20,000 plus GST. Includes implants, prosthesis, temporaries if suitable, medicines and reviews. No subsidies deducted',
  },
  usArch: {
    url: 'https://drstoute.com/service/hybridge-dental-implants/',
    match: (s: string) => implantPlan(s) && applies('fixedArch', s),
    verify: [
      'Crofton,MD21114',
      'whenyouneedfourimplantsandnoextractionsorbonegrafts',
      'fourimplantsandafinalbridgewithacobalt-chromeframeworkandPMMAteeth',
      '*Estimate.',
    ],
    zh: '美国马里兰 Stoute Dental 估价，单颌四枚植体含钴铬支架及 PMMA 终桥 18,000 美元，不含拔牙、植骨及氧化锆升级',
    en: 'Stoute Dental, Maryland · USD 18,000 estimated per arch for four implants and a CoCr/PMMA final bridge. Excludes extractions, grafts and zirconia upgrade',
  },
  sdProton: {
    url: 'https://www.jinan.gov.cn/col57650/art/2024/art_57650_4974000.html',
    match: (s: string) => /质子|proton/i.test(s),
    verify: [
      '山东省质子中心',
      '发布日期：2024-04-04',
      '目前收费标准为一个疗程27万元',
      '还未纳入医保范畴',
    ],
    zh: '济南市政府 2024 年报道，山东省质子中心当时单疗程收费 27 万元。未核国际患者适用范围、配套费用及现价',
    en: 'Jinan government, 2024 · Shandong Proton Center, historical CNY 270,000 per course. Current fees, extras and international eligibility unknown',
  },
  sgProton: {
    url: 'https://www.singhealth.com.sg/news/patient-care/new-therapy-for-patients-with-cancer-in-sensitive-areas-of-body',
    match: (s: string) => /质子|proton/i.test(s),
    verify: [
      '10May2023',
      'MountElizabethNovenaHospital(MNH)',
      'Treatmentwillcostabout$60,000-$70,000atMNH',
      'protonbeamtherapy',
    ],
    zh: 'SingHealth 2023 年转载，新加坡伊丽莎白诺维娜医院质子治疗约 60,000–70,000 新币，历史报道，不含碳离子对照，外籍全程报价另核',
    en: 'SingHealth, May 2023 · Mount Elizabeth Novena Hospital proton therapy, about SGD 60,000–70,000. Historical report only, not carbon ion or an international quote',
  },
  sgImplant: {
    url: 'https://www.moh.gov.sg/managing-expenses/bills-and-fee-benchmarks/guide-to-dental-treatment-costs/',
    match: (s: string) => implantPlan(s),
    verify: [
      'Crown(Capping)-SingleUnitImplantwithCrown-PerUnitFullDenture-PerArch',
      'NationalDentalCentreofSingapore',
      'averagefeesfortheperiodfrom1January',
      'exclusiveofGST',
    ],
    zh: '新加坡卫生部 2025 年平均费，国家牙科中心单颗含冠 5,568 新币，未含 GST，不能乘算全颌费用',
    en: 'Singapore MOH 2025 · NDCS mean SGD 5,568 for a single implant with crown excluding GST. Do not multiply for arch costs',
  },
  ukFusion: {
    url: 'https://www.londonspine.com/spine-surgery-cost-uk/',
    match: (s: string) => spine.test(s) && applies('fusion', s),
    verify: [
      'PrivateBackSurgeryPrices',
      'Minimallyinvasivetransforaminallumbarinterbodyfusion(MIS-TLIF)',
    ],
    zh: '英国 London Spine 2026 年微创腰椎经椎间孔椎体间融合起价 23,000 英镑，非单纯减压或全程报价',
    en: 'London Spine 2026 · MIS-TLIF from GBP 23,000, not decompression alone or a full episode quote',
  },
  pkuAbdomen: {
    url: 'https://www.bjcancer.org.cn/Html/Departments/Main/DoctorTeam_1233.html',
    match: (s: string) => particle(s) && /胰腺|前列腺|pancrea|prostate/i.test(s),
    verify: [
      '放射治疗科-北京大学肿瘤医院',
      '耿建昊职称：副主任医师',
      '专长于肠癌、胃癌、胰腺癌、胆道肿瘤、前列腺癌',
    ],
    zh: '北京大学肿瘤医院放射治疗科 · 耿建昊，胰腺及前列腺肿瘤，仅供放疗评估，未核实粒子治疗服务或出诊',
    en: 'Peking University Cancer Hospital · Geng Jianhao, pancreatic and prostate tumours. Radiotherapy review only. Particle services and appointments unconfirmed',
  },
  pkuHead: {
    url: 'https://www.bjcancer.org.cn/Html/Departments/Main/DoctorTeam_1233.html',
    match: (s: string) =>
      (particle(s) || /放疗|放射治疗|radiotherapy|radiation therapy|\bIMRT\b/i.test(s)) &&
      (oropharyngealCancer.test(s)||/鼻咽|头颈|口咽|head.{0,8}neck|nasopharyn|oropharyn/i.test(s)),
    verify: ['放射治疗科-北京大学肿瘤医院', '孙艳职称：副教授主任医师', '擅长：头颈和食道肿瘤'],
    zh: '北京大学肿瘤医院放射治疗科 · 孙艳，头颈肿瘤，仅供放疗评估，未核实粒子治疗服务或出诊',
    en: 'Peking University Cancer Hospital · Sun Yan, head and neck tumours. Radiotherapy review only. Particle services and appointments unconfirmed',
  },
  pkuThorax: {
    url: 'https://www.bjcancer.org.cn/Html/Departments/Main/DoctorTeam_1233.html',
    match: (s: string) => particle(s) && /肺癌|lung cancer/i.test(s),
    verify: ['放射治疗科-北京大学肿瘤医院', '余荣职称：主任医师', '擅长：胸部肿瘤（肺癌及食管癌）'],
    zh: '北京大学肿瘤医院放射治疗科 · 余荣，肺癌等胸部肿瘤，仅供放疗评估，未核实粒子治疗服务或出诊',
    en: 'Peking University Cancer Hospital · Yu Rong, thoracic tumours including lung cancer. Radiotherapy review only. Particle services and appointments unconfirmed',
  },
  pkuBreast: {
    url: 'https://www.bjcancer.org.cn/Html/Departments/Main/DoctorTeam_1233.html',
    match: (s: string) => particle(s) && /乳腺|breast/i.test(s),
    verify: ['放射治疗科-北京大学肿瘤医院', '铁剑职称：副主任医师', '主要从事早期乳腺癌的辅助放疗'],
    zh: '北京大学肿瘤医院放射治疗科 · 铁剑，乳腺癌放疗，仅供放疗评估，未核实粒子治疗服务或出诊',
    en: 'Peking University Cancer Hospital · Tie Jian, breast radiotherapy. Radiotherapy review only. Particle services and appointments unconfirmed',
  },
  shPancreas: {
    url: 'https://news.fudan.edu.cn/2019/0918/c1172a99335/page.htm',
    match: (s: string) => particle(s) && /胰腺|pancrea/i.test(s),
    verify: [
      '复旦大学附属肿瘤医院（浦东院区）',
      '浦东院区和质子重离子医院的深度融合',
      '重点探索质子重离子放疗在胰腺癌治疗中的价值和疗效评估',
    ],
    zh: '复旦大学 2019 年资料，附属肿瘤医院浦东院区与质子重离子医院的胰腺癌联合研究方向，不代表个人适用或常规接诊',
    en: 'Fudan University 2019, Pudong campus and particle center research collaboration on pancreatic cancer. Individual suitability and current access unknown.',
  },
  shHeadNeck: {
    url: 'https://mcgovern.life.tsinghua.edu.cn/ch/infoshow-2522.html',
    match: (s: string) =>
      particle(s) && /鼻咽|头颈|口咽|nasopharyn|head.{0,6}neck|oropharyn/i.test(s),
    verify: [
      '陆嘉德教授',
      '质子重离子放射治疗的临床应用',
      '头颈部、中枢神经肿瘤的多学科综合治疗',
      '上海市质子重离子医院',
    ],
    zh: '清华大学 2023 年讲者资料，陆嘉德教授，头颈肿瘤多学科治疗和粒子放疗相关经历，接诊另核',
    en: 'Tsinghua 2023 speaker profile, Prof Lu Jiade, head and neck multidisciplinary care and particle therapy experience. Confirm current availability.',
  },
  qmuEndoscopy: {
    url: 'https://www.qmu.edu.cn/2024/0206/c346a178631/page.htm',
    match: (s: string) => spine.test(s) && /椎间孔镜|endoscop|PELD/i.test(s),
    verify: ['齐医附属二院', '简式椎间孔镜', '一周内即可康复出院', '乔洪旺'],
    zh: '齐医附属二院乔洪旺团队介绍的简式椎间孔镜案例可在一周内出院，仅为案例，不能据此安排返程或推算融合术时长',
    en: 'Qiqihar Medical University Second Hospital, Qiao Hongwang. Selected endoscopy cases with discharge within one week. Not fusion or travel guidance.',
  },
  jlFixedSix: {
    facts:['delivery', 'direction','component'] as const,
    url: 'https://jdkq.jlu.edu.cn/info/1007/3908.htm',
    match: (s: string) => implantPlan(s) && /六颗|六枚|6颗|6枚|all[ -]?on[ -]?6/i.test(s),
    verify: [
      '吉林大学口腔医院',
      '2024-01-20',
      '6颗种植体支持的半口固定义齿为例，约4-5万元通常可完成常规治疗',
      '即刻修复（戴牙），其费用另算',
    ],
    zh: '吉林大学口腔医院 2024 年六颗植体半口固定修复示例约 4–5 万元，即刻修复另计，不能套用四颗方案',
    en: 'Jilin University 2024 example, CNY 40,000–50,000 per six-implant fixed arch. Immediate restoration extra. Not a four-implant price.',
  },
  sgDrug: {
    url: 'https://www.singhealth.com.sg/news/patient-care/second-cell--tissue-and-gene-therapy-product-for-aggressive-bloo',
    match: (s: string) => cart.test(s) && /淋巴瘤|lymphoma/i.test(s),
    verify: [
      '12Sep2025',
      'axicabtageneciloleucel(Yescarta)',
      'BotharereportedlysoldinSingaporeatapproximatelyUS$375,000(S$481,000)pertreatment',
    ],
    zh: '新加坡 SingHealth 2025 年转载报道中的产品参考价约 48.1 万新元，未核国际患者全程费用和补助资格',
    en: 'SingHealth, 2025 media report, approximately SGD 481,000 per treatment product. Full care costs and subsidy eligibility unverified.',
  },
  usCourse: {
    url: 'https://api.openalex.org/works/W4401439493?select=doi,title,abstract_inverted_index,publication_year',
    match: (s: string) => cart.test(s) && /淋巴瘤|lymphoma|DLBCL/i.test(s),
    verify: [
      '271commerciallyinsuredpatients',
      'B-celllymphoma',
      '41daysbeforeto154daysafter',
      'Mediantotalcostswere$608100',
      'mediancostofCAR-Ttherapyproductswas$402500',
    ],
    zh: '美国 2024 年研究，271 名商业保险 B 细胞淋巴瘤患者。回输前 41 天至后 154 天总费用中位数 608,100 美元，已包括产品，非自费报价',
    en: 'US study (2024), 271 commercially insured B-cell lymphoma patients, median total USD 608,100 from 41 days before through 154 days after CAR-T, including product. Not a cash quote.',
  },
  cmsSchema: {
    url: 'https://raw.githubusercontent.com/CMSgov/hospital-price-transparency/master/README.md',
    match: () => false,
    verify: [
      'HospitalPriceTransparency',
      '45CFRPart180',
      'machine-readablefilecontainingalistofallstandardcharges',
      '§180.50',
    ],
    zh: '美国 CMS 官方医院收费公开规范及机器可读格式',
    en: 'CMS hospital standard charge file specifications',
  },
  nhsIndex: {
    url: 'https://www.data.gov.uk/collections/people/nhs-england-waiting-times',
    match: () => false,
    verify: ['NHSEnglandReferraltoTreatmentwaitingtimes', 'NHSEnglandWaitingListMinimumDataset'],
    zh: '英国国家数据目录，英格兰转诊等候数据入口更新日期 ',
    en: 'UK National Data Library, England RTT index updated ',
  },

  jointSupply: {
    url: 'https://ybj.wuhu.gov.cn/gzdt/8673970.html',
    match: joint,
    verify: [
      '2021年9月人工关节',
      '髋关节平均价格从3.5万元下降至7000元左右，膝关节平均价格从3.2万元下降至5000元左右',
    ],
    zh: '芜湖医保局回顾首次集采，髋、膝假体历史均价分别约 7000、5000 元，仅耗材，不能叠加到手术套餐',
    en: 'Wuhu HSA, historical first procurement averages for hip and knee implants, about CNY 7,000 and 5,000 respectively. Supplies only. Do not add to packages.',
  },
  spineSupply: {
    url: 'https://www.hlj.gov.cn/hlj/c107857/202306/c00_31637650.shtml',
    match: (s: string) => spine.test(s) && /胸腰|腰椎|lumbar/i.test(s),
    verify: [
      '胸腰椎后路固定融合术相关耗材平均每套价格从33000元下降至4500元左右',
      '胸腰椎微创手术相关耗材平均每套价格从近40000元下降至5600元左右',
    ],
    zh: '黑龙江 2023 年集采，胸腰椎后路固定融合及微创耗材曾分别约 4500、5600 元每套，不能相加或套用到个人',
    en: 'Heilongjiang 2023 procurement, historical averages per thoracolumbar kit, about CNY 4,500 for posterior fixation and fusion and 5,600 for minimally invasive surgery. Separate groups, not patient quotes.',
  },
  dentalSupply: {
    facts:['component'] as const,
    url: 'https://www.nhsa.gov.cn/art/2024/1/12/art_109_11954.html',
    match: (s: string) => implantPlan(s),
    verify: [
      '种植体系统',
      '中选价格区间为548元—1855元',
      '牙冠价格区间为100元—656元',
      '2024年1月12日',
    ],
    zh: '国家医保局 2024 年公开资料，种植体系统 548–1855 元，牙冠 100–656 元。单项耗材，不能直接推算整颌价格',
    en: 'NHSA 2024 procurement ranges in CNY, 548–1,855 per implant system and 100–656 per crown. Do not extrapolate to an arch.',
  },
  headNeckExternalTime: {
    timing:{kinds:['course','cadence'],accepts:(s:string,d:string)=>/外照射|调强放疗|调强放射治疗|external[ -]beam|IMRT|conventional (?:radiation|radiotherapy)/i.test(s)
      && !/术后|术前|再照射|姑息|质子|重离子|同步放化疗|SABR|SBRT|IMPT|postoperative|preoperative|proton|carbon[ -]?ion|re[ -]?irradiation|hypofraction|palliat/i.test(d+' '+s)} as const,
    url:'https://flipbooks.leedsth.nhs.uk/LN000246.pdf',pages:[5],
    match:(s:string)=>oropharyngealCancer.test(s) && /外照射|放射治疗|放疗|IMRT|radiotherapy|radiation therapy|external[ -]beam/i.test(s),
    verify:['Radiotherapytotheheadandneckisusuallygivenoverfourtosevenweeks','Treatmentisusuallygivendaily,MondaytoFriday'],
    zh:'利兹教学医院的头颈部放疗患者资料介绍，照射一般为4至7周，通常工作日每天一次。仅为照射阶段的一般参考，不能代替个人处方或在华行程。',
    en:'Leeds Teaching Hospitals describes a usual head and neck radiotherapy course of 4–7 weeks, generally once each weekday. This refers to treatment, not an individual prescription or length of stay.',
  },
  npcExternalTime: {
    timing:{kinds:['course','cadence'], accepts:(s:string,d:string)=>imrt.test(s)&&primary(d+' '+s)} as const,
    url: 'https://www.cancerresearchuk.org/about-cancer/nasopharyngeal-cancer/treatment/radiotherapy/external',
    match: (s: string) => /鼻咽|nasofaring|nasopharyn/i.test(s) && /IMRT|调强/i.test(s),
    verify: ['nasopharyngealcancer', 'IMRT', 'fromMondaytoFriday', 'between5and7weeks'],
    zh: '英国癌症研究中心介绍鼻咽癌常规外照射一般为5至7周，通常工作日每天一次。仅指照射阶段，不代表个人处方、医院排期或在华天数。',
    en: 'Cancer Research UK describes a typical nasopharyngeal external beam course of 5–7 weeks, usually once each weekday. This is not an individual schedule or a travel estimate.',
  },
  archTime: {
    timing:{kinds:['course'], accepts:(s:string)=>loadedArch(s)&&!/局部|临时修复为止|provisional only|partial arch/i.test(s)} as const,
    url: 'https://www.ebi.ac.uk/europepmc/webservices/rest/PMC7391463/fullTextXML',
    match: (s:string) => /半口|全口|全牙弓|full.arch|all[ -]on/i.test(s) && /即刻负重|immediate[ -]loading|carga imediata|pembebanan segera/i.test(s),
    verify: ['10.1186/s40729-020-00232-8','immediateloading','fourtosixdental','Finalrestorationwasperformedaftera3to6monthshealingperiod'],
    zh: '单中心研究中，无牙颌全弓即刻负重从临时桥至最终修复间隔3至6个月。该研究流程不代表个人疗程或连续在华时长。',
    en: 'A single-centre full-arch immediate loading study in edentulous jaws reported 3–6 months from the provisional bridge to final restoration. Study protocol only, not individual timing or length of stay.',
  },
  implantLoadingTime: {
    timing:{kinds:['phase'], accepts:(s:string)=>!/不(?:做|考虑|建议|采用)?即刻负重|without immediate loading/i.test(s)} as const,
    url: 'https://network.iti.org/academy/consensus-database/consensus-statement/-/consensus/implant-placement-and-loading-protocols/1802',
    match: (s: string) => /即刻负重|immediate[ -]loading|carga imediata|pembebanan segera/i.test(s),
    verify: ['Immediateloading:', 'prosthesisinocclusion', 'within1weeksubsequenttoimplantplacement'],
    zh: '国际口腔种植学会将即刻负重界定为植入后一周内连接参与咬合的修复体。仅指负重阶段，不能推断最终修复时间、适用性或在华天数。',
    en: 'The ITI definition of immediate loading refers to connection in occlusion within one week of placement. It does not establish the final restoration date, eligibility or length of stay.',
  },
  dentalTime: {
    timing:{kinds:['phase','cadence'],accepts:(s:string)=>/常规|conventional|convencionai|konvensional/i.test(s)&&!/即刻|immediate|imediata|segera/i.test(s)} as const,
    url: 'https://news.smu.edu.cn/info/1019/4837.htm',
    match: (s: string) => implantPlan(s),
    verify: ['吴补领', '一般需要经过3-6个月的愈合时间', '常规种植修复大概需要复诊4-6次'],
    zh: '南方医科大学科普，常规种植愈合可需 3–6 个月，复诊约4至6次。不能据此安排即刻负重或推断停留时间',
    en: 'Southern Medical University, conventional healing may take 3–6 months with about 4–6 visits. This does not determine immediate loading or travel duration.',
  },
  pkuSpine: {
    url: 'https://english.pkuph.cn/ClinicalDepartments_detail/155.html',
    match: (s: string) => spine.test(s),
    verify: [
      "SpinalSurgery_PekingUniversityPeople'sHospital",
      'micro-endoscopicdiscectomy',
      'interbodyfusion',
      'ExpertsLiuHaiying',
    ],
    zh: '北京大学人民医院脊柱外科，科室介绍包括显微内镜椎间盘切除及椎间融合，专家名录含 Liu Haiying',
    en: 'Peking University People’s Hospital, Spinal Surgery. Department lists micro-endoscopic discectomy and interbody fusion. Faculty includes Liu Haiying.',
  },
  shInternational: {
    timing:{kinds:['course'],accepts:(s:string)=>cart.test(s)} as const,
    facts:['contact','delivery','followup'] as const,
    url: 'https://english.shanghai.gov.cn/en-Latest-WhatsNew/20250523/1b9d2a15fcaf4b73a938460ea0a60b06.html',
    match: (s: string) => cart.test(s),
    verify: [
      'ShanghaiSinoUnitedHospital',
      'internationalCAR-Tcelltherapycenter',
      'ZhouLili,thedirectorofhematology',
      '23-daytreatmentpackage',
      'cellcollection,preparation,infusion,andrehabilitation',
    ],
    zh: '上海市政府 2025 年报道，上海曜影医院国际 CAR-T 中心提供采集、制备、回输与康复服务。实际安排需结合病情。',
    en: 'Shanghai government, 2025. Shanghai SinoUnited Hospital international CAR-T centre. Collection, preparation, infusion and recovery. Individual schedules vary.',
  },
  hnHeme: {
    url: 'https://muhn.edu.cn/info/9222/151182.htm',
    match: (s: string) => cart.test(s) && /淋巴瘤|lymphoma/i.test(s),
    verify: [
      '海南医科大学',
      '第二附属医院血液科',
      'CAR-T联合自体造血干细胞移植术治疗淋巴瘤',
      '李丽梅主任医师、胡利华主治医师及血液科移植团队',
    ],
    zh: '海南医科大学第二附属医院，李丽梅、胡利华团队淋巴瘤联合治疗个案，非通用方案',
    en: 'Second Affiliated Hospital of Hainan Medical University, Li Limei and Hu Lihua. Individual lymphoma combination treatment case only.',
  },
  cartTime: {
    facts:['assessment','followup'] as const,
    timing:{kinds:['course'],accepts:(s:string)=>cart.test(s)} as const,
    url: 'https://kexie.dhu.edu.cn/2022/0208/c16075a293384/page.psp',
    match: (s: string) => cart.test(s),
    verify: ['东华大学科学技术协会', 'CAR-T细胞治疗大约需要5周', '适应证评估', '疗效评估'],
    zh: '东华大学科普介绍的流程约 5 周，起止范围因方案而异，不能换算为住院天数',
    en: 'Donghua University overview, about five weeks for the process described. Scope varies. This is not inpatient duration.',
  },
  cartPolicy: {
    facts:['component'] as const,
    url: 'https://jrj.wuhan.gov.cn/ztzl_57/xyrd/bxy/202611/t20261126_2885268.shtml',
    match: (s: string) => cart.test(s),
    verify: [
      '瑞基奥仑赛注射液',
      '该产品进入医保前定价129万元／支',
      '纳入后医保支付标准为28.86万元／支',
    ],
    zh: '武汉市政府部门转载的瑞基奥仑赛医保政策资料，原定价和医保支付标准均不可当作国际自费报价',
    en: 'Wuhan government policy coverage of relmacabtagene. Neither earlier list price nor insurance reimbursement establishes international cash cost.',
  },
  protonTime: {
    timing:{kinds:['course','cadence'],accepts:(s:string)=>/质子|proton/i.test(s)} as const,
    url: 'https://news.hust.edu.cn/info/1002/50630.htm',
    match: (s: string) => /质子|proton/i.test(s),
    verify: ['华中科技大学', '质子治疗', '一般需每周治疗5天，持续5～7周', '严格的适应症'],
    zh: '华中科技大学介绍的质子分次照射示例为每周 5 天、持续 5–7 周，须按病种和计划另核',
    en: 'HUST proton example, five days a week over 5–7 weeks. Disease and regimen determine timing.',
  },
  shBreastPelvic: {
    url: 'https://shmc.fudan.edu.cn/news/2025/0210/c1893a144111/page.htm',
    match: (s: string) => particle(s) && /乳腺|前列腺|breast|prostate/i.test(s),
    verify: [
      '章青，主任医师，上海市质子重离子医院腹盆腔肿瘤科主任',
      '前列腺、乳腺及骨软组织等肿瘤的质子重离子治疗新技术',
    ],
    zh: '复旦大学 2025 年介绍，上海市质子重离子医院章青，研究方向包括前列腺及乳腺肿瘤',
    en: 'Fudan University 2025 profile, Dr Zhang Qing at Shanghai Proton and Heavy Ion Center, with interests in prostate and breast tumors.',
  },
  shLung: {
    url: 'https://news.fudan.edu.cn/2017/0109/c5a55470/page.htm',
    match: (s: string) => particle(s) && /肺癌|lung cancer/i.test(s),
    verify: ['质子重离子医院放射治疗科主任傅深教授', '针对肺小结节类早期肺癌的重'],
    zh: '复旦大学 2017 年报道，傅深教授介绍的肺小结节类早期肺癌重离子项目，仅历史资料',
    en: 'Fudan University 2017 report, Prof Fu Shen on carbon ion treatment for early lung cancer with small nodules. Historical only.',
  },
  tjuJoint: {
    url: 'https://mstu.tju.edu.cn/info/1165/3826.htm',
    match: joint,
    verify: [
      '刘军职称：主任医师',
      '天津市天津医院关节外科中心',
      '人工全髋、全膝关节置换术',
      '机器人辅助人工全膝关节置换术',
    ],
    zh: '天津市天津医院关节外科中心 · 刘军主任医师 · 人工髋膝置换及机器人辅助全膝置换',
    en: 'Tianjin Hospital · Dr Liu Jun · Hip and knee replacement, robotic knee replacement',
  },
  tjuSpine: {
    url: 'https://mstu.tju.edu.cn/info/1165/3839.htm',
    match: (s: string) => spine.test(s),
    verify: [
      '徐宝山职称：主任医生',
      '天津市天津医院，微创脊柱外科',
      '椎间孔镜',
      '腰椎间盘切除融合术',
    ],
    zh: '天津市天津医院微创脊柱外科 · 徐宝山 · 椎间孔镜、腰椎间盘切除融合',
    en: 'Tianjin Hospital · Dr Xu Baoshan · Endoscopic spine surgery and lumbar fusion',
  },
  nkHeme: {
    url: 'https://medical.nankai.edu.cn/2023/0406/c6621a508564/page.htm',
    match: (s: string) => cart.test(s),
    verify: ['吕海容职称：主任医师', '天津市第一中心医院血液科', 'CAR-T细胞等生物免疫治疗'],
    zh: '天津市第一中心医院血液科 · 吕海容主任医师 · CAR-T 为研究方向，预约前请先向血液科了解能否接诊',
    en: 'Tianjin First Central Hospital · Dr Lyu Hairong · CAR-T research interest. Verify indication and service eligibility',
  },
  xmuDental: {
    url: 'https://xah.xmu.edu.cn/info/1050/1571.htm',
    match: (s: string) => dental.test(s) && /种植|植体|implant|all[ -]?on/i.test(s),
    verify: [
      '厦门大学附属翔安医院口腔科',
      '李健主任医师',
      '无牙颌种植固定修复',
      '半口/全口即刻负重',
    ],
    zh: '厦门大学附属翔安医院口腔科 · 李健主任医师 · 无牙颌固定修复、半口及全口种植',
    en: 'Xiang’an Hospital of Xiamen University · Dr Li Jian · Fixed full-arch and edentulous rehabilitation',
  },
  shParticle: {
    url: 'https://shmc.fudan.edu.cn/news/2025/0509/c1891a145294/page.htm',
    match: particle,
    verify: ['上海市质子重离子医院', '鼻咽癌', '头颈', '肺癌', '前列腺癌', '乳腺癌', '胰腺癌'],
    zh: '上海市质子重离子医院 · 既往粒子放疗收治病种资料，不代表个人适用',
    en: 'Fudan University · Shanghai Proton and Heavy Ion Center · Historical patient groups, individual eligibility unknown',
  },
  nhsa: {
    url: 'https://www.nhsa.gov.cn/art/2026/5/8/art_14_20425.html',
    match: particle,
    verify: ['国家医疗保障局', '政府指导价', '质子全疗程约17万、重离子20万以内'],
    zh: '国家医保局 · 粒子放疗政府指导价政策背景，不能据此推算全程医疗总额',
    en: 'NHSA · Particle therapy pricing policy, not a total care estimate',
  },
  cms: {
    url: 'https://www.cms.gov/priorities/key-initiatives/hospital-price-transparency/hospitals',
    match: () => false,
    verify: [
      'machine-readabledigitalfile',
      'discountedcashprices',
      'payer-specificnegotiatedcharges',
    ],
    zh: '美国 CMS 价格公开规范，仅监测政策',
    en: 'CMS policy monitor only',
  },
  nhs: {
    url: 'https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/rtt-data-2026-27/',
    match: () => false,
    verify: [
      'ReferraltoTreatmentWaitingTimesData2026-27',
      'IncompleteCommissioner',
      'IncompleteProvider',
    ],
    zh: '英格兰 NHS 等候数据目录，不代表手术排期',
    en: 'England RTT index only',
  },
  qdLatest: {
    url: 'https://qd3y.cn/xxgk.aspx?typeid=43',
    match: (s: string) => cart.test(s),
    verify: [],
    zh: '',
    en: '',
  },
}
export type Monitor = keyof typeof monitors
// Public biographies and department pages identify a clinical contact.
// Their scope is narrower than the treatment and fee catalogues.
export function profileSource(id:'pkuHead'|'pkuSpine'|'tjuSpine'|'tjuJoint'){
  const {url,zh,en}=monitors[id]
  return {url,zh,en}
}
export const retiredRefs: Monitor[] = ['cms', 'nhs', 'qdLatest']
export const monitorIds = (Object.keys(monitors) as Monitor[]).filter(
  (id) => !retiredRefs.includes(id),
)
// Dated tariffs and published historical averages have different validity
// windows. Enforce the same window when reading the cache and reopening a
// report, including before the next collection job runs after New Year.
function withinPeriod(id: string, printedYear: number, current: number) {
  return id === 'ukFusion' ? printedYear === current :
    id === 'sgImplant' ? printedYear < current && printedYear >= current - 3 : true
}
export function benchmarkInDate(row:Pick<Ref,'id'|'checkedAt'|'summary'|'summaryEn'>, now = Date.now()) {
  if(row.id!=='ukFusion' && row.id!=='sgImplant')return true
  const year=new Date(now).getUTCFullYear()
  const checked=new Date(row.checkedAt).getUTCFullYear()
  const [zh,en]=[row.summary,row.summaryEn].map(v=>v?.match(/(?:^|[^\d])(20\d{2})(?!\d)/)?.[1])
  if(!en||zh!==en)return false
  return withinPeriod(row.id, Number(en), checked) && withinPeriod(row.id, Number(en), year)
}
const store = new SourceStore<Ref>(undefined, undefined, row => row.courseOffer?.published,
  (id, row) => row.id === id && monitorIds.includes(id as Monitor) &&
    evidence.shape.references.unwrap().element.safeParse(row).success &&
    approvedReference(id as Monitor, row.url) && (!isVisitTable(id)||!!reportedRate(row)) && (id!=='shRelmaIntl'||!!relmaRate(row)) && !!row.summary && !!row.summaryEn && benchmarkInDate(row))
// Compare the billed facts for both first visits and saved reports. In
// particular, a standard-clinic fee can change without a change to the
// international fee in visitRates. The collection timestamp is not a change.
export function referenceVersion(v:Ref){
  if(isVisitTable(v.id))return JSON.stringify([v.id,v.url,v.summary,v.summaryEn,reportedRate(v),
    // An issuer can change an unrelated page element on every request.
    // Compare the exact reviewed table, including the repeat visit column.
    (()=>{try{return JSON.parse(v.priceStatement??'[]')[1]}catch{return null}})()])
  if(v.id==='xhBeam')return JSON.stringify([v.id,v.url,v.digest,v.departmentProof?.url,v.departmentProof?.digest,v.summary,v.summaryEn])
  if(v.id==='shRelmaIntl')return JSON.stringify([v.id,v.url,v.digest,v.drugNotice,v.priceStatement])
  if(v.id==='shSinoCourse')return JSON.stringify([v.id,v.url,v.digest,v.courseOffer],
    (key,value)=>key==='checkedAt'?undefined:value)
  return JSON.stringify([v.id,v.url,v.summary,v.summaryEn,v.planningDays,v.stagingDays,
    v.id==='xhVision'?v.digest:undefined,v.visitRates,v.visitPairs,
    v.visitSheets?.map(s=>[s.profile,s.url])])
}

export function storedComparison(id:ComparisonSource){
  if(process.env.REPORT_PRICE_LOOKUP==='false')return
  return store.local(id)??undefined
}
// Only a registered source with an active, international self-pay
// component can initiate a separate, conditional cost example. Never
// infer a published charge from a recommendation or a search result.
export function publishedComponents(){
  if(process.env.REPORT_PRICE_LOOKUP==='false')return []
  const day=new Date(Date.now()+28800000).toISOString().slice(0,10)
  return monitorIds.flatMap(id=>{
    const adapter=monitors[id]
    if(!('component' in adapter))return []
    const local=store.local(id)
    const value=local&&adapter.component(local,day)
    return value?[value]:[]
  })
}
export function storedCellReferences(id:'imsBlood'|'imsLymphoma',withProduct=false){
  if(process.env.REPORT_PRICE_LOOKUP==='false')return []
  return [id,'shSinoCourse',...(withProduct?['shRelmaIntl']:[])].map(key=>store.local(key)).filter((v):v is Ref=>!!v)
}
export async function storedCourse(){
  if(process.env.REPORT_PRICE_LOOKUP==='false')return
  return (await store.get('shSinoCourse'))??undefined
}
// Only the currently published schedule can price both channels of a visit.
// A clinic example is not general cost evidence for all cases of a disease.
export function storedVisit(id:keyof typeof internationalVisits){
  if(process.env.REPORT_PRICE_LOOKUP==='false'||!isVisitListing(id))return
  return store.local(id)??undefined
}
async function qdData(form: string) {
  const data = await publicDocument('https://qd3y.cn/API/Handler.ashx', undefined, 'utf8', form)
  const body = JSON.parse(data.doc)
  if (body.result !== 'success' || String(body.value) !== '0') throw Error('Catalogue unavailable')
  return { ...data, message: body.message }
}
export async function qdDocument(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw Error('Invalid listing')
  const { message, checkedAt, digest } = await qdData('action=getshow&nid=' + id)
  if (
    Number(message.nid) !== id ||
    Number(message.classid) !== 43 ||
    !message.title.startsWith('药品价格公示')
  )
    throw Error('Wrong listing')
  return { doc: String(message.content), checkedAt, digest }
}
async function latest(): Promise<Ref | null> {
  const list = await qdData('action=getlist&pagenum=1&num=20&classid=43')
  const entry = list.message.List.find((row: { title: string }) =>
    row.title.startsWith('药品价格公示'),
  )
  if (!entry) return null
  const { doc, checkedAt, digest } = await qdDocument(entry.nid)
  const content = visible(doc).replace(/\s/g, '')
  if (
    !content.includes('药品名称规格剂型生产厂家零售价') ||
    !content.includes(entry.title) ||
    content.length < 10000
  )
    return null
  const date = entry.title
    .match(/（(\d{4})年(\d{1,2})月(\d{1,2})日）/)
    ?.slice(1)
    .map((s: string) => s.padStart(2, '0'))
    .join('-')
  if (!date || date < '2026-04-28' || date > checkedAt.slice(0, 10)) return null
  const found = /阿基仑赛|瑞基奥仑赛/.test(content)
  return {
    id: 'qdLatest',
    url: 'https://qd3y.cn/purchasing_detail.aspx?id=' + entry.nid,
    checkedAt,
    digest,
    summary:
      '青岛市第三人民医院 ' +
      date +
      (found
        ? ' 目录存在同名药品，须核规格和价格'
        : ' 目录未检出阿基仑赛或瑞基奥仑赛，历史价不代表现价'),
    summaryEn:
      'Qingdao Third People’s Hospital ' +
      date +
      (found
        ? ' matching product name, verify formulation and price'
        : ' neither named drug located in this list. Historical prices only'),
  }
}
// Independent references have independent scope and links. Never reuse the primary
// text when the secondary paper covers fewer fields.
const secondary = {
  // The university republishes its second hospital's own account. Verify
  // the same procedure, clinician and limited case series at the hospital.
  qmuEndoscopy: {
    url:'https://www.qqhryxyfsdryy.org.cn/2024/0203/c3636a178601/pagem.htm',
    verify:[...monitors.qmuEndoscopy.verify,'骨外科一病区','三例复杂高难腰椎间盘突出症','供稿：骨外科一病区'],
    zh:monitors.qmuEndoscopy.zh,en:monitors.qmuEndoscopy.en,
  },
  // This profile corroborates the same named team and technique only.
  // No commercial terms, scheduling or patient outcomes are inferred.
  szHeadNeckImrt: {
    url:'https://m.thepaper.cn/newsDetail_forward_32374554',
    verify:[...monitors.szHeadNeckImrt.verify,'健康160官方澎湃号','陈鹏放射治疗科副主任医师','调强放疗，联合化疗、靶向和免疫治疗的综合应用'],
    zh:'健康160刊载中国医学科学院肿瘤医院深圳医院放疗团队的鼻咽癌、口咽癌调强放疗经验。是否适用由接诊医生评估。',
    en:'A Health 160 profile describes the Shenzhen Cancer Hospital team’s experience with IMRT for nasopharyngeal and oropharyngeal cancers. Suitability requires review.',
  },
  nhsaProton: courseBulletinCopy,
  nhsa: {
    url: 'https://www.jxxf.gov.cn/xfxxxgk/c100797/202605/f89e6f799bae45868a77965adc21dccb.shtml',
    verify: ['来源：国家医保局', '政府指导价', '质子全疗程约17万、重离子20万以内'],
    zh: '信丰县政府转载国家医保局文章，粒子放疗指导价仅为政策背景，不代表全程医疗总额',
    en: 'Xinfeng government republication of NHSA guidance on particle therapy. Not a total care estimate.',
  },
  dentalSupply: {
    url: 'https://www.dt.gov.cn/dtszf/bmdt/202305/3914225e8ca24d0fa036312370c1940d.shtml',
    verify: [
      '发布时间：2023-05-03',
      '牙冠原材料品牌，平均价格为327元，最高不超过656元',
      '系统中选产品平均价格降至900余元，最低中选价格仅为548元',
    ],
    zh: '大同市政府 2023 年资料，种植系统中选最低 548 元，牙冠最高 656 元。仅为当地历史资料，不可推算整颌价格',
    en: 'Datong government 2023, historical implant system minimum CNY 548 and crown ceiling CNY 656. Local benchmarks only, not an arch price.',
  },
}
// Re-read changing quotations only when both the unit and the inclusion markers
// remain intact. Large jumps require review. Fixed publication data stays pinned.
export function currentBenchmark(id: Monitor, page: string, checkedAt: string) {
  const year = Number(checkedAt.slice(0, 4))
  function price(pattern: RegExp, baseline: number) {
    const matches = [...page.matchAll(pattern)]
    if (matches.length !== 1) return null
    const amount = Number(matches[0][1].replace(/,/g, ''))
    if (!Number.isFinite(amount) || Math.abs(amount / baseline - 1) > 0.15) return null
    return amount.toLocaleString('en-US')
  }
  if (id === 'sgArch') {
    const amount = price(
      /CasaDentalstartsfromS\$(\d{2},\d{3})\+GSTperarchforafour-implantcase/g,
      20000,
    )
    const confirmation = price(
      /All-on-4startsfrom\$(\d{2},\d{3})\+GSTperarchforsuitablefour-implantcases/g,
      20000,
    )
    return amount && amount === confirmation ? (s: string) => s.replace('20,000', amount) : null
  }
  if (id === 'ukLung') {
    const ranges = [...page.matchAll(/£(\d{2},\d{3})to£(\d{2,3},\d{3})/g)]
    if (ranges.length !== 2 || ranges[0][0] !== ranges[1][0]) return null
    const [low, high] = ranges[0].slice(1).map((x) => Number(x.replace(/,/g, '')))
    if (Math.abs(low / 50000 - 1) > 0.15 || Math.abs(high / 100000 - 1) > 0.15) return null
    return (s: string) => s.replace('50,000–100,000', ranges[0].slice(1).join('–'))
  }
  if (id === 'usArch') {
    const amount = price(
      /Hybridgeis\$(\d{2},\d{3})\*perarchwhenyouneedfourimplantsandnoextractionsorbonegrafts/g,
      18000,
    )
    return amount ? (s: string) => s.replace('18,000', amount) : null
  }
  if (id === 'ukFusion') {
    const vintage = page.match(/PrivateBackSurgeryPrices(20\d\d)/)?.[1]
    const amount = price(
      /Lumbarfusionfrom£(\d{2},\d{3})Minimallyinvasivetransforaminallumbarinterbodyfusion\(MIS-TLIF\)/g,
      23000,
    )
    return amount && vintage && withinPeriod(id, Number(vintage), year)
      ? (s: string) => s.replace('23,000', amount).replace('2026', vintage)
      : null
  }
  if (id === 'sgImplant') {
    const period = page.match(/averagefeesfortheperiodfrom1January(20\d\d)to31December\1/)
    const amount = price(
      /NationalDentalCentreofSingapore(?:\$(?:\d{1,3},)?\d{3}){4}\$(\d,\d{3})(?:\$(?:\d{1,3},)?\d{3}){3}(?!\$)/g,
      5568,
    )
    if (!period || !amount || !withinPeriod(id, Number(period[1]), year))
      return null
    return (s: string) => s.replace('5,568', amount).replace('2025', period[1])
  }
  return (s: string) => s
}
type Mirrored = keyof typeof secondary
const hasMirror = (id: Monitor): id is Mirrored => Object.hasOwn(secondary,id)
async function readRepublication(id: Mirrored, get: typeof publicDocument): Promise<Ref|null> {
  const alt=secondary[id]
  const response=id==='qmuEndoscopy'
    ? await get(alt.url,undefined,'utf8',undefined,0,9000):await get(alt.url)
  const text=visible(response.doc).replace(/\s/g,'')
  if(!alt.verify.every(token=>text.includes(token)))return null
  return {id,url:alt.url,checkedAt:response.checkedAt,digest:response.digest,summary:alt.zh,summaryEn:alt.en}
}

// One collector cycle can include a second, independent read of a changed
// document. Confirm the very same publication, even when the original host
// recovers between reads. A new cycle always checks the primary URL first.
export function referenceReader(id: Monitor, get = publicDocument, previous?: Ref) {
  let selected: 'original'|'republication'|undefined
  return async (): Promise<Ref|null> => {
    if (selected==='republication' && hasMirror(id)) return readRepublication(id,get)
    const ref=await readFromPublisher(id,get,previous,!selected)
    if (ref) selected=hasMirror(id) && ref.url===secondary[id].url ? 'republication' : 'original'
    return ref
  }
}
export function readReference(id: Monitor, get = publicDocument, previous?: Ref) {
  return referenceReader(id,get,previous)()
}
async function readFromPublisher(id: Monitor, get:typeof publicDocument, previous: Ref|undefined, allowAlternate: boolean): Promise<Ref | null> {
  if(id==='xhBeam')return readBeamExample(get)
  if(comparisonSource(id)){
    const {doc,checkedAt,digest}=await get(comparisonSources[id].url)
    return readVisitEvidence(id,doc,checkedAt,digest)??null
  }
  if (id === 'shSinoCourse') return readInternationalCourse(get)
  if (id === 'btScreen') return readScreeningMenu(get)
  if (id === 'qdLatest') return latest()
  const meta = monitors[id]
  let downloaded
  try {
    // A verified republication is only eligible during collection.
    // A changed or withdrawn bulletin must never be overridden by a copy.
    downloaded = id==='nhsaProton'||id==='qmuEndoscopy'
      ? await get(meta.url, undefined, 'utf8', undefined, 0, id==='nhsaProton'?4500:9000)
      : await get(meta.url, 'pages' in meta ? [...meta.pages] : undefined)
  } catch (error) {
    if (!hasMirror(id) || !allowAlternate) throw error
    const reason=error instanceof PublicSourceError ? error.reason :
      (error as NodeJS.ErrnoException)?.code ?? (error instanceof Error ? error.message : '')
    if (!/^(?:http_(?:5\d\d|408|429)|unreachable|timeout|ABORT_ERR|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN)$/.test(reason)) return null
    console.warn('Report primary unreachable, validating alternate source', id)
    return readRepublication(id,get)
  }
  const { doc, checkedAt, digest } = downloaded
  if (isVisitListing(id)) {
    const rates = visitEvidence(id, doc, checkedAt)
    if (!rates) return null
    let placeholder = !rates.length && previous?.id === id && previous.url === meta.url &&
      !!previous.visitRates?.some(r => r.date >= chinaDay(Date.parse(checkedAt))) &&
      emptyVisitGrid(doc, checkedAt)
    const sheets = rates.length ? [] : await consultationSheets(id, downloaded, async url => {
      const linked = await get(url)
      if (placeholder && (changedVisitNotice(linked.doc) ||
          /<td>\s*\d+\s*<\/td>/i.test(linked.doc))) placeholder = false
      return linked
    })
    const pairs=rates.length ? pairedVisits(id,doc,checkedAt) : []
    for (const sheet of sheets) rates.push(...sheet.rates)
    if (!rates.length && placeholder) throw new PublicSourceError('empty_schedule')
    return { id, url: meta.url, checkedAt, digest, visitRates: rates,
      ...(pairs.length ? {visitPairs:pairs} : {}),
      ...(sheets.length ? { visitSheets: sheets.map(s => s.proof) } : {}),
      summary: rates.length ? meta.zh : '北京协和医院相关专科诊疗方向，仅作初诊参考，国际门诊费用与接诊另核。',
      summaryEn: rates.length ? meta.en : 'PUMCH specialty directory. Confirm international fees and appointment availability separately.' }
  }
  if (isCohort(id)) {
    const study=readStudy(id,doc)
    return study ? {id,checkedAt,digest,...study}:null
  }
  const resource=clinicalResource(id)
  if(resource){
    let body=doc
    if('pmid' in resource){
      const json=JSON.parse(doc)
      const paper=json.resultList?.result?.[0]
      if(json.hitCount!==1||paper?.pmid!==resource.pmid||paper?.doi!==resource.doi||paper.isRetracted==='Y')return null
      body=[paper.abstractText,paper.affiliation].join(' ')
    }else if(!doc.includes(resource.doi)||/article-type="retraction"|ref-type="retraction-in"/i.test(doc))return null
    const clean=visible(body).replace(/\s/g,'')
    if('pages' in resource && /撤稿|更正声明|retractionnotice|articleretracted/i.test(clean))return null
    if(!resource.verify.every(token=>clean.includes(token)))return null
    return {id,url:'https://doi.org/'+resource.doi,checkedAt,digest,summary:resource.zh,summaryEn:resource.en}
  }
  if (id === 'npcStandardCourse' && /article-type="retraction"|ref-type="retraction-in"/i.test(doc)) return null
  if (id === 'xhVision'||id==='bjVision') {
    if (id==='xhVision'?!confirmEyeSheet(doc):!verifyBeijingEye(doc,digest)) return null
    const sheet = officeSheets[id]
    return { id, checkedAt, digest, url:sheet.url, summary:sheet.zh, summaryEn:sheet.en }
  }
  let text = visible(doc)
  let url = meta.url
  if (id === 'usCourse') {
    // Resolve only this peer-reviewed paper. Never navigate to a URL from a response.
    const paper = JSON.parse(doc)
    url = 'https://doi.org/10.1093/jncics/pkae059'
    if (
      paper.doi !== url ||
      paper.publication_year !== 2024 ||
      !paper.title?.includes('B-cell lymphomas')
    )
      return null
    const words: string[] = []
    for (const [word, positions] of Object.entries(
      paper.abstract_inverted_index as Record<string, number[]>,
    )) {
      for (const i of positions) {
        if (!Number.isInteger(i) || i < 0 || i >= 3000 || words[i] !== undefined) return null
        words[i] = word
      }
    }
    if (Object.keys(words).length !== words.length) return null
    text = words.join(' ')
  }
  // A page title is marketing copy. Check the clinician identified in the
  // actual profile and only their own location and specialty, never related cards.
  if (Object.hasOwn(dentalDirectory, id)) {
    const { name } = dentalDirectory[id as keyof typeof dentalDirectory]
    const body = doc.replace(/<(script|style|title)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(body)
    if (!heading || !visible(heading[1]).startsWith(name + '医生') || visible(heading[2]) !== name)
      return null
    text = visible(body.slice(heading.index + heading[0].length)).split('相关推荐')[0]
  }
  const page = text.replace(/\s/g, '')
  if (!meta.verify.every((v) => page.includes(v))) return null
  if(id==='shRelmaIntl')return readRelmaNotice(page,checkedAt,text)
  if (isScheduleExample(id)) {
    const pattern = id === 'oncologyArrival'
      ? /Yourfirstin-personconsultationhappenswithin(\d{1,2})[–-](\d{1,2})daysofarrival\./i
      : id === 'consultationArrival'
        ? /ArriveinChina;firstin-personconsultation(\d{1,2})[–-](\d{1,2})daysafterarrival/i
        : /Arrival,in-personconsultation,additionaltestingifneeded(\d{1,2})[–-](\d{1,2})daysinChinaWeek\d+\+Surgeryortreatment/i
    const m = page.match(pattern)
    if (!m || +m[1] < 1 || +m[2] < +m[1]) return null
    // This is an optional part of workup, never a full course or another stay.
    const staging = id === 'oncologyArrival' &&
      page.match(/Additionalstagingtests.{0,100}aretypicallycompletedwithin(\d{1,3})[–-](\d{1,3})hours\./i)
    const result: Ref = {
      id, url, checkedAt, digest, summary: meta.zh, summaryEn: meta.en,
      planningDays: [+m[1], +m[2]],
    }
    if (staging && +staging[1] > 0 && +staging[2] >= +staging[1] &&
        +staging[1] % 24 === 0 && +staging[2] % 24 === 0)
      result.stagingDays = [+staging[1] / 24, +staging[2] / 24]
    return result
  }
  const doi = publications[id]
  if (doi) {
    if (!page.includes(doi)) return null
    url = 'https://doi.org/' + doi
  }
  const format = currentBenchmark(id, page, checkedAt)
  if (!format) return null
  const period =
    id === 'nhsIndex'
      ? page.match(/Thepagewaslastupdated(\d{2}\/\d{2}\/20\d\d)/i)?.[1]
      : id === 'nhs'
        ? page.match(/([A-Za-z]{3,9}202[67])IncompleteCommissioner/)?.[1]
        : ''
  if ((id === 'nhsIndex' || id === 'nhs') && !period) return null
  return {
    id,
    url,
    checkedAt,
    digest,
    summary: format(meta.zh) + (period || ''),
    summaryEn: format(meta.en) + (period || ''),
  }
}
const publications: Partial<Record<Monitor, string>> = {
  archTime: '10.1186/s40729-020-00232-8',
  cnMisFusion: '10.1186/s12891-023-06374-1',
  cnTeld: '10.1007/s40122-024-00676-5',
  cnPeld: '10.1111/os.13313',
  cnTrialNhl: '10.1177/0963689720919434',
  cnOropharynx: '10.1186/s12885-021-08638-2',
  usLung: '10.21037/tlcr.2018.03.27',
}
export function approvedReference(id: Monitor, url: string) {
  const resource=clinicalResource(id)
  if(resource)return url==='https://doi.org/'+resource.doi
  if (isCohort(id)) return url === 'https://doi.org/'+cohorts[id].doi
  if (publications[id]) return url === 'https://doi.org/' + publications[id]
  if (id === 'usCourse') return url === 'https://doi.org/10.1093/jncics/pkae059'
  return (
    url === monitors[id].url ||
    (hasMirror(id) && url === secondary[id].url)
  )
}
export const isScheduleExample = (id: string) =>
  id === 'oncologyArrival' || id === 'consultationArrival' || id === 'consultationStay'

// A reviewed interval can be classified at source. Other references remain
// eligible for exact-span extraction, without assigning weights to sources.
export function timeScope(id:string,disease:string,standard:string){
  if (isScheduleExample(id) || isConsultationDepartment(id) || isVisitListing(id) || id === 'lungMdtCN') return []
  if(!Object.hasOwn(monitors,id)) return
  const meta=monitors[id as Monitor]
  if(!('timing' in meta)) return
  const plan=disease+' '+standard
  return meta.match(plan) && meta.timing.accepts(standard,disease) ? meta.timing.kinds : []
}
// A practice in a broad specialty does not establish a more specific service.
// Apply this boundary to selection, scoring, reopened reports and public cards.
const childClinics = new Set(['shChild', 'shChildNeuro', 'pumchGenetics', 'shChildDental'])
export function applicableClinic(id: string, subject: string, child = paediatricRequest('', subject)) {
  if (child && !childClinics.has(id)) return false
  if (id === 'pkuUrology' && /无法手术|不能手术|不宜手术|不适合手术|inoperable|not (?:a candidate|eligible|suitable) for surgery|unable to undergo surgery/i.test(subject)) return false
  if (/^(?:tjuSpine|pkuSpine)$/.test(id) && /脊髓疾病|脊柱转移|脊髓肿瘤|spinal (?:cord|metasta)/i.test(subject)) return false
  return true
}
export function matchesReference(id: string, plan: string) {
  if (id === 'btEndo' && !metabolicReferral(plan)) return false
  const clinical = isProfile(id) || isConsultationDepartment(id) || isVisitListing(id)
  const scope = clinical ? specialtySubject(plan) : plan
  if (clinical && !applicableClinic(id, scope)) return false
  return Object.hasOwn(monitors, id) && monitors[id as Monitor].match(scope)
}
function referenceResults(ids: Monitor[], rows: (Ref | null)[]) {
  return {
    references: rows.filter((r) => r !== null),
    flags: ids.filter((_, i) => !rows[i]).map((id) => 'missing_reference:' + id),
  }
}

// Cover the catalogue regardless of the last patients' diagnoses. Limit
// concurrent directory requests, especially for multi-page fee sheets.
export const regionalPages = {
  qmuEndoscopy: monitors.qmuEndoscopy.url,
  szHeadNeckImrt: monitors.szHeadNeckImrt.url,
  shReview: monitors.shReview.url,
}
export async function importReference(id:keyof typeof regionalPages, pages: [typeof publicDocument,typeof publicDocument]){
  const [a,b] = await Promise.all(pages.map(get=>readReference(id,get)))
  if(!a || !b || a.url!==regionalPages[id] || b.url!==a.url)return null
  return store.importPair(id,a,b,referenceVersion)
}

export async function refreshReferences(requested: readonly string[] = monitorIds) {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return { references: [], flags: [] }
  const ids = monitorIds.filter((id) => requested.includes(id))
  const rows: (Ref | null)[] = ids.map(() => null)
  const directory = (id: Monitor) => isVisitListing(id) || isConsultationDepartment(id)
  const collect = async (entries: Monitor[], limit: number) => {
    const queue = entries.slice()
    await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const id = item
        const previous = isVisitListing(id) ? await store.get(id) : undefined
        rows[ids.indexOf(id)] = await store.refresh(id,
          referenceReader(id, publicDocument, previous ?? undefined), referenceVersion)
      }
    }))
  }
  await Promise.all([
    collect(ids.filter(directory), 3),
    collect(ids.filter((id) => !directory(id)), 12),
  ])
  return referenceResults(ids, rows)
}

export async function lookupReferences(
  plan: string,
  regions: string[] = [],
  intent = plan,
  standard = plan,
  visitCategory = intent,
) {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return { references: [], flags: [] }
  const ids = monitorIds.filter((id) => {
    if (isVisitListing(id) || isConsultationDepartment(id)) return matchesReference(id, intent)
    // The itinerary depends on the visit, never on incidental treatment keywords.
    if (isScheduleExample(id)) return matchesReference(id, visitCategory+' '+specialtySubject(intent))
    const service=clinicalService(id)
    if(service)return service.indication(intent) && service.procedure(standard)
    const resource=clinicalResource(id)
    if(resource)return resource.match(intent+' '+standard)
    if (isCohort(id)) {
      const country = cohorts[id].country
      if (country === 'US' && !regions.includes('north_america')) return false
      if (country === 'JP' && !regions.includes('japan_korea')) return false
      return cohortMatches(id, intent, standard)
    }
    if (['usCourse', 'usArch', 'usLung'].includes(id) && !regions.includes('north_america'))
      return false
    if (['ukFusion', 'ukLung'].includes(id) && !regions.includes('europe')) return false
    if (
      ['sgDrug', 'sgProton', 'sgImplant', 'sgArch'].includes(id) &&
      !regions.includes('southeast_asia')
    )
      return false
    return matchesReference(
      id,
      Object.hasOwn(departmental, id) || Object.hasOwn(dentalDirectory, id) ? intent : plan,
    )
  })
  // General practice is only a candidate when no more specific service was identified.
  if (
    ids.includes('btGeneral') &&
    (ids.some((k) => k !== 'btGeneral' && (isProfile(k) || isConsultationDepartment(k) || isVisitListing(k) || Object.hasOwn(dentalDirectory, k))) ||
      joint(intent) ||
      dental.test(intent) ||
      spine.test(intent) ||
      cart.test(intent))
  )
    ids.splice(ids.indexOf('btGeneral'), 1)
  return referenceResults(ids, await Promise.all(ids.map((id) => store.get(id))))
}

export function resourceFacts(id:string, disease:string,standard:string):readonly string[]{
  if(!Object.hasOwn(monitors,id))return []
  const source=monitors[id as Monitor]
  const plan=disease+' '+standard
  if(!source.match(plan))return []
  // A department biography can establish the procedures it explicitly lists,
  // never a package, a price or availability at a different institution.
  if (id === 'xmuDental' && /(?:种植|植体|implan|all[ -]?on)/i.test(standard) &&
      /固定修复|固定桥|fixed (?:bridge|prosthes)|prótese fixa|(?:jembatan|jambatan|prostesis) (?:tetap|kekal)/i.test(standard) &&
      !/穿颧|穿翼|zygom|pterygoid/i.test(standard)) return ['institution','specialtyProfile']
  const service=clinicalService(id)
  if(service)return service.indication(disease) && service.procedure(standard) ? ['institution'] : []
  if(Object.hasOwn(technology,id)){
    if(!source.match(standard))return []
    return 'facts' in source ? source.facts : ['delivery','technicalReport']
  }
  if('facts' in source){
    if ('timing' in source && !timeScope(id,disease,standard)?.length) return []
    if (source.facts.some(tag=>tag==='component'||tag==='inpatient') && !clinicalResource(id) && !source.match(standard)) return []
    return source.facts
  }
  return isProfile(id)&&id!=='btGeneral'?['specialtyProfile']:[]
}

// Older reports have no structured itinerary. Reuse the public source cache
// without a full price lookup or any patient data in the request.
export async function beamReferences() {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return []
  const rows=await Promise.all([store.get('xhBeam'),store.get('boneSchedules')])
  return rows.filter((v):v is Ref=>!!v)
}
export async function archivedVisitReferences(
  score?: { intent: string; standard: string; migrate?:boolean; disease?:string }, includePlanning = true, office = false, courses: CourseSource[] = [],
  consultation?: keyof typeof internationalVisits,
  screening = false,
  providerNotices: ('imsBlood'|'imsLymphoma'|'shRelmaIntl'|'shSinoCourse'|'shJiahui'|'nkHeme')[] = [],
  comparisons: (ComparisonSource|Guide)[] = [],
  clinicAccess: GuideKey[] = [],
) {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return []
  const ids = new Set<Monitor>(includePlanning ? ['consultationArrival','consultationStay'] : [])
  if (office) { ids.add('xhVision'); ids.add('bjVision') }
  if (consultation && isVisitListing(consultation)) ids.add(consultation)
  if (screening) ids.add('btScreen')
  for (const id of providerNotices)
    if (id==='imsBlood'||id==='imsLymphoma'||id==='shSinoCourse' || id==='shRelmaIntl' || id==='shJiahui' || id==='nkHeme') ids.add(id)
  for (const id of clinicAccess) if (isDentalGuide(id)) ids.add(id)
  for(const id of comparisons) if(comparisonSource(id))ids.add(id)
  for(const id of courses) ids.add(id)
  if (score && !score.migrate) {
    const { intent, standard } = score
    for (const id of monitorIds) {
      const service = clinicalService(id)
      const paper = clinicalResource(id)
      if(timeScope(id,intent,standard)?.length)ids.add(id)
      if(id==='pkuHead'&&matchesReference(id,intent+' '+standard))ids.add(id)
      if(paper?.match(intent+' '+standard))ids.add(id)
      if (service ? service.indication(intent) && service.procedure(standard)
        : (isConsultationDepartment(id) || isVisitListing(id) || isProfile(id) || isScheduleExample(id))
          && id !== 'btGeneral' && matchesReference(id,intent)) {
        ids.add(id)
      }
    }
  }
  const migration=score?.migrate ?
    lookupReferences(score.intent+' '+score.standard,[],score.intent,score.standard,score.disease)
    : undefined
  const rows = await Promise.all([...ids].map((id) => store.get(id)))
  const matched = (await migration)?.references ?? []
  const available = rows.filter((row) => row !== null)
  return [...available,...matched.filter(r=>!ids.has(r.id as Monitor)),...publishedGuides([...clinicAccess,...comparisons.filter(accessMarket)])]
}
