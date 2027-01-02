import { insuredAmount } from './pricing/selfPay.js'
import type { GeneratedReport } from './types.js'
import { cnyPerUsd, convertUsd, type Exchange } from './pricing/exchange.js'

type Data=GeneratedReport['aning']
type Route=Data['world']['routes'][number]
const currencies:[string,RegExp][]=[
  ['USD',/^(?:美国|美國|US|USA|United States(?: of America)?|Amerika (?:Serikat|Syarikat)|Estados Unidos)$/iu],
  ['GBP',/^(?:英国|英國|UK|United Kingdom|Great Britain|Inggris(?: Raya)?|Reino Unido|Britain)$/iu],
  ['JPY',/^(?:日本|Japan|Jepang|Jepun|Japão)$/iu],
  ['SGD',/^(?:新加坡|[SC]ingap(?:ore|ura))$/iu],
  ['AUD',/^(?:澳大利亚|澳洲|Australia|Austrália)$/iu],
  ['AED',/^(?:阿联酋|阿拉伯联合酋长国|UAE|United Arab Emirates|Emirados Árabes Unidos|Uni Emirat Arab|Emiriah Arab Bersatu)$/iu],
]
const insurance=/押金|预付金|订金|deposit|depósito|uang muka|Medicare|Medicaid|医保报销|医保支付|国民保险|保险支付|cobertura do seguro|ditanggung asuransi|perlindungan insurans|clinical trial|临床试验|uji klinis|ujian klinikal|ensaio clínico/iu
const publicOnly=/\bNHS\b(?![- ]equivalent)/i
const privateRate=/\b(?:self[- ]pay|overseas rate|international tariff)\b|自费|bayaran sendiri|biaya pribadi|pagamento particular/iu
const recordsOnly=/已有(?:资料|病历|检查)|既有(?:资料|病历)|资料复核|审阅病历|records? review|review of (?:your )?(?:existing )?records|revisão (?:de|dos) (?:registros|laudos|exames)|semakan rekod|tinjauan (?:rekam|catatan) medis/iu
const remote=/远程|线上|网上|tele[- ]?(?:health|consult|medicine)|online|remot[eo]|on-line|daring|dalam talian/iu
const separatePaths=/转诊|referral|or private|或私立|二选一|or transplant|或移植|ou transplante|atau transplantasi/iu
const proton=/质子|pr[oó]ton/iu
const carbon=/重离子|碳离子|(?:carbon|heavy)[ -]ion|ion (?:berat|karbon)|[ií]ons? de carbono/iu
const conditionalChemotherapy=/按需|按需要|视情况|必要时|if (?:needed|indicated)|as needed|se necessári|jika (?:perlu|diperlukan)/iu
const chemotherapy=/化疗|chemo|quimio|k[ei]moterapi/iu
// A single consultation can evaluate multiple options. That doesn't make a
// range spanning two interventions, or an optional major intervention, one
// self-pay course. A slash in a test panel is not sufficient evidence either.
const option=/或(?:者)?|\b(?:or|ou|atau)\b/iu
const visit=/\b(?:first|initial) (?:[a-z-]+ ){0,2}visit\b|初诊|首诊|专科问诊|门诊咨询|评估|适用性|consultation|assessment|consult[aá]|avaliação|penilaian|evaluasi|konsultasi/iu
const intervention=/(?:或|\bor\s+)(?:加做|另做|an? |additional )?(?:活检|检查|治疗|移植|(?:CT|biopsy|scan|imaging|tests?|treatment|transplant)\b)|疗程|手术|切除|植入|修复|延期种植|搭桥|治疗全程|放疗照射|\b(?:with|and|plus) (?:surgery|treatment)|surgery|resect|arthroplast|reconstruction|implant placement|cirurgia|ressecção|reconstrução|operasi|pembedahan|rekonstruksi/iu
const optionalProcedure=/±|\+\/-|(?:视情况|按需|必要时)(?:加|另做|联合)?(?:手术|重建|活检|化疗|放疗|移植)|(?:with or without|com ou sem|dengan atau tanpa)\b/iu
const mixedModalities=/保乳\s*[/／]\s*(?:全切|乳房切除)|(?:化疗|放疗|免疫治疗|手术|穿颧|植骨|消融|IMRT)\s*[/／]\s*(?:穿翼|手术|放疗|化疗|免疫治疗|适形放疗|消融|介入)|(?:biops\w*|resection|mastectomy|mastectomia|chemotherapy|radiotherapy|zygomatic|pterygoid)\s*[/／]\s*(?:mri|ct|reconstruction|lumpectomy|chemotherapy|radiotherapy|zygomatic|pterygoid)/iu
function mixedCharges(method:string){
  if(optionalProcedure.test(method) || mixedModalities.test(method))return true
  const assessment=visit.test(method) && !intervention.test(method)
  if(assessment)return false
  return option.test(method) || /(?:质子|重粒子|重离子|碳离子|proton|prótons?|carbon ion|íon[s]? pesados?)\s*[/／]\s*(?:质子|重粒子|重离子|碳离子|proton|prótons?|carbon ion|íon[s]? pesados?)/iu.test(method)
}

