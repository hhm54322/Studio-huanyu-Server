import { addedToVisit, interventionAtVisit } from './visitStageCheck.js'
import { editorial } from './editorial.js'
import { guide } from './patientGuide.js'
import { patientCopy, phaseCopy, triageOnly, visitStage, type Budget, type PatientLanguage, type ReportContent } from './patientContext.js'

type Card = [string,string]
type Cards = NonNullable<Budget['guide']>
export const emptyCopy = /^(?:[—–. -]*|其他|见上|暂无|待定|不确定|核实条件|核对资料|核实资料|先咨询|先评估|资料|按需|已有|按需安排|检查|安排|另计|依据不足|未提供|不适用|未确认|待(?:进一步)?(?:核实|确认)|暂不确定|需面诊|还需面诊|TBD|TBC|n\/?a|pending|unknown|not specified|not provided|a confirmar|belum disahkan|belum dikonfirmasi)[。. ]*$/iu
export const copiedDraft = /样稿|示例未列|例子未|仅用于测试|验证编号|\bQA[-_][a-z0-9-]+|复验编号|核实条件|更精确到|精确到[±\d]|退费承诺|误差不超过|误差[在约为]?±|±\s*\d+\s*[%％]|完全行得通|性价比很高|我们给了|绝对可以|完全可以|经验最|全球领先|疗效最好|一定可以|保证(?:接诊|疗效|治愈|手术|疗程)|保证.{0,8}(?:有效|拿到|成功)|全球最|国内最|国内第一|首选医院|优先号源|最有优势|能插队|成功率达|治疗成功率|guaranteed (?:cure|access|results|admission|outcome)|guarantee (?:a|that|you)|best in the world|best hospital|world[- ]class|100% (?:safe|effective)|garantimos|jaminan kesembuhan|dijamin sembuh|jamina[n] berhasil|等待时间有保障|出具邀请函|直通绿色|无需排队|买了|包治|咨询包.*赠送|[🔗⻓⻔]|https?:\/\/|www\./iu
export const quotedTime = /(?:[0-9]+|[一二三四五六七八九十两几数]+)\s*(?:(?:[-~‑‒–—至到]|to|até|a|hingga|sampai)\s*[\d一二三四五六七八九十两]+\s*)?(?:个?工作日|天|个?星期|周(?!期)|个?月|小时|分钟|weeks?|days?|months?|hours?|minutes?|dias?|semanas?|meses|horas?|minutos?|hari|minggu|bulan|jam|menit|minit)(?![a-z])|\b(?:few|several|one|two|three|four|five|six|seven|eight|ten|twenty|thirty)\s+(?:business )?(?:days?|weeks?|months?|hours?)\b/iu
export const precondition = /先(?:在(?:本地|当地|国内|境外))?(?:做(?:完|好|影像|检查|病理|分期|MRI|CT|验|血|评估)|完成|补|备齐|带齐|凑齐|取得|提交|上传|寄|拍|提供|发给|把.{0,25}(?:发给|传给|寄给|提交|上传|准备齐))|(?:提交|取得|上传|提供|完成|拿到|准备|备|补)(?:好|齐|全|完整|全部|这几项|所有检查)|(?:必须|务必|必带|一定要|请把|请先|要求你|需要你|要先|应先|需先|优先)(?:带|有|补|交|提供|做|上传|准备|拍|完成|寄|整理|取得|带齐)|(?:出发|来华|赴华|前往中国|入境)前.{0,12}(?:完成|补做|安排检查|做完|至少要|准备好)|请提交|请上传|上传.{0,20}(?:后再|才能|再申请|付费)|资料齐全|资料完备|齐备后|核心必交|必需材料|必备检查|强制提交|先支付|直接付费|付费才|交费后再确认|唯一前提|见到医生之前|you (?:must|need to|should first)|must (?:send|complete|obtain|submit|provide|upload)|(?:first|please) (?:send|complete|obtain|submit|provide|upload)|(?:^|[.!?]\s*)(?:upload|send|submit|obtain|complete|bring) (?!any |what |available |existing |if )|complete records (?:are|must|before)|required (?:for|before)|before you can|upload .{0,30}before (?:payment|travelling)|(?:harus|wajib|mesti|hendaklah|perlu terlebih dahulu|sila) (?:membawa|bawa|melakukan|buat|menghantar|mengirim|hantar|kirim|menyediakan|menyerahkan|menjalani|melengkapkan|muat naik|unggah|melampirkan|menyelesaikan|sediakan)|^(?:muat naik|unggah|serahkan|kirim|hantar|sediakan|lengkapi)\b|(?:é preciso|deve|tem de|precisa) (?:fazer|enviar|apresentar|levar|realizar|completar|obter)|^(?:envie|apresente|faça|submeta|traga) (?!se |os que |o que )/iu
export const conditional = /(?:若|如)(?:有|已|现有|手头|曾)|手头(?:有|的)|现有|已有|没(?:有|做过).{0,22}(?:也可|可以)|不(?:必|需|强制|要求).{0,16}(?:补|准备|提交|检查|做)|if (?:available|you have|you already)|any (?:records|tests) you have|already have|available (?:reports?|records?)|se (?:tiver|houver|já)|que (?:você )?já tem|jika (?:ada|sudah|tersedia)|yang (?:sudah )?ada|sedia ada|bila (?:ada|tersedia)/iu
const incorrectSequence = /(?:先付[款费]|(?:检查|资料)全部齐全|付费后(?:才|再)?(?:确定|确认)(?:资料|受理)|上传.{0,20}(?:才能|报价后|再付))|(?:before|prior to) (?:you (?:book|pay)|a consultation|payment).{0,22}(?:must|complete)|(?:pay first|pay to (?:check|confirm)|upload (?:your )?records before pay)|(?:pague primeiro|bayar (?:dulu|dahulu))/i
// An optional item elsewhere in the paragraph cannot cancel an explicit
// prerequisite or a request to transmit records before intake.
const requirement = /(?:必须|务必|需先|需要先|要先|应先)(?:在当地)?(?:核实病理|提交|补齐|完成|带齐|取得|传给|上传|提供|做完)|需带齐|请立即(?:发送|上传)|(?:才能|才可以)(?:来华|预约初诊)|\b(?:please |today,? |now |must |you need to |you should )?(?:upload|submit|send) (?:your |these |all |the |us |them )|(?:must|need to) (?:bring|complete|obtain|provide)|(?:sila|mesti|harus|wajib) (?:hantar|bawa|serahkan|jalani|unggah)|(?:você )?deve (?:levar|enviar|completar|fazer)/iu
export const forcesTests = (s: string) => incorrectSequence.test(s) || requirement.test(s) ||
  s.split(/[。！？；\n]|[.!?;]\s+/).some(part=>precondition.test(part) && !conditional.test(part))
