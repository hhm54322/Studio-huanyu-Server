import { alignContactStep, promisesRecordReview } from './guideCards.js'
import { immediateLoad, impliesSingleTrip } from './clinicalDetails.js'
import { repeatsService } from './briefOpening.js'
import { asksForRemoteReview, noPriorTesting, patientQuestions, reviewBeforeTravel } from './patientQuestions.js'
import { compareRestorations, restorationSteps } from './implantSite.js'
import { caseFacts } from './caseFacts.js'
import { discussionTopic, groundPreparation } from './visitRecords.js'
import { opinionService } from './comparisonScope.js'
import { addedToVisit, interventionAtVisit } from './visitStageCheck.js'
import { consultationFollowUp } from './consultationFollowUp.js'
import { withoutInstructions } from './editorial.js'
import { consultationLabel, consultationTerms, receiptClaim } from './knowledgeScope.js'
import { visitOpening } from './visitOpening.js'
import { dentalDecision, preservationVisit } from './dentalVisit.js'
import { needsAntecedent, recoverPurpose } from './clinicalPurpose.js'
import { careDirection } from './careDirection.js'
import {
  conditional, copiedDraft, emptyCopy, forcesTests, keyItem, precondition, quotedTime, unsuitableAdvice,
} from './guideReview.js'
import { patientCopy, phaseCopy, triageOnly, treatmentStage, visitStage, type PatientLanguage, type ReportContent } from './patientContext.js'
import type { GeneratedReport } from './types.js'

type Team=ReportContent['team']
type Material=Team['preparation'][number]

// A question can assert a history even when its answer is accurate.
// Keep the decision and remove a past-tense premise unless the intake
// actually links the events. Mere proximity is not temporal evidence.
const sequence=/确诊后|检查后|术[前后]|复发[前后]|治疗[前后]|(?:化疗|放疗|手术|回输|移植|换药|停药|出院|诊断)(?:以|之)?[前后]|\b(?:after|before|since|following|prior to|subsequently|then)\b/iu
const completed=/换过|换了|用过|做过|做了|接受过|经历过|出现过|曾经|已经|先后|确诊为|[^没未]服用了|\b(?:had|underwent|tried|switched|received|was diagnosed|completed|started|developed|changed|took)\b/iu
export function unsupportedSequence(text:string,request:string) {
  if(!text||!sequence.test(text)||!completed.test(text))return false
  const key=(s:string)=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase()
  const source=key(request)
  return text.split(/[。！？!?;；\n]/u).some(sentence=>{
    const link=sentence.match(sequence), event=sentence.match(completed)
    if(!link||!event||/^(?:如果|假如|若|例如|如有|if |suppose )/iu.test(sentence.trim()))return false
    if(/\b(?:be|being|to be)\s+$/iu.test(sentence.slice(0,event.index)))return false
    const start=Math.min(link.index!,event.index!)
    const end=Math.max(link.index!+link[0].length,event.index!+event[0].length)
    return !source.includes(key(sentence.slice(start,end)))
  })
}

export function alignDecisionFacts(a:ReportContent,lang:'zh'|'en',request:string,hasRecords=false){
  const t=a.team,b=a.budget,zh=lang==='zh',stage=visitStage(b)
  // Attachments may support additional history not in the typed question.
  if(!hasRecords)groundPreparation(a,lang,request,caseFacts(request))
  if(stage==='implant'){
    compareRestorations(b,lang)
    restorationSteps(b,t,lang,patientQuestions(request).some(q=>q.name==='visits'))
  }
  const visit=stage==='consultation'||stage==='planning'
  const question=visit
    ? zh?'这次评估能帮我判断什么？':'What can I learn from this assessment?'
    : zh?'医生会根据哪些情况判断我是否适合这项治疗？':'How will the specialist decide if this treatment is right for me?'
  function clarify(q:string){
    if(!unsupportedSequence(q,request))return q
    const last=q.split(/[,，。;；]\s*/u).at(-1)?.trim()
    return last&&last!==q&&!completed.test(last)&&/[?？]$/u.test(last)&&
      (zh?/如何|怎样|哪些|是否|什么|哪项|怎么/.test(last):/^(?:what|how|which|would|can|could|will)\b/i.test(last))
      ? (zh?last:last[0].toUpperCase()+last.slice(1)) : question
  }
  const concern=t.advancedQuestion
  if(concern)t.advancedQuestion=clarify(concern)
  const old=b.guide?.faq?.[4]
  if(old?.[0])old[0]=clarify(old[0])
  // Availability of a treatment is not recruitment to a trial. The
  // professional review describes the requested care and only that care.
  if(t.upgrade && /入组|招募|enrol(?:l)?(?:ing|ed|ment)?\b|recruitment/iu.test(t.upgrade)&&
    !/试验|临床研究|入组|\b(?:trial|clinical study|enrol\w*)\b/iu.test(request))
    t.upgrade=zh?'专业评估可以结合病历，说明哪些结果会影响治疗选择、需要补充哪些资料，以及不同安排的费用差别。':
      'A professional review can identify which findings affect your options, what information is missing and how the costs differ.'
  const phase=phaseCopy(stage,lang)
  if(t.duration&&impliesSingleTrip(t.duration))t.duration=phase.decision
  if(b.planComparison&&impliesSingleTrip(b.planComparison)&&!immediateLoad.test([b.standard,b.alternative].join(' ')))
    b.planComparison=phase.decision
  if(a.world?.interpretation?.some(impliesSingleTrip))
    a.world.interpretation=a.world.interpretation.map((line,i)=>impliesSingleTrip(line)?i===1?phase.outcome:phase.decision:line)
}

const missing = (value?:string) => !value?.trim() || emptyCopy.test(value.trim())
const datesOrPromises = /固定(?:会诊|治疗)|一周内|现成号源|全程陪同|全程负责|可直接安排|快速通道|签证邀请|无需等待|协助预约成功|我们(?:将|会)为你安排|一定能|肯定能|会在多学科|同时为你|全体参与|第一时间安排|免排队|签证保证|签证担保|挂号成功|免(?:重做|复查)|[0-9]+\s*(?:个月|次照射|次放疗|次化疗|次治疗|次手术|次注射|次回输|次复诊|次来华|次赴华)|(?:will be (?:scheduled|accepted|admitted)|within (?:the first|one|two)|a guaranteed|appointment guaranteed|guaranteed admission|visa invitation|same-day surgery|sem espera|agendamento garantido|pasti bisa|dijamin|pasti diterima)/i
const alternatives = /基准情景|主路径|高配方案|费用口径|当前口径|该口径|本口径|计价口径|本次口径|需求口径|模型估计|模型情景|模型给出|历史样例|默认推荐|按模型|默认方案|技术锁定|技术实力|不诊断不承诺|默认选择|按需触发|清空价|填补|真实流程|本轮|本例为测试|本病例|患者诉求|这位患者|个案请|技术最|你必须|请患者|本例采用|待院方核对|待院方确认|请核实|to be verified|baseline scenario|model scenario|pricing basis|default (?:scenario|plan)|the user |this patient |as an AI|paciente deverá|pasien ini |pesakit ini /i
const unsupported = /[¥￥$£]|(?:CNY|USD|JPY|RMB)\s*\d|[0-9.,]+\s*(?:万美元|万[元美]|人民币|美元|元|%|％)|\d{4}\s*年[0-9]{1,2}月|省[下去]?\d|(?:[0-9,]{4,})[多+ ]*(?:人次|人|例)|[0-9]\s*(?:-|至|~|‒|–)\s*\d(?:天|周|个?月|次)/i
const workupOnly = /治疗后回国|治疗期间|治疗后按|术后护理|负责手术|安排手术|执行照射|疗程期间|术前准备|入院治疗|pós[- ]operatóri|internação e tratamento|after your treatment|during your stay for treatment|recovery after surgery|setelah perawatan selesai|selepas rawatan selesai|切除术后|手术当天|术后拆线|术后换药|手术住院|入院手术|实施手术|接受手术|住院手术|放疗期间|疗程结束|完成治疗|完成手术|接受放疗|术后出院|重建术后|需要住院|手术后回国|手术后首次|术后伤口|手术安排妥|需先安排治疗|完成回输|discharge after surgery|after (?:your |the )?(?:surgery|infusion|operation)|postoperative wound|during (?:your )?radiotherapy|during chemotherapy|após a cirurgia|durante o tratamento|setelah operasi|selepas pembedahan/i
const directOrder = /(?:把|将).{0,32}(?:带齐|发给我们|寄来)|带齐资料|先做(?:口腔|口内|CBCT|CT|MRI|影像|核磁|验血|病理|抽血|活检|检查|全套|血常规)|先(?:在当地|自行)(?:查|做|补)|(?:术后|治疗后)回国|先提交(?:全部|完整|病历|报告)|请先(?:上传|发给|寄送)|出发前必须|今天就(?:去做|提交)|(?:have|obtain) .{0,32} (?:first|before (?:booking|travelling))|precisamos primeiro|deve primeiro fazer/i
const unsafeAction = /先(?:做|行|备|带全|拍|检查|完成|提交|上传|补|取得|送检|寄送)|再安排(?:来华|行程|就诊)|才能(?:来华|初诊|预约)|需(?:先|提前|全部)(?:做|完成|补齐|提交|提供|明确|备齐|拍)|(?:病理|化验|资料|检查|分期).{0,13}(?:齐备|齐全|补齐|备好)|出发前.{0,18}(?:送|上传|须|完成|必须|要做好)|预约前务必|没有.{1,12}(?:就不能|不能来华)|到院前确诊|门诊前完成|需带齐|影像齐全|只有.{0,20}才能初诊|必备|需做齐|必须携带|提交后再|须有|必须有|把.{0,12}(?:交给我们|提交|传给我们)|准备齐|upload .{0,38}before|first obtain|before travel.{0,24}(?:complete|submit|obtain)|mandatory before|must be (?:completed|sent|done)|send (?:in|your) (?:the |all )?(?:slides|MRI|reports|original|scan)|obrigatóri|envie todos|harus dilakukan|wajib dibawa|hantar semua/i
const obviousDraft=/^值得(?:先做)?进一步(?:来华)?评估|只有.{1,24}的主诉|优势是|限制是|技术成熟|路径成熟|国内可|^It is worth further|^Worth further|全跟着错|错一步|一次把两|确保都|带过来|把关人|会有专人|安排翻译|Arranges? (?:appointments?|interpreters?)|always ensures?|^(?:Awab\b|Vier para|Worth\b|你好，?QA)|⚠|错误命名|来华治疗完全可行|性价比|最要紧的|刚确诊.{1,9}绝大多数|⻢|⻜|⻅|⽅|⾏|⻬|⼀|⼿|⼤|⽬|⾝|⼼|⼝|病理上写|五道关|要过.{1,3}关|这是我们|在国内可获得|提前准备签证|Peringkat\s*belum\s*disahkan/i
const notReady=(value:string|undefined,review:boolean)=> unsuitableAdvice(value) || !!value && (datesOrPromises.test(value) ||
    directOrder.test(value) || unsupported.test(value) || obviousDraft.test(value) || quotedTime.test(value) || alternatives.test(value) ||
    (review && workupOnly.test(value)) || (unsafeAction.test(value)&&!conditional.test(value)))

