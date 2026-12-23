import { hip, knee, spine, cart } from './projects.js'

// These are historical evidence anchors. They confer neither eligibility nor a live hospital quotation.
const proton = (s: string) => /质子|\bproton\b/i.test(s)
const partial = (s: string) =>
  /单髁|单间室|unicompartmental|partial knee|\bUKA\b/i.test(s)
export const technology = {
  makoKnee: {
    url: 'https://www.xjmu.edu.cn/info/1058/9139.htm',
    match: (s: string) => knee.test(s) && !partial(s),
    verify: [
      '新疆医科大学第一附属医院',
      'Mako机器人全膝关节置换术',
      '2021-06-18',
    ],
    zh: '新疆医科大学一附院2021年报道使用Mako辅助全膝置换，仅作既往技术案例。',
    en: 'Xinjiang Medical University First Affiliated Hospital reported Mako-assisted total knee replacement in 2021. Historical example only.',
  },
  makoHip: {
    url: 'https://www.xjmu.edu.cn/info/1058/8321.htm',
    match: (s: string) => hip.test(s),
    verify: [
      '新疆医科大学第一附属医院',
      'MAKO机器人全髋关节置换术',
      '2020-05-14',
    ],
    zh: '新疆医科大学一附院2020年报道使用MAKO辅助全髋置换，仅作既往技术案例。',
    en: 'Xinjiang Medical University First Affiliated Hospital reported MAKO-assisted total hip replacement in 2020. Historical example only.',
  },
  makoPartial: {
    url: 'https://qmc.qdu.edu.cn/yxj/info/1013/1032.htm',
    match: partial,
    verify: ['青大附院', 'Mako机器人辅助膝关节单间室置换术', '2023-04-27'],
    zh: '青大附院2023年报道Mako辅助单间室膝关节置换。与全膝置换分开核价。',
    en: 'Qingdao University Hospital reported Mako-assisted partial knee replacement in 2023. Quote separately from total knee replacement.',
  },
  spineNav: {
    url: 'https://med.sustech.edu.cn/en/teachersMore?AID=372',
    match: (s: string) =>
      spine.test(s) &&
      /置钉|融合|机器人|导航|fusion|robot|navigation|\b(?:PLIF|TLIF)\b/i.test(
        s,
      ),
    verify: ['南方科技大学医学院', 'O形臂辅助天玑机器人脊柱手术（2019'],
    zh: '南方科技大学医学院资料记录2019年O形臂辅助天玑机器人脊柱手术，不代表当前设备或排期。',
    en: 'SUSTech records O-arm assisted TiRobot spine surgery in 2019. Current equipment and availability require confirmation.',
  },
  axiHistory: {
    facts:[] as const,
    url: 'https://yjj.sh.gov.cn/ypjgyw/20210623/c99a0f481b4d47208ceb1b190f93f0a0.html',
    match: (s: string) =>
      cart.test(s) &&
      /大B细胞|大Ｂ细胞|DLBCL|large B.cell|阿基仑赛|axicabtagene/i.test(s),
    verify: [
      '上海市药品监督管理局',
      '2021-06-23',
      '阿基仑赛注射液',
      '接受二线或以上系统性治疗后复发或难治性大B细胞淋巴瘤成人患者',
    ],
    zh: '2021年阿基仑赛获批公告涉及既往至少二线系统治疗后的成人复发或难治性大B细胞淋巴瘤。实际适用以现行说明书和专科评估为准。',
    en: 'The 2021 axicabtagene approval concerned adults with relapsed or refractory large B-cell lymphoma after at least two prior lines. Check current labelling and specialist assessment.',
  },
  ruijinProton: {
    url: 'https://www.gzw.sh.gov.cn/shgzw_zxzx_gqdt/20241213/c7e63cc9ea4b40309c169cb1e836b59f.html',
    match: proton,
    verify: [
      '瑞金医院',
      '国产质子治疗装置研制及应用',
      '同步加速器+笔形束点扫描',
      '2024',
    ],
    zh: '上海瑞金医院参与的国产质子装置项目采用同步加速器和笔形束点扫描。不能据此推断重离子能力。',
    en: 'The proton system project involving Ruijin Hospital uses a synchrotron and pencil-beam scanning. This does not establish carbon-ion capacity.',
  },
  particleVolume: {
    facts:['institution'] as const,
    url: 'https://www.shanghai.gov.cn/nw4411/20250111/0cf84c46390f42ac8060a168e24517ed.html?siteId=1',
    match: (s: string) => proton(s) || /重离子|carbon.ion/i.test(s),
    verify: [
      '上海市质子重离子医院',
      '2025-01-11',
      '2024年，市质子重离子医院治疗量达1211例',
    ],
    zh: '上海市质子重离子医院2024年治疗量为1,211例，涵盖各病种，仅为单院年度资料。',
    en: 'Shanghai Proton and Heavy Ion Center reported 1,211 cases in 2024 across diagnoses. One center only.',
  },
}
