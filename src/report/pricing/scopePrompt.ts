import { surgicalProcedure } from '../caseFacts.js'
import { oralCancer } from './serviceTopics.js'
import { cart, hip } from './projects.js'
import { complexImplant, complexImplantScope } from '../dentalKnowledge.js'
import { positiveRequests, treatmentBudgetRequested } from '../serviceScope.js'

const gastric = /胃癌|胃恶性肿瘤|(?:gastric|stomach) (?:cancer|carcinoma|adenocarcinoma)|câncer (?:gástrico|de estômago)|(?:kanser|kanker) (?:perut|lambung|gastrik)/i
const cataract = /白内障|cataract|catarata|katarak/i
const operation = /手术|切除|植入|置换|超声乳化|外科治疗|\b(?:surgery|operation|removal|extraction|resection|replacement|implantation|phacoemulsification|gastrectomy|cirurgia|facoemulsificação|operasi|pembedahan|fakoemulsifikasi)\b/i
const eye = /眼科|视力|眼底|ophthalm|eye exam|visual acuity|oftalm|mata|visão/i
export const modulatedRadiation = /调强放疗|调强放射治疗|\bIMRT\b|intensity.modulated (?:radio|radiation)/i

// These are billing constraints, never a menu of treatments. A diagnosis,
// negative history or previously completed intervention is not an order.
export function pathwayContext(query:string, assessmentOnly = false, dual = false, treatment = !assessmentOnly && (dual || treatmentBudgetRequested(query))) {
  const hints = [
    treatment
      ? '主表以本次所问治疗为中心。先写实施项目、计费单位和一个明确的自费假设，术式和治疗方案最终由接诊医生判断。'
      : '建档、问诊查体、阅读已有报告和书写病历若属于诊查费含项，不单独收费。区分初诊、病理切片复阅、影像重读、书面第二意见和多学科会诊。新开检查按需另列，已有检查能否沿用由接诊医生判断。不可据此推定减免或承诺不复查。',
    '医院推荐和其他分院价格不能证明接诊或收费。复诊不得默认按专家或多学科会诊计。计价依据须匹配本次医院、地点、渠道、服务、单位和数量。以下条件仅用于核对已选服务，不能据此增加项目。',
  ]
  const service = positiveRequests(query).join(' ')
  if (/PET\b|PET[/-]?CT|正电子/i.test(service))
    hints.push('PET/CT按扫描范围、示踪剂和增强要求匹配。局部、躯干和全身不合成价格区间。')
  if (/病理|切片|patholog|patolog|biops|lamina|preparat/i.test(service))
    hints.push('切片复阅按例，区分已有切片会诊、加做染色、分子检测和重新取材。只对已确定的服务计费。')
  if (eye.test(service) || cataract.test(service))
    hints.push('眼科检查需区分按次或按眼收费，写清眼别、数量和具体检查方法。')
  if (assessmentOnly) return hints
  if (treatment && (operation.test(service) || surgicalProcedure.test(service)))
    hints.push('询问手术的估算应有明确术式及手术收费。项目名只写术式和计费阶段。麻醉、常规耗材、床位和护理等合并计费项写在备注，单独收费的项目另列。把术前影像和病理活检用于判断手术条件，切缘和术后病理用于讨论下一阶段。术后需另选药品和用量的辅助治疗只写在条件项目中，不并入本次手术估算。')
  if (dual) hints.push('独立门诊只涵盖专科问诊和讨论已有报告。分别填写本次问诊和后续治疗的金额。问诊价格只比较相同服务。')
  const oralTumour = oralCancer.test(service)
  if (oralTumour) hints.push('口腔恶性肿瘤按头颈肿瘤专科评估。手术、功能重建和后续治疗分清阶段，常规牙科套餐不能用于估算肿瘤治疗。')
  if (!oralTumour && complexImplant.test(service)) hints.push(complexImplantScope)
  if (!oralTumour && /鼎植|dingzhi/i.test(service)) hints.push('福民和罗湖分别核对，单颌套餐不能据其他门店报价认定除外项。')
  if (!oralTumour && /种植|植骨|植体|(?:dental |arch )?implants?\b|all[ -]?on[ -]?[46]|implan gigi|implante dent/i.test(service) &&
      /牙|颌|齿|种植|口腔|dental|teeth|tooth|arch|all[ -]?on|gigi|dent/i.test(service))
    hints.push('按牙位、颗数或颌区分种植服务，分清手术、植体、基台、临时牙与最终修复的包含范围和复诊安排。不要把已明确包含的服务再列成加收费或未知项。缺牙区明确无余牙时，不要假定需要拔牙。即刻修复要看初期稳定性，不能把临时牙当作最终牙。固定桥与覆盖义齿按摘戴、清洁和维护比较，植体数须按设计核定，范围有重叠时不能断言哪种更少。')
  if (cart.test(service)) hints.push(
    '只采用患者资料里明确的最新病理亚型、转化关系、靶点及已经完成的治疗线数。疗程次数、用药次数和拟行方案均不能推定为线数。单说淋巴瘤复发不能推定大B细胞、CD19或某种制剂。分型未明先回答本次血液科评估，说明哪些结果能改变决定。核对本次是否涵盖单采、清淋、制剂、回输和住院。桥接、并发症处置及重症监护仅在实际需要时发生，和常规监测分开。',
    '行前病历初评、到院一次专科诊查、正式病理复核和后续治疗分别计价。按一家机构的一项服务核算。免费病历初评不能覆盖到院费用。具体制剂的调价按回输日期、适应证及国际自费条件判定，禁止代入另一中心套餐。时间线、问答和陪同建议须按同一安排，未经医生评估不预设连续留华或可返家。',
    '费用规划需回答若进入治疗阶段一次医疗疗程要准备多少钱。分型未明时保留未知状态，按假设说明适用条件和所需病理资料，不能替患者选药。国际自费整疗程估算只能作为独立的有条件预算说明，不写入医院收费、医疗合计、替代方案或海外比价。按回输日期核对制剂调价；不可沿用调价前的同类套餐，不可换入其他来源的药价推算总额。药费属于疗程的一部分，不能重复相加。若只问初诊则只回答初诊。',
    '没有同一中心的完整套餐时，制剂和院内医疗服务分行，医疗服务只计不含制剂的收费。制剂含厂内制备和放行质检。缺少适用制剂自费依据则制剂cny为null，不能把整包金额留作服务费，不能拿厂商标价、医保标准、单采或生产费代替。',
  )
  if (hip.test(service)) hints.push('初次单侧全髋置换如套餐除外假体，单列整套标准假体。升级差价限同院同一方案。区分翻修、住院康复与出院后康复。')
  if (cataract.test(service) && operation.test(service))
    hints.push('按手术眼数核对操作费和人工晶体的包含情况，按所问晶体类型计费。测量、材料和复诊仅在确属独立收费时单列。')
  if (gastric.test(service) && operation.test(service))
    hints.push('如询问胃癌手术住院事件，区分术式和范围，不能套用单项切除术价格。')
  if (modulatedRadiation.test(service))
    hints.push('调强放疗按已指明的定位、计划、验证和照射范围核对，区分每次照射价与疗程费用。')
  if (/质子|重离子|碳离子|pr[oó]ton|(?:heavy|carbon)[ -]ion|ion (?:berat|karbon)|íons? de carbono/i.test(service))
    hints.push('区分质子和重离子、评估和治疗、定位计划和照射、单疗程和再照射。没有完整范围依据时不报全程金额。照射单项或上限不能代替评估费或完整医疗费。')
  return hints
}