export function basicMaterials(ln: PatientLanguage): Material[] {
  const tx=patientCopy(ln)
  return [
    [tx('已有检查结果','Existing results','Resultados disponíveis','Hasil pemeriksaan yang ada','Keputusan ujian sedia ada'),
      tx('如有，带上日期和原报告，便于比较变化。','Bring any reports with dates so the clinician can compare changes.','Se tiver exames, leve os laudos com as datas para comparar a evolução.','Bawa hasil bertanggal jika ada agar dokter dapat menilai perubahan.','Bawa laporan bertarikh jika ada untuk membandingkan perubahan.')],
    [tx('症状变化','Symptom history','Evolução dos sintomas','Perubahan gejala','Perubahan gejala'),
      tx('记下什么时候开始、最近有什么不同。','Note when symptoms started and what has changed.','Anote quando os sintomas começaram e o que mudou.','Catat kapan gejala mulai dan perubahannya.','Catat bila gejala bermula dan apa yang berubah.')],
    [tx('以往就诊记录','Previous care','Atendimentos anteriores','Riwayat perawatan','Rawatan terdahulu'),
      tx('如有，带上之前的诊断、治疗和复诊意见。','Bring any previous diagnoses, treatment summaries or follow-up notes.','Leve os diagnósticos, resumos de tratamento ou recomendações que tiver.','Bawa diagnosis, ringkasan pengobatan, atau catatan kontrol jika ada.','Bawa diagnosis, ringkasan rawatan atau nota susulan jika ada.')],
    [tx('用药和过敏情况','Medicines and allergies','Medicamentos e alergias','Obat dan alergi','Ubat dan alahan'),
      tx('可拍下药盒，并说明有过哪些过敏反应。','You can take photos of the packaging and list previous allergic reactions.','Fotografe as embalagens e anote as reações alérgicas que já teve.','Foto kemasan obat dan catat reaksi alergi yang pernah dialami.','Ambil gambar bungkusan ubat dan catat reaksi alahan terdahulu.')],
    [tx('想问的问题','Your questions','Suas perguntas','Pertanyaan Anda','Soalan anda'),
      tx('先写下最希望医生帮你解决的一件事。','Write down the one issue you most want the visit to resolve.','Anote a dúvida mais importante que gostaria de esclarecer.','Tuliskan hal utama yang ingin Anda tanyakan kepada dokter.','Catat perkara utama yang ingin ditanya kepada doktor.')],
  ].map(([title,description])=>({title,description}))
}

function optionalMaterial(raw:string,lang:PatientLanguage) {
  const text=raw?.trim() || ''
  if(conditional.test(text))return text
  switch(lang){
    case 'en':return text.replace(/^(?:you (?:can )?)?bring (?!what |any |available |existing |if )/i,'If available, bring ')
    case 'zh':return text.replace(/^(?:请|你)?(?:提供|带上|携带|带来)(?!已有|现有)/,'如有，可带上')
    case 'pt':return text.replace(/^(?:traga|leve) (?!se |os que |o que )/i,'Se tiver, leve ')
    case 'id':return text.replace(/^(?:membawa|bawa) /i,'Jika ada, bawa ')
    case 'ms':return text.replace(/^(?:sediakan|bawa) /i,'Jika ada, bawa ')
  }
}

// The optional row is a list of useful material, never a second medical
// history. Use the selected headings. Keep an explicit invitation or an
// additional structured record/purpose pair when it supplies new material.
function optionalList(text:string,lang:PatientLanguage) {
  if(lang!=='zh'&&lang!=='en')return true
  const invitation=lang==='zh' ? /^(?:有则提供|如有[，, ]*(?:可|请)?(?:带上|提供|提交))/ :
    /^if available,? (?:you (?:can|may) )?(?:provide|send|submit|bring|include|add) /i
  return invitation.test(text) || text.split(' · ').every(pair=>/^[^—。！？.!?]{1,80} — .+$/u.test(pair))
}

