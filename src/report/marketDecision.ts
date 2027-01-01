import { firstVisitFollowUp } from './consultationFollowUp.js'
import { total } from './aningBudget.js'
import { careDirection } from './careDirection.js'
import { patientCopy, phaseCopy, triageOnly, visitStage, type PatientLanguage, type ReportContent } from './patientContext.js'

type Row = ReportContent['world']['routes'][number]

// Fees, care pathways and access arrangements are different things. A
// booking example must never turn into a rate or a promised appointment.
function chinaAccess(a: ReportContent, lang: PatientLanguage) {
  const b=a.budget, tx=patientCopy(lang)
  const visit=visitStage(b)==='consultation'
  const specialist=careDirection(b,lang)
  const site=tx('来华就医咨询','China care coordination','Atendimento na China',
    'Koordinasi perawatan di Tiongkok','Penyelarasan penjagaan di China')
  return {
    site:specialist ? site+' · '+specialist : site,
    arrangement:visit
      ? tx('先告诉我们这次想弄清什么。我们可以帮你联系相应专科，核对初诊费用和可约日期。',
        'Tell us what you want to find out. We can contact the relevant clinic about the first visit fee and available dates.',
        'Conte o que deseja esclarecer. Podemos contatar a especialidade e conferir o valor e as datas da primeira consulta.',
        'Ceritakan apa yang ingin Anda ketahui. Kami dapat menghubungi klinik terkait untuk memeriksa biaya dan jadwal konsultasi awal.',
        'Beritahu kami perkara yang ingin diketahui. Kami boleh menghubungi klinik berkenaan untuk menyemak caj dan tarikh konsultasi pertama.')
      : tx('可先请我们把你的需求转给对应专科，核对接诊条件、自费项目和到院次数。',
        'We can take your questions to the relevant specialist team and check eligibility, self-pay items and required visits.',
        'Podemos consultar a equipe sobre os critérios de atendimento, os itens particulares e o número de visitas.',
        'Kami dapat menanyakan syarat penerimaan, biaya mandiri, dan jumlah kunjungan kepada tim terkait.',
        'Kami boleh menyemak syarat penerimaan, caj bayaran sendiri dan bilangan lawatan dengan pasukan berkaitan.'),
    preparation:visit
      ? tx('有报告可先发来，提前了解哪些结果能用、是否需要带原片，避免漏带资料。',
        'If you have reports, share them first to check which results can be used and whether to bring the original images.',
        'Se tiver laudos, envie-os para conferir quais resultados podem ser usados e se deve levar as imagens originais.',
        'Jika ada, kirim laporan untuk memeriksa hasil yang dapat digunakan dan apakah berkas gambar asli perlu dibawa.',
        'Hantar laporan jika ada untuk menyemak keputusan yang boleh digunakan dan sama ada imej asal diperlukan.')
      : tx('订票前分清初诊和治疗日期，问清哪些步骤可以在同一次停留内安排。',
        'Before booking flights, distinguish the first visit from treatment dates and check which steps can fit into one stay.',
        'Antes de comprar passagens, separe a data da consulta da data do tratamento e veja quais etapas cabem em uma só viagem.',
        'Bedakan jadwal konsultasi dan terapi. Sebelum memesan tiket, periksa tahap yang bisa dijalani dalam satu perjalanan.',
        'Bezakan tarikh konsultasi dan rawatan. Sebelum menempah tiket, semak langkah yang boleh dibuat dalam satu perjalanan.'),
  }
}

const money=(value: [number, number], code: string) =>
  code+' '+[...new Set(value)].map(n=>n.toLocaleString('en-US',{maximumFractionDigits:2})).join('–')

function sameVisit(r:Row) {
  return r.visitQuote?.scope==='consultation' && !r.visitQuote.from && !!r.visitQuote.facility &&
    !!r.usd && r.usd[0]>0 && r.usd[1]>=r.usd[0] && !!r.local && r.local[0]>0 && r.local[1]>=r.local[0]
}

