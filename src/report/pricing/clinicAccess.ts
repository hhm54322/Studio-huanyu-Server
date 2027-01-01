import { lungSurgicalVisit } from '../clinicalIntent.js'
import { preservationVisit } from '../dentalVisit.js'
import { shanghaiCentre } from './centreIdentity.js'
import { cart } from './projects.js'
import { departmental } from './departmentProfiles.js'
import { paediatricRequest } from './serviceTopics.js'
import type { ArchiveIntake } from '../archiveReadiness.js'
import type { Evidence } from './catalog.js'
import { accessSources, isDentalGuide, type GuideKey } from './clinicGuideSources.js'
export { accessSources, verifyAccess, type AccessId } from './clinicGuideSources.js'
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'')
import { sameCentre } from '../centreVolumes.js'
import type { GeneratedReport } from '../types.js'
import { patientCopy, triageOnly, type PatientLanguage } from '../patientContext.js'

type Site = GeneratedReport['aning']['team']['hospitals'][number]
type Ref = NonNullable<Evidence['references']>[number]
const key=(s:string)=>clean(s||'').replace(/[\p{P}]+/gu,'')
const inList=(name:string,options:string[])=>options.some(v=>key(v)===key(name))
const breastCare=/乳腺(?:外科|专科|肿瘤|疾病|癌)|乳癌|breast (?:surgery|specialist|tumou?r|cancer|lump|clinic|carcinoma)|mastologia|(?:câncer|cirurgia|nódulo) (?:de|da) mama|payudara/iu
function resources(h:Site,topic:string,budget:GeneratedReport['aning']['budget']):GuideKey[]{
  if(!h?.name || !h.city)return []
  if(inList(h.city,['天津','天津市','Tianjin'])){
    if(inList(h.name,['天津市天津医院','天津医院','Tianjin Hospital','Tianjin Hospital, Tianjin','Tianjin Hospital of Tianjin',
        'Hospital de Tianjin, cidade de Tianjin','Hospital Tianjin, Tianjin','Rumah Sakit Tianjin, Kota Tianjin']))return ['tjHosp']
    if(inList(h.name,['天津市第一中心医院','Tianjin First Central Hospital']))return ['idtj1']
  }
  if(inList(h.city,['杭州','杭州市','Hangzhou']) && inList(h.name,['浙江大学医学院附属第二医院','浙大二院',
    'The Second Affiliated Hospital, Zhejiang University School of Medicine','Second Affiliated Hospital, Zhejiang University School of Medicine',
    'The Second Affiliated Hospital of Zhejiang University School of Medicine']))return ['idzju']
  if(inList(h.city,['广州','广州市','Guangzhou','Cantão']) && inList(h.name,['中山大学附属第一医院',
    'The First Affiliated Hospital, Sun Yat-sen University','First Affiliated Hospital of Sun Yat-sen University']))return ['idFah']
  if(inList(h.city,['深圳','深圳市','Shenzhen']) && inList(h.name,[
    '深圳鼎植口腔（鼎植医生集团）','深圳鼎植口腔','Shenzhen Dingzhi Dental','Shenzhen Dingzhi Dental (Dingzhi Doctor Group)',
    'Shenzhen Dingzhi Dental (Kumpulan Doktor Dingzhi)','Shenzhen Dingzhi Dental (Grup Dokter Dingzhi)',
    'Shenzhen Dingzhi Stomatologia (Grupo Médico Dingzhi)','Shenzhen Dingzhi Stomatology (Dingzhi Medical Group)',
    'Shenzhen Dingzhi Dental (Grupo Médico Dingzhi)','Clínica Odontológica Dingzhi de Shenzhen (Grupo Médico Dingzhi)',
  ])){
    if(preservationVisit(topic))return ['dzSzDental']
    if(/不(?:做|考虑)种植|no implants|without implants|sem implantes|tanpa implan/i.test(topic))return []
    if(/正畸|矫正|orthodont|ortodont/i.test(topic))return ['dzOrtho']
    if(/穿颧|穿翼|牙周|zygomat|pterygo|periodont|zigom|gusi/i.test(topic))return ['dzFumin']
    if(/种植|牙植体|缺牙|无牙颌|全口|半口|dental implant|implantes? dent|implan gigi|edentulous|all[ -]?on[ -]?[46]/i.test(topic))return ['dzLuohu','dzFumin']
  }
  if(sameCentre(h,'sysu'))return ['sysuVisit']
  if(sameCentre(h,'cicams'))return ['cicamsReview','idcicams']
  if(inList(h.city,['北京','北京市','Beijing','Pequim'])){
    if(inList(h.name,['北京大学肿瘤医院','Peking University Cancer Hospital','Hospital de Câncer da Universidade de Pequim',
      'Rumah Sakit Kanker Universitas Peking','Hospital Kanser Universiti Peking'])){
      if(lungSurgicalVisit(budget.disease,budget.standard))return ['pkucApp','idbjcancer','pkuThoracicSurgery']
      return breastCare.test(topic) ? ['pkucApp','idbjcancer','pkuBreastCentre'] : ['pkucApp','idbjcancer']
    }
    if(inList(h.name,['北京清华长庚医院','Beijing Tsinghua Changgung Hospital','Hospital Beijing Tsinghua Changgung',
       'Hospital Changgeng Tsinghua Beijing','Rumah Sakit Tsinghua Changgung Beijing','Rumah Sakit Umum Beijing Tsinghua Changgung',
       'Rumah Sakit Beijing Tsinghua Changgung','Rumah Sakit Changgeng Tsinghua Universitas Beijing']))return ['btIntl']
    if(inList(h.name,['北京大学人民医院',"Peking University People's Hospital",
      'Hospital do Povo da Universidade de Pequim','Rumah Sakit Rakyat Universitas Peking','Hospital Rakyat Universiti Peking']))return ['pkuphVisit','idPeople']
    if(inList(h.name,['北京协和医院','Peking Union Medical College Hospital','PUMCH',
      'Hospital da Faculdade de Medicina da União de Pequim','Rumah Sakit Peking Union Medical College',
      'Hospital Kolej Perubatan Kesatuan Peking']))return ['pumchBook','idPumch']
  }
  if(inList(h.city,['上海','上海市','Shanghai','Xangai'])){
    if(shanghaiCentre(h) && cart.test(topic))return ['sinoCenter']
    if(inList(h.name,['上海市质子重离子医院','上海质子重离子医院','Shanghai Proton and Heavy Ion Center',
      'Shanghai Proton and Heavy Ion Hospital','Shanghai Proton and Heavy Ion Centre','SPHIC']))return ['sphicReg']
    if(inList(h.name,['复旦大学附属中山医院','Zhongshan Hospital Affiliated to Fudan University',
      'Zhongshan Hospital, Fudan University']))return ['idsz']
    if(breastCare.test(topic) && inList(h.name,[
       '上海交通大学医学院附属瑞金医院','上海瑞金医院','瑞金医院','Ruijin Hospital',
       'Ruijin Hospital, Shanghai Jiao Tong University School of Medicine',
       'Ruijin Hospital Affiliated to Shanghai Jiao Tong University School of Medicine',
       'Ruijin Hospital affiliated with Shanghai Jiao Tong University School of Medicine',
       'Rumah Sakit Ruijin yang Berafiliasi dengan Fakultas Kedokteran Universitas Jiao Tong Shanghai',
       'Hospital Ruijin','Rumah Sakit Ruijin',
    ]))return ['ruijinBreast']
    if(inList(h.name,['复旦大学附属肿瘤医院','Fudan University Shanghai Cancer Center',
       'Rumah Sakit Kanker Afiliasi Universitas Fudan','Hospital Kanser Gabungan Universiti Fudan',
       'Hospital de Oncologia Afiliado da Universidade Fudan','Hospital Kanser Bersekutu Universiti Fudan',
       'Hospital Kanser bersekutu dengan Universiti Fudan','Hospital de Câncer da Universidade Fudan','Centro de Câncer de Xangai da Universidade Fudan']))return breastCare.test(topic)
      ? ['fudanVisit','fudanPath','idshca','fudanBreast'] : ['fudanVisit','fudanPath','idshca']
    if(inList(h.name,['嘉会国际肿瘤中心','上海嘉会国际肿瘤中心','Jiahui International Cancer Center',
      'Centro Internacional de Câncer Jiahui','Pusat Kanker Internasional Jiahui','Pusat Kanser Antarabangsa Jiahui']))return ['jiccVisit']
  }
  return []
}

