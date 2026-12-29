// Documents approved for offline verification. Evidence of availability,
// a ceiling, a package exclusion or a price enquiry is never a sale price.
import { pathways } from './pathways.js'
import { projects } from './projects.js'

export type DocumentCheck = {
  url:string
  kind:'service'|'package'|'cap'|'superseded'|'directory'|'product'|'enquiry'
  anchors:RegExp[]
  pages?:number[]
}
export const wholeSources = {
  nhsaCellScope:{
    url:'https://www.nhsa.gov.cn/art/2026/12/25/art_14_23751.html',kind:'service',
    anchors:[/CAR-T细胞治疗全流程诊疗/,/血细胞单采费/,/治疗评估和方案制定费/,
      /心电监护、血氧、血压体征监测/,/常规和特殊两档/],
  },
  uhbBridging:{
    url:'https://www.uhb.nhs.uk/media/ntaos0kh/car-t-therapy-appointment-schedule-haematology-pi.pdf',
    kind:'service',pages:[4],
    anchors:[/somepatientsneedextratreatment/i,/bridgingtherapy/i,/ifbridgingtherapyisrequired/i],
  },
  pkuph:{
    url:pathways.pkuph.url, kind:'service',
    anchors:[/InternationalPatients_PekingUniversityPeople/,/No\.11XizhimenSouthStreet/,
      /Expertconsultation:1,000–4,000RMBpervisit\./,
      /Inpatientward\(ifneeded\):1,000–1,500RMBperday\.Additionalexaminationortreatmentcosts/],
  },
  zjuHip:{
    url:projects.zjuHip.url, kind:'package',
    anchors:[/TotalHipReplacement/,/Standard:39,000CNY\(Excludesimplant\)/,
      /Robot[‐‑-]Assisted:64,000CNY\(Includesroboticactivationfee,excludesimplant\)/,
      /Fivenightsofhospitalstayinastandardroom/,/PricesarevaliduntilDecember31st,2026/,
      /Additional(?:special)?examinations,imaging,orpathology/,/Upgradetopremium/],
  },
  zjuKnee:{
    url:projects.zjuKnee.url, kind:'package',
    anchors:[/TotalKneeReplacement/,/Standard:36,000CNY\(Excludesimplant\)/,
      /Robot[‐‑-]Assisted:61,000CNY\(Includesroboticactivationfee,excludesimplant\)/,
      /Fournightsofhospitalstayinastandardroom/,/PricesarevaliduntilDecember31st,2026/,
      /PackageExclusions.*outpatientrehabilitation/],
  },
  bjCancer:{
    url:'https://www.bjcancer.org/Interactions/HisInquiry/MedicalPrice?medicalPriceTypeId=2&name=HL',
    kind:'directory',
    anchors:[/北京大学肿瘤医院/,/名称规格单位单价项目类别项目编码/,/胰动脉化疗术\/人次700/],
  },
  dingzhi:{
    url:'https://ft.shdingzhidental.com/',kind:'directory',
    anchors:[/深圳莲塘鼎植口腔门诊部/,/深圳市罗湖区莲塘街道/,/穿颧种植、VIIV穿翼板种植/,/上頜竇內外提升術/],
  },
  btch:{
    url:'https://www.btch.edu.cn/xxdt/ywgk/ywgkylfwxx/70743.htm',kind:'directory',
    anchors:[/清华大学附属北京清华长庚医院/,/医疗服务价格发布日期:2021-08-24/,/价格查询/],
  },
  shcaOld:{
    url:'https://www.shca.org.cn/Home/news/content/id/291/pid/158',kind:'superseded',
    anchors:[/230400010aPET\/CT全身检查含同位素药物次7500/,/230400010bPET\/CT局部检查含同位素药物次4500/],
  },
  shNotice:{
    url:'https://www.shanghai.gov.cn/gwk/search/content/f5dd5e766bf54230b98f5c19024f3067',kind:'cap',
    anchors:[/本通知自2025年4月30日起执行/,/此前文件与本通知不一致的,以本通知为准/],
  },
  shLimit:{
    url:'https://www.shanghai.gov.cn/cmsres/04/0466261038644e8386cd5f7588e05452/c19f09d00a1973186425d9ff36445908.pdf',
    pages:[13,14],kind:'cap',
    anchors:[/PET\/CT/,/含同位素药物收费不超过4000元/,/躯干检查含同位素药物收费最高不超过5500元/,/全身检查含同位素药物收费最高不超过6500元/],
  },
  cicams:{
    url:'https://www.cicams.ac.cn/dzb/jiuzhen/jiage/detail/15303.html',kind:'enquiry',
    anchors:[/医疗服务价格、药品耗材价格/,/中国医学科学院肿瘤医院APP进行查询/],
  },
  jiahui:{
    url:'https://jiahui.com/en/news/235',kind:'product',
    anchors:[/MedicationPriceReduction/,/Carteyva/,/infusionsadministeredonorafterJanuary1,2027/],
  },
  jicc:{
    url:'https://www.jiahui.com/service/36',kind:'enquiry',
    anchors:[/嘉会医疗/,/获取进一步的医疗费用估算/],
  },
} satisfies Record<string,DocumentCheck>

export function checkSource(source:DocumentCheck,doc:string) {
  const body=doc.replace(/<(script|style)\b[^>]*>[^]*?<\/\1>/gi,'')
    .replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/gi,'').normalize('NFKC').replace(/\s+/g,'')
  const index=source.anchors.findIndex(a=>!a.test(body))
  if(index!==-1) throw Error('Scope or price changed at anchor '+(index+1))
}
