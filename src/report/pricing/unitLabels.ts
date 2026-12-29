import { prices } from './chargeCatalog.js'
import { sources } from './benchmarks.js'
import { pathways } from './pathways.js'

export type Languages = Record<'zh'|'en'|'id'|'ms'|'pt',string>
export const terms = (zh:string,en:string,id:string,ms:string,pt:string):Languages => ({zh,en,id,ms,pt})
const {dingzhiScope: _excluded, ...schedules} = pathways
export const registry = {...schedules,eye:sources.eye}
export type Bounds = [number,number]
export function tariff(source:keyof typeof registry, unit:string, price:number|Bounds, name:Languages, scope:Languages) {
  const cny:Bounds = typeof price === 'number' ? [price,price] : price
  return {source,unit,cny,name,scope}
}

const t=terms
const loc={
  yantai:t('烟台 2024','Yantai 2024','Yantai 2024','Yantai 2024','Yantai 2024'),
  cqDental:t('重庆 2023','Chongqing 2023','Chongqing 2023','Chongqing 2023','Chongqing 2023'),
  quzhou:t('衢州市人民医院','Quzhou People’s Hospital','RS Rakyat Quzhou','Hospital Rakyat Quzhou','Hospital do Povo de Quzhou'),
}
const once=t('每次','per visit','per kunjungan','setiap lawatan','por consulta')
const test=t('每次检查','per test','per tes','setiap ujian','por exame')
const tooth=t('每牙','per tooth','per gigi','setiap gigi','por dente')
const site=t('每牙位手术费，材料除外','surgery per tooth site, materials excluded','bedah per lokasi gigi, tanpa bahan','pembedahan setiap tapak gigi, tanpa bahan','cirurgia por posição dentária, sem materiais')
const eye=t('每眼','per eye','per mata','setiap mata','por olho')
const side=t('三级医院，每侧手术费，不含假体','tertiary surgical fee per side, implant excluded','bedah tersier per sisi, tanpa implan','pembedahan tertiari sebelah, tanpa implan','cirurgia em hospital terciário por lado, sem prótese')
const hour=t('每小时','per hour','per jam','sejam','por hora')
const perSession=t('每次操作','per procedure','per tindakan','setiap prosedur','por procedimento')
function unit(key:keyof typeof prices,label:Languages,basis:Languages,amount=prices[key].cny) {
  const {source}=prices[key]
  if (!Object.hasOwn(loc,source)) throw Error('Missing tariff issuer')
  const l=loc[source as keyof typeof loc]
  const scope={...basis}
  for(const lang of Object.keys(l) as (keyof Languages)[]) scope[lang]=l[lang]+' · '+basis[lang]
  return tariff(source,key,amount,label,scope)
}

