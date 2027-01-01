import { surgicalQuestion } from './clinicalDetails.js'
import { consultationOption } from './serviceScope.js'
import { definiteLargest } from './patientCostText.js'
import { interventionAtVisit, singleVisitDescription } from './visitStageCheck.js'
import { contradictoryRoute, evaluationOnly } from './comparisonScope.js'
import { clinicalDetails, immediateLoad, impliesSingleTrip } from './clinicalDetails.js'
import { patientCopy, pendingService, phaseCopy, triageOnly, visitStage, treatmentStage, type Budget, type PatientLanguage, type ReportContent, type Stage } from './patientContext.js'
import { total } from './aningBudget.js'
import { hasCourseReceipt } from './pricing/internationalCart.js'
import { orderKind } from './pricing/orderMatch.js'
import { forcesTests } from './guideReview.js'
import { describeMarket, guideFor } from './pricing/marketAccess.js'
import { publishedGuides } from './pricing/clinicPublication.js'
import { courseLabels } from './pricing/internationalCart.js'
import type { GeneratedReport } from './types.js'

type Row = ReportContent['world']['routes'][number]
// The technique column answers what is done. A price note is not a
// description of the clinical difference between two options.
const billingText=/估算|计费|自费|费用|收费|价格|示例|成本|低于固定|公共价格|按当地|按当地币|同城|same self-pay|custo|cobrança|cota[çc]|harga|caj|\bkos\b|自费估算|预算|按次收费|费用(?:另|按|取决|核实)|报价|收费范围|含[^。]{0,45}不含|未含|药费|收费标准|费率|self[- ]pay|billing|charges?|cost estimate|tarif|estimativa de preço|biaya|bayaran|sebut harga/i
const resultPromise=/保证|承诺|包治|一定有效|必定|能治愈|肯定能|无并发症|无副作用|you (?:will |can )?leave with|confirmed (?:assessment|treatment) path|always|guarantee|guaranteed|cura garantida|pasti (?:sembuh|berhasil)|dijamin/i
const deferred=/待核(?:[。；，]|$)|待[^，。；、\n]{0,12}(?:核实|确认|查证|定价)|待定|须医生结合检查确认|(?:perlu|harus) diverifikasi|a verificar|por confirmar|仅供参考|等(?:待)?核实|需核实|以中心为准|按中心|不推断|尚无|缺乏.{0,8}依据|待资料|取决于医院|无确切|not assumed|needs? (?:to be )?(?:confirmed|verified)|to be (?:checked|confirmed)|a confirmar|perlu (?:disahkan|dikonfirmasi)/i
// These are unanswered review instructions, not a decision the patient
// can make after this service. Preserve uncertainty in the case history.
const nonAnswer=/^(?:no (?:personal(?:i[sz]ed)? |individual |reliable )?(?:estimate|price|quote|prediction|prognosis)\b|无法(?:估算|预测|报价)|暂无(?:估价|报价))|未确诊.{0,16}(?:仅|疗效)|疗效待|待(?:医生|结合|明确|病因|分型)|核实|证据不足|需确诊后|(?:group[- ](?:level )?|population )evidence|evidence only|(?:benefit|outcome|efficacy|effectiveness).{0,40}(?:verified|confirmed|unclear|pending)|(?:necessita|requer|precisa).{0,20}verifica|dados não fornecidos|evidência (?:de grupo|populacional)|efektivitas populasi|perlu (?:doktor |dokter )?(?:pengesahan|sah(?:ar)?kan|verifikasi|konfirmasi)|tiada diagnosis|hanya menyaring|belum (?:disahkan|terkonfirmasi)/iu
const assessment = /(?:初诊|首诊|门诊咨询|阅片|第二意见|方案复核|评估|复查|会诊|资料复核|初评|分期检查|筛查|检查组合|检查与|咨询|复诊|consult|assess|evaluation|eligibility|second opinion|diagnostic review|work[- ]?up|screening|outpatient review|avaliação|segunda opinião|parecer|revisão|investigação|evaluasi|penilaian|pendapat (?:ahli|kedua)|pemeriksaan|konsultasi|semakan|penilaian)/iu
const implemented = /全程|一疗程|完整疗程|含手术|含治疗|加(?:手术|治疗)|[与及和+]\s*(?:手术|回输|根治|切除|微创|治疗|修复|种植|照射|植入|住院治疗)|[与及和+]\s*(?:同步)?(?:IMRT|放化疗|放疗|化疗)|治疗情景|and (?:surgery|treatment|infusion|resection)|(?:full|complete) course|e (?:tratamento|cirurgia)|dan (?:operasi|rawatan|pengobatan)/iu
const intervention = /即刻负重|穿颧|穿翼|All[\s‐‑–—-]*on[\s‐‑–—-]*[46]|确诊后治疗|负重修复|固定牙|手术|切除|减压|成形术|内固定|搭桥|消融|植入|修复|种植|义齿|放疗|化疗|矫正|置换|输注|回输|取卵|移植|康复疗程|surgery|surgical|resection|incision|fusion|replacement|radiotherapy|arthroplasty|implant|denture|operasi|pembedahan|pemasangan|cirurgia|cirúrgic|artroplastia|ressecção|implante|radioterapia|radioterapi|terapia|chemotherapy|infusion|治疗方案|疗程|IMRT|SBRT|CAR[\s‑–-]*T/iu
const planningService=/(?:放疗|照射|治疗)(?:定位|计划制定|计划设计)|(?:radiotherapy|radiation|treatment) planning|planejamento (?:de |da )?radioterapia|perencana(?:an|an terapi) radioterapi|perancangan radioterapi/iu
const clinicalReview = (s: string) => !implemented.test(s) &&
  !/(?:[+＋]|\b(?:and|e|dan)\s+)\s*(?:precision\s+|precise\s+)?(?:radiotherapy|radioterapia|radioterapi|chemotherapy|quimioterapia|kemoterapi|lobectomy|lobektomi|bedah|pembedahan|operasi|treatment|terapi|rawatan|infusion)\b(?!\s+(?:indication|eligibility|assessment|planning|review|evaluation))/iu.test(s) &&
  !/(?:加|和|与|\+)\s*(?:根治性|常规)?(?:疗程|照射|手术|化疗)|[+]\s*(?:ressecção|cirurgia|lobektomi|reseksi|surgery|resection|treatment|IMRT)|术后|手术后|post[- ]?op/i.test(s) &&
  (evaluationOnly(s) || assessment.test(s))