const servicePromise = /免费提供|全程翻译|安排翻译|有人(?:全程)?陪同|负责翻译|医院会(?:提供|安排|帮你)|合作医院|签约医院|指定医生|合作关系保证|合作机构优先|合作通道|医助全程|免费翻译|一定更好|为你(?:预约到|保证)|无需翻译|提供全程|will (?:provide|handle|assign|book|schedule)|guaranteed|(?:our|a) partner (?:clinic|hospital)|free (?:interpreter|interpretation)|translation is included|intérprete gratuito|nosso parceiro|hospital parceiro|rumah sakit mitra|hospital rakan|penerjemah gratis|jurubahasa percuma/i
const stale = /待核实|不确定价格|无可靠范围|没有可靠报价|缺少同口径|无法确认价格|放空|无可核实|原估算|暂不合计|表中按需|见费用附页|费用附录|表下单列|整份不能|有待核实|暂时不能|不能给出|还不能估计|cannot estimate|no verified price|unpriced services shown separately|no price available|no reliable price|to be verified|belum diverifikasi|a ser verificado|no estimate available|nenhum valor/i
const moneyInText = /[¥￥$£€]|(?:CNY|USD|JPY|SGD|GBP|RMB)\s*[\d,.]|[\d,.]+\s*(?:万|元|美元|折|倍|%|％)|\b[\d.]+,\d{3}\b/iu
const blank = (text?:string) => !text?.trim() || emptyCopy.test(text.trim())
export function unsuitableAdvice(text?:string) {
  return blank(text) || !!text && (editorial(text) || copiedDraft.test(text) || forcesTests(text) || servicePromise.test(text) || stale.test(text))
}

const end=(text:string,lang:PatientLanguage) => /[。.?!？！]$/.test(text) ? text : text+(lang==='zh'?'。':'.')

