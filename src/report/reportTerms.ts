// Canonical labels inserted by the pricing engine. These are display strings,
// never the structured evidence, tariff keys or URLs. Keep the amounts opaque.
const languages = ['id', 'ms', 'pt']
const terms: [string, string, string, string][] = [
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
    const at = part.search(/https?:\/\//i)
    let text = at < 0 ? part : part.slice(0, at)
    for (const row of terms) {
      if (!text.includes(row[0])) continue
      const key = row[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      text = text.replace(new RegExp('(?<![\\p{L}])' + key + '(?![\\p{L}])', 'gu'), row[index + 1])
    }
    return text + (at < 0 ? '' : part.slice(at))
  }
  return visit(value) as T
}