const postOp = /术后|手术后|切除后|治疗后|复发率|术中|住院手术|疗程结束|放疗期间|post[- ]?(?:operative|surgery)|after (?:surgery|the operation|treatment)|pós[- ]?operat|após a cirurgia|pascaoperasi|selepas pembedahan/i
const variable = /\d\s*(?:[-~‑‒–—至到]\s*\d+\s*)?(?:天|个?工作日|周|个?月|小时|分钟|days?|weeks?|months?|hours?|dias?|semanas?|meses|horas?|hari|minggu|bulan|jam|[%％])/i
const placeholder = /^(?:[\s—–.-]*|样稿未单列|资料|核实条件|待(?:核实|确认|定)|[?？]|TBD|n\/?a|unknown)$/i
const weak = /样稿|示例未列|技术描述与项目不符|procedure and description disagree|prosedur dan (?:uraian berbeda|penerangan tidak sepadan)|procedimento e a descrição|同国备选|同基准术式|同上|沿用[该本原]|同一基准|同主方案|same as (?:the )?(?:base|primary|standard|above)|不提供疗效|未单列|缺乏资料|待核实|待确认|需向医院核实|暂未取得|尚未取得|to be verified|not established|no data available|belum disahkan|a confirmar|pendente de confirmação|not (?:yet )?verified|no common scoring|no verified|insufficient evidence/i
const speculation = /领先|顶尖|顶级|最[好高强快先进优]|排名|标杆|几乎不用|不用排队|无需排队|技术成熟|病人多|成熟度|病例量大|疗效[好高强佳]|疗效接近|疗效相近|治愈率|生存率|成功率|无风险|保证|承诺|(?:疗效|预后|技术|效果).{0,12}(?:更好|占优|优于|较好|高于|优越|相当)|显著(?:减少|降低|改善)|疗效确切|疗效明确|治愈机会|(?:费用|价格|自费|排期|等待)(?:相对|较|偏|更)(?:低|高|长|短)|\b(?:best|highest|leading|top[- ]rated|superior|world[- ]class|guaranteed|success rate|survival rate|cure rate|shortest|cheapest|fastest|more advanced|best results|mais eficaz|melhor|garantid[ao]|terbaik|tercepat|paling baik|dijamin)\b|taxa de (?:sucesso|cura|sobrevivência)|kadar kejayaan|tingkat keberhasilan/i
const costAssertion = /[¥￥$€£]|(?:CNY|USD|JPY|SGD|GBP|RMB)\s*[\d,.]|[\d,.]+\s*(?:万|元|美元|折|倍)/iu
const topic = /(?:不宜直接比价|以下价格|同口径|对比口径|口径不同|基准情景|候选医院|case volume|scoring basis|these estimates|planning reference|no (?:comparable|verified)|meeting (?:these|the) criteria)/iu
const generalization = /不(?:能|得)?(?:据此)?推断|不预判|无证据不得|可一次(?:性)?完成|can be completed in (?:one|a single) visit|同前|费用自费|综合治疗路径成熟|依据不足|证据不足|^(?:按需|资料|核实条件)$|证据(?:较充分|暂不适用)|群体证据不适用|疗效数据不适用|效果相近|最成熟|最先进|最广|成熟度|费用(?:常|往往)?(?:高于|更高|低于)|周期通常|通常需预付|疗效稳定|精准度可能更高|费用显著|^(?:高|低|较快|较慢)$|必须(?:先|完成)|你需先完成|你需完成|(?:higher|lower) (?:cost|fees?)|(?:shorter|longer) hospital stay|mais caro|lebih mahal|国际患者通常|可免重做|主要靠医生|靠医生手感|提前[一二三四五六七八九十]周|[0-9]\s*(?:\+|per cent)|\b(?:not applicable|n\/a|not available|not indicated here)\b/iu
const unsuitable = (value: string, review: boolean) => !value || placeholder.test(value.trim()) || pendingService(value) || weak.test(value) || generalization.test(value) ||
  speculation.test(value) || variable.test(value) || costAssertion.test(value) || topic.test(value) || (review && postOp.test(value))
const same = (a?: string,b?: string) => !!a && !!b && a.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu,'') === b.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu,'')
const premium = /国际部|特需|高级门诊|高端|私立|私人诊所|international (?:clinic|department)|private (?:clinic|hospital)|clínica privada|swasta/i
const question = /[?？]|(?:建议|询问|问清|确认|先问|核对|请问|能否|是否|考虑|取决于|根据|如需|由医生|需要|留意|问问|了解|ask|confirm|check|discuss|whether|clarify|depends|find out|consult|pergunte|confirme|depende|verifique|tanya|pastikan|semak|periksa|bergantung)/i

export function countryQuestions(currency: string, lang: PatientLanguage) {
  const tx = patientCopy(lang)
  switch (currency) {
    case 'USD': return [
      tx('问清医生和医院是否分开出账单。', 'Ask if the doctor and facility bill separately.', 'Pergunte se médico e hospital cobram separadamente.', 'Tanyakan apakah tagihan dokter dan rumah sakit terpisah.', 'Tanya sama ada doktor dan hospital mengebil secara berasingan.'),
      tx('请自费窗口确认登记和首次就诊日期。', 'Ask the self-pay office when you can register and see a clinician.', 'Confirme o cadastro e a data da consulta particular.', 'Tanyakan jadwal pendaftaran dan kunjungan pasien umum.', 'Sahkan pendaftaran dan tarikh temu janji bagi pesakit yang membayar sendiri.'),
    ]
    case 'JPY': return [
      tx('确认是否需要介绍信和日文病历。', 'Check whether a referral and records in Japanese are required.', 'Confirme se pedem encaminhamento e laudos em japonês.', 'Pastikan apakah perlu surat rujukan dan rekam medis berbahasa Jepang.', 'Semak sama ada surat rujukan dan rekod dalam bahasa Jepun diperlukan.'),
      tx('问清病历翻译、预审和初诊各需多久。', 'Ask how long translation, review and booking each take.', 'Pergunte os prazos de tradução, análise e agendamento.', 'Tanyakan waktu penerjemahan, peninjauan, dan pendaftaran.', 'Tanya tempoh terjemahan, semakan dan tempahan.'),
    ]
    case 'GBP': return [
      tx('请按境外自费渠道列出专科费和检查费。', 'Request separate self-pay fees for specialist care and tests as an overseas visitor.', 'Peça os valores particulares da consulta e dos exames para pacientes estrangeiros.', 'Minta rincian biaya spesialis dan tes untuk pasien dari luar negeri yang membayar sendiri.', 'Minta pecahan fi pakar dan ujian bagi pelawat luar negara yang membayar sendiri.'),
      tx('先确认转诊要求和可约的自费门诊日期。', 'Check referral requirements and the first self-pay appointment.', 'Confirme se precisa de encaminhamento e a data da consulta particular.', 'Pastikan syarat rujukan dan jadwal konsultasi mandiri.', 'Semak syarat rujukan dan tarikh temu janji berbayar sendiri.'),
    ]
    case 'SGD': return [
      tx('请按非居民自费列明专科和复诊费。', 'Request non-resident self-pay rates for specialist visits and follow-up.', 'Peça os preços particulares de consulta e retorno para não residentes.', 'Minta biaya spesialis dan kontrol bagi pasien nonresiden yang membayar sendiri.', 'Minta kadar bayaran sendiri untuk lawatan pakar dan susulan bagi bukan pemastautin.'),
      tx('问清首诊与检查能否约在同一天。', 'Check whether the first visit and tests can be booked on the same day.', 'Veja se pode agendar consulta e exames no mesmo dia.', 'Tanyakan apakah konsultasi dan tes dapat dijadwalkan pada hari yang sama.', 'Tanya sama ada lawatan pertama dan ujian boleh dijadualkan pada hari yang sama.'),
    ]
    default: return [
      tx('提前约好口译，确认报告能否带回当地复诊。', 'Arrange interpreting and ask for records you can use back home.', 'Combine a interpretação e peça documentos para o acompanhamento local.', 'Atur juru bahasa dan minta laporan untuk kontrol di tempat tinggal Anda.', 'Atur khidmat jurubahasa dan minta laporan untuk susulan di tempat anda.'),
      tx('请门诊确认可约日期及取结果的时间。', 'Ask the clinic for a visit date and when results will be ready.', 'Confirme a data da consulta e a previsão dos resultados.', 'Tanyakan tanggal konsultasi dan kapan hasil tersedia.', 'Tanya tarikh lawatan dan bila keputusan akan siap.'),
    ]
  }
}