function consultationGuidance(a:ReportContent,lang:PatientLanguage,home:Row) {
  const b=a.budget, tx=patientCopy(lang)
  home.wait=tx('先选院区和出诊医生，再按可约日期安排行程。','Choose the campus and doctor, then plan around available dates.',
    'Escolha a unidade e o médico e planeje a viagem de acordo com a agenda.',
    'Pilih lokasi dan dokter, lalu sesuaikan perjalanan dengan jadwal yang tersedia.',
    'Pilih lokasi dan doktor, kemudian rancang perjalanan mengikut tarikh yang tersedia.')
  home.days=null
  home.experience=tx('同一门诊不同医生的诊查费有差别，预约时可以按预算选。','Fees vary by doctor at this clinic. Check the fee when choosing a slot.',
    'O valor varia conforme o médico. Confira o preço ao escolher o horário.',
    'Biaya berbeda menurut dokter. Periksa tarif saat memilih jadwal.',
    'Caj berbeza mengikut doktor. Semak caj semasa memilih slot.')
  home.tech=tx('初诊时可说明病情，有报告可带去讨论。新检查、病理会诊另计。',
    'Discuss your concerns and any reports you have. New tests and separate pathology opinions cost extra.',
    'Converse sobre suas dúvidas e os laudos que tiver. Novos exames e análises de patologia são cobrados à parte.',
    'Bahas keluhan dan hasil yang ada. Tes baru dan konsultasi patologi dikenakan biaya terpisah.',
    'Bincangkan kebimbangan dan laporan jika ada. Ujian baharu dan pendapat patologi dicaj berasingan.')
  const first=tx('这笔费用只含一次国际门诊专科初诊。检查、会诊和治疗另计。',
    'The fee covers one initial specialist visit at the international clinic. Tests, additional opinions and treatment cost extra.',
    'O valor cobre uma primeira consulta com especialista na unidade internacional. Exames, outros pareceres e tratamento são cobrados à parte.',
    'Tarif ini untuk satu konsultasi awal dengan spesialis di klinik internasional. Tes, pendapat tambahan, dan pengobatan dibayar terpisah.',
    'Caj ini untuk satu konsultasi awal dengan pakar di klinik antarabangsa. Ujian, pendapat tambahan dan rawatan dicaj berasingan.')
  b.standardNote=first
  b.standardDescription=tx('可以先向专科医生说明这次想解决的问题，有检查结果可带去讨论。请医生指出下一步最需要做什么、是否需要再来一次。',
    'Start with the question you want the specialist to answer. Share any results you have and ask which next step matters most and whether you need to return.',
    'Comece pela dúvida que quer esclarecer. Mostre os laudos que tiver e pergunte qual é o próximo passo e se precisará voltar.',
    'Mulailah dengan pertanyaan utama Anda. Tunjukkan hasil tes jika ada, lalu tanyakan langkah terpenting berikutnya dan apakah perlu kembali.',
    'Mulakan dengan soalan utama anda. Tunjukkan keputusan ujian jika ada dan tanya langkah utama seterusnya serta sama ada perlu kembali.')
  if(b.reminders?.length)b.reminders[0]=first
  if(b.patientReminders?.length)b.patientReminders[0]=first
  const price=money(home.local!,'CNY')
  const facility=home.visitQuote!.facility
  const one=tx('以'+facility+'为例，'+price+' 是一次专科诊查费。可带已有报告和医生讨论，另做检查、会诊或治疗需要单独预算。',
    'At '+facility+', '+price+' covers one specialist visit. Bring any reports to discuss. Budget separately for tests, additional opinions and treatment.',
    'Na unidade '+facility+', '+price+' cobre uma consulta com o especialista. Leve os laudos que tiver. Exames, outros pareceres e tratamento são cobrados à parte.',
    'Di '+facility+', '+price+' mencakup satu konsultasi spesialis. Bawa laporan jika ada. Tes, pendapat tambahan, dan pengobatan dihitung terpisah.',
    'Di '+facility+', '+price+' meliputi satu konsultasi pakar. Bawa laporan jika ada. Ujian, pendapat tambahan dan rawatan dicaj berasingan.')
  if(b.guide)b.guide.faq[1][1]=one
  b.costAdvice=tx('如果你已有检查结果，先问接诊医生哪些可以直接参考。如需复查或其他专科会诊，再确认这些项目怎么收费。',
    'Ask which existing results the doctor can use. If you need repeat tests or another specialist’s opinion, ask how much these services cost.',
    'Pergunte quais resultados podem ser aproveitados. Repetir exames e consultar outros especialistas aumenta o custo.',
    'Tanyakan hasil yang bisa digunakan. Tes ulang dan konsultasi dengan spesialis lain menambah biaya.',
    'Tanya keputusan yang boleh digunakan. Ujian semula dan konsultasi pakar lain menambah kos.')
  b.next=tx(firstVisitFollowUp(b,'zh'),firstVisitFollowUp(b,'en'),
    'Diga o que gostaria de resolver e quando poderia viajar. Podemos verificar a clínica adequada, as datas e os custos da consulta.',
    'Sampaikan kebutuhan utama dan rencana perjalanan Anda. Kami dapat memeriksa klinik yang sesuai, jadwal, dan perkiraan biaya.',
    'Beritahu kami keperluan utama dan tarikh perjalanan anda. Kami boleh menyemak klinik yang sesuai, tarikh dan anggaran caj.')
}