export function keyItem(b:Budget,lang:PatientLanguage) {
  // For incomplete totals it is the missing essential item, never a proxy.
  const missing=b.medical.find(row=>!row.cny)
  const item=(missing ?? b.medical.filter(row=>row.cny)
    .sort((r,s)=>s.cny![1]-r.cny![1])[0])?.item || b.standard
  if(item.length<=95 && !emptyCopy.test(item))return item
  const tx=patientCopy(lang)
  return missing ? tx('未列价的医疗项目','medical items without prices','itens médicos sem preço','item medis tanpa harga','item perubatan tanpa harga') :
    tx('费用上限最高的项目','the item with the highest upper estimate','item com maior limite estimado','item dengan batas biaya tertinggi','item dengan had kos tertinggi')
}

function serviceCards(lang:PatientLanguage):string[]{
  const tx=patientCopy(lang)
  return [
    tx('已有检查或治疗建议，想把分歧、费用和复诊问题整理成一份书面清单。','Choose a written review to organise questions about your results, proposed plan, costs and follow-up.',
      'Escolha um parecer escrito para organizar as dúvidas sobre resultados, opções, custos e acompanhamento.',
      'Pilih tinjauan tertulis untuk merangkum pertanyaan tentang hasil, rencana, biaya, dan kontrol.',
      'Pilih ulasan bertulis untuk menyusun soalan tentang keputusan, pelan, kos dan susulan.'),
    tx('有几处结论看不懂，或想请医生当面解释为什么会选这一方案，可先问能否视频沟通。',
      'If you need to ask follow-up questions about the proposed plan, check whether a video consultation is available.',
      'Se quiser esclarecer dúvidas sobre o plano diretamente com o médico, pergunte se há consulta por vídeo.',
      'Jika ingin bertanya langsung tentang rencana perawatan, periksa apakah konsultasi video tersedia.',
      'Jika ingin bertanya secara langsung tentang pelan rawatan, semak pilihan konsultasi video.'),
    tx('不同专科的意见会改变选择时，先确认哪些科室可以参加讨论。','If advice from different specialties could change your decision, check which teams can take part.',
      'Se a decisão depender de várias especialidades, confirme quais equipes podem participar.',
      'Jika keputusan melibatkan beberapa bidang, tanyakan tim mana yang dapat ikut berdiskusi.',
      'Jika keputusan memerlukan beberapa bidang, tanya pasukan yang boleh menyertai perbincangan.'),
  ]
}

function familyCards(lang:PatientLanguage): Card[] {
  const tx=patientCopy(lang)
  return [
    [tx('帮忙记住关键问题','Keep track of questions','Anote as dúvidas','Catat pertanyaan','Catat soalan'),
      tx('先听听对方最想弄清什么。面诊时帮忙记录方案、费用变化和下次联系谁，回去后再一起核对。',
        'Ask what matters most to them. During the visit, note decisions, possible extra costs and who to contact next. Review the notes together.',
        'Pergunte o que mais importa para a pessoa. Anote as decisões, os custos que podem mudar e quem procurar depois. Revejam as anotações juntos.',
        'Tanyakan hal yang paling ingin diketahui. Catat keputusan, biaya yang mungkin berubah, dan kontak berikutnya. Tinjau catatan bersama.',
        'Tanya apa yang paling ingin diketahui. Catat keputusan, kos yang mungkin berubah dan siapa yang boleh dihubungi. Semak nota bersama.')],
    [tx('分担生活小事','Help with daily needs','Divida tarefas do dia a dia','Bantu urusan sehari-hari','Bantu urusan harian'),
      tx('按对方的习惯准备餐食、交通和休息的地方。让他自己决定哪些事需要帮忙。',
        'Offer help with meals, transport or a quiet place to rest. Let them choose what they want help with.',
        'Ofereça ajuda com refeições, transporte e um lugar tranquilo para descansar. Deixe a pessoa escolher o que prefere fazer sozinha.',
        'Tawarkan bantuan untuk makan, transportasi, dan tempat istirahat. Biarkan pasien memilih bantuan yang diperlukan.',
        'Tawarkan bantuan untuk makanan, pengangkutan dan tempat berehat. Biarkan pesakit memilih bantuan yang diperlukan.')],
    [tx('也给自己留点时间','Make time for yourself','Reserve tempo para si','Luangkan waktu untuk diri sendiri','Luangkan masa untuk diri sendiri'),
      tx('提前找一位能轮换的人。累了就交接一下，安心吃饭、睡觉或出去走走。',
        'Arrange someone to take over when you need a break. Make time to eat, sleep or go for a walk.',
        'Combine com alguém para revezar os cuidados. Reserve tempo para comer, dormir ou caminhar.',
        'Atur giliran dengan orang lain agar Anda punya waktu untuk makan, tidur, atau berjalan sebentar.',
        'Atur giliran dengan orang lain supaya anda sempat makan, tidur atau berjalan seketika.')],
  ]
}