function forLabel(method: string, b: Budget): Stage {
  if (clinicalReview(method)) return 'consultation'
  return visitStage({...b, standard: method, standardNote: '', schedule: undefined, medical: []})
}

function alternateChannel(text: string, lang: PatientLanguage) {
  const tx = patientCopy(lang)
  if (/国际部|国际门诊|international clinic/i.test(text)) return tx('国际门诊','International clinic','Clínica internacional','Klinik internasional','Klinik antarabangsa')
  if (/私立|私人诊所|private (?:clinic|hospital)|clínica privada|swasta/i.test(text)) return tx('私立机构','Private provider','Clínica privada','Klinik swasta','Klinik swasta')
  return tx('特需门诊','Premium clinic','Atendimento diferenciado','Klinik premium','Klinik premium')
}

export function outsideService(selected:string,visit:boolean,alt:boolean,lang:PatientLanguage) {
  const tx=patientCopy(lang)
  if((lang==='zh'||lang==='en')&&selected===courseLabels(lang).service)
    return lang==='zh'?'CAR-T 细胞治疗':'CAR-T therapy'
  const domesticOnly=/北京|上海|协和|公立三级|国际医疗|Beijing|Pequim|Peking Union|Shanghai|Shenzhen|Dingzhi|深圳|鼎植/i.test(selected)
  return domesticOnly && visit ? (alt ? tx('专科初诊与补查评估','Specialist visit and review of testing needs','Consulta com especialista e avaliação de exames','Konsultasi spesialis dan evaluasi kebutuhan tes','Konsultasi pakar dan penilaian keperluan ujian') : tx('首次门诊评估','First outpatient assessment','Primeira avaliação ambulatorial','Evaluasi awal rawat jalan','Penilaian awal pesakit luar')) : selected
}

export function clearUnsupportedOffer(r: Row) {
  r.local = r.usd = r.days = null
  r.tech = r.wait = r.outcome = r.experience = ''
  r.scores = [null,null,null,null,null]
}

// The amount in a domestic price row is derived from the budget, never
// from the regional narrative. Its description must have the same origin.
// In particular a clinic fee cannot quietly acquire a scan or biopsy.
function budgetDescription(b:Budget,alt:boolean,visit:boolean,lang:PatientLanguage,facts?:{tech:string}) {
  const tx=patientCopy(lang)
  const clean=(text:string|undefined) => !!text && !unsuitable(text,visit) && !deferred.test(text) &&
    !impliesSingleTrip(text) && !resultPromise.test(text) && !forcesTests(text) &&
    !contradictoryRoute(alt?b.alternative:b.standard,text)
  if(!alt){
    const items=b.medical.map(row=>row.item).join(lang==='zh'?'、':', ')
    if(!visit && facts?.tech)return facts.tech
    const description=b.standardDescription?.trim()
    if(!visit && description && clean(description) && !same(description,b.standard) &&
      description.length<=185 && !billingText.test(description) && !/(?:[$¥￥]|[0-9]%|\d元|\b(?:USD|CNY)\b)/i.test(description) &&
      !/另计|包含|不含|费用|价格|billed|fee|price|cost|includes?|excludes?/i.test(description))return description
    if(items && !same(items,b.standard))return items
    if(visit && facts?.tech)return facts.tech
    return items
  }
  // An independent alternative has its own description and may not have
  // an itemised ledger. Keep its stated inclusions even when the service
  // is a strict extension of the first visit.
  const note=b.alternativeNote?.trim() || ''
  const description=b.alternativeDescription?.trim() || ''
  const included=note.split(/[;；。]|\.\s+(?=[A-Z])/u).map(s=>s.trim())
    .map(s=>s.replace(/^可比(?=仅?含)/u,'').replace(/，按费用上限估算$/u,''))
    .find(s=>/^(?:仅)?(?:含|包括|涵盖|另加)|^(?:includes?|covers?|inclui|abrange|mencakup|termasuk|meliputi|merangkumi)\b/iu.test(s))
  if(included && clean(included) && included!==note && !same(included,b.alternative) && included.length<=185)return included
  if(visit && /(?:加做|另加|额外|补充检查|additional|plus |adiciona|tambahan|tambah |tambahkan)/iu.test(b.alternative) &&
     clean(note) && note.length<=220)return note
  if(planningService.test(b.alternative) && facts?.tech)return facts.tech
  if(clean(description) && !same(description,b.alternative) && !billingText.test(description))return description
  if(facts?.tech && clean(facts.tech))return facts.tech
  if(clean(description) && !same(description,b.alternative))return description
  if(clean(note) && note.length<=240 && !same(note,b.alternative))return note
  return visit ? tx('确认此次评估需要哪些资料，哪些检查另约。',
    'Ask which records to bring and which tests need a separate appointment.',
    'Pergunte quais laudos levar e quais exames exigem outro agendamento.',
    'Tanyakan dokumen yang perlu dibawa dan tes yang perlu dijadwalkan terpisah.',
    'Tanya laporan yang perlu dibawa dan ujian yang memerlukan janji temu berasingan.') :
    tx('请医生对照两种方案说明适用条件和治疗步骤。',
      'Ask the specialist to compare eligibility and treatment steps for both options.',
      'Peça ao especialista que compare as indicações e as etapas dos dois tratamentos.',
      'Minta dokter membandingkan syarat dan tahap perawatan kedua pilihan.',
      'Minta doktor membandingkan syarat dan langkah rawatan bagi kedua-dua pilihan.')
}

