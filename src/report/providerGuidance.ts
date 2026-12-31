import { careDirection, nonspecific } from './careDirection.js'
import { setCentreVolume } from './centreVolumes.js'
import { knowledgeFor } from './clinicalReferences.js'
import { forcesTests } from './guideReview.js'
import { evidencedProviders } from './pricing/providers.js'
import { patientCopy, phaseCopy, triageOnly, visitStage, type ReportContent, type PatientLanguage } from './patientContext.js'
import type { Evidence } from './pricing/catalog.js'
import type { GeneratedReport } from './types.js'

type Site = ReportContent['team']['hospitals'][number]
const unlisted = /^(?:[—–\s.-]*|(?:.*\s·\s)?待核实|待定|待确认|未列|未知|尚无|待查|N\/?A|TBD|Not specified|A confirmar|Belum disahkan|Belum dikonfirmasi|unknown|未提供|其他医院|资料|核实条件|按需|依据不足|样稿未单列)[。. ]*$/i
const dated = /\d+\s*(?:[-‑‒–—至~]\s*\d+\s*)?(?:天|周|个?月|分钟|小时|年收治|工作日|次|个?工作日|[-‑‒–— ]?(?:day|week)|month|hour|dia|semana|hari|minggu|bulan|jam|%|％)|[0-9,]{3,6}\+?\s*(?:例|人|台|patients|cases)/i
const unsubstantiated = /待核|未核实|^存疑$|待定|待确认|暂无|暂无法|尚未|未明确|未确认|未找到|未见|未能|待补|候选机构，|可及性不明|门诊另核|出诊另核|接诊另核|专业组另核|需另核|不代表已确认|尚无|未提供|样稿|公开线索|未单列|并非接诊承诺|(?:最高发|最高|最快|最强|最适|最早|最先|最[好优]的|顶尖|权威|首选|排名|第一名|积累最|国内领先|行业领先|经验最|全国最)|保证|保障|承诺|不收取|几乎不用|绿色通道|无需排队|可直接|能直接|先补充|必须先|强制|出具邀请|签证邀请|出具签证|官网专家|另列深圳|医生名录|[🔗⻓⻔]|样例|(?:not |no |isn't )(?:yet )?(?:verified|confirmed|established|guaranteed|specified|available|assured|documented)|unverified|unconfirmed|to be (?:verified|confirmed)|(?:not|no) (?:a )?(?:confirmed|guarantee)|separate shenzhen|belum (?:disahkan|dikonfirmasi|tersedia|terverifikasi)|pendente de confirmação|a confirmar|não (?:verificad|confirmad|disponível)|guarantee|leading|top[- ]ranked|world[- ]class|the best|terbaik|melhor do|http|www\.|@/iu
const placeholder = (s?: string) => !s || unlisted.test(s.trim()) || dated.test(s) || unsubstantiated.test(s) ||
  /资源丰富|能力强|实力较强|经验较多|经验丰富|丰富经验|诊疗规范|路径成熟|经验集中|快速复核|一次把|最大的价值|全跟着错|[⺀-⿿]|\d+道关|^(?:为什么推荐它|推荐理由)[：:]|高发区|最密集|保障|号源充足|[0-9]\s*个?工作日|not (?:yet )?confirm|not (?:yet )?establish/i.test(s)
const ask = /问|可否|确认|了解|是否|如需|能否|按需|需向|如何|可咨询|先核对|依病情|由医生|必要时|取决于|可讨论|请|(?:se |if |jika |check|when |ask|discuss|confirm|verify|whether|depends|clarify|find out|pergunt|verifique|depende|pastikan|tanya|semak|periksa|bergantung|bincang|diskusikan)/iu
const premature = /(?:先|需|须|应|必须)(?:在当地|行前|赴华前|自行)?(?:做|补齐|备齐|提供完整|完成|提交完整|确认分期|取得|准备齐全|带MRI)|只能先做|仅在资料齐全|全套病历|(?:need to|must) (?:first |provide|complete|submit)|required before travel|wajib|mesti (?:buat|jalani|melakukan)|deve realizar|obrigatório|必须提供|先提交资料再|先做完|pre[- ]?travel (?:requirement|tests)/i
const referral = /(?:(?:先[去到]|转诊到).{1,40}再[去到]|再转去|随后转到|then (?:go to|transfer to)|depois vá|kemudian ke )/i
const incidental = /(?:平台|项目)另列|另家医院|不同机构|专家介绍|Faculty includes|diretório|病种资料|关联医院|专科医生\s*[、，。·]|专科医生名录|a specialist[, .]|TBD|^医院名称|(?:^|[，。.\s])(?:专科医生|specialist)[，。.]/i
const promise = /有国际医疗服务|医院(?:会|可)安排|提供(?:英语|中文|口译|翻译)|有国际(?:部|医疗部)|直接预约|国际部可以|全程陪同|固定的多学科|will (?:accept|provide|arrange)|can book|interpreters available|dedicated interpreter|tradutor disponível|disediakan secara|penerjemah tersedia/i
const decision = /可询|适用于|可选|可先联系|^(?:先|建议|可)按|根据|更适合|适合|如果|问|看重|优先考虑|若|想|需要|关注|whether|if |consider|you |when |para (?:quem|você)|se |jika |apabila|bila |sesuai|anda |ingin |pilih/i
const genericProfile = /^(?:候选机构，科室与接诊条件需向院方核实。|候选机构[ ·]+|Candidate (?:hospital|centre|center)[, .]+)|([，。· ](?:未确认|出诊另核|接诊另核|请按实际)[^。]*[。]?$)/gi
const multipleClinics = /(?:[1-9一二三四五六七八九十]+家(?:医院|机构)|all (?:three|two) (?:hospitals|centers)|both hospitals|todas as instituições|kedua[- ]dua hospital)/i
const crossLink = /转诊|转介|对接|合作|直通|同一(?:集团|院区|机构)|同属|隶属于|referral (?:to|partnership)|transfer (?:to|from)|affiliated with|partnered with/i

const travelChain = /(?:先选|先去|先到|先找|先联系).{1,52}(?:再(?:去|选|找|到|到院|联系|比较)|转到)|(?:可|再|后)转(?:去|到|这里|[\u4e00-\u9fa5]{2,18}医院)|转院|再由.{1,12}医院|指定去|transfer to|move on to|then (?:see|visit|ask)|em seguida vá|kemudian pergi/i
const directsTest = /带齐|须先检查|第一步是把|(?:先|请|须|需|必须)(?:自行|在当地(?:或来华)?|提前)?(?:做|带|补|完成|查|拍|备齐|备好|上传|提交|拿到)|请提供|材料齐备|要带齐|术前必做|先按资料完整度|^(?:faça|realize|obtenha|envie|lakukan|jalani|buat|jalankan|dapatkan|sila buat|undergo|complete|obtain|have|get|submit|upload)\b|choose (?:only )?after|before you (?:can|may) (?:book|travel)/i
const improper = (text:string) => forcesTests(text) || premature.test(text) || referral.test(text) ||
  travelChain.test(text) || directsTest.test(text) || promise.test(text)
const emptyReason=/个案线索|据此推断|^重(?:视)?[^，。]{1,28}选此院|优势突出|全程管理规范|诊疗体系成熟|规范性强|强的专科|临床研究活跃|设备先进|就医条件好|高效便捷|体系完整|优势明显|积累丰富|pioneering|renowned|strong (?:track record|experience)|excellent care|de excelência|terkemuka/i
const siteGoal=/若|如果|看重|希望|适合|想|关注|更在意|需要|评估|比较|复核|第二意见|问清|决定|明确|治疗选择|保留|能否|是否|\b(?:you|if|for|whether|assess|evaluat\w*|compare|review|consider|se|quem|para|avaliar|jika|bila|sesuai|menilai|anda)\b/i

// Keep only a self-contained choice. Scheduling a test, obtaining a result
// and visiting several providers are not prerequisites for contacting one.
function providerChoice(value:string) {
  // Alternatives in the same sentence do not imply a referral relationship.
  if(value && /(?:若|如果|如想|看重).{1,52}[；。](?:若|如果|如想|看重)/.test(value))
    value=value.replace(/可转(?=[\u4e00-\u9fa5]{2,18}医院)/g,'可咨询')
  const safe=(s:string)=>!placeholder(s) && !improper(s) && !multipleClinics.test(s) && !emptyReason.test(s) &&
    !/尚无|有待|入选|最合适|再选院|先交|只能先|必须到|资料齐全|齐备|先提供|approval is required|complete records|full records before|^资料$|^按需$|unexplained symptoms|perubatan am|pemeriksaan umum|未[经获].{0,8}证实|(?:北京|广州|上海)(?:的)?(?:粒子|质子|重离子)适用性|(?:(?:以|有)速度|最早|尽快完成|可转)|以.{1,25}经验为先/i.test(s)
  if(safe(value))return value
  const part = value?.split(/[；;。]+|(?<=\.)\s+/).map(s=>s.trim()).find(s=>
    safe(s) && /^(?:你可以|你先按|若|如果|按|重视|希望|优先看|需要|if you |choose (?:a|by) |se você |jika (?:anda|ingin) )/i.test(s) &&
    /选|评估|看重|咨询|医院|专科|医院|联系|hospital|centre|center|specialist|clinic|klinik|rumah sakit/i.test(s) &&
    !/这里|这家|前者|后者|该院|再选|另选|另一|there|latter|former/i.test(s))
  return part && !/[。.!?！？]$/.test(part) ? part+(/[\u4e00-\u9fa5]/.test(part)?'。':'.') : part
}

// Some archived rows have only a city. Ask for the same reviewed site's
// guide the report will use. This read must not change the stored report.
export function prepareSiteLookup(raw:unknown,locale:string) {
  const a=(raw as GeneratedReport|undefined)?.aning
  if(locale!=='zh' || !a?.budget?.standard || !Array.isArray(a.team?.hospitals) ||
      !a.team.hospitals.some(h=>h && unlisted.test(h.name||'')))return raw
  const team={...a.team,hospitals:a.team.hospitals.map(h=>({...h}))}
  const aning={...a,team}
  for(const h of team.hospitals)profileForMissing(h,aning,locale)
  return {aning}
}

function profileForMissing(h:Site,a:ReportContent,lang:PatientLanguage) {
  if(!unlisted.test(h.name || ''))return
  const site=h.city?.replace(/市$/,'').trim()
  if(!site || lang!=='zh')return
  // Only a reviewed provider for this city and specialty may fill an
  // unassigned entry. Do not borrow another hospital's reason or quotation.
  const subject=[a.budget.disease,a.budget.standard].join(' ')
  const candidates=/鼻咽癌/.test(subject)
    ? knowledgeFor('鼻咽癌').centres ?? []
    : a.pricing ? evidencedProviders(a.pricing) : []
  const positions=candidates.filter(entry=>entry.city===site)
  if(positions.length!==1 || a.team.hospitals.some(current=>current.name===positions[0].name))return
  const {name,city,service}=positions[0]
  Object.assign(h,{name,city,profile:service,level:'专科就诊方向',tech:'',mdt:'',international:'',fit:'',reason:'',
    wait:'',volume:'',serviceLabel:'',highlight:'',choiceSummary:'',contacts:[]})
}

// Timings are questions anchored to this service. An institution's position
// in the list does not determine its capabilities, availability or role.
function providerQuestion(hint:string,lang:PatientLanguage,decision:string) {
  const tx=patientCopy(lang)
  if(/第二意[见見]|二次意见|复核|再确认|second opinion|another opinion|second review|segunda opinião|pendapat kedua|pandangan kedua/i.test(hint))return {
    goal:tx('复核已有意见','Second opinion','Segunda opinião','Pendapat kedua','Pandangan kedua'),
    wait:tx('确认复核安排与面诊日期','Check review and visit dates','Confira as datas da revisão e da consulta','Tanyakan tanggal tinjauan dan konsultasi','Semak tarikh semakan dan konsultasi'),
    fit:tx('如果已有初步方案，希望了解还有哪些不同选择。','You have a proposed plan and want to explore alternatives.','Você já tem uma proposta e deseja avaliar outras opções.','Anda sudah memiliki rencana awal dan ingin menilai pilihan lain.','Anda ada cadangan awal dan ingin menilai pilihan lain.'),
    question:tx('可请医生说明哪些检查结果会改变原先的建议。','Ask which findings could change the original recommendation.','Pergunte que achados poderiam mudar a recomendação inicial.','Tanyakan temuan apa yang bisa mengubah saran awal.','Tanya hasil pemeriksaan yang boleh mengubah cadangan awal.'),
  }
  if(/放疗|放射治疗|质子|重离子|radi[oó]therap|radioterap|terapi (?:proton|radiasi)|pr[oó]ton|carbon ion/i.test(hint))return {
    goal:tx('放疗适用性评估','Suitability for radiation therapy','Indicação de radioterapia','Kelayakan radioterapi','Kesesuaian radioterapi'),
    wait:tx('分开问清评估时间与可能的开治日期','Ask about review and potential start dates separately','Diferencie a consulta da possível data de início','Tanyakan jadwal evaluasi dan kemungkinan tanggal mulai secara terpisah','Tanya tarikh penilaian dan kemungkinan tarikh mula secara berasingan'),
    fit:tx('希望了解放疗是否适用，以及与其他选择相比有哪些取舍。','You want to know if radiation is suitable and how it compares with other options.','Você quer saber se há indicação de radioterapia e o que muda em relação às alternativas.','Anda ingin memahami kelayakan radioterapi dan perbedaannya dengan pilihan lain.','Anda mahu memahami kesesuaian radioterapi berbanding pilihan lain.'),
    question:tx('可问照射范围、预期获益与对周围组织的影响如何权衡。','Ask about the target area, expected benefit and risks to nearby tissues.','Pergunte sobre a área a tratar, o benefício esperado e os riscos para tecidos próximos.','Tanyakan area penyinaran, manfaat yang diharapkan, dan risiko bagi jaringan sekitar.','Tanya kawasan sasaran, manfaat yang dijangka dan risiko kepada tisu berdekatan.'),
  }
  if(/病理|分期|影像|活检|pathology|staging|biops|imaging|patologi|stadium|estadiamento|biópsia|pengimejan|pencitraan/i.test(hint))return {
    goal:tx('明确检查结论','Review of findings','Interpretação dos exames','Peninjauan hasil','Semakan keputusan'),
    wait:tx('问清初诊与解读结果能否同一趟完成','Check if the visit and results fit in one trip','Veja se a consulta e os resultados cabem na mesma viagem','Tanyakan apakah konsultasi dan penjelasan hasil bisa dalam satu perjalanan','Tanya jika konsultasi dan penerangan keputusan boleh dalam satu lawatan'),
    fit:tx('想先弄清目前的检查能说明什么，再决定是否继续检查。','You want to understand the findings before deciding on further tests.','Você quer entender os resultados antes de decidir se precisa de outros exames.','Anda ingin memahami hasil sebelum memutuskan pemeriksaan lanjutan.','Anda mahu memahami keputusan sebelum menentukan ujian seterusnya.'),
    question:tx('已有报告如能直接用于判断，就可以把面诊重点放在仍会影响选择的问题上。','Ask which results can be used as they are and which open questions could change the plan.','Pergunte quais exames podem ser aproveitados e que dúvidas ainda poderiam mudar o plano.','Tanyakan hasil mana yang bisa digunakan dan hal apa yang masih bisa mengubah rencana.','Tanya keputusan mana yang boleh digunakan dan perkara yang masih boleh mengubah pelan.'),
  }
  return {
    goal:tx('评估下一步','Planning the next step','Planejar a próxima etapa','Merencanakan langkah berikutnya','Rancang langkah seterusnya'),
    wait:tx('确认初诊日期和取得意见的时间','Check the visit date and when to expect an opinion','Confirme a data da consulta e o prazo do parecer','Tanyakan jadwal konsultasi dan kapan saran dokter tersedia','Tanya tarikh lawatan dan masa untuk menerima pendapat doktor'),
    fit:tx('想先听取专科意见，再决定下一步。','You want a specialist opinion before deciding what to do next.','Você quer ouvir um especialista antes de decidir o próximo passo.','Anda ingin mendapat saran dokter spesialis sebelum menentukan langkah berikutnya.','Anda ingin pendapat pakar sebelum menentukan langkah seterusnya.'),
    question:decision,
  }
}


export function alignProviders(report:GeneratedReport, lang:PatientLanguage, current?:Evidence['volumes']) {
  const a=report.aning
  const {team:t,budget:b}=a
  if(!t?.hospitals?.length || triageOnly(b))return
  const source=current ?? a.pricing?.volumes ?? []
  const matched: NonNullable<Evidence['volumes']>=[]
  const tx=patientCopy(lang)
  const topic=[b.disease,b.standard].join(' ')
  const direction=careDirection(b,lang)
  const stage=visitStage(b)
  const review=stage==='consultation'||stage==='planning'
  const phase=phaseCopy(stage,lang)
  const choice=tx('按就诊目的选一家先联系。问清哪位医生看你的资料、初诊能回答什么，再确认日期和自费项目。',
    'Contact one centre that fits your main question. Ask who can review your case, what the first visit can establish and which fees apply.',
    'Comece por um centro que atenda à sua dúvida. Pergunte quem pode avaliar o caso, o que a consulta pode esclarecer e quais os custos.',
    'Hubungi satu pusat sesuai kebutuhan Anda. Tanyakan siapa yang dapat meninjau kasus, apa yang dapat dijawab saat konsultasi, dan biayanya.',
    'Hubungi satu pusat mengikut keperluan anda. Tanya siapa yang boleh menilai kes, apa yang dapat dijawab pada lawatan pertama dan cajnya.')
  const askFor=tx('预约时可说明想咨询','When booking, ask for advice about ','Ao agendar, peça orientação sobre ','Saat membuat janji, tanyakan tentang ','Semasa membuat temu janji, tanyakan tentang ')
  const consult=tx('专科咨询','Specialist consultation','Consulta com especialista','Konsultasi spesialis','Konsultasi pakar')
  const intake=tx('预约前问清境外病历如何提交，是否需要翻译，口译怎样预约和收费。','Ask how to send records from abroad, whether translations are needed and how to book and pay for interpreting.',
    'Pergunte como enviar laudos do exterior, se precisam de tradução e como reservar e pagar a interpretação.',
    'Tanyakan cara mengirim rekam medis dari luar negeri, apakah perlu diterjemahkan, serta cara memesan dan membayar juru bahasa.',
    'Tanya cara menghantar rekod dari luar negara, sama ada terjemahan diperlukan dan cara menempah serta membayar jurubahasa.')
  const team=tx('如果几种方案各有取舍，可问哪些科室需要一起讨论，以及能否先听一位专科医生的意见。',
    'If the options involve different trade-offs, ask which teams should discuss them and whether one specialist can answer your question first.',
    'Se houver opções diferentes, pergunte quais especialidades devem participar e se um especialista pode esclarecer a dúvida inicial.',
    'Jika ada beberapa pilihan, tanyakan bidang apa yang perlu dilibatkan dan apakah satu spesialis bisa menjawab pertanyaan awal.',
    'Jika terdapat beberapa pilihan, tanya bidang yang perlu terlibat dan sama ada seorang pakar boleh menjawab soalan awal.')
  // Shared text cannot establish a difference between institutions.
  const seen = new Set<string>()
  const repeat = (h:Site,key:'reason'|'fit'|'choiceSummary') => seen.has(key+h[key]?.trim())

  for(const h of t.hospitals){
    const formerlyMissing=unlisted.test(h.name || '')
    profileForMissing(h,a,lang)
    const participation=setCentreVolume(h,topic,source,lang)
    if(participation && !matched.some(r=>r.id===participation.id))matched.push(participation)
    const changeDirection=!!direction && (formerlyMissing ||
      nonspecific.test([h.profile,h.doctors?.[0]?.department,h.serviceLabel].join(' ')) ||
      /unexplained|gejala belum jelas|症状初评|原因不明|keletihan|fatigue/i.test(h.fit || '') ||
      (['id','pt','ms'].includes(lang) && /Neuro-oncology|glioma resection|medical oncology|spine surgery|general practice/i.test(h.doctors?.[0]?.department||'')))
    const foreignDepartment = (v:string)=>lang!=='en' &&
      /\b(?:[a-z]+ology|surgeons?|clinical|medical|disorders|outpatient|specialists?|joint replacement|general practice|orthopaedic[s]?|assessment|surgery|radiation)\b/i.test(v)
    const focus=direction || (h.doctors?.[0]?.department && !placeholder(h.doctors[0].department) && !foreignDepartment(h.doctors[0].department)
      ? h.doctors[0].department : consult)
    // No personal data from a directory is transferred to another clinic.
    // In the free preview keep just the relevant area of care.
    for(const doc of h.doctors??[]) {
      if(changeDirection || placeholder(doc.department) || foreignDepartment(doc.department) || /名录|directory|listagem|direktori/i.test(doc.department)) doc.department=focus
    }
    const name=h.name||h.city
    const city=h.city?.replace(/^广东\s*·\s*/,'')
    const known=lang==='zh' && /鼻咽癌/.test(topic) && knowledgeFor('鼻咽癌').centres?.find(
      site=>site.name===name && site.city===city?.replace(/市$/,''))
    const department=known ? known.service : focus
    const hint = known ? known.service : [name,b.standard].join(' ')
    const reason = providerQuestion(hint,lang,phase.decision)
    const goal = reason.goal
    const where = (city && !unlisted.test(city) ? city : name)
    const localFit = tx('如果方便在'+where+'就诊，可以先了解这家医院能否解答你的主要问题。',
      'If '+where+' is convenient, check whether this clinic can address your main concern.',
      'Se '+where+' for uma opção viável, verifique se a equipe pode esclarecer sua principal dúvida.',
      'Jika Anda bisa datang ke '+where+', tanyakan apakah klinik ini dapat menjawab pertanyaan utama Anda.',
      'Jika anda boleh ke '+where+', tanya sama ada klinik ini boleh menjawab soalan utama anda.')
    const localReason=tx('可向'+name+'了解初诊后能拿到哪些书面意见，便于与当地医生讨论。',
      'Ask '+name+' what written advice you can take back to your local doctor.',
      'Pergunte a '+name+' que orientações por escrito pode levar ao médico local.',
      'Tanyakan kepada '+name+' catatan apa yang bisa dibagikan kepada dokter setempat.',
      'Tanya '+name+' nasihat bertulis yang boleh dikongsi dengan doktor tempatan.')
    const natural=known ? department : askFor+focus
    // The type of a specialist unit does not prove the hospital's class.
    // Keep the care direction until a matching registry entry is applied.
    // A posted visit has a specific booking department. Its identity must
    // survive both localization and re-opening even if the general disease
    // direction uses different words.
    if(!a.pricing?.consultationPair)h.level=focus||consult
    if(placeholder(h.serviceLabel) || promise.test(h.serviceLabel||'') || changeDirection ||
      /合作|已核|已确认|verified|partner|parceir|mitra|rakan kongsi|telah disahkan|yang disahkan|terverifikasi|verificad|report(ed|agem)|\d{4}年|国际部可/i.test(h.serviceLabel||''))delete h.serviceLabel
    if(placeholder(h.highlight) || changeDirection || improper(h.highlight||'') || crossLink.test(h.highlight||'') ||
      /持有|先做|再决定是否|国际医疗|首选|推荐度|最快|最短|首家|直接|优选|贴合度/.test(h.highlight||'')) h.highlight=goal
    if(h.highlight===h.level || h.highlight===h.serviceLabel)delete h.highlight
    if(h.serviceLabel===h.level || (h.serviceLabel && (h.serviceLabel.length>58 ||
       /to verify|disahkan|dikonfirmasi|a verificar|a confirmar|待确认|待询|另核|已核实|待核|未证实/i.test(h.serviceLabel))))delete h.serviceLabel
    h.wait=reason.wait
    // Keep concrete conditional charges when retiring an old pricing status.
    // The hospital card does not inherit a total from the general care plan.
    const pendingFee=/待询|待报价|待估|未公布.{0,5}价|暂无报价|需向院方询价|quote pending|price (?:on request|not listed)|pricing to be confirmed/i
    const separately=lang==='zh' ? h.fee?.match(/^[^。；\d]*(?:待询|待报价|暂无报价)[^。；\d]*[；。]([^；。￥¥$€£\d]{2,54})另(?:计|收费|收)[。 ]*$/)?.[1] :
      lang==='en' ? h.fee?.match(/^(?:quote pending|price on request|pricing to be confirmed)[.;] +([^.;$£€\d]{2,96}?) (?:(?:are|is) )?(?:charged separately|extra)[. ]*$/i)?.[1] : undefined
    if(separately) {
      h.fee=separately
      h.feeLabel=lang==='zh'?'可能另收费的项目':'Possible extra charges'
    } else if(pendingFee.test(h.fee) || placeholder(h.fee) || /^\s*[\d￥$]|[¥￥$€£]|(?:CNY|RMB|USD)\s*[\d,.]|[\d.,]+\s*(?:万|元)/iu.test(h.fee) ||
        /向院方索取|request an itemised/i.test(h.fee)){
      const item=b.medical.find(x=>!x.cny) ?? b.medical.filter(x=>x.cny).sort((x,y)=>y.cny![1]-x.cny![1])[0]
      h.fee=item?.item||b.standard
      h.feeLabel=tx('询价重点','Ask about','Item a confirmar','Biaya yang ditanyakan','Caj untuk ditanya')
    }
    h.profile=(h.profile||'').replace(genericProfile,'').trim()
    if(known)h.profile=department
    if(changeDirection || placeholder(h.profile) || incidental.test(h.profile) || promise.test(h.profile) || emptyReason.test(h.profile) ||
      /合作机构资料|需院方复核接诊条件|团队介绍|专家名单|名单含|(?:(?:dr|prof)\. )|doctor profiles|SinoUnited.{1,25}中心，血液科|治疗周期短|实际已|专家名|专科服务待|平台另列|同一院区/i.test(h.profile))h.profile=natural
    if(changeDirection || placeholder(h.tech) || /须核实|公开资料未列|需核实是否可接诊|service details (?:unavailable|not listed)/i.test(h.tech) || premature.test(h.tech) || promise.test(h.tech) ||
      crossLink.test(h.tech) || /疗效|精准度更高|独有|reported|回输到恢复|首例/.test(h.tech)){
      h.tech=review ? tx('带上已有资料，问清哪些结论可以直接采用、哪些需要补查。',
        'Bring what you have and ask which findings can be used and what else would help.',
        'Leve o que já tem e pergunte quais resultados podem ser aproveitados e o que falta esclarecer.',
        'Bawa hasil yang ada dan tanyakan apa yang dapat digunakan serta apa yang perlu dilengkapi.',
        'Bawa keputusan sedia ada dan tanya apa yang boleh digunakan serta apa yang perlu ditambah.') : phase.outcome
    }
    if(placeholder(h.mdt) || promise.test(h.mdt) || premature.test(h.mdt) || changeDirection ||
       (!ask.test(h.mdt) && /会诊|MDT|多学科|联合|multidisc|multidisiplin|reunião|team approach|team meeting/i.test(h.mdt)))h.mdt=team
    if(placeholder(h.international) || promise.test(h.international) || !ask.test(h.international) ||
      /partner|rakan kongsi|mitra|parceir|合作/i.test(h.international))h.international=intake
    if(placeholder(h.fit) || changeDirection || improper(h.fit) || emptyReason.test(h.fit) ||
      /快速|无需|先做|刚确诊、希望尽快|(?:首选|优先去)|先补|先查|资料齐(?:全|备)|only if you have/i.test(h.fit)) h.fit=reason.fit
    if(placeholder(h.reason) || changeDirection || improper(h.reason) || emptyReason.test(h.reason) ||
      /可同时安排|可以同时安排|can arrange.{0,45}(?:in one|at the same time)|先做|先补|首选|首推|优先去|直通|方案衔接|优先级|可直接|有待核|historical case|reported pathway|^直接对应.{0,64}诉求|verify (?:scope|access first)\b|^可行$/i.test(h.reason)) {
      h.reason=reason.question
    }
    const summary=h.choiceSummary || ''
    const useful = [h.highlight,repeat(h,'fit')?undefined:h.fit].find(line=>line && siteGoal.test(line) && !placeholder(line) &&
      !improper(line) && !crossLink.test(line) && !emptyReason.test(line) && line!==goal &&
      line!==reason.fit && line!==localFit && line.length<=(lang==='zh'?40:110))
    const choiceForSite = [name,useful||goal].join(' · ')
    if(placeholder(summary) || repeat(h,'choiceSummary') || changeDirection || multipleClinics.test(summary) ||
       (!decision.test(summary) && !/可咨询|可复核|方案|复诊|专科|重.{2,24}选/.test(summary)) ||
       crossLink.test(summary) || improper(summary) || emptyReason.test(summary) ||
       /先做|先补|速度快|直接|首选|再咨询|先找|先去|已核实|免转院|最快|只需一次|一次把|选.{1,10}[；;].{1,25}选/.test(summary)) {
      h.choiceSummary = choiceForSite
    }
    // Use only the receiving department's documented remit for condition-specific examples.
    if(known && known.guidance) {
      const {fit:purpose,question,goal:label}=known.guidance
      h.fit=purpose
      h.reason=question
      h.highlight=label
      if (h.choiceSummary===choiceForSite || /[→⻅]|尽快治|一次把|疗效|更快|一定|指定|[重质]子|免转/.test(summary)) h.choiceSummary=[h.name,label].join(' · ')
    }
    if (repeat(h,'fit')) h.fit=localFit
    if (repeat(h,'reason')) h.reason=localReason
    for (const key of ['reason','fit','choiceSummary'] as const) seen.add(key+h[key]?.trim())
  }
  if(a.pricing) a.pricing.volumes=matched
  t.selection=providerChoice(t.selection) || choice
}
