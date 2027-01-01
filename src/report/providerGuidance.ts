import { describeHospitalCost } from './hospitalCosts.js'
import { preservationVisit } from './dentalVisit.js'
import { paediatricRequest } from './pricing/serviceTopics.js'
import { careDirection, nonspecific } from './careDirection.js'
import { clinicalDetails, surgicalQuestion } from './clinicalDetails.js'
import { directoryClinics } from './pricing/teamEvidence.js'
import { clinicalSite } from './clinicalNames.js'
import { specialtySubject } from './clinicalIntent.js'
import { setCentreVolume } from './centreVolumes.js'
import { knowledgeFor } from './clinicalReferences.js'
import { forcesTests } from './guideReview.js'
import { evidencedProviders } from './pricing/providers.js'
import { patientCopy, pendingService, phaseCopy, triageOnly, visitStage, type ReportContent, type PatientLanguage } from './patientContext.js'
import type { Evidence } from './pricing/catalog.js'
import type { GeneratedReport } from './types.js'

type Site = ReportContent['team']['hospitals'][number]
const unlisted = /^(?:[—–\s.-]*|(?:.*\s·\s)?待核实|待定|待确认|未列|未知|尚无|待查|N\/?A|TBD|Not specified|A confirmar|Belum disahkan|Belum dikonfirmasi|unknown|未提供|其他医院|资料|核实条件|按需|依据不足|样稿未单列)[。. ]*$/i
const dated = /\d+\s*(?:[-‑‒–—至~]\s*\d+\s*)?(?:天|周|个?月|分钟|小时|年收治|工作日|次|个?工作日|[-‑‒–— ]?(?:day|week)|month|hour|dia|semana|hari|minggu|bulan|jam|%|％)|[0-9,]{3,6}\+?\s*(?:例|人|台|patients|cases)/i
const unsubstantiated = /(?:仍|尚)?[需须]核实|(?:专家|研究|个案)线索|(?:credentials?|eligibility|availability|quotes?|access) (?:and (?:fees|quotes?) )?(?:still )?(?:needs?|requires?) (?:to be )?(?:verification|confirmed|verified)|(?:research|expert) lead\b|待核|未核实|^存疑$|待定|待确认|暂无|暂无法|尚未|未明确|未确认|未找到|未见|未能|待补|候选机构，|可及性不明|门诊另核|出诊另核|接诊另核|专业组另核|需另核|不代表已确认|尚无|未提供|样稿|公开线索|未单列|并非接诊承诺|(?:最高发|最高|最快|最强|最适|最早|最先|最[好优]的|顶尖|权威|首选|排名|第一名|积累最|国内领先|行业领先|经验最|全国最)|保证|保障|承诺|不收取|几乎不用|绿色通道|无需排队|可直接|能直接|先补充|必须先|强制|出具邀请|签证邀请|出具签证|官网专家|另列深圳|医生名录|[🔗⻓⻔]|样例|(?:not |no |isn't )(?:yet )?(?:verified|confirmed|established|guaranteed|specified|available|assured|documented)|unverified|unconfirmed|to be (?:verified|confirmed)|(?:not|no) (?:a )?(?:confirmed|guarantee)|separate shenzhen|belum (?:disahkan|dikonfirmasi|tersedia|terverifikasi)|pendente de confirmação|a confirmar|não (?:verificad|confirmad|disponível)|guarantee|leading|top[- ]ranked|world[- ]class|the best|terbaik|melhor do|http|www\.|@/iu
// A source annotation, staff listing or single published case is not a
// service. Apply this to all card fields, including the optional badges
// and the selection summary that can otherwise restore an old label.
const reviewStatus = /(?:以|依)(?:院方|医院|机构|官网)(?:最终|实际|最新)?(?:核实|公布|复核|核对|确认|公示|发布|回复|评估)?为准|(?:证据|依据)(?:不足|弱|薄弱|较弱|有限)|(?:仅作|作为)备选核实|(?:价格|资质)未公布|\b(?:(?:weak|limited|insufficient) evidence|subject to (?:hospital |provider )?(?:verification|confirmation)|pending (?:hospital |provider )?(?:review|verification|confirmation))\b/iu
const caseListing = /(?:个案|案例)(?:参考|报道|经验|与|可|仅|不|[，。]|$)|(?:仅为|仅作|公开|外籍|了解).{0,16}(?:个案|案例)|\b(?:case report|anecdotal evidence) only\b/iu
const staffListing = /(?:副?主任医师|副?教授)|\b(?:dr\.|prof\.|dr\s+specialist\b|doctor\s+(?:name|specialist)\b)/iu
const fieldOnly = /^(?:机构|医院|专科(?:医生|门诊|服务|医院|机构)?|技术|复查|医生|问诊|诊疗方向|推荐理由|适合的情况|专科介绍|医院情况|诊疗重点|会诊方式|国际患者服务|profile|provider|hospital|(?:specialty|speciality|specialist)(?: outpatient)?(?: clinic| department| hospital| care| services?| consultation)?|outpatient clinic|clinic|doctor|technology|tech|fit|reason|follow[- ]?up|clinic profile|why this hospital|department)[。.]?$/iu
const directoryClaim = /须另核|候选机构与.{1,22}诉求匹配|综合实力和|(?:公开资料|医生简介)\s*[·：:]|\b(?:the listed doctor|not proof of|not as a confirmed|do(?:es)? not prove (?:your )?(?:eligibility|fit)|reviewed (?:public |[A-Z][a-z]+ )?(?:centre|center|hospital|hematology|haematology)|(?:service|research) (?:scope|direction) (?:matches|only)|confirm scope first|switch to a .{2,26} (?:center|centre)|(?:reported|listed) (?:research|service) (?:direction|focus)|department introduction lists|case fit needs review)\b/iu
const sourceNote = (s:string) => fieldOnly.test(s.trim()) || reviewStatus.test(s) || caseListing.test(s) || staffListing.test(s) || directoryClaim.test(s)
const placeholder = (s?: string) => !s || sourceNote(s) || unlisted.test(s.trim()) || dated.test(s) || pendingService(s) || unsubstantiated.test(s) ||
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
const emptyReason=/据此推断|^重(?:视)?[^，。]{1,28}选此院|优势突出|全程管理规范|诊疗体系成熟|规范性强|强的专科|临床研究活跃|设备先进|就医条件好|高效便捷|体系完整|优势明显|积累丰富|pioneering|renowned|strong (?:track record|experience)|excellent care|de excelência|terkemuka/i
const vagueBadge = /(?:^|·\s*)(?:评估下一步|下一步评估|备选机构|已列服务|Planning the next step|Next steps?|Planejar a próxima etapa|Merencanakan langkah berikutnya|Rancang langkah seterusnya)[。. ]*$/iu
const siteGoal=/若|如果|看重|希望|适合|想|关注|更在意|需要|评估|比较|复核|第二意见|问清|决定|明确|治疗选择|保留|能否|是否|\b(?:you|if|for|whether|assess|evaluat\w*|compare|review|consider|se|quem|para|avaliar|jika|bila|sesuai|menilai|anda)\b/i

// Keep only a self-contained choice. Scheduling a test, obtaining a result
// and visiting several providers are not prerequisites for contacting one.
function providerChoice(value:string) {
  // Parallel patient preferences describe alternatives, not a referral.
  // Only normalize the contact verbs when both goals are explicit.
  if(value && /^(?:若|如果|如想|看重).{1,58}[；。](?:若|如果|如想|看重).{0,12}(?:想|希望|在意|看重|关心|侧重|重视)/u.test(value))
    value=value.replace(/，先(?=咨询|联系|问)/gu,'，可')
      .replace(/，再(?=联系|咨询|问)/gu,'，也可以')
      .replace(/可转(?=[\u4e00-\u9fa5]{2,18}医院)/gu,'可咨询')
  // A transfer or a list of stops is not a choice for this visit. In
  // particular, never promote a conditional second clause after removing
  // its premise. Keep a complete, independent first recommendation only.
  const changeClinic=/(?:再|另|改|要|就|需|考虑|建议|时|后)换(?:到|另|有|对应|[\u4e00-\u9fa5]{1,18}(?:医院|专科|机构|中心|比较))|换院|换医院|换到.{0,14}(?:专科|医院|中心|机构)|先咨询.{1,54}再比较|再分别咨询|若挂不上|再找另|机构按病例匹配|先都看看/u
  const itinerary=/(?:ask|contact|visit|check with) (?:each|every) (?:hospital|cent(?:er|re)|clinic)|(?:switch|change|move) (?:to (?:(?:a|an|another|the) )?)?(?:hospitals?|cent(?:er|re)s?|clinics?)\b|trocar de hospital|pindah (?:ke )?(?:rumah sakit|hospital)/iu
  const safe=(s:string)=>!placeholder(s) && !changeClinic.test(s) && !itinerary.test(s) && !improper(s) && !multipleClinics.test(s) && !emptyReason.test(s) &&
    !/尚无|有待|入选|最合适|再选院|先交|只能先|必须到|资料齐全|齐备|先提供|approval is required|complete records|full records before|^资料$|^按需$|unexplained symptoms|perubatan am|pemeriksaan umum|未[经获].{0,8}证实|(?:北京|广州|上海)(?:的)?(?:粒子|质子|重离子)适用性|(?:(?:以|有)速度|最早|尽快完成|可转)|以.{1,25}经验为先/i.test(s)
  if(safe(value))return value
  const first=value?.split(/[；;。]+|(?<=\.)\s+/,1)[0]?.trim()
  if(first && safe(first) &&
    /^(?:你可以|你先按|若|如果|按|先按|重视|希望|需要|if you |choose (?:a|by) |se você |jika (?:anda|ingin) )/i.test(first) &&
    /选|咨询|联系|hospital|centre|center|specialist|clinic|klinik|rumah sakit/i.test(first) &&
    !/这里|这家|前者|后者|该院|再选|另选|另一|there|latter|former/i.test(first))
    return /[。.!?！？]$/.test(first) ? first : first+(/[\u4e00-\u9fa5]/.test(first)?'。':'.')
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
    // A generic action does not distinguish this clinic. Keep the
    // appointment question in the body and leave the optional badge out.
    goal:'',
    wait:tx('确认初诊日期和取得意见的时间','Check the visit date and when to expect an opinion','Confirme a data da consulta e o prazo do parecer','Tanyakan jadwal konsultasi dan kapan saran dokter tersedia','Tanya tarikh lawatan dan masa untuk menerima pendapat doktor'),
    fit:tx('想先听取专科意见，再决定下一步。','You want a specialist opinion before deciding what to do next.','Você quer ouvir um especialista antes de decidir o próximo passo.','Anda ingin mendapat saran dokter spesialis sebelum menentukan langkah berikutnya.','Anda ingin pendapat pakar sebelum menentukan langkah seterusnya.'),
    question:decision,
  }
}


