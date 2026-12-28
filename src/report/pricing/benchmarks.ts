import { projects } from './projects.js'
// Reviewed examples are a separate evidence class from the hospital's quote.
// An individual listing is not a payable bill. Only the named, dated scenarios
// with an explicit unit and indication in scenarios.ts may consume one.
export const sources = {
  axicabtagene: {
    url:projects.whAxi.url, date:projects.whAxi.date, unit:'dose', cny:1200000,
    verify:/2025-08-21.*120万元／针的复星凯特阿基仑赛注射液/s,
  },
  relmacabtagene: {
    url:projects.shRelma.url, date:projects.shRelma.date, unit:'vial', cny:1290000,
    verify:/时间：2026-11-17.*瑞基奥仑赛注射液（CAR-T）.*进医保前，其定价为129万元\/支/s,
  },
  product: {
    url:'https://www.hunan.gov.cn/hnszf/hnyw/zwdt/202607/t20260729_34035687.html',
    date:'2026-07-29', unit:'dose', cny:999000, relma:1290000,
    verify:/纳基奥仑赛注射液.{0,60}瑞基奥仑赛注射液.{0,60}定价分别为99\.9万元\/针、129万元\/针/,
  },
  indication: {
    url:'https://www.nhsa.gov.cn/attach/Ypsn2026/YPSW202600459/YPSW202600459%28ppt%29.pdf',
    pages:[1,2,3,4,5,6], verify:/纳基奥仑赛.{0,800}成人.{0,40}(?:B-ALL|B细胞急性淋巴细胞白血病)/i,
  },
  visit: {
    url:'https://www.gamyy.cn/gzb/convenience/medical_guide/96279.html',
    unit:'visit', cny:[300,1600],
    verify:/国际医疗部门诊诊查费从300元\/次至1600元\/次/,
  },
  shanghaiProton: {
    url:'https://www.shanghai.gov.cn/cmsres/9f/9fe53154f12b48e6af2e21011a4d85b6/88dfc070e86bdef0778f1ca3ac98abc8.pdf',
    date:'2026-04-20',pages:[9],amount:40000,next:15000,cap:170000,
    verify:/013401030050000外照射治疗（质子放疗）.{0,220}次400004000040000每增加一次加收15000元，同一适应症每疗程最高不超过170000元/,
  },
  externalBeam: {
    url:'https://www.cancerresearchuk.org/about-cancer/nasopharyngeal-cancer/treatment/radiotherapy/external',
    weeks:[5,7], perWeek:5,
    verify:/nasopharyngealcancer.*onceaday,fromMondaytoFriday.*between5and7weeks/is,
  },
  eye: {
    url:'https://www.jining.gov.cn/art/2026/4/9/art_85456_2875014.html',
    date:'2026-04-09', pressure:12,slit:12,fundus:10,refraction:10,oct:180,
    verify:/梁山县人民医院.*310300007验光.{0,40}项10(?=310).*310300027眼压检查.{0,65}次12(?=310).*310300048裂隙灯检查次12(?=310).*310300056眼底检查.{0,35}次10(?=310).*310300064光学相干断层成相\(OCT\).{0,40}单侧180(?=310)/s,
  },
  pathology: {
    url:'https://www.shanwei.gov.cn/attachment/0/88/88112/971583.pdf',
    pages:[1,74], date:'2021', unit:'review', cny:103.20, stain:142.80,
    verify:/三级价二级价一级价.*270500002免疫组织化学染色诊断每个标本，每种染色.{0,30}142\.80.*270800008普通病理会诊.{0,45}103\.20/s,
  },
}
export const bAll = /(?:\bB(?:-cell )?[\s‑–-]?ALL\b|LLA[- ]B\b|(?:LLA|ALL) sel B|B(?:细胞|系)急性淋巴(?:细胞)?白血病|急性B淋巴细胞白血病|B[- ]cell acute lymphoblastic leuk[ae]+mia|leucemia (?:linfoblástica|linfoide) aguda (?:de células )?B\b|leukemia limfoblastik akut (?:sel )?B\b)/i
const relapsed = /复发|难治|relaps|refrat|refract|recidiv|refrakt|kambuh|berulang|r\/r\b/i
const pediatric = /儿童|未成年|小儿|患儿|p[aá]e?diatr|child|infant|crian[çc]a|anak|kanak|(?:^|\D)(?:1[0-7]|[1-9])\s*(?:岁|years?[- ]old|anos|tahun)/i
const otherProduct = /axicabtagene|relmacabtagene|阿基仑赛|瑞基奥仑赛|brexucabtagene|tisagenlecleucel|Kymriah|Tecartus|Yescarta|BCMA/i
const cart = /CAR[\s‐‑–-]?T\b|嵌合抗原受体|纳基奥仑赛|inaticabtagene/i
export const productItem = /细胞(?:制剂|产品|药品)|CAR[\s‑-]?T制剂|纳基奥仑赛|(?:cell |CAR[\s‑-]?T )?(?:drug |cell )?product\b|produto (?:de células|celular|CAR)|produk (?:sel|CAR)|inaticabtagene/i
export const pathologyItem = /病理(?:切片|会诊|复核|复阅|复审|重读)|(?:repeat |additional )?pathology (?:review|re-?read)|revisão (?:de lâminas|patológica|da patologia)|(?:semakan|tinjauan|telaah|kajian)(?: ulang)? patologi/i
export const visitItem = /门诊|初诊|问诊|consultation|consulta\b|konsultasi|rawat jalan|pesakit luar/i
export function productExample(text:string) {
  return cart.test(text) && bAll.test(text) && relapsed.test(text) && !pediatric.test(text) &&
    !otherProduct.test(text) && !/无复发|未复发|(?:no (?:signs? of )?|without (?:treatment or )?)relapse|not (?:relapsed|refractory)/i.test(text)
}
export function adultAtGeneration(birth?:string) {
  const ageCutoff = new Date()
  ageCutoff.setUTCFullYear(ageCutoff.getUTCFullYear()-18)
  return !!birth && /^\d{4}-\d\d-\d\d$/.test(birth) && new Date(birth) <= ageCutoff
}

