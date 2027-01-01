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
// Some early records used the Chinese comparison vocabulary in otherwise
// English text. Translate the whole service (including alternatives and any
// conditions), never delete the non-Latin part of a procedure or its unit.
const comparisonEnglish = new Map<string,string>([
  ['中国','China'], ['美国','United States'], ['英国','United Kingdom'], ['新加坡','Singapore'], ['日本','Japan'],
  ['胸腔镜或机器人辅助肺叶切除','Thoracoscopic or robot-assisted lobectomy'],
  ['肺叶切除+系统性淋巴结清扫','Lobectomy with systematic lymph node dissection'],
  ['需病理会诊与分期影像确认可切除','Resectability depends on pathology review and staging scans.'],
  ['调强放疗联合同步化疗','IMRT with concurrent chemotherapy'],
  ['同步放化疗或SBRT替代','Concurrent chemoradiotherapy or stereotactic body radiotherapy (SBRT)'],
  ['胸腔镜肺叶切除加淋巴结清扫','Thoracoscopic lobectomy with lymph node dissection'],
  ['射频/微波消融或TACE','Radiofrequency or microwave ablation, or TACE'],
  ['开放或微创肝切除','Open or minimally invasive liver resection'],
  ['手术切除（可切除假设）','Surgery if the tumour can be removed'],
  ['影像引导消融或动脉介入','Image-guided ablation or arterial intervention'],
  ['消融或介入治疗','Ablation or interventional treatment'],
  ['开放或腹腔镜肝切除','Open or laparoscopic liver resection'],
  ['自费渠道需确认接诊资格','Check whether the clinic accepts self-paying patients.'],
  ['需确认自费国际患者接诊','Check whether the clinic accepts international patients paying privately.'],
  ['射频/微波消融或肝动脉化疗栓塞','Radiofrequency or microwave ablation, or transarterial chemoembolization'],
])

function english(value:string) {
  if(!/\p{Script=Han}/u.test(value))return value
  const term=comparisonEnglish.get(value.trim())
  if(term)return term
  return value
    .replace(/\bpost-treatment\s*复查(?=\s*(?:imaging|tests|labs?))/gi,'Post-treatment')
    .replace(/\bplanned\s*复查/gi,'planned follow-up')
    .replace(/\bInstitution口径:\s*/gi,'')
    .replace(/\bordinary[- ]department口径/gi,'general department')
    .replace(/;\s*普通部 access to confirm\.?/gi,'. Ask whether you can also use the general clinic.')
    .replace(/\.\s*普通部 acceptance must be verified\./gi,'. Check whether the general clinic can see you.')
    .replace(/\s*普通部(?=$|[\s,;.:])/g,' general department').trim()
}

function foreignFields(value: string, locale: string) {
  const copy = labels[locale]
  if (!copy) return value
  if (locale === 'en') value = english(value).replace(/\bThe stayDays value below/g, 'The length of stay below')
  return value.replace(fieldPattern, name => copy[fields.indexOf(name)])
}

function chinese(value: string) {
  return value
    .replace(/[\u2f00-\u2fd5]/gu, radical=>radical.normalize('NFKC'))
    .replace(/[⻅⻢⻜⻬⻔⻓]/gu, radical=>({ '⻅':'见','⻢':'马','⻜':'飞','⻬':'齐','⻔':'门','⻓':'长' })[radical] ?? radical)
    .replace(/(?:中国行?|国内)?local(?:与|和|、)usd(?:固定)?(?:为(?:null|—)|留空)[，,]?/g,'')
    .replace(/(?:无合理估计处为null|alternativeCny为(?:null|—))/g,'未给出可靠报价')
    .replace(/\bnull\b/gi,'未提供')
    .replace(/\s*\bversus\b\s*/gi,'或')
    .replace(/基因检测扩展\s*panel/gi,'扩展基因检测组合')
    .replace(/检测\s*panel/gi,'检测组合')
    .replace(/cadence按工作日核实时/g,'治疗频次按工作日核实')
    // Resolve a single embedded verb, leaving full sentences, brand names
    // and other compounds to the ordinary language validator.
    .replace(/(暂不|暂时不|暂缓|暂不能|不宜|是否适合|适合|不方便|不便|尚未计划)\s*travel\b(?=\s*(?:[\p{Script=Han}，。；、！？]|$))\s*/giu,'$1出行')
    .replace(/穿颧穿翼\s*Longer\s*路径/g,'穿颧穿翼路径')
    .replace(/concierge\/高端诊所/gi,'高端诊所')
    .replace(term, token => lookup.get(token.toLowerCase())!)
    .replace(/ +(?=(?:额外项目|列出的|白细胞单采))/g,'')
    .replace(/(列出的|白细胞单采|额外项目) +/g,'$1')
    .replace(/([，；])\1/g,'$1')
}