const explicitQuote = /(?:报价|标价|医院公布价|正式价格|官方价格|quoted|published rates?|hospital price list|orçamento formal|tarifa oficial|harga resmi|sebut harga rasmi)/i
const test = /(?:加做|另加|复查|影像检查|检查费|包括检查|验血|血常规|生化|内镜|眼底|视野|眼压|断层扫描|初诊含|额外检查|\b(?:MRI|CT|OCT|PET|CBC|laboratory|blood tests?|imaging tests?|X-ray|biopsy|endoscopy)\b|tomografi|radiografi|hemograma)/i
const consult = /(?:初诊|门诊|问诊|面诊|会诊|复核|阅片|consult|review|avaliação|penilaian|evaluasi|semakan|konsultasi)/i
const excludesTest = /不含|不包括|不另含|排除|excluding|excludes|without|sem exames|tidak termasuk/i

function singleService(b: Budget, row: Row) {
  // A matching string alone does not prove two treatment bundles equivalent.
  // Only an explicitly identical, single consultation without tests can be
  // graphed across markets in the absence of itemised foreign accounts.
  return row.local && b.medical.length === 1 && total(b.medical) &&
    visitStage(b) === 'consultation' && same(row.method, b.standard) && consult.test(row.method) &&
    !test.test(b.medical[0].item) && !test.test(row.method) && !test.test(row.tech) &&
    !premium.test(row.tech) && !explicitQuote.test(row.tech) &&
    !/(?:远程|线上|视频|online|remote|teleconsult|daring|dalam talian)/i.test(row.method + row.tech)
}

// Distinguish a useful question about the scope of *both* estimates from an
// assertion about a provider's price. A familiar country name is not evidence.
const unsupportedRanking = /(?:最[低高贵便优]|更[贵便]|最低价|[更较]划算|高于|低于|占优|价差|更省|快于|更快|最[快短]|性价比|较便宜|便宜|节省|位居|无等待|普遍|各国都|较低|较高|差异[不很]大|更成熟|(?:cheaper|dearer|faster|(?:more|most) (?:affordable|expensive|advanced)|(?:low|high|short|long)est|more accessible|widely available|usually (?:less|more)|mais (?:barat|car|acessível|rápid)|menor (?:custo|preço)|mais baix|lebih (?:murah|mahal|cepat|rendah|tinggi)|paling (?:murah|mahal|cepat|rendah|tinggi)))/i
const scopeQuestion = /(?:是否|有没?有|包不包|能否).{0,22}(?:含|包括|另收|计入|加收|单列|列明|另付)|(?:含|包括|算入).{1,32}(?:吗|[?？])|(?:哪些|哪项).{0,16}(?:另收|包含|包括)|\b(?:check|ask|whether|confirm|does|do|are|pergunte|verifique|confirme|apakah|adakah|tanya|pastikan|semak|periksa)\b.{0,100}(?:includ|cover|itemi[sz]e|charged separately|inclu|cobrad|termasuk|mencakup|disertakan|meliputi|berasingan|terpisah)/i
const firmClaim = /均含|已含|不含|未含|不包含|都包含|均包含|均包括|含有|未包含|明确包含|另计|暂(?:不|无)|尚无|已经|(?:^|[ ，,])(?:都|均|也|还)?(?:列出|列有|提供|有这)|各国均|有望|通常|(?:(?:is|are|does) not included|does not include|not covered|includes? (?:all|the full)|não inclui|belum termasuk|tidak termasuk)/i

export function priceText(b: Budget, lang: PatientLanguage) {
  const tx = patientCopy(lang)
  const main = definiteLargest(b.medical)?.item
  const missing = b.medical.filter(row=> !row.cny).map(row=>row.item)
  if (missing.length) {
    const service = missing[0]
    const excluded = tx(
      '医疗小计未含“' + service + '”' + (missing.length === 1 ? '。' : '等项目。'),
      missing.length === 1 ? 'The medical subtotal excludes “' + service + '”. '
        : 'Several items, including “' + service + '”, are outside the medical subtotal. ',
      'O subtotal não inclui “' + service + '”. Peça uma estimativa com os serviços cobertos e os custos adicionais.',
      'Subtotal belum mencakup “' + service + '”. Tanyakan layanan yang termasuk dan biaya tambahan kepada rumah sakit.',
      'Jumlah kecil tidak termasuk “' + service + '”. Tanya pihak hospital tentang perkhidmatan yang termasuk dan caj tambahan.')
    if (lang === 'zh' || lang === 'en') {
      const zh = lang === 'zh'
      if (missing.length === 1 && /照射|放疗|irradiation|radiation delivery|IMRT/i.test(service))
        return excluded + (zh
          ? '比较放疗费用时，请按同样的照射次数询价，再核对影像引导是否另收费。'
          : 'Compare the same number of radiation sessions and ask whether image guidance costs extra.')
      if (missing.length === 1 && /细胞制剂|制备质控|cell product|manufacturing/i.test(service))
        return excluded + (zh
          ? '可以请接诊中心确认适用产品的一人份自费价，以及制备和质控是否已包含在内。'
          : 'Ask the centre for the self-pay price of one dose and whether it includes manufacturing and quality checks.')
      if (missing.length === 1 && /用药|药物|化疗|给药|medication|drug|chemotherapy/i.test(service))
        return excluded + (zh
          ? '确定用药方案后，可以请国内医院按相同药名、剂量和周期数核对药费与给药费。'
          : 'Once a regimen is proposed, ask a hospital in China about both drug and administration costs for the same dose and number of cycles.')
      return excluded + (zh
        ? '我们可以帮你向接诊医院核对哪些服务已包含在报价里、哪些还需另付。'
        : 'We can ask the hospital in China which services the quote covers and which you would pay for separately.')
    }
    return excluded
  }
  if (b.medical.length > 1 && main) {
    return tx('对照其他报价时，先看是否含“'+main+'”，再逐项核对其余费用。',
      'Check whether each estimate includes “'+main+'” before comparing the remaining items.',
      'Confira se cada estimativa inclui “'+main+'” antes de comparar os demais itens.',
      'Periksa apakah “'+main+'” sudah termasuk sebelum membandingkan biaya lain.',
      'Semak sama ada “'+main+'” disertakan sebelum membandingkan kos lain.')
  }
  return tx('请各家按“'+b.standard+'”列明包含项目，问清复诊是否另收。', 'Request an itemised estimate for “'+b.standard+'” and ask whether follow-up is extra.',
    'Peça os itens incluídos em “'+b.standard+'” e pergunte se o retorno é cobrado à parte.',
    'Minta rincian “'+b.standard+'” dan tanyakan apakah kontrol dikenakan biaya terpisah.',
    'Minta pecahan harga “'+b.standard+'” dan semak sama ada susulan dicaj berasingan.')
}