// Write the comparison only after source, scope and currency checks. Use
// the exact displayed ranges. Never infer overall savings or quality.
export function finishComparison(a:ReportContent,lang:PatientLanguage) {
  const {budget:b,world:w}=a,home=w.routes[0],tx=patientCopy(lang)
  if(!home || home.currency!=='CNY' || triageOnly(b))return
  const available=w.routes.slice(2).some(r=>r.accessExample)
  if(available)home.accessExample=chinaAccess(a,lang)
  const fee=total(b.medical)
  const example=!!a.pricing?.visitExample && !!fee && String(fee)===String(home.local) && sameVisit(home)
  const peer=example && w.routes.slice(2).find(r=>r.currency==='SGD' && sameVisit(r))
  if(example)consultationGuidance(a,lang,home)
  if(!example && (!available || !fee || !b.standard || !home.local || b.screeningOffers || a.pricing?.consultationPair))return
  const amount=money(fee!,'CNY')
  const primary=example ? home.visitQuote!.facility : b.standard.replace(/(?<=\p{Script=Han})估算$/u,'')
  const history=a.pricing?.budgetBasis
  const observed=history?.basis==='inpatient-mean'||history?.basis==='inpatient-iqr'
  const summary=observed && history.period && history.sample && (lang==='zh'||lang==='en')
    ? lang==='zh'
      ? '中国一家医院 '+history.period+' 年的 '+history.sample+' 例同类手术中，'+
        (history.basis==='inpatient-mean'?'平均每次住院费用为 ':'中间一半患者的住院费用为 ')+amount+'。可先向接诊医院核对目前的自费预算。'
      : 'At one hospital in China, '+history.sample+' patients underwent similar surgery in '+history.period+'. '+
        (history.basis==='inpatient-mean'?'The mean bill per admission was ':'The middle half of hospital bills fell within ')+amount+'. Ask the treating hospital for its current self-pay estimate.'
    : tx('在中国，按“'+primary+'”估算，本次医疗费约 '+amount+'，另留出食宿和交通费。',
    'In China, the estimated medical cost for “'+primary+'” is '+amount+'. Allow separately for travel, meals and accommodation.',
    'Na China, “'+primary+'” tem custo médico estimado de '+amount+'. Reserve também para transporte, alimentação e hospedagem.',
    'Di Tiongkok, perkiraan biaya medis untuk “'+primary+'” adalah '+amount+'. Sisihkan biaya perjalanan, makan, dan penginapan.',
    'Di China, anggaran kos perubatan untuk “'+primary+'” ialah '+amount+'. Asingkan bajet perjalanan, makanan dan penginapan.')
  if(!example){
    if(w.interpretation.length===3){
      w.interpretation[0]=summary
      const stage=visitStage(b)
      const generic=w.interpretation[1]===phaseCopy(stage,lang).outcome
      if(generic && !a.pricing?.screeningExample){
        w.interpretation[1]=stage==='consultation'||stage==='planning'
          ? tx('行前可以先联系中国专科，核对已有检查能否直接使用、面诊和看结果能否安排在同一趟。',
            'We can ask the clinic in China which results it can use and whether one trip could cover both the visit and the review of new results.',
            'Podemos perguntar à equipe na China quais exames podem ser aproveitados e se a consulta e a revisão dos resultados cabem na mesma viagem.',
            'Kami dapat menanyakan kepada klinik di Tiongkok hasil tes mana yang bisa digunakan dan apakah konsultasi serta pembahasan hasil dapat dilakukan dalam satu perjalanan.',
            'Kami boleh menyemak dengan klinik di China keputusan yang boleh digunakan dan sama ada konsultasi serta semakan keputusan boleh diatur dalam satu perjalanan.')
          : tx('我们可以先帮你联系中国的专科团队，对照治疗步骤和自费清单，分清这次来华要完成哪些步骤、哪些复查可以回国做。',
            'We can ask the team in China to match the estimate to each treatment step and identify which follow-up visits could take place closer to home.',
            'Podemos pedir à equipe na China que detalhe os custos por etapa e indique quais retornos poderão ser feitos perto de casa.',
            'Kami dapat meminta tim di Tiongkok merinci biaya setiap tahap dan menjelaskan kontrol yang mungkin dilakukan setelah Anda pulang.',
            'Kami boleh meminta pasukan di China memperincikan kos setiap peringkat dan mengenal pasti susulan yang mungkin dilakukan selepas pulang.')
      }
    }
    return
  }
  let contrast=summary
  if(peer){
    peer.priceComparable=home.priceComparable=true
    const first=money(home.usd!,'USD'), second=money(peer.usd!,'USD')
    contrast=home.usd![1] < peer.usd![0] ? tx(
      '同样看一次专科初诊，北京协和医院约 '+first+'，低于新加坡中央医院的 '+second+'。这项差额未必能抵掉往返机票和住宿。',
      'For a first specialist visit, the Beijing fee of about '+first+' is lower than the Singapore fee of '+second+'. Flights and accommodation may outweigh the difference.',
      'Para uma primeira consulta, o valor em Pequim, cerca de '+first+', é menor que em Singapura, '+second+'. Passagens e hospedagem podem superar essa diferença.',
      'Biaya konsultasi awal di Beijing sekitar '+first+', lebih rendah daripada di Singapura, '+second+'. Tiket dan penginapan bisa melebihi selisih itu.',
      'Caj konsultasi awal di Beijing sekitar '+first+', lebih rendah daripada di Singapura, '+second+'. Kos tiket dan penginapan mungkin melebihi perbezaan itu.')
      : tx('只比一次专科初诊，北京协和医院约 '+first+'，新加坡中央医院约 '+second+'。出行费用也会影响哪种选择更合算。',
      'For one specialist visit, the Beijing example is about '+first+' and the Singapore example '+second+'. Travel costs can change the balance.',
      'Para uma consulta, o exemplo de Pequim fica em torno de '+first+' e o de Singapura, '+second+'. A viagem pode mudar essa diferença.',
      'Untuk satu konsultasi spesialis, contoh di Beijing sekitar '+first+' dan di Singapura '+second+'. Biaya perjalanan dapat mengubah perbandingan.',
      'Bagi satu konsultasi pakar, contoh di Beijing sekitar '+first+' dan di Singapura '+second+'. Kos perjalanan boleh mengubah perbandingan.')
  }
  const point=tx('如果你还想在中国继续就诊，行前可把现有资料发来，先了解哪些结果可以沿用、补查和复诊能否排在同一趟。',
    'If you are considering further care in China, share any records before travel. We can ask which results are usable and whether tests and follow-up can fit into one trip.',
    'Se pensa em continuar o atendimento na China, envie os laudos que tiver. Podemos verificar quais resultados são úteis e se exames e retorno cabem na mesma viagem.',
    'Jika ingin melanjutkan perawatan di Tiongkok, kirim laporan bila ada. Kami dapat memeriksa hasil yang dapat dipakai dan apakah tes dan kontrol bisa dalam satu perjalanan.',
    'Jika mempertimbangkan rawatan lanjut di China, hantar laporan jika ada. Kami boleh menyemak keputusan yang sesuai dan sama ada ujian serta susulan boleh dibuat dalam satu perjalanan.')
  const broader=w.routes.some(r=>r.visitQuote?.scope==='surgicalPlan')
  if(broader)w.warning=tx('美国这家诊所的费用已含查看影像和拟订方案。若你希望听到具体的手术建议，预约前先说清这个需求。',
    'The US example includes image review and surgical planning. If you want advice on an operation, say so when booking.',
    'O exemplo dos EUA inclui avaliação de imagens e planejamento cirúrgico. Ao agendar, diga se deseja discutir uma operação.',
    'Contoh di AS mencakup tinjauan citra dan rencana bedah. Jelaskan saat memesan jika Anda ingin membahas operasi.',
    'Contoh di AS merangkumi semakan imej dan perancangan pembedahan. Nyatakan semasa menempah jika anda ingin membincangkan pembedahan.')
  const choice=tx('在北京，可以先看不同医生的出诊日期和诊查费，再按时间和预算选号。如果只是问一次，先联系专科了解是否需要到场。',
    'In Beijing, you can compare the fees and clinic dates for different doctors before choosing a slot. For a single question, first check whether an in-person visit is necessary.',
    'Em Pequim, compare horários e preços por médico antes de agendar. Para esclarecer uma dúvida, verifique primeiro se precisa ir pessoalmente.',
    'Di Beijing, bandingkan jadwal dan tarif dokter sebelum memilih. Jika hanya ingin bertanya, periksa dahulu apakah harus datang langsung.',
    'Di Beijing, bandingkan jadual dan caj setiap doktor sebelum memilih. Untuk satu soalan, semak dahulu sama ada anda perlu hadir sendiri.')
  w.interpretation=[contrast,choice,point]
}
