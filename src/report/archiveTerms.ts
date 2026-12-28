// Old reports contain some provider templates in English, even when the
// document locale was already pinned. Translate known labels on a copy only.
// Do not send a saved document to a translator when it is opened.
const pt: Record<string, string> = {
  'Multidisciplinary review + VATS lobectomy': 'Avaliação multidisciplinar e lobectomia por videotoracoscopia',
  'Multidisciplinary review and VATS lobectomy': 'Avaliação multidisciplinar e lobectomia por videotoracoscopia',
  'Review + robotic lobectomy': 'Avaliação e lobectomia robótica',
  'MDT review and VATS lobectomy': 'Avaliação multidisciplinar e lobectomia por videotoracoscopia',
  'MDT + VATS lobectomy': 'Avaliação multidisciplinar e lobectomia por videotoracoscopia',
  'MDT + robotic lobectomy': 'Avaliação multidisciplinar e lobectomia robótica',
  'Robotic lobectomy after MDT review': 'Lobectomia robótica após avaliação multidisciplinar',
  'Robotic lobectomy after staging review': 'Lobectomia robótica após revisão do estadiamento',
  'Outcome depends on stage and margins': 'O resultado depende do estádio e das margens de ressecção.',
  'Compare approach after resectability': 'Compare as abordagens depois de avaliar a possibilidade de ressecção.',
  'Depends on stage and fitness': 'Depende do estádio e do estado geral.',
  'Verify robotic criteria and package': 'Confirme os critérios para cirurgia robótica e os serviços incluídos.',
  'International center coordination varies': 'A coordenação varia entre centros internacionais.',
  'Higher cost; center-dependent access': 'Custo maior. O acesso varia conforme o centro.',
  'International patient services available': 'Há serviços para pacientes internacionais.',
  'Higher cost; coordinated follow-up': 'Custo maior e acompanhamento coordenado.',
  'Self-pay route needs confirmation': 'Confirme o atendimento particular.',
  'Limited robotic centers; verify access': 'Poucos centros oferecem cirurgia robótica. Confirme o acesso.',
  'Lung cancer medical oncology': 'Oncologia clínica do pulmão',
  'Basic panel with CBC and ECG': 'Exames básicos com hemograma e ECG',
  'Basic health screening with CBC and ECG': 'Rastreio básico com hemograma e ECG',
  'Basic private health check with ECG': 'Exame de saúde particular básico com ECG',
  'Advanced screening with imaging': 'Rastreio avançado com exames de imagem',
  'Expanded screening with imaging': 'Rastreio alargado com exames de imagem',
  'Enhanced screening with imaging': 'Rastreio ampliado com exames de imagem',
  'Dingzhi Shenzhen branch profiles. Confirm availability, treatment and materials directly with the clinic.':
    'Unidade Dingzhi de Shenzhen. Confirme a disponibilidade, o tratamento e os materiais diretamente com a clínica.',
}
const labels: Record<string, [string, string, string]> = {
  'Confirm with the receiving hospital': ['Konfirmasikan dengan rumah sakit tujuan', 'Sahkan dengan hospital penerima', 'Confirme com o hospital de destino'],
  'Request an itemised hospital quote': ['Minta rincian biaya dari rumah sakit', 'Minta sebut harga terperinci daripada hospital', 'Peça um orçamento detalhado ao hospital'],
  'Cost is unscored without comparable full-course quotes for the same procedure, payer and services.': [
    'Biaya tidak dinilai tanpa penawaran yang sebanding untuk seluruh perawatan, prosedur, pembayar, dan layanan yang sama.',
    'Kos tidak dinilai tanpa sebut harga setara bagi keseluruhan rawatan, prosedur, pembayar dan perkhidmatan yang sama.',
    'O custo não recebe pontuação sem orçamentos comparáveis para todo o tratamento, com o mesmo procedimento, pagador e serviços.',
  ],
}
export function archiveTerm(text: string, locale: string): string {
  const index = ['id','ms','pt'].indexOf(locale)
  if (index < 0 || !text || /^https?:/.test(text)) return text
  for (const [key, row] of Object.entries(labels)) {
    if (text.startsWith(key)) return row[index] + text.slice(key.length)
  }
  if (locale === "ms") return malay(text)
  if (locale === 'pt') {
    if (Object.hasOwn(pt, text)) return pt[text]
    const auth = text.match(/^Pre-auth (\d+-\d+) wks; (start after staging|robotic slot varies|NHS not assumed)$/)
    if (auth) return 'Autorização prévia em ' + auth[1] + ' semanas. ' +
      (auth[2] === 'start after staging' ? 'Início após o estadiamento.' :
        auth[2] === 'robotic slot varies' ? 'A disponibilidade do robô varia.' : 'Sem pressupor cobertura do NHS.')
  }
  if (locale === 'id') {
    return text.replace(/^(?:Precheck|Pratinjau awal) (\d+-\d+)w; (eligibility|kelayakan|first visit|new patient) (\d+-\d+)w; start after (plan|staging)$/,
      (_, a, step, b, end) => 'Tinjauan awal ' + a + ' minggu. ' +
        (/eligibility|kelayakan/.test(step) ? 'Penilaian kelayakan' : 'Kunjungan pertama') + ' ' + b + ' minggu. Mulai setelah ' +
        (end === 'plan' ? 'rencana disetujui.' : 'stadium ditentukan.'))
  }
  return text
}

