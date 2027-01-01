import { total } from './aningBudget.js'
import { asksAboutStay, asksForAmount, asksReader, assumesPriorTests, faqIssue, englishFaqIssue, replyMatchesTopic, unsupportedNarrativeNumber } from './patientQuestions.js'
import { coreTreatment, operationService } from './serviceScope.js'
import { bookkeepingInstruction, definiteLargest, patientChargeName } from './patientCostText.js'
import { addedToVisit, interventionAtVisit } from './visitStageCheck.js'
import { editorial } from './editorial.js'
import { guide } from './patientGuide.js'
import { inferredDuration, unfinishedSentence, withoutBilledQuantity } from './guideCards.js'
import { patientCopy, phaseCopy, triageOnly, visitStage, type Budget, type PatientLanguage, type ReportContent } from './patientContext.js'

type Card = [string,string]
type Cards = NonNullable<Budget['guide']>
export const emptyCopy = /^(?:[—–. -]*|其他|见上|暂无|待定|不确定|核实条件|核对资料|核实资料|先咨询|先评估|资料|按需|已有|按需安排|有则提供|如有(?:则)?提供|需了解的个人情况|与就诊问题有关的已有材料|直接影响本次判断的病史信息|待解决的问题|关键收费项|变动原因|收费评估受理条件|已有资料|短标题|一句说明|用途，中文十八字内|检查|安排|另计|依据不足|未提供|不适用|未确认|待(?:进一步)?(?:核实|确认)|暂不确定|需面诊|还需面诊|TBD|TBC|n\/?a|pending|unknown|not specified|not provided|a confirmar|belum disahkan|belum dikonfirmasi)[。. ]*$/iu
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
  return blank(text) || !!text && (editorial(text) || bookkeepingInstruction(text) || copiedDraft.test(text) || forcesTests(text) || servicePromise.test(text) || stale.test(text))
}

const end=(text:string,lang:PatientLanguage) => /[。.?!？！]$/.test(text) ? text : text+(lang==='zh'?'。':'.')

export function keyItem(b:Budget,lang:PatientLanguage) {
  // For incomplete totals it is the missing essential item, never a proxy.
  const missing=b.medical.find(row=>!row.cny)
  const item=(missing ?? definiteLargest(b.medical))?.item || b.standard
  if(item.length<=95 && !emptyCopy.test(item))return item
  const tx=patientCopy(lang)
  return missing ? tx('未列价的医疗项目','medical items without prices','itens médicos sem preço','item medis tanpa harga','item perubatan tanpa harga') :
    tx('本次就诊的医疗费','the cost of this visit','o custo desta consulta','biaya kunjungan ini','kos lawatan ini')
}