function answers(a:ReportContent,lang:PatientLanguage):Card[] {
  const {budget:b,team:t}=a
  const tx=patientCopy(lang)
  const stage=visitStage(b)
  const review=stage==='consultation'||stage==='planning'
  const phase=phaseCopy(stage,lang)
  const name=keyItem(b,lang)
  const unknown=b.medical.some(row=>!row.cny)
  const extra=b.extras?.find(x=> x.item && !unsuitableAdvice(x.item) && !moneyInText.test(x.item) && x.item.length<80)?.item
  const tech=[t.advancedQuestion,t.advancedAnswer]
  const direct=tech.every((s,i)=>!unsuitableAdvice(s) && !moneyInText.test(s) && !quotedTime.test(s) &&
    s.length<=(i===0?100:345) && s.length>=(lang==='zh'?9:20)) && /[?？]$/.test(tech[0]) && !/[:：]|更贵就|supplementary costs|would you|you may ask/i.test(tech[0]) &&
    !/^\s*(?:[⚠👋]|you (?:can|should) ask|您可问)/i.test(tech[1])
  const estimate=unknown?
    tx('医疗费小计还不含“'+name+'”。把已有资料发给我们，可以先帮你向医院了解这部分费用和可能的额外开支。',
      'The medical subtotal excludes “'+name+'”. Share your records with us and we can ask the hospital about that cost and any extra care you may need.',
      'O subtotal médico não inclui “'+name+'”. Peça por escrito o valor desse item e dos demais itens sem preço antes de planejar o orçamento total.',
      'Subtotal medis belum termasuk “'+name+'”. Minta biaya tertulis untuk item ini dan item lain yang belum memiliki harga sebelum menyusun anggaran lengkap.',
      'Subjumlah perubatan belum termasuk “'+name+'”. Minta harga bertulis untuk perkara ini dan perkara lain yang belum dinyatakan harganya sebelum membuat bajet penuh.'):
    tx('表中按“'+b.standard+'”所列项目估算。请先核对“'+name+'”包括哪些服务，再向医院索取书面报价。生活费另算。',
      'The estimate covers the listed items for “'+b.standard+'”. Ask what “'+name+'” includes and request a written quote. Living expenses are separate.',
      'A estimativa cobre os itens listados para “'+b.standard+'”. Confira o que está incluído em “'+name+'” e peça um orçamento por escrito. A estadia é calculada à parte.',
      'Perkiraan ini mencakup rincian “'+b.standard+'”. Periksa cakupan “'+name+'” dan minta penawaran tertulis. Biaya hidup dihitung terpisah.',
      'Anggaran ini meliputi perkara yang disenaraikan bagi “'+b.standard+'”. Semak skop “'+name+'” dan minta sebut harga bertulis. Kos sara hidup dikira berasingan.')
  const changes=extra ? tx('例如“'+extra+'”只在需要时考虑。', 'For example, “'+extra+'” depends on the assessment. ', 'Por exemplo, “'+extra+'” depende da avaliação. ', 'Misalnya, “'+extra+'” bergantung pada hasil evaluasi. ', 'Contohnya, “'+extra+'” bergantung pada penilaian. ') : ''
  const question=review ?
    tx('初诊时要把所有检查都做一遍吗？','Do I need to repeat every test?','Preciso repetir todos os exames?','Apakah saya harus mengulang semua tes?','Adakah saya perlu mengulang semua ujian?') :
    tx('价格更高的方案更适合我吗？','Would a more expensive option suit me better?','O tratamento mais caro é melhor para mim?','Apakah pilihan yang lebih mahal lebih cocok untuk saya?','Adakah pilihan yang lebih mahal lebih sesuai untuk saya?')
  const answer=review ?
    tx('不必预先重做。把你手头的结果和检查日期带来，医生会判断哪些能直接用、哪些会影响下一步。没有检查也可以先咨询。',
      'You need not repeat tests in advance. Bring any results and dates you have. The clinician can decide what is useful and which tests could change the plan. You can ask for a first visit without records.',
      'Não repita os exames por conta própria. Leve os resultados e datas que tiver. O médico avaliará o que é útil e o que pode mudar o plano. Pode pedir uma consulta mesmo sem exames.',
      'Tidak perlu mengulang tes sebelumnya. Bawa hasil dan tanggal pemeriksaan yang ada. Dokter akan menilai apa yang masih dapat dipakai dan apa yang dapat mengubah rencana. Anda bisa berkonsultasi tanpa hasil pemeriksaan.',
      'Anda tidak perlu mengulang ujian terlebih dahulu. Bawa keputusan dan tarikh ujian yang ada. Doktor akan menilai perkara yang boleh digunakan dan yang mungkin mengubah pelan. Anda boleh bertanya walaupun tiada rekod.') :
    tx('不一定。请医生结合你的情况说明两种方案各自能改善什么、风险和复查安排有何不同。',
      'Not necessarily. Ask what each option could improve for you and how the risks and follow-up differ.',
      'Não necessariamente. Pergunte o que cada opção pode melhorar no seu caso e quais são as diferenças de risco e de acompanhamento.',
      'Belum tentu. Tanyakan apa manfaat tiap pilihan bagi Anda, perbedaan risiko, dan rencana kontrol.',
      'Tidak semestinya. Tanya tentang manfaat setiap pilihan untuk anda, perbezaan risiko dan pelan susulan.')
  const visit=b.stay.length<=185?b.stay:tx('先向门诊确认初诊和解读结果各需多久。','Ask the clinic about the visit and results dates.',
    'Confirme as datas da consulta e dos resultados.','Tanyakan waktu konsultasi dan hasil.','Semak tarikh lawatan dan keputusan.')
  const stay=end(visit,lang)+(lang==='zh'?'':' ')+phase.decision
  return [
    [tx('不会中文，看诊时如何沟通？','How can I communicate at the appointment?','Como posso me comunicar durante a consulta?','Bagaimana cara berkomunikasi saat konsultasi?','Bagaimanakah saya boleh berkomunikasi semasa konsultasi?'),
      tx('预约时告诉接诊方你习惯使用的语言。请对方确认能否安排口译、收费方式，以及哪些已有报告需要翻译。',
        'Tell the clinic your preferred language when booking. Ask whether interpreting is available, what it costs and which reports need translation.',
        'Informe seu idioma ao agendar. Pergunte se há intérprete, quanto custa e quais documentos precisam de tradução.',
        'Sebutkan bahasa pilihan Anda saat membuat janji. Tanyakan ketersediaan dan biaya juru bahasa serta laporan yang perlu diterjemahkan.',
        'Nyatakan bahasa pilihan anda semasa membuat temu janji. Tanya tentang jurubahasa, caj dan laporan yang perlu diterjemahkan.')],
    [tx('这份费用估算包括什么？','What does the estimate cover?','O que a estimativa inclui?','Apa saja yang dicakup perkiraan ini?','Apakah yang diliputi oleh anggaran ini?'),estimate],
    [tx('什么情况下还会另外收费？','What could cost extra?','O que pode ser cobrado à parte?','Kapan ada biaya tambahan?','Apakah yang mungkin dicaj berasingan?'),
      changes+tx('医生建议补查或变更方案时，先问清原因、原费用是否包含、需要另付多少，再决定是否接受。',
        'If the team suggests more tests or a change of plan, ask why, whether it is included and how much you would pay before deciding.',
        'Se a equipe propuser outros exames ou mudar o plano, pergunte o motivo, se há cobertura no orçamento e qual seria o custo adicional.',
        'Jika dokter menyarankan tes tambahan atau perubahan rencana, tanyakan alasannya, apakah sudah termasuk, dan biaya tambahannya sebelum memutuskan.',
        'Jika doktor mencadangkan ujian tambahan atau perubahan pelan, tanya sebabnya, sama ada ia disertakan dan caj tambahan sebelum membuat keputusan.')],
    [tx('选医院时要看哪些条件？','Should I choose a hospital based on a partnership?','Uma parceria deve determinar minha escolha de hospital?','Apakah kemitraan menentukan pilihan rumah sakit?','Adakah kerjasama menentukan pilihan hospital?'),
      tx('先看专科是否对口，再确认接诊条件、可约日期、语言服务和书面费用。即使有合作，也需要医院确认能否接诊。',
        'Start with the right specialty. Check intake criteria, appointment dates, language support and the written estimate. Even with a partnership, the clinic must confirm acceptance.',
        'Priorize a especialidade adequada. Confira critérios, datas, idioma e orçamento escrito. Mesmo com parceria, o hospital precisa confirmar o atendimento.',
        'Utamakan bidang yang sesuai. Periksa syarat penerimaan, jadwal, dukungan bahasa, dan perkiraan tertulis. Walaupun ada kerja sama, penerimaan tetap perlu dikonfirmasi oleh rumah sakit.',
        'Utamakan bidang yang sesuai. Semak syarat penerimaan, tarikh, bantuan bahasa dan anggaran bertulis. Walaupun ada kerjasama, hospital masih perlu mengesahkan penerimaan.')],
    direct ? [tech[0],tech[1]] : [question,answer],
    [tx('回国后怎么接着复查？','How do I continue care back home?','Como continuar o acompanhamento no meu país?','Bagaimana melanjutkan kontrol di negara asal?','Bagaimanakah susulan diteruskan selepas pulang?'),
      tx('离院前拿好书面意见和检查结果，请医生写清下一次复查的时间、项目、当地能做的部分以及出现哪些变化要尽快就医。',
        'Before leaving, request the written plan and results. Ask when to follow up, which checks can be done locally and which changes need prompt care.',
        'Antes de sair, peça o plano e os resultados por escrito. Confirme a data da revisão, os exames que pode fazer onde mora e os sinais que exigem atendimento rápido.',
        'Sebelum pulang, minta rencana dan hasil tertulis. Pastikan waktu kontrol, pemeriksaan yang bisa dilakukan di daerah Anda, dan tanda yang perlu segera ditangani.',
        'Sebelum pulang, minta pelan dan keputusan bertulis. Sahkan tarikh susulan, ujian yang boleh dibuat di tempat anda dan tanda yang memerlukan rawatan segera.')],
    [tx('来华需要预留多久？','How long should I allow in China?','Quanto tempo devo reservar na China?','Berapa lama waktu yang perlu disiapkan di Tiongkok?','Berapa lama perlu berada di China?'),stay],
  ]
}


