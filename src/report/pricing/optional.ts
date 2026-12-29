import { coveredOption, scopeNote, unitMismatch } from './optionalServices.js'
import { tariff, terms, registry, serviceRates, type Languages } from './unitLabels.js'
import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { pathways as p } from './pathways.js'

type Budget = GeneratedReport['aning']['budget']
type Quote = Pick<Budget,'standard'|'medical'|'extras'> & Partial<Pick<Budget,'disease'>>
type Sources = Pick<Evidence,'scenarios'|'optionalPrices'>
const y = p.yantai
const h = p.hipSystem

// A tariff is one independent reference, never a quantity inferred from the
// diagnosis, a combined bill or a price promised by the receiving hospital.
const independent = {
  xray:tariff('gongqing','site-view',p.gongqing.xray,
    terms('复拍X线片','Repeat X-ray','Rontgen ulang','Sinar-X ulangan','Repetição de radiografia'),
    terms('共青城 2026 · 每部位每体位','Gongqing 2026 · per site, per view','Gongqing 2026 · per bagian dan proyeksi','Gongqing 2026 · setiap bahagian dan unjuran','Gongqing 2026 · por região e incidência')),
  cbc:tariff('yantai','cbc-5part',y.cbc,
    terms('血常规复查','Repeat blood count','Hitung darah ulang','Kiraan darah ulangan','Repetição de hemograma'),
    terms('烟台 2024 · 每次五分类血常规','Yantai 2024 · one CBC with a five-part differential','Yantai 2024 · satu tes darah lengkap dengan diferensial lima jenis','Yantai 2024 · satu kiraan darah lengkap dengan pembezaan lima jenis','Yantai 2024 · um hemograma com diferencial de cinco partes')),
  ct:tariff('gongqing','noncontrast-ct-site',p.gongqing.plainCT,
    terms('CT平扫复查','Repeat CT without contrast','CT ulang tanpa kontras','CT ulangan tanpa kontras','Repetição de TC sem contraste'),
    terms('共青城 2026 · 每部位','Gongqing 2026 · per region','Gongqing 2026 · per bagian','Gongqing 2026 · setiap bahagian','Gongqing 2026 · por região')),
  expert:tariff('pkuph','international-specialist-visit',p.pkuph.expert,
    terms('另约专家复诊','Separate specialist follow-up','Konsultasi lanjutan spesialis','Susulan berasingan dengan pakar','Consulta de retorno com especialista'),
    terms('北大人民医院国际部 · 另约一位专家一次','PKU People’s Hospital · one separately booked international expert visit','RS Rakyat Universitas Peking · satu kunjungan spesialis di klinik internasional','Hospital Rakyat Universiti Peking · satu lawatan pakar di klinik antarabangsa','Hospital do Povo da Universidade de Pequim · uma consulta particular no setor internacional')),
  removal:tariff('hangzhou','standalone-inpatient-fixation-removal',p.hangzhou.fixation,
    terms('取出内固定物','Removal of internal fixation hardware','Pelepasan alat fiksasi internal','Pembuangan alat fiksasi dalaman','Retirada de material de fixação interna'),
    terms('杭州 2026 · 三级医院成人住院单独手术费，非同期加收价','Hangzhou 2026 · one standalone adult inpatient procedure at a tertiary hospital, not a same-operation surcharge','Hangzhou 2026 · tarif satu operasi rawat inap dewasa tersendiri di RS tersier, bukan biaya operasi gabungan','Hangzhou 2026 · satu pembedahan pesakit dalam dewasa di hospital tertiari, bukan caj pembedahan serentak','Hangzhou 2026 · cirurgia isolada de adulto internado em hospital terciário, sem estimar o adicional por cirurgia conjunta')),
  upgrade:tariff('hipSystem','ceramic-pair-minus-standard-system',[h.ceramicPair-h.ceramic,h.ceramicPair-h.metal],
    terms('全陶瓷髋假体升级差价','Ceramic-on-ceramic hip implant upgrade','Selisih implan panggul keramik-keramik','Beza harga implan pinggul seramik-seramik','Diferença da prótese de quadril de cerâmica sobre cerâmica'),
    terms('重庆集采 2024 · 正天每套','Chongqing 2024 · ZhengTian per system','Chongqing 2024 · per set ZhengTian','Chongqing 2024 · setiap set ZhengTian','Chongqing 2024 · por conjunto ZhengTian')),
  mdt:tariff('yantai','three-specialty-mdt',y.mdt,
    terms('多学科会诊及书面意见','Multidisciplinary consultation with written opinion','Konsultasi multidisiplin dan pendapat tertulis','Konsultasi pelbagai disiplin dan pendapat bertulis','Consulta multidisciplinar com parecer escrito'),
    terms('烟台 2024 · 三级医院另行会诊一次，三个学科','Yantai 2024 · one separately billed tertiary consultation, three specialties','Yantai 2024 · satu konsultasi terpisah di RS tersier, tiga spesialisasi','Yantai 2024 · satu konsultasi berasingan di hospital tertiari, tiga kepakaran','Yantai 2024 · uma consulta separada em hospital terciário com três especialidades')),
  slides:tariff('yantai','routine-slide-review',y.slide,
    terms('普通病理会诊','Routine pathology review','Tinjauan patologi rutin','Semakan patologi rutin','Revisão anatomopatológica de rotina'),
    terms('烟台 2024 · 每次','Yantai 2024 · per review','Yantai 2024 · per tinjauan','Yantai 2024 · setiap semakan','Yantai 2024 · por revisão')),
  stain:tariff('yantai','specimen-stain',y.stain,
    terms('免疫组化染色','Immunohistochemistry','Imunohistokimia','Imunohistokimia','Imuno-histoquímica'),
    terms('烟台 2024 · 每标本每种染色','Yantai 2024 · per stain per specimen','Yantai 2024 · per pewarnaan per spesimen','Yantai 2024 · setiap pewarnaan bagi setiap spesimen','Yantai 2024 · por coloração por amostra')),
  fish:tariff('yantai','single-fish-target',y.fish,
    terms('荧光原位杂交（FISH）','FISH testing','Pemeriksaan FISH','Ujian FISH','Exame FISH'),
    terms('烟台 2024 · 单项，三项起按次计','Yantai 2024 · single test, separate session rate for 3+','Yantai 2024 · satu tes, tarif per sesi mulai tiga tes','Yantai 2024 · satu ujian, kadar setiap sesi untuk tiga ujian atau lebih','Yantai 2024 · um teste, tarifa por sessão a partir de três')),
  node:tariff('yantai','superficial-node-excision-site',y.superficialNode,
    terms('浅表淋巴结切除活检','Superficial lymph node excision biopsy','Biopsi eksisi kelenjar getah bening superfisial','Biopsi eksisi nodus limfa cetek','Biópsia excisional de linfonodo superficial'),
    terms('烟台 2024 · 仅限浅表取材，三级医院每部位手术费','Yantai 2024 · if a superficial node is sampled, tertiary surgical fee per site','Yantai 2024 · bila kelenjar superfisial diambil, biaya operasi per lokasi di RS tersier','Yantai 2024 · jika nodus cetek diambil, caj pembedahan setiap lokasi di hospital tertiari','Yantai 2024 · em caso de coleta superficial, taxa cirúrgica por local em hospital terciário')),
  enZh:tariff('recordsTranslation','en-zh-1000-chinese-characters',p.recordsTranslation.enZh,
    terms('病历笔译（英译中）','Records translation · English to Chinese','Terjemahan rekam medis · Inggris ke Mandarin','Terjemahan rekod · Inggeris ke Mandarin','Tradução do prontuário · inglês para chinês'),
    terms('翻译机构 · 每千中文译文字','Agency rate per 1,000 translated Chinese characters','Tarif agensi per 1.000 karakter Mandarin hasil terjemahan','Kadar agensi setiap 1,000 aksara Cina terjemahan','Agência · por 1.000 caracteres chineses traduzidos')),
  zhEn:tariff('recordsTranslation','zh-en-1000-chinese-characters',p.recordsTranslation.zhEn,
    terms('病历笔译（中译英）','Records translation · Chinese to English','Terjemahan rekam medis · Mandarin ke Inggris','Terjemahan rekod · Mandarin ke Inggeris','Tradução do prontuário · chinês para inglês'),
    terms('翻译机构 · 每千中文原文字','Agency rate per 1,000 original Chinese characters','Tarif agensi per 1.000 karakter Mandarin sumber','Kadar agensi setiap 1,000 aksara Cina asal','Agência · por 1.000 caracteres chineses originais')),
  interpreter:tariff('interpreting','escort-interpreter-person-day',p.interpreting.escort,
    terms('就医陪同口译','Medical escort interpreting','Juru bahasa pendamping medis','Jurubahasa pengiring perubatan','Interpretação de acompanhamento médico'),
    terms('翻译机构 2025 · 每人每天','Agency rate 2025 · per interpreter per day','Tarif agensi 2025 · per orang per hari','Kadar agensi 2025 · setiap orang sehari','Agência 2025 · por intérprete por dia')),
}