// Do not promote an unverified directory attribute to a service or
// remove the qualifier from a price, appointment or medical outcome.
function pendingCopy(value:string, field?:string) {
  if (!value.includes('待核实')) return value
  if (field==='serviceLabel' || field==='fee') return '—'
  if (field==='international' || field==='experience' || field==='service') {
    if (value==='待核实') return '—'
    return value.replace(/([^，；。]+)待核实([。]?)/g,(_,topic:string,end:string)=>
      '预约前询问'+topic.replace(/条件$/,'要求')+end)
  }
  if (field==='tech' || field==='technology') {
    value=value.replace(/同日临时修复待核实/g,'评估能否当天临时修复')
      .replace(/粒子治疗服务待核实/g,'预约前询问是否开展粒子治疗')
      .replace(/(?:具体适用|机器人适用|机器人条件)待核实/g,'术前评估是否适用')
  }
  if (field==='outcome' || field==='prognosis' || field==='interpretation') {
    value=value.replace(/理论定位更准，长期效果与常规手术的差异待核实/g,'定位精度不能直接说明长期效果优于常规手术')
      .replace(/有条件获批与真实世界数据待核实/g,'需按适应症查阅批准条件和随访数据')
      .replace(/([，；])(?:个体疗效|证据条件|条件|疗效证据|个体)待核实/g,'')
      .replace(/^疗效(?:证据)?待核实[：:，](?=.)/,'')
      .replace(/疗效、速度和体验评分均待核实/g,'无法可靠比较疗效、速度和体验')
      .replace(/所有方案均待核实后比较/g,'先完成分型和分期再比较方案')
  }
  return value
    .replace(/（供方排期待核实）/g,'（以院方排期为准）')
    .replace(/(\d+周)待核实$/,'$1，以院方排期为准')
    .replace(/；费用仅为待核实情景/g,'；费用为估算')
    .replace(/骨量与近期影像仍待核实/g,'需结合近期影像评估骨量')
    .replace(/完整细胞治疗需数月且待核实/g,'完整细胞治疗可能需数月')
    .replace(/能否接诊高端套餐待核实/g,'能否提供高端套餐尚不清楚')
    .replace(/(?:，|；)(?:费用与可及性|项目与价格|项目与次数|价格)待核实(?=。?$)/,'')
    .replace(/普通部接诊(?:能力)?待核实/g,'预约前询问普通部能否接诊')
    .replace(/含证据摘要与待核实问题/g,'含证据摘要与就诊问题')
    .replace(/旺季可能延长，待核实/g,'旺季可能延长，以院方排期为准')
}

