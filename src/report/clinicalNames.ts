import { departmental } from './pricing/departmentProfiles.js'
import type { GeneratedReport } from './types.js'
import { copyMetadata } from './reportCopy.js'

type Names=[string,string,string,string]
const locales=['en','id','ms','pt']
const cities:Record<string,Names|string>={
  '北京':['Beijing','Beijing','Beijing','Pequim'],
  '上海':['Shanghai','Shanghai','Shanghai','Xangai'],
  '广州':['Guangzhou','Guangzhou','Guangzhou','Cantão'],
  '杭州':'Hangzhou','天津':'Tianjin','成都':'Chengdu','武汉':'Wuhan','深圳':'Shenzhen',
  '苏州':'Suzhou','琼海':'Qionghai','海口':'Haikou','齐齐哈尔':'Qiqihar','博鳌':'Boao','南京':'Nanjing','重庆':'Chongqing',
}
const countries:Record<string,Names>={
  '中国':['China','Tiongkok','China','China'],
  '美国':['United States','Amerika Serikat','Amerika Syarikat','Estados Unidos'],
  '英国':['United Kingdom','Britania Raya','United Kingdom','Reino Unido'],
  '日本':['Japan','Jepang','Jepun','Japão'],
  '新加坡':['Singapore','Singapura','Singapura','Singapura'],
  '澳大利亚':['Australia','Australia','Australia','Austrália'],
  '阿联酋':['United Arab Emirates','Uni Emirat Arab','Emiriah Arab Bersatu','Emirados Árabes Unidos'],
}
// Licensed institution names and the city are one identity. Use the already
// matched provider, without letting a translation pick a different hospital.
const sites:Record<string,[string,string|Names]>={
  ...Object.fromEntries(Object.values(departmental).map(({org})=>[org[0],[org[1],org[2]]])),
  '上海市儿童医院':['上海',["Shanghai Children's Hospital",'Rumah Sakit Anak Shanghai','Hospital Kanak-Kanak Shanghai','Hospital Infantil de Xangai']],
  '北京协和医院':['北京',['Peking Union Medical College Hospital','Rumah Sakit Peking Union Medical College',
    'Hospital Kolej Perubatan Kesatuan Peking','Hospital da Faculdade de Medicina da União de Pequim']],
  '复旦大学附属中山医院':['上海','Zhongshan Hospital, Fudan University'],
  '中山大学附属第一医院':['广州','The First Affiliated Hospital, Sun Yat-sen University'],
  '复旦大学附属肿瘤医院':['上海','Fudan University Shanghai Cancer Center'],
  '中国医学科学院肿瘤医院':['北京','Cancer Hospital, Chinese Academy of Medical Sciences'],
  '中国医学科学院肿瘤医院深圳医院':['深圳','Cancer Hospital, Chinese Academy of Medical Sciences, Shenzhen Center'],
  '浙江大学医学院附属第二医院':['杭州','The Second Affiliated Hospital, Zhejiang University School of Medicine'],
  '天津市天津医院':['天津','Tianjin Hospital'],
  '北京大学人民医院':['北京',"Peking University People's Hospital"],
  '上海交通大学医学院附属瑞金医院':['上海','Ruijin Hospital, Shanghai Jiao Tong University School of Medicine'],
  '苏州大学附属第一医院':['苏州','The First Affiliated Hospital of Soochow University'],
  // https://www.chinablood.com.cn/jyb/contact_us.html
  '中国医学科学院血液病医院':['天津','Institute of Hematology and Blood Diseases Hospital, Chinese Academy of Medical Sciences'],
  '天津市第一中心医院':['天津','Tianjin First Central Hospital'],
  '上海市质子重离子医院':['上海','Shanghai Proton and Heavy Ion Center'],
  // Bilingual author affiliation https://xhyxzz.pumch.cn/cn/article/pdf/preview/10.12290/xhyxzz.2024-0664.pdf
  '齐齐哈尔医学院附属第二医院':['齐齐哈尔','The Second Affiliated Hospital of Qiqihar Medical University'],
  '海南医科大学第二附属医院':['海口','The Second Affiliated Hospital of Hainan Medical University'],
  '上海市肺科医院':['上海','Shanghai Pulmonary Hospital'],
  '广东省人民医院':['广州',"Guangdong Provincial People's Hospital"],
  '东方肝胆外科医院':['上海','Eastern Hepatobiliary Surgery Hospital'],
  '中国医学科学院阜外医院':['北京','Fuwai Hospital, Chinese Academy of Medical Sciences'],
  '复旦大学附属华山医院':['上海','Huashan Hospital, Fudan University'],
  '海军军医大学第二附属医院':['上海','Shanghai Changzheng Hospital, Naval Medical University'],
  '上海交通大学医学院附属瑞金医院海南医院':['琼海','Ruijin Hospital Hainan (Boao Research Hospital)'],
  '上海长征医院':['上海','Shanghai Changzheng Hospital'],
  '北京积水潭医院':['北京','Beijing Jishuitan Hospital'],
  '南方医科大学南方医院':['广州','Nanfang Hospital, Southern Medical University'],
  '上海国际医学中心':['上海','Shanghai International Medical Center'],
  '北京和睦家医院':['北京','Beijing United Family Hospital'],
  '博鳌乐城国际医疗旅游先行区':['博鳌','Boao Lecheng International Medical Tourism Pilot Zone'],
  '武汉亚洲心脏病医院':['武汉','Wuhan Asia Heart Hospital'],
  '四川大学华西医院':['成都','West China Hospital, Sichuan University'],
  '上海曜影医院':['上海',['Shanghai SinoUnited Hospital','Rumah Sakit SinoUnited Shanghai',
    'Hospital SinoUnited Shanghai','Hospital SinoUnited de Xangai']],
  '嘉会国际肿瘤中心':['上海',['Jiahui International Cancer Center','Pusat Kanker Internasional Jiahui',
    'Pusat Kanser Antarabangsa Jiahui','Centro Internacional de Câncer Jiahui']],
  '深圳鼎植口腔（鼎植医生集团）':['深圳',['Shenzhen Dingzhi Dental (Dingzhi Doctor Group)',
    'Shenzhen Dingzhi Dental (Grup Dokter Dingzhi)','Shenzhen Dingzhi Dental (Kumpulan Doktor Dingzhi)',
    'Clínica Odontológica Dingzhi de Shenzhen (Grupo Médico Dingzhi)']],
}
const get=(term:string|Names,index:number)=>typeof term==='string'?term:term[index]
const han=/\p{Script=Han}/u
const normalize=(s:string)=>s.toLowerCase().normalize('NFKC').replace(/[\p{P}\s]+/gu,'')