export function serviceCards(lang:PatientLanguage):string[]{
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

export function familyCards(lang:PatientLanguage): Card[] {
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


// Answer the coverage question with the actual charge lines. A procedure
// name alone does not show whether the visit includes tests or treatment.
// For a long bill select examples across the visit, keeping the principal
// charge if one can be proved. Never silently shorten a service name.
export function coveredServices(b:Budget,lang:PatientLanguage,amount?:string) {
  const tx=patientCopy(lang)
  const rows=b.medical
  // A single visit or package can have a more precise inclusion list
  // than the short charge label. Keep its limit or exclusions intact.
  const ceiling=/(?:最高限价|费用上限|按.{0,30}上限计算|\b(?:price cap|maximum (?:cost|price|fee))\b)/i.test(b.standardNote||'')
  if((rows.length===1 || ceiling) && (lang==='zh'||lang==='en')) {
    const head=amount ? (lang==='zh'?'医疗费预计为 '+amount+'。':'Estimated medical costs are '+amount+'. ') : ''
    const scopes=rows.length===1 ? [b.standardNote,rows[0].note] : [b.standardNote]
    for(const text of scopes) {
      if(!text || text.length<(lang==='zh'?10:22) || head.length+text.length>=380 || unsuitableAdvice(text) ||
        moneyInText.test(text) || quotedTime.test(text) || /(?:不确定|未确认|需确认|要确认|面诊|问清|核对).{0,6}(?:包含|哪些)|包含(?:哪些|项目(?:及|需|有待))|模型|口径|手术情景|model[- ]based|scenario|ask (?:the )?.{0,12}what (?:it|is)/i.test(text))continue
      const scope=/(?:只含|包括|覆盖|(?<![不未])含)(?!哪些|什么|项目需).{2,}|(?:每次上限|费用上限|上限计算).{0,30}不含|\b(?:includes?|covers?|including|excludes?|exclusions?)\b/i.test(text)
      if(scope)return head+end(text,lang)
    }
  }
  const main=definiteLargest(rows)
  const names=rows.map(row=>patientChargeName(row.item.trim().replace(/[。.]+$/,'')))
  const limit=lang==='zh'?100:231
  const full=names.join(', ').length<=limit
  const intervention=(name:string)=>coreTreatment(name) &&
    !/术前|术后|检查|定位|计划|pre[- ]?(?:op|treatment)|tests?|monitoring|follow[- ]?up|imaging|planning|support|early rehab/i.test(name)
  const pick=rows.map((row,i)=>({name:names[i],i,
    priority:row===main?0:intervention(row.item)?1:i===0?2:i===rows.length-1?3:4}))
    .filter(r=>r.name && !copiedDraft.test(r.name) && !moneyInText.test(r.name) && !editorial(r.name) && !emptyCopy.test(r.name))
    .sort((a,b)=>a.priority-b.priority)
  const chosen:typeof pick=[]
  let length=0
  for(const entry of pick) {
    if(!full && chosen.length===4)break
    if(entry.name.length+length>limit)continue
    length+=entry.name.length
    chosen.push(entry)
  }
  const items=chosen.sort((a,b)=>a.i-b.i).map(({name})=>lang==='en'?
    name.replace(/^[A-Z](?=[a-z])/,x=>x.toLowerCase()):name)
  const sample=items.length<rows.length
  const list=!items.length ? keyItem(b,lang) : lang==='zh' && items.length>2
    ? items.join('、') : new Intl.ListFormat(lang,{type:'conjunction'}).format(items)
  const zh=amount?'医疗费预计为 '+amount+'，包括':'本次医疗费包括'
  const en=amount?'Estimated medical costs are '+amount+'. This includes ':'The medical estimate includes '
  return tx(zh+list+(sample?'等项目':'')+'。食宿和市内交通费另列。',
    en+(sample?'services such as ':'')+list+'. Accommodation, meals and local transport are listed separately.',
    'A estimativa médica inclui '+list+'. Hospedagem, alimentação e transporte local são indicados à parte.',
    'Estimasi biaya medis mencakup '+list+'. Biaya penginapan, makan, dan transportasi lokal dicantumkan terpisah.',
    'Anggaran kos perubatan merangkumi '+list+'. Kos penginapan, makanan dan pengangkutan tempatan disenaraikan berasingan.')
}

// The writer has no pricing authority. If the question asks for an amount,
// answer from the same medical rows used in the headline. Reframe the question
// to name this plan, so a combined estimate cannot become a consultation price.
export function estimateCard(b:Budget,lang:PatientLanguage):Card {
  const tx=patientCopy(lang)
  const priced=b.medical.filter(r=>r.cny)
  const missing=priced.length!==b.medical.length
  const range=total(priced)
  const money=(r:number[])=>{
    const digits=[...new Set(r.map(n=>Math.round(n).toLocaleString('en-US')))].join('–')
    return lang==='zh' ? digits+' 元' : 'CNY '+digits
  }
  const amount=range?money(range):''
  if(missing) {
    const question=range
      ? tx('医疗费小计是多少，哪些费用还没包括？','What is the medical subtotal and what does it exclude?',
        'Qual é o subtotal médico e o que fica de fora?', 'Berapa subtotal medis dan apa yang belum termasuk?', 'Berapakah subjumlah perubatan dan apa yang belum termasuk?')
      : tx('还需要了解哪些医疗费用？','Which medical costs should I check?', 'Quais custos médicos devo confirmar?',
        'Biaya medis apa yang perlu saya pastikan?', 'Apakah kos perubatan yang perlu saya semak?')
    const summary=range?tx('已列医疗费小计约 '+amount+'。','The estimated medical subtotal is '+amount+'. ',
      'O subtotal médico estimado é de '+amount+'. ','Perkiraan subtotal medis '+amount+'. ','Anggaran subjumlah perubatan ialah '+amount+'. '):''
    const ask=tx('我们可以帮你向接诊医院了解这些项目的费用。','We can help you ask the hospital for these prices.',
      'Podemos consultar o hospital sobre esses valores.', 'Kami dapat menanyakan biaya ini ke rumah sakit.', 'Kami boleh mendapatkan maklumat kos ini daripada hospital.')
    if(!range) {
      const items=excludedItems(b,lang,220)
      return [question, (items?end(items,lang)+(lang==='zh'?'':' '):'')+ask]
    }
    const excluded=exclusions(b,lang,210)
    const scope=lang==='en' ? excluded.replace(/^Excludes /,'It excludes ') : excluded
    return [question, summary+end(scope,lang)+(lang==='zh'?'':' ')+ask]
  }
  const original=b.guide?.faq?.[1]?.[0]||''
  if(amount && (lang==='zh'||lang==='en') && asksForAmount(original)) {
    const standard=b.standard.trim().replace(/[。.]$/,'')
    const named=b.alternativeCny && standard.length<=60 && !unsuitableAdvice(standard) && !moneyInText.test(standard) && !quotedTime.test(standard)
    const other=b.alternative?.trim().replace(/[。.]$/,'')
    if(named && b.alternativeCny && other && b.alternativeBasis!=='variable' && other!==standard &&
       other.length<=60 && !unsuitableAdvice(other) && !moneyInText.test(other) && !quotedTime.test(other) &&
       /分别|各(?:要|需|多少)|两种|两项|each|both|versus|separately/i.test(original)) {
      const alt=money(b.alternativeCny)
      return lang==='zh' ? ['两种方案分别要准备多少医疗费？',standard+'约 '+amount+'。'+other+'约 '+alt+'。食宿和市内交通费另列。'] :
        ['How much should I budget for each option?',standard+' is estimated at '+amount+'. '+other+' is estimated at '+alt+'. Accommodation, meals and local transport are listed separately.']
    }
    const q=lang==='zh' ? (named?'按“'+standard+'”估算，':'这次就诊，')+'医疗费大约是多少？' :
      named?'How much should I budget for “'+standard+'”?':'How much should I budget for medical care under this plan?'
    const answer=coveredServices(b,lang,amount)
    if(q.length<=100 && answer.length<=380)return [q,answer]
  }
  return [tx('这份费用估算包括什么？','What does the estimate cover?','O que a estimativa inclui?','Apa saja yang dicakup perkiraan ini?','Apakah yang diliputi oleh anggaran ini?'),coveredServices(b,lang)]
}

// Keep a useful clinical explanation when a saved question was written
// from the interviewer's perspective. Do not turn a second travel question
// into the question about suitability.
export function patientQuestion(q:string,lang:PatientLanguage) {
  if(lang==='zh' && /^你问.{3,}[？?]$/.test(q))return q.slice(2)
  if(!asksReader(q))return q
  if(lang==='zh') {
    const pair=q.match(/(?:关注|关心|希望了解|想了解)([^，。？、]{2,22}?(?:与|还是|和)[^，。？、]{2,22}?)(?:在|的?适应[证症]|的?区别|的?差异)/)
    if(pair)return '怎么判断'+pair[1].replace('还是','与')+'哪种更适合我？'
    const condition=q.match(/^((?:如果|若|要是)[^，。？！]{3,36})[，,]/)
    if(condition)return condition[1]+'，我该先确认哪些问题？'
  }
  if(lang==='en') {
    const topic=q.match(/^(?:Do you want to|Would you like to) (?:ask|know|learn) (?:more )?about (.{3,68})\?$/i)?.[1]
    if(topic)return 'Could '+topic+' help in my case?'
  }
  // An interview answer without its original subject cannot safely be
  // attached to a new question. Rebuild both lines from the current visit.
  return ''
}

// Align an answer pair as a unit, before the medical review. A stray
// consultation answer is never a description of a surgical or treatment bill.
export function alignGuideQuestions(a:ReportContent,faq:Card[],lang:'zh'|'en',intake=''){
  const b=a.budget
  const stage=visitStage(b)
  const treatment=stage!=='consultation' && stage!=='planning'
  const zh=lang==='zh'
  const defaults=answers(a,lang)
  const scope=[b.disease,b.standard,...b.medical.map(m=>m.item)].join(' ')
  for (const [i,[question,reply]] of faq.entries()) {
    const problem=!replyMatchesTopic(i,reply,lang,scope,question) ||
      (zh?faqIssue(i,question,reply,scope):englishFaqIssue(i,question,reply,scope+' '+intake,intake))
    if(i===4 && (problem || asksForAmount(question) || [question,reply].some(s=>inferredDuration(s)||quotedTime.test(s)||unfinishedSentence(s,lang)))){
      faq[i]=decisionCard(a,lang,intake)
      continue
    }
    if (i===1) {
      if (!problem && !(treatment && /初诊的?(?:预算|费用)|(?:本次|预算)(?:仅|只)含一次(?:专家|专科|门诊|诊查)|consultation only|(?:initial|first) (?:visit|consultation) (?:cost|budget)/i.test(question+' '+reply)))continue
      const note=b.standardNote?.trim()
      if (note && note.length<=(zh?135:310) && !unsuitableAdvice(note) && !moneyInText.test(note) && !quotedTime.test(note))
        faq[i]=[zh?'本次医疗费估算包含哪些服务？':'What services does this medical estimate cover?',note]
      continue
    }
    // Reuse the same verified contact, cost and appointment guidance as
    // the saved report. The reviewer still sees every complete question.
    if ((problem || i===2 && /具体金额由费用明细提供|refer to the (?:price|cost) table/i.test(reply)) && [0,2,3,5].includes(i)) {
      const fallback=defaults[i]
      if(fallback?.every(s=>s && !unsuitableAdvice(s) && !moneyInText.test(s) && !quotedTime.test(s)))faq[i]=fallback
    }
  }
}

// Eligibility for an operation and the surgical approach are separate
// decisions. A failed indication alone cannot select a more invasive method.
// For lumbar disc surgery see NICE NG59, 1.3.8 and WFNS recommendations.
export function distinguishApproach(a:ReportContent,lang:'zh'|'en'){
  const {team:t,budget:b}=a
  if(!t || !b?.standard || visitStage(b)!=='surgery')return
  const conflates=(s:string)=>/(?:手术指征|手术适应证|保守(?:治疗)?(?:效果|无效|失败)|症状(?:相符|一致|对应)|indication for surgery|surgery is indicated|conservative (?:treatment|care) (?:fails|did not help)|findings match)[^。.!?]{0,85}(?:否则|不然|反之|otherwise|if not)[^。.!?]{0,44}(?:开放(?:手术|术式)?|开刀|开腹|开胸|改做手术|open surgery|open procedure|open approach)/i.test(s)
  const old=b.guide?.faq?.[4]
  const mixed=conflates(t.advancedAnswer||'')
  if(!mixed && !conflates(old?.[1]||''))return
  const zh=lang==='zh'
  const lumbar=/腰椎|腰间盘|lumbar/i.test(b.disease+' '+b.standard) &&
    /椎间盘突出|腰间盘突出|disc (?:herniation|prolapse)|herniated (?:lumbar )?disc/i.test(b.disease+' '+b.standard)
  const question=zh?'医生怎样判断要不要手术、哪种术式合适？':'How does the surgeon decide if I need surgery and which approach fits?'
  const answer=lumbar
    ? zh?'先看影像中的神经受压能否解释症状、查体结果和非手术治疗的效果。若有手术指征，医生再根据突出的位置、范围和神经受压情况比较不同术式的利弊。'
      :'The surgeon first checks whether the scan explains your symptoms, examines you and reviews how non-surgical care has worked. If surgery is indicated, the location and extent of the disc problem help guide the approach.'
    : zh?'先请专科医生比较手术和其他治疗的预期获益与风险。若适合手术，再结合病变位置、范围和身体状况讨论哪种术式更合适。'
      :'First ask the specialist to weigh the expected benefits and risks of surgery against other options. If surgery is appropriate, the location and extent of the problem and your overall health help guide the approach.'
  if(mixed){t.advancedQuestion=question;t.advancedAnswer=answer}
  if(old&&conflates(old[1]))b.guide!.faq[4]=[question,answer]
}

// Reuse the clinical decision already available from the pathway or the
// indication attached to this plan. Never keep half of a mismatched pair.
export function decisionCard(a:ReportContent,lang:'zh'|'en',intake=''):Card{
  const b=a.budget, t=a.team, zh=lang==='zh'
  const scope=[b.disease,b.standard,...b.medical.map(m=>m.item)].join(' ')
  const clean=(s:string)=>!!s && !unsuitableAdvice(s) && !moneyInText.test(s) &&
    !assumesPriorTests(s,intake) && !unsupportedNarrativeNumber(s,scope+' '+intake,intake) &&
    !quotedTime.test(s) && !inferredDuration(s) && !unfinishedSentence(s,lang) &&
    (zh ? /\p{Script=Han}/u.test(s) : !/\p{Script=Han}/u.test(s))
  const primary:Card=[patientQuestion(t.advancedQuestion||'',lang),t.advancedAnswer||'']
  const consult=['consultation','planning'].includes(visitStage(b))
  const q=consult
    ? zh?'这次评估能帮我判断什么？':'What decision can this assessment help me make?'
    : zh?'医生怎样判断这项治疗是否适合我？':'How will the specialist decide whether this treatment suits me?'
  for(const pair of [primary,[q,b.standardDescription||''] as Card]){
    const [ask,reply]=pair
    if(!pair.every(clean)||ask.length>100||reply.length>335||reply.length<(zh?11:25) ||
       !/[?？]$/.test(ask)||asksForAmount(ask)||asksAboutStay(ask)||/[?？]$/.test(reply))continue
    if(zh?faqIssue(4,ask,reply,scope):englishFaqIssue(4,ask,reply,scope+' '+intake,intake))continue
    if(consult && (addedToVisit(reply)||interventionAtVisit(reply)))continue
    return pair
  }
  return [q,consult
    ? zh?'医生会把你的主要困扰和已有资料放在一起看，说明现有结果能回答什么、还缺哪项会改变建议的检查。'
      :'The specialist can discuss your symptoms and any existing results, then explain which further findings could change the recommendation.'
    : zh?'医生会结合病变范围、既往治疗和身体状况，比较预期改善、风险和恢复要求，再与你讨论选择。'
      :'The specialist will weigh the extent of the condition, previous care, expected benefits, risks and recovery needs with you.']
}

function estimateScope(a:ReportContent,lang:'zh'|'en'):Card{
  const zh=lang==='zh'
  const all=a.budget.medical,priced=all.filter(r=>r.cny)
  return [zh?'怎样按这份估算准备费用？':'How should I use this cost estimate?',
    !priced.length ? zh?'请接诊科室按本次服务逐项说明收费和计费次数，再安排就诊。'
      :'Ask the clinic for the cost and number of visits for each service before booking.'
    : priced.length<all.length ? zh?'医疗费小计只含表中已列价的服务，其他项目需按实际安排另行核对。'
      :'The medical subtotal covers only items with prices. Check the remaining fees with the clinic.'
    :zh?'医疗费用按费用表中的就诊项目计算。住宿、交通和餐饮需另外准备。'
      :'The medical estimate covers the care listed in the cost breakdown. Allow separately for accommodation, transport and meals.']
}

// Use the same question and answer as the saved report. This runs before
// clinical review, which checks the entire assembled set, including repairs.
export function planAnswer(a:ReportContent,lang:'zh'|'en',i:number,intake=''):Card|undefined {
  if(i===4)return decisionCard(a,lang,intake)
  const pair:Card|undefined=i===1 && a.budget.standardNote
    ? [lang==='zh'?'本次医疗费估算包含哪些服务？':'What services does this medical estimate cover?',a.budget.standardNote]
    : answers(a,lang)[i]
  const b=a.budget,scope=[b.disease,b.standard,...b.medical.map(m=>m.item),intake].join(' ')
  const names=b.medical.filter(r=>r.cny).map(r=>r.item)
  if(pair?.every(s=>s && !unsuitableAdvice(s) && !moneyInText.test(s) && !quotedTime.test(s)
    && !assumesPriorTests(s,intake) && !unsupportedNarrativeNumber(withoutBilledQuantity(s,names),scope,intake)
    && !unfinishedSentence(s,lang) && (lang==='zh'?/\p{Script=Han}/u.test(s):!/\p{Script=Han}/u.test(s))))return pair
  if(i===1)return estimateScope(a,lang)
}

// Booking support, priced services, exceptions, clinical suitability and
// follow-up already have owners in the report. Build their Q&A before
// asking the writer for text. These lines go through the same semantic
// review as any newly authored lines. Amounts are attached on display.
export function questionsFromPlan(a:ReportContent,lang:'zh'|'en',intake:string,trip:Card){
  const {budget:b,team:t}=a
  if(!b.standard||!b.medical?.length||!t||a.alert||triageOnly(b))return
  const zh=lang==='zh'
  const stage=visitStage(b),visit=stage==='consultation'||stage==='planning'
  const prepared=answers(a,lang)
  const scope=[b.disease,b.standard,...b.medical.map(m=>m.item)].join(' ')
  const charged=b.medical.filter(r=>r.cny).map(r=>r.item)
  function usable(i:number,pair:Card){
    const [question,answer]=pair
    if(!guide.shape.faq.element.safeParse(pair).success || pair.some(s=>unsuitableAdvice(s)||
      assumesPriorTests(s,intake)||unsupportedNarrativeNumber(withoutBilledQuantity(s,charged),scope+' '+intake,intake)||
      moneyInText.test(s)||quotedTime.test(s)||inferredDuration(s)||unfinishedSentence(s,lang)||
      (zh?!/\p{Script=Han}/u.test(s):/\p{Script=Han}/u.test(s))))return false
    if(visit && (addedToVisit(answer)||interventionAtVisit(answer)))return false
    return !(zh?faqIssue(i,question,answer,scope):englishFaqIssue(i,question,answer,scope+' '+intake,intake))
  }
  const use=(i:number,candidates:Card[])=>candidates.find(pair=>usable(i,pair))
  const billed=b.medical.filter(r=>r.cny)
  const names=billed.map(r=>r.chartLabel||r.item).join(zh?'、':', ')
  const costQuestion=zh?'这份医疗预算包括哪些服务？':'Which services does the medical estimate cover?'
  const costs:Card[]=[]
  if(billed.length===b.medical.length){
    if(b.standardNote)costs.push([costQuestion,b.standardNote])
    costs.push([costQuestion,zh?'医疗费按'+names+'估算。食宿和交通单独列出。'
      :'This estimate covers '+names+'. Travel, meals and lodging are separate.'])
  }
  costs.push(estimateScope(a,lang))
  const extra:Card[]=[]
  if(b.costAdvice&&/另|额外|增加|费用|收费|开支|预算|extra|costs?|fees?|charg|price/i.test(b.costAdvice))
    extra.push([zh?'哪些情况会改变这次的费用？':'What might change my costs?',b.costAdvice])
  const selection:Card[]=[]
  if(t.teamOverview && /专科|门诊|医院|医生|科室|科[，。]|team|clinic|specialist|department|surgeon|hospital/i.test(t.teamOverview))
    selection.push([zh?'应该先找哪个专科？':'Which specialist should I start with?',t.teamOverview])
  // The last step owns travel and handover. The follow-up question
  // answers who reviews results at home, without copying that same step.
  const follow:Card=visit
    ? zh?['回国后才能拿到结果怎么办？','离院前问清哪里可以查到报告、由谁解释结果，以及哪些情况需要复诊。带着书面意见和当地医生商量后续安排。']
      :['What if some results are only available after I go home?', 'Ask how to obtain the reports, who will explain them and which findings would require another visit. Share the written opinion with your local doctor.']
    : zh?['回国后怎样接着复查？','请接诊团队在小结里写明复查项目和时间，注明哪些可以在当地做、结果发给谁，以及什么情况需要尽快就医。']
      :['How do I arrange follow-up once I am home?', 'Ask the team to list which checks you can have locally, when they are due, who should review the results and which changes call for prompt care.']
  const recorded=new Set(t.timeline?.map(step=>step.description.trim()))
  const pairs=[prepared[0],use(1,costs),use(2,[...extra,prepared[2]]),
    use(3,[...selection,prepared[3]]),decisionCard(a,lang,intake),
    use(5,[follow,prepared[5]].filter(pair=>!recorded.has(pair[1].trim()))),trip]
  const parsed=guide.shape.faq.safeParse(pairs)
  if(parsed.success)return parsed.data
}

function answers(a:ReportContent,lang:PatientLanguage):Card[] {
  const {budget:b,team:t}=a
  const tx=patientCopy(lang)
  const stage=visitStage(b)
  const review=stage==='consultation'||stage==='planning'
  const phase=phaseCopy(stage,lang)
  const extra=b.extras?.find(x=> x.item && !unsuitableAdvice(x.item) && !moneyInText.test(x.item) && x.item.length<80)?.item
  const tech=[patientQuestion(t.advancedQuestion||'',lang),t.advancedAnswer]
  const direct=!asksAboutStay(tech[0]) && tech.every((s,i)=>!unsuitableAdvice(s) && !moneyInText.test(s) && !quotedTime.test(s) &&
    s.length<=(i===0?100:345) && s.length>=(lang==='zh'?9:20)) && /[?？]$/.test(tech[0]) && !/[:：]|更贵就|supplementary costs|would you|you may ask/i.test(tech[0]) &&
    !/^\s*(?:[⚠👋]|you (?:can|should) ask|您可问)/i.test(tech[1])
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
    [tx('已有的外文报告需要先翻译吗？','How can I communicate at the appointment?','Como posso me comunicar durante a consulta?','Bagaimana cara berkomunikasi saat konsultasi?','Bagaimanakah saya boleh berkomunikasi semasa konsultasi?'),
      tx('先列出手头的报告和检查日期，向接诊科室确认哪些原件可以直接使用、哪些需要翻译。需要口译时，可在预约时一并询问安排和费用。',
        'Tell the clinic your preferred language when booking. Ask whether interpreting is available, what it costs and which reports need translation.',
        'Informe seu idioma ao agendar. Pergunte se há intérprete, quanto custa e quais documentos precisam de tradução.',
        'Sebutkan bahasa pilihan Anda saat membuat janji. Tanyakan ketersediaan dan biaya juru bahasa serta laporan yang perlu diterjemahkan.',
        'Nyatakan bahasa pilihan anda semasa membuat temu janji. Tanya tentang jurubahasa, caj dan laporan yang perlu diterjemahkan.')],
    estimateCard(b,lang),
    [tx('什么情况下还会另外收费？','What could cost extra?','O que pode ser cobrado à parte?','Kapan ada biaya tambahan?','Apakah yang mungkin dicaj berasingan?'),
      changes+tx('医生建议补查或变更方案时，先问清原因、原费用是否包含、需要另付多少，再决定是否接受。',
        'If the team suggests more tests or a change of plan, ask why, whether it is included and how much you would pay before deciding.',
        'Se a equipe propuser outros exames ou mudar o plano, pergunte o motivo, se há cobertura no orçamento e qual seria o custo adicional.',
        'Jika dokter menyarankan tes tambahan atau perubahan rencana, tanyakan alasannya, apakah sudah termasuk, dan biaya tambahannya sebelum memutuskan.',
        'Jika doktor mencadangkan ujian tambahan atau perubahan pelan, tanya sebabnya, sama ada ia disertakan dan caj tambahan sebelum membuat keputusan.')],
    [tx('选医院时要看哪些条件？','How should I compare hospitals for this visit?','Uma parceria deve determinar minha escolha de hospital?','Apakah kemitraan menentukan pilihan rumah sakit?','Adakah kerjasama menentukan pilihan hospital?'),
      tx('先看医院有没有处理你这类问题的专科。我们可以帮你比较接诊条件、可约日期、语言服务和自费预算，接诊安排由医院确认。',
        'Start with a team that treats your condition. We can help you compare intake criteria, appointment dates, language support and costs. Each hospital confirms whether it can see you.',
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

function excludedItems(b: Budget, lang: PatientLanguage,limit:number) {
  const names=b.medical.filter(row=>!row.cny).map(row=>row.item)
  const distinct=Array.from(new Set(names))
  const items=new Intl.ListFormat(lang, {type:'conjunction'}).format(distinct)
  if(items.length<=limit && distinct.every(n=>n && !emptyCopy.test(n) && !editorial(n) && !moneyInText.test(n)))return items
}
function exclusions(b:Budget,lang:PatientLanguage,limit=100) {
  const tx=patientCopy(lang)
  const items=excludedItems(b,lang,limit)||''
  const label=tx('不含'+items,'Excludes '+items,'Não inclui '+items,'Tidak termasuk '+items,'Tidak termasuk '+items)
  if(items && label.length<=limit)return label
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

// Keep a caregiver's practical suggestions. Decisions about changing
// medication belong to the treating team, even if a draft echoed an instruction.
export function companionAdvice(advice:string, lang:PatientLanguage, operation:boolean) {
  if (!operation || (lang!=='zh' && lang!=='en')) return advice
  const zh = lang==='zh'
  const guidance = zh
    ? '可带上日常用药清单，请手术和麻醉团队逐项确认手术前后的用药安排。'
    : 'Bring a list of regular medicines and ask the surgical team to confirm how to take each one before and after the operation.'
  const instruction = zh
    ? /(?:服药|(?:继续|照常|按时|按原.{0,5}|提醒.{0,5})服用|停药|停用.{0,12}药|改量|调整剂量|按(?:原|平时|以往).{0,8}用药|只建议.{0,14}用药)/
    : /\b(?:continue|keep taking|stop|withhold|change|skip|adjust|resume|discontinue|advise|instruct)\b[^.!?]{0,60}\b(?:medications?|medicines?|pills?|doses?|dosing|tablets?|drugs?)\b/i
  if (!instruction.test(advice)) return advice
  const statements = advice.split(/(?<=[。？！；;]|[.!?](?=\s|$))\s*/u)
  const keep = statements.filter(s=>!instruction.test(s) && s!==guidance)
  const action = /用药清单|medication list|list of (?:regular )?medicines/i.test(keep.join(' '))
    ? zh ? '请手术和麻醉团队逐项确认手术前后的用药安排。'
      : 'Ask the surgical team to confirm how to take each medicine before and after the operation.'
    : guidance
  return [...keep.map(s=>s.replace(/[；;]$/,zh?'。':'.')),action].join(zh?'':' ')
}

// The pathway has already answered the individual daily-care question.
// Use that answer only within this case. The companion can record the
// clinical decision and arrange breaks without inventing another history.
function takingVisitNotes(s:string){
  // The object of the note matters. Tracking symptoms at home to show a
  // clinician later is daily support, even if both actions mention a doctor.
  const chart=/记下|记住|帮记|笔记|记录|写下|整理|\b(?:not(?:e|es|ing)|writ(?:e|ing) down|record(?:ing)?|jot(?:ting)? down|keep track)\b/iu
  const advice=/医嘱|(?:医生|医师|专科|门诊|医护)(?:的|给出|提到|提出|提供|交代|所说|建议|意见|答复|解释)|问诊(?:时|中)|面诊(?:时|中)|就诊(?:时|中)|问题清单|\b(?:(?:doctor|clinician|specialist|surgeon)(?:['’]s|s['’]) (?:plan|answers?|advice|instructions?|comments?|recommendations?)|advice|recommendations?|questions?|during the (?:visit|consultation|appointment))\b/iu
  const home=/交通|接送|陪同走动|饮食|餐食|住宿|日常|每日|每天|服药|用药时间|症状|疼痛|麻木|\b(?:daily|symptoms?|pain|meals?|transport|rides?|mobility|housing|accommodation|medication schedule)\b/iu
  return !home.test(s) && s.split(/[，。；,;.!?]/u).some(clause=>chart.test(clause)&&advice.test(clause))
}
export function companionPlan(a:ReportContent,lang:'zh'|'en'){
  const daily=a.team.family?.trim()
  if(daily && daily.length<=335 && daily.length>=(lang==='zh'?12:35) &&
    !unsuitableAdvice(daily) && !quotedTime.test(daily) && !moneyInText.test(daily) &&
    !inferredDuration(daily) && !unfinishedSentence(daily,lang) &&
    (lang==='zh'?/\p{Script=Han}/u.test(daily):!/\p{Script=Han}/u.test(daily))){
    const cards=familyCards(lang)
    // A single companion suggestion can describe help in the consulting
    // room. Keep it in that card and leave practical assistance distinct.
    if(takingVisitNotes(daily)){
      cards[0][1]=daily
      return cards
    }
    cards[1][1]=daily
    if(a.budget?.standard){
      const visit=['consultation','planning'].includes(visitStage(a.budget))
      cards[0][1]=visit
        ? lang==='zh'?'问诊时帮忙记下哪些问题已经有了答案、哪些还要等结果，离开前问清何时能再和医生沟通。'
          :'During the visit, note which questions were answered and which depend on further results. Ask how to reach the team afterwards.'
        : lang==='zh'?'帮忙记下医生认为哪种方案合适、理由是什么，再一起核对哪些步骤要在中国完成、哪些可以回家后安排。'
          :'Write down which option the doctor recommends and why. Ask which steps would need to take place in China and which could be arranged closer to home.'
    }
    return cards
  }
}

// The submitted row is an indivisible title/advice pair. A malformed
// companion tip cannot discard two valid ones or shift their topics.
export function companionCards(value:unknown,a:ReportContent,lang:'zh'|'en'){
  if(!Array.isArray(value)||value.length!==3)return value
  const pairs=value.map(row=>guide.shape.family.element.safeParse(row))
  if(!pairs.some(row=>row.success))return value
  const fallback=companionPlan(a,lang) ?? familyCards(lang)
  return pairs.map((row,i)=>row.success?row.data:fallback[i])
}

// Preserve safe, personal wording and reconstruct only missing,
// contradictory or unsubstantiated elements.
// Build candidates without parsing a whole report or modifying approved
// sections. The editor may only need one of these independent fields.
export function guideDefaults(a:ReportContent,lang:PatientLanguage):Cards {
  const b=a.budget
  const tx=patientCopy(lang)
  const faq=answers(a,lang)
  const family=familyCards(lang)
  const services=serviceCards(lang)
  const period=b.schedule?.reference
  const days=period?.staged||period?.healing
  const cycle=period?days ?
    tx('阶段间隔参考','Interval between stages','Intervalo entre etapas','Jeda antartahap','Sela antara peringkat') :
    tx('治疗阶段参考','Treatment period','Período de tratamento','Masa pengobatan','Tempoh rawatan') :
    tx('就诊节奏','Care schedule','Etapas do atendimento','Tahap perawatan','Peringkat penjagaan')
  return {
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
}

export function completeGuide(a:ReportContent,lang:PatientLanguage) {
  const b=a.budget
  if(!b || triageOnly(b) || a.team?.timeline?.length!==4 || !b.medical?.length || !b.stay)return
  if(lang==='zh'||lang==='en')distinguishApproach(a,lang)
  const tx=patientCopy(lang)
  const old=b.guide
  const period=b.schedule?.reference
  const base=guideDefaults(a,lang)
  const {faq,family,serviceIntro:services}=base
  const clean=(s:string|undefined,limit:number,min:number)=>!!s && s.length>=min && s.length<=limit &&
    !unsuitableAdvice(s) && !quotedTime.test(s) && !moneyInText.test(s)
  const enough=lang==='zh'?11:25
  const wrongStage=(s:string)=>!!a.pricing?.consultationPair && (interventionAtVisit(s)||addedToVisit(s))
  const used=new Set<string>()
  const result:Cards={...base,faq:faq.map((p,i)=>{
    const original=old?.faq?.[i]
    if(!original || i===6 || (i!==4 && asksReader(original[0])) ||
       (i===4 && asksAboutStay(original[0])) || (i===1 && asksForAmount(original[0])))return p
    const prev:Card=[i===4 ? patientQuestion(original[0],lang) : original[0],original[1]]
    // Inclusions and contingent charges have their own adjacent questions.
    if (i===1 && b.medical.every(row=>row.cny) &&
        /另(?:外)?收|额外|另外付|另计|extra|additional|separate(?:ly)?|not included/i.test(prev[0]) &&
        /包含|包括|覆盖|include|cover/i.test(prev[0]) && (lang==='zh' || lang==='en'))
      prev[0]=lang==='zh'?'本次预算包含哪些服务？':'What does this estimate cover?'
    // Cost and timing answers must use the current items and schedule.
    // A saved "not included" answer is stale once a source supplies the fee.
    if(prev.some(wrongStage) || used.has(prev[0]) || used.has(prev[1]) ||
       ((lang==='zh'||lang==='en') && !replyMatchesTopic(i,prev[1],lang,[b.standard,b.disease].join(' '),prev[0])) ||
       !clean(prev[0],100,5) || !clean(prev[1],380,enough) ||
       !concerns[i].test(prev[0]) || !/[？?]$/.test(prev[0]) ||
       (i===1 && (a.pricing?.visitExample || b.medical.some(row=>!row.cny) ||
         /能信|可信度|可不可信|靠不靠谱|能不能信|how (?:reliable|accurate|trustworthy)|can I trust/i.test(prev[0]) ||
         /小计|另行询价|还没有计入|未列价|尚未计入|没有计入|暂未纳入|subtotal|subjumlah|not (?:yet )?(?:priced|counted)|belum (?:dihitung|dikira)|ainda não (?:incluíd|foi)/iu.test(prev[1]))) ||
       (i===3 && /合作医院|合作方|合作机构|合作关系|平台是什么关系|partner|parceir|mitra|kerjasama|kerja sama/i.test(prev.join(' '))))return p
    used.add(prev[0]); used.add(prev[1])
    return prev
  }),family:family.map((p,i)=>{
    const prev=old?.family?.[i]
    if(!prev || prev.some(wrongStage) || !clean(prev[0],100,2) || !clean(prev[1],380,enough) || used.has(prev[1]) ||
      (i===1 && prev[0]===p[0] && takingVisitNotes(prev[1])) ||
      (i===2 && !attendant.test(prev.join(' '))))return p
    used.add(prev[1])
    prev[1] = companionAdvice(prev[1], lang, operationService.test(b.standard))
    return prev
  }),serviceIntro:services.map((s,i)=>{
    const prev=old?.serviceIntro?.[i]
    return prev && clean(prev,175,enough) && serviceRole[i].test(prev)?prev:s
  })}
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