// The two Malay-speaking locales share medical abbreviations but have
// different billing vocabulary. Keep clinical names, source URLs and actual
// citations intact, even when a word also appears in a price description.
const vocabulary = {
  ms: {
    'anggaran mandiri':'anggaran bayaran sendiri','semak dokter':'semak dengan doktor',
    skenario:'senario',dokter:'doktor',pasien:'pesakit',setelah:'selepas',perawatan:'rawatan',
    jadwal:'jadual',pencitraan:'pengimejan',operasi:'pembedahan',
  },
  id: {
    'kantor mitra':'klinik mitra','kantor biasa rumah sakit':'layanan reguler rumah sakit',
    'kutipan kursus penuh':'penawaran biaya satu rangkaian pengobatan lengkap',
    'kutipan harga':'penawaran harga','kutipan resmi':'penawaran biaya resmi',
    'kutipan lengkap':'penawaran biaya lengkap','kutipan rumah sakit':'penawaran biaya rumah sakit',
    'kutipan tertulis':'penawaran biaya tertulis','kutipan biaya':'penawaran biaya',
    'anggaran mandiri penuh':'biaya pribadi','anggaran mandiri':'biaya pribadi',
    'skenario mandiri penuh':'skenario pembayaran pribadi','swadaya penuh':'biaya pribadi',swadaya:'biaya pribadi',
    'mandiri penuh':'pembayaran pribadi penuh',
  },
  pt: {
    planeamento:'planejamento',internamento:'internação',rastreio:'rastreamento',controlo:'controle',
    cancro:'câncer','pelo doente':'pelo paciente','ex trazido':'exame apresentado',
  },
}
function glossary(terms: Record<string,string>){
  const pattern=new RegExp('\\b(?:'+Object.keys(terms).sort((a,b)=>b.length-a.length).join('|')+')\\b','gi')
  return (text:string)=>text.replace(pattern, word=>{
    const label=terms[word.toLowerCase()]
    return /^\p{Lu}/u.test(word) ? label[0].toUpperCase()+label.slice(1) : label
  })
}
const localTerms = {ms:glossary(vocabulary.ms),id:glossary(vocabulary.id),pt:glossary(vocabulary.pt)}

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
        if (locale === 'zh') return pendingCopy(chinese(s),field).replace(/\btertiary(?: (?:general )?hospital)?\b/gi,'三级医院')
        s = foreignFields(s, locale).replace(/\bOniology\b/gi,'Oncology')
        if(locale==='ms'||locale==='id'||locale==='pt')s=localTerms[locale](s)
        if (locale === 'ms') return s
          .replace(/\bsamaada\b/gi,'sama ada')
          .replace(/laporan tertulis/gi,'laporan bertulis')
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
          .replace(/\bCom (?:extras|medical)(?:\.\d+|\[\d+\])\s*[“"]([^"”]{1,144})[”"] apresenta risco de cobrança duplicada[^.]*\./gi,
            'Confirme se “$1” já faz parte desta avaliação para evitar pagar duas vezes.')
          .replace(/\bparticular e autofinanciado\b/gi,'com pagamento particular')
          .replace(/(?<!\p{L})autosserviço(?!\p{L})(?! (?:digital|eletrônico|do portal))/giu,'pagamento particular')
          .replace(/(cenários?) de autópsia/gi,'$1 de pagamento particular')
          .replace(/\btertiary\b/gi, 'nível terciário')
          .replace(/(?<!\p{L})iões(?!\p{L})/gu, 'íons')
          .replace(/(?<!\p{L})protões(?!\p{L})/gu, 'prótons')
          .replace(/\bequipas?\b/gi, word => word.replace(/a(?=s?$)/, 'e'))
          .replace(/\bfollow-up\b/gi,'acompanhamento')
        return s
      }).join('')
    }
    if (Array.isArray(value)) {
      const values = field==='reminders' ? value.map(v=>typeof v==='string' ? v.replace(
        /^(?:区间较宽，请先向医院核实|Wide range, verify with hospital|Rentang besar, konfirmasi ke rumah sakit|Julat luas, semak dengan hospital|Faixa ampla, confirme com o hospital)\s*·\s*/i,'') : v)
        .filter(v=>typeof v!=='string' ||
        !/^(?:按条件另计|医疗与生活合计|Conditional extra|Medical and living costs|Tambahan bersyarat|Biaya medis dan hidup|Jumlah perubatan dengan item ini|Kos perubatan dan sara hidup|Adicional condicional|Tratamento e estadia).*?(?:待核实|To confirm|Perlu konfirmasi|Perlu disahkan|A confirmar)/i.test(v)) : value
      return values.map(item=>clean(item,field))
    }
    if (value && typeof value === 'object') return Object.fromEntries(
      Object.entries(value).map(([k,v]) => [k,copyMetadata.has(k) ? v : clean(v,k)]))
    return value
  }
  return clean(report) as GeneratedReport
}