function reviewMaterials(t:Team,lang:PatientLanguage,review:boolean,request:string) {
  const tx=patientCopy(lang)
  const generic=basicMaterials(lang)
  const seen=new Set<string>()
  const rows=t.preparation??[]
  const selected:Material[]=[]
  for(const row of rows){
    let title=row.title?.trim()
    if(missing(title)||copiedDraft.test(title)||quotedTime.test(title)||/^(?:必交|必须|必带|必做|资料[一二三四五1-5])|过关|全身检查清单|材料齐备/.test(title))continue
    title=title.replace(/^(?:请提供|请提交|必须提供|建议补做|出发前必备)[：: ]*/,'')
    if(!title||seen.has(title))continue
    seen.add(title)
    // Keep the purpose of each record without requiring a new test before a visit.
    const text=optionalMaterial(row.description,lang)
    let description=text
    const document=/CT|MRI|病理|检查|影像|检验|报告|化验|切片|片子|牙片|牙模|超声|彩超|磁共振|血常规|眼底|血压|测量|分期|血糖|活检|X线|心电|^病历|胶片|[^a-z]DNA|image|scan|report|film|biops|result|pathology|slides?|medical records|laboratory|exames?|imagens?|laudos?|resultado|relatório|ujian|imej|hasil|laporan|pemeriksaan|keputusan|pencitraan|pengimejan|radiograf/i.test(title)
    const cost=/签证|保险|支付|付款|护照|身份证|\bvisa\b|passport|passaporte|paspor|pasport|pagamento|payment|bayaran|pembayaran/i.test(title)
    if(cost || notReady(text,review) || /必交|必做|必备|唯一|原件一定|医院要复核|近期内做|上次检查过期|^你提交|^病人|一份不漏|^you bring|^must|^required|^provide |^bring (?:your|the)|^membawa |^sediakan |^traga |^leve o /i.test(text)){
      description=cost ? tx('先问接诊方登记和自费结算需要哪些证件。','Ask which documents are needed for registration and self-payment.','Pergunte quais documentos são necessários para cadastro e pagamento particular.','Tanyakan dokumen untuk pendaftaran dan pembayaran mandiri.','Tanya dokumen untuk pendaftaran dan bayaran sendiri.') :
        document ? tx('如已有，带上原报告和日期，便于医生判断是否需要补查。','If available, bring the dated original. The clinician can assess whether more tests would help.',
          'Se tiver o documento, leve o original com data. O médico avaliará se precisa de outros exames.',
          'Bawa laporan asli bertanggal jika ada. Dokter akan menilai apakah tes tambahan diperlukan.',
          'Bawa laporan asal bertarikh jika ada. Doktor akan menilai keperluan ujian tambahan.') :
        tx('简单记录你记得的情况，不清楚的部分可在面诊时说明。','Note what you know and tell the clinician if anything is unclear.',
          'Anote o que souber e indique na consulta o que falta esclarecer.','Catat yang Anda ketahui dan jelaskan hal yang belum pasti saat konsultasi.',
          'Catat apa yang anda ketahui dan nyatakan perkara yang belum jelas semasa konsultasi.')
    }
    if(document && !cost && !conditional.test(title+' '+description) && !/^(?:如有|已有|既往|现有|Existing|Previous|If available|Se tiver|Se disponíveis|Jika ada|Bila ada)/i.test(title)){
      const prefix=tx('如有','If available','Se tiver','Jika ada','Jika ada')
      title=prefix+' · '+title
    }
    selected.push({title,description})
  }
  for(const row of generic){
    if(selected.length>=5)break
    if(!selected.some(m=>m.title.endsWith(row.title)))selected.push(row)
  }
  t.preparation=selected.slice(0,5)
  const documents=t.preparation.filter(r=>!/(?:签证|支付|报销|身份|护照|语言|食宿|预约|保险|症状|病程|问题|诉求|期望|目标|疑问|用药|过敏|药物|时间线|history|questions?|goals?|medicine|medication|allerg|symptom|concern|visa|passport|pergunt|objetivos?|sintomas?|medicament|gejala|ubat|obat|soalan|pertanyaan|alih bahasa)/i.test(r.title))
    .filter(r=>lang!=='zh'&&lang!=='en'||!discussionTopic(r.title))
    .map(r=>r.title.replace(/^(?:如有|If available|Se tiver|Jika ada)\s*·\s*/i,''))
  const existing=documents.slice(0,2).join(tx('、',', ',', ',', ',', '))
  const evidence=documents.find(d=>d.length<=80 && !notReady(d,review) && !conditional.test(d) && !/^(?:Existing results|Resultados disponíveis|Hasil pemeriksaan yang ada|Keputusan ujian sedia ada)$/i.test(d) &&
      !/(?:^如|^若|^已提交|^请|必|带齐|既往[和及]现在|个人|原件|身份|预约|[，；。:：;!?？]|^if |^bring |^se |^leve |^jika |^bawa )/i.test(d) &&
      /片|影像|报告|检查|镜检|病理|化验|病历|超声|记录|清单|分期|肿瘤|磁共振|MRI|CT|PET|ECG|X[- ]?ray|ultras|scan|image|report|record|slide|imaging|biop|pathol|patolog|laborat|hasil|laporan|ujian|imej|citra|sinar|pemeriksaan|gambar|rekod|catatan|laudo|exame|imagens|relató|radiograf|panorâm|ressonância/i.test(d))
  if(!t.requiredRecords || !conditional.test(t.requiredRecords) || notReady(t.requiredRecords,review) ||
      /如果有“(?:已[有做]|现有|如有)|If you have “(?:existing|if available|your )/i.test(t.requiredRecords) ||
      precondition.test(t.requiredRecords) || unsafeAction.test(t.requiredRecords) || t.requiredRecords.length>275 ||
      /申请收费评估|缺项|缺少.{0,18}受理|请先确认可提供|^(?:Before (?:requesting|applying|a paid)|Tell us what records|请先说明手头有哪些资料)/i.test(t.requiredRecords)) {
    // A record already discussed in the preparation section is a useful
    // starting point. Never turn a work-up into a pre-visit requirement.
    const start=evidence ? tx('手头有'+evidence+'的话，可先请我们确认这些资料是否够用。','Tell us about any records you have. We can check whether the specialist needs “'+evidence+'” to review your case. ',
      'Se já tiver “'+evidence+'”, pergunte se isso ajuda a esclarecer sua dúvida. ',
      'Jika Anda memiliki “'+evidence+'”, tanyakan apakah informasi ini dapat membantu menjawab pertanyaan Anda. ',
      'Jika anda mempunyai “'+evidence+'”, tanya sama ada maklumat ini boleh membantu menjawab soalan anda. ') :
      tx('告诉我们你最想弄清什么、手头有哪些资料。','Tell us your main question and what records you have. ',
        'Diga qual é a sua dúvida e que documentos possui. ','Sampaikan pertanyaan utama dan dokumen yang Anda miliki. ',
        'Beritahu kami soalan utama dan rekod yang anda ada. ')
    t.requiredRecords=start+tx('付款前确认能否受理、你会收到什么和费用。','Confirm acceptance, what you will receive and the fee before paying.',
      'Antes de pagar, confirme se o caso pode ser aceito, o que vai receber e o preço.',
      'Sebelum membayar, pastikan kasus Anda dapat diterima, apa yang akan Anda peroleh, dan biayanya.',
      'Sebelum membayar, sahkan penerimaan kes, perkara yang akan diterima dan cajnya.')
  }
  // The intake never includes a written order requiring new tests for the trip.
  delete t.requiredTests
  t.optional=withoutInstructions(t.optional || '')
  t.background=withoutInstructions(t.background || '')
  if((lang==='zh'||lang==='en')&&noPriorTesting(request)){
    // Absence of tests is different from not uploading a file. Do not
    // reintroduce a request for test reports through the optional list.
    t.optional=lang==='zh'?'自己记录的症状变化或目前的用药清单':'Your own notes on symptoms or a list of current medicines'
  }else if(notReady(t.optional,review) || precondition.test(t.optional) || !optionalList(t.optional,lang) || t.optional.length>200)
    t.optional=existing || tx('已有的检查报告或就诊记录。','Any test reports or visit notes you have.',
      'Laudos de exames ou registros de consultas anteriores.','Hasil pemeriksaan atau catatan kunjungan yang ada.',
      'Laporan ujian atau catatan lawatan yang ada.')
  if(notReady(t.background,review) || t.background.length>240)t.background=tx('症状变化、既往治疗和这次最想解决的问题。','Changes in symptoms, past care and your main question.',
    'Evolução dos sintomas, tratamentos anteriores e sua principal dúvida.','Perubahan gejala, riwayat perawatan, dan pertanyaan utama Anda.','Perubahan gejala, rawatan dahulu dan soalan utama anda.')
  return {existing,evidence}
}


export function teamRoles(focus:string,lang:PatientLanguage):Material[]{
  const tx=patientCopy(lang)
  return [
    [focus, tx('先听你描述情况，看已有结果，确定初诊最需要解决的问题。','Review symptoms and available results to identify the priority for the visit.',
      'Avaliar sintomas e resultados disponíveis para definir a prioridade da consulta.','Tinjau gejala dan hasil yang ada untuk menentukan prioritas konsultasi.','Semak gejala dan keputusan sedia ada untuk menentukan keutamaan lawatan.')],
    [tx('检查结果复核','Review of test results','Revisão de exames','Tinjauan hasil tes','Semakan keputusan ujian'),
      tx('需要时由相应专科复核结果，说明哪些发现会影响选择。','If needed, a relevant specialist can review findings that may change the choice.',
        'Se necessário, um especialista pode rever os achados que mudariam a decisão.',
        'Bila perlu, spesialis terkait dapat meninjau temuan yang memengaruhi pilihan.',
        'Jika perlu, pakar berkaitan boleh menyemak penemuan yang mempengaruhi pilihan.')],
    [tx('方案讨论','Review of options','Discussão das opções','Pembahasan pilihan','Perbincangan pilihan'),
      tx('如果存在几种选择，请医生比较适用条件、风险和后续安排。','If there is more than one option, ask about suitability, risks and the next steps for each.',
        'Se houver várias opções, pergunte sobre a indicação, os riscos e os próximos passos de cada uma.',
        'Jika ada beberapa pilihan, tanyakan kesesuaian, risiko, dan langkah berikutnya untuk masing-masing.',
        'Jika ada beberapa pilihan, tanya tentang kesesuaian, risiko dan langkah seterusnya bagi setiap pilihan.')],
    [tx('随访医生','Follow-up clinician','Médico de acompanhamento','Dokter tindak lanjut','Doktor susulan'),
      tx('和你商量复查项目与时间，以及哪些可以回到当地完成。','Discuss when and where to follow up and which tests can be done locally.',
        'Planejar o retorno e definir quais exames podem ser feitos no local de residência.',
        'Bahas waktu dan tempat kontrol serta tes yang bisa dilakukan di tempat tinggal Anda.',
        'Bincangkan masa dan tempat susulan serta ujian yang boleh dibuat di tempat anda.')],
    [tx('就诊协调','Care coordination','Coordenação do atendimento','Koordinasi layanan','Penyelarasan penjagaan'),
      tx('预约前问清接诊科室、口译需求和自费结算方式。','Before booking, check the receiving department, interpreting needs and self-pay arrangements.',
        'Antes de agendar, confirme o setor, a interpretação e a forma de pagamento.',
        'Sebelum membuat janji, pastikan bagian penerima, kebutuhan juru bahasa, dan cara pembayaran.',
        'Sebelum membuat temu janji, semak jabatan, keperluan jurubahasa dan kaedah bayaran.')],
  ].map(([title,description])=>({title,description}))
}