const absentAlternative=/^(?:[\s—–.-]*|不适用|无(?:备选(?:方案)?)?|暂无(?:备选方案)?|没有其他方案|未提供|待定|待核实|另计|N\/?A|not applicable|none|no (?:other |second )?(?:alternative|option|plan)|não se aplica|não aplicável|sem alternativa|tidak berlaku|tiada alternatif|tidak ada alternatif|tidak berkenaan)[。.! ]*$/iu

// Earlier drafts sometimes filled a compulsory second slot with an action
// to take after diagnosis. A named test or procedure at a later stage stays.
const deferredChoice = /^(?:(?:检查(?:确认问题)?|评估|明确诊断|确诊|复核资料)后(?:再)?(?:决?定|谈|估算|确定|讨论)(?:后续)?(?:治疗预算|治疗方案|修复方式|具体路径|具体方案|费用)|(?:decide (?:on )?|discuss |estimate )(?:the )?(?:treatment(?: (?:plan|costs?|budget))?|next steps?) after (?:the )?(?:tests?|diagnosis|assessment|evaluation))[。.! ]*$/iu

// A visit-vs-treatment sentence cannot explain two treatment choices.
// Drop only that obsolete sentence. Both named options, their clinical
// descriptions, prices and any separate institution example remain intact.
export function alignPlanExplanation(b:Budget) {
  if(!b.planComparison || !b.standard || !b.alternative || !Array.isArray(b.medical))return
  if(b.singlePlan && deferredChoice.test(b.alternative?.trim() || '')) {
    b.planComparison=b.planComparison
      .replace(/^本报告只评估听第二意见和核对资料/,'本次只包括资料复核和第二诊疗意见')
      .replace(/^本次只有([^；。]+)一种；备选治疗路径要等检查结果出来后才能成立/,'可以先完成$1，再根据检查结果与医生讨论是否需要治疗')
    return
  }
  const stage=visitStage(b)
  const aftercare=/治疗(?:与|及|加)复查|treatment (?:with|and) follow[- ]?up/i.test(b.alternative)
  const hasAssessment=stage==='consultation' || stage==='planning' ||
    (clinicalReview(b.alternative) && !aftercare) || planningService.test(b.alternative)
  if(!hasAssessment && !b.singlePlan) {
    const summary=b.planComparison.replace(
      /^(?:仅?评估(?:只|仅)[^。！？]{1,145}?[，；、](?:完整|完成|接受|实际|做完|预算|而|评估加)?(?:治疗|手术|疗程|住院|植入|修复|置换|切除)[^。！？]{0,155}(?:。|$)|(?:the key difference is that the )?(?:evaluation|assessment)[ -]only\b[^.!?]{1,170}?[,;]\s+(?:while |whereas |but )?(?:the )?(?:(?:full|completed)[- ])?(?:treatment|surgery|procedure)\b[^.!?]{0,175}(?:\.|$))\s*/iu,
      statement=>/[¥￥$]|(?:\d|[几数百千])\s*(?:[万千百]?元|美元)|\b(?:RMB|CNY|USD)\b/i.test(statement) ? statement : ''
    )
    if(!summary)delete b.planComparison
    else b.planComparison=summary
  }
  if(b.planComparison)b.planComparison=b.planComparison
    .replace(/^仅评估只/,'评估阶段只')
    .replace(/^同一服务范围下，仅评估不含/,'仅做评估时不含')
}

export function alternativeQuestion(b: Budget, lang: PatientLanguage) {
  const tx = patientCopy(lang)
  const label = b.alternative.trim().replace(/^(?:备选(?:方案)?(?:为|是|[：:])|(?:alternative|alternativa|alternatif)\s*[:：])\s*/i,'').replace(/[。.;；?!！？]+$/,'').trim()
  const appointment=clinicalReview(label) || consultationOption(label)
  if (appointment && /治疗前|术前|行前|pre[- ]?(?:treatment|operative|travel)|before (?:treatment|surgery)/i.test(label)) {
    if(lang==='zh')return '可以先问接诊医生，已有的检查结果哪些能用于评估，哪些检查需要到院后再做？'
    if(lang==='en')return 'Ask the team in China which results it can review before you travel and which tests would require a visit.'
  }
  if (appointment && !['consultation','planning'].includes(visitStage(b))) {
    if(lang==='zh')return '初诊时可以问医生，现有资料能否判断我适不适合这项治疗，哪些检查结果会改变选择和费用？'
    if(lang==='en')return 'At the initial consultation, ask which findings would change the proposed care and its cost.'
  }
  return tx('可以直接问医生，在什么情况下我才需要考虑“'+label+'”？',
    'Ask your specialist, “What findings would make '+label+' worth considering in my case?”',
    'Pergunte ao especialista em que circunstâncias valeria a pena considerar “'+label+'” no seu caso.',
    'Tanyakan kepada dokter kapan “'+label+'” perlu dipertimbangkan untuk Anda.',
    'Tanya doktor bila anda patut mempertimbangkan “'+label+'” untuk keadaan anda.')
}

// A fee comparison, a real access difference and a question about this
// decision can be assembled without asking a writer to invent a market.
// Only use the published access example for its own clinic. The separate
// price projection runs after the currency and scope checks as usual.
export function comparisonFromPlan(a:ReportContent,lang:'zh'|'en'){
  const {budget:b,world:w}=a
  const home=w.routes[0]
  if(!home || home.currency!=='CNY' || !same(home.method,b.standard) ||
     !b.standard || !b.planComparison || b.singlePlan || !b.alternative ||
     same(b.standard,b.alternative) || b.screeningOffers || a.pricing?.consultationPair ||
     !b.medical.length || !total(b.medical))return
  for(const row of w.routes.slice(2)){
    const id=guideFor(row)
    if(!id || !publishedGuides([id]).length)continue
    const peer=describeMarket(id,lang)
    const visit=['consultation','planning'].includes(visitStage(b))
    const here=lang==='zh'
      ? visit?'来华前，可以请我们联系专科，核对现有资料能否沿用、面诊和看结果能否安排在同一趟。'
        :'来华前，可以请我们向接诊团队核对治疗条件、需要到院的次数和自费项目。'
      : visit?'Before travelling to China, ask us to check which results the clinic can use and whether you can get an opinion in one visit.'
        :'Before travelling to China, ask us to check treatment requirements, visits and self-pay items with the specialist team.'
    const access=lang==='zh' ? here+'以'+row.country+'的'+peer.site+'为例，'+peer.arrangement
      : here+' At '+peer.site+' in '+(/^(United States|United Kingdom)$/i.test(row.country)?'the ':'')+row.country+', '+
        peer.arrangement[0].toLowerCase()+peer.arrangement.slice(1)
    return [priceText(b,lang),access,alternativeQuestion(b,lang)]
  }
}

