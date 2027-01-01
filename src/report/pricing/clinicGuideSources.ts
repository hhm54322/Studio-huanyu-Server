import { accessMarkets } from './marketAccess.js'
import { visible } from './projects.js'

const guide = (url:string, zh:string, en:string, verify:string[]) => ({url,zh,en,verify})

// Registration, language and consultation channels are operational facts.
// These pages never establish a clinical indication, price or score.
export const accessSources = {
  ...accessMarkets,
  sinoCenter:guide('https://www.suhhealth.com/articles/zh-Hans/use-case/car-t-cell-therapy-cancer-immunotherapy/',
    '上海曜影医院 CAR-T 细胞治疗国际会诊中心','Shanghai SinoUnited Hospital international CAR-T consultations',
    ['曜影医疗','CAR-T 细胞治疗国际会诊中心','服务于全球患者，提供远程评估','对于前往我们上海机构就医的国际患者',
      '流程始于远程咨询和对病历的全面审查，以便在出行前确认适用性']),
  dzSzDental:guide('https://ft.shdingzhidental.com/',
    '深圳鼎植口腔全科诊疗方向','Shenzhen Dingzhi general dentistry',
    ['深圳','鼎植口腔','口腔全科医师','如根管治疗、牙体牙髓病治疗等']),
  tjHosp:guide('https://www.tj.gov.cn/beta/zwgk/ggqsydwxxgk/ylws/yy/202409/t20240906_6719666.html',
    '天津政务网 · 天津市天津医院院区与医院简介','Tianjin Hospital campuses, Tianjin municipal directory',
    ["天津市天津医院（河西院区）","大型现代化三级甲等综合性医院","为一院二址：分为河西院区、和平院区","天津市河西区解放南路406号","天津市和平区睦南道122号"]),
  sphicReg:guide('https://www.sphic.org.cn/jztz/index_14.aspx',
    '上海市质子重离子医院预约与就诊流程','Shanghai Proton and Heavy Ion Center appointments',
    ["上海市质子重离子医院","我院门诊施行全预约制","目前，我院暂未开展14周岁及以下患者的质子重离子放疗","首次专家门诊初步判断患者具有质子重离子放疗指征","安排患者参加院级多学科综合讨论","确定适用质子重离子放疗后，按流程办理住院手续及制定放疗计划"]),
  pkucApp:guide('https://www.bjcancer.org/Html/News/Articles/5268.html',
    '北京大学肿瘤医院初诊预约咨询','Peking University Cancer Hospital initial booking enquiries',
    ["北京大学肿瘤医院门诊患者就诊须知","为初次来我院相关科室就诊的患者提供预约相关的咨询服务","通过“北大肿瘤医院”app端初诊咨询服务","现开展初诊咨询服务的科室有"]),
  btIntl:guide('https://www.btch.edu.cn/tszl/gjyl/gjyljs/index.htm',
    '北京清华长庚医院国际医疗中心就诊服务','Beijing Tsinghua Changgung Hospital international services',
    ["北京清华长庚医院国际医疗中心","为您提供特需知名专家的预约及门诊挂号服务","护士全程导诊"]),
  idPumch:guide('https://www.pumch.cn/research/gudie.html',
    '北京协和医院概况','Peking Union Medical College Hospital profile',
    ["北京协和医院","集医疗、教学、科研于一体的现代化综合三级甲等医院"]),
  idcicams:guide('https://www.cicams.ac.cn/zyb/profile/57.html',
    '中国医学科学院肿瘤医院简介','Cancer Hospital, Chinese Academy of Medical Sciences profile',
    ["中国医学科学院肿瘤医院是国家卫生健康委所属三级甲等肿瘤专科医院"]),
  idshca:guide('https://www.shca.org.cn/home/news/info/id/323.shtml',
    '复旦大学附属肿瘤医院概况','Fudan University Shanghai Cancer Center profile',
    ["复旦大学附属肿瘤医院","集医、教、研、防为一体的三级甲等肿瘤专科医院","医院设有徐汇院区、浦东院区"]),
  idbjcancer:guide('https://www.bjcancer.org/Html/Hospitals/Main/Description.html',
    '北京大学肿瘤医院简介','Peking University Cancer Hospital profile',
    ["北京大学肿瘤医院","集医、教、研、防于一体的三级甲等肿瘤专科医院"]),
  idtj1:guide('https://www.tj.gov.cn/zwgk/ggqsydwxxgk/ylws/yy/202409/t20240906_6719763.html',
    '天津政务网 · 天津市第一中心医院简介','Tianjin First Central Hospital, Tianjin municipal directory',
    ["天津市第一中心医院是一所","现代化三级甲等综合医院","市级医学中心之一"]),
  idPeople:guide('https://english.pkuph.cn/Overview.html',
    '北京大学人民医院概况','Peking University People’s Hospital profile',
    ["Peking University People's Hospital","PKUPH","is the first general hospital financed and operated by"]),
  idsz:guide('https://www.zs-hospital.sh.cn/jiuyi',
    '复旦大学附属中山医院概况','Zhongshan Hospital, Fudan University profile',
    ["复旦大学附属中山医院","也是上海市第一批三级甲等医院"]),
  idzju:guide('https://zp.z2hospital.com/apply/getaboutUs.action',
    '浙江大学医学院附属第二医院简介','Second Affiliated Hospital, Zhejiang University profile',
    ["浙大二院","浙江省西医发源地","全国首家三级甲等医院"]),
  idFah:guide('https://www.fahsysu.org.cn/basic/20879',
    '中山大学附属第一医院介绍','First Affiliated Hospital, Sun Yat-sen University profile',
    ["中山大学附属第一医院","连续六年在国家三级公立医院绩效监测中获评A++"]),
  sysuVisit:guide('https://english.sysucc.org.cn/index_24.aspx',
    '中山大学肿瘤防治中心国际患者就诊指南','SYSUCC international patient guide',
    ['Sun Yat-sen University Cancer Center','only Chinese phone number could be used for registration',
      'issued solely in Chinese','we do not offer translation services for any medical documentation']),
  fudanVisit:guide('https://www.shca.org.cn/home/news/info/id/334/tid/312/fid/267.shtml',
    '复旦大学附属肿瘤医院初诊流程','FUSCC first outpatient visit',
    ['复旦大学附属肿瘤医院','初诊病人请携带患者本人有效身份证件','建议首次前来就诊的患者先挂所患肿瘤的专病门诊（普通门诊）']),
  fudanPath:guide('https://www.shca.org.cn/Home/news/info/id/337/tid/312/fid/index.html',
    '复旦大学附属肿瘤医院病理会诊中心材料要求','FUSCC pathology review requirements',
    ['复旦大学附属肿瘤医院病理会诊中心','请提供原单位病理切片和相应的病理报告','姓名和病理切片号必须相符','初诊后根据会诊医生的建议']),
  cicamsReview:guide('https://www.cicams.ac.cn/dzb/yuan/fu.html',
    '中国医学科学院肿瘤医院远程服务','CICAMS institution-to-institution consultations',
    ['中国医学科学院肿瘤医院','单学科远程会诊','通过高清视频与加盟医院进行互动会诊','远程会诊仅为申请医院出具指导意见，不提供转诊、转院服务']),
  pumchBook:guide('https://www.pumch.cn/department_ims/detail/45226.html',
    '北京协和医院国际医疗部挂号指南','PUMCH International Medical Services registration',
    ['北京协和医院国际医疗部挂号指南','用患者本人身份证/护照/有效证件完成注册建档','东单院区国际医疗部','选择科室']),
  pkuphVisit:guide('https://english.pkuph.cn/care/overview_g7yU_57.html',
    '北京大学人民医院国际患者就诊指南','PKUPH international patient guide',
    ["Peking University People's Hospital",'PKUPH cannot provide telemedicine services for international patients',
      'Sending a trusted representative in Beijing with your medical records for an in-person expert consultation']),
  pkuThoracicSurgery:guide('https://www.bjcancer.org.cn/Html/Departments/Main/Index_21210.html',
    '北京大学肿瘤医院胸外一科，肺癌外科评估','Peking University Cancer Hospital, Thoracic Surgery I, lung cancer surgery assessment',
    ['北京大学肿瘤医院','胸部肿瘤外一科是以食管癌、肺癌及纵隔肿瘤诊治为主的临床科室','复杂肺癌外科手术和机器人肺癌手术']),
  pkuBreastCentre:guide('https://www.bjcancer.org/Html/Departments/Main/Detail_1212.html',
    '北京大学肿瘤医院乳腺癌预防治疗中心','Breast Cancer Center, Peking University Cancer Hospital',
    ['北京大学肿瘤医院乳腺癌预防治疗中心','保留乳房治疗','超声引导下的穿刺活检','乳房再造手术']),
  fudanBreast:guide('https://www.shca.org.cn/department/intro/id/317/pid/15.shtml',
    '复旦大学附属肿瘤医院乳腺外科','Breast surgery, Fudan University Shanghai Cancer Center',
    ['复旦大学附属肿瘤医院乳腺外科','诊断部、综合治疗部','依托多学科临床团队']),
  ruijinBreast:guide('https://www.rjh.com.cn/2018RJPortal/ruijin-hospital/departments-centers/Breast%20Disease%20Diagnosis%20and%20Treatment%20Center/index.shtml',
    '上海瑞金医院乳腺疾病诊治中心','Ruijin Hospital Breast Disease Diagnosis and Treatment Center',
    ['Ruijin Hospital','Breast Disease Diagnosis and Treatment Center',
      'The center integrates the specialties of breast surgery, plastic surgery, radiotherapy, oncology, pathology, radiological diagnosis']),
  jiccVisit:guide('https://jicc.jiahui.com/about/4.html',
    '嘉会国际肿瘤中心预约流程','Jiahui International Cancer Center appointment guide',
    ['嘉会国际肿瘤中心','公众号','自助预约','上海嘉会国际医院','预约时段、病情描述、结算方式']),
}
export type AccessId=keyof typeof accessSources
export type GuideKey=AccessId | 'dzLuohu' | 'dzFumin' | 'dzOrtho'
export const isDentalGuide=(id:GuideKey):id is Exclude<GuideKey,AccessId> =>
  id==='dzLuohu'||id==='dzFumin'||id==='dzOrtho'
export const accessSource=(id:string):id is AccessId=>Object.hasOwn(accessSources,id)
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'')
export function verifyAccess(id:AccessId,doc:string){
  const text=clean(visible(doc))
  return accessSources[id].verify.every(word=>text.includes(clean(word))) &&
    !/停止(?:办理|接受|提供)|暂停(?:服务|会诊|预约)|废止|此页已失效|不再适用|nolonger(?:available|applicable)|servicesuspended|hasbeenwithdrawn/.test(text)
}