// A team description is visible even when the doctor profiles are locked.
// Use the visit and clinical responsibilities to name the decision the patient
// can discuss. A role is not proof of a booked consultation or hospital service.
function teamIntroduction(a:ReportContent,lang:PatientLanguage,topic?:string) {
  const b=a.budget
  const tx=patientCopy(lang)
  const direction=careDirection(b,lang) || (topic && careDirection({standard:'',disease:topic},lang))
  const stage=visitStage(b)
  const matched=topic&&consultationTerms(topic)
  const subject=[consultationTerms(b.disease)||b.disease,consultationTerms(b.standard)||b.standard,matched].join(' ')
  const purpose=matched ? treatmentStage(matched) : stage
  const duties=a.team.roles.map(r=>r.title+' '+r.description).join(' ')
  if(lang==='zh'||lang==='en'){
    const zh=lang==='zh'
    const lead=direction?.replace(/多学科评估$/,'专科').replace(/评估$/,'')
    const service=lead?.replace(/^[A-Z](?=[a-z])/,s=>s.toLowerCase())
    if(stage==='consultation'||stage==='planning'){
      // Roles alone cannot establish a joint service. An optional service
      // or an exclusion in a fee label is not an appointment either.
      const conditionalItem=/不含|未含|不包括|不包含|不计入|另计|另收|另约|除外|可选|按需|\b(?:excluding|excludes?|without|not includ\w*|not covered|billed separately|optional)\b/i
      const billed=b.medical.filter(row=>row.cny && row.cny[1]>0 && (!row.billing||row.billing==='separate') &&
        !conditionalItem.test(row.item)).map(row=>row.item).join(' ')
      if(/风湿|rheumatolog/i.test(billed) && /骨科|orthop[ae]+dic/i.test(billed))
        return zh?'可请风湿免疫科医生看炎症是否仍在活动，再请骨科医生说明关节结构和功能的变化分别适合怎样处理。':
          'Ask the rheumatologist about signs of active inflammation and the orthopaedic specialist how changes in the joint affect movement and your options.'
      if(/神经外科|neurosurg/i.test(billed) && /MRI|磁共振|影像|imaging/i.test(billed))
        return zh?'可请神经外科医生对照影像和症状，解释哪些发现会改变原有建议、还需评估哪些风险。':
          'Ask the neurosurgeon to compare the scans with your symptoms and explain which findings could change the original recommendation or the risks to consider.'
      if(/多学科|\bMDT\b|multidisciplinary|tumou?r board/i.test(billed)){
        if(/心(?:脏|血管|房)|cardiac|atrial mass/i.test(subject+' '+billed))
          return zh?'可以先问心血管专科医生，影像和心功能结果说明了什么。再请会诊团队比较不同选择的风险。':
            'Ask the heart specialist to explain the imaging and heart function results. The review team can then compare the risks of the options under discussion.'
        if(/甲状腺结节|thyroid nodule/i.test(subject))
          return zh?'可先问甲状腺专科医生，超声能帮助判断什么。会诊时，再请医生解释哪些发现会影响是否需要进一步检查。':
            'Ask a thyroid specialist what ultrasound can clarify. At the joint review, ask which findings would warrant further tests.'
        const clinician=lead&&/科$/.test(lead)?lead+'医生':'主诊医生'
        return zh?'可先告诉'+clinician+'你最希望会诊解决的问题，再请医生说明各科意见是否一致、哪些结果会改变建议。':
          'Tell the '+(service?service+' team':'lead clinician')+' what you want the joint review to clarify. Ask where the specialists agree and what might change their advice.'
      }
      if(/^(?:全科医学科|general medicine)$/i.test(lead||'') || /全科门诊|general outpatient consultation/i.test(billed))
        return zh?'可先请全科医生对照症状变化、用药和检查结果，解释哪些发现值得追查、何时需要转专科。':
          'A general physician can review symptoms, medicines and test results with you and explain which findings warrant further investigation or a specialist referral.'
    }
    if(/无法手术|不宜手术|inoperable|not (?:a candidate|suitable) for surgery/i.test(subject))
      return zh?'可以请专科医生说明哪些因素限制了手术、还有哪些非手术选择，以及各自的适用条件。':
        'Ask the specialist why surgery may not be suitable, which non-surgical options are available and what would make each a good fit.'
    if(/术后复发监测|治疗效果评估|放化疗效果评估|response assessment|monitoring for recurrence/i.test(subject))
      return zh?'可以先请随访医生对照治疗前后的检查，说明哪些变化要继续观察、哪些需要调整复查安排。':
        'Ask the follow-up clinician to compare results before and after treatment and explain which changes call for monitoring or a different review schedule.'
    // A broad topic does not identify an organ or an appropriate specialty.
    // Give the intake team the information that actually changes routing.
    if(!lead && /创伤|血管瘤|injury|trauma|vascular malformation|ha?emangioma/i.test(subject))
      return zh?'先说明受影响的部位、出现时间和目前最困扰你的变化。如有影像或手术记录，可请分诊医生据此判断先看哪个科。':
        'Tell us which part of the body is affected, when the problem began and what has changed. Any scans or surgery notes can help a triage clinician identify the right specialist.'
    if(!lead && /罕见病|rare disease/i.test(subject))
      return zh?'可以先按时间说说症状和看过的科室。有检查或遗传检测报告时，可请分诊医生结合已有结果，判断先找哪类专科。':
        'A brief timeline of symptoms and previous consultations can help a triage clinician choose the right specialist. Include any test or genetic reports you already have.'
    if(!lead && /衰老干预|慢病调理|chronic disease|healthy ageing/i.test(subject))
      return zh?'可先告诉全科医生你希望改善什么、正在用哪些药，再讨论哪些检查或专科咨询对你有帮助。':
        'Tell a general physician what you would like to improve and which medicines you take. Ask which tests or specialist reviews would be useful for your goals.'
    if(preservationVisit(subject))
      return zh?'可先问牙体牙髓科医生，患牙还剩多少健康牙体、能否保留，以及修复后能否正常咀嚼。':
        'Ask an endodontist how much healthy tooth remains, whether the tooth can be saved and how it could be restored for chewing.'
    if(purpose==='cell')
      return zh?'先请血液科医生结合分型和既往治疗判断是否适合做 CAR-T 评估，再和细胞治疗团队讨论采集和回输条件。':
        'Ask a haematologist whether your diagnosis and previous treatment warrant a CAR-T assessment. The cell therapy team can then explain what collection and infusion would involve.'
    if(purpose==='implant' || (lead && /口腔|dental/i.test(lead) &&
      /缺牙|牙缺失|牙列缺损|种植评估|种植牙|牙种植|missing teeth|dental implants?/i.test(subject) &&
      !/不(?:想|考虑|做|接受|适合)种植|no implants?|without (?:dental )?implants?/i.test(subject)))
      return zh?'可以先问口腔种植医生，缺牙处的骨量能否支持种植。修复医生可以帮你比较咬合、外观和复诊次数。':
        'An implant dentist can assess the bone where teeth are missing. A restorative dentist can compare the options for your bite, appearance and follow-up visits.'
    if(purpose==='radiation')
      return zh?'可先请放疗科医生结合病理和影像判断是否适合放疗，再比较照射范围和对周围组织的影响。':
        'Ask a radiation oncologist whether radiation is an option in light of your pathology and scans, which area it would target and how nearby tissues might be affected.'
    if(/甲状腺结节|thyroid nodule/i.test(subject))
      return zh?'可以先问甲状腺专科医生，超声能看出哪些特征、哪些情况需要进一步检查。':
        'A thyroid specialist can explain what an ultrasound can show and which findings would warrant further tests.'
    if(purpose==='surgery' && /脊柱|腰椎|颈椎|椎间|spine|spinal|lumbar/i.test(subject))
      return zh?'先请脊柱专科医生对照影像、症状和查体，判断手术可能改善哪些不适、还有哪些选择。':
        'A spine specialist can compare your symptoms and examination with your scans to explain what surgery might improve and what other options you have.'
    if(purpose==='surgery' || (stage==='treatment' && /手术指征|术式选择|手术风险|surgical options/i.test(duties))){
      const who=lead && /外科|专科|骨科|眼科/.test(lead)?lead+'医生':'外科医生'
      return zh?'可以先请'+who+'比较手术与其他选择的预期改善、风险和恢复时间。':
        'Ask a surgeon to compare the likely benefits, risks and recovery time of surgery with your other options.'
    }
    if(lead && /乳腺|breast/i.test(lead))
      return zh?'可先请乳腺专科医生对照影像和已有病理结果，说明哪些发现会影响下一步选择。若结果不一致，再讨论是否需要复阅。':
        'Ask a breast specialist which findings on scans or existing pathology reports could change your options. If the findings disagree, ask whether a second review would help.'
    if(lead && /血液|haematolog/i.test(lead))
      return zh?'可先请血液科医生看已有化验和病理结果，判断能否明确分型、还缺哪些会影响治疗选择的资料。':
        'A haematologist can check whether existing laboratory and pathology results clarify the subtype and what else could affect treatment choices.'
    if(lead && /肿瘤|肉瘤|oncolo|sarcoma/i.test(lead)){
      const who=lead+(/科$/.test(lead)?'医生':'专科医生')
      return zh?'可先请'+who+'说明哪些检查结果会影响方案。若病理结论有分歧，再问是否需要病理科复阅切片。':
        'Ask the '+service+' team which findings could change your options. If pathology opinions differ, ask whether a pathologist should review the slides.'
    }
    if(lead && /风湿|rheumatolog/i.test(lead))
      return zh?'可先请风湿免疫科医生结合关节肿痛的变化和已有检查，判断炎症是否仍在活动、怎样安排复查。':
        'Ask a rheumatologist what changes in joint pain or swelling and any test results suggest about inflammation, and when to follow up.'
    if(lead && /骨科|脊柱|orthopaedic|spine/i.test(lead))
      return zh?'可请'+lead+'医生对照查体和影像，解释哪些变化能说明你的不适、哪些情况可以先考虑非手术治疗。':
        'Ask the '+service+' team which findings on examination or imaging could explain your symptoms and when non-surgical care might be an option.'
    if(lead && /神经外科|neurosurg/i.test(lead))
      return zh?'神经外科医生可以结合症状和影像，说明哪些情况适合随访观察、哪些需要进一步评估。':
        'A neurosurgeon can review symptoms and scans with you and explain when monitoring or further evaluation may be appropriate.'
    if(lead && /眼科|ophthalmolog/i.test(lead))
      return zh?'可先请眼科医生根据视力变化和既往检查，说明需要重点看眼睛的哪些部位、结果会怎样影响处理。':
        'An ophthalmologist can discuss which parts of the eye to examine based on changes in your vision and how the findings might affect care.'
    if(lead){
      const who=lead+(/科$|中心$/.test(lead)?'医生':'专科医生')
      return zh?'可先请'+who+'对照症状和已有检查，说明哪些问题能在初诊解决，哪些需要复诊。':
        'Ask the '+service+' team what your symptoms and any existing results can clarify at the first visit, and what may need a follow-up.'
    }
    if(matched && topic)return zh?'预约时可说明你想咨询“'+topic+'”，请门诊帮你找有相关接诊经验的医生，问清初诊能判断哪些问题。':
      'When booking, mention your question about '+topic+'. Ask for a doctor experienced in this area and check what the first visit can clarify.'
  }
  return tx('不确定挂哪个科时，可先告诉门诊最困扰你的症状、出现时间和变化，请分诊人员帮你选择首诊医生。',
    'If you are unsure which clinic to choose, tell the triage team what concerns you most, when it began and how it has changed. They can help identify whom to see first.',
    'Informe a queixa principal e quando começou para escolher o médico da primeira consulta. Pergunte quais resultados podem mudar a decisão.',
    'Sampaikan keluhan utama dan kapan mulai terasa agar klinik dapat membantu memilih dokter pertama. Tanyakan hasil mana yang dapat mengubah pilihan.',
    'Nyatakan masalah utama dan bila ia bermula supaya klinik dapat membantu memilih doktor pertama. Tanya keputusan mana yang boleh mengubah pilihan.')
}