const independentTariffs = new Set(Object.values(independent).map(v=>v.unit))
const rates={...independent,...serviceRates}
type Code = keyof typeof rates
const fixation = /髋|膝|骨折|骨科|关节|股骨|骨盆|钢板|螺钉|fracture|orthop|hip|knee|femur|artro|fratur|quadril|joelho|panggul|pinggul|lutut|patah tulang/i
function pairedSystem(b:Quote,evidence?:Sources) {
  const s=evidence?.scenarios?.find(x=>x.source==='hipSystem' && x.url===h.url &&
    x.unit==='system' && x.quantity===1 && x.cny[0]===h.metal && x.cny[1]===h.ceramic)
  return s && b.medical.some(r=>r.item===s.item && r.cny?.every((v,i)=>v===s.cny[i]))
}


// Only whole charge names are keys. No diagnosis, prose fragment, nearby
// clinical term or recognition of one part of a bundle can supply a price.
type Row = Budget['medical'][number]
type Lang = keyof Languages
const key = (value:string) => value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
const names = new Map<string,Code>()
for (const id of Object.keys(rates) as Code[]) {
  for (const label of Object.values(rates[id].name)) {
    const prior=names.get(key(label))
    if (prior && prior!==id) throw Error('Ambiguous optional tariff: '+label)
    names.set(key(label),id)
  }
}

