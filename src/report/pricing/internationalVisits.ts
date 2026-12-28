import { visible } from './projects.js'

// Only catalogued search terms go to the public directory. Never send the intake.
function listing(category: string, department: RegExp, term = category, required = term, topics?: RegExp) {
  return {
    url:
      'https://www.pumch.cn/dsearchs/dockerinfo/' +
      encodeURIComponent(term) +
      '/__keshiname__/__title__/1.html',
    match: (s: string) => s.includes(category) || !!topics?.test(s),
    department,
    term,
    required,
    verify: ['搜索“' + term + '”', '医生科室特长门诊信息'],
    zh: '北京协和医院国际医疗门诊诊查费公示样本，仅指单次诊查，不含检查或治疗。出诊不代表有余号。',
    en: 'PUMCH international outpatient consultation fee sample only. Tests and treatment excluded. A listed clinic is not a bookable slot.',
  }
}
export const internationalVisits = {
  // Aliases identify the department for a consultation only. They do not
  // establish eligibility for a drug, cell therapy or an operation.
  imsBlood: listing('血液肿瘤', /^(血液内科|血液科)$/, '血液肿瘤', '血液肿瘤',
    /白血病|多发性骨髓瘤|[BT]细胞恶性肿瘤|leuk[ae]+mia|multiple myeloma|[bt][- ]cell malignanc/i),
  imsSkullChordoma: listing('颅底脊索瘤', /^神经外科$/, '颅底肿瘤'),
  imsPartialKnee: listing('单髁置换', /^骨科$/, '关节置换'),
  imsBreast: listing('乳腺癌', /^(乳腺外科|肿瘤内科)$/),
  imsLung: listing('肺癌', /^(呼吸内科|呼吸与危重症医学科|胸外科|肿瘤内科)$/),
  imsNpc: listing('鼻咽癌', /^(耳鼻喉科|肿瘤内科)$/),
  imsHepatic: listing('肝癌', /^(基本外科|肝脏外科|肝胆外科|肿瘤内科)$/),
  imsCardiacTumour: listing('心血管肿瘤', /^心外科$/, '心脏肿瘤'),
  imsNeuro: listing('神经外科', /^神经外科$/),
  imsSpine: listing('脊柱外科', /^(骨科|脊柱外科)$/),
  imsCardiac: listing('心内科与心胸外科', /^心内科$/, '心内科'),
  imsEndo: listing('内分泌与代谢科', /^内分泌科$/, '内分泌'),
  imsDental: listing('牙科', /^口腔科$/),
  // Public topics outside the form's named categories can be entered under Other.
  imsGallstones: listing('胆囊结石', /^(基本外科|肝脏外科)$/),
  imsKnee: listing('膝骨关节炎', /^骨科$/, '膝关节骨关节炎'),
  imsSolid: listing('实体肿瘤', /^肿瘤内科$/),
  imsCoronary: listing('冠心病', /^心内科$/),
  imsValve: listing('瓣膜病', /^(心内科|心外科)$/),
  imsRhythm: listing('心律失常', /^心内科$/),
  imsBrainTumour: listing('脑肿瘤', /^神经外科$/),
  imsBrainMetastasis: listing('脑转移瘤', /^神经外科$/),
  imsGlioblastoma: listing('胶质母细胞瘤', /^神经外科$/),
  imsSpinal: listing('脊柱疾病', /^骨科$/),
  imsJoint: listing('关节置换', /^骨科$/, '关节置换', '关节置换',
    /髋(?:关节)?骨关节炎|髋关节炎|类风湿性?关节炎|股骨头(?:缺血性)?坏死|髋关节发育不良|创伤(?:后|性)关节炎|hip osteoarthritis|osteoarthritis of the hip|rheumatoid arthritis|femoral head (?:osteo)?necrosis|hip dysplasia|post[- ]traumatic arthritis/i),
  imsGyn: listing('妇科肿瘤', /^(妇科肿瘤中心|妇科肿瘤|妇科|妇产科)$/),
  imsPelvic: listing('盆底疾病', /^(普通妇科中心|妇产科)$/),
  imsRetina: listing('眼底病变', /^眼科$/),
  imsCataract: listing('白内障', /^眼科$/),
  imsRefraction: listing('屈光问题', /^眼科$/, '屈光'),
  imsGi: listing('消化道早癌', /^消化内科$/),
  imsIntestinal: listing('胃肠病', /^消化内科$/),
  imsThorax: listing('肺部肿瘤', /^胸外科$/),
  imsInterstitial: listing('间质性肺病', /^(呼吸内科|呼吸与危重症医学科)$/),
  imsNodule: listing('肺结节', /^(呼吸内科|呼吸与危重症医学科|胸外科)$/),
  imsUrinary: listing('泌尿系肿瘤', /^泌尿外科$/),
  imsProstate: listing('前列腺疾病', /^泌尿外科$/),
  imsStone: listing('泌尿系结石', /^泌尿外科$/),
  imsWound: listing('创面修复', /^整形美容外科$/, '创面'),
  imsTrauma: listing('复杂创伤修复', /^骨科$/, '骨创伤'),
  imsReproduction: listing('生殖相关疾病', /^妇产科$/, '生殖医学'),
  imsJaw: listing('颌面整形', /^整形美容外科$/, '颌面', '颅颌面畸形修复'),
  imsRare: listing('罕见病', /^(儿科|罕见病医学科)$/),
  imsSkull: listing('颅底肿瘤', /^(神经外科|耳鼻喉科)$/),
  imsMelanoma: listing('黑色素瘤', /^皮肤科$/),
  imsPituitary: listing('垂体瘤', /^神经外科$/),
  imsTrigeminal: listing('三叉神经痛', /^神经外科$/),
  imsAvm: listing('脑动静脉畸形', /^神经外科$/),
  imsAcoustic: listing('听神经瘤', /^神经外科$/, '脑肿瘤', '听神经瘤'),
  imsTcm: listing('慢病调理', /^中医科$/, '中医调理', '慢性并发症'),
  imsOropharynx: listing('口咽癌', /^耳鼻喉科$/),
  imsLiverMetastasis: listing('肝转移瘤', /^肝脏外科$/),
  imsEpilepsy: listing('癫痫', /^神经科$/),
  imsBoneMetastasis: listing('骨转移', /^骨科$/),
  imsOvary: listing('卵巢肿瘤', /^(妇科肿瘤|妇科|妇产科)$/),
  imsEndometrial: listing('子宫内膜癌', /^妇产科$/, '卵巢肿瘤', '子宫内膜癌'),
  imsCavernoma: listing('海绵状血管瘤', /^神经外科$/),
  imsParkinson: listing('帕金森病', /^神经科$/),
  imsDementia: listing('老年痴呆', /^健康医学系$/),
  imsThymoma: listing('胸腺瘤', /^胸外科$/),
  imsRenal: listing('肾部分切除', /^泌尿外科$/),
  imsWhipple: listing('胰十二指肠切除', /^基本外科$/),
  imsGallbladder: listing('胆囊切除', /^基本外科$/),
  imsStomach: listing('胃部分切除', /^基本外科$/, '胃切除', '胃部分切除术'),
  imsSupport: listing('肿瘤辅助治疗', /^中医科$/),
}
// Confirm the specialty only. These pages neither establish treatment
// eligibility nor quote fees, and must never be used as treatment studies.
function department(url: string, topic: RegExp, verify: string[], zh: string, en: string) {
  return { url, match: (s: string) => topic.test(s), verify, zh, en }
}
const pku = 'https://www.bjcancer.org.cn/Html/'
export const consultationDepartments = {
  // Only an assessment. The service page does not establish support for
  // cellular therapies, injections, or any particular anti-ageing treatment.
  agingAssessment: department(
    'https://www.clifford-hospital.org/expert/index_65.html',
    /^(?:综合医学评估\s+)?(?:衰老干预|衰老评估|抗衰老评估|ageing assessment|aging assessment)$/i,
    ['祈福医院抗衰老医学中心', '专业评估室', '衰老评估体系'],
    '祈福医院抗衰老医学中心，仅作衰老评估服务参考，不代表可接受细胞治疗。',
    'Clifford Hospital, ageing assessment only. This does not establish access to cell therapy.',
  ),
  btBone: department(
    'https://www.btch.edu.cn/ksdh/gk/ksgk_gk/23274.htm',
    /椎体血管瘤/,
    ['北京清华长庚医院骨科与运动医学中心', '脊柱外科', '各类脊柱疾病', '脊柱肿瘤'],
    '北京清华长庚医院，脊柱病变专科评估',
    'Beijing Tsinghua Changgung Hospital, spinal disorders assessment',
  ),
  eyeSun: department(
    'https://www.gzzoc.org.cn/taxonomy/term/39',
    /眼眶(?:海绵状)?血管瘤/,
    ['中山大学中山眼科中心', '眼眶病与眼肿瘤科', '血管瘤'],
    '中山大学中山眼科中心眼眶病与眼肿瘤科',
    'Zhongshan Ophthalmic Center, orbital disease and ocular oncology',
  ),
  btGyn: department(
    'https://www.btch.edu.cn/tszl/zbzx/fkzlzx/zb3zxts/91991.htm',
    /子宫切除术|宫颈癌|cervical (?:cancer|carcinoma)/i,
    ['清华大学附属北京清华长庚医院妇科肿瘤中心', '子宫良恶性肿瘤', '宫颈癌', '筛查、诊断、手术及系统治疗'],
    '北京清华长庚医院妇科肿瘤中心，子宫及宫颈病变评估',
    'Beijing Tsinghua Changgung Hospital, assessment of uterine and cervical conditions',
  ),
  pkuCol: department(
    pku + 'Departments/Main/Detail_1207.html?siteId=21207',
    /结肠切除术/,
    ['北京大学肿瘤医院', '胃肠肿瘤中心三病区', '结直肠癌规范化手术'],
    '北京大学肿瘤医院胃肠肿瘤中心，结直肠肿瘤外科评估',
    'Peking University Cancer Hospital, colorectal oncology consultation',
  ),
  shChild: department(
    'https://www.shchildren.com.cn/contents/448/2768.html',
    /儿童肿瘤|小儿肿瘤|pa?ediatric cancer/i,
    ['血液肿瘤科-上海市儿童医院', '儿童肿瘤协作组', '对实体肿瘤患者进行联合诊治'],
    '上海市儿童医院儿童肿瘤协作组',
    'Shanghai Children’s Hospital, paediatric tumour team',
  ),
  pumchGenetics: department(
    'https://www.pumch.cn/detail/13509.html',
    /儿童先天疾病|儿童遗传病/,
    ['儿科遗传专业门诊-北京协和医院', '遗传门诊可提供的疾病诊治', '染色体病'],
    '北京协和医院儿科遗传专业门诊，仅作遗传问题初筛，需按病情分诊',
    'PUMCH paediatric genetics clinic. Triage for possible genetic conditions only.',
  ),
  cnMed: department(
    'https://www.cicams.ac.cn/dzb/navigation/neike/detail/6867.html',
    /复发难治肿瘤|难治性肿瘤|全身多发转移|手术后残留或复发的肿瘤/,
    ['中国医学科学院肿瘤医院', '多瘤种组成了多学科协作', '疑难病症和MDT诊治'],
    '中国医学科学院肿瘤医院内科，疑难肿瘤多学科评估',
    'Cancer Hospital, Chinese Academy of Medical Sciences, multidisciplinary medical oncology review',
  ),
  shReview: department(
    'https://www.shca.org.cn/home/news/info/id/334/tid/312/fid/267.shtml',
    /腹盆肿瘤|放化疗效果评估|肿瘤术后复查|手术后复发监测|淋巴结转移|肺部转移瘤/,
    ['复旦大学附属肿瘤医院', '初诊患者通过专病门诊', '复诊患者'],
    '复旦大学附属肿瘤医院，肿瘤专病门诊初步分诊，国际门诊接诊另核',
    'Fudan University Shanghai Cancer Center, tumour clinic triage. Confirm international access separately.',
  ),
  pkuRepair: department(
    pku + 'Doctors/Main/Index_31168.html',
    /肿瘤术后重建|肿瘤术后软组织缺损/,
    ['北京大学肿瘤医院', '骨与软组织肿瘤', '肿瘤术后软组织缺损重建修复'],
    '北京大学肿瘤医院，肿瘤术后软组织缺损修复评估',
    'Peking University Cancer Hospital, post-tumour soft tissue reconstruction assessment',
  ),
  pkuLiver: department(
    pku + 'Departments/Main/Detail_1208.html',
    /肝切除|结直肠癌肝转移/,
    ['北京大学肿瘤医院', '肝胆胰外一科', '肝转移瘤切除联合消融', '腹腔镜肝切除'],
    '北京大学肿瘤医院肝胆胰外一科',
    'Peking University Cancer Hospital, Hepatobiliary and Pancreatic Surgery',
  ),
  pkuBone: department(
    pku + 'Departments/Main/Detail_1216.html',
    /骨肉瘤|osteosarcoma/i,
    ['北京大学肿瘤医院', '骨与软组织肿瘤科', '骨肉瘤规范化新辅助化疗'],
    '北京大学肿瘤医院骨与软组织肿瘤科',
    'Peking University Cancer Hospital, Bone and Soft Tissue Tumours',
  ),
  pkuNeck: department(
    pku + 'Departments/Main/Detail_1214.html',
    /头颈鳞状细胞癌|头颈部肿瘤|头颈鳞癌|口腔癌|HNSCC/i,
    ['北京大学肿瘤医院', '头颈外科', '口腔癌', '复发的头颈部肿瘤切除后的大面积缺损'],
    '北京大学肿瘤医院头颈外科',
    'Peking University Cancer Hospital, Head and Neck Surgery',
  ),
  pkuBile: department(
    pku + 'Doctors/Main/Index_226.html',
    /肝门部(?:胆管癌|肿瘤)/,
    ['北京大学肿瘤医院', '肝胆胰外二科', '肝门部胆管癌及胆囊癌的外科及综合治疗'],
    '北京大学肿瘤医院肝胆胰外二科',
    'Peking University Cancer Hospital, Hepatobiliary and Pancreatic Surgery',
  ),
  pkuDay: department(
    pku + 'Departments/Main/Index_21228.html',
    /肿瘤免疫治疗(?!相关|不良|后)/,
    ['日间化疗病区-北京大学肿瘤医院', '门诊化疗、靶向治疗、免疫治疗'],
    '北京大学肿瘤医院日间化疗病区，免疫治疗需核实适应证',
    'Peking University Cancer Hospital, day care. Confirm immunotherapy eligibility.',
  ),
  pumchStone: department(
    'https://www.pumch.cn/detail/13286.html',
    /泌尿(?:外科|系).{0,8}复杂结石|肾结石|输尿管结石/,
    ['结石门诊-北京协和医院', '泌尿系结石专科门诊', '肾结石及输尿管结石'],
    '北京协和医院泌尿系结石专科门诊',
    'PUMCH urinary stone clinic',
  ),
}
export const isConsultationDepartment = (id: string) => Object.hasOwn(consultationDepartments, id)