// The writer can return a directory key or its full local translation.
// Resolve the pair only with an unambiguous city and the complete name,
// before matching the shortlist. Never equate another campus or alias
// by substring or move a recommendation to a different institution.
export function resolveClinicalKey(
  site: {name:string; city:string}, candidates: readonly {name:string; city:string}[], locale:string,
) {
  if (!locales.includes(locale) || candidates.some(c => c.name===site.name && c.city===site.city)) return
  const label = (name:string) => normalize(locale==='en'
    ? name.replace(/\b(?:affiliated (?:with|to))\b/gi,' ') : name)
  const matched = candidates.filter(c => {
    const local = clinicalSite(c.name, locale)
    if (!local || clinicalSite(c.name,'zh')?.city !== c.city) return false
    return (site.name===c.name || label(site.name)===label(local.name)) &&
      (site.city===c.city || normalize(site.city)===normalize(local.city))
  })
  if (matched.length===1) {
    site.name=matched[0].name
    site.city=matched[0].city
  }
}

export function clinicalSite(name:string,locale:string) {
  if(!Object.hasOwn(sites,name))return
  const [city,translated]=sites[name], i=locales.indexOf(locale)
  return i<0?{name,city}:{name:get(translated,i),city:get(cities[city]||city,i)}
}

export function marketName(name:string,locale:string) {
  const i=locales.indexOf(locale)
  return i<0 || !Object.hasOwn(countries,name) ? name : countries[name][i]
}

export function clinicalNames(report:GeneratedReport,locale:string):GeneratedReport {
  const i=locales.indexOf(locale)
  if(i<0 || !report.aning)return report
  const pairs=new Map<string,string>()
  for(const {name,city} of report.aning.team.hospitals){
    const site=sites[name]
    const location=city.replace(/市$/u,'')
    if(Object.hasOwn(cities,location))pairs.set(city,get(cities[location],i))
    if(!Object.hasOwn(sites,name))continue
    if(site[0]!==location && get(cities[site[0]],i)!==city)
      throw Error('Hospital and city do not match the directory')
    pairs.set(name,get(site[1],i))
  }
  for(const [key,term] of Object.entries(countries))pairs.set(key,term[i])
  // Replace standalone terms only. Never guess an unrecognised branch by
  // matching a substring of its name. A sentence still written in Chinese
  // is localized as a whole, preserving its grammar.
  const ordered=[...pairs].sort(([a],[b])=>b.length-a.length)
  function visit(value:unknown):unknown{
    if(Array.isArray(value))return value.map(visit)
    if(value && typeof value==='object')return Object.fromEntries(Object.entries(value)
      .map(([k,v])=>[k,copyMetadata.has(k)?v:visit(v)]))
    if(typeof value!=='string' || !han.test(value) || /^https?:/i.test(value))return value
    const at=value.search(/https?:\/\//)
    let s=at<0?value:value.slice(0,at)
    for(const [key,label] of ordered)if(s.includes(key)){
      const safe=key.replace(/[.*+?^$()|[\]\\]/g,'\\$&')
      s=s.replace(new RegExp('(?<![\\p{L}])'+safe+'(?![\\p{L}])','gu'),()=>label)
    }
    return han.test(s)?value:s+(at<0?'':value.slice(at))
  }
  return visit(report) as GeneratedReport
}

export function confirmClinicalNames(before:GeneratedReport, after:GeneratedReport){
  if(!before.aning || !after.aning)return
  const original=before.aning.team.hospitals
  const output=after.aning.team.hospitals
  if(output.length!==original.length || new Set(output.map(h=>normalize(h.name))).size!==original.length)
    throw Error('Distinct hospital identities lost during localization')
  const sameCities=new Map<string,string>()
  for(const [idx,site] of original.entries()){
    const h=output[idx]
    if((!han.test(site.name) && normalize(site.name)!==normalize(h.name)) ||
      (!han.test(site.city) && normalize(site.city)!==normalize(h.city)) ||
      (sameCities.has(site.city) && sameCities.get(site.city)!==normalize(h.city)))
      throw Error('Changed hospital or city during localization')
    sameCities.set(site.city,normalize(h.city))
  }
}