const independentTests=/^(?:repeat pathology(?: review)? or immunohistochemistry|病理复核或免疫组化|revisão patológica ou imuno-histoquímica|tinjauan patologi atau imunohistokimia|semakan patologi atau imunohistokimia)$/i

const aliases:Partial<Record<Code,RegExp>>={
  adjust:/^(?:临时义齿调整|temporary denture adjustment|penyesuaian gigi tiruan sementara|pelarasan gigi palsu sementara|ajuste de prótese provisória)$/i,
  oct:/^(?:眼底OCT|retinal OCT scan|OCT retina|OCT da retina)$/i,
  cbc:/^(?:复查血常规|五分类血常规|repeat (?:complete )?blood count|repeat CBC|hemograma de controle|hitung darah ulang|kiraan darah ulangan)$/i,
  ct:/^(?:复查CT平扫|repeat non-contrast CT|repeat CT without contrast|CT ulang tanpa kontras|CT ulangan tanpa kontras|repetição de TC sem contraste)$/i,
  xray:/^(?:复查膝关节X线|膝关节X线复查|repeat knee X-rays?|rontgen lutut ulang|sinar-X lutut ulangan|repetição de radiografia do joelho)$/i,
  stain:/^(?:免疫组化|免疫组织化学|imunohistokimia|imuno-histoquímica|immunohistochemistry|IHC)$/i,
  slides:/^(?:普通病理会诊|病理复核|切片复阅|repeat pathology review|routine pathology review|revisão patológica|semakan patologi|tinjauan patologi)$/i,
  fish:/^(?:FISH|单项FISH|single FISH test|荧光原位杂交)$/i,
  expert:/^(?:专家复诊|follow-up specialist visit|repeat specialist consultation|konsultasi ulang spesialis|lawatan susulan pakar|consulta de retorno com especialista)$/i,
  upgrade:/^(?:假体升级差价|implant upgrade difference|peningkatan implan|naik taraf implan|melhoria da prótese|troca da prótese)$/i,
  removal:/^(?:取出内固定物|hardware removal if required|pelepasan alat fiksasi internal|penanggalan fiksasi internal|pembuangan fiksasi dalaman|remoção da fixação interna)$/i,
}