export function marketCurrency(country:string) {
  return currencies.find(([,pattern])=>pattern.test(country.replace(/\p{Regional_Indicator}/gu,'').trim()))?.[0]
}
// Missing quotes on archived rows sometimes carry a default CNY label.
// A country can identify the currency of an empty slot only. Never reuse
// the digits of an existing amount under a different currency.
export function unpricedMarket(row:Route) {
  if(row.local || row.usd)return row
  const currency=marketCurrency(row.country)
  return currency && currency!==row.currency ? {...row,currency} : row
}
export function matchedSelfPay(row:Route) {
  const currency=marketCurrency(row.country)
  const method=row.method
  if(!/^[A-Z]{3}$/.test(row.currency) || row.currency==='CNY' || (currency && currency!==row.currency))return false
  if(insuredAmount(method,row.tech) || insurance.test(method) || separatePaths.test(method) || mixedCharges(method) ||
    (publicOnly.test(method) && !privateRate.test(method)))return false
  if((proton.test(method) && carbon.test(method)) ||
      (chemotherapy.test(method) && conditionalChemotherapy.test(method)))return false
  return true
}

// Foreign amounts have one source currency. An overseas plan with no
// itemised bill cannot repair a missing mandatory cost in the matching plan.
// A remote advice service and an in-person assessment are separate purchases.
export function reconcileRoutePrices(data:Data,fx:Exchange) {
  const {budget:b,world}=data
  data.rate=cnyPerUsd(fx)
  data.rateDate=fx.day
  if(data.pricing)data.pricing.exchange=fx
  const partial=b.medical.some(item=>!item.cny)
  const seen=new Set<string>(), duplicate=new Set<string>()
  const keys=world.routes.map((r,i)=>{
    if(i<2)return ''
    const pair=r.local ?? (r.currency==='USD'?r.usd:null)
    if(!pair)return ''
    const key=r.currency+':'+pair.join('/')
    if(seen.has(key))duplicate.add(key)
    seen.add(key)
    return key
  })
  for(const [i,row] of world.routes.entries()){
    if(i<2){
      if(row.currency==='CNY')row.usd=convertUsd(row.local,'CNY',fx)
      continue
    }
    const alternative=i%2===1 && world.routes[i-1].country===row.country
    const source=alternative?b.alternative:b.standard
    const amount=row.local ?? (row.currency==='USD'?row.usd:null)
    const missingScope=partial && (!alternative || !b.alternativeCny)
    const differentService=recordsOnly.test(row.method) && !remote.test(source) &&
      (remote.test(row.experience) || (partial && !/outpatient|in[- ]person|门诊|面诊|presencial|ambulat[oó]ri|rawat jalan|pesakit luar/iu.test(row.method+' '+row.tech)))
    if(!amount || !amount.every(n=>Number.isFinite(n)&&n>0) || amount[1]<amount[0] ||
        duplicate.has(keys[i]) || !matchedSelfPay(row) || missingScope || differentService ||
        (row.currency==='USD' && row.usd && String(amount)!==String(row.usd))) {
      row.local=row.usd=null
    }else{
      row.local=amount
      row.usd=convertUsd(amount,row.currency,fx)
      if(row.usd?.[0]===0)row.usd=null
    }
    row.currency=unpricedMarket(row).currency
    // A model's estimated subtotal cannot justify ranking a country.
    if(row.scores)row.scores[0]=null
  }
}