const attendant = /休息|喘口气|睡眠|轮换|换班|轮流|照顾好自己|给自己|break|rest|sleep|take turns|time for yourself|descans|revez|durma|istirahat|bergantian|tidur|berehat|rehat|bergilir|giliran/i
const serviceRole = [/书面|文字|报告|written|escrit|tertulis|bertulis/i,/视频|面谈|面诊|视像|video|vídeo|langsung|bersemuka/i,/多科|多学科|联合|MDT|multidisc|multidisiplin|several special|pelbagai disiplin|várias especialidades|mais de uma especialidade|berbagai bidang/i]
const concerns=[
  /翻译|语言|口译|英语|沟通|中文|language|interpret|translat|idioma|intérprete|tradu|bahasa|penterjemah|penerjemah/i,
  /钱|价|费用|花费|预算|自费|cost|estimate|budget|fees?|price|charges?|custo|valor|preço|orçamento|estimativa|biaya|tarif|harga|anggaran|caj|kos|bajet/i,
  /费用|变化|另|补查|增加|额外|加项|extra|added|increase|change|additio|unexpected|custos|mudar|cobrad|adiciona|tambahan|berubah|lain|bayaran|kenaikan|kos|dicaj/i,
  /合作|选院|医院|机构|hospital|clinic|centre|center|partner|centro|parceria|clínica|rumah sakit|mitra|klinik|pusat|kerjasama|kerja sama/i,
  /更贵|技术|方案|治疗|适合|手术|如何选|怎么选|是否|需要|一定|检查|种植|放疗|疗效|建议|treat|medical|option|surgery|expensive|technology|better|eligible|suitable|right for|need|appropriate|therapy|CAR[\s‑-]*T|IMRT|technique|recommended|caro|técnica|tratamento|cirurgia|opção|melhor|teknologi|mahal|pilihan|sesuai|rawatan|perawatan|tindakan|prosedur|perlu/i,
  /回国|随访|复查|复诊|回去|当地|回家|follow|back home|return|home country|local|monitor|regress|voltar|retorno|revisão|acompanhamento|pulang|kembali|susulan|tindak lanjut|kontrol/i,
  /停留|出发|多久|时间|行程|天数|周期|来华|多长|旅程|time|trip|travel|stay|duration|long|tempo|dias|viagem|lama|hari|tempoh|perjalanan|jadwal/i,
]

