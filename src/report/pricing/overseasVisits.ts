import { patientCopy, type PatientLanguage, type ReportContent } from '../patientContext.js'

type Route = ReportContent['world']['routes'][number]
export const visitMarkets = {
  USD: ['elginVisit','elginBreast'],
  GBP: ['welbeckBreast'],
  JPY: ['rireVisit','rireBreast'],
} as const
type Market=keyof typeof visitMarkets
export const hasVisitMarket=(key:string):key is Market=>Object.hasOwn(visitMarkets,key)

// Offers are clinic examples only. Their eligibility and inclusions are
// visible even in the PDF, and broader services are never ranked on price.
type Offer=Pick<Route,'tech'|'wait'|'experience'|'outcome'|'method'> &
  {visitQuote:NonNullable<Route['visitQuote']>}
export function visitOffer(currency:Market,lang:PatientLanguage):Offer {
  const tx=patientCopy(lang)
  switch(currency){
    case 'USD': return {
      visitQuote:{scope:'surgicalPlan',facility:tx('埃尔金先进外科与健康中心','Advanced Surgery & Wellness, Elgin',
        'Advanced Surgery & Wellness, Elgin','Advanced Surgery & Wellness, Elgin','Advanced Surgery & Wellness, Elgin')},
      method:tx('外科初诊与方案评估','First surgical visit and planning','Primeira consulta cirúrgica e planejamento',
        'Konsultasi bedah awal dan perencanaan','Konsultasi pembedahan pertama dan perancangan'),
      tech:tx('医生查看已有影像，一起讨论治疗计划。','The surgeon reviews existing images and discusses a treatment plan.',
        'O cirurgião avalia as imagens existentes e discute o plano de tratamento.',
        'Dokter bedah meninjau hasil pencitraan dan membahas rencana pengobatan.',
        'Pakar bedah meneliti imej sedia ada dan membincangkan pelan rawatan.'),
      wait:tx('预约时说明自费，并准备影像原片。','Request a self-pay visit and have your images ready.',
        'Agende como paciente particular e tenha as imagens em mãos.','Buat janji dengan biaya mandiri dan siapkan berkas citra.',
        'Tempah sebagai pesakit yang membayar sendiri dan sediakan imej pemeriksaan.'),
      experience:tx('诊室服务按次定价，已含查看影像和拟订方案。','Fixed office fee including image review and planning.',
        'Preço fixo em consultório, com avaliação das imagens e planejamento.',
        'Biaya tetap termasuk peninjauan citra dan perencanaan.','Caj tetap merangkumi semakan imej dan perancangan.'),
      outcome:tx('可讨论手术选择，另做检查和手术不在此价内。','Discuss surgical options. New tests and surgery are separate.',
        'Permite discutir opções cirúrgicas. Novos exames e cirurgia são cobrados à parte.',
        'Membahas pilihan operasi. Tes baru dan operasi dikenakan biaya terpisah.',
        'Bincangkan pilihan pembedahan. Ujian baharu dan pembedahan dicaj berasingan.'),
    }
    case 'GBP': return {
      visitQuote:{scope:'consultation',from:true,facility:tx('伦敦维尔贝克医疗中心','Welbeck, London',
        'Welbeck, Londres','Welbeck, London','Welbeck, London')},
      method:tx('成人乳腺外科初诊','Adult breast surgery consultation','Primeira consulta com especialista em cirurgia da mama',
        'Konsultasi awal bedah payudara dewasa','Konsultasi awal pembedahan payudara dewasa'),
      tech:tx('成人初次面诊，预约时段为 30 分钟。','A 30-minute first appointment for adults.',
        'Primeira consulta de 30 minutos para adultos.','Konsultasi awal selama 30 menit untuk pasien dewasa.',
        'Temu janji pertama selama 30 minit untuk orang dewasa.'),
      wait:tx('自费预约，限年满 18 岁的患者。','Book a self-pay slot for patients aged 18 or over.',
        'Agendamento particular a partir de 18 anos.','Janji temu dengan biaya sendiri untuk pasien usia 18 tahun ke atas.',
        'Tempahan berbayar sendiri bagi pesakit berumur 18 tahun ke atas.'),
      experience:tx('起价对应一位专科医生的 30 分钟初诊。','Starting fee for a 30-minute visit with one specialist.',
        'Valor inicial para 30 minutos com um especialista.','Harga awal untuk 30 menit dengan satu spesialis.',
        'Harga permulaan untuk 30 minit dengan seorang pakar.'),
      outcome:tx('可就现有检查讨论手术方向，复诊另收费。','Discuss surgical options using existing results. Follow-up is separate.',
        'Discuta as opções com os resultados disponíveis. O retorno é cobrado à parte.',
        'Diskusikan pilihan operasi berdasarkan hasil yang ada. Kontrol dikenakan biaya terpisah.',
        'Bincangkan pilihan berdasarkan keputusan sedia ada. Susulan dicaj berasingan.'),
    }
    case 'JPY': return {
      visitQuote:{scope:'initialAssessment',facility:tx('东京东新宿女性诊所','Higashi-Shinjuku Rire, Tokyo',
        'Higashi-Shinjuku Rire, Tóquio','Higashi-Shinjuku Rire, Tokyo','Higashi-Shinjuku Rire, Tokyo')},
      method:tx('乳腺症状或筛查异常初诊','First visit for symptoms or an abnormal breast screen',
        'Consulta por sintomas ou rastreamento mamário alterado','Kunjungan awal untuk keluhan atau hasil skrining payudara abnormal',
        'Lawatan awal bagi gejala atau keputusan saringan payudara tidak normal'),
      tech:tx('女性门诊自费初诊费，含税。检查另计。','Tax-inclusive self-pay visit at a women’s clinic. Tests are separate.',
        'Consulta particular para mulheres com imposto incluído. Exames à parte.',
        'Biaya mandiri di klinik wanita termasuk pajak. Tes terpisah.',
        'Caj bayaran sendiri di klinik wanita termasuk cukai. Ujian berasingan.'),
      wait:tx('预约乳腺门诊，需要治疗时转诊。','Book the breast clinic. Treatment requires referral.',
        'Agende a consulta. Se precisar de tratamento, haverá encaminhamento.',
        'Buat janji di klinik payudara. Jika perlu pengobatan, pasien akan dirujuk.',
        'Tempah klinik payudara. Rawatan memerlukan rujukan.'),
      experience:tx('先查异常，需治疗时转到合作医院。','Initial evaluation here, referral elsewhere for treatment.',
        'Avaliação inicial na clínica e encaminhamento para tratamento.',
        'Evaluasi awal di klinik, lalu rujukan bila perlu pengobatan.',
        'Penilaian awal di klinik dan rujukan jika rawatan diperlukan.'),
      outcome:tx('用于初步判断，不含正式第二意见。','Initial assessment only. Formal second opinions cost extra.',
        'Somente avaliação inicial. Segunda opinião é cobrada à parte.',
        'Hanya evaluasi awal. Pendapat kedua dikenakan biaya terpisah.',
        'Penilaian awal sahaja. Pendapat kedua dicaj berasingan.'),
    }
  }
}
