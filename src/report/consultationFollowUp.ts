import { careDirection } from './careDirection.js'
import { inferredDuration } from './guideCards.js'
import { definiteLargest } from './patientCostText.js'
import { patientQuestions } from './patientQuestions.js'
import { patientCopy, visitStage, type Budget, type PatientLanguage } from './patientContext.js'

// For a single priced visit, the remaining question is what might be
// needed beyond it. The same action belongs in the guide and comparison.
export function firstVisitFollowUp(b:Budget, lang:'zh'|'en') {
  const field=careDirection(b,lang)
  if(lang==='zh'){
    const doctor=field && /科$/.test(field) && field.length<=12 ? field+'医生' : '专科医生'
    return '如有需要，你可以选择付费专业评估。我们可帮你匹配'+doctor+'，核对初诊和可能的检查费用。'
  }
  const doctor=field && field.length<=50 && !/\p{Script=Han}/u.test(field)
    ? 'a specialist in '+field.replace(/^[A-Z](?=[a-z])/,s=>s.toLowerCase()) : 'a specialist'
  return 'An optional paid review can help you find '+doctor+' and check the visit fee and the cost of any tests you may need.'
}

// The product offer is determined by the selected service and provider
// direction. Never ask a model to decide whether the service is paid, or
// imply a confirmed appointment or a binding price.
export function nextReview(b:Budget, lang:'zh'|'en') {
  const stage=visitStage(b)
  if (stage==='consultation' && b.medical.length===1 && !b.screeningOffers) return firstVisitFollowUp(b,lang)
  const zh=lang==='zh'
  const lead=careDirection(b,lang)
  const field=lead && !/[\d%:：，。、]/.test(lead) ? lead : ''
  const row=b.medical.find(m=>!m.cny) ?? definiteLargest(b.medical)
  const label=(row?.item || b.standard).trim()
  const short=label.length<=(zh?16:55) && !inferredDuration(label) && !/\d|[\n。；、:：;!?%％¥$]|unknown|未定|另计|待确认|分开|收费范围|^\s*[-—]\s*$/i.test(label)
  const multiple=stage==='radiation' && /(?:保乳|手术|切除术|lumpectomy|surgery|resection)/i.test(b.standard)
  const scope=short ? label : ({
    consultation:['初诊和补查','the visit and any further tests'],
    planning:['评估和制订方案','assessment and planning'],
    surgery:['手术及相关住院','the operation and related hospital care'],
    radiation:multiple?['手术和放疗','surgery and radiation therapy']:['放疗各阶段','each stage of radiation therapy'],
    cell:['细胞制剂和院内服务','the cell product and hospital services'],
    implant:['种植和后续修复','implant placement and restoration'],
    treatment:['各阶段诊疗','each stage of care'],
  } as const)[stage][zh?0:1]
  if (zh) {
    const doctor=field.endsWith('科') && field.length<=10 ? field+'医生' : '专科医生'
    return '如需付费专业评估，我们可帮你匹配'+doctor+'，核对'+scope.replace(/(?:的)?(?:费用|费)$/,'')+'的费用。'
  }
  const doctor=field && field.length<=52 && !/\p{Script=Han}/u.test(field) ?
    'a specialist in '+field.replace(/^[A-Z](?=[a-z])/,s=>s.toLowerCase()) : 'a specialist'
  const expense=short?'what the estimate for “'+scope.replace(/\.$/,'')+'” covers':'the cost of '+scope
  return 'An optional paid review can help you find '+doctor+' and check '+expense+'.'
}

