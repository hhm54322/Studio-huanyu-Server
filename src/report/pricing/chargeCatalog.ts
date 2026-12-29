// Every capture is bound to a published code or exact pack, a unit and a
// specific price column. Unit references do not prescribe treatment or doses.
import { pathways } from './pathways.js'

function entry(source:keyof typeof pathways, cny:number, check:RegExp) {
  return {source,cny,check}
}
const y = (amount:number, check:RegExp) => entry('yantai',amount,check)
const drug = (amount:number, check:RegExp) => entry('longkou',amount,check)

export const prices = {
  simpleGraft:entry('cqDental',1231,/330609016口腔内植骨费\(简单\).{1,150}牙位(\d+)甲类/),
  sinus:entry('cqDental',3033,/330609018口腔内植骨费\(复杂\).{1,160}牙位(\d+)1\.上颌窦囊肿/),
  singleCrown:entry('cqDental',423.6,/种植牙冠修复置入费\(单颗\)-临时冠修复置入收取指种植体上部固定义齿的临时冠修复置入。牙位([\d.]+)自费/),
  zygoma:entry('nmgDental',1500,/HHD6130100a颧骨种植体植入术手术种植体(?:&nbsp;)*(\d+)HHE/),
  scaling:y(4,/310513001洁治包括超声洁治或手工洁治,不含洁治后抛光每牙(\d+)310513002/),
  rootPlaning:y(10,/310513002龈下刮治.{1,32}每牙(\d+)后牙龈下刮治加收16元/),
  impacted:y(350,/330604006阻生牙拔除术.{1,36}每牙(\d{3})315280/),
  complexExtraction:y(95,/330604005复杂牙拔除术.{1,126}拔除困难每牙(\d{2})8576330604006/),
  molar:y(45,/330604004磨牙拔除术包括该区段多生牙每牙(\d{2})4136330604005/),
  denture:y(80,/310518002塑料可摘局部义齿.{1,50}每牙(\d+)10牙以上按10牙收/),
  reline:y(20,/310519012义齿组织面重衬包括硬衬、软衬特殊材料每平方厘米(\d+)310519013/),
  adjust:y(20,/310519006调改义齿.{1,35}调整卡环次(\d+)310519007/),
  temporary:y(60,/310517001e临时修复体.{1,30}每牙(\d+)进口手调/),
  panorama:y(40,/210102010曲面体层摄影\(颌全景摄影\)片数(\d+)数字化X线机加收20元/),
  checkup:y(6,/普通门诊诊察费.{1,60}次(\d)54/),
  field:y(100,/310300005b电脑、动态次(\d+)310300006/),
  cornea:y(80,/310300040角膜地形图检查次\(单眼\)(\d+)310300041/),
  endothelium:y(80,/310300041角膜内皮镜检查次(\d+)录象记录/),
  eyeUS:y(25,/220201007浅表组织器官B超检查每个部位(\d+)计价部位分为:1\.双眼及附属器/),
  angiogram:y(150,/310300054眼底血管造影包括眼底荧光血管造影\(FFA\).{1,28}单侧(\d+)310300055/),
  retina:y(378,/310300080视网膜激光光凝术次(\d+)单眼,多波长激光/),
  glucose:y(4,/250302001b各种酶法次(\d+)250302001c/),
  therapy:y(56,/340200020运动疗法.{1,77}45分钟(\d+)340200021/),
  revision:y(4810,/331507014人工关节翻修术人工关节单侧(\d{4})43293848/),
  chestDrain:y(505,/330703017胸腔闭式引流术.{1,50}腹腔穿刺置管术次(\d{3})455405/),
  abscess:y(650,/310905008膈下脓肿穿刺引流术包括腹腔脓肿、胆汁穿刺引流;不含超声定位引导次(\d+)310905009/),
  spinalRemoval:y(1980,/331501054脊柱内固定物取出术次(\d{4})17801580/),
  dressing:y(14,/120600004小换药功能性敷料次(\d+)敷料面积10\(含\)平方厘米以下/),
  augment:entry('quzhou',28000,/骨小梁髋臼垫块G20\/50-10TT0000014205个(\d+\.00)/),
  privateRoom:entry('gongqing',60,/011105000010000床位费\(单人间\)床位\/日床位\/日(\d+\.00)011/),
  sharedRoom:entry('gongqing',18,/011105000040000床位费\(多人间\)床位·日床位·日(\d+\.00)011/),
  bed:y(35,/110900001a四人以上间床日(\d{2})3020110900001b/),
  intensive:y(300,/110900003监护病房床位费.{1,190}污水处理费床日(\d+)保留普通床位/),
  ventilation:y(15,/310603001呼吸机辅助呼吸.{1,60}小时(\d+)310603002/),
  petRegion:y(3700,/230400010正电子发射计算机断层.{1,42}\(PET\/CT\)核素药物,造影剂每个部位(\d+)全身显像/),
  petExtra:y(2300,/综合显像\(PET\/CT\)核素药物,造影剂每个部位3700全身显像加收(\d+)元/),
  imrt:y(1300,/240300015适型调强放射治疗\(IMRT\)次(\d+)每增加一个靶点/),
  plan:y(480,/240100004特定计算机治疗计划系统包括加速器适型、伽玛刀、X刀之TPS次(\d+)每修改/),
  kras:y(640,/250700019KRAS基因突变检测次(\d+)(?!\d)/),
  typing:y(800,/260000022人组织相容性抗原I类\(HLA-I\)分型.{1,50}260000022b基因配型组(\d+)260000023/),
  marrow:y(65,/310800001骨髓穿刺术次(\d+)310800002/),
  infusion:y(5,/120400006静脉输液包括输血、留置静脉针、注药组(\d+)2瓶\(含2瓶\)以上/),
  cisplatin:drug(57.76,/顺铂注射液注射剂50ml:50mg1瓶\/盒齐鲁制药有限公司盒([\d.]+)司库奇/),
  goserelin:drug(1073.75,/戈舍瑞林缓释植入剂缓释植入剂3\.6mg1支\/盒AstraZenecaUKLimited盒([\d.]+)醋酸/),
  osimertinib:drug(4966.2,/奥希替尼片片剂80mg30片\/盒AstraZenecaAB盒([\d.]+)甲磺酸/),
  pemetrexed:drug(86,/培美曲塞二钠注射剂100mg\(按C20H21N5O6计\)1瓶\/盒山东新时代药业有限公司盒([\d.]+)注射用/),
  sorafenib:drug(498,/索拉非尼片片剂\(薄膜衣片\)0\.2g\(以索拉非尼计\)60片\/盒石药集团欧意药业有限公司盒([\d.]+)甲钴胺/),
  trastuzumab:drug(5500,/注射用曲妥珠单抗注射剂440mg\(20ml\)\/瓶1瓶\/盒GenentechInc\.盒([\d.]+)注射用/),
  cyclophosphamide:drug(24.15,/注射用环磷酰胺注射剂0\.2g1瓶\/盒BaxterOncologyGmbH盒([\d.]+)注射用/),
  letrozole:drug(79.02,/来曲唑片片剂2\.5mg30片\/盒浙江海正药业股份有限公司盒([\d.]+)赖氨/),
  gemcitabine:drug(18.9,/注射用盐酸吉西他滨注射剂0\.2g\(按吉西他滨计\)1支\/支齐鲁制药\(海南\)有限公司支([\d.]+)注射用/),
  bevacizumab:drug(1126,/贝伐珠单抗注射液注射剂100mg:4ml1支\/盒齐鲁制药有限公司盒([\d.]+)贝伐/),
  tislelizumab:drug(1253.53,/替雷利珠单抗注射液注射剂10ml:100mg1瓶\/盒广州百济神州生物制药有限公司.{1,40}盒([\d.]+)替米/),
  fluconazole:drug(26.45,/氟康唑胶囊胶囊剂0\.15g1粒\/盒晖致制药\(大连\)有限公司盒([\d.]+)氟康唑/),
  vincristine:drug(153.18,/注射用硫酸长春新碱冻干粉针1mg1瓶\/瓶深圳万乐药业有限公司瓶([\d.]+)注射用/),
  tocilizumab:drug(830,/托珠单抗注射液注射液80mg\/4ml1瓶\/盒ChugaiPharmaManufacturingCo\.,Ltd\.盒([\d.]+)妥布/),
}
export function verifyPrices(source:string,doc:string) {
  if (!Object.hasOwn(pathways,source)) return
  const text=doc.replace(/<[^>]*>/g,'').normalize('NFKC').replace(/[\s\u0001]/g,'')
  for (const [id,item] of Object.entries(prices)) {
    if (item.source!==source) continue
    const matches=[...text.matchAll(new RegExp(item.check,'g'))]
    if (matches.length!==1 || Number(matches[0][1])!==item.cny)
      throw Error('Price, product or unit changed: '+id)
  }
}
