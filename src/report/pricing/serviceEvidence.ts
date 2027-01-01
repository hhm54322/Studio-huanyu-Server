import { verifiedProcedures } from './clinicalAvailability.js'
import { oropharyngealCancer } from './serviceTopics.js'
// An institution's clinical scope and an individual treatment quote are independent.
// Match both the indication and the primary procedure, never a proposed alternative.
const imrt = /\bIMRT\b|调强(?:适形)?(?:放疗|放射治疗)|intensity[- ]modulated (?:radiotherapy|radiation)|radioterapia (?:de|com) intensidade modulada|radioterapi (?:dengan )?modulasi intensiti?|radioterapi intensitas termodulasi/i
const pelvic = /直肠癌|宫颈癌|子宫颈癌|前列腺癌|(?:rectal|cervical|prostate) (?:cancer|carcinoma|adenocarcinoma)|câncer (?:de|do) (?:reto|colo (?:do útero|uterino)|próstata)|(?:kanser|kanker) (?:rektum|serviks|pangkal rahim|prostat)/i
const headNeck = /鼻咽癌|下咽癌|舌癌|喉癌|(?:nasopharyngeal|hypopharyngeal|tongue|laryngeal) (?:cancer|carcinoma)|câncer (?:da |de )?(?:nasofaringe|hipofaringe|língua|laringe)|(?:kanser|kanker) (?:nasofaring|hipofaring|lidah|laring)/i
const oesophagus = /食[管道]癌|(?:o?esophageal|escamoso (?:do )?es[oô]fago).{0,30}(?:cancer|carcinoma)|câncer (?:do|de) es[oô]fago|(?:kanser|kanker) esofagus/i
const cataract = /白内障|cataract|catarata|katarak/i
const lumbar = /腰[部椎]|lumbar|lombar|lumbal/i

export const clinicalServices = {
  ...verifiedProcedures,
  szHeadNeckImrt: {
    url:'https://www.cicams-sz.org.cn/wygk/yyxw/byxw/content/post_1517267.html',
    indication:(s:string)=>oropharyngealCancer.test(s)||/鼻咽(?:部)?癌|\bnasopharyngeal (?:carcinoma|cancer)\b/i.test(s),
    procedure:(s:string)=>imrt.test(s)&&!/质子|重离子|proton|carbon[ -]?ion|IMPT/i.test(s),
    verify:['中国医学科学院肿瘤医院深圳医院','放射治疗科','擅长鼻咽癌、口咽癌等头颈部肿瘤调强放疗'],
    zh:'中国医学科学院肿瘤医院深圳医院头颈放疗团队介绍列有鼻咽癌、口咽癌调强放疗和综合治疗。具体方案需结合分期评估。',
    en:'Cancer Hospital, Chinese Academy of Medical Sciences, Shenzhen Center lists IMRT for nasopharyngeal and oropharyngeal cancer. Combined treatment requires individual assessment.',
  },
  btImrt: {
    url: 'https://www.btch.edu.cn/ksdh/zlzx/fszlk/ksgk_fszlk/index.htm',
    indication: (s: string) => pelvic.test(s) || headNeck.test(s),
    procedure: (s: string) => imrt.test(s) && !/质子|重离子|proton|próton|carbon.ion|IMPT/i.test(s),
    verify: ['北京清华长庚医院放射治疗科','调强放射治疗(IMRT)','鼻咽癌、下咽癌、舌癌、喉癌','直肠癌、前列腺癌、宫颈癌'],
    zh: '北京清华长庚医院放射治疗科列有相关病种和调强放疗技术。具体联合治疗由接诊团队评估。',
    en: 'Beijing Tsinghua Changgung Hospital lists the tumour site and IMRT services. The team must assess any combined treatment separately.',
  },
  btLens: {
    url: 'https://www.btch.edu.cn/ksdh/yk/ksgk_yk/index.htm',
    indication: (s: string) => cataract.test(s),
    procedure: (s: string) => !/飞秒|激光|laser|femto/i.test(s) &&
      /超声乳化|白内障(?:摘除|手术)|phacoemulsification|cataract (?:extraction|surgery)|cirurgia de catarata|facoemulsificação|(?:pembedahan|operasi) katarak|fakoemulsifikasi/i.test(s),
    verify: ['北京清华长庚医院眼科中心','白内障超声乳化','人工晶状体植入术'],
    zh: '北京清华长庚医院眼科中心开展白内障超声乳化和人工晶状体植入。晶体型号需结合检查选择。',
    en: 'Beijing Tsinghua Changgung Hospital lists phacoemulsification and lens implantation. Lens selection depends on the eye examination.',
  },
  pumchLumbar: {
    url: 'https://www.pumch.cn/department_ims/doctor/detail/15125.html',
    indication: (s: string) => lumbar.test(s),
    procedure: (s: string) => lumbar.test(s) && !/融合|置换|内固定|fusion|fusão|fusi|replacement|implant|robot/i.test(s) &&
      /微创减压|内镜.{0,8}减压|(?:minimally invasive|endoscopic|lumbar).{0,20}decompression|descompressão.{0,20}(?:endoscópica|minimamente invasiva)|dekompresi.{0,20}(?:minimal invasif|invasif minimal|endoskopi)/i.test(s),
    verify: ['北京协和医院','腰椎间盘突出','脊柱内镜下单纯椎间盘摘除、椎管减压'],
    zh: '北京协和医院骨科列有腰椎疾病微创治疗和内镜下椎管减压。',
    en: 'Peking Union Medical College Hospital lists minimally invasive lumbar surgery and endoscopic decompression.',
  },
  sjtuEsophagus: {
    url: 'https://www.shsmu.edu.cn/info/1073/1049.htm',
    indication: (s: string) => oesophagus.test(s),
    procedure: (s: string) => /三切口|McKeown|three[- ]incision|três incisões|tiga (?:sayatan|insisi)/i.test(s) &&
      /开胸|常规|open|abert[oa]|terbuka/i.test(s) && !/robot|机器人|微创|thoracoscop|laparoscop/i.test(s),
    verify: ['食管专病诊治中心','上海交通大学医学院','食管癌根治术与常规三切口开胸手术比较研究'],
    zh: '上海交通大学医学院食管专病诊治中心记录了常规三切口开胸食管癌手术的临床研究。',
    en: 'Shanghai Jiao Tong University School of Medicine describes clinical research involving open three-incision surgery for oesophageal cancer.',
  },
}

export function clinicalService(id: string) {
  return Object.hasOwn(clinicalServices,id) ? clinicalServices[id as keyof typeof clinicalServices] : undefined
}