// Run the same contact check before review and on historical reports.
// No confirmation of admission, interpretation or price is inferred.
export function alignContactGuidance(h:Site, lang:PatientLanguage, changeDirection=false) {
  const tx=patientCopy(lang)
  const team=tx('如果几种方案各有取舍，可问哪些科室需要一起讨论，以及能否先听一位专科医生的意见。',
    'If the options involve different trade-offs, ask which teams should discuss them and whether one specialist can answer your question first.',
    'Se houver opções diferentes, pergunte quais especialidades devem participar e se um especialista pode esclarecer a dúvida inicial.',
    'Jika ada beberapa pilihan, tanyakan bidang apa yang perlu dilibatkan dan apakah satu spesialis bisa menjawab pertanyaan awal.',
    'Jika terdapat beberapa pilihan, tanya bidang yang perlu terlibat dan sama ada seorang pakar boleh menjawab soalan awal.')
  if(placeholder(h.mdt) || /\b(?:listed|reported)\b/i.test(h.mdt) || promise.test(h.mdt) || premature.test(h.mdt) || changeDirection ||
       (!ask.test(h.mdt) && /会诊|MDT|多学科|联合|multidisc|multidisiplin|reunião|team approach|team meeting/i.test(h.mdt)))h.mdt=team
  const intake=tx('预约前问清境外病历如何提交，是否需要翻译，口译怎样预约和收费。','Ask how to send records from abroad, whether translations are needed and how to book and pay for interpreting.',
    'Pergunte como enviar laudos do exterior, se precisam de tradução e como reservar e pagar a interpretação.',
    'Tanyakan cara mengirim rekam medis dari luar negeri, apakah perlu diterjemahkan, serta cara memesan dan membayar juru bahasa.',
    'Tanya cara menghantar rekod dari luar negara, sama ada terjemahan diperlukan dan cara menempah serta membayar jurubahasa.')
  if(placeholder(h.international) || promise.test(h.international) || !ask.test(h.international) ||
      /partner|rakan kongsi|mitra|parceir|合作|international medical services? (?:available|listed)/i.test(h.international))h.international=intake
}