// A department can explain what another review would add. A routine
// appointment does not mean a group will jointly treat or examine the patient.
function needsClinicalLead(value:string, review:boolean) {
  if(/先找哪类医生、能帮你判断什么|先咨询.{0,45}再按需要请相关专科参与|Ask which other specialists would help|岗位协作|核算可行性|初诊医生汇总，专科医生分别核对|leads the question|(?:翻译|协调员)(?:向你)?(?:决定|制定|解释|解读)(?:可行|治疗|诊疗|检查)|(?:interpreter|coordinator) (?:decides|determines|selects) (?:your |the )?(?:therapy|treatment)/i.test(value))return true
  if(!review)return false
  if(interventionAtVisit(value)||addedToVisit(value)||/^(?:the )?coordinator (?:confirms the pathway|opens your file)/i.test(value))return true
  return value.split(/[。；;.!?！？]/).some(part=>
    !/是否|需不需要|如需|若需|必要时|可以|建议|可请|考虑|是否需要|\b(?:ask|could|may|if|whether|might|consider|when needed)\b/i.test(part) &&
    /一同|一起(?:确认|制定|定方案)|联合会诊|多学科讨论|复核证据|并行复核|制作牙冠|制作假牙|牙周科(?:先|负责)控制|(?:翻译|费用顾问).{0,20}(?:解释|衔接|治疗|方案)|\b(?:coordinator|triage) (?:confirms|opens|arranges|gathers)|\b(?:joint opinion|review (?:you |your (?:records|case) )?together|before a plan is chosen|the lab completes|pathologists? re-read|coordination (?:turns|and billing)|then judge whether|coordinators? keep|each answers?)\b/i.test(part))
}

export function clinicalLead(a:ReportContent,lang:PatientLanguage,topic?:string){
  const value=a.team.teamOverview
  const stage=visitStage(a.budget)
  const review=stage==='consultation'||stage==='planning'
  const b=a.budget
  if ((lang==='zh'||lang==='en') && (!value || /^(?:可|建议)?先(?:请|找|挂)?放疗|^(?:ask|start with|see) (?:an? |the )?radiation/i.test(value) || needsClinicalLead(value,review))) {
    const zh=lang==='zh'
    if (
        /保乳(?:手术|术)?|乳房切除|lumpectomy|breast[- ]conserv|mastectomy/i.test(b.standard) &&
        /术后|切除后|adjuvant|post[- ]?op|followed by/i.test(b.standard) &&
        !/^(?:术后|保乳术后复查|after |following |post[- ]?op)/i.test(b.standard) &&
        b.medical?.some(row=>row.cny && /保乳|乳房切除|lumpectomy|breast[- ]conserv|mastectomy/i.test(row.item) &&
          !/^(?:保乳术后放疗|术后放疗|post[- ]?operative radiation)/i.test(row.item))) {
      return zh?'可先找乳腺外科评估手术范围和淋巴结处理，再请放疗科结合术后病理讨论照射安排。':
        'Start with a breast surgeon to discuss the operation and lymph node assessment. The radiation oncologist can then use the surgical pathology to plan radiation.'
    }
  }
  if(!value || notReady(value,review) || needsClinicalLead(value,review) ||
    /保证|保障|必备|都要看|一同会诊|同步教|负责.{0,6}(?:翻译|陪同)|给过渡期建议|快速|全程|承诺|每位|一定|强强|[一二三四五]人团队/.test(value))
    return teamIntroduction(a,lang,topic && consultationLabel(topic,lang))
  return value
}

// The team list answers who to approach. A task belongs in the
// description, and a role is not evidence of an appointment or extra fee.
function roleLabel(title:string,work:string,lang:PatientLanguage){
  if(lang==='zh'){
    if(/(?:医生|医师|专员|协调员|技师|治疗师|护士|团队|科室|科)$/.test(title))return title
    if(/^(?:多|跨)学科会诊$/u.test(title))return '多学科会诊团队'
    if(/^麻醉与内科(?:风险)?评估$/u.test(title))return '麻醉科与内科团队'
    const dept=title.match(/^(.{2,13}科)(?:专科)?(?:初诊|问诊|面诊|会诊|评估)$/u)
    if(dept)return dept[1].replace(/科专科$/u,'科')+'医生'
    if(/^(?:影像|影像资料|影像检查)(?:核对|判读|复核|解读)$/u.test(title))return '负责影像复核的医生'
    if(/^麻醉(?:术前|与术前|与手术)?评估$/u.test(title))return '麻醉科医生'
    if(/^康复.{0,6}(?:随访|指导|评估|训练)$/u.test(title))return '康复团队'
    if(/^(?:行前|远程|线上|视频|书面).{0,12}(?:咨询|预约|沟通|意见)$/u.test(title)&&/受理|预约|提交方式|联系|是否接受/.test(work)&&
      !/出具|判读|判断|决定|诊断|开具|制定/.test(work))return '就诊协调员'
  }
  if(lang==='en'){
    if(/^(?:medical )?imag(?:ing|e) (?:review|interpretation)$/iu.test(title))return 'Clinician reviewing your scans'
    if(/^ana?esthesia(?: and surgery)? assessment$/iu.test(title))return 'Anaesthesia team'
    if(/^rehabilitation(?: and follow[- ]up| guidance| assessment)?$/iu.test(title))return 'Rehabilitation team'
    if(/^(?:pre[- ]travel|remote|written|online|video) .*(?:consultation|booking|opinion)$/iu.test(title)&&/booking|accept|arrange|schedule/i.test(work)&&
      !/assess|diagnos|prescribe|interpret|recommend/i.test(work))return 'Care coordinator'
  }
  return title
}
function completeTeam(a:ReportContent,focus:string,lang:PatientLanguage,review:boolean,topic?:string){
  const t=a.team
  const tx=patientCopy(lang)
  const roles=teamRoles(focus,lang)
  const titles=new Set<string>()
  const source=t.roles??[]
  const titleOnly=/^.{0,1}$|^职责|^岗位|^医生[12345一二三四五]|^角色|^人员|^资料|^专科医生$|^团队成员$|^负责医生|^doctor$|^specialist$|^team$|^pakar$/i
  for(const [i,slot]of source.entries()){
    // A stand-alone test does not name a clinician. Preserve what is being
    // reviewed, without assigning a department or ordering a new examination.
    const testOnly = /^(?:MRI|CT|PET[- ]?CT|EBV DNA|[A-Z0-9-]{1,10}(?: (?:test|testing)|(?:病毒|基因|抗体|突变)?检测))$/.test(slot.title)
    const title = testOnly && lang==='zh' ? slot.title+'结果解读' :
      testOnly && lang==='en' ? 'Review of '+slot.title+' results' : roleLabel(slot.title,slot.description,lang)
    if(i>=roles.length || missing(slot.title) || titleOnly.test(slot.title) && !/肿瘤|血液|骨科|全科|眼科|内科|外科|病理|放疗|康复/.test(slot.title) ||
      (review && interventionAtVisit(slot.description)) || notReady(slot.description,review) || copiedDraft.test(slot.title) || /(?:[0-9,]{3,}\+?\s*(?:例|人)|已安排|均会参与|已经为你|五道关|固定由|必须由|保证)/.test(slot.description) ||
      titles.has(title) || (review && /负责(?:手术|麻醉)|执行(?:放疗|手术)|每日照射|执行照射|放疗计划设计|全程治疗|术后|护理伤口|performs? surgery|delivers? radiation/i.test(slot.description)))continue
    roles[i]={...slot,title}
    titles.add(title)
  }
  t.roles=roles
  t.teamOverview=clinicalLead(a,lang,topic)
  if(notReady(t.teamCaption,review) || t.teamCaption===t.teamOverview)delete t.teamCaption
  if(notReady(t.rolesHeading,review))t.rolesHeading=tx('就诊时，哪些问题可以问谁','Who can help with each question','Com quem falar sobre cada dúvida','Kepada siapa Anda dapat bertanya','Siapa yang boleh menjawab soalan anda')
  if(notReady(t.coordination,review))t.coordination=tx('一位专科医生能回答主要问题时，可先预约单科门诊。不同意见会改变选择时，再讨论是否需要多学科会诊。',
    'Start with one specialist if they can address your main question. Ask about a joint review if other opinions could change the choice.',
    'Comece com um especialista se ele puder responder à dúvida principal. Considere uma discussão em equipe se outras opiniões puderem mudar a decisão.',
    'Mulailah dengan satu spesialis bila pertanyaan utama bisa dijawab. Bahas tinjauan bersama jika pendapat lain dapat mengubah pilihan.',
    'Mulakan dengan seorang pakar jika soalan utama boleh dijawab. Bincangkan penilaian bersama jika pandangan lain boleh mengubah pilihan.')
}