const restricted=/整套|全套|按疗程|包价|套餐|总价|总额|住院全程|周期费用|整个周期|(?<!不)含材料|per course|per cycle|package|\bbundled\b|total (?:cost|charge)|including materials|full stay|pacote|pakej|paket|por ciclo|por tratamento|per siklus|setiap kitaran|seluruh rangkaian/i
const multiple=/(?:(?<!\d)(?:[2-9]|[1-9]\d+)|两|二|三|四|五|多|双|both|two|three|multiple|dua|tiga|duas?|dois|kedua|beberapa)\s*个?(?:眼|次|天|例|侧|部位|靶点|区域|探针|张|疗程|组|小时|人|片|颗|牙位|支|瓶|visits?|sessions?|days?|regions?|views?|targets?|tests?|eyes?|sites?|probes?|vials?|dias?|olhos?|regiões|consultas|sessões|mata|hari|kali|vezes|sesi|lokasi|bahagian|bagian|projeções)/i
const incompatible=/院方已报价|实际账单|医保报销后|after insurance|hospital invoice|confirmed quote|reembolso|setelah penggantian|selepas tuntutan|免费|免收|no additional (?:cost|charge)|no extra charge|sem custo|tanpa (?:biaya|caj)|gr[aá]tis|急诊|急查|emergency|urgent|urgência|kecemasan|gawat darurat/i
const included=/已含|已包含|已计入|已包括|是否包含|是否已含|套餐内|already included|whether .*included|já incluíd|sudah termasuk|sedia termasuk/i
const eyePair=/^(?:OCT与视野检查|OCT and visual field (?:test|testing)|OCT dan (?:tes lapang pandang|ujian medan penglihatan)|OCT e campimetria)$/i
const corneaPair=/^(?:角膜内皮镜与角膜地形图|(?:corneal )?specular microscopy and corneal topography|mikroskopi spekular dan topografi kornea|microscopia especular e topografia corneana)$/i
const translation=/^(?:病历翻译|资料翻译|病历笔译|(?:document|records?|report) translation|terjemahan (?:dokumen|rekam medis|rekod)|tradução d[eo] (?:documentos|prontuário|relatório))$/i

function identify(row:Row,b:Quote,context:string,evidence?:Sources):Code[] {
  const item=key(row.item), note=row.note || ''
  if (row.billing && !['conditional','separate','upgrade'].includes(row.billing)) return []
  if (row.billing==='upgrade' && !pairedSystem(b,evidence)) return []
  if (restricted.test(note) || incompatible.test(note) || included.test(note) || multiple.test(note)) return []
  if (row.billing==='upgrade' && names.get(item)!=='upgrade' && !aliases.upgrade?.test(item)) return []
  if (independentTests.test(item)) return ['slides','stain']
  if (eyePair.test(item)) return /冠脉|coronary|OCTA|angio/i.test(note) ? [] : ['oct','field']
  if (corneaPair.test(item)) return ['endothelium','cornea']
  if (translation.test(item)) {
    const pair=[note,context].join(' ')
    const enZh=/英译中|英文.{0,5}中文|English (?:to|into) Chinese|Inggris ke Mandarin|Inggeris ke Mandarin|inglês para chinês/i.test(pair)
    const zhEn=/中译英|中文.{0,5}英文|Chinese (?:to|into) English|Mandarin ke Inggris|Mandarin ke Inggeris|chinês para inglês/i.test(pair)
    return enZh===zhEn || /certified|notari|公证|认证/i.test(pair) ? [] : [enZh?'enZh':'zhEn']
  }
  const id=names.get(item) ?? (Object.keys(aliases) as Code[]).find(k=>aliases[k]?.test(item))
  if (!id) return []
  if (id==='upgrade' && !pairedSystem(b,evidence)) return []
  if (id==='cbc' && !/五分类|five.part|5.part|cinco partes|lima jenis|lima bagian/i.test(item+' '+note)) return []
  if ((id==='simpleGraft' || id==='sinus') &&
      !/仅手术费|材料另计|不含材料|surg(?:ery|ical fee) only|excluding materials|materials excluded|sem materiais|apenas cirurgia|tanpa (?:biaya )?bahan|bahan (?:berasingan|terpisah)/i.test(note)) return []
  if (id==='expert' && !/国际部|international (?:clinic|department|expert)|internasional|antarabangsa|setor internacional/i.test(note)) return []
  if (id==='removal' && (!fixation.test(context) || /门诊|儿童|同期|同时|outpatient|child|combined|same incision|pediatric|criança|anak|kanak/i.test(note+' '+context))) return []
  if (['ct','xray','panorama','oct','pet','eyeUS'].includes(id) &&
     /增强|造影剂|延迟|冠脉|磁共振|局部显像|PSMA|CBCT|MRI|OCTA|coronary|with contrast|contrast-enhanced|com contraste|dengan kontras|delayed|tracer included/i.test(note)) return []
  if (id==='fish' && /panel|组合|多项|三项|项目组|painel/i.test(note)) return []
  if (id==='complexExtraction' && !/残根|root remnant|raiz residual|akar gigi/i.test(note)) return []
  if (id==='augment' && !/G20\/50-10\b/i.test(note)) return []
  if (id==='room' && !/(?:多人间|shared ward|bangsal bersama|wad berkongsi|enfermaria coletiva)/i.test(note)) return []
  if (id==='bed' && !/(?:四人|4\+|four.bed|quatro leitos|empat katil|empat tempat tidur)/i.test(note)) return []
  if (id==='mdt' && !/(?:三个学科|三科|three specialties|três especialidades|tiga spesialisasi|tiga kepakaran)/i.test(note)) return []
  if (id==='imrt' && !/单靶点|single target|one target|satu target|satu sasaran|um alvo/i.test(note)) return []
  if (id==='plan' && !/适形|conformal|konformal/i.test(note)) return []
  if (id==='therapy' && !/(?<!\d)45\s*(?:分钟|min(?:utes?|it|utos?)?\b|menit\b)/i.test(note)) return []
  if (id==='marrow' && /core biopsy|骨髓活检/i.test(note)) return []
  if (id==='revision' && !/仅手术费|手术费每侧|surgical fee only|apenas cirurgia|biaya operasi saja|caj pembedahan sahaja/i.test(note)) return []
  return [id]
}