// Only complete, reviewed legacy phrases are replaced. Unknown sentences,
// dates and modifiers must not be consumed by a prefix or fuzzy match.
const malayCopy: Record<string, string> = {
  'Excludes international department or VIP upgrades, chemotherapy in the standard baseline, particle therapy, accommodation, companions, translation and living costs.':
    'Tidak termasuk naik taraf ke jabatan antarabangsa atau VIP, kemoterapi dalam anggaran asas, terapi zarah, penginapan, pengiring, terjemahan dan perbelanjaan harian.',
  'Second-opinion review only checks diagnosis and stage, while the standard scenario also completes a full radical IMRT course.':
    'Pendapat kedua hanya menyemak diagnosis dan peringkat penyakit. Anggaran standard turut merangkumi rawatan IMRT radikal yang lengkap.',
  'Specialist review plus radical IMRT for confirmed nasopharyngeal cancer after stage and prior treatment are verified; it does not include chemotherapy drugs.':
    'Semakan pakar dan IMRT radikal untuk kanser nasofaring yang disahkan, selepas peringkat penyakit dan rawatan terdahulu disemak. Ubat kemoterapi tidak termasuk.',
  'Particle radiotherapy evaluation for cases where specialist review suggests a possible benefit; it is not a recommendation and is not added to the standard budget.':
    'Penilaian radioterapi zarah jika pakar melihat kemungkinan manfaat. Ini bukan cadangan rawatan dan kosnya tidak ditambah pada anggaran standard.',
  'Estimates are scenario budgets for self-funded public tertiary general departments, not hospital quotations or guarantees.':
    'Anggaran bayaran sendiri di jabatan biasa hospital awam tertiari ini bukan sebut harga atau jaminan hospital.',
  'Costs vary with final stage, replanning, supportive drugs, complications and whether prior reports are accepted.':
    'Kos bergantung pada peringkat akhir penyakit, perancangan semula, ubat sokongan, komplikasi dan penerimaan laporan terdahulu.',
  'Largest likely items are the full IMRT course and, if added, concurrent chemotherapy; ask the hospital to confirm the simulation-planning package, per-fraction billing, supportive care and whether prior pathology slides can avoid repeat tests.':
    'Kos utama mungkin meliputi keseluruhan IMRT dan kemoterapi serentak jika diperlukan. Semak dengan hospital tentang simulasi dan perancangan, caj setiap sesi, rawatan sokongan dan sama ada slaid patologi sedia ada boleh mengelakkan ujian berulang.',
  'Send biopsy slides and pathology report, nasopharyngoscopy report, head and neck MRI, plasma EBV DNA, stage summary and prior treatment records for pre-review; hospital acceptance and actual start dates are confirmed only after pre-review.':
    'Untuk semakan awal, hantar slaid biopsi dan laporan patologi, laporan nasofaringoskopi, MRI kepala dan leher, DNA EBV plasma, ringkasan peringkat penyakit dan rekod rawatan terdahulu. Penerimaan hospital dan tarikh mula hanya disahkan selepas semakan.',
  'The biggest variable is final stage and whether re-irradiation or systemic therapy is needed; it is resolved by specialist pathology review, MRI staging and EBV DNA before a plan is fixed.':
    'Ketidakpastian utama ialah peringkat akhir penyakit dan keperluan penyinaran semula atau terapi sistemik. Pakar perlu menyemak patologi, MRI dan DNA EBV sebelum pelan ditetapkan.',
}
function malay(text: string) {
  if (Object.hasOwn(malayCopy, text)) return malayCopy[text]
  return text
    .replace('semakan pathology, imaging', 'semakan patologi, pengimejan')
    .replace('Worth further assessment: you already have a biopsy confirming nasopharyngeal cancer, and China can provide specialist review of pathology and imaging plus radical IMRT planning in public tertiary hospitals.', 'Penilaian lanjut wajar dipertimbangkan. Biopsi telah mengesahkan kanser nasofaring. Di hospital awam tertiari China, pakar boleh menyemak patologi dan pengimejan serta merancang IMRT radikal.')
    .replace('The key limits are that stage, EBV DNA, prior treatment and target coverage are not yet verified, so this is a feasibility and budget scenario, not a treatment recommendation or cure promise.', 'Peringkat penyakit, DNA EBV, rawatan terdahulu dan liputan sasaran belum disahkan. Ini hanya anggaran kos dan kebolehlaksanaan, bukan saranan rawatan atau jaminan sembuh.')
    .replace('Your stated need is a second opinion; the standard scenario below is a full radical IMRT course used only as the costing baseline, while the opinion itself is a separate first step before any treatment decision.', 'Anda meminta pendapat kedua. Rawatan IMRT radikal yang lengkap di bawah hanya menjadi asas anggaran kos. Pendapat kedua ialah langkah berasingan sebelum sebarang keputusan rawatan.')
    .replace(/^Stay in China is about ([0-9–-]+) weeks if a full radical IMRT course is completed, plus follow-up visits; exact dates depend on simulation, plan approval and tolerance\.$/, 'Jika menjalani IMRT radikal yang lengkap, anggarkan $1 minggu di China serta lawatan susulan. Tarikh bergantung pada simulasi, kelulusan pelan dan toleransi rawatan.')
    .replace(/^Standard scenario: about ([0-9–-]+) weeks of IMRT with ([0-9–-]+) fractions assumed for budgeting only; not a prescribed count for you\.$/, 'Anggaran standard IMRT sekitar $1 minggu dengan $2 sesi untuk tujuan belanjawan sahaja. Bilangan sesi anda belum ditetapkan.')
    .replace(/^About ([0-9–-]+) weeks after arrival if documents pass pre-review; actual appointment is not guaranteed\.$/, 'Kira-kira $1 minggu selepas tiba jika dokumen lulus semakan awal. Tarikh janji temu belum dijamin.')
}
