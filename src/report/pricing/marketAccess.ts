import { patientCopy, type PatientLanguage, type ReportContent } from '../patientContext.js'
import { marketCurrency } from '../routeReview.js'

type Row=ReportContent['world']['routes'][number]
const guide=(url:string,zh:string,en:string,verify:string[])=>({url,zh,en,verify})
// These are international intake instructions. They never substantiate a
// procedure, a fee, an appointment date or the availability of a doctor.
export const accessMarkets={
  usInternational:guide('https://my.clevelandclinic.org/patients/international/financial-arrangements',
    '克利夫兰诊所国际患者自费流程','Cleveland Clinic international financial arrangements',[
      'ClevelandClinic','GlobalPatientServices','Fullpaymentisrequiredbeforewecanprovideanymedicalservices',
      'Ifyouareaself-payingpatient,wewillgiveyouanestimateofyourmedicalcarecostsbeforeyouhaveyourfirstappointment',
      'Estimatesdonotincludeanyincidentalchargessuchashotel']),
  ukInternational:guide('https://www.thelondonclinic.co.uk/information-patients/international',
    '伦敦诊所国际患者就医服务','The London Clinic international patient service',[
      'TheLondonClinic','matchyouwithaspecialistandcantranslateyourmedicalreportifneeded',
      'Frombookingappointmentstoorganisingyouradmission','Wecanarrangeinterpreters']),
  sgInternational:guide('https://www.sgh.com.sg/community-care/community-health-services/for-general-practitioners/patient-liaison-service/appointment-assistance',
    '新加坡中央医院海外患者预约协助','Singapore General Hospital appointment assistance for overseas patients',[
      'SingaporeGeneralHospital','overseaspatientswhorequireassistancewitharrangingappointments',
      'Coordinatingappointmentstosupportaseamlesscarejourneyacrossservices','documentationandscheduling']),
  jpInternational:guide('https://www.hosp.keio.ac.jp/en/annai/shinryo/international-patient-services/',
    '庆应义塾大学医院海外就医申请','Keio University Hospital international patient intake',[
      'KeioUniversityHospital','requestasummaryletterorreferralsandrecentmedicalinformation',
      'amedicalcoordinatorfromtheMedicalTravelForum','Oncethecoordinatorcontactsus']),
}
export type Guide=keyof typeof accessMarkets
export const accessMarket=(id:string):id is Guide=>Object.hasOwn(accessMarkets,id)
export function guideFor(row:Row):Guide|undefined {
  if(!row?.country || marketCurrency(row.country)!==row.currency)return
  switch(row.currency){
    case 'USD':return 'usInternational'
    case 'GBP':return 'ukInternational'
    case 'SGD':return 'sgInternational'
    case 'JPY':return 'jpInternational'
  }
}

// Kept separate from treatment and pricing to avoid making one hospital's
// booking procedure look like a condition of another hospital's quote.
export function describeMarket(id:Guide,lang:PatientLanguage){
  const tx=patientCopy(lang)
  switch(id){
    case 'usInternational':return {
      site:tx('克利夫兰诊所','Cleveland Clinic','Cleveland Clinic','Cleveland Clinic','Cleveland Clinic'),
      arrangement:tx('自费患者在首次就诊前可收到费用估算。','Self-pay patients receive an estimate before the first visit.',
        'Pacientes particulares recebem uma estimativa antes da primeira consulta.',
        'Pasien mandiri menerima perkiraan biaya sebelum kunjungan awal.',
        'Pesakit yang membayar sendiri menerima anggaran sebelum lawatan pertama.'),
      preparation:tx('就诊前需付清预估费用，新增项目可能要再预付。','Prepay the estimate. Additional care may require further payment in advance.',
        'O pagamento é antecipado. Novos procedimentos podem exigir outro adiantamento.',
        'Lunasi perkiraan biaya di muka. Layanan tambahan mungkin juga perlu dibayar di muka.',
        'Bayar anggaran penuh terlebih dahulu. Rawatan tambahan mungkin memerlukan bayaran pendahuluan lagi.'),
    }
    case 'ukInternational':return {
      site:tx('伦敦诊所','The London Clinic','The London Clinic','The London Clinic','The London Clinic'),
      arrangement:tx('国际团队匹配专科医生，协助预约和安排入院。','The international team matches a specialist and coordinates appointments and admissions.',
        'A equipe internacional indica um especialista e organiza consultas e internações.',
        'Tim internasional mencarikan dokter spesialis dan mengatur janji temu serta rawat inap.',
        'Pasukan antarabangsa memadankan pakar serta mengatur janji temu dan kemasukan ke hospital.'),
      preparation:tx('可申请病历翻译和现场口译，先问清收费。','Report translation and interpreting can be arranged. Ask about fees.',
        'É possível solicitar tradução e intérprete. Confira os custos.',
        'Terjemahan laporan dan juru bahasa dapat diatur. Tanyakan biayanya.',
        'Terjemahan laporan dan jurubahasa boleh diatur. Semak cajnya.'),
    }
    case 'sgInternational':return {
      site:tx('新加坡中央医院','Singapore General Hospital','Singapore General Hospital','Singapore General Hospital','Singapore General Hospital'),
      arrangement:tx('海外患者可联系患者联络服务，由团队按病情协调跨科预约。',
        'Patient Liaison Service can help overseas patients coordinate appointments across specialties.',
        'O serviço de apoio ajuda pacientes do exterior a coordenar consultas entre especialidades.',
        'Layanan penghubung pasien membantu pasien luar negeri mengatur janji lintas spesialisasi.',
        'Perkhidmatan perhubungan pesakit membantu pesakit luar negara menyelaraskan temu janji antara kepakaran.'),
      preparation:tx('提前询问转诊资料和不同科室能否约在同一趟。','Ask what referral documents are needed and whether visits can fit into one trip.',
        'Confira os encaminhamentos necessários e se pode agrupar as consultas em uma viagem.',
        'Tanyakan dokumen rujukan dan apakah kunjungan dapat digabung dalam satu perjalanan.',
        'Tanya tentang dokumen rujukan dan sama ada lawatan boleh dibuat dalam satu perjalanan.'),
    }
    case 'jpInternational':return {
      site:tx('庆应义塾大学医院','Keio University Hospital','Hospital Universitário Keio','Rumah Sakit Universitas Keio','Hospital Universiti Keio'),
      arrangement:tx('海外就医申请通过合作机构或医疗协调员转交医院。','Overseas patients apply through a partner or a medical coordinator.',
        'Pacientes do exterior fazem o pedido por uma agência parceira ou um coordenador médico.',
        'Pasien luar negeri mengajukan permohonan melalui mitra atau koordinator medis.',
        'Pesakit luar negara memohon melalui rakan kongsi atau penyelaras perubatan.'),
      preparation:tx('先准备病情摘要或转诊信和近期资料，再确认协调服务费。','Prepare a clinical summary or referral and recent records. Ask about coordination fees.',
        'Prepare o resumo clínico ou encaminhamento e os exames recentes. Confira a taxa de coordenação.',
        'Siapkan ringkasan medis atau surat rujukan dan hasil terbaru. Tanyakan biaya koordinasi.',
        'Sediakan ringkasan klinikal atau surat rujukan serta rekod terkini. Semak caj penyelarasan.'),
    }
  }
}