// Every cell has its own purpose. For historical descriptions with no
// defensible assertion, use a decision point about the named service. Do not
// paste the same error message into every column or infer a booking.
export function alignComparison(report: GeneratedReport, lang: PatientLanguage) {
  const a=report.aning
  const {world:w,budget:b}=a
  const rows=w.routes
  if(!rows?.length || triageOnly(b)) return
  // Keep the source channel during this pass. Rephrasing the primary technique
  // must not make a duplicate private fee look like a different clinic.
  const sourceTech=rows.map(r=>r.tech || '')
  const tx=patientCopy(lang)
  const stage=visitStage(b)
  if(b.planComparison && impliesSingleTrip(b.planComparison)){
    if(!immediateLoad.test([b.standard,b.alternative].join(' ')))
      b.planComparison=phaseCopy(stage,lang).decision
    else b.planComparison=tx('比较两种安排时，要分清何时能用临时牙、何时装最终修复体。即刻负重也可能需要分次到院。',
      'Compare the timing of temporary and final teeth. Immediate loading may still involve more than one visit.',
      'Compare os prazos dos dentes provisórios e definitivos. Mesmo com carga imediata, pode ser preciso voltar.',
      'Bandingkan waktu pemasangan gigi sementara dan permanen. Pembebanan segera pun bisa memerlukan beberapa kunjungan.',
      'Bandingkan masa pemasangan gigi sementara dan kekal. Pembebanan segera juga mungkin memerlukan beberapa lawatan.')
  }
  const review = stage==='consultation' || stage==='planning'
  const phase = phaseCopy(stage,lang)
  // An empty option in an archived two-column form is not a second service.
  // A named service without a comparable price is still a real option.
  const conditionalTests=review&&/^(?:按需(?:补充|进一步|补做)?检查|必要时补查|additional (?:tests|testing) if needed)$/i.test(b.alternative?.trim()||'')
  // A free pre-travel assessment or a later clinical decision explains
  // the one billed course. It is not a second treatment to compare.
  const basis=a.pricing?.budgetBasis
  const oneOrder=hasCourseReceipt(b,a.pricing,lang)||
    !!(b.singlePlan&&basis?.basis==='tariff'&&basis.digest&&orderKind(basis.source))
  b.singlePlan=!b.alternativeCny && !rows[1]?.local && !rows[1]?.usd &&
    (oneOrder || conditionalTests || absentAlternative.test(b.alternative?.trim() || '') || deferredChoice.test(b.alternative?.trim() || ''))
  if (!b.singlePlan && !b.alternativeCny && /^(?:按需|另计|见上|视情况|按需安排|as needed|se necessário|jika perlu|bila perlu)[.。]?$/i.test(b.alternativeNote || '')) {
    b.alternativeNote=tx('如果医生建议另约，请先确认本次收费是否包含这次服务。',
      'If another appointment is suggested, check whether the current fee covers that visit.',
      'Se for indicada outra consulta, confira se está incluída no preço atual.',
      'Jika dokter menyarankan kunjungan lagi, periksa apakah biayanya sudah termasuk.',
      'Jika doktor mencadangkan lawatan lagi, semak sama ada cajnya sudah termasuk.')
  }
  const sep=tx('、',', ',', ',', ',', ')
  const options = b.medical.map(row=>row.item).join(sep)
  const quote=tx('请按相同的就诊内容列明所含项目。','Request an itemised estimate for the same visit.','Peça os itens cobertos para a mesma consulta.','Minta rincian untuk layanan yang sama.','Minta pecahan bagi lawatan yang sama.')
  const clinic=tx('问清是否包括现有资料复核和书面意见。','Ask whether records review and a written opinion are included.','Confirme se inclui análise dos documentos e parecer por escrito.','Tanyakan apakah tinjauan rekam medis dan pendapat tertulis termasuk.','Tanya sama ada semakan rekod dan pendapat bertulis disertakan.')
  const first = b.firstVisit && /\d/.test(b.firstVisit) ? b.firstVisit : ''
  const book = a.pricing?.references?.some(r=>r.id==='oncologyArrival' && r.planningDays)
    ? tx('如已在行前完成资料预审和远程会诊','If records review and video consultation were completed before travel','Com análise e videoconsulta prévias','Setelah peninjauan dan konsultasi video sebelum berangkat','Selepas semakan dan konsultasi video sebelum perjalanan')
    : tx('如已提前预约','If booked before travel','Com agendamento prévio','Dengan janji sebelumnya','Dengan temu janji awal')
  const arrival = first ? book+' · '+first : ''
  const delay=tx('先确认初诊日期，再问最早可以开始治疗的时间。','Check the visit date and the earliest treatment start separately.','Confirme a data da consulta e a primeira data possível de tratamento separadamente.','Pastikan tanggal konsultasi dan waktu mulai pengobatan secara terpisah.','Sahkan tarikh konsultasi dan permulaan rawatan secara berasingan.')
  const waiting = tx('问清是否要另约检查和结果解读。','Ask if tests and a results review require separate appointments.','Pergunte se os exames e o retorno exigem agendamentos separados.','Tanyakan apakah tes dan pembahasan hasil perlu jadwal terpisah.','Tanya sama ada ujian dan semakan keputusan perlu dijadualkan berasingan.')
  const verify = tx('如考虑这一方案，请索取分项清单和适用条件。','Ask for the eligibility criteria and an itemised estimate for this option.','Peça os critérios de indicação e uma estimativa detalhada desta opção.','Minta kriteria kelayakan dan rincian perkiraan untuk pilihan ini.','Minta syarat kelayakan dan pecahan anggaran bagi pilihan ini.')
  const follow = tx('确认哪些复查可在当地完成。','Check which follow-up tests can be done at home.','Confirme quais exames de acompanhamento pode fazer na sua cidade.','Pastikan pemeriksaan lanjutan yang bisa dilakukan di daerah Anda.','Semak pemeriksaan susulan yang boleh dibuat di tempat anda.')
  const degree = tx('只比较初诊和检查，治疗另计。','Compare only the visit and tests. Treatment is separate.','Compare apenas consulta e exames. O tratamento é cobrado à parte.','Bandingkan konsultasi dan tes saja. Pengobatan dihitung terpisah.','Bandingkan konsultasi dan ujian sahaja. Rawatan dikira berasingan.')
  const plan = tx('只比较评估与计划，治疗另计。','Compare assessment and planning separately from treatment.','Compare avaliação e planejamento separadamente do tratamento.','Bandingkan evaluasi dan perencanaan terpisah dari pengobatan.','Bandingkan penilaian dan perancangan secara berasingan daripada rawatan.')
  const rate = tx('表内金额按自费估算，比较时请核对所含项目和另收费项目。','These are self-pay estimates. Compare what is included and which services cost extra.','São estimativas de pagamento particular. Compare o que está incluído e o que é cobrado à parte.','Angka ini adalah perkiraan biaya mandiri. Bandingkan cakupan dan biaya tambahan.','Angka ini ialah anggaran bayaran sendiri. Bandingkan perkara yang termasuk dan caj tambahan.')
  const fork=tx('若改选这一方案，问清哪一步需要重新评估。','Ask which step must be reassessed if you switch to this option.','Pergunte o que precisará ser reavaliado se mudar para esta opção.','Tanyakan tahap yang perlu dievaluasi ulang jika beralih ke pilihan ini.','Tanya langkah yang perlu dinilai semula jika anda memilih cara ini.')
  for(const [i,r] of rows.entries()) {
    r.days=null
    r.scores=[null,null,null,null,null]
    r.priceComparable=false
    const home=i<2 && /^(?:中国|china|tiongkok|cina|🇨🇳)/i.test(r.country)
    const alt=i%2===1 && rows[i-1]?.country===r.country
    const selected=(alt ? b.alternative : b.standard) || r.method
    if(!selected)continue
    if(!home&&r.method===selected&&!alt&&!r.local&&!r.usd)
      r.method=outsideService(selected,false,false,lang)
    const altVisit = alt && (clinicalReview(selected) || consultationOption(selected) || (!!b.alternativeNote &&
      /仅(?:作|含|限|评估)|不含(?:手术|治疗)|仅做评估|assessment only|consultation only|excludes treatment|apenas (?:avaliação|consulta)|hanya (?:evaluasi|penilaian|konsultasi)/i.test(b.alternativeNote)))
    const domesticVisit=alt ? altVisit || review && !intervention.test(selected) && treatmentStage(selected)==='treatment' : review
    const comparable=!home && !alt && !!singleService(b,r)
    const primary = rows[i-1]
    const twin = alt && same(r.method,primary.method)
    const mismatch = contradictoryRoute(r.method || '',r.tech || '')
    // Each country can have a genuinely different second option. Treat
    // a row as an appointment only if its own method is an appointment.
    const appointment=domesticVisit && !b.screeningOffers && (a.pricing?.consultationPair ||
      (evaluationOnly(r.method||'') && !interventionAtVisit(r.method) &&
       !/(?:biopsi|biops[yia]|活检|resection|lob[eo]ctom|[+]\s*(?:MDT|ASCT)|radioterap|radio(?:cirurg|surgery)|ressecç|kraniotom)/iu.test(r.method)))
    const crossedStage=!!appointment && (interventionAtVisit(r.tech) ||
      (!!a.pricing?.consultationPair && !singleVisitDescription(r.tech)))
    const changed = !r.tech || placeholder.test(r.tech.trim()) || mismatch || crossedStage
    if(home && crossedStage)r.tech=r.experience=r.outcome=r.wait=''
    const kind = forLabel(r.method || '',b)
    if(home && alt && !same(r.method,selected) && !r.local) r.method=selected
    const openTreatment=alt && review && !b.alternativeCny &&
      /^(?:确诊后治疗|待定治疗|治疗另估|后续治疗|treatment after diagnosis|treatment to be decided|tratamento após confirmação|rawatan selepas diagnosis|pengobatan setelah diagnosis)(?:情景|方案|假设|场景| scenario)?[。.]?$/iu.test(selected)
    // If the only complete price is for an earlier assessment, an old
    // alternative treatment is not a price for that assessment. Keep any
    // matching visit quote and the destination's documented intake route.
    const otherEpisode = alt && b.alternativeBasis === 'independent' && !!b.alternativeCny &&
      b.medical.some(row=>!row.cny) && clinicalReview(selected) &&
      !same(r.method,selected) && !r.visitQuote
    const disputed = !home && (changed || !r.method || openTreatment || otherEpisode ||
      (domesticVisit && !clinicalReview(r.method) && intervention.test(r.method)) ||
      (review && !alt && !clinicalReview(r.method) && postOp.test(r.tech)) ||
      (!domesticVisit && !clinicalReview(selected) && intervention.test(selected) && kind==='consultation' &&
        !same(r.method,selected) && !intervention.test(r.method)))
    if(disputed) {
      clearUnsupportedOffer(r)
      r.method=outsideService(selected,domesticVisit,alt,lang)
    } else if(twin && !home && premium.test(sourceTech[i]) && !premium.test(sourceTech[i-1])){
      r.method+=' · '+alternateChannel(r.tech,lang)
    } else if(twin && !home && !same(b.standard,b.alternative)){
      // An unsupported duplicate is not a second quote for a different service.
      clearUnsupportedOffer(r)
      r.method=outsideService(selected,domesticVisit,alt,lang)
    }
    const [service,booking]=countryQuestions(r.currency, lang)
    // A local comparison can be a consultation/referral even when the
    // corresponding China column is treatment. Describe the row itself.
    const independent=!home && !same(r.method,selected)
    const assessmentOnly=independent && clinicalReview(r.method) &&
      !/疗程|(?:加|与|含|[+])(?:放疗|照射|治疗|手术|(?:同步)?(?:放化疗|化疗)|IMRT)|(?:plus|and) (?:the )?(?:procedure|treatment|surgery|infusion)/i.test(r.method)
    const visit=domesticVisit||assessmentOnly
    const chosenStage=visit ? ((stage==='planning' && !alt && !assessmentOnly || planningService.test(r.method)) ? 'planning' : 'consultation')
      : independent ? forLabel(r.method,b) : alt ? forLabel(selected,b) : stage
    const detail = phaseCopy(chosenStage,lang)
    const firstVisitForCourse=alt && visit && !review &&
      !/试验|新药|筛查|clinical trial|research|ensaio|penelitian|kajian klinikal/i.test(r.method)
    const indication=firstVisitForCourse ? b.disease+' '+b.standard : b.disease
    const facts=clinicalDetails(r.method,chosenStage,lang,indication)
    const lostTech=changed || unsuitable(r.tech,visit) || same(r.tech,r.method) ||
      same(r.tech,b.alternativeNote) || contradictoryRoute(r.method,r.tech) || billingText.test(r.tech) ||
      (facts && /中心少|常规可及|可及性|粒子线；|需严格评估|可及；|确诊后才|不适用|公开|用量较少|比常规|最常见|widely available|less widely|available at (?:few|selected)|more available|unavailable|more common|limited availability/i.test(r.tech)) ||
      deferred.test(r.tech) || impliesSingleTrip(r.tech) || resultPromise.test(r.tech) ||
      /技术门槛|门槛高|更精准|更精确|更安全|更有效|更先进|更稳定|更可靠|更有优势|more accurate|more precise|more effective|mais precis|mais eficaz|lebih (?:akurat|tepat|berkesan|efektif)/i.test(r.tech)
    const described=home && r.local && !b.screeningOffers && !a.pricing?.screeningExample &&
      !a.pricing?.consultationPair && !a.pricing?.visitExample && same(r.method,selected) &&
      (alt ? b.alternativeCny : total(b.medical))
    if(described){
      r.tech=budgetDescription(b,alt,visit,lang,facts)
      r.outcome=facts?.outcome || detail.outcome
      r.experience=alt?follow:service
      r.wait=''
    } else if(home && b.screeningOffers) {
      r.tech=(alt?b.alternativeDescription:b.standardDescription) || r.tech
    } else if(facts && lostTech) {
      r.tech=facts.tech
    } else if(home && !alt && same(r.method,b.standard) && visit && options) {
      if(lostTech || (test.test(r.tech) && excludesTest.test(b.standardNote || '') && !test.test(options)))r.tech=options
    } else if(home && alt && (lostTech || same(r.tech,primary.tech))) {
      const description=b.alternativeDescription || ''
      r.tech=description && !unsuitable(description,visit) && !billingText.test(description) &&
        !contradictoryRoute(r.method,description) && !impliesSingleTrip(description) && !same(description,r.method)
        ? description : facts?.tech || (visit ? clinic : verify)
    } else if(lostTech ||
      (home && !alt && test.test(r.tech) && excludesTest.test(b.standardNote || '') && !test.test(options))) {
      r.tech=home && !alt && options ? options : visit ? (alt ? clinic : quote) : alt ? verify : detail.rhythm
    }
    if(visit && !home && same(r.method,b.standard) && !test.test(options) &&
       test.test(r.tech) && !excludesTest.test(r.tech) && !question.test(r.tech)) {
      clearUnsupportedOffer(r)
      r.tech=clinic
    }
    if(!home && !alt) r.priceComparable=comparable && !!singleService(b,r)
    if(home && !alt) r.priceComparable=!!r.local && !!total(b.medical)
    if(home && !alt && arrival){
      r.wait=arrival+(visit ? '' : tx('见医生，治疗另排',' to see a specialist. Treatment is scheduled separately.',' para a consulta. O tratamento é agendado à parte.',' untuk konsultasi. Jadwal pengobatan terpisah.',' untuk konsultasi. Rawatan dijadualkan berasingan.'))
    }else if(unsuitable(r.wait,visit) || deferred.test(r.wait) || forcesTests(r.wait) || /先确认病理|先核实病理|to be confirmed|pending confirmation|aguarda confirmação|menunggu pengesahan/i.test(r.wait) ||
      !question.test(r.wait) || same(r.wait,r.tech) || (visit && /开治|治疗|手术|surgery|treatment|tratamento|rawatan|operasi/i.test(r.wait))) {
      r.wait=alt ? visit ? waiting : fork : home && !visit ? delay : booking
    }
    if((appointment && interventionAtVisit(r.outcome)) || unsuitable(r.outcome,visit) || same(r.outcome,r.tech) || same(r.outcome,r.wait) ||
       resultPromise.test(r.outcome) || deferred.test(r.outcome) || nonAnswer.test(r.outcome) || impliesSingleTrip(r.outcome) ||
       (facts && same(r.outcome,detail.outcome)) || (!question.test(r.outcome) && !visit)) {
      r.outcome=facts?.outcome || detail.outcome
    }
    if((appointment && interventionAtVisit(r.experience)) || deferred.test(r.experience) || unsuitable(r.experience,visit) || !question.test(r.experience) || same(r.experience,r.tech) || same(r.experience,r.wait)) r.experience=alt ? follow : service
    if (same(r.outcome,r.tech) || same(r.outcome,r.experience)) r.outcome=detail.outcome
    if (alt && same(r.outcome,primary?.outcome) && !same(r.method,primary.method))r.outcome=detail.decision
    if(chosenStage==='surgery' && (same(r.outcome,detail.outcome) ||
        /^(?:比较预期改善|compare expected improvement)/i.test(r.outcome))) {
      r.outcome=surgicalQuestion(r.method,indication,lang) || detail.outcome
    }
    const country=report.countries?.[i]
    if(country?.name===r.country){
      country.wait=r.wait
      country.prognosis=r.outcome
      country.service=r.experience
      country.tech=r.tech
    }
  }
  if(rows.length<2)return
  // An estimate never gives provenance to a national ranking.
  w.warning=rate
  w.waitSummary=review ? waiting : delay
  const original = w.interpretation || []
  const unique = new Set<string>()
  const visitBeforeTreatment=!review && (clinicalReview(b.alternative||'') || consultationOption(b.alternative||''))
  const points=[priceText(b,lang), stage==='planning'?plan:review && !clinicalReview(b.alternative||'')?degree:phase.outcome,
    !b.singlePlan && b.alternative && b.alternative.length<=150 && !same(b.standard,b.alternative) ? alternativeQuestion(b,lang) : phase.decision]
  w.interpretation=points.map((alternative,i)=>{
    const old=(original[i]||'').replace(/^\s*(?:[①②③]|[123][\.、)）])\s*/u,'').trim()
    const scope = scopeQuestion.test(old) && !firmClaim.test(old)
    const safe=old && !unsuitable(old,review) && !forcesTests(old) && !unique.has(old) && (question.test(old)||scope) &&
      !impliesSingleTrip(old) &&
      !unsupportedRanking.test(old) && !/先做|必须先|更适合来华|尤其适合|最多|明确保证|报价已|比价结论|缺少报价/.test(old) &&
      !/先补齐|先完成|你需要先|不适用|无备选|not applicable|não se aplica|tidak berlaku|tidak berkenaan/i.test(old) &&
      !/(?:比较而言|跨国|affordable|outperforms|wins|as good as|同院比价|费用差异小|可省|提前完成)/i.test(old) &&
      (scope || !/不含|已含|包含|收费范围|口径|含哪些/.test(old))
    const deferredConsultation=visitBeforeTreatment && i===2 &&
      /什么情况下.{0,12}才需要考虑|what findings would make .{0,160}worth considering/i.test(old)
    const onTopic = !deferredConsultation && (i!==0 || (scope && !b.medical.some(r=>!r.cny)))
    const point= onTopic && safe && !(review && implemented.test(old)) ? old : alternative
    unique.add(point)
    return point
  })
}