export function alignProviders(report:GeneratedReport, lang:PatientLanguage, current?:Evidence['volumes'], birth?:string|null) {
  const a=report.aning
  const {team:t,budget:b}=a
  if(!t?.hospitals?.length || triageOnly(b))return
  const source=current ?? a.pricing?.volumes ?? []
  const matched: NonNullable<Evidence['volumes']>=[]
  const tx=patientCopy(lang)
  const topic=[b.disease,b.standard].join(' ')
  const direction=careDirection(b,lang)
  const child=paediatricRequest(birth,topic)
  const preservation=preservationVisit(topic) && !!direction && /牙体牙髓|endodont|endodontia/i.test(direction)
  const stage=visitStage(b)
  const review=stage==='consultation'||stage==='planning'
  const phase=phaseCopy(stage,lang)
  // Travel timing belongs to the itinerary. When a provider's reason is
  // missing, explain the clinical question this specialty can address.
  const clinicalQuestion=(stage==='surgery' && surgicalQuestion(b.standard,b.disease,lang))
    || clinicalDetails(b.standard,stage,lang,b.disease)?.outcome || phase.outcome
  const directory=a.pricing?.references?.length && !child && (lang==='zh'||lang==='en')
    ? directoryClinics(a.pricing,specialtySubject(b.disease),b.standard,stage,lang==='zh') : []
  const clinicQuestions:string[]=[]
  const choice=()=>{
    if(clinicQuestions.length>1) return clinicQuestions.join('。')+'。'
    const only=t.hospitals.length===1 && t.hospitals[0]
    if(only && !placeholder(only.name) && direction && !a.pricing?.consultationPair){
      if(lang==='zh')return '可以先联系'+only.name+'，说明你想咨询'+direction+'，请对方根据已有资料建议预约哪个门诊。'
      if(lang==='en')return 'For '+direction+', ask '+only.name+' which clinic to book and whether a specialist can review your records before you travel.'
    }
    return tx('按就诊目的选一家先联系。问清哪位医生看你的资料、初诊能回答什么，再确认日期和自费项目。',
      'Contact one centre that fits your main question. Ask who can review your case, what the first visit can establish and which fees apply.',
      'Comece por um centro que atenda à sua dúvida. Pergunte quem pode avaliar o caso, o que a consulta pode esclarecer e quais os custos.',
      'Hubungi satu pusat sesuai kebutuhan Anda. Tanyakan siapa yang dapat meninjau kasus, apa yang dapat dijawab saat konsultasi, dan biayanya.',
      'Hubungi satu pusat mengikut keperluan anda. Tanya siapa yang boleh menilai kes, apa yang dapat dijawab pada lawatan pertama dan cajnya.')
  }
  const askFor=tx('预约时可说明想咨询','When booking, ask for advice about ','Ao agendar, peça orientação sobre ','Saat membuat janji, tanyakan tentang ','Semasa membuat temu janji, tanyakan tentang ')
  const consult=tx('专科咨询','Specialist consultation','Consulta com especialista','Konsultasi spesialis','Konsultasi pakar')
  // Shared text cannot establish a difference between institutions.
  const seen = new Set<string>()
  const repeat = (h:Site,key:'reason'|'fit'|'choiceSummary') => seen.has(key+h[key]?.trim())

  for(const h of t.hospitals){
    // Directory entries from older publications may append a clinician's
    // research topic to the department. Do not imply a second diagnosis.
    const practice=(text:string)=>text.replace(/神经肿瘤外科、脑胶质瘤研究/g,'神经肿瘤外科')
      .replace(/血液内科，骨髓瘤及慢性粒细胞白血病研究/g,'血液内科')
      .replace(/Neuro-oncology and glioma research/gi,'Neurosurgical oncology')
      .replace(/(?:reported )?ha?ematology(?:,| service focuses on) myeloma and (?:CML|chronic myeloid leuk[a]?emia) research/gi,'Haematology')
    for(const d of h.doctors||[])if(d.department)d.department=practice(d.department)
    for(const key of ['tech','profile','reason','fit','highlight','choiceSummary','level','serviceLabel','mdt'] as const){
      if(h[key])h[key]=practice(h[key]!)
    }
    // An implant service at the same clinic does not identify the team for
    // tooth pain. Remove the unrelated role instead of reassigning a doctor.
    if (preservation && (lang==='zh'||lang==='en') &&
        /种植|植体|implant/i.test(h.doctors?.[0]?.department || '')) {
      const department=child ? (lang==='zh'?'儿童口腔评估':'Paediatric dental assessment') : direction
      const question=lang==='zh' ? '问清哪位医生能评估这颗牙能否保留，是否需要补牙或根管治疗。' :
        'Ask who can assess whether the tooth can be saved and whether a filling or root canal treatment could help.'
      h.doctors=[{role:department,department,duty:question,why:question}]
      for(const field of ['profile','fit','tech','highlight','reason'] as const)
        if(/种植|植体|implant/i.test(h[field]||'')) h[field]=question
      if(/种植|植体|implant/i.test(h.choiceSummary||''))h.choiceSummary=h.name+' · '+department
    }
    const formerlyMissing=unlisted.test(h.name || '')
    // A joint evaluation can involve two disciplines. A technique listed
    // by a surgeon does not establish an indication for replacement.
    const jointReview=review && /类风湿|rheumatoid arthritis/i.test(topic) &&
      /骨科|关节评估|orthop(?:a)?edic|joint assessment/i.test(b.standard) &&
      !/置换|replacement|arthroplasty/i.test(b.standard)
    if(jointReview && /置换|arthroplasty|joint replacement/i.test(h.doctors?.[0]?.department||'') && (lang==='zh'||lang==='en')){
      const zh=lang==='zh'
      const department=zh?'骨科关节门诊':'Orthopaedic joint assessment'
      const focus=zh?'可带上近期关节影像，请骨科评估关节损伤对活动的影响。':
        'Take recent joint images to ask the orthopaedic team how joint damage affects movement.'
      const reason=zh?'把目前的用药和关节症状告诉风湿免疫科，再结合骨科意见讨论下一步。':
        'Review symptoms and current medication with rheumatology, then discuss the orthopaedic findings.'
      h.doctors=[{role:department,department,duty:focus,why:reason}]
      h.tech=focus
      h.reason=reason
      h.choiceSummary=h.name+' · '+department
      h.highlight=department
      h.fit=focus
    }
    profileForMissing(h,a,lang)
    const participation=setCentreVolume(h,topic,source,lang)
    if(participation && !matched.some(r=>r.id===participation.id))matched.push(participation)
    // A general medicine clinic can already be the right fit for an
    // unexplained symptom. Only replace its guidance for a different focus.
    const generalProfile=nonspecific.test([h.profile,h.doctors?.[0]?.department,h.serviceLabel].join(' ')) ||
      /unexplained|gejala belum jelas|症状初评|原因不明|keletihan|fatigue/i.test(h.fit || '')
    const changeDirection=!!direction && (formerlyMissing || (generalProfile && !nonspecific.test(direction)) ||
      (['id','pt','ms'].includes(lang) && /Neuro-oncology|glioma resection|medical oncology|spine surgery|general practice/i.test(h.doctors?.[0]?.department||'')))
    const foreignDepartment = (v:string)=>lang!=='en' &&
      /\b(?:[a-z]+ology|surgeons?|clinical|medical|disorders|outpatient|specialists?|joint replacement|general practice|orthopaedic[s]?|assessment|surgery|radiation)\b/i.test(v)
    const listedDepartment=h.doctors?.[0]?.department?.replace(/(?:医生|专家)?名录$/,'')
      .replace(/^([^，,·]{1,24}科)[，,·].*研究方向$/,'$1').trim()
    const focus=direction || (listedDepartment && !placeholder(listedDepartment) && !foreignDepartment(listedDepartment)
      ? listedDepartment : consult)
    // No personal data from a directory is transferred to another clinic.
    // In the free preview keep just the relevant area of care.
    for(const doc of h.doctors??[]) {
      if(changeDirection || (doc===h.doctors?.[0] && doc.department!==listedDepartment) || placeholder(doc.department) || foreignDepartment(doc.department) || /名录|directory|listagem|direktori/i.test(doc.department)) doc.department=focus
    }
    const name=h.name||h.city
    const city=h.city?.replace(/^广东\s*·\s*/,'')
    const known=lang==='zh' && /鼻咽癌/.test(topic) && knowledgeFor('鼻咽癌').centres?.find(
      site=>site.name===name && site.city===city?.replace(/市$/,''))
    const department=known ? known.service : focus
    // When surgery is the first decision, adjuvant radiation elsewhere
    // in the itinerary cannot turn a surgical unit into a radiation clinic.
    const surgeryFirst = (lang==='zh'||lang==='en') && !known &&
      /外科|外科治疗|\bsurgery\b|\bsurgical\b/i.test(department) &&
      /手术|保乳|切除|surgery|resection|ectomy\b/i.test(b.standard) &&
      /术后.{0,14}放疗|(?:post[- ]?operative|adjuvant|followed by).{0,24}(?:radiation|radiotherapy)/i.test(b.standard)
    const hint = known ? known.service : [name,b.standard].join(' ')
    const reason = surgeryFirst ? (lang==='zh' ? {
      goal:'手术条件评估', wait:'确认外科面诊和术后病理复核安排',
      fit:'希望先确认手术方式，再讨论术后治疗如何衔接。',
      question:'可请外科医生结合影像评估手术范围，再问哪些术后结果会改变下一步治疗。',
    } : {
      goal:'Surgical assessment', wait:'Ask about surgical review and postoperative pathology',
      fit:'You want to discuss surgery first, then plan care after the operation.',
      question:'Ask the surgeon about the extent of surgery and which pathology findings might change the next step.',
    }) : providerQuestion(hint,lang,clinicalQuestion)
    if(surgeryFirst && /放疗适用|suitability for radiation/i.test(h.highlight||'')) {
      h.highlight=reason.goal
      h.choiceSummary=[name,reason.goal].join(' · ')
      h.wait=reason.wait
    }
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
    const natural=known ? department : focus!==consult ? askFor+focus :
      tx('预约前可以先说说你最想解决的问题，问清该挂哪个科。',
        'Describe your main concern and ask which department to contact.',
        'Explique sua principal dúvida e pergunte qual especialidade procurar.',
        'Jelaskan keluhan utama dan tanyakan poli mana yang perlu dihubungi.',
        'Nyatakan kebimbangan utama anda dan tanya klinik mana yang perlu dihubungi.')
    // The type of a specialist unit does not prove the hospital's class.
    // Keep the care direction until a matching registry entry is applied.
    // A posted visit has a specific booking department. Its identity must
    // survive both localization and re-opening even if the general disease
    // direction uses different words.
    if(!a.pricing?.consultationPair)h.level=focus||consult
    h.levelLabel=tx('诊疗方向','Clinical focus','Área clínica','Bidang klinis','Bidang klinikal')
    if(h.serviceLabel)h.serviceLabel=h.serviceLabel.trim()
      .replace(/^(?:已列(?:出)?(?:服务)?|listed(?: services?)?\b)[：:\s]*/i,'').trim()
      .replace(/\bhemology\b/gi,'Haematology')
      .replace(/(second opinion) and assessment review$/i,'$1')
    if(placeholder(h.serviceLabel) || vagueBadge.test(h.serviceLabel||'') || promise.test(h.serviceLabel||'') || changeDirection ||
      /合作|已核|已确认|研究方向|\bresearch (?:direction|focus)\b|(?:个案|案例)|^(?:已列|可咨询|以实际为准|以院方为准|国际医疗可咨询|按需核实|仅供参考|待询价)$|verified|partner|parceir|mitra|rakan kongsi|telah disahkan|yang disahkan|terverifikasi|verificad|report(ed|agem)|\d{4}年|国际部可/i.test(h.serviceLabel||''))delete h.serviceLabel
    if(placeholder(h.highlight) || vagueBadge.test(h.highlight||'') || changeDirection || improper(h.highlight||'') || crossLink.test(h.highlight||'') ||
      /持有|先做|再决定是否|国际医疗|首选|推荐度|最快|最短|首家|直接|优选|贴合度|reported|^use when/i.test(h.highlight||'')) h.highlight=goal
    if(h.serviceLabel===h.level || (h.serviceLabel && (h.serviceLabel.length>58 ||
       /to verify|disahkan|dikonfirmasi|a verificar|a confirmar|待确认|待询|另核|已核实|待核|未证实/i.test(h.serviceLabel))))delete h.serviceLabel
    if(!h.highlight || h.highlight===h.level || h.highlight===h.serviceLabel)delete h.highlight
    h.wait=reason.wait
    describeHospitalCost(h,a,lang)
    h.profile=(h.profile||'').replace(genericProfile,'').trim()
    if(known)h.profile=department
    if(lang==='en' && !/\b(?:research|focuses|includes|lists|led by|reported by)\b/i.test(h.profile))h.profile=h.profile
      .replace(/^Reported ([^.;]{2,82})(?:;\s*[^.;]{1,80})?\.?$/i,'Ask this centre about $1.')
      .replace(/^Publicly reported ([^.;]{3,69}?(?:pathway|service)) for international patients\.?$/i,'Ask how international patients can access the $1.')
    if(changeDirection || placeholder(h.profile) || incidental.test(h.profile) || promise.test(h.profile) || emptyReason.test(h.profile) ||
      /(?:临床)?研究(?:实力强|能力较强)|合作机构资料|需院方复核接诊条件|团队介绍|专家名单|名单含|(?:(?:dr|prof)\. )|doctor profiles|SinoUnited.{1,25}中心，血液科|治疗周期短|实际已|专家名|专科服务待|\breported\b.{0,30}\bresearch\b|平台另列|同一院区/i.test(h.profile))h.profile=natural
    // Keep a named consultation subject as a question. A directory entry
    // or an isolated patient story cannot prove present availability.
    if(!changeDirection && h.tech && lang==='en' && !improper(h.tech))
      h.tech=h.tech
        .replace(/^Reported ([^.;]{3,85}(?:assessment|radiotherapy|evaluation|consultation))\.?$/i,'Ask whether this team offers $1.')
        .replace(/^Reported ([^.;]{2,32}) pathway covering ([^.;]{3,90});\s*confirm current scope\.?$/i,'Ask which stages of $1 take place here, including $2.')
        .replace(/^Reported ([^.;]{2,32}) research direction;\s*confirm whether it applies to ([^.;]{3,100})\.?$/i,'Ask whether this team can assess $1 as an option for $2.')
        .replace(/^Reported [^.;]+;\s*confirm ([^.;]{2,60}) scope before travel\.?$/i,'Before travelling, ask what the team can offer for $1.')
    if(!changeDirection && h.tech && lang==='zh' && !promise.test(h.tech) && !crossLink.test(h.tech))
      h.tech=h.tech
        .replace(/^([^，。；]{2,24})案例(?:经验)?[。]?$/,'可以问这里是否开展$1，以及哪些情况适合这种治疗。')
        .replace(/^([^，。；（）]{2,40})（以院方实际开展为准）。?$/,'可以问这里是否提供$1。')
        .replace(/^具备([^，。；]{2,22})相关技术方向，具体([^，。；]{2,16})以院方复核为准。?$/,'可向医生了解$1的区别，以及具体$2。')
        .replace(/^需核实是否开展([^，。；]{2,35})。?$/,'预约前可以问这里是否提供$1。')
        .replace(/^([^，。；]{2,35})均需核实适用(?:性)?。?$/,'可请医生比较$1，说明哪些检查结果会影响选择。')
        .replace(/^需核实([^，。；]{2,28}?)(?:设备条件|可及性)。?$/,'预约时可以问，这里能否评估$1是否适合你，院内能否安排治疗。')
        .replace(/^需核实([^，。；]{2,28}?)临床可及与入组。?$/,'可先问这里能否安排$1治疗。如果涉及临床研究，还要了解入组条件。')
    if(changeDirection || placeholder(h.tech) || /公开资料未列|service details (?:unavailable|not listed)/i.test(h.tech) || premature.test(h.tech) || promise.test(h.tech) ||
      crossLink.test(h.tech) || /疗效|精准度更高|独有|reported|回输到恢复|首例/i.test(h.tech)){
      h.tech=review ? tx('带上已有资料，问清哪些结论可以直接采用、哪些需要补查。',
        'Bring what you have and ask which findings can be used and what else would help.',
        'Leve o que já tem e pergunte quais resultados podem ser aproveitados e o que falta esclarecer.',
        'Bawa hasil yang ada dan tanyakan apa yang dapat digunakan serta apa yang perlu dilengkapi.',
        'Bawa keputusan sedia ada dan tanya apa yang boleh digunakan serta apa yang perlu ditambah.') : phase.outcome
    }
    alignContactGuidance(h,lang,changeDirection)
    if (child && (lang==='zh' || lang==='en') && !/年龄|接诊儿童|accepts? children|age group|patient.s age/i.test(h.international))
      h.international=lang==='zh'?'预约时请说明就诊者年龄，确认接诊科室、监护人陪同和病历翻译要求。':
        'Give the patient’s age when booking. Ask which team sees children of that age, whether a guardian must attend and which records need translating.'
    if(placeholder(h.fit) || changeDirection || improper(h.fit) || emptyReason.test(h.fit) ||
      /快速|无需|先做|刚确诊、希望尽快|(?:首选|优先去)|先补|先查|资料齐(?:全|备)|only if you have/i.test(h.fit)) h.fit=reason.fit
    // Retain the actual service being asked about, including test names.
    // An intake match tells us what to ask, not what the hospital sells.
    if(lang==='en' && !changeDirection && !placeholder(h.reason) && !improper(h.reason))
      h.reason=h.reason.replace(/^matches (?:your (?:request|need)|the need) for ([^.;!?]{5,112})\.?$/i,
        'You can ask the team about $1.')
    const site=directory.find(c=>{
      const local=clinicalSite(c.name,lang)
      return c.name===h.name && c.city===h.city || local?.name===h.name && local.city===h.city
    })
    if(placeholder(h.reason) || h.reason===phase.decision || changeDirection || improper(h.reason) || emptyReason.test(h.reason) ||
      /可同时安排|可以同时安排|can arrange.{0,45}(?:in one|at the same time)|先做|先补|首选|首推|优先去|直通|方案衔接|优先级|可直接|有待核|historical case|reported pathway|^直接对应.{0,64}诉求|verify (?:scope|access first)\b|^可行$/i.test(h.reason)) {
      h.reason=site?.question || reason.question
    }
    // A route description and the reason for contacting a particular
    // department answer different questions. Keep one copy of each.
    if(site && h.tech && h.tech.trim()===h.reason.trim()){
      if(site.tech)h.tech=site.tech
      if(site.fit)h.fit=site.fit
    }
    const summary=h.choiceSummary || ''
    const useful = [h.highlight,repeat(h,'fit')?undefined:h.fit].find(line=>line && siteGoal.test(line) && !placeholder(line) &&
      !improper(line) && !crossLink.test(line) && !emptyReason.test(line) && line!==goal &&
      line!==reason.fit && line!==localFit && line.length<=(lang==='zh'?40:110))
    const choiceForSite = [name,useful||goal||h.reason].join(' · ')
    if(placeholder(summary) || vagueBadge.test(summary) || repeat(h,'choiceSummary') || changeDirection || multipleClinics.test(summary) ||
       (!decision.test(summary) && !/可咨询|可复核|方案|复诊|专科|重.{2,24}选/.test(summary)) ||
       crossLink.test(summary) || improper(summary) || emptyReason.test(summary) ||
       /先做|先补|速度快|直接|首选|再咨询|先找|先去|已核实|免转院|最快|只需一次|一次把|选.{1,10}[；;].{1,25}选/.test(summary)) {
      h.choiceSummary = choiceForSite
    }
    // Use only the receiving department's documented remit for condition-specific examples.
    if(known && known.guidance) {
      const {fit:purpose,question,goal:label}=known.guidance
      clinicQuestions.push(known.guidance.consultFor+'，可咨询'+name)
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
  t.selection=providerChoice(t.selection) || choice()
}