export function visitActions(b:ReportContent['budget'],lang:PatientLanguage,focus:string,records:string) {
  const tx=patientCopy(lang)
  const phase=phaseCopy(visitStage(b),lang)
  // A care direction can be a question or a proposed procedure, not an
  // addressable department. Preparation labels may themselves be clauses,
  // so only use short, specific record names in the contact instruction.
  const contact=focus.length<30 && /(?:科|门诊|中心|团队|诊室)$/.test(focus)?focus:'接诊科室'
  const concrete=records&&records.length<=60&&!conditional.test(records)&&!/[?？！。:：]/.test(records)
  const share=concrete?'如有'+records+'，可先问清提交方式。':'问清手头的资料可以怎样提交。'
  const priority=records && records.length<100 ? records:tx('病历','reports','laudos disponíveis','hasil yang tersedia','laporan sedia ada')
  const titles=[
    tx('联系门诊','Contact the clinic','Fale com o ambulatório','Hubungi klinik','Hubungi klinik'),
    tx('面诊与评估','See the specialist','Consulta e avaliação','Konsultasi dan evaluasi','Konsultasi dan penilaian'),
    tx('明确下一步','Decide on next steps','Defina os próximos passos','Tentukan langkah berikutnya','Tentukan langkah seterusnya'),
    tx('衔接复查','Arrange follow-up','Organize a revisão','Atur jadwal kontrol','Atur susulan'),
  ]
  const steps=[
    tx('先向'+contact+'说明最想解决的问题。'+share+'确认门诊日期和口译需求后再安排出行。',
      'Tell the clinic what you want to discuss and ask how to share any records you have. Confirm your appointment and arrange an interpreter if needed before travelling.',
      'Procure '+focus+' e explique sua dúvida. Se tiver '+priority+', pergunte como enviar. Confirme a consulta e o apoio de idioma antes de viajar.',
      'Hubungi bagian '+focus+' dan jelaskan keluhan Anda. Jika ada '+priority+', tanyakan cara mengirimnya. Pastikan janji dan dukungan bahasa sebelum berangkat.',
      'Hubungi bahagian '+focus+' dan jelaskan masalah anda. Jika ada '+priority+', tanya cara menghantarnya. Sahkan temu janji dan bantuan bahasa sebelum bertolak.'),
    tx('和医生核对症状、既往诊疗和现有结果。若建议补查，先问清这项检查会改变什么决定、何时出结果。','Discuss your symptoms, previous care and any results. If more tests are proposed, ask what decision each test could change and when results will be ready.',
      'Converse sobre sintomas, atendimentos e resultados. Se pedirem outros exames, pergunte como cada um pode mudar a decisão e quando sairá o resultado.',
      'Bahas gejala, riwayat perawatan, dan hasil yang ada. Bila perlu tes tambahan, tanyakan pengaruhnya pada keputusan dan kapan hasil tersedia.',
      'Bincangkan gejala, rawatan dahulu dan keputusan yang ada. Jika ujian tambahan dicadangkan, tanya bagaimana ia mempengaruhi keputusan dan bila keputusannya siap.'),
    phase.decision+(lang==='zh'?'':' ')+tx('接受新增项目前先确认书面费用。','Get any extra costs in writing before agreeing.',
      'Peça o valor adicional por escrito antes de decidir.','Minta biaya tambahan secara tertulis sebelum menyetujui.','Minta kos tambahan secara bertulis sebelum bersetuju.'),
    tx('请医生确认何时适合返程，带好书面意见和检查结果，和当地医生约定复查时间与异常时的联系方式。',
      'Ask when you can travel. Take the written plan and results home, arrange follow-up locally and agree whom to contact if symptoms change.',
      'Confirme com o médico quando pode viajar. Leve o plano e os resultados por escrito e combine a revisão local e quem contatar se os sintomas mudarem.',
      'Tanyakan kapan Anda aman untuk pulang. Bawa rencana dan hasil tertulis, atur kontrol di daerah Anda, dan pastikan siapa yang bisa dihubungi bila gejala berubah.',
      'Tanya bila anda sesuai untuk pulang. Bawa pelan dan keputusan bertulis, atur susulan tempatan dan pastikan siapa yang boleh dihubungi jika gejala berubah.'),
  ]
  return {titles,steps}
}

export function alignVisitSteps(a:ReportContent,lang:PatientLanguage,focus:string,records:string,request:string) {
  const {team:t,budget:b}=a
  const {titles,steps}=visitActions(b,lang,focus,records)
  const review=!!(b.schedule?.reviewOnly||b.schedule?.planningOnly)
  const seen=new Set<string>()
  const decided=/签证或机票|手术日期已定|治疗方案已定|按既定|离院即可|回国等待|治疗方案确定|安排住院|开始治疗|返程机票|前往中国开始|开治后|治疗结束后直接|proceed (?:to|with) (?:treatment|surgery)|book flights|book travel|start treatment|ready to fly|return home to wait|receive your treatment|complete your course|iniciar tratamento|comenzar tratamento|jalani operasi|mulakan rawatan/i
  for (const [i,row] of t.timeline.entries()){
    const desc=row.description||''
    if(i===0 && alignContactStep(row,lang,request)) {
      seen.add(row.description)
      continue
    }
    if((review && interventionAtVisit(row.title))||notReady(row.title,review)||/^第.+步|^(?:治疗与回国|准备期|领报告|开始治疗|去医院)$|^[0-4] *[.、·-]/.test(row.title)||row.title===row.time || (review && /手术|化疗|放疗|治疗|疗程|treatment|surgery|tratamento|rawatan|terapi/i.test(row.title)))row.title=titles[i]
    if((i===0&&/如有“(?:已有|现有|如有)|^可以先联系.+，说明主要困扰。|^Ask about .+ and explain your main concern\. If you have /i.test(desc))||
      (review && interventionAtVisit(desc))||notReady(desc,review)||(review && /治疗后|术后|住院后|出院后|住院治疗|internação|inpatient treatment|after (?:treatment|discharge)/i.test(desc))||seen.has(desc)||decided.test(desc)||desc.length<(lang==='zh'?10:20)||
      (i===1 && /包含|包括|覆盖|含有|\b(?:included|covers?|covered)\b/i.test(desc) && /不含|不包|除外|另付|另计|exclude|not (?:included|covered)|separate(?:ly)?/i.test(desc)) ||
      (i===0 && !conditional.test(desc) && /提交|准备|血液|影像|带|检查|资料|MRI|CT|病理|拍片|治疗记录|consent|arrange|report|medical records|scans?|bring|prepare|submit|send|levar|资料|siapkan|lengkap|hantar|bawa|sediakan|kumpul|reúna|prepare|envie/i.test(desc)) ||
      (i===3 && !/回国|返程|当地|回家|带回|return|home|local|pulang|balik|negara|para casa|país|regress|viagem/i.test(desc))) row.description=steps[i]
    seen.add(row.description)
  }
  return titles.map((title,i)=>({title,description:steps[i]}))
}


