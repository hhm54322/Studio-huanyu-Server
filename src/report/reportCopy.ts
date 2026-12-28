import { localizedTopic } from './consultationTopics.js'
import type { GeneratedReport } from './types.js'

// Values in these branches are evidence or protocol data, never prose.
export const copyMetadata = new Set(['id','status','pricing','scoreBasis','schedule','factors','currency','kind','url',
  'sourceId','digest','generatedBy','generatedAt','previewPeople','portrait','submissionNo','date'])

const terms: Record<string,string> = {
  standard:'常规方案', alternative:'备选方案', alternativeCny:'备选方案费用',
  standardNote:'常规方案说明', alternativeNote:'备选方案说明', planComparison:'方案比较',
  firstVisit:'首次面诊', stayDays:'在华天数', costAdvice:'费用建议', extras:'额外项目',
  next:'下一步建议', cadence:'治疗频次', listed:'列出的', panel:'检测组合',
  leukapheresis:'白细胞单采', concierge:'专属服务', longer:'较长的',
}
const term = new RegExp('\\b(' + Object.keys(terms).join('|') + ')\\b','gi')
const lookup = new Map(Object.entries(terms).map(([k,v])=>[k.toLowerCase(),v]))
// Schema names can leak into any report language. Match the complete keys,
// leaving ordinary words such as "standard" in English intact.
const labels: Record<string, readonly string[]> = {
  en: ['The alternative estimate', 'the length of stay', 'standard option details', 'alternative option details', 'the first visit', 'cost guidance', 'comparison of options'],
  id: ['Estimasi pilihan lain', 'lama tinggal', 'rincian pilihan standar', 'rincian pilihan lain', 'kunjungan pertama', 'panduan biaya', 'perbandingan pilihan'],
  ms: ['Anggaran pilihan lain', 'tempoh penginapan', 'butiran pilihan standard', 'butiran pilihan lain', 'lawatan pertama', 'panduan kos', 'perbandingan pilihan'],
  pt: ['A estimativa da alternativa', 'a duração da estadia', 'detalhes da opção padrão', 'detalhes da alternativa', 'a primeira consulta', 'orientação sobre custos', 'comparação das opções'],
}
const fields = ['alternativeCny','stayDays','standardNote','alternativeNote','firstVisit','costAdvice','planComparison']
const fieldPattern = new RegExp('\\b(' + fields.join('|') + ')\\b', 'g')
function foreignFields(value: string, locale: string) {
  const copy = labels[locale]
  if (!copy) return value
  if (locale === 'en') value = value.replace(/\bThe stayDays value below/g, 'The length of stay below')
  return value.replace(fieldPattern, name => copy[fields.indexOf(name)])
}

function chinese(value: string) {
  return value
    .replace(/(?:中国行?|国内)?local(?:与|和|、)usd(?:固定)?(?:为(?:null|—)|留空)[，,]?/g,'')
    .replace(/(?:无合理估计处为null|alternativeCny为(?:null|—))/g,'未给出可靠报价')
    .replace(/\bnull\b/gi,'未提供')
    .replace(/\s*\bversus\b\s*/gi,'或')
    .replace(/检测\s*panel/gi,'检测组合')
    .replace(/cadence按工作日核实时/g,'治疗频次按工作日核实')
    .replace(/穿颧穿翼\s*Longer\s*路径/g,'穿颧穿翼路径')
    .replace(/concierge\/高端诊所/gi,'高端诊所')
    .replace(term, token => lookup.get(token.toLowerCase())!)
    .replace(/ +(?=(?:额外项目|列出的|白细胞单采))/g,'')
    .replace(/(列出的|白细胞单采|额外项目) +/g,'$1')
    .replace(/([，；])\1/g,'$1')
}

// Run after assembling a new report, and on the detached copy of an old one.
// Keep links, abbreviations, procedure names and all numbers intact.
export function cleanReportCopy(report: GeneratedReport, locale: string): GeneratedReport {
  function clean(value: unknown, field?: string): unknown {
    if (typeof value === 'string') {
      const label = field === 'need' || field === 'disease' ? localizedTopic(value, locale) : value
      const plain = label.replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi,'')
        .replace(/<think\b[^>]*>[\s\S]*$/i,'').replace(/\}?<\/think>\{?/gi,'')
      return plain.split(/(https?:\/\/[^\s，。；]+|data:image\/\S+)/i).map((s,i)=>{
        if (i%2) return s
        if (locale === 'zh') return chinese(s).replace(/\btertiary(?: (?:general )?hospital)?\b/gi,'三级医院')
        s = foreignFields(s, locale)
        if (locale === 'ms') return s
          .replace(/\btertiary\b/gi, 'peringkat tertiari')
          .replace(/\bplus\b/g, 'dan')
          .replace(/\bbawa kepala asal MRI\b/gi, 'membawa imej MRI kepala yang asal')
          .replace(/\bspine\b/gi,'tulang belakang').replace(/\bimaging\b/gi,'pengimejan')
        if (locale === 'id') return s
          .replace(/\btertiary\b/gi, 'tingkat tersier')
          .replace(/\bplus\b/g, 'dan')
          .replace(/\s*\(upgrade\)/gi, '')
          .replace(/\breview\b/gi,'tinjauan').replace(/\bimaging\b/gi,'pencitraan')
        if (locale === 'pt') return s
          .replace(/\btertiary\b/gi, 'nível terciário')
          .replace(/(?<!\p{L})iões(?!\p{L})/gu, 'íons')
          .replace(/(?<!\p{L})protões(?!\p{L})/gu, 'prótons')
          .replace(/\bequipas?\b/gi, word => word.replace(/a(?=s?$)/, 'e'))
          .replace(/\bfollow-up\b/gi,'acompanhamento')
        return s
      }).join('')
    }
    if (Array.isArray(value)) return value.map(item => clean(item))
    if (value && typeof value === 'object') return Object.fromEntries(
      Object.entries(value).map(([k,v]) => [k,copyMetadata.has(k) ? v : clean(v,k)]))
    return value
  }
  return clean(report) as GeneratedReport
}