export function lymphomaExample(text:string) {
  if (otherProduct.test(text.replace(/瑞基奥仑赛|relmacabtagene/gi,'')) ||
      /未复发|无复发|(?:no (?:signs? of )?|without (?:treatment or )?)relapse|not (?:relapsed|refractory)|(?:非|non[- ])B[- ]?(?:细胞|cell)|T[- ]?(?:细胞|cell|sel)|sel T\b|células T\b/i.test(text.replace(new RegExp(cart.source,'gi'),''))) return false
  if (!cart.test(text) || bAll.test(text) || pediatric.test(text) || !relapsed.test(text) ||
    !/淋巴瘤|lymphoma|linfoma|limfoma|\b(?:D?LBCL|LDGCB)\b/i.test(text) ||
    /霍奇金|(?<!non[- ])Hodgkin|T细胞淋巴瘤|T[- ]cell lymphoma|BCMA|纳基奥仑赛|inaticabtagene|tisagenlecleucel|brexucabtagene|Kymriah|Tecartus/i.test(text.replace(/非霍奇金/g,''))) return false
  return true
}

export function examples(text:string, review:boolean, birth?:string) {
  const leukemia=productExample(text)
  const lymphoma=lymphomaExample(text)
  return [
    ...(adultAtGeneration(birth) && !review && (leukemia || lymphoma) ? [{
      scope:(leukemia?'成人复发或难治性B-ALL，纳基奥仑赛':'仅适用于成人复发或难治大B细胞淋巴瘤获批适应证，瑞基奥仑赛')+'，每针公开标价示例。仅药品，不等于现价或国际报价，不得从此信息推断分型或用药。服务端按注明日期的单针示例单列',
      cny:leukemia?sources.product.cny:sources.product.relma,date:sources.product.date,unit:sources.product.unit,
    }] : []),
    ...(visitItem.test(text) || review ? [{
      scope:'广安门医院国际部仅门诊诊查费，非综合评估、病理或翻译套餐，不跨院套价',
      cny:sources.visit.cny,unit:sources.visit.unit,
    }] : []),
    ...(/病理|patholog|patolog|imuno.histo|biops/i.test(text) ? [{
      scope:'汕尾三级医院普通切片会诊旧标准，仅单项对照，不用于估计国际自费价',
      cny:sources.pathology.cny,unit:sources.pathology.unit,date:sources.pathology.date,
    }] : []),
  ]
}

// Single-item comparators, with their own issuer and unit. A combined
// examination cannot be priced by taking a subset of these services.
const eyeLabels = {
  zh:['梁山县人民医院参考','眼压','裂隙灯','眼底','验光','次','项','单侧'],
  en:['Liangshan County People’s Hospital reference','Tonometry','Slit lamp','Fundus exam','Refraction','test','item','eye'],
  id:['Acuan Rumah Sakit Rakyat Kabupaten Liangshan','Tonometri','Lampu celah','Funduskopi','Refraksi','tes','item','mata'],
  ms:['Rujukan Hospital Rakyat Daerah Liangshan','Tonometri','Lampu celah','Funduskopi','Refraksi','ujian','item','mata'],
  pt:['Referência do Hospital Popular do Condado de Liangshan','Tonometria','Lâmpada de fenda','Fundo de olho','Refração','exame','item','olho'],
}
export function eyeReference(item:string,lang:keyof typeof eyeLabels) {
  const [label,pressure,lamp,fundus,refraction,test,unit,eye]=eyeLabels[lang]
  if (/冠脉|冠状|血管|coron|angiog|angiografi|青光眼手术|surgery|cirurgia/i.test(item)) return
  const t=sources.eye
  const lines=[
    /眼压|tonometr|intraocular pressure|tekanan intraokular/i.test(item) && [pressure,t.pressure,test],
    /裂隙灯|slit[- ]lamp|lampu celah|lâmpada de fenda/i.test(item) && [lamp,t.slit,test],
    /眼底(?:镜)?检查|funduscop|fundoskop|fundus exam|fundo de olho|ophthalmoscop/i.test(item) &&
      !/眼底照相|摄影|photograph|fotografi|裂隙灯下眼底/i.test(item) && [fundus,t.fundus,test],
    /验光|\brefraction\b|refração|refraksi/i.test(item) && [refraction,t.refraction,unit],
    /OCT\b/i.test(item) && ['OCT',t.oct,eye],
  ].filter((x):x is (number|string)[]=>!!x)
  if (lines.length) return label+' 2026 · '+lines.map(([name,n,u])=>name+' CNY '+n+'/'+u).join(lang==='zh'?'，':', ')
}
