// A published price rule and a clinical example have separate purposes.
// Neither one establishes a hospital offer, a dose or personal eligibility.
const courseGuidance=['按疗程设置封顶线','质子放疗政府指导价全疗程费用17万元左右','重离子放疗政府指导价全疗程费用在20万元以内']
export const courseSources = {
  nhsaProton:{
    url:'https://www.nhsa.gov.cn/art/2026/4/23/art_14_20296.html',
    match:(s:string)=>/质子|重离子|碳离子|pr[oó]ton|(?:carbon|heavy) ion|ion (?:berat|karbon)|íons de carbono/i.test(s),
    verify:['国家医疗保障局',...courseGuidance],
    zh:'国家医保局分别列出单个完整疗程质子放疗的参考值、重离子放疗的上界。两项不合并，不是入院总价，不适用国际部或短程。',
    en:'NHSA guidance for one full course. The proton estimate and heavy-ion upper bound are separate. Neither is an admission, international clinic or short-course quote.',
  },
  npcStandardCourse:{
    url:'https://pmc-oa-opendata.s3.amazonaws.com/PMC13009139.1/PMC13009139.1.xml',
    match:(s:string)=>/鼻咽癌|nasopharyn|nasofaring/i.test(s) && /调强|IMRT|intensity.modulated/i.test(s),
    verify:['10.1007/s12094-026-04252-5','33–35fractions(2.0–2.12Gyperfraction)','over7weeks'],
    zh:'初治鼻咽癌常规分割示例。仅用于估算服务量，不是个体处方。',
    en:'Example of standard fractionation for an initial nasopharyngeal cancer course, to illustrate billing units only.',
  },
}
export type CourseSource=keyof typeof courseSources

// The same national bulletin reproduced in full, including both units and
// the issuer. This is not a second institution or an alternative tariff.
export const courseBulletinCopy={
  url:'https://www.xunwu.gov.cn/xwxxxgk/xwzd6392/202604/a1354f0584ec458c96533cdac5b369c4.shtml',
  verify:['来源：国家医保局','生成日期：2026-04-24','新技术价格项目定价落地助力创新技术和产品规模化应用',
    ...courseGuidance],
  zh:courseSources.nhsaProton.zh,
  en:courseSources.nhsaProton.en,
}

export function courseSourceUrl(id:CourseSource,url:string){
  return id==='nhsaProton' && url===courseBulletinCopy.url ? courseBulletinCopy.url : courseSources[id].url
}
