import { patientCopy, treatmentStage, type Budget, type PatientLanguage, type Stage } from './patientContext.js'
import { consultationQuestion } from './consultationQuestion.js'
import { careDirection } from './careDirection.js'
import { copiedDraft, emptyCopy } from './guideReview.js'

// The subject is a question from the intake. Never present a suggested
// diagnosis, a stage or a proposed intervention as a confirmed fact.
function subjectOf(b:Budget,lang:PatientLanguage) {
  const name=(b.disease || '').split(/[，；。;,（(\n]/u)[0].trim()
    .replace(/^reported | reported by you\b/gi,'')
    .replace(/^(?:(?:你|您|患者)?自述|你(?:刚|新)?确诊(?:了)?|患者主诉|主诉)[：:]?/,'')
    .replace(/^(?:刚|新)确诊(?:了)?/,'')
    .replace(/(?:待确诊|待查|待分期|待评估|分期待确认|有待明确)$/,'').trim()
  if(/^\d+岁|^(?:患者|你|您|本人|刚确诊|主诉)|(?:与|和|或|的|需|后需|伴有?)$|[，。？！：:]/.test(name))return ''
  if(!name || name.length>(lang==='zh'?24:65) || emptyCopy.test(name) || copiedDraft.test(name) ||
    /[?？…<>{}\[\]]|待(?:核实|定|确认)|未(?:提供|说明|确定|明确)|资料不足|不详|^其他|不确定|未诊断|无明确|^专科|^\S+科门诊$|^没有|无法判断|not (?:known|specified|provided)|unknown|unconfirmed|belum (?:diketahui|jelas)|não informad|[\d.]{6,}/i.test(name))return ''
  if(lang==='en' && / (?:nodule|mass|cyst|glioma|lump|fracture|jaw|lesion|tumou?r|molar|premolar|tooth|incisor|canine)$/i.test(name) &&
    !/^(?:an?|the|my|your|this|that|one|no|suspected multiple)\b/i.test(name) && !/[/:]/.test(name))
    return (/^[aeiou][a-z]/i.test(name)?'an ':'a ')+name.replace(/^[A-Z](?=[a-z])/,c=>c.toLowerCase())
  return name
}

function firstDecision(b:Budget,stage:Stage,lang:PatientLanguage,request:string) {
  const tx=patientCopy(lang)
  const subject=[b.disease,request].join(' ')
  if(stage==='planning')return tx(
    '先问清这次能拿到哪些评估结果、要不要再来一次制定治疗计划。',
    'Ask which results you will receive and whether planning would require another visit.',
    'Pergunte quais resultados receberá e se precisará voltar para definir o plano.',
    'Tanyakan hasil apa yang bisa Anda bawa pulang dan apakah perlu datang lagi untuk menyusun rencana.',
    'Tanya keputusan yang boleh dibawa pulang dan sama ada anda perlu datang lagi untuk merancang rawatan.')
  if(treatmentStage(request)==='cell')return tx(
    '初诊可先梳理既往治疗和近期变化，问清哪些结果会影响能否接受细胞治疗。',
    'Use the visit to discuss previous treatment, recent changes and what could affect eligibility for cell therapy.',
    'Na consulta, reveja os tratamentos anteriores, as mudanças recentes e o que pode influenciar a indicação da terapia celular.',
    'Bahas pengobatan sebelumnya, perubahan terbaru, dan hal yang menentukan kelayakan terapi sel.',
    'Bincangkan rawatan terdahulu, perubahan terkini dan perkara yang menentukan kesesuaian terapi sel.')
  if(stage==='consultation'){
    const question=consultationQuestion(b.disease,request,lang)
    if(question)return question
  }
  if(/鼻咽癌|nasopharyng|nasofaring|nasofarínge/iu.test(subject) ||
     /癌|恶性肿瘤|carcinoma|c[aâ]ncer|kan[ks]er/i.test(subject) &&
     (!request.trim() || /病理.{0,12}(?:未|待)|分期.{0,8}(?:未|待)|(?:未|待).{0,9}分期|刚确诊|(?:stage|staging|est[aá]dio|estadiamento|stadium|peringkat).{0,24}(?:pending|unconfirmed|unknown|belum|pendente|desconhecido)|newly diagnosed/i.test(subject)))return tx(
    '先问清病理类型和分期能否明确，再讨论适合你的治疗选择。手头没有报告也可以先咨询。',
    'Ask what is known about the tumour type and stage before comparing treatments. You can ask for a visit even without reports.',
    'Antes de comparar tratamentos, pergunte o que já se sabe sobre o tipo do tumor e o estágio. Pode pedir uma consulta mesmo sem laudos.',
    'Tanyakan jenis dan stadium tumor sebelum membandingkan pilihan pengobatan. Anda bisa meminta konsultasi meski belum memiliki laporan.',
    'Tanya tentang jenis dan peringkat tumor sebelum membandingkan pilihan rawatan. Anda boleh memohon konsultasi walaupun belum ada laporan.')
  if(stage==='implant' || /缺牙|牙列缺失|牙缺失|牙种植|种植修复|implant[- ]supported|missing teeth|dentes perdidos|tanpa gigi/i.test(subject))return tx(
    '可以先说明缺牙位置和咀嚼困难，问清修复方式、临时牙和最终修复分别需要几次到院。',
    'Explain which teeth are missing and any problems chewing. Ask about restoration options and visits for temporary and final teeth.',
    'Explique quais dentes faltam e as dificuldades ao mastigar. Pergunte sobre as opções de reabilitação e as visitas para a prótese provisória e a definitiva.',
    'Jelaskan letak gigi yang tanggal dan kesulitan mengunyah. Tanyakan pilihan penggantian serta kunjungan untuk gigi sementara dan permanen.',
    'Nyatakan gigi yang hilang dan kesukaran mengunyah. Tanya pilihan penggantian dan bilangan lawatan untuk gigi sementara dan kekal.')
  if(stage==='consultation')return tx(
    '先和医生说清最困扰你的变化，问清这次能判断什么、哪些检查会影响下一步。没有检查结果也可以先咨询。',
    'Describe the changes that concern you most and ask what the visit can clarify. You can request an appointment even without test results.',
    'Descreva o que mais preocupa você e pergunte o que a consulta pode esclarecer. Pode pedir uma consulta mesmo sem exames.',
    'Ceritakan perubahan yang paling mengganggu dan tanyakan apa yang bisa dinilai saat konsultasi. Anda bisa bertanya walau belum ada hasil tes.',
    'Ceritakan perubahan yang paling membimbangkan dan tanya perkara yang boleh dinilai. Anda boleh bertanya walaupun belum ada keputusan ujian.')
  if(stage==='radiation' && treatmentStage(request)==='radiation')return tx(
    '可以请医生先判断放疗是否适合你。若适合，再比较照射范围、预期获益和对日常生活的影响。',
    'First ask whether radiation is appropriate. If so, discuss the target area, likely benefit and the impact on daily life.',
    'Pergunte se há indicação de radioterapia. Se houver, converse sobre a área a tratar, o benefício esperado e o impacto na rotina.',
    'Tanyakan apakah radioterapi sesuai. Jika sesuai, bahas area penyinaran, manfaat yang diharapkan, dan dampaknya pada kegiatan sehari-hari.',
    'Tanya sama ada radioterapi sesuai. Jika sesuai, bincangkan kawasan sasaran, manfaat yang dijangka dan kesan pada kehidupan harian.')
  if(stage==='surgery' && treatmentStage(request)==='surgery')return tx(
    '先谈你最希望改善的症状或功能，再问手术和其他选择各能改善多少、恢复期需要哪些帮助。',
    'Describe the main symptom or activity you want to improve. Ask how surgery compares with other options and what support recovery may require.',
    'Explique qual sintoma ou limitação mais incomoda. Pergunte como a cirurgia se compara às alternativas e que apoio a recuperação exigiria.',
    'Jelaskan keluhan atau keterbatasan yang paling mengganggu. Tanyakan perbandingan operasi dengan pilihan lain dan bantuan selama pemulihan.',
    'Jelaskan gejala atau batasan yang paling mengganggu. Tanya perbezaan pembedahan dengan pilihan lain dan sokongan semasa pemulihan.')
  return tx(
    '请医生结合你的情况，比较可选方案的预期改善、风险和复查安排，再决定是否在中国继续治疗。',
    'Discuss the likely benefits, risks and follow-up for each option before deciding whether to continue care in China.',
    'Compare os benefícios esperados, os riscos e o acompanhamento de cada opção antes de decidir se vai prosseguir na China.',
    'Bandingkan manfaat, risiko, dan jadwal kontrol tiap pilihan sebelum memutuskan apakah akan melanjutkan perawatan di Tiongkok.',
    'Bandingkan manfaat, risiko dan susulan setiap pilihan sebelum membuat keputusan untuk meneruskan rawatan di China.')
}

export function visitOpening(b:Budget,stage:Stage,focus:string,lang:PatientLanguage,request='') {
  const tx=patientCopy(lang)
  const subject=subjectOf(b,lang)
  const direction=careDirection({disease:b.disease,standard:''},lang) || focus
  const specialty=direction.replace(/评估$/,'')
  const topic=subject && !specialty.includes(subject) && !subject.includes(specialty) ? subject : ''
  const intro=tx(
    (topic?'关于'+topic+'，':'')+(/评估$/.test(direction)?'可以先咨询在中国做'+direction+'的安排。':'来华初诊可以先联系'+direction+'。'),
    'For a first visit in China, you can contact the '+direction.replace(/^the +/i,'').replace(/^[A-Z](?=[a-z])/, c=>c.toLowerCase())+' team'+(topic?' about '+topic.replace(/^[A-Z](?=[a-z])/, c=>c.toLowerCase()):'')+'.',
    'Você pode pedir uma primeira consulta na China em '+direction+(topic?' para conversar sobre '+topic:'')+'.',
    'Anda dapat menghubungi layanan '+direction+' di Tiongkok untuk konsultasi awal'+(topic?' mengenai '+topic:'')+'.',
    'Anda boleh menghubungi perkhidmatan '+direction+' di China untuk konsultasi awal'+(topic?' tentang '+topic:'')+'.')
  const priority=firstDecision(b,stage,lang,request)
  if(lang==='zh' && /^症状评估（[^）]+咨询）$/.test(b.disease))
    return {intro:'你选择了'+b.disease.slice(5,-1)+'。只凭目前描述的症状，还不能确定病因。',priority}
  if(lang==='zh' && direction==='相关专科'){
    const about=topic && !/^综合医学评估$/.test(topic)?'关于'+topic+'，':''
    return {intro:about+'出发前可以先联系我们，了解在中国该约哪类门诊、初诊能解决什么问题。',priority}
  }
  if(lang==='en' && direction==='the relevant specialty')
    return {intro:'Before travelling, ask us which clinic in China can help'+(topic?' with '+topic:'')+' and what a first visit can clarify.',priority}
  return {intro,priority}
}
