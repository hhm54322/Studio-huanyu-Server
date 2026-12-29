import { coveredOption, serviceCodes } from './optionalServices.js'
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
const rates = {
  ...serviceRates,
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

type Code = keyof typeof rates
const lymph = /淋巴(?:结|瘤)|lymph(?:oma| node)|limfoma|linfoma|kelenjar getah bening|nodus limfa|linfonodo/i
const fixation = /髋|膝|骨折|骨科|关节|股骨|骨盆|钢板|螺钉|fracture|orthop|hip|knee|femur|artro|fratur|quadril|joelho|panggul|pinggul|lutut|patah tulang/i
const upgraded = /假体升级|升级假体|髋假体差价|implant upgrade|upgrade (?:of )?(?:the )?implant|naik taraf implan|peningkatan implan|upgrade implan|(?:troca|melhoria|upgrade) d[ae] prótese/i
const repeat = /复查|复拍|重拍|重复|再做|补做|repeat|ulang|repeti|semula|nova |novo /i
const namedUnit = (item:string) => (Object.keys(rates) as Code[]).find(k=>Object.values(rates[k].name).includes(item))

function identify(item:string, context:string, note:string):Code[] {
  const exact = namedUnit(item)
  const qualifications = item+' '+note
  if (/院方已报价|实际账单|医保报销后|after insurance|hospital invoice|confirmed quote|reembolso|setelah penggantian|selepas tuntutan/i.test(context+' '+note)) return []
  if (/已含|已包含|已计入|免费|already included|no additional (?:cost|charge)|no extra charge|já incluíd|sudah termasuk|sedia termasuk/i.test(item+' '+note.replace(/先问清方案中是否已含此项|若已含|如已含|是否已含|if already included/gi,''))) return []
  if (/套餐|包价|package|paket|pakej|pacote|[2-9]\d*\s*(?:次|天|项|部位|个体位|visits?|regions?|views?|probes?|days?|tests?)|(?:two|three|four|five|两|三|四|五)\s*(?:项|次|天|探针|visits?|tests?|days?|views?|probes?|FISH)/i.test(item)) return []
  // An exact catalog term includes the unit. The unqualified scan and
  // specimen filters below only apply to open-ended wording. An explicit
  // incompatible qualifier still wins over any vocabulary selection.
  if (exact && Object.hasOwn(serviceRates,exact)) {
    if (exact==='pet' && /PSMA|延迟|delayed|brain|脑部|local uptake/i.test(note)) return []
    if (exact==='marrow' && /core biopsy|骨髓活检/i.test(note)) return []
    if (exact==='panorama' && /CBCT|cone beam|锥形束/i.test(note)) return []
    if (exact==='imrt' && /多靶点|multiple targets|VMAT|proton|质子/i.test(note)) return []
    if (/(\d+(?:[.,]\d+)?)\s*(?:mg\b|毫克|(?:vials?|bottles?|packs?)\b)/i.test(note) && serviceRates[exact as keyof typeof serviceRates].source==='longkou') return []
    return [exact]
  }
  const services=serviceCodes(item,context,note)
  if (services) return services
  // Do not drop an unidentified service from a mixed row. Each distinct
  // part must match before replacing the original line with unit prices.
  const parts=item.split(/\s*(?:[,，、；;]|\b(?:and|or|ou|atau|dan|e)\b|或|以及|及|和|与)\s*/i).filter(Boolean)
  if (!exact && parts.length>1) {
    const languageService=parts.some(part=>/translation|笔译|terjemahan|tradução/i.test(part))
    const groups=parts.map(part=>identify(languageService && /^medical report interpretation$/i.test(part) ? 'medical interpreting' : part,context,note))
    return groups.every(g=>g.length) ? [...new Set(groups.flat())] : []
  }

  // Match the billed object, never incidental mentions of tests in the notes.
  // Do not silently substitute examples for an explicitly different service.
  if (/\bPET\b|增强|造影|with contrast|com contraste|dengan kontras|contrast[- ]enhanced|contrasted|乳腺|口腔|mammogra|dental|panoram|MRI|磁共振|核磁|angiogra|穿刺|骨髓|针吸|needle|core biopsy|marrow|medula|sumsum|pungsi|远程|视频|remote|video|vídeo|急诊|急查|STAT\b|基因测序|sequencing/i.test(qualifications)) return []
  if (exact && !['removal','upgrade','node','enZh','zhEn','interpreter'].includes(exact)) return [exact]
  if ((exact==='upgrade' || upgraded.test(item)) && !/补强|定制|翻修|增补|augment|revision|custom|reconstruct|revisão|revisi/i.test(item)) return ['upgrade']
  if ((exact==='removal' || /内固定(?:装置|物|器械)?(?:取出|拆除)|取出内固定|hardware removal|removal of (?:old )?(?:hardware|internal fixation)|(?:pelepasan|pembuangan|penanggalan).{0,15}fiksasi|(?:retirada|remoção).{0,25}fixação/i.test(item)) &&
      fixation.test(context+' '+item) && !/门诊|儿童|同期|同时|outpatient|child|combined|same incision|pediatric|criança|anak|kanak/i.test(qualifications+' '+context)) return ['removal']
  if (/多学科会诊|多学科书面意见|多学科联合会诊|multidisciplinary (?:consultation|opinion|conference)|\bMDT\b|(?:konsultasi|pendapat).{0,16}(?:multidisiplin|pelbagai disiplin)|(?:consulta|parecer) (?:escrito )?multidisciplinar/i.test(item) &&
      !/影像|病理|imaging|patholog|patolog|biops|lab tests/i.test(item)) return ['mdt']
  if (/^(?:复诊|关节复诊|专家复诊|复诊评估|follow[- ]up (?:joint review|(?:specialist )?(?:consultation|visit))|repeat specialist (?:visit|consultation)|Konsultasi (?:ulang|lanjutan)(?: dengan)?(?: dokter)? spesialis|(?:lawatan|temu janji) susulan (?:dengan )?pakar|consulta de (?:retorno|seguimento)(?: com especialista)?)$/i.test(item)) return ['expert']
  const codes:Code[]=[]
  const written = /病历翻译|资料翻译|病历笔译|(?:document|record[s]?|report) translation|terjemahan (?:dokumen|rekam medis|rekod)|tradução d[eo] (?:documentos|prontuário|relatório)/i.test(item)
  if (written || exact==='enZh' || exact==='zhEn' || exact==='interpreter' || /口译|interpreter|interpreting|juru ?bahasa|intérprete/i.test(item)) {
    const direction=item+' '+note+' '+context
    if (/阿拉伯|葡萄牙|印尼|马来|portugu|indones|malay|melayu|法语|日语|韩语|西班牙|俄语|arabic|spanish|russian|french|german|japanese|korean|certified|公证|认证|notari/i.test(direction)) return []
    if (written || exact==='enZh' || exact==='zhEn') codes.push(/中译英|中文.{0,4}英|Chinese (?:to|into) English|Mandarin ke Inggris|Mandarin ke Inggeris|chinês para inglês/i.test(direction) ? 'zhEn' : 'enZh')
    if (exact==='interpreter' || /口译|interpreter|interpreting|juru ?bahasa|intérprete/i.test(item)) codes.push('interpreter')
    return codes
  }
  if (/生化|凝血|肝功|肾功|炎症|抗体|coagulation|\bchemistry\b|kidney|liver|antibod|inflammat|glucose|肿瘤标志|panel|手术|基因|molecul|分子/i.test(item)) return []
  if (/病理复核|普通病理会诊|切片复阅|repeat pathology|routine pathology review|revisão (?:de lâminas|patológica)|(?:semakan|tinjauan)(?: ulang)? patologi/i.test(item)) codes.push('slides')
  if (/免疫组化|免疫组织化学|immunohisto|imuno-?histo|\bIHC\b/i.test(item)) codes.push('stain')
  if (/(?:[2-9]|[二三四五六七八九十])\s*(?:项|探针|FISH)/i.test(item)) return []
  if (/荧光原位杂交|(?:^|[^A-Za-z])FISH(?=$|[^A-Za-z])/i.test(item)) codes.push('fish')
  if (/活检|bi[oó]ps/i.test(item)) {
    if (!lymph.test(item+' '+context) || /肝|肺|胃|肠|肾|皮肤|深部|liver|renal|skin|lung|deep |gastric|bowel|breast/i.test(item)) return []
    codes.push('node')
  }
  if (repeat.test(item) && /X[线光片]|X[- ]?ray|radiogra|rontgen|sinar[- ]?X/i.test(item)) codes.push('xray')
  if (/血常规|全血细胞计数|blood count|\bCBC\b|hemograma|hitung darah|kiraan darah/i.test(item) || /^(?:repeat blood tests?|复查血液检查|重复血检|tes darah ulang|ujian darah ulangan|repetição de exames de sangue)$/i.test(item)) codes.push('cbc')
  if (/CT平扫|复查CT|重复CT|\bCT\b|tomografi|tomografia|\bTC\b/i.test(item) && repeat.test(item)) codes.push('ct')
  return codes
}

function pairedSystem(b:Quote,evidence?:Sources) {
  const s=evidence?.scenarios?.find(x=>x.source==='hipSystem' && x.url===h.url &&
    x.unit==='system' && x.quantity===1 && x.cny[0]===h.metal && x.cny[1]===h.ceramic)
  return s && b.medical.some(r=>r.item===s.item && r.cny?.every((v,i)=>v===s.cny[i]))
}

export function applyOptionalRates(b:Quote,lang:keyof Languages,evidence?:Sources,need='') {
  if (!b.extras?.length) {
    if (evidence) delete evidence.optionalPrices
    return
  }
  const refs:NonNullable<Sources['optionalPrices']>=[]
  const prior=evidence?.optionalPrices ?? []
  const rows:Budget['medical']=[]
  const context=[b.disease,b.standard,need].join(' ')
  // Re-evaluate previously attached references against today's catalog.
  // A changed patient quote loses the association and remains untouched.
  const managed = new Map(prior.map(ref=>[ref.item,ref]))
  const quoted = (r:Budget['medical'][number]) =>
    r.cny && !r.cny.every((v,i)=>v===managed.get(r.item)?.cny[i])
  // Repeated labels are not a second procedure. Preserve explicitly priced
  // rows and collapse equivalent references by their billing unit.
  const existing=new Set(b.extras.filter(quoted).map(r=>r.item))
  for (const [index,row] of b.extras.entries()) {
    // Preserve independent quotations and never re-interpret an included line.
    if (coveredOption(row,b.medical,b.extras)) continue
    const augment=row.billing==='replacement' && serviceCodes(row.item,context,row.note)?.includes('augment')
    if (quoted(row) || (!augment && row.billing && !['conditional','separate','upgrade'].includes(row.billing))) {
      rows.push(row)
      continue
    }
    const ref=managed.get(row.item)
    const current=ref && (Object.keys(rates) as Code[]).find(k=>(rates[k].unit===ref.unit || (k==='upgrade' && ref.unit==='standalone-implant-comparison')) && rates[k].source===ref.source)
    const codes=current ? [current] : identify(row.item.trim(),context,row.note)
    const exampleOnly=(!ref || ref.unit==='standalone-implant-comparison') && !pairedSystem(b,evidence) && /髋|hip replacement|quadril|pinggul|panggul/i.test(b.standard) &&
      b.medical.some(r=>r.cny && /(?:implant|假体|implan|prótese).*(?:consumables|耗材|bahan|materiais)/i.test(r.item))
    if (!codes.length || (codes.includes('upgrade') && !pairedSystem(b,evidence) && !exampleOnly) ||
        codes.length+rows.length+(b.extras.length-index-1)>16) {
      rows.push(ref ? {...row,cny:null} : row)
      continue
    }
    for (const code of codes) {
      const rate=rates[code], src=registry[rate.source]
      const knee = /膝|knee|lutut|joelho/i.test(row.item)
      const item=code==='xray' && knee ? terms('膝关节X线复查','Repeat knee X-ray','Rontgen lutut ulang','Sinar-X lutut ulangan','Repetição de radiografia do joelho')[lang] : rate.name[lang]
      if (existing.has(item)) continue
      existing.add(item)
      let note=terms('参考','Example','Contoh','Contoh','Exemplo')[lang]+' · '+rate.scope[lang]
      if (code==='upgrade' && exampleOnly) note=terms('集采同厂规格差价示例，不按套餐扣减','Same-manufacturer example only, independent of the package','Contoh satu produsen, terpisah dari paket','Contoh pengilang yang sama, berasingan daripada pakej','Exemplo de um fabricante, independente do pacote')[lang]+' · '+rate.scope[lang]
      if (code==='upgrade') note+=' · CNY '+[h.ceramic,h.metal].map(n=>n+' → '+h.ceramicPair+' (+'+(h.ceramicPair-n)+')').join(' / ')
      if (code==='fish') note+=' · CNY '+y.fishPanel
      rows.push({item,cny:[...rate.cny],note,billing:'conditional'})
      refs.push({item,unit:code==='upgrade' && exampleOnly?'standalone-implant-comparison':rate.unit,source:rate.source,url:src.url,cny:[...rate.cny],
        ...('date' in src ? {date:src.date} : {checkedAt:src.checkedAt})})
    }
  }
  b.extras=rows
  if (evidence) {
    if (refs.length) evidence.optionalPrices=refs
    else delete evidence.optionalPrices
  }
}
