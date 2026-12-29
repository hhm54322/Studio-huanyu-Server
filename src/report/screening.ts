import { menuDigest, screenedPackages, screeningMenu } from './pricing/screeningMenu.js'
import { paediatricRequest } from './pricing/serviceTopics.js'
import { convertUsd, reportExchange } from './pricing/exchange.js'
import { patientCopy, type PatientLanguage } from './patientContext.js'
import type { GeneratedReport } from './types.js'

const basic=/基础|常规体检|普通体检|简易|体检.{0,20}(?:血常规|心电)|basic|routine|básic[oa]|de rotina|pemeriksaan (?:kesehatan |kesihatan )?(?:dasar|rutin|asas)|saringan asas/i
const name=/(?:(?:清华大学附属)?北京)?清华长庚医院|(?:Hospital |Rumah Sakit )?Beijing Tsinghua Changgung(?: Hospital)?/iu

// Match the requested scope positively. A test, hospital, patient condition
// or payment arrangement not described by this menu must not be swallowed by
// the word "check-up". Unmatched questions keep their own assessed plan.
const packagePhrases=[
  /血常规(?:检查|检验)?|(?:常规|多导联)?心电图(?:检查)?|尿常规|肝功能三项|胸部X(?:光|线)|内科|外科|眼科|耳鼻喉科/giu,
  /\b(?:cbc|ecg|ekg|(?:complete |full )?blood count|(?:routine )?electrocardiogram|hemograma(?: completo)?|eletrocardiograma|hitung darah(?: lengkap)?|pemeriksaan darah lengkap|darah lengkap|kiraan darah(?: penuh| lengkap)?|elektrokardiogram|urinalysis|exame de urina|chest x ray|radiografia de tórax|rontgen dada)\b/giu,
  /(?:[1-9]\d|1[01]\d)岁|健康管理中心|北京|来华|中国|体检|健康筛查|健康检查|项目|套餐|简易|基础|常规|普通|商务|高端|标准|方案|男女|男士|女士|女性|男性|目前|今年|本人|计划|我|希望|打算|想|请问|了解|咨询|比较|预订|预约|包括|包含|覆盖|哪些|哪种|区别|不同|差别|差异|对比|是否|可以|准备|大致|大概|费用|收费|价格|预算|需要|花费|总共|自费|多少|钱|检查|安排|[个有还和与及要加吗呢含到在来去是做的想比问查了或]/gu,
  /\b(?:i|we|would|like|want|to|know|about|book|please|can|could|you|my|for|an?|the|one|with|price|prices|costs?|fees?|budget|much|does|do|how|where|what|which|self pay|out of pocket|paying|includes?|including|included|estimate|is|are|it|be|and|or|of|compare|comparison|difference|between|in|at|china|beijing|health|medical|physical|screening|check up|checkup|routine|basic|simple|standard|vs|executive|premium|packages?|tests?|exams?|examination|international|visitor|patient|male|female|women|men|adult)\b/giu,
  /\b(?:qual|quanto|custa[m]?|preço|valor|custo[s]?|gostaria|saber|de|do|da|um|uma|o|a|ou|e|para|na|no|com|inclui|incluindo|exames?|básic[oa]|simples|rotina|saúde|executivo|completo|particular|pacote[s]?|pequim|diferença|entre|pago|em|são|quais|os|as|por)\b/giu,
  /\b(?:berapa(?:kah)?|apakah|adakah|biaya|kos|harga|caj|anggaran|saya|ingin|mahu|tahu|untuk|di|ke|atau|dan|dengan|yang|termasuk|meliputi|mencakup|mengandungi|pemeriksaan|kesehatan|kesihatan|saringan|asas|dasar|rutin|eksekutif|mandiri|sendiri|paket|pakej|tiongkok|ujian|tes)\b/giu,
]
function samePackageScope(request:string){
  let text=request.normalize('NFKC').replace(name,' ').replace(/[\p{P}\p{Z}\s+]+/gu,' ').trim()
  for(const terms of packagePhrases)text=text.replace(terms,' ')
  return !text.trim()
}

export function matchesScreeningMenu(report:GeneratedReport,request:string,birth?:string|null) {
  const {team:t,budget:b}=report.aning
  const h=t.hospitals[0]
  if(t.hospitals.length!==1 || !h || !name.test(h.name) || h.name.replace(name,'').trim() ||
     !/^(?:北京[市]?|Beijing|Pequim)$/i.test(h.city) || paediatricRequest(birth,request))return false
  if(!screeningMenu.match(request) || !basic.test(request) || !samePackageScope(request))return false
  return screeningMenu.match([b.disease,b.standard].join(' '))
}