export const isVisitListing = (id: string): id is keyof typeof internationalVisits =>
  Object.hasOwn(internationalVisits, id)

const clean = (value: string) => visible(value).replace(/\s/g, '')
export const chinaDay = (time: number) => new Date(time + 8 * 3600000).toISOString().slice(0, 10)

// Keep dates and individual fee cells together. Nearby rows may be ordinary
// clinics or unrelated services (e.g. a nutrition consult matching a cancer).
export function visitEvidence(id: keyof typeof internationalVisits, doc: string, checkedAt: string) {
  const meta = internationalVisits[id]
  const time = Date.parse(checkedAt)
  const text = clean(doc)
  if (!Number.isFinite(time) || !meta.verify.every((token) => text.includes(token))) return
  const rates: { date: string; cny: number }[] = []
  const physicians = doc
    .split(/<tr\s+class="tr2">/i)
    .slice(1)
    .filter((row) => {
      const profile = row.split('<td class="tab-box td2">', 1)[0]
      const dept = profile.match(/<div class="td">([^<]+)<\/div>/)?.[1].trim()
      return dept && meta.department.test(dept) && clean(profile).includes(meta.required)
    })
  if (!physicians.length) return
  for (const physician of physicians) {
    for (const row of physician.split(/<td\s+class="ith1">/i).slice(1)) {
      const title = clean(row.split('</td>', 1)[0])
      const department =
        title.match(/^国际医疗\((.+)\)$/)?.[1] ?? title.match(/^(.+)门诊\(西院国际医疗\)$/)?.[1]
      if (!department || !meta.department.test(department)) continue
      for (const [, table] of row.matchAll(/<table class="table2">([\s\S]*?)<\/table>/gi)) {
        const date = table.match(/<th[^>]*>\s*(20\d\d\.\d\d\.\d\d)<br/i)?.[1].replaceAll('.', '-')
        if (
          !date ||
          date < chinaDay(time) ||
          date > chinaDay(time + 7 * 86400000) ||
          !Number.isFinite(Date.parse(date)) ||
          chinaDay(Date.parse(date)) !== date
        )
          continue
        const cells = [...table.matchAll(/<td>([\s\S]*?)<\/td>/gi)].map((m) => clean(m[1]))
        if (cells.length !== 4 || cells[0] !== '门诊诊查费') continue
        for (const value of cells.slice(1)) {
          if (/^[1-9]\d{0,3}$/.test(value)) rates.push({ date, cny: Number(value) })
        }
      }
    }
  }
  return rates
}