// Keep the original writer's answer whenever it is usable. When an archive
// contains a sales promise or a mandatory checklist, recover a useful action
// from the patient's question and the scope of the priced visit.
export function consultationFollowUp(b:Budget,lang:PatientLanguage,request:string,item:string,document?:string) {
  const tx=patientCopy(lang)
  const goals=new Set(patientQuestions(request).map(q=>q.name))
  const stage=visitStage(b)
  if(b.medical.some(m=>!m.cny))return tx(
    '付费专业评估可帮你联系相关专科医生，核对“'+item+'”的适用条件和费用。',
    'An optional paid review can help you find a specialist to check whether “'+item+'” applies and what to budget for it.',
    'Antes de decidir se o tratamento cabe no orçamento, pergunte quanto reservar para “'+item+'”. Podemos consultar a equipe sobre o preço e as condições de acesso.',
    'Tanyakan berapa biaya “'+item+'” sebelum memutuskan apakah anggaran cukup untuk seluruh perawatan. Kami bisa membantu menanyakan biaya dan persyaratannya kepada tim dokter.',
    'Tanya anggaran kos “'+item+'” sebelum menilai sama ada bajet mencukupi untuk keseluruhan rawatan. Kami boleh membantu menyemak kos dan syaratnya dengan pasukan rawatan.')
  if(stage==='implant')return tx(
    '考虑来华种牙，往返安排和牙齿本身的费用都要算。我们可以帮你问清临时牙和最终修复分别要去几次、各算哪些费用，再决定是否需要专业评估。',
    'We can help check how many visits the temporary and final restorations may take and what each would cost.',
    'Podemos ajudar a conferir o número de visitas e os custos da prótese provisória e da definitiva.',
    'Kami dapat membantu menanyakan jumlah kunjungan serta biaya gigi sementara dan restorasi akhir.',
    'Kami boleh membantu menyemak bilangan lawatan dan kos gigi sementara serta pemulihan akhir.')
  if(stage==='radiation')return tx(
    '如果医生已建议放疗，可以告诉我们建议的技术和次数。专业评估能帮你比较可选医院，核对定位、计划和实际照射分别如何收费。',
    'If your doctor has suggested radiotherapy, tell us the technique and number of sessions discussed. A professional review can compare centres and check fees for simulation, planning and treatment.',
    'Se já indicaram radioterapia, diga qual técnica e quantas sessões foram propostas. Uma avaliação profissional pode comparar centros e verificar custos de simulação, planejamento e tratamento.',
    'Jika dokter menyarankan radioterapi, beri tahu kami teknik dan jumlah sesi yang diusulkan. Penilaian profesional dapat membandingkan rumah sakit serta biaya simulasi, perencanaan dan penyinaran.',
    'Jika doktor mencadangkan radioterapi, beritahu kami teknik dan bilangan sesi yang dicadangkan. Penilaian profesional boleh membandingkan pusat serta caj simulasi, perancangan dan penyinaran.')
  if(goals.has('visits')||goals.has('stay')||goals.has('appointment'))return tx(
    '我们可以帮你向门诊核对哪些环节能排在同一次行程里，哪些可能要另约，以及多来一次会增加哪些费用。',
    'We can ask the clinic which steps may fit into one trip, what might need a separate visit and how that would affect costs.',
    'Podemos perguntar à clínica o que cabe na mesma viagem, o que pode exigir um retorno e como isso mudaria os custos.',
    'Kami dapat menanyakan tahapan yang mungkin selesai dalam satu perjalanan, kapan perlu kembali dan pengaruhnya terhadap biaya.',
    'Kami boleh bertanya langkah yang boleh dibuat dalam satu perjalanan, yang mungkin memerlukan lawatan lain dan kesannya terhadap kos.')
  if(document && (goals.has('records')||goals.has('recheck')||goals.has('access')||
      stage==='consultation'||stage==='planning'))return tx(
    '手边如果有“'+document+'”，可以先问国内医生能否沿用。我们可以帮你核对初诊能看哪些资料、哪些情况需要另做检查和付费。',
    'If “'+document+'” is on your list of records, ask what a specialist in China can review before repeating tests. We can help check what the first visit covers and when new tests would cost extra.',
    'Se já tiver “'+document+'”, pergunte sobre o uso desse material na consulta na China. Podemos verificar o que está incluído na consulta e quando novos exames teriam custo à parte.',
    'Jika sudah memiliki “'+document+'”, tanyakan apakah dokter di Tiongkok bisa menggunakannya. Kami dapat membantu memeriksa cakupan kunjungan pertama dan kapan tes baru dikenai biaya tambahan.',
    'Jika anda sudah mempunyai “'+document+'”, tanya sama ada doktor di China boleh menggunakannya. Kami boleh menyemak apa yang termasuk dalam lawatan pertama dan bila ujian baharu dikenakan caj tambahan.')
  if(goals.has('choice') && b.alternative && b.alternative!==b.standard)return tx(
    '如果还拿不准该选哪种方案，可以告诉我们你最在意的差别。专业评估能结合你的情况比较医院和医生的建议，核对两种选择的实际开支。',
    'If you are weighing the options, tell us which difference matters most to you. A professional review can compare hospitals, clinical recommendations and likely out-of-pocket costs.',
    'Se estiver em dúvida, diga qual diferença é mais importante para você. Uma avaliação profissional pode comparar hospitais, orientações dos médicos e os gastos previstos em cada opção.',
    'Jika Anda masih menimbang pilihan, beri tahu kami perbedaan yang paling penting bagi Anda. Penilaian profesional dapat membandingkan rumah sakit, saran dokter dan perkiraan biaya tiap pilihan.',
    'Jika masih menimbang pilihan, beritahu kami perbezaan yang paling penting bagi anda. Penilaian profesional boleh membandingkan hospital, cadangan doktor dan anggaran kos setiap pilihan.')
  return tx(
    '想知道“'+item+'”在不同医院的费用差在哪儿，可以先咨询我们。专业评估能按相同的服务内容比较，帮你看清报价里含什么、哪些情况会另收费。',
    'Ask us what affects the price of “'+item+'”. A professional review can compare the same services across hospitals and check what each estimate includes or charges separately.',
    'Pergunte o que influencia o preço de “'+item+'”. Uma avaliação profissional pode comparar os mesmos serviços entre hospitais e verificar o que está incluído ou é cobrado à parte.',
    'Tanyakan apa yang memengaruhi biaya “'+item+'”. Penilaian profesional dapat membandingkan layanan yang sama antar rumah sakit serta memeriksa apa yang sudah termasuk dan yang ditagih terpisah.',
    'Tanya tentang faktor yang mempengaruhi caj “'+item+'”. Penilaian profesional boleh membandingkan perkhidmatan yang sama di beberapa hospital serta menyemak perkara yang termasuk atau dicaj berasingan.')
}