export function decisionPoint(a:Pick<ReportContent,'budget'>,lang:PatientLanguage,request='') {
  const b=a.budget,stage=visitStage(b)
  const tx=patientCopy(lang)
  const topic=[b.disease,b.standard].join(' ')
  if((lang==='zh'||lang==='en') && (stage==='consultation'||stage==='planning') &&
    opinionService.test(b.standard)){
    const images=/影像|核磁|扫描|片子|\b(?:MRI|CT|PET|scans?|images?|imaging)\b/i
    const pathology=/活检|病理|biops|patholog|histolog/i
    if(images.test(request) && pathology.test(request) && !caseFacts(request).noSpecimen &&
      !/(?:没有|未做|无|没有做过).{0,6}(?:影像|病理|核磁|活检)|\b(?:no|without|haven't|not (?:had|yet))\b[^.,;!?]{0,28}\b(?:scan|imaging|MRI|CT|pathology|biopsy|slides?)\b/i.test(request))
      return lang==='zh'
        ? '影像和病理报告能否回答你选择治疗时的疑问，会影响是否需要复看原片或切片。预约时可先问清复阅的安排和费用。'
        : 'The specialist may need the original images or slides if the scan and biopsy reports leave a treatment question open. Ask whether a separate review would change the advice and what it would cost.'
    return lang==='zh'
      ? '可以请医生说明哪些结论与原来的意见一致。如果建议不同，问清是哪项结果改变了判断、是否需要补查。'
      : 'Ask where the specialist agrees with the earlier opinion. If the advice differs, find out which finding changed the recommendation and whether further tests would help.'
  }
  if(stage==='cell')return tx('既往治疗和当前检查结果是否符合所考虑产品的使用条件，需要血液科逐项判断。','A haematologist needs to check whether your previous treatment and current findings meet the criteria for the product being considered.',
    'Um hematologista precisa avaliar se os tratamentos anteriores e os resultados atuais atendem aos critérios do produto considerado.',
    'Dokter hematologi perlu menilai apakah riwayat pengobatan dan hasil saat ini memenuhi kriteria produk yang dipertimbangkan.',
    'Pakar hematologi perlu menilai sama ada rawatan terdahulu dan keputusan semasa memenuhi syarat produk yang dipertimbangkan.')
  if(stage==='implant')return tx('现有的骨量和口腔情况能否支持你考虑的修复方式，要由种植医生结合检查判断。',
    'Can the proposed restoration be supported by your bone and oral health? Your implant clinician can assess this at the visit.',
    'O dentista precisa avaliar se a quantidade de osso e a saúde bucal permitem a reabilitação proposta.',
    'Dokter gigi perlu menilai apakah kondisi tulang dan mulut mendukung jenis restorasi yang dipertimbangkan.',
    'Doktor gigi perlu menilai sama ada keadaan tulang dan mulut menyokong jenis pemulihan yang dipertimbangkan.')
  if(stage==='consultation' && /肺癌|肺腺癌|肺恶性|lung (?:cancer|carcinoma)|NSCLC|kan[ks]er paru|câncer de pulmão/i.test(topic))
    return tx('需要先弄清病理类型和分期。专科医生会据此判断是否适合手术、放疗或药物治疗。',
      'The key question is whether the type and stage are clear enough to discuss surgery, radiation or medicines with the specialist.',
      'O tipo e o estágio precisam ser esclarecidos para discutir cirurgia, radioterapia ou medicamentos com o especialista.',
      'Dokter perlu memastikan jenis dan stadium sebelum membahas operasi, radioterapi, atau pengobatan dengan obat.',
      'Pakar perlu menilai jenis dan peringkat sebelum membincangkan pembedahan, radioterapi atau ubat.')
  if(/椎间盘|腰椎|椎间孔镜|spinal|lumbar|lombar|tulang belakang|coluna vertebral/i.test(topic))
    return tx('症状和查体结果能否与影像上的变化对应，会影响医生对下一步的判断。',
      'The clinician will need to check whether the imaging findings explain your symptoms and examination results.',
      'O médico avaliará se as imagens explicam os sintomas e os achados do exame físico.',
      'Dokter perlu menilai apakah temuan pada gambar sesuai dengan gejala dan pemeriksaan fisik.',
      'Doktor perlu menilai sama ada imej sepadan dengan gejala dan pemeriksaan fizikal.')
  if(stage==='radiation')return tx('放疗是否适用、照射范围如何确定，取决于专科团队对诊断和影像的复核。',
    'The team needs to review your diagnosis and imaging to decide whether radiation is suitable and what area to treat.',
    'A equipe deve rever o diagnóstico e as imagens para avaliar se há indicação de radioterapia e qual área tratar.',
    'Tim perlu meninjau diagnosis dan pencitraan untuk menilai apakah radioterapi sesuai dan area mana yang ditangani.',
    'Pasukan perlu menyemak diagnosis dan pengimejan untuk menilai kesesuaian radioterapi serta kawasan rawatan.')
  if(stage==='surgery')return tx('需要请外科医生把预期改善和手术风险放在一起权衡，再判断你是否适合手术。','A surgeon needs to weigh the likely benefit against the risks before deciding whether surgery is appropriate.',
    'O cirurgião precisa pesar os benefícios previstos e os riscos antes de indicar a operação.',
    'Dokter bedah perlu mempertimbangkan manfaat dan risiko untuk menilai apakah operasi sesuai bagi Anda.',
    'Pakar bedah perlu menimbang manfaat dan risiko untuk menentukan sama ada pembedahan sesuai untuk anda.')
  return tx('初诊要弄清的是，哪些现有信息足以支持下一步决定，哪些检查有必要补做。','At the first visit, find out whether the available information is enough to decide what to do next and which tests could change that decision.',
    'Na consulta, procure saber se as informações atuais bastam para decidir o próximo passo e quais exames mudariam essa decisão.',
    'Saat konsultasi, cari tahu apakah informasi yang ada cukup untuk memutuskan langkah berikutnya dan tes apa yang dapat mengubah keputusan.',
    'Semasa konsultasi, tanya sama ada maklumat sedia ada mencukupi dan ujian yang mungkin mengubah keputusan.')
}

const nextStepBenefit = /专业(?:版|报告|评估)|收费评估|付费|(?:professional|paid) (?:(?:medical|records?|specialist|clinical) )?(?:review|report|assessment|evaluation|second opinion)|avaliação profissional|relatório profissional|parecer profissional|laporan profesional|penilaian profesional|evaluasi profesional/i
const sold = /精确报价|准确报价|保证|锁定|精准费用|精准报价|专属通道|直接支付|升级后再确认|准确(?:率|到)|[±%％]|快速出具|无须等待|当天出|优先预约|guarantee|exact (?:cost|quote|fee)|fixed quote|precise cost|preço exato|valor exato|biaya pasti|kos tepat/i
const tiedToTreatment = /住院天数|住院安排|手术费|手术耗材|治疗费用取决|手术和麻醉|麻醉方式|住院时间|治疗次数|放疗次数|放疗计划|手术入路|手术方式|住院与|质子放疗费|implants?|anaesthesia|surgical fees?|length of (?:your )?(?:hospital|inpatient) stay|radiation sessions|tempo de internação|internação|rawat inap|tempoh kemasukan/i

// A budget assumption can describe the service, but cannot establish a
// patient preference for that service. Keep any actual cost conditions.
export function neutralQuote(t:Team,lang:PatientLanguage){
  if (lang==='zh' && t.quoteNote)t.quoteNote=t.quoteNote
    .replace(/(?:目前只能|暂时)?按(?:你|您)(?:所)?(?:询问|指定|选择|要求)的/g,'按')
  if (lang==='en' && t.quoteNote)t.quoteNote=t.quoteNote
    .replace(/\b(?:you (?:chose|selected|specified|requested)) (.+?) (?:as|for) (?:this|the) (?:budget|estimate)\b/gi,'This estimate assumes $1')
}

export function alignCarePlan(report:GeneratedReport,lang:PatientLanguage,request=report.need,enquiry=false) {
  const a=report.aning
  const {budget:b,team:t}=a
  if(!b?.standard||triageOnly(b)||t?.timeline?.length!==4||!b.medical?.length)return
  const tx=patientCopy(lang)
  const stage=visitStage(b)
  const review=stage==='consultation'||stage==='planning'
  const {existing:records,evidence}=reviewMaterials(t,lang,review,request||'')
  // A stand-alone intake topic clarifies a generic archived heading. It does
  // not change the diagnosis, what was priced or the clinical record.
  const catalog=review && request ? consultationLabel(request,lang) : undefined
  const own=careDirection(b,lang)
  const requested=catalog && careDirection({standard:'',disease:catalog},lang)
  const topic=catalog && (/^(?:综合医学评估|general medical (?:assessment|evaluation))$/i.test(b.disease) ||
    (requested && requested===own && /^(?:牙科|脊柱外科|神经外科|心内科与心胸外科|Dentistry|Spine surgery|Neurosurgery|Cardiology and cardiothoracic surgery)$/i.test(b.disease))) ? catalog:undefined
  const heading=own || (topic && requested)
  const focus=heading || tx('相关专科','the relevant specialty','a especialidade indicada','spesialis terkait','pakar yang berkaitan')
  const concern=decisionPoint(a,lang,request)
  const item=keyItem(b,lang)
  const available=tx('有检查结果可以先提供，没有做过检查也可以先咨询。医生会根据你的情况判断下一步。',
    'Share any results you have. You can ask for a first appointment even without tests. The clinician can then advise on the next step.',
    'Mostre os resultados que tiver. Mesmo sem exames, pode pedir uma primeira consulta para definir o próximo passo.',
    'Sampaikan hasil yang ada. Anda dapat berkonsultasi meski belum menjalani tes. Dokter akan membantu menentukan langkah berikutnya.',
    'Kongsi keputusan yang ada. Anda boleh bertanya tentang lawatan pertama walaupun belum menjalani ujian. Doktor akan menasihati anda tentang langkah seterusnya.')
  const oral=preservationVisit([request,b.standard,b.disease].join(' ')) ?
    dentalDecision(lang,[request,b.standard,b.disease].join(' ')):undefined
  if(!enquiry && !a.alert && b.message && repeatsService(b.message,b.standard)){
    const start=visitOpening(b,stage,focus,lang,request)
    const lead=clinicalLead(a,lang,request)
    const purpose=lead && !notReady(lead,review) && !repeatsService(lead,b.standard) ? lead : start.intro
    const rest=b.message.split('\n').slice(1).join('\n')
    b.message=purpose+'\n'+(rest||start.priority)
  }
  if(enquiry||receiptClaim.test(b.message)||notReady(b.message,review)||needsAntecedent(b.message,lang)||b.message.length<(lang==='zh'?29:68)||/^(?:Worth |Vier |Awab[, ]|这位患者|Ainda não dá para|暂(?:时)?无法|现在还无法|无法确定)|^不能确定|收费口径|唯一的前提|初诊可完成|确认能否接诊并获取|your eligibility (?:is|has been) confirmed|十分可行|我建议您先|唯一前提|前提是先|先做完|一律|诊断已经明确|唯一可行|无法判断是否适合来华|没有资料就|需先补|优先补齐|先拿到|你已带|你已经上传|资料显示你已|必须先|患者主诉|先完成.+再|cannot assess whether|cannot travel|cannot come to China|needs a diagnosis first|ke China hanya selepas/i.test(b.message) ||
    (oral && !/牙[髓根]|根管|保(?:住|留|牙)|龋|拔牙|充填|endodont|root canal|pulp|restor|salur(?:an)? akar|restaur|canal|mempertahankan|diselamatkan/i.test(b.message))){
    const decision = enquiry || receiptClaim.test(b.message) ? undefined : recoverPurpose(b,lang,text=>notReady(text,review))
    if(oral){
      b.message=oral.intro+'\n'+oral.priority
    } else if(decision) {
      b.message=decision
    } else {
      const {intro,priority}=visitOpening(topic?{...b,disease:topic}:b,stage,focus,lang,request)
      b.message=intro+'\n'+priority
    }
  }
  b.next=b.next?.replace(/^The next step is a paid professional (records? )?review, which can /i,'If useful, a paid professional $1review can help you ')
  const urgent=b.scoreBasis && 'status' in b.scoreBasis && b.scoreBasis.status==='urgent'
  const practical=/费用|花费|复诊|多少钱|问清|咨询|visit|fees?|cost|expenses?|consult|preço|custos?|caj|lawatan|kunjungan|biaya|kos\b|rundingan/i
  const purchase=/升级|付费|购买|下单|付款|\b(?:paid|purchase|buy|upgrade|pay for|payment|checkout|pago|paga|pagar|pagamento|berbayar|bayaran|membeli)\b/i
  if(notReady(b.next,review)||(urgent ? purchase.test(b.next)||!practical.test(b.next) : !nextStepBenefit.test(b.next))||/^先确认手头材料能否用于付费|^先让我们核对已有资料能否|^先确认已有.{0,20}能否用于付费/.test(b.next)||sold.test(b.next)||b.next.length>310||
    review && tiedToTreatment.test(b.next)) {
    b.next=urgent ?
      tx('病情稳定、医生确认适合出行后，我们可帮你联系国内专科，了解“'+item+'”的费用和需要本人到院的环节。',
        'Once your condition is stable and your doctor clears you for travel, we can help you ask a specialist in China about the cost of “'+item+'” and which visits need to be in person.',
        'Você ou um familiar já pode nos consultar sobre hospitais na China. Podemos verificar o que inclui “'+item+'” e quais visitas exigem sua presença.',
        'Anda atau keluarga bisa bertanya sekarang tentang rumah sakit di Tiongkok. Kami dapat membantu memeriksa cakupan biaya “'+item+'” dan kunjungan yang perlu dilakukan langsung.',
        'Anda atau keluarga boleh bertanya tentang hospital di China sekarang. Kami boleh membantu menyemak caj yang termasuk dalam “'+item+'” dan lawatan yang memerlukan kehadiran anda.')
      : oral?.next ?? consultationFollowUp(b,lang,request,item,evidence)
  }
  if(enquiry||notReady(b.uncertainty,review)||b.uncertainty.length<(lang==='zh'?10:21)||b.uncertainty.length>(lang==='zh'?115:325)||
    /待核实|待确认|未提供|^(?:无法|暂时|我们手上|不确定|有待)|还无法给|唯一的不确定|其他均|唯一还不确定|需先确认|必须先|不能确定费用|we can't say|not yet clear whether/i.test(b.uncertainty))b.uncertainty=oral?.uncertainty??concern
  const upgrade=tx('初诊可以先从你的描述开始。若你希望在出发前比较方案，专业评估可以结合已有资料梳理可选医院、专科方向、收费项目和需要面诊确认的问题。',
    'You can request a visit based on what you tell us. A professional review uses the records you have to compare options, suitable centres, fees and questions for the consultation.',
    'Você pode pedir uma consulta com base no seu relato. A avaliação profissional usa os documentos disponíveis para comparar opções, hospitais, especialistas e custos, além de listar as dúvidas para a consulta.',
    'Anda dapat meminta konsultasi berdasarkan keluhan Anda. Penilaian profesional memakai rekam medis yang ada untuk membandingkan pilihan, rumah sakit, spesialis, biaya, dan pertanyaan untuk dokter.',
    'Anda boleh meminta konsultasi berdasarkan penerangan anda. Penilaian profesional menggunakan rekod sedia ada untuk membandingkan pilihan, hospital, pakar dan caj serta menyenaraikan soalan untuk doktor.')
  const singleReview=review && (!b.alternativeCny || visitStage({...b,standard:b.alternative,standardNote:b.alternativeNote,medical:[],schedule:undefined})==='consultation')
  const unsound=(s?:string)=> (singleReview && interventionAtVisit(s)) || notReady(s,review) || !!s && (sold.test(s) || (review && tiedToTreatment.test(s)) ||
    /(?:报告依据|付费后.*确定材料|只能提供|免费版.*无法|付费后才能获得|根据[“"]刚确诊|无法给出准确|本平台|客户必须|会为你.*订好|必须先|向指定医院|全面核实|第一手报价)/i.test(s))
  if(unsound(t.upgradeIntro) || (t.upgradeIntro||'').length>360)t.upgradeIntro=upgrade
  if(unsound(t.upgrade)||/无法判断|不能判断|无法确定|不能给出|尚不明确|不能确定|^尚需|^暂不|cannot (?:determine|guarantee|assess)/i.test(t.upgrade)||t.upgrade===t.upgradeIntro||t.upgrade.length>380||t.upgrade.length<(lang==='zh'?9:18))t.upgrade=
    tx('如果你想核对“'+item+'”的费用，或比较不同医生的建议，先告诉我们最想确认的问题，再决定专业报告能否帮到你。',
      'If you want to check the cost of “'+item+'” or compare recommendations, tell us what you need to decide. We can clarify whether a professional review would help.',
      'Se quiser conferir o custo de “'+item+'” ou comparar orientações, diga qual decisão precisa tomar. Podemos esclarecer se uma análise profissional ajudaria.',
      'Jika ingin memeriksa biaya “'+item+'” atau membandingkan saran dokter, jelaskan keputusan yang perlu Anda ambil agar manfaat penilaian profesional dapat dinilai.',
      'Jika anda mahu menyemak kos “'+item+'” atau membandingkan nasihat doktor, nyatakan keputusan yang perlu dibuat untuk menilai manfaat laporan profesional.')
  // A general statement about what providers "usually include" is not
  // evidence of what this particular budget covers. The itemised plan
  // owns inclusions, this section only explains what could change cost.
  if(t.costFactors&&(lang==='zh'||lang==='en')){
    t.costFactors=t.costFactors.split(/(?<=[。！？])|(?<=[.!?])\s+/u).filter(line=>
      !/(?:一般|通常|往往)(?:会|已)?(?:包括|包含|涵盖|覆盖|含有)|\b(?:generally|typically|usually|often) (?:includes?|covers?|comprises?|comes? with|(?:are |is )?included)\b/i.test(line)
    ).join(lang==='zh'?'':' ').trim()
  }
  if(!t.costFactors || unsound(t.costFactors))delete t.costFactors
  neutralQuote(t,lang)
  if(unsound(t.quoteNote)||t.quoteNote===t.costFactors||
      (!review && /(?:本次|此处|这里|预算|明细)(?:估算|费用)?(?:只|仅)(?:含|做|列|为|涉及|涵盖|覆盖|包括)?(?:评估|初诊|门诊|咨询)|(?:covers?|includes?) only (?:an? |the )?(?:consultation|initial visit|assessment)/i.test(t.quoteNote || '')) ||
      (b.medical?.some(r=>r.cny) && /仅列服务范围|只说明服务范围|only (?:lists?|describes?) the (?:service )?scope/i.test(t.quoteNote || '')))t.quoteNote=tx('确认方案后，可请医院在书面报价中分别写清包含项目、另收条件和自付金额。',
    'Once you agree on a plan, ask for a written quote listing what is included, when extra charges apply and what you would pay.',
    'Depois de definir o plano, peça um orçamento escrito com os itens incluídos, os possíveis acréscimos e quanto você pagará.',
    'Setelah rencana disepakati, minta rincian tertulis mengenai cakupan, syarat biaya tambahan, dan jumlah yang Anda bayar.',
    'Selepas pelan dipersetujui, minta sebut harga bertulis dengan perkara yang disertakan, syarat caj tambahan dan jumlah bayaran anda.')
  completeTeam(a,focus,lang,review,topic)
  const remote=!urgent && !a.alert && (lang==='zh'||lang==='en') && asksForRemoteReview(request||'')
  if(remote && (lang==='zh'||lang==='en')){
    const answer=reviewBeforeTravel(lang)
    const clean=b.message.split('\n').map(paragraph=>paragraph.split(/(?<=[。！？])|(?<=[.!?])\s+/)
      .filter(s=>s.trim()&&!promisesRecordReview(s)).join(lang==='zh'?'':' ')).filter(Boolean)
    const addressed=clean.some(s=>s.includes(answer)||/能否(?:提前|先|行前)(?:看|复核|评估)|是否(?:接受|支持|能在).{0,10}(?:行前|远程)|whether.{0,32}(?:review|assess).{0,50}(?:advance|before|remotely)/i.test(s))
    if(!addressed || promisesRecordReview(b.message)){
      if(!addressed)clean.splice(1,0,answer)
      b.message=clean.join('\n')
      report.treatment=b.message
    }
  }
  alignVisitSteps(a,lang,focus,records,remote?request||'':'')
  if(t.family && (notReady(t.family,review)||t.family.length>310))t.family=b.guide?.family[1][1]||available
  if(report.disclaimer)report.disclaimer=b.uncertainty
  if(Array.isArray(report.advantages))report.advantages=[{label:b.standard,value:b.standardNote}]
  if(Array.isArray(report.concerns) && t.advancedQuestion && t.advancedAnswer)report.concerns=[{concern:t.advancedQuestion,solution:t.advancedAnswer}]
}
