import { hip } from './projects.js'
import { complexImplant, complexImplantScope } from '../dentalKnowledge.js'
const gastric = /胃癌|胃恶性肿瘤|(?:gastric|stomach) (?:cancer|carcinoma|adenocarcinoma)|câncer (?:gástrico|de estômago)|(?:kanser|kanker) (?:perut|lambung|gastrik)/i
const cataract = /白内障|cataract|catarata|katarak/i
const nasopharynx = /鼻咽|nasopharyn|nasofaring|\bNPC\b/i
const eye = /眼科|视力|ophthalm|eye exam|visual acuity|oftalm|mata|visão/i
const cart = /CAR[\s‑–-]?T\b/i

export function pathwayContext(query:string) {
  const hints:string[]=['医院推荐、异地价目、同集团分店不是接诊或报价依据。按需项目仅保留患者所问或已有资料支持的范围。复诊不能默认按专家或多学科会诊计。X线按部位与体位，CT区分平扫和增强，血常规不得代表整套化验。已有资料不重复收费。',
    '普通门诊诊查含首诊建档、问诊查体、阅读已有结果和书写病历，不得再列挂号或初诊记录。新开的检查另列，眼科说明眼别与具体检查方式。只更换科室、收费项目和渠道不变时，两栏金额一致。',
    '单科医生阅读已有报告与病理切片重阅、影像重新判读、MDT分开。初诊要求含多项服务时逐项注明，不可用一次诊查费覆盖。',
    '金额只填对应的结构化字段。方案简介、费用解读、医院介绍及跨国结论不另写数字报价、条件项目加总或比较其他机构的单价。解释本次方案的主要支出和可能改变费用的条件。']
  if (complexImplant.test(query)) hints.push(complexImplantScope)
  hints.push('患者仅需一次问诊，并分别问专科初诊和后续治疗时，初诊独立列为一次专科问诊，患者可携已有报告。诊查费不含病理切片复阅、影像重读、书面第二意见、多学科会诊和新检查，不得用是否包含这些服务解释价格上限。后续治疗明细不再计入这次独立问诊。国际门诊的出诊价由系统按同医院同专科核对，不可移入治疗或其他医院的明细。')
  if (/鼎植|dingzhi/i.test(query)) hints.push('福民和罗湖分别核对，单颌套餐不能据其他门店报价认定除外项。')
  if (/PET|鼻咽|nasopharyn|nasofaring/i.test(query)) hints.push('PET/CT仅保留已指明的扫描范围、示踪剂和增强要求。局部、躯干和全身不可合成区间。住院按实际天数，病房日费不含治疗时只代表病房。')
  if (/膝|髋|关节|knee|hip |lutut|panggul|pinggul|joelho|quadril/i.test(query))
    hints.push('标准病房与单间差额须有同院房型、每晚标准和套餐已含天数。住院康复与出院后疗程分开。重建材料按同院型号、数量和基准差额核对。')
  if (/眼|视力|眼底|cataract|eye |ophthalm|katarak|mata|visão|catarata/i.test(query))
    hints.push('眼别与次数分开。眼部超声、眼眶影像、造影和全身筛查各自保留原范围，不将未知的检查固定成某一项。')
  if (/牙|口腔|dental|denture|gigi|odont|dente/i.test(query)) hints.push('种植方案中已含的临时修复、影像、复查、调改不再单列。另收时分清单颗、牙位、单颌，植骨注明简单或复杂、内外提升。穿颧和穿翼分别核对单颌、固定方式与材料，单枚手术费、半口套餐和技术差价不能替用。')
  if (/癌|肿瘤|白血病|淋巴瘤|cancer|tumou?r|câncer|kanker|kanser|lymphoma|linfoma|limfoma|leukemia|leucemia/i.test(query)) hints.push('基准已经含细胞产品时，改为院外结算不再加一次。桥接、移植评估、急救监护保留整项，不能用单个检查、药品或操作代替。不要凭病名给出个人用药方案。')
  if (/病理|切片|patholog|patolog|biops|lamina|preparat/i.test(query)) hints.push('已有切片复阅按例，单列已有切片病理会诊费。没有同院同渠道的整项依据不得把复阅加进备选总额。不得将个人门诊意见混同多学科书面报告。追加免疫组化按标本和染色，FISH区分单项与组合，重新取材按部位和术式，分别单列，仅在需要时另列，不能同时计入复阅费。')
  if (cart.test(query)) hints.push(
    '保留患者的亚型和既往线数。先列本人专科评估及既有病历复核，把单采、清淋、制剂、回输及住院分清。桥接治疗仅在需要时发生，和并发症治疗、重症监护一样只放extras，不混入常规采集、清淋或住院。不得把监测和实际发生并发症后的处置混在一行。',
    '按接诊地核实评估和方案制定的计费节点。常规与特殊回输费用互斥，已含的生命体征监测不得重收。厂内制备和放行质检不得重复计入。制剂和院内费用分开，没有该中心适用产品及自费依据时制剂cny为null。不能以厂商单针标价、医保支付标准、单采或生产费代替国际自费制剂价。',
  )
  if (hip.test(query)) hints.push('初次单侧全髋置换如套餐除外假体，应单列整套标准假体，不重复计零件；套餐内常规查房、护理和住院复查不再建行，出院后复查另列。常规术前检查不重复列。区分单独取出内固定与同台加收。升级差价只比较同一来源同厂整套型号，翻修和特殊补强另列。')
  if (eye.test(query)) hints.push('普通视力、裂隙灯、显然验光按次，眼底镜与眼压按眼，确认单眼或双眼。')
  if (cataract.test(query)) hints.push('按手术眼数，单列超声乳化联合植入手术费和晶体本身，区分非散光单焦点、散光与多焦点，术前测量、材料加收及复诊另核。')
  if (gastric.test(query)) hints.push('胃癌根治术按住院事件，不套用单项切除术价；区分联合脏器切除与姑息手术。围手术期化疗注明预算周期数，常规化验及预处理不得重复。')
  if (nasopharynx.test(query)) hints.push('普通切片会诊、头颈MRI、血常规和EBV DNA、含固定的模拟定位与调强计划、照射和口腔营养支持分别注明单位。既有检查可复用时不要重复计费。')
  if (/质子|重离子|碳离子|pr[oó]ton|(?:heavy|carbon)[ -]ion|ion (?:berat|karbon)|íons? de carbono/i.test(query)) hints.push('照射与定位计划分开。普通部基础照射按同一适应症单疗程计费，有实际分次数用实际数，禁止由上限猜次数。短程、再照射、多疗程和混合粒子须明示。质子和重离子不可合并报价，技术可行性评估仅是评估。没有逐项依据的粒子备选完整疗程，alternativeCny 留空，写明适用条件。不得把公开照射项目或上限当作评估费、整项医疗费。')
  return hints
}