function exclusions(b: Budget, lang: PatientLanguage) {
  const tx=patientCopy(lang)
  const names=b.medical.filter(row=>!row.cny).map(row=>row.item)
  const distinct=Array.from(new Set(names))
  const items=new Intl.ListFormat(lang, {type:'conjunction'}).format(distinct)
  const label=tx('不含'+items,'Excludes '+items,'Não inclui '+items,'Tidak termasuk '+items,'Tidak termasuk '+items)
  if(label.length<=100 && distinct.every(n=>n && !emptyCopy.test(n) && !editorial(n)))return label
  return tx('仍有医疗项目需单独计费，详见明细','Some medical costs are excluded. See the breakdown.',
    'Há despesas médicas à parte. Veja a lista de custos.',
    'Ada biaya medis di luar jumlah ini. Lihat rinciannya.',
    'Ada caj perubatan tambahan. Lihat pecahan kos.')
}

function caption(a:ReportContent,lang:PatientLanguage) {
  const tx=patientCopy(lang)
  const b=a.budget
  const period=b.schedule?.reference
  if(!period) return tx('按面诊后商定的方案安排','Set dates with the specialist','Combine as datas com o especialista','Tentukan jadwal bersama dokter','Tetapkan tarikh bersama pakar')
  if(period.staged || period.healing)
    return tx('阶段间隔，能否回国需另问医生','Interval between stages. Ask whether you can travel.','Intervalo entre etapas. Confirme se pode viajar.','Jeda antartahap. Tanyakan apakah boleh bepergian.','Sela antara peringkat. Tanya sama ada anda boleh pulang.')
  if(period.series) return tx('另计初诊时间，向中心确认每周次数','Allow time for assessment and confirm visits per week','Some a avaliação e confira as visitas por semana','Sisihkan waktu evaluasi dan pastikan frekuensi per minggu','Peruntukkan masa penilaian dan sahkan kekerapan mingguan')
  return tx('仅指治疗阶段，另留初诊时间','Treatment only. Allow time for the first visit.','Apenas tratamento. Reserve tempo para a consulta.','Hanya pengobatan. Siapkan waktu untuk konsultasi.','Rawatan sahaja. Peruntukkan masa untuk konsultasi.')
}