// A previous display line is not a price request. Recheck its original
// request, and never reclassify a bare, retired projection as a new quote.
export function applyOptionalRates(b:Quote,lang:Lang,evidence?:Sources,need='') {
  const previous=evidence?.optionalPrices ?? []
  const refs:typeof previous=[]
  const rows:Row[]=[]
  const inputs=b.extras ?? []
  const context=[b.disease,b.standard,need].join(' ')
  const refFor=(r:Row)=>previous.find(x=>x.item===r.item && r.cny?.every((v,i)=>v===x.cny[i]))
  const reserved=new Set(inputs.filter(r=>r.cny && !refFor(r)).map(r=>key(r.item)))
  const used=new Set<string>()
  for (const [index,raw] of inputs.entries()) {
    const prior=refFor(raw)
    if (coveredOption(raw,b.medical,inputs)) continue
    if (!prior && raw.cny && !unitMismatch(raw)) {
      rows.push(raw)
      continue
    }
    if (prior && !prior.original && !independentTariffs.has(prior.unit)) {
      // These old references lost the name of the service they replaced.
      // Neither the chosen drug nor a procedure inferred from a disease
      // can be recovered as a patient request from that data.
      continue
    }
    const original=prior?.original
    const row:Row=original ? {...original,cny:null} : {...raw,cny:null}
    const codes=identify(row,b,context,evidence)
    const known=prior ? codes.find(c=>rates[c].unit===prior.unit && rates[c].source===prior.source) : undefined
    const resolved=prior ? (known ? [known] : []) : codes
    if (!resolved.length || rows.length+resolved.length+inputs.length-index-1>16 ||
        resolved.some(c=>reserved.has(key(rates[c].name[lang])) || used.has(c))) {
      if(!original || !rows.some(r=>r.item===row.item && r.note===row.note))
        rows.push({...row,note:scopeNote(row,lang)})
      continue
    }
    for (const code of resolved) {
      const rate=rates[code], src=registry[rate.source]
      const item=code==='xray' && /膝|knee|lutut|joelho/i.test(row.item)
        ? terms('膝关节X线复查','Repeat knee X-ray','Rontgen lutut ulang','Sinar-X lutut ulangan','Repetição de radiografia do joelho')[lang]
        : rate.name[lang]
      const prefix=terms('参考','Example','Contoh','Contoh','Exemplo')[lang]
      let note=prefix+' · '+rate.scope[lang]
      if(code==='upgrade') note+=' · CNY '+[h.ceramic,h.metal].map(n=>n+' → '+h.ceramicPair+' (+'+(h.ceramicPair-n)+')').join(' / ')
      if(code==='fish') note+=' · CNY '+y.fishPanel
      const billing=row.billing==='upgrade' || row.billing==='separate' ? row.billing : 'conditional'
      rows.push({item,cny:[...rate.cny],note,billing})
      used.add(code)
      refs.push({item,unit:rate.unit,source:rate.source,url:src.url,cny:[...rate.cny],
        original:{item:row.item,note:row.note,...(row.billing ? {billing} : {})},
        ...('date' in src ? {date:src.date} : {checkedAt:src.checkedAt})})
    }
  }
  if(b.extras)b.extras=rows
  if (evidence) {
    if (refs.length) evidence.optionalPrices=refs
    else delete evidence.optionalPrices
  }
}