const subject=(b:GeneratedReport['aning']['budget'],need?:string)=>[b.standard,b.disease,need].join(' ')
export function clinicGuides(raw:unknown) {
  const a=(raw as GeneratedReport|undefined)?.aning
  if(!a?.budget?.standard || !Array.isArray(a.team?.hospitals) || triageOnly(a.budget))return []
  return [...new Set(a.team.hospitals.flatMap(h=>resources(h,subject(a.budget,(raw as GeneratedReport).need),a.budget)))]
}

export function describeAccess(report:GeneratedReport,lang:PatientLanguage,refs:Ref[],input?:ArchiveIntake) {
  if(!clinicGuides(report).length)return
  const {team,budget}=report.aning
  const tx=patientCopy(lang)
  const institution = tx('机构类型','Facility type','Tipo de instituição','Jenis fasilitas','Jenis kemudahan')
  const general=tx('三甲综合医院','Grade III-A general hospital','Hospital geral de nível III-A',
    'Rumah sakit umum kelas III-A','Hospital am gred III-A')
  const pathology=/病理|切片|活检|histolog|patholog|bi[oó]ps|patolog|patol[óo]g|preparat/i.test(
    [budget.standard,budget.disease,...(Array.isArray(budget.medical)?budget.medical:[]).map(m=>m?.item),report.need].join(' '))
  const valid=(id:GuideKey)=>{
    const items=refs.filter(r=>r.id===id)
    if(items.length!==1)return false
    const [r]=items,meta=isDentalGuide(id)?departmental[id]:accessSources[id],age=Date.now()-Date.parse(r.checkedAt)
    return r.url===meta.url && /^[\da-f]{64}$/i.test(r.digest) && r.summary===meta.zh &&
      r.summaryEn===meta.en && age>=0
  }
  for(const h of team.hospitals){
    for(const id of resources(h,subject(budget,report.need),budget).filter(valid)){
      switch(id){
        case 'idshca': case 'idcicams': case 'idbjcancer':
          h.levelLabel=institution
          h.level=tx('三甲肿瘤专科医院','Grade III-A cancer hospital','Hospital oncológico de nível III-A',
            'Rumah sakit kanker kelas III-A','Hospital kanser gred III-A')
          break
        case 'idPumch': case 'idtj1':
          h.levelLabel=institution
          h.level=general
          break
        case 'idPeople':
          h.levelLabel=institution
          h.level=tx('综合医院','General hospital','Hospital geral','Rumah sakit umum','Hospital am')
          break
        case 'idsz': case 'idzju':
          h.levelLabel=institution
          h.level=tx('三级甲等医院','Grade III-A hospital','Hospital de nível III-A',
             'Rumah sakit kelas III-A','Hospital gred III-A')
          break
        case 'idFah':
          h.levelLabel=institution
          h.level=tx('三级公立医院','Public tertiary hospital','Hospital público terciário',
            'Rumah sakit negeri tingkat tiga','Hospital awam tertiari')
          break
        case 'tjHosp':
          h.levelLabel=institution
          h.level=general
          h.wait=tx('预约时确认去河西还是和平院区','Check whether to go to the Hexi or Heping campus.',
            'Confirme a unidade, Hexi ou Heping.','Pastikan lokasi kunjungan, Hexi atau Heping.',
            'Semak lokasi temu janji, sama ada Hexi atau Heping.')
          h.profile=tx('河西院区在解放南路，和平院区在睦南道。订住宿前先看预约单上的院区。',
            'Hexi is on Jiefang South Road and Heping is on Munan Road. Check your booking before choosing accommodation.',
            'A unidade Hexi fica na Jiefang South Road e a Heping na Munan Road. Confira a unidade antes de reservar a hospedagem.',
            'Lokasi Hexi berada di Jiefang South Road dan Heping di Munan Road. Periksa lokasi sebelum memesan penginapan.',
            'Kampus Hexi di Jiefang South Road dan Heping di Munan Road. Semak lokasi sebelum menempah penginapan.')
          break
        case 'btIntl':
          h.international=tx('国际医疗中心可协助预约特需专家和挂号，并提供护士导诊。预约前可先问所需专科是否能通过该中心就诊、另收哪些费用。',
            'The international centre helps book specialist visits through its premium service and offers nurse guidance. Ask whether your specialty is available there and what extra fees apply.',
            'O centro internacional ajuda a agendar consultas diferenciadas com especialistas e oferece orientação de enfermagem. Pergunte se atende a sua especialidade e quais taxas são cobradas à parte.',
            'Pusat layanan internasional membantu pendaftaran ke klinik spesialis eksekutif dan menyediakan panduan perawat. Tanyakan apakah bidang yang Anda butuhkan tersedia dan berapa biaya tambahannya.',
            'Pusat antarabangsa membantu menempah temu janji pakar melalui perkhidmatan khas dan menyediakan bimbingan jururawat. Tanya sama ada kepakaran yang diperlukan tersedia dan berapa caj tambahannya.')
          break
        case 'pkuThoracicSurgery': {
          if(lang!=='zh' && lang!=='en')break
          const zh=lang==='zh'
          const department=zh?'胸外一科':'Thoracic Surgery I'
          h.highlight=zh?'肺部手术评估':'Lung surgery assessment'
          h.profile=zh?'胸外一科开展肺癌手术，包括复杂肺癌手术和机器人辅助手术。':
            'The thoracic surgery team performs lung cancer surgery, including complex and robot-assisted operations.'
          // Update the department and its remit as a unit. An earlier
          // medical oncology description may refer to the very same hospital.
          h.tech=zh?'胸外科会结合影像和肺功能评估切除范围，并讨论如何评估淋巴结。':
            'The thoracic surgery team can review imaging and lung function, discuss the extent of resection and explain lymph node assessment.'
          h.fit=zh?'你想了解能否手术、手术对呼吸功能的影响，以及术后是否需要其他专科参与。':
            'You want to understand whether surgery is feasible, how it may affect breathing and which other specialists might be needed afterwards.'
          h.reason=zh?'可请胸外科结合影像、淋巴结情况和肺功能评估能否手术、切除范围，以及是否需要肿瘤内科参与讨论。':
            'Ask the thoracic surgeon how the scans, lymph node findings and lung function affect whether surgery is possible, how much lung to remove and whether to involve medical oncology.'
          h.choiceSummary=[h.name,h.reason].join(' · ')
          h.contacts=[department]
          // The public view has already removed personal identities.
          if(h.doctors?.[0])h.doctors[0].department=department
          break
        }
        case 'pkuBreastCentre':
          h.highlight=tx('保乳与乳房重建评估','Breast conservation and reconstruction','Conservação e reconstrução da mama',
            'Konservasi dan rekonstruksi payudara','Pemuliharaan dan pembinaan semula payudara')
          h.profile=tx('乳腺癌预防治疗中心开展超声引导下穿刺活检、保乳治疗和乳房重建。',
            'The breast centre offers ultrasound-guided biopsy, breast-conserving treatment and breast reconstruction.',
            'O centro realiza biópsia guiada por ultrassom, tratamento conservador e reconstrução da mama.',
            'Pusat ini menyediakan biopsi dengan panduan USG, terapi konservasi payudara, dan rekonstruksi payudara.',
            'Pusat ini menyediakan biopsi berpandukan ultrabunyi, rawatan pemuliharaan payudara dan pembinaan semula payudara.')
          h.fit=tx('如需讨论手术，希望了解能否保乳或何时适合重建。',
            'A possible choice if you want to discuss breast conservation or the timing of reconstruction.',
            'Para quem quer discutir se é possível preservar a mama ou quando considerar a reconstrução.',
            'Bila ingin membahas kemungkinan mempertahankan payudara atau waktu rekonstruksi.',
            'Jika anda ingin membincangkan kemungkinan mengekalkan payudara atau masa yang sesuai untuk pembinaan semula.')
          h.choiceSummary=[h.name,h.fit].join(' · ')
          break
        case 'pkucApp':
          h.wait=tx('部分科室可在医院应用里先咨询初诊预约',
            'Some departments take first-visit booking questions in the hospital app.',
            'Alguns serviços respondem a dúvidas sobre o primeiro agendamento pelo aplicativo do hospital.',
            'Beberapa poliklinik menerima pertanyaan tentang pendaftaran pertama di aplikasi rumah sakit.',
            'Sesetengah klinik menerima pertanyaan tentang tempahan pertama melalui aplikasi hospital.')
          break
        case 'sphicReg': {
          h.levelLabel=tx('诊疗方向','Clinical focus','Área clínica','Bidang klinis','Bidang klinikal')
          h.level=tx('质子重离子放疗','Proton and heavy-ion therapy','Radioterapia com prótons e íons pesados',
            'Radioterapi proton dan ion berat','Radioterapi proton dan ion berat')
          h.wait=tx('门诊须预约，保留可接听的手机号','Book ahead and give a phone number you can answer.',
            'Agende e deixe um celular para contato.','Buat janji dan berikan nomor ponsel yang aktif.',
            'Tempah dahulu dan berikan nombor telefon yang aktif.')
          h.mdt=tx('初诊医生认为可能适用，才会安排多学科讨论。团队确认适用后，再安排住院和制定放疗计划。',
            'If the first specialist thinks this therapy may suit you, a multidisciplinary team reviews your case. Admission and treatment planning follow only if that team agrees.',
            'Se o especialista considerar a radioterapia uma opção, a equipe multidisciplinar vai avaliar o caso. A internação e o planejamento só ocorrem após o parecer favorável da equipe.',
            'Jika menurut dokter spesialis terapi ini mungkin sesuai, tim multidisiplin akan membahas kasus Anda. Rawat inap dan perencanaan baru diatur jika tim menyetujuinya.',
            'Jika pakar berpendapat terapi ini mungkin sesuai, pasukan pelbagai disiplin akan menilai kes anda. Kemasukan ke wad dan perancangan rawatan hanya diatur jika pasukan bersetuju.')
          if(paediatricRequest(input?.dateOfBirth,[input?.chiefComplaint,report.need,budget.disease].join(' '))){
            h.highlight=tx('先核对接诊年龄','Check age eligibility first','Confira a idade de atendimento',
              'Periksa batas usia dahulu','Semak had umur dahulu')
            h.fit=tx('该院目前不为14周岁及以下患者开展质子重离子放疗。',
              'This hospital does not currently provide proton or heavy-ion therapy to patients aged 14 or younger.',
              'O hospital não oferece atualmente essa radioterapia a pacientes de até 14 anos.',
              'Saat ini rumah sakit tidak memberikan terapi ini kepada pasien berusia 14 tahun ke bawah.',
              'Buat masa ini hospital tidak menawarkan terapi ini kepada pesakit berumur 14 tahun ke bawah.')
            h.reason=tx('若在这一年龄范围内，先请儿科团队推荐接收儿童的中心，不按这家医院的治疗安排出行。',
              'For a child in that age group, ask the paediatric team for a centre that treats children before making travel plans.',
              'Nessa faixa etária, peça à equipe pediátrica uma indicação de serviço que atenda crianças antes de planejar a viagem.',
              'Untuk anak dalam kelompok usia ini, mintalah rujukan ke pusat yang menerima anak sebelum merencanakan perjalanan.',
              'Bagi kanak-kanak dalam kumpulan umur ini, minta pasukan pediatrik mencadangkan pusat yang menerima kanak-kanak sebelum merancang perjalanan.')
            h.choiceSummary=[h.name,h.highlight].join(' · ')
            team.selection=tx('选医院前先问清接诊年龄和儿科团队能否参与。',
              'Before choosing a centre, ask about age limits and paediatric support.',
              'Antes de escolher o centro, confira o limite de idade e o apoio pediátrico.',
              'Sebelum memilih pusat layanan, tanyakan batas usia dan dukungan dokter anak.',
              'Sebelum memilih pusat, tanya tentang had umur dan sokongan pediatrik.')
          }
          break
        }
        case 'dzSzDental':
          h.profile=tx('这里提供牙体牙髓病诊疗和根管治疗。可以先问哪家门店适合看这颗牙、初诊能做什么，再确认复诊安排。',
            'The clinic offers endodontic care, including root canal treatment. Ask which branch to visit, what it can do at the first appointment and how follow-up works.',
            'A clínica oferece atendimento de endodontia, inclusive tratamento de canal. Pergunte qual unidade procurar, o que pode ser feito na primeira consulta e como são os retornos.',
            'Klinik ini menangani masalah pulpa gigi dan menyediakan perawatan saluran akar. Tanyakan cabang yang sesuai, apa yang bisa dilakukan saat kunjungan pertama dan jadwal kontrol.',
            'Klinik ini menawarkan rawatan endodontik termasuk rawatan salur akar. Tanya cawangan yang sesuai, perkara yang boleh dilakukan pada lawatan pertama dan jadual susulan.')
          break
        case 'dzLuohu': case 'dzFumin': case 'dzOrtho': {
          h.levelLabel=institution
          h.level=tx('口腔门诊','Dental clinic','Clínica odontológica','Klinik gigi','Klinik pergigian')
          const both=id!=='dzOrtho' && valid('dzFumin') && valid('dzLuohu') && resources(h,subject(budget,report.need),budget).includes('dzLuohu')
          h.profile=both?tx('罗湖店有种植修复方向，福民店有种植和牙周手术方向。先说明还需处理哪些牙，再选门店。',
            'Luohu offers implant restoration. Fumin covers implants and periodontal surgery. Describe which teeth need care before choosing a branch.',
            'Luohu oferece reabilitação com implantes. Fumin atende casos de implantes e cirurgia periodontal. Informe quais dentes precisam de cuidados antes de escolher a unidade.',
            'Cabang Luohu menangani restorasi dengan implan. Fumin menangani implan dan bedah periodontal. Jelaskan gigi mana yang perlu dirawat sebelum memilih cabang.',
            'Cawangan Luohu menawarkan restorasi implan. Fumin mengendalikan implan dan pembedahan periodontal. Nyatakan gigi yang memerlukan rawatan sebelum memilih cawangan.')
            : id==='dzOrtho'?tx('福民店有正畸和美学修复方向。','Fumin covers orthodontics and aesthetic restorations.',
                'Fumin atende casos de ortodontia e restauração estética.','Fumin menangani ortodonti dan restorasi estetis.',
                'Fumin menawarkan ortodontik dan restorasi estetik.')
            : id==='dzFumin'?tx('福民店有种植和牙周手术方向。','Fumin covers implants and periodontal surgery.',
                'Fumin atende casos de implantes e cirurgia periodontal.','Fumin menangani implan dan bedah periodontal.',
                'Fumin mengendalikan implan dan pembedahan periodontal.')
            :tx('罗湖店有种植修复方向。','Luohu covers implant restoration.','Luohu oferece reabilitação com implantes.',
                'Luohu menangani restorasi dengan implan.','Luohu menawarkan restorasi implan.')
          h.wait=tx('预约时问清各次复诊的间隔和门店','Ask how far apart visits are and which branch to return to.',
            'Pergunte sobre o intervalo entre visitas e a unidade de retorno.',
            'Tanyakan jeda antarkunjungan dan lokasi kontrol.','Tanya jarak masa antara lawatan dan cawangan untuk susulan.')
          break
        }
        case 'sysuVisit':
          h.levelLabel=institution
          h.level=tx('肿瘤专科中心','Cancer centre','Centro oncológico','Pusat kanker','Pusat kanser')
          h.international=tx(
            '院方出具中文病历和检查报告，不提供文书翻译。回国复诊需要译本的话，可提前安排翻译。',
            'The centre issues records and test reports in Chinese and does not translate them. Arrange a translation if your doctor at home needs one.',
            'O centro emite prontuários e laudos em chinês e não faz traduções. Se o seu médico precisar, providencie a tradução para a consulta de retorno.',
            'Pusat ini menerbitkan rekam medis dan hasil pemeriksaan dalam bahasa Mandarin tanpa layanan penerjemahan dokumen. Siapkan terjemahan jika dokter Anda memerlukannya setelah Anda pulang.',
            'Pusat ini mengeluarkan rekod dan laporan dalam bahasa Cina tanpa khidmat terjemahan dokumen. Aturkan terjemahan jika doktor anda memerlukannya selepas anda pulang.')
          h.wait=tx('线上注册需中国手机号，没有时可先联系协调员',
            'Online registration needs a Chinese mobile number. Ask for help if you have none.',
            'O cadastro online exige um número de celular chinês. Se não tiver, peça ajuda.',
            'Pendaftaran daring memerlukan nomor ponsel Tiongkok. Jika tidak punya, minta bantuan.',
            'Pendaftaran dalam talian memerlukan nombor telefon bimbit China. Minta bantuan jika tiada.')
          break
        case 'ruijinBreast':
          h.highlight=tx('乳腺多学科评估','Multidisciplinary breast care','Avaliação multidisciplinar da mama',
            'Penilaian payudara lintas spesialisasi','Penilaian payudara pelbagai disiplin')
          h.profile=tx('乳腺疾病诊治中心汇集乳腺外科、整形外科、放疗、肿瘤内科、病理和影像等专科。',
            'The breast centre brings together breast and plastic surgery, radiation oncology, medical oncology, pathology and imaging.',
            'O centro reúne cirurgia mamária e plástica, radioterapia, oncologia clínica, patologia e diagnóstico por imagem.',
            'Pusat payudara ini melibatkan bedah payudara, bedah plastik, radioterapi, onkologi medis, patologi, dan pencitraan.',
            'Pusat ini menghimpunkan kepakaran pembedahan payudara, pembedahan plastik, radioterapi, onkologi perubatan, patologi dan pengimejan.')
          h.reason=tx('若你在权衡手术和后续治疗，可先问哪些专科需要参与，能否把几次评估安排在同一趟。',
            'If you are weighing surgery and further care, ask which specialists to see and whether their visits can fit into one trip.',
            'Se está avaliando cirurgia e outros tratamentos, pergunte quais especialistas consultar e se pode vê-los na mesma viagem.',
            'Jika mempertimbangkan operasi dan perawatan lanjutan, tanyakan spesialis yang diperlukan dan apakah jadwalnya bisa digabung dalam satu perjalanan.',
            'Jika mempertimbangkan pembedahan dan rawatan lanjut, tanya pakar yang diperlukan dan sama ada konsultasi boleh dibuat dalam satu perjalanan.')
          break
        case 'fudanBreast':
          h.highlight=tx('乳腺外科与综合治疗','Breast surgery and combined care','Cirurgia mamária e tratamento integrado',
            'Bedah payudara dan perawatan terpadu','Pembedahan payudara dan rawatan bersepadu')
          h.profile=tx('乳腺外科设有诊断和综合治疗团队，可以先咨询乳腺病灶的诊断和手术选择。',
            'The breast surgery department has diagnostic and treatment teams. You can ask about the findings and surgical options.',
            'O serviço de cirurgia mamária tem equipes de diagnóstico e tratamento. Você pode discutir os achados e as opções cirúrgicas.',
            'Bagian bedah payudara memiliki tim diagnosis dan terapi. Anda dapat membahas temuan dan pilihan operasi.',
            'Jabatan pembedahan payudara mempunyai pasukan diagnosis dan rawatan. Anda boleh membincangkan hasil pemeriksaan dan pilihan pembedahan.')
          break
        case 'fudanVisit':
          h.wait=tx('初诊可先咨询挂哪个肿瘤专病门诊',
            'Ask which tumour clinic to book for a first visit.',
            'Pergunte em qual ambulatório de oncologia marcar a primeira consulta.',
            'Tanyakan poliklinik onkologi yang tepat untuk kunjungan pertama.',
            'Tanya klinik onkologi yang sesuai untuk lawatan pertama.')
          break
        case 'fudanPath':
          if(pathology) h.mdt=tx(
            '如需病理会诊，先核对原医院的切片和病理报告，姓名、切片号都要一致。蜡块等补充材料按会诊医生的意见准备。',
            'For a pathology review, check that your name and slide numbers match on the original slides and report. Bring tissue blocks only if requested.',
            'Se precisar de revisão da patologia, confira o nome e a numeração das lâminas originais com o laudo. Leve blocos de parafina apenas se solicitados.',
            'Untuk peninjauan patologi, pastikan nama dan nomor preparat asli sesuai dengan laporan. Bawa blok parafin hanya jika diminta.',
            'Untuk semakan patologi, pastikan nama dan nombor slaid asal sepadan dengan laporan. Bawa blok parafin hanya jika diminta.')
          break

        case 'cicamsReview':
          h.mdt=tx(
            '这项远程会诊由合作医院发起，意见会发给申请医院。想在出发前听取意见，可以先问当地医院能否申请。会诊不含转诊。',
            'Participating hospitals request the remote review and receive the opinion. Ask your local hospital whether it can apply before you travel. This service does not arrange a transfer.',
            'O hospital participante solicita a avaliação remota e recebe o parecer. Pergunte ao hospital local se pode fazer o pedido antes da viagem. A transferência não está incluída.',
            'Rumah sakit mitra mengajukan konsultasi jarak jauh dan menerima hasilnya. Sebelum berangkat, tanyakan apakah rumah sakit setempat bisa mengajukannya. Layanan ini tidak mengatur pemindahan pasien.',
            'Hospital yang mengambil bahagian memohon rundingan jarak jauh dan menerima ulasan. Sebelum berangkat, tanya sama ada hospital tempatan boleh memohon. Pemindahan pesakit tidak termasuk.')
          break
        case 'pumchBook':
          h.international=tx(
            '可用本人护照在医院官方应用建档。如选择东单院区国际医疗部，预约时先选该院区和国际医疗部，再选科室。',
            'You can register with your passport in the hospital app. For international care at Dongdan, select that campus and International Medical Services before choosing the department.',
            'Use o passaporte para se cadastrar no aplicativo do hospital. Para atendimento internacional em Dongdan, selecione a unidade e os serviços internacionais antes da especialidade.',
            'Gunakan paspor Anda untuk mendaftar di aplikasi rumah sakit. Untuk layanan internasional di Dongdan, pilih lokasi dan layanan internasional sebelum memilih poliklinik.',
            'Daftar dengan pasport anda dalam aplikasi hospital. Untuk perkhidmatan antarabangsa di Dongdan, pilih lokasi dan perkhidmatan antarabangsa sebelum memilih jabatan.')
          break
        case 'pkuphVisit':
          h.international=tx(
            '医院目前不向国际患者提供远程诊疗。如果你在北京有信任的人，可以先问能否委托对方带着病历到院咨询。',
            'The hospital does not currently offer telemedicine to international patients. If you know someone you trust in Beijing, ask about having them take your records to a consultation.',
            'O hospital não oferece telemedicina a pacientes internacionais no momento. Se tiver alguém de confiança em Pequim, pergunte se essa pessoa pode levar seus exames à consulta.',
            'Saat ini rumah sakit tidak menyediakan telemedisin bagi pasien internasional. Jika ada orang yang Anda percayai di Beijing, tanyakan apakah ia dapat membawa rekam medis Anda untuk berkonsultasi.',
            'Hospital ini belum menawarkan teleperubatan kepada pesakit antarabangsa. Jika ada orang yang anda percayai di Beijing, tanya sama ada mereka boleh membawa rekod anda untuk berunding dengan doktor.')
          break
        case 'sinoCenter':
          h.serviceLabel=tx('CAR-T 细胞治疗国际会诊中心','International CAR-T consultations',
            'Consultas internacionais de CAR-T','Konsultasi CAR-T internasional','Rundingan CAR-T antarabangsa')
          h.international=tx(
            '出行前可先远程会诊。团队会看病理和既往治疗记录，评估是否适合来上海进一步检查。',
            'Before booking a trip, you can ask the team to review your pathology and treatment history remotely and advise whether an assessment in Shanghai makes sense.',
            'Antes de reservar a viagem, a equipe pode analisar à distância seus laudos de patologia e tratamentos anteriores e orientar se vale a pena ir a Xangai para avaliação.',
            'Sebelum memesan tiket, tim dapat meninjau hasil patologi dan riwayat terapi Anda dari jarak jauh untuk menilai perlunya pemeriksaan di Shanghai.',
            'Sebelum menempah tiket, pasukan ini boleh menyemak laporan patologi dan sejarah rawatan anda dari jauh untuk menilai keperluan pemeriksaan di Shanghai.')
          break
        case 'jiccVisit':
          h.levelLabel=institution
          h.level=tx('国际肿瘤中心','International cancer centre','Centro internacional de oncologia',
            'Pusat kanker internasional','Pusat kanser antarabangsa')
          h.international=tx(
            '通过医院公众号预约时，可先选上海嘉会国际医院，再选嘉会国际肿瘤中心，填写就诊时段、病情和结算方式。',
            'In the hospital’s WeChat booking service, choose Shanghai Jiahui International Hospital, then Jiahui International Cancer Center. Enter the time, reason for the visit and payment method.',
            'No WeChat do hospital, escolha o Hospital Internacional Jiahui de Xangai e depois o Centro Internacional de Câncer Jiahui. Informe horário, motivo da consulta e forma de pagamento.',
            'Di layanan reservasi WeChat rumah sakit, pilih Rumah Sakit Internasional Jiahui Shanghai lalu Pusat Kanker Internasional Jiahui. Masukkan waktu, alasan kunjungan dan cara pembayaran.',
            'Dalam perkhidmatan tempahan WeChat hospital, pilih Hospital Antarabangsa Jiahui Shanghai diikuti Pusat Kanser Antarabangsa Jiahui. Masukkan masa, tujuan lawatan dan kaedah bayaran.')
          break
      }
    }
  }
}
