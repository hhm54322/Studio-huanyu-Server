// Historical reports named the service in place of its hospital. Resolve only
// known aliases at this site. A network's other branches have separate terms.
type Site = { name: string; city: string }
export const shanghaiHospital = '上海曜影医院'
const names = new Set([
  shanghaiHospital,'上海曜影医院国际CAR-T中心','上海曜影医院CAR-T细胞治疗国际会诊中心',
  '上海SinoUnited国际CAR-T中心','上海SinoUnited医院','上海曜影国际CAR-T中心',
  'Shanghai SinoUnited Hospital','Shanghai SinoUnited International CAR-T Center',
  'SinoUnited International CAR-T Center','SinoUnited Hospital, Shanghai',
  'Shanghai SinoUnited Hospital CAR-T Cell Therapy Center','SinoUnited Health CAR-T Cell Therapy Center',
  'Hospital SinoUnited de Xangai','Centro Internacional de CAR-T SinoUnited de Xangai',
  'Rumah Sakit SinoUnited Shanghai','Pusat CAR-T Internasional SinoUnited Shanghai',
  'Hospital SinoUnited Shanghai','Pusat CAR-T Antarabangsa SinoUnited Shanghai',
].map(key))
function key(name:string){
  return name.normalize('NFKC').toLowerCase().replace(/(?:\s|[-‐‑–,])/g,'').replace(/centre$/,'center')
}
export function shanghaiCentre(h:Site){
  return /^(?:上海市?|Shanghai|Xangai)$/iu.test(h?.city?.trim()) && names.has(key(h?.name||''))
}
export function hospitalInChinese(text:string){
  if(!/SinoUnited/i.test(text))return text
  return text.replace(/(?:上海市?\s*|Shanghai\s+)?SinoUnited\s*(?:国际\s*CAR[\s‐‑–-]?T\s*中心|国际医院|医院|International\s+CAR[\s‐‑–-]?T\s+Cent(?:er|re)|Hospital)(?![a-z])/giu,shanghaiHospital)
    .replace(/上海市?\s*SinoUnited(?![a-z])/giu,shanghaiHospital)
    .replace(/(?<![a-z@./])SinoUnited(?:\s+Health)?(?![a-z./])/giu,'曜影医疗')
}