// Each row names the unit for which a reference is available. Cross-site
// examples and mutually exclusive procedures are never added to the base.
export const serviceRates = {
  simpleGraft:unit('simpleGraft',t('口腔内简单植骨','Simple oral bone graft','Cangkok tulang mulut sederhana','Cantuman tulang mulut mudah','Enxerto ósseo oral simples'),site),
  sinus:unit('sinus',t('上颌窦外提升植骨','Lateral sinus lift with graft','Pengangkatan sinus lateral dengan cangkok','Pengangkatan sinus lateral dengan cantuman','Elevação lateral do seio com enxerto'),site),
  scaling:unit('scaling',t('洁治','Dental scaling','Pembersihan karang gigi','Penskaleran gigi','Raspagem dentária'),tooth),
  rootPlaning:unit('rootPlaning',t('前牙龈下刮治','Anterior subgingival scaling','Pembersihan subgingiva gigi depan','Penskaleran subgingiva gigi hadapan','Raspagem subgengival anterior'),tooth),
  impacted:unit('impacted',t('阻生牙拔除','Impacted tooth extraction','Pencabutan gigi impaksi','Cabutan gigi terimpak','Extração de dente incluso'),tooth),
  complexExtraction:unit('complexExtraction',t('复杂牙拔除','Complex extraction','Pencabutan gigi kompleks','Cabutan gigi kompleks','Extração complexa'),
    t('每牙，仅适用于拔除困难的残根','per tooth, difficult roots only','per gigi, akar yang sulit dicabut','setiap gigi, akar yang sukar dicabut','por dente, apenas raízes de difícil remoção')),
  molar:unit('molar',t('磨牙拔除','Molar extraction','Pencabutan gigi geraham','Cabutan gigi geraham','Extração de molar'),tooth),
  denture:unit('denture',t('临时塑料可摘局部义齿','Temporary acrylic partial denture','Gigi tiruan sebagian lepasan akrilik','Gigi palsu separa boleh tanggal akrilik','Prótese parcial removível de acrílico'),
    t('每牙，最多计10牙','per tooth, maximum 10','per gigi, maksimal 10','setiap gigi, maksimum 10','por dente, máximo de 10')),
  temporary:unit('temporary',t('直接成形临时修复体','Direct temporary restoration','Restorasi sementara langsung','Restorasi sementara langsung','Restauração provisória direta'),tooth),
  singleCrown:unit('singleCrown',t('单颗种植临时冠置入','Single implant temporary crown placement','Pemasangan mahkota sementara satu implan','Pemasangan korona sementara satu implan','Colocação de coroa provisória unitária sobre implante'),
    t('每牙位，仅置入费','per site, placement only','per lokasi, pemasangan saja','setiap tapak, pemasangan sahaja','por posição, apenas colocação')),
  reline:unit('reline',t('义齿重衬','Denture reline','Pelapisan ulang gigi tiruan','Pelapisan semula gigi palsu','Reembasamento da prótese'),t('每平方厘米','per cm²','per cm²','setiap cm²','por cm²')),
  adjust:unit('adjust',t('义齿调改','Denture adjustment','Penyesuaian gigi tiruan','Pelarasan gigi palsu','Ajuste da prótese'),perSession),
  panorama:unit('panorama',t('口腔全景摄影','Panoramic dental X-ray','Rontgen panoramik gigi','Sinar-X panoramik gigi','Radiografia panorâmica'),
    t('普通片每张','per conventional film','per film biasa','setiap filem biasa','por filme convencional')),
  checkup:unit('checkup',t('普通门诊复诊','Routine outpatient follow-up','Kontrol rawat jalan biasa','Susulan pesakit luar biasa','Retorno ambulatorial comum'),once),
  oct:tariff('eye','retinal-oct',sources.eye.oct,t('眼科OCT','Retinal OCT','OCT retina','OCT retina','OCT da retina'),
    t('梁山 2026 · 每眼','Liangshan 2026 · per eye','Liangshan 2026 · per mata','Liangshan 2026 · setiap mata','Liangshan 2026 · por olho')),
  field:unit('field',t('电脑视野检查','Computerized visual field test','Tes lapang pandang komputer','Ujian medan penglihatan berkomputer','Campimetria computadorizada'),test),
  cornea:unit('cornea',t('角膜地形图','Corneal topography','Topografi kornea','Topografi kornea','Topografia de córnea'),eye),
  endothelium:unit('endothelium',t('角膜内皮镜检查','Corneal specular microscopy','Mikroskopi spekular kornea','Mikroskopi spekular kornea','Microscopia especular de córnea'),test),
  eyeUS:unit('eyeUS',t('眼部B超','Ocular ultrasound','USG mata','Ultrabunyi mata','Ultrassom ocular'),
    t('双眼及附属器按一部位','both eyes and adnexa, one region','kedua mata dan adneksa, satu bagian','kedua-dua mata dan adneksa, satu bahagian','olhos e anexos, uma região')),
  angiogram:unit('angiogram',t('眼底荧光血管造影','Fluorescein angiography','Angiografi fluorescein','Angiografi fluoresein','Angiografia fluoresceínica'),eye),
  glucose:unit('glucose',t('血糖测定（酶法）','Enzymatic glucose test','Pemeriksaan glukosa enzimatik','Ujian glukosa enzimatik','Glicemia por método enzimático'),test),
  retina:unit('retina',t('视网膜激光光凝','Retinal laser photocoagulation','Fotokoagulasi laser retina','Fotokoagulasi laser retina','Fotocoagulação da retina a laser'),eye),
  therapy:unit('therapy',t('院外运动疗法','Outpatient exercise therapy','Terapi latihan rawat jalan','Terapi senaman pesakit luar','Cinesioterapia ambulatorial'),
    t('每45分钟','per 45 minutes','per 45 menit','setiap 45 minit','por 45 minutos')),
  revision:unit('revision',t('人工关节翻修','Joint revision surgery','Operasi revisi sendi','Pembedahan semakan sendi','Revisão de prótese articular'),side),
  chestDrain:unit('chestDrain',t('胸腔闭式引流术','Closed chest drainage','Drainase dada tertutup','Saliran dada tertutup','Drenagem torácica fechada'),perSession),
  abscess:unit('abscess',t('腹腔脓肿穿刺引流','Abdominal abscess drainage','Drainase abses perut','Saliran abses abdomen','Drenagem de abscesso abdominal'),t('每次，不含超声引导','per procedure, ultrasound guidance excluded','per tindakan, tanpa panduan USG','setiap prosedur, tanpa panduan ultrabunyi','por procedimento, sem orientação por ultrassom')),
  spinalRemoval:unit('spinalRemoval',t('脊柱内固定物取出术','Spinal hardware removal','Pelepasan fiksasi tulang belakang','Pembuangan fiksasi tulang belakang','Retirada de fixação da coluna'),perSession),
  dressing:unit('dressing',t('术后伤口小换药','Small wound dressing change','Penggantian balutan luka kecil','Pertukaran balutan luka kecil','Troca de curativo pequeno'),
    t('每次，敷料不超过10平方厘米','per change up to 10 cm²','per penggantian hingga 10 cm²','setiap pertukaran sehingga 10 cm²','por troca até 10 cm²')),
  augment:unit('augment',t('髋臼骨小梁垫块','Trabecular acetabular augment','Blok augmentasi asetabulum','Blok augmentasi asetabulum','Bloco de reforço acetabular'),
    t('G20/50-10 每块','G20/50-10 per block','G20/50-10 per blok','G20/50-10 setiap blok','G20/50-10 por bloco')),
  room:tariff('gongqing','private-minus-shared-bed',prices.privateRoom.cny-prices.sharedRoom.cny,
    t('单人间床位差价','Private room difference','Selisih kamar tunggal','Beza bilik seorang','Diferença do quarto privativo'),
    t('共青城 2026 · 多人间转单人间，每床日','Gongqing 2026 · shared to single, per bed-day','Gongqing 2026 · kamar bersama ke tunggal, per hari','Gongqing 2026 · bilik berkongsi ke tunggal, sehari','Gongqing 2026 · de coletivo para individual, por diária')),
  bed:unit('bed',t('普通病房床位费','Standard ward bed','Tempat tidur bangsal biasa','Katil wad biasa','Leito de enfermaria'),
    t('三级医院四人及以上间，每床日','tertiary ward with 4+ beds, per day','bangsal tersier 4+ tempat tidur, per hari','wad tertiari 4+ katil, sehari','hospital terciário, quarto com 4 ou mais leitos, por dia')),
  intensive:unit('intensive',t('监护病房床位及监测','ICU bed and monitoring','Tempat tidur dan pemantauan ICU','Katil dan pemantauan ICU','Leito e monitorização em UTI'),
    t('每床日，不含救治','per bed-day, treatment excluded','per hari, tanpa terapi','sehari, tanpa rawatan','por diária, sem tratamento')),
  ventilation:unit('ventilation',t('呼吸机辅助呼吸','Mechanical ventilation','Ventilasi mekanis','Ventilasi mekanikal','Ventilação mecânica'),hour),
  imrt:unit('imrt',t('调强放疗照射','IMRT delivery','Penyinaran IMRT','Penyinaran IMRT','Aplicação de IMRT'),
    t('单靶点每次','one target per fraction','per fraksi satu target','setiap pecahan satu sasaran','por fração com um alvo')),
  plan:unit('plan',t('放疗计算机计划设计','Radiotherapy treatment planning','Perencanaan radioterapi','Perancangan radioterapi','Planejamento de radioterapia'),
    t('适形放疗计划一次','one conformal radiotherapy plan','satu rencana radioterapi konformal','satu pelan radioterapi konformal','um plano de radioterapia conformacional')),
  pet:unit('petRegion',t('全身PET/CT显像费','Whole-body PET/CT imaging fee','Biaya pencitraan PET/CT seluruh tubuh','Caj pengimejan PET/CT seluruh badan','Taxa de imagem PET/CT de corpo inteiro'),t('全身显像每次，不含核素药物及造影剂','whole-body scan excluding tracer and contrast','seluruh tubuh, tanpa pelacak atau kontras','seluruh badan, tanpa penyurih atau kontras','corpo inteiro, sem radiofármaco ou contraste'),prices.petRegion.cny+prices.petExtra.cny),
  kras:unit('kras',t('KRAS基因突变检测','KRAS mutation test','Tes mutasi KRAS','Ujian mutasi KRAS','Teste de mutação KRAS'),test),
  typing:unit('typing',t('移植评估 HLA-I 基因配型','Transplant workup · HLA class I genotyping','Evaluasi transplantasi · genotipe HLA kelas I','Penilaian pemindahan · genotip HLA kelas I','Avaliação para transplante · genotipagem HLA classe I'),t('每组','per group','per kelompok','setiap kumpulan','por grupo')),
  marrow:unit('marrow',t('骨髓穿刺','Bone marrow aspiration','Aspirasi sumsum tulang','Aspirasi sumsum tulang','Aspiração de medula óssea'),perSession),
  infusion:unit('infusion',t('静脉输液操作','IV infusion service','Tindakan infus','Infusi intravena','Serviço de infusão intravenosa'),t('基础操作费每组，药费另计','per set, drugs excluded','per set, tanpa obat','setiap set, tanpa ubat','por conjunto, sem medicamentos')),
}