// No generic blocks on the client. Preserve personal, safe wording and
// reconstruct only missing, contradictory or unsubstantiated elements.
export function completeGuide(a:ReportContent,lang:PatientLanguage) {
  const b=a.budget
  if(!b || triageOnly(b) || a.team?.timeline?.length!==4 || !b.medical?.length || !b.stay)return
  const tx=patientCopy(lang)
  const old=b.guide
  const faq=answers(a,lang)
  if(faq[1][1].length>380){
    const item=keyItem(b,lang)
    faq[1][1]=tx('先核对“'+item+'”的收费内容，生活费另算。请以医院书面明细为准。',
      'Check what “'+item+'” includes and ask for a written itemised estimate. Allow separately for living costs.',
      'Verifique o que inclui “'+item+'” e peça um orçamento detalhado. Reserve os custos da estadia à parte.',
      'Periksa cakupan “'+item+'” dan minta rincian tertulis. Hitung biaya hidup secara terpisah.',
      'Semak skop “'+item+'” dan minta pecahan bertulis. Asingkan kos sara hidup.')
  }
  const family=familyCards(lang)
  const services=serviceCards(lang)
  const period=b.schedule?.reference
  const days=period?.staged||period?.healing
  const cycle=period?days ?
    tx('阶段间隔参考','Interval between stages','Intervalo entre etapas','Jeda antartahap','Sela antara peringkat') :
    tx('治疗阶段参考','Treatment period','Período de tratamento','Masa pengobatan','Tempoh rawatan') :
    tx('就诊节奏','Care schedule','Etapas do atendimento','Tahap perawatan','Peringkat penjagaan')
  const base:Cards={
    courseTitle:cycle,
    captions:[
      b.medical.some(x=>!x.cny) ?
        exclusions(b,lang) :
        tx('按本次医疗明细估算，生活费另计','Medical estimate, excluding living costs','Estimativa médica, sem despesas de estadia','Perkiraan medis di luar biaya hidup','Anggaran perubatan tidak termasuk kos sara hidup'),
      tx('初诊及按需补查，治疗另排','Consultation and any tests only','Apenas consulta e eventuais exames','Hanya konsultasi dan tes bila perlu','Konsultasi dan ujian jika perlu sahaja'),
      tx('出发前请确认预约日期','Confirm your appointment before travel','Confirme a consulta antes de viajar','Pastikan janji sebelum berangkat','Sahkan temu janji sebelum bertolak'),
      caption(a,lang),
    ],faq,family,serviceIntro:services,
  }
  const clean=(s:string|undefined,limit:number,min:number)=>!!s && s.length>=min && s.length<=limit &&
    !unsuitableAdvice(s) && !quotedTime.test(s) && !moneyInText.test(s)
  const enough=lang==='zh'?11:25
  const wrongStage=(s:string)=>!!a.pricing?.consultationPair && (interventionAtVisit(s)||addedToVisit(s))
  const used=new Set<string>()
  const result:Cards={...base,faq:faq.map((p,i)=>{
    const prev=old?.faq?.[i]
    // Cost and timing answers must use the current items and schedule.
    // A saved "not included" answer is stale once a source supplies the fee.
    if(!prev || i===6 || prev.some(wrongStage) || used.has(prev[0]) || used.has(prev[1]) ||
       !clean(prev[0],100,5) || !clean(prev[1],380,enough) ||
       !concerns[i].test(prev[0]) || !/[？?]$/.test(prev[0]) ||
       (i===1 && (a.pricing?.visitExample || b.medical.some(row=>!row.cny) ||
         /小计|另行询价|还没有计入|未列价|尚未计入|没有计入|暂未纳入|subtotal|subjumlah|not (?:yet )?(?:priced|counted)|belum (?:dihitung|dikira)|ainda não (?:incluíd|foi)/iu.test(prev[1]))) ||
       (i===3 && /合作医院|合作方|合作关系|partner|parceir|mitra|kerjasama|kerja sama/i.test(prev[1]) && !/接诊|aceit|penerimaan|accept|sahkan/i.test(prev[1])))return p
    used.add(prev[0]); used.add(prev[1])
    return prev
  }),family:family.map((p,i)=>{
    const prev=old?.family?.[i]
    if(!prev || prev.some(wrongStage) || !clean(prev[0],100,2) || !clean(prev[1],380,enough) || used.has(prev[1]) ||
      (i===2 && !attendant.test(prev.join(' '))))return p
    used.add(prev[1])
    return prev
  }),serviceIntro:services.map((s,i)=>{
    const prev=old?.serviceIntro?.[i]
    return prev && clean(prev,175,enough) && serviceRole[i].test(prev)?prev:s
  })}
  if(old?.timingLabels?.length===3 && old.timingLabels.every(v=>clean(v,100,2)))result.timingLabels=old.timingLabels
  if(old?.courseTitle && period && clean(old.courseTitle,100,3) && !/治疗全程|全部疗程|complete treatment|full course/i.test(old.courseTitle))result.courseTitle=old.courseTitle
  const consult=visitStage(b)==='consultation' || visitStage(b)==='planning'
  if (!a.pricing?.visitExample && old?.captions?.[0] && (!consult || !interventionAtVisit(old.captions[0])) && clean(old.captions[0],100,5) && !b.medical.some(row=>!row.cny))result.captions[0]=old.captions[0]
  if(old?.captions?.[3] && (!consult || !interventionAtVisit(old.captions[3])) && period && clean(old.captions[3],100,5) && !/连续住|全程在华|可以回国|can return home/i.test(old.captions[3]))result.captions[3]=old.captions[3]
  if (b.screeningOffers) {
    result.captions[0]=tx('按一套简易基础体检计','One simple basic check-up','Um check-up básico simplificado','Satu paket dasar sederhana','Satu pakej asas ringkas')
    const scope=[b.planComparison,b.standardNote,b.costAdvice].filter(Boolean).join(lang==='zh'?'':' ')
    if(scope.length<=380)result.faq[1][1]=scope
  }
  // The writer and the archive projection share the same typed contract.
  b.guide=guide.parse(result)
  a.team.advancedQuestion=b.guide.faq[4][0]
  a.team.advancedAnswer=b.guide.faq[4][1]
}