export function applyScreeningMenu(report: GeneratedReport, lang: PatientLanguage, request: string, birth?:string|null) {
  const {budget:b,team:t,world:w,pricing}=report.aning
  const tx=patientCopy(lang)
  const previouslyListed=b.screeningOffers
  delete b.screeningOffers
  if(!matchesScreeningMenu(report,request,birth) || w.routes.length<2) {
    if(previouslyListed || pricing?.budgetBasis?.source==='btScreen') {
      // Do not carry a stale package into a different hospital or scope.
      for (const row of b.medical)row.cny=null
      b.alternativeCny=null
      for(const row of w.routes.slice(0,2))row.local=row.usd=null
      if(pricing)delete pricing.budgetBasis
    }
    return
  }
  const evidence=pricing?.references?.find(r=>r.id==='btScreen' && r.url===screeningMenu.url && r.digest===menuDigest)
  const age=Date.now()-Date.parse(evidence?.checkedAt||'')
  const approved=age>=0 && age<=6*3600*1000
  if(!approved && !previouslyListed)return
  const clinic=t.hospitals[0]
  const simple=tx('简易基础体检套餐','Simple basic check-up','Check-up básico simplificado','Paket pemeriksaan kesehatan dasar sederhana','Pakej pemeriksaan kesihatan asas ringkas')
  const business=tx('商务体检套餐','Executive check-up packages','Check-ups executivos','Paket pemeriksaan kesehatan eksekutif','Pakej pemeriksaan kesihatan eksekutif')
  const included=tx('内科、外科、眼科、耳鼻喉科、血常规、尿常规、肝功能三项、胸部X光和多导联心电图。',
    'Medical, surgical, eye and ENT examinations, blood count, urinalysis, three liver tests, chest X-ray and a multi-lead ECG.',
    'Exames de clínica médica, cirurgia, olhos e otorrinolaringologia, hemograma, exame de urina, três testes hepáticos, radiografia de tórax e ECG de múltiplas derivações.',
    'Pemeriksaan penyakit dalam, bedah, mata, dan THT, hitung darah lengkap, urinalisis, tiga tes hati, rontgen dada, serta EKG multihantaran.',
    'Pemeriksaan perubatan dalaman, pembedahan, mata dan telinga, hidung dan tekak, kiraan darah penuh, ujian air kencing, tiga ujian hati, sinar-X dada dan ECG berbilang sadapan.')
  const extended=tx('两个商务套餐均列有胸部CT、头颅磁共振、超声和营养咨询。按各自清单独立计价。',
    'Both executive options list chest CT, brain MRI, ultrasound and a nutrition consultation. Each has its own list and price.',
    'Ambos incluem tomografia de tórax, ressonância da cabeça, ultrassom e consulta nutricional. Cada pacote tem sua própria lista e seu preço.',
    'Keduanya mencakup CT dada, MRI kepala, USG, dan konsultasi gizi. Daftar dan harga tiap paket berbeda.',
    'Kedua-duanya menyenaraikan CT dada, MRI kepala, ultrabunyi dan konsultasi pemakanan. Setiap pakej mempunyai senarai dan harga tersendiri.')
  const focus=tx('血常规和心电图都已包含，无需重复相加。','The blood count and ECG are included. Count each only once.',
    'O hemograma e o ECG já estão incluídos. Não some esses exames novamente.',
    'Hitung darah lengkap dan EKG sudah termasuk. Jangan menghitungnya dua kali.',
    'Kiraan darah penuh dan ECG sudah termasuk. Jangan tambah cajnya sekali lagi.')
  const after=tx('额外检查、异常后的复诊及治疗未计入。','Additional tests, follow-up for abnormal results and treatment are outside this estimate.',
    'Exames extras, retorno por alterações e tratamento ficam fora desta estimativa.',
    'Tes tambahan, kontrol karena hasil abnormal, dan pengobatan tidak dihitung.',
    'Ujian tambahan, susulan untuk keputusan luar biasa dan rawatan tidak dikira.')
  const confirm=tx('预约前，问清健康管理中心能否按这个预算为你安排体检。','Ask the centre whether you can book the check-up at this price as an international patient.',
    'Confirme se pode agendar o check-up por esse valor como paciente internacional particular.',
    'Pastikan apakah Anda bisa memesan pemeriksaan dengan biaya ini sebagai pasien internasional mandiri.',
    'Semak sama ada anda boleh menempah pemeriksaan pada kos ini sebagai pesakit antarabangsa yang membayar sendiri.')
  const choice=tx('先看你希望查什么，再请医生按症状和既往情况判断是否要扩展项目。',
    'Start with your screening goals and ask which additional tests would be useful given your symptoms and history.',
    'Parta dos seus objetivos e pergunte que exames a mais seriam úteis considerando seus sintomas e seu histórico.',
    'Jelaskan tujuan pemeriksaan dan tanyakan tes tambahan yang sesuai dengan gejala serta riwayat Anda.',
    'Nyatakan tujuan pemeriksaan dan tanya ujian tambahan yang sesuai dengan gejala serta sejarah kesihatan anda.')
  const scope=tx('以'+clinic.name+'为例，以下是相互独立的整套自费项目。','These are separate self-pay packages at '+clinic.name+'.',
    'São pacotes particulares independentes do '+clinic.name+'.','Ini adalah pilihan paket terpisah untuk pasien mandiri di '+clinic.name+'.',
    'Pilihan ini ialah pakej berasingan untuk pesakit yang membayar sendiri di '+clinic.name+'.')
  const lead=tx('如你主要关心血常规和心电图，可以先看简易基础套餐。','For a blood count and ECG, first look at the simple basic package.',
    'Para hemograma e ECG, comece pelo pacote básico simplificado.','Jika tujuan utamanya hitung darah lengkap dan EKG, lihat dulu paket dasar sederhana.',
    'Jika tumpuan anda ialah kiraan darah penuh dan ECG, lihat pakej asas ringkas dahulu.')
  const join=lang==='zh'?'':' '
  const price=screenedPackages[0].simple.cny
  const base:[number,number]|null=approved?[price,price]:null
  const variants=tx('女士|男士','Women|Men','Mulheres|Homens','Wanita|Pria','Wanita|Lelaki').split('|')
  if(approved)b.screeningOffers=screenedPackages.map((entry,i)=>({label:variants[i],cny:entry.business.cny}))
  if(pricing){
    delete pricing.budgetBasis
    delete pricing.optionalPrices
    delete pricing.scenarios
    delete pricing.studySamples
    if(approved && evidence)pricing.budgetBasis={kind:'posted',source:evidence.id,checkedAt:evidence.checkedAt,digest:evidence.digest}
  }
  b.standard=simple
  b.alternative=business
  b.standardDescription=included
  b.alternativeDescription=extended
  b.alternativeCny=null
  b.alternativeBasis='independent'
  b.standardNote=focus
  b.alternativeNote=choice
  b.planComparison=scope
  b.medical=[{item:simple,cny:base,note:focus}]
  b.costAdvice=after
  // Do not carry a second charge for a component included in the package.
  if (b.extras)b.extras=b.extras.filter(item=>!/^(?:胸部X光|胸片|血常规|常规心电图|chest x-ray|radiografia de tórax|rontgen dada|sinar-x dada|ECG|EKG|hemograma|kiraan darah penuh)$/iu.test(item.item.trim()))
  const conditions=previouslyListed && b.patientReminders?.[2]?.startsWith(choice) ? b.patientReminders[2] : choice
  b.patientReminders=[confirm,after,conditions]
  const preserveAdvice=previouslyListed && approved && !!b.guide
  const visit=tx('来华体检可以先联系'+clinic.name+'健康管理中心。','You can contact the health screening centre at '+clinic.name+' about a check-up in China.',
    'Para fazer um check-up na China, entre em contato com o centro de saúde do '+clinic.name+'.',
    'Untuk pemeriksaan di Tiongkok, hubungi pusat pemeriksaan kesehatan di '+clinic.name+'.',
    'Untuk pemeriksaan di China, hubungi pusat saringan kesihatan di '+clinic.name+'.')
  const askedAboutBoth=/血常规|blood count|CBC|hemograma|kiraan darah|hitung darah|darah lengkap/i.test(request) &&
    /心电图|ECG|EKG|electrocardiogram|eletrocardiograma|elektrokardiogram/i.test(request)
  const comparePackages=/高端|商务|区别|差别|比较|executiv|premium|compare|comparar|perbezaan|perbedaan|eksekutif/i.test(request)
  const goal=askedAboutBoth ? tx(
    '你问的血常规和心电图，简易基础套餐里两项都有。',
    'The simple basic check-up covers both tests you asked about, the blood count and the ECG.',
    'O check-up básico simplificado inclui os dois exames que você mencionou, o hemograma e o eletrocardiograma.',
    'Paket dasar sederhana sudah mencakup dua pemeriksaan yang Anda tanyakan, hitung darah lengkap dan EKG.',
    'Pakej asas ringkas sudah merangkumi kedua-dua ujian yang anda tanyakan, kiraan darah penuh dan ECG.') : lead
  const difference=tx('如果只为这两项，不必为商务套餐里的影像检查多付费。',
    'If those are your only priorities, there is no need to pay for an executive package to get them.',
    'Se precisa apenas desses dois exames, não é necessário pagar pelo pacote executivo.',
    'Jika hanya memerlukan keduanya, Anda tidak perlu membayar paket eksekutif.',
    'Jika anda hanya memerlukan dua ujian itu, anda tidak perlu membayar untuk pakej eksekutif.')
  if(!preserveAdvice)b.message=[goal,askedAboutBoth&&comparePackages?difference:visit].join(join)
  if(!preserveAdvice)b.uncertainty=tx('若医生建议加查，先问清加查的用途、费用和取结果的日期，再决定是否调整返程。',
    'If the doctor suggests another test, ask why, how much it would cost and when results would be ready before changing your return plans.',
    'Se o médico sugerir outro exame, pergunte por quê, quanto custa e quando sai o resultado antes de alterar a volta.',
    'Jika dokter menyarankan tes tambahan, tanyakan alasan, biaya, dan waktu keluarnya hasil sebelum mengubah jadwal pulang.',
    'Jika doktor mencadangkan ujian tambahan, tanya sebab, kos dan tarikh keputusan sebelum mengubah rancangan pulang.')
  // Pricing the same package does not create an order to undergo its tests.
  for(const [i,r] of w.routes.slice(0,2).entries()){
    r.method=i?business:simple
    r.currency='CNY'
    r.local=i?null:base
    r.usd=convertUsd(r.local,'CNY',reportExchange(pricing?.exchange))
    r.tech=i?extended:included
    r.outcome=i?choice:focus
    r.experience=confirm
  }
  if(!preserveAdvice)w.interpretation=[
    tx('比较两地体检费时，先确认是否包含同一组检查和报告解读。',
      'When comparing check-up fees, check whether each package covers the same tests and a review of the results.',
      'Verifique se os pacotes incluem os mesmos exames e a interpretação dos resultados.',
      'Periksa apakah setiap paket mencakup tes yang sama dan penjelasan hasilnya.',
      'Semak sama ada setiap pakej merangkumi ujian yang sama dan penerangan keputusan.'),
    tx('考虑商务套餐前，问医生新增的影像检查会怎样影响后续安排。',
      'Before choosing an executive package, ask how the additional scans would affect follow-up.',
      'Antes de optar pelo pacote executivo, pergunte como os exames de imagem extras mudariam o acompanhamento.',
      'Sebelum memilih paket eksekutif, tanyakan bagaimana pemindaian tambahan memengaruhi tindak lanjut.',
      'Sebelum memilih pakej eksekutif, tanya bagaimana imbasan tambahan mempengaruhi susulan.'),
    tx('如果结果出来时我已经回国，哪些可以线上讨论，哪些需要当面复查？',
      'If I am home when results arrive, which can we discuss remotely and which need an in-person visit?',
      'Se eu já estiver em casa, quais resultados podemos discutir à distância e quais exigem retorno presencial?',
      'Jika saya sudah pulang, hasil mana yang bisa dibahas secara daring dan mana yang memerlukan kunjungan langsung?',
      'Jika saya sudah pulang, keputusan mana yang boleh dibincangkan dalam talian dan mana yang memerlukan lawatan bersemuka?')]
  clinic.fee=simple
  clinic.feeLabel=tx('计费项目','Priced service','Serviço cobrado','Layanan yang dihitung','Perkhidmatan yang dikira')
  const centre=tx('健康管理中心','Health screening centre','Centro de medicina preventiva','Pusat pemeriksaan kesehatan','Pusat saringan kesihatan')
  const compare=tx('对照项目清单，先分清哪些已经包含、哪些要单独预约。','Compare the lists to see what is included and what needs a separate appointment.',
    'Compare as listas para saber o que está incluído e o que precisa de outra consulta.',
    'Bandingkan daftar untuk mengetahui apa yang termasuk dan apa yang memerlukan janji terpisah.',
    'Bandingkan senarai untuk mengetahui perkara yang termasuk dan perkara yang memerlukan temu janji lain.')
  const interpretation=tx('拿到报告后，请主检医生说明哪些发现需要复查、什么情况才需要专科就诊。',
    'Ask the reviewing clinician which findings need another test and which warrant a specialist visit.',
    'Peça ao médico que explique quais achados exigem novo exame ou consulta especializada.',
    'Tanyakan kepada dokter hasil mana yang memerlukan pemeriksaan ulang atau konsultasi spesialis.',
    'Tanya doktor keputusan mana yang memerlukan ujian ulangan atau konsultasi pakar.')
  clinic.level=centre
  clinic.profile=tx('该中心分别列出简易基础、基础和商务体检套餐，项目清单各不相同。',
    'The centre lists simple basic, basic and executive check-ups, each with its own set of tests.',
    'O centro oferece check-ups básico simplificado, básico e executivo, com listas de exames distintas.',
    'Pusat ini mencantumkan paket dasar sederhana, dasar, dan eksekutif dengan daftar pemeriksaan berbeda.',
    'Pusat ini menyenaraikan pakej asas ringkas, asas dan eksekutif dengan senarai ujian yang berbeza.')
  clinic.tech=comparePackages?extended:included
  clinic.mdt=interpretation
  clinic.international=confirm
  clinic.fit=tx('希望比较基础与扩展体检的具体项目。','You want to compare the actual tests in basic and extended packages.',
    'Você quer comparar os exames de cada pacote.','Anda ingin membandingkan isi tiap paket pemeriksaan.','Anda mahu membandingkan kandungan setiap pakej pemeriksaan.')
  clinic.reason=compare
  clinic.choiceSummary=[clinic.name,centre].join(' · ')
  delete clinic.serviceLabel
  delete clinic.highlight
  t.selection=tx('如果停留时间短，预约时就问好检查日期、何时出报告，以及回国后能否听取解读。',
    'For a short stay, ask when the tests can be done, when results will be ready and whether a review is possible from home.',
    'Se a estadia for curta, pergunte quando poderá fazer os exames, quando saem os resultados e se poderá discuti-los de casa.',
    'Jika waktu terbatas, tanyakan jadwal tes, kapan laporan tersedia, dan apakah hasilnya bisa dibahas setelah pulang.',
    'Jika masa terhad, tanya tarikh pemeriksaan, bila laporan siap dan sama ada keputusan boleh dibincangkan setelah pulang.')
  t.teamOverview=interpretation
  delete t.teamCaption
  delete t.rolesHeading
  delete t.coordination
  for (const role of t.roles) role.title=role.description=''
  if (!preserveAdvice && t.timeline.length===4) {
    for(const step of t.timeline) step.title=step.description=''
    t.timeline[1].description=tx('向主检医生说明症状和既往检查。对照当天项目及准备要求，加项前问清用途与费用。',
      'Discuss symptoms and previous results. Check the test list and preparation instructions. Ask about the purpose and price of any additions.',
      'Informe os sintomas e exames anteriores. Confira os itens e o preparo. Pergunte a finalidade e o preço de qualquer exame extra.',
      'Jelaskan gejala dan hasil sebelumnya. Periksa daftar serta petunjuk persiapan. Tanyakan tujuan dan harga tes tambahan.',
      'Terangkan gejala dan keputusan terdahulu. Semak senarai serta arahan persediaan. Tanya tujuan dan harga ujian tambahan.')
    t.timeline[2].description=interpretation
  }
  t.upgradeIntro=tx('只想比较套餐，可先看上面的项目和价格。如果担心既往体检的某个异常，可以再咨询是否值得请医生复核。',
    'For package prices, start with the lists above. If a previous finding concerns you, ask whether a professional review would help.',
    'Para comparar preços, veja os pacotes acima. Se algum resultado anterior preocupa você, pergunte se vale a pena uma análise profissional.',
    'Untuk membandingkan harga, lihat paket di atas. Jika ada hasil lama yang mengkhawatirkan, tanyakan apakah tinjauan dokter akan membantu.',
    'Untuk membandingkan harga, lihat pakej di atas. Jika keputusan terdahulu merisaukan anda, tanya sama ada semakan doktor boleh membantu.')
  t.upgrade=tx('若已有体检报告，专业评估可梳理异常项、适合咨询的科室，以及值得向医生确认的问题。',
    'If you have results, a professional review can organise the findings, relevant specialties and questions for the clinician.',
    'Com os resultados em mãos, a avaliação profissional pode organizar os achados, as especialidades e as perguntas para a consulta.',
    'Jika Anda memiliki hasil, penilaian profesional dapat merangkum temuan, spesialis terkait, dan pertanyaan untuk dokter.',
    'Jika anda ada keputusan, penilaian profesional boleh merumuskan penemuan, bidang kepakaran dan soalan untuk doktor.')
  t.costFactors=after
  t.quoteNote=confirm
}
