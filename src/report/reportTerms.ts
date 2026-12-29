// Canonical labels inserted by the pricing engine. These are display strings,
// never the structured evidence, tariff keys or URLs. Keep the amounts opaque.
const languages = ['id', 'ms', 'pt']
// Full labels supplied by the clinic directory. Match the entire field so a
// specialty name cannot replace a clause in a patient's treatment advice.
const clinicLabels: Record<string, [string, string, string]> = {
  'Dingzhi Shenzhen branch profiles. Confirm availability, treatment and materials directly with the clinic.': [
    'Hubungi cabang Dingzhi di Shenzhen untuk memastikan jadwal dokter, tindakan, dan biaya bahan.',
    'Hubungi cawangan Dingzhi di Shenzhen untuk menyemak jadual doktor, rawatan dan kos bahan.',
    'Confirme a agenda médica, o tratamento e o custo dos materiais com a unidade Dingzhi de Shenzhen.',
  ],
  'Luohu, implant restoration': ['Luohu, restorasi dengan implan', 'Luohu, pemulihan gigi dengan implan', 'Luohu, reabilitação com implantes'],
  'Fumin, implant and periodontal surgery': ['Fumin, bedah implan dan periodontal', 'Fumin, pembedahan implan dan periodontal', 'Fumin, cirurgia de implantes e periodontal'],
  'Fumin, orthodontics and aesthetic restoration': ['Fumin, ortodonti dan restorasi estetik', 'Fumin, ortodontik dan restorasi estetik', 'Fumin, ortodontia e restauração estética'],
  'Breast tumour diagnosis and surgery': ['Diagnosis dan bedah tumor payudara', 'Diagnosis dan pembedahan tumor payudara', 'Diagnóstico e cirurgia de tumores da mama'],
  'Lung cancer medical oncology': ['Onkologi medis untuk kanker paru', 'Onkologi perubatan untuk kanser paru-paru', 'Oncologia clínica do pulmão'],
  'Hepatobiliary and pancreatic surgery': ['Bedah hati, saluran empedu, dan pankreas', 'Pembedahan hati, salur hempedu dan pankreas', 'Cirurgia hepatobiliar e pancreática'],
  'Gastrointestinal oncology': ['Onkologi saluran cerna', 'Onkologi saluran penghadaman', 'Oncologia gastrointestinal'],
  'Urologic cancer surgery': ['Bedah kanker urologi', 'Pembedahan kanser urologi', 'Cirurgia de tumores urológicos'],
  'Lymphoma and cellular immunotherapy research': ['Penelitian limfoma dan imunoterapi seluler', 'Penyelidikan limfoma dan imunoterapi sel', 'Pesquisa em linfoma e imunoterapia celular'],
  'Nasopharyngeal cancer care and research': ['Perawatan dan penelitian kanker nasofaring', 'Rawatan dan penyelidikan kanser nasofaring', 'Tratamento e pesquisa do câncer de nasofaringe'],
  'Cardiovascular surgery and rare cardiac tumour research': ['Bedah kardiovaskular dan penelitian tumor jantung langka', 'Pembedahan kardiovaskular dan penyelidikan tumor jantung yang jarang berlaku', 'Cirurgia cardiovascular e pesquisa de tumores cardíacos raros'],
  'Cerebrovascular interventions': ['Intervensi pembuluh darah otak', 'Intervensi salur darah otak', 'Intervenções cerebrovasculares'],
  'Cardiology and angina': ['Kardiologi dan angina', 'Kardiologi dan angina', 'Cardiologia e angina'],
  'Coronary and heart valve surgery': ['Bedah arteri koroner dan katup jantung', 'Pembedahan arteri koronari dan injap jantung', 'Cirurgia coronariana e das válvulas cardíacas'],
  'Neuro-oncology and glioma research': ['Neuro-onkologi dan penelitian glioma', 'Neuro-onkologi dan penyelidikan glioma', 'Neuro-oncologia e pesquisa de gliomas'],
  'Endocrinology, diabetes and thyroid disorders': ['Endokrinologi, diabetes, dan gangguan tiroid', 'Endokrinologi, diabetes dan gangguan tiroid', 'Endocrinologia, diabetes e doenças da tireoide'],
  'Health management centre': ['Pusat pengelolaan kesehatan', 'Pusat pengurusan kesihatan', 'Centro de gestão da saúde'],
  'Haematology, myeloma and CML research': ['Hematologi, penelitian mieloma dan leukemia mieloid kronis', 'Hematologi, penyelidikan mieloma dan leukemia mieloid kronik', 'Hematologia, pesquisa de mieloma e leucemia mieloide crônica'],
  'Joint replacement': ['Penggantian sendi', 'Penggantian sendi', 'Substituição articular'],
  'Minimally invasive spine surgery': ['Bedah tulang belakang minimal invasif', 'Pembedahan tulang belakang invasif minimum', 'Cirurgia minimamente invasiva da coluna'],
  'Haematology and CAR-T research': ['Hematologi dan penelitian CAR-T', 'Hematologi dan penyelidikan CAR-T', 'Hematologia e pesquisa em CAR-T'],
  'Head and neck radiation assessment': ['Evaluasi radioterapi kepala dan leher', 'Penilaian radioterapi kepala dan leher', 'Avaliação para radioterapia de cabeça e pescoço'],
  'Breast radiation assessment': ['Evaluasi radioterapi payudara', 'Penilaian radioterapi payudara', 'Avaliação para radioterapia da mama'],
  'Thoracic radiation assessment': ['Evaluasi radioterapi toraks', 'Penilaian radioterapi toraks', 'Avaliação para radioterapia do tórax'],
  'Abdominal and pelvic radiation assessment': ['Evaluasi radioterapi perut dan panggul', 'Penilaian radioterapi abdomen dan pelvis', 'Avaliação para radioterapia abdominal e pélvica'],
  'Breast and prostate research': ['Penelitian payudara dan prostat', 'Penyelidikan payudara dan prostat', 'Pesquisa sobre mama e próstata'],
}
const terms: [string, string, string, string][] = [
  ['Ask the clinic for a visit date and when to expect the results.',
    'Tanyakan tanggal kunjungan dan kapan hasilnya tersedia.',
    'Tanya klinik tentang tarikh lawatan dan bila keputusan boleh diperoleh.',
    'Pergunte à clínica a data da consulta e quando os resultados estarão disponíveis.'],
  ['Confirm an appointment before travel','Pastikan tanggal konsultasi sebelum berangkat','Sahkan tarikh janji temu sebelum bertolak','Confirme a data da consulta antes de viajar'],
  ['Count only the days spent in China','Hitung hanya hari selama berada di Tiongkok','Kira hari anda berada di China sahaja','Conte só os dias de permanência na China'],
  ['Confirm stages and intervals at the first consultation','Jadwal tiap tahap dibahas saat konsultasi awal','Jadual setiap peringkat dibincangkan pada lawatan pertama','As etapas e os intervalos serão discutidos na primeira consulta'],
  ['Plan around on-site visits','Sesuaikan dengan kunjungan ke klinik','Ikut jadual lawatan ke klinik','Planeje conforme as visitas presenciais'],
  ['Confirm a date with the clinic','Pastikan tanggalnya dengan klinik','Sahkan tarikh dengan klinik','Confirme a data com o ambulatório'],
  ['A single component or limited package cannot establish the full cost.', 'Harga satu komponen atau paket terbatas tidak mencakup seluruh biaya.', 'Harga satu komponen atau pakej terhad tidak meliputi semua kos.', 'O valor de um item ou pacote limitado não cobre o custo total.'],
  ['A component or limited package cannot establish the total.', 'Harga satu komponen atau paket terbatas tidak mencakup seluruh biaya.', 'Harga satu komponen atau pakej terhad tidak meliputi semua kos.', 'O valor de um item ou pacote limitado não cobre o custo total.'],
  ['Published price covers irradiation only. Confirm total cost with the hospital.', 'Tarif publik hanya mencakup penyinaran. Tanyakan biaya total kepada rumah sakit.', 'Tarif awam hanya meliputi penyinaran. Semak jumlah kos dengan hospital.', 'A tarifa pública cobre apenas a irradiação. Consulte o hospital sobre o custo total.'],
  ['Product estimate conflicts with the available listings. Total withheld pending product and international price confirmation.', 'Perkiraan harga berbeda dari daftar. Periksa produk dan tarif pasien internasional.', 'Anggaran berbeza daripada harga tersenarai. Semak produk dan tarif pesakit antarabangsa.', 'A estimativa difere do preço de tabela. Confira o produto e a tarifa para pacientes internacionais.'],
  ['Price confirmation', 'Konfirmasi biaya', 'Pengesahan kos', 'Confirmação de custos'],
  ['Annual volume', 'Jumlah pasien per tahun', 'Bilangan pesakit setahun', 'Volume anual de atendimentos'],
  ['No verified public figure', 'Belum ada angka publik yang terverifikasi', 'Tiada angka awam yang disahkan', 'Nenhum dado público verificado'],
  ['Request an itemised hospital quote', 'Minta rincian biaya dari rumah sakit', 'Minta sebut harga terperinci daripada hospital', 'Solicite um orçamento detalhado ao hospital'],
  ['Precheck', 'Pratinjau awal', 'Semakan awal', 'Pré-avaliação'],
  ['precheck', 'pratinjau awal', 'semakan awal', 'pré-avaliação'],

  [
    'tertiary public general hospital',
    'rumah sakit umum pemerintah tingkat tersier',
    'hospital awam umum peringkat tertiari',
    'hospital geral público de nível terciário',
  ],
  [
    'Beijing standard outpatient',
    'Rawat jalan umum di Beijing',
    'Pesakit luar biasa di Beijing',
    'Consulta ambulatorial comum em Pequim',
  ],
  [
    'General medicine for unexplained symptoms',
    'Kedokteran umum untuk gejala yang belum diketahui penyebabnya',
    'Perubatan am untuk gejala yang belum dikenal pasti puncanya',
    'Medicina geral para sintomas de causa desconhecida',
  ],
  ['public profile', 'profil publik', 'profil awam', 'perfil público'],
  [
    'Ask the hospital about this specialty. Availability unconfirmed.',
    'Tanyakan kepada rumah sakit tentang layanan ini. Ketersediaan belum dikonfirmasi.',
    'Tanya pihak hospital tentang kepakaran ini. Ketersediaan belum disahkan.',
    'Consulte o hospital sobre esta especialidade. Disponibilidade não confirmada.',
  ],
  [
    'Source and review date are in the references.',
    'Sumber dan tanggal peninjauan tercantum dalam referensi.',
    'Sumber dan tarikh semakan terdapat dalam rujukan.',
    'A fonte e a data de revisão constam nas referências.',
  ],
  ['self-pay', 'biaya sendiri', 'bayaran sendiri', 'pagamento particular'],
  ['Self-pay', 'Biaya sendiri', 'Bayaran sendiri', 'Pagamento particular'],
  ['heavy ion', 'ion berat', 'ion berat', 'íons pesados'],

  [
    'References for requested or planned services, limited packages or historical bills. Do not combine sources. Totals are model estimates. Verify international self-pay eligibility and pricing.',
    'Rujukan untuk layanan yang diminta atau direncanakan, paket terbatas, atau tagihan terdahulu. Jangan menjumlahkan biaya dari sumber berbeda. Total merupakan perkiraan model. Konfirmasikan kelayakan dan tarif pasien internasional yang membayar sendiri.',
    'Rujukan bagi perkhidmatan yang diminta atau dirancang, pakej terhad atau bil terdahulu. Jangan campurkan caj daripada sumber berlainan. Jumlah ialah anggaran model. Sahkan kelayakan dan kadar untuk pesakit antarabangsa yang membayar sendiri.',
    'Referências de serviços solicitados ou planejados, pacotes limitados ou contas anteriores. Não some valores de fontes diferentes. Os totais são estimativas do modelo. Confirme as condições de atendimento e os preços para pacientes internacionais particulares.',
  ],
  [
    'Differs from public service rates. Confirm inclusions and payer.',
    'Berbeda dari tarif publik. Konfirmasikan cakupan dan pihak pembayar.',
    'Berbeza daripada kadar awam. Sahkan skop dan pihak pembayar.',
    'Difere das tarifas públicas. Confirme os itens incluídos e o responsável pelo pagamento.',
  ],
  [
    'Difference: verify add-ons, fractionation and payer.',
    'Ada perbedaan. Periksa biaya tambahan, fraksinasi, dan pihak pembayar.',
    'Terdapat perbezaan. Semak caj tambahan, fraksinasi dan pihak pembayar.',
    'Há divergência. Verifique os adicionais, o fracionamento e o responsável pelo pagamento.',
  ],
  [
    'Illustrative billing only,',
    'Hanya contoh penagihan,',
    'Contoh pengebilan sahaja,',
    'Apenas exemplo de cobrança,',
  ],
  [
    'Base cap only.',
    'Hanya batas biaya dasar.',
    'Had caj asas sahaja.',
    'Apenas o limite da tarifa básica.',
  ],
  [
    'Spine surgery directory',
    'Direktori bedah tulang belakang',
    'Direktori pembedahan tulang belakang',
    'Diretório de cirurgia da coluna',
  ],
  [
    'public institutions, standard fractionation',
    'institusi publik, fraksinasi standar',
    'institusi awam, fraksinasi standard',
    'instituições públicas, fracionamento convencional',
  ],
  [
    'municipal class I',
    'tingkat kota kelas I',
    'peringkat perbandaran kelas I',
    'classe I municipal',
  ],
  ['class I', 'kelas I', 'kelas I', 'classe I'],
  [
    'cap per indication per course',
    'batas per indikasi per rangkaian terapi',
    'had bagi setiap indikasi untuk setiap kursus rawatan',
    'limite por indicação e por ciclo',
  ],
  ['Carbon ion', 'Ion karbon', 'Ion karbon', 'Íon de carbono'],
  ['Source date', 'Tanggal sumber', 'Tarikh sumber', 'Data da fonte'],
  ['Checked', 'Diperiksa', 'Disemak', 'Verificado'],
  ['max billed', 'maksimal ditagih', 'bil maksimum', 'máximo cobrado'],
  ['base cap', 'batas biaya dasar', 'had caj asas', 'limite básico'],
  [' sessions', ' sesi', ' sesi', ' sessões'],
  ['/session', '/sesi', '/sesi', '/sessão'],
  ['/course', '/rangkaian terapi', '/kursus rawatan', '/ciclo'],
  [' first, subsequent ', ' pertama, berikutnya ', ' pertama, seterusnya ', ' inicial, seguintes '],
  ['pre-assessment', 'penilaian awal', 'penilaian awal', 'avaliação preliminar'],
]
const vocabulary=terms.map(row=>({
  row,rx:new RegExp('(?<![\\p{L}])'+row[0].replace(/[.*+?^$()|[\]{}\\]/g,'\\$&')+'(?![\\p{L}])','gu'),
}))
export function coveredByTerms(value:string,locale:string){
  if(!languages.includes(locale))return false
  if(Object.hasOwn(clinicLabels,value))return true
  let unhandled=value.split(/https?:\/\//)[0]
  for(const {row,rx} of vocabulary)if(unhandled.includes(row[0]))unhandled=unhandled.replace(rx,' ')
  return !/[a-z]{3}/.test(unhandled)
}
export function reportTerms<T>(value: T, locale: string): T {
  const index = languages.indexOf(locale)
  if (index < 0) return value
  const visit = (part: unknown): unknown => {
    if (Array.isArray(part)) return part.map(visit)
    if (part && typeof part === 'object')
      return Object.fromEntries(
        Object.entries(part).map(([key, v]) => [key, key === 'pricing' || key === 'scoreBasis' ? v : visit(v)]),
      )
    if (typeof part !== 'string') return part
    if(Object.hasOwn(clinicLabels,part))return clinicLabels[part][index]
    const at = part.search(/https?:\/\//i)
    let text = at < 0 ? part : part.slice(0, at)
    for (const {row,rx} of vocabulary) {
      if (text.includes(row[0]))text=text.replace(rx,row[index+1])
    }
    return text + (at < 0 ? '' : part.slice(at))
  }
  return visit(value) as T
}
