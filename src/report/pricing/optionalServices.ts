import type { GeneratedReport } from '../types.js'

type Line = GeneratedReport['aning']['budget']['medical'][number]
const cell=/CAR[\s‑–-]?T\b|嵌合抗原受体/i
const product=/细胞制剂|CAR[\s‑–-]?T.{0,15}(?:制剂|药品|product|produk|produto)|(?:produto|produk).{0,15}CAR[\s‑–-]?T/i

// A change of product or the source of an already budgeted medicine is not
// a second dose. A generic contingency cannot duplicate a priced service.
export function coveredOption(row:Line, medical:Line[],extras:Line[]) {
  if (row.cny) return false
  if (medical.some(r=>r.cny && product.test(r.item))) {
    if (/^(?:donor[- ]derived or alternative product|alternative (?:cell )?product|供者来源或替代制剂|替代细胞制剂|produk (?:penderma atau )?alternatif|produto (?:de doador ou )?alternativo)$/i.test(row.item)) return true
    if (cell.test(row.item) && /院外|另行结算|purchase channel|outside pharmacy|farmácia externa|apotek luar|farmasi luar/i.test(row.item) &&
        !/抗感染|抗菌|支持药|supportive|antibiotic/i.test(row.item+row.note)) return true
  }
  return /植骨评估预备金|bone graft assessment reserve|reserva para avaliação de enxerto|(?:cadangan|rizab).{0,24}(?:cangkok|cantuman)/i.test(row.item) &&
    medical.some(r=>r.cny && /CBCT|锥形束/i.test(r.item)) &&
    extras.some(r=>r!==row && r.cny && /植骨|bone graft|enxerto|cangkok|cantuman/i.test(r.item))
}

type Lang = 'zh'|'en'|'id'|'ms'|'pt'
type Basis = Record<Lang,string>
const t=(zh:string,en:string,id:string,ms:string,pt:string):Basis=>({zh,en,id,ms,pt})
const packageUnknown=/先问清方案中是否已含|是否已含此项|check whether this is included|verifique se [^.!?]+ incluíd[oa] no pacote|pastikan (?:apakah )?ini (?:sudah )?termasuk|semak sama ada (?:ini|perkara ini) termasuk/i
const complete=/化疗|放化疗|系统治疗|桥接治疗|住院(?!床)|并发症|重症监护(?!床)|\bICU\b|移植评估|治疗计划评估|康复治疗|重建|全身筛查|穿颧|穿翼|牙周基础治疗|疗程|全套|chemo(?:therapy)?|systemic treatment|bridging therapy|inpatient stay|general ward stay|hospital stay|complication|intensive care(?! bed)|transplant evaluation|planning assessment|reconstruction|rehabilitation|full course|per cycle|package|terapi sistemik|rawatan sistemik|komplikasi|rawat inap|reabilitação|quimioterapia|transplante|terapia sistêmica|complicaç|internação|pacote|paket|pakej|perawatan intensif|rawatan rapi|internamento|cuidados intensivos|zygomatic|pterygoid|zigomático|pterigoide|zygomatik|牙弓|单颌|半口|full.arch|arca(?:da|de)|separuh rahang|satu rahang/i
const component=/仅(?:药价|材料费|手术费|床位费)|每床日|(?:按|每|单)(?:瓶|盒|支|片|枚|个垫块)|仅门诊|单项检查|仅操作费|每颗|单颗起价|仅会诊费|drug only|single implant|per tooth|surgical fee only|bed only|per implant|apenas a cirurgia|por implante|por dente|leito apenas|apenas leito|per gigi|setiap gigi|per implan|setiap implan|hanya tempat tidur|katil sahaja|(?:one|single|per) (?:vial|tablet|pack|bottle|bed.day|block|implant)|bed (?:charge|fee) only|one separate international expert visit|por (?:frasco|caixa|ampola|comprimido)|apenas medicamento|per (?:botol|kotak|ampul)|obat saja|setiap (?:botol|kotak|ampul)|ubat sahaja/i
const packageIncluded=/^(?:已含|已包含|套餐已含|已计入套餐|included in (?:the )?(?:base|package)|already included|incluíd[oa] no pacote|já incluíd[oa]|sudah termasuk|sedia termasuk)/i
const extra=/差价|加价|surcharge|price difference|upgrade|selisih|beza harga|diferença/i
const fullPrice=/全价|整套价格|未扣减|full (?:price|cost)|no deduction|preço integral|harga penuh/i

// The same invariant applies to amounts already present in a saved response.
// Never reinterpret an explicit full quote as an opportunity to find a unit.
export function unitMismatch(row:Line) {
  return packageUnknown.test(row.note) || packageIncluded.test(row.note) || (complete.test(row.item) && component.test(row.note)) ||
    (extra.test(row.item) && fullPrice.test(row.note))
}

// Name the missing basis in the existing note. These rules cannot assign a
// price, a drug, a procedure, a frequency or a new diagnosis to the patient.
const bases:[RegExp,Basis][]=[
  [/病理切片复阅|review of (?:your )?existing (?:tissue )?slides|revisão de lâminas|semakan slaid|tinjauan preparat/i,
    t('按送审病例和切片范围计费，追加染色单列。','Based on the case and slides submitted. Additional stains are separate.','Berdasarkan kasus dan preparat yang ditinjau. Pewarnaan tambahan dihitung terpisah.','Berdasarkan kes dan slaid yang disemak. Pewarnaan tambahan dikira berasingan.','Conforme o caso e as lâminas analisadas. Colorações adicionais são cobradas à parte.')],
  [/穿颧|穿翼|zygomatic|pterygoid|zigom|pterigo/i,
    t('如果考虑更换种植方案，先确认同一牙弓需要几颗植体、采用哪种手术和修复方式。','If you are considering a different option for the same arch, check how many implants, which procedure and which restoration it covers.','Bandingkan rencana sesuai rahang, teknik dan restorasi tanpa menambah biaya implan standar lagi.','Bandingkan pelan mengikut rahang, teknik dan pemulihan tanpa menambah caj implan biasa sekali lagi.','Compare os planos por arcada, técnica e restauração, sem somar novamente o implante convencional.')],
  [/eye procedure|眼科操作|prosedur mata|procedimento ocular/i,
    t('按实际眼科操作及眼别计费。','Charges depend on the procedure and which eyes are treated.','Biaya bergantung pada tindakan dan mata yang ditangani.','Caj mengikut prosedur dan mata yang dirawat.','O custo depende do procedimento e dos olhos tratados.')],
  [/植骨|骨增量|上颌窦|骨再生|bone graft|sinus lift|enxerto|cangkok|cantuman/i,
    t('费用取决于术式、牙位数和骨材料用量。','Cost depends on the technique, number of sites and graft materials.','Biaya bergantung pada teknik, jumlah lokasi dan bahan cangkok.','Caj bergantung pada teknik, bilangan tapak dan bahan cantuman.','O custo depende da técnica, do número de locais e dos materiais de enxerto.')],
  [/牙周|periodont/i,t('按实际治疗的牙位、项目和次数计费。','Billed by tooth, procedure and visit.','Dihitung per gigi, tindakan dan kunjungan.','Dikira mengikut gigi, prosedur dan lawatan.','Cobrança por dente, procedimento e consulta.')],
  [/义齿|修复体|临时冠|修复调整|调改|denture|temporary crown|prótese dentária|gigi (?:tiruan|palsu)/i,
    t('取决于修复类型、范围、材料和调整次数。','Cost depends on restoration type, extent, materials and adjustments.','Biaya ditentukan oleh jenis, cakupan, bahan dan penyesuaian restorasi.','Caj mengikut jenis, skop, bahan dan pelarasan restorasi.','O valor depende do tipo e extensão da restauração, materiais e ajustes.')],
  [/拔除|拔牙|tooth extraction|cabutan|pencabutan|extração/i,t('按实际牙位、颗数和拔除难度计费。','Cost varies by tooth, number and complexity.','Biaya bergantung pada posisi, jumlah dan kesulitan pencabutan.','Caj mengikut kedudukan, bilangan dan kerumitan cabutan.','O custo varia com a posição, a quantidade e a complexidade da extração.')],
  [/ICU|ICANS|CRS|监护|重症|life support|cuidados intensivos|rawatan rapi|perawatan intensif/i,
    t('按监护天数、实际救治、用药及支持时长计费。','Costs vary with monitored days, treatment, medicines and duration of support.','Biaya bergantung pada lama pemantauan, perawatan, obat dan durasi bantuan.','Caj mengikut tempoh pemantauan, rawatan, ubat dan sokongan.','O custo depende dos dias de monitorização, tratamento, medicamentos e duração do suporte.')],
  [/并发症|complicat|komplikasi|complicaç|reinterven|再次手术/i,
    t('按实际处置、材料及额外住院天数计费。','Based on the intervention, materials and extra hospital days.','Sesuai tindakan, bahan dan tambahan hari rawat inap.','Mengikut rawatan, bahan dan tempoh tambahan di wad.','Conforme os procedimentos, materiais e dias extras de internação.')],
  [/住院|inpatient stay|hospital stay|rawat inap|penginapan di wad|internaç/i,
    t('按住院天数、床位、护理和住院期间的诊疗项目计算。','Includes the stay, ward, nursing and care provided during admission.','Biaya sesuai lama rawat, kamar, keperawatan dan tindakan selama dirawat.','Caj mengikut tempoh di wad, katil, penjagaan dan rawatan semasa kemasukan.','Depende dos dias de internação, leito, enfermagem e cuidados prestados.')],
  [/分子检测.{0,8}药物|molecular test.{0,25}drug|testes moleculares.{0,15}medicamentos|(?:tes|ujian) molekul.{0,15}(?:obat|ubat)/i,
    t('按检测项目、实际用药、剂量及周期计费。','Based on the tests, medicines, doses and cycles.','Sesuai tes, obat, dosis dan siklus.','Mengikut ujian, ubat, dos dan kitaran.','Conforme os testes, medicamentos, doses e ciclos.')],
  [/放化疗|chemoradi|kemoradi|quimiorrad/i,
    t('按放疗计划、照射次数及化疗方案和周期计费。','Based on the radiation plan and fractions, chemotherapy regimen and cycles.','Sesuai rencana radiasi, fraksi, regimen dan siklus kemoterapi.','Mengikut pelan dan fraksi radioterapi, rejimen dan kitaran kemoterapi.','Conforme o plano e as frações de radioterapia, o esquema e os ciclos de quimioterapia.')],
  [/化疗|治疗药物|内分泌|特药|靶向|系统治疗|桥接|chemotherapy|systemic|bridging|targeted|salvage|sist[eê]mi|ubat khusus|obat khusus|quimioterapia/i,
    t('按医生确定的方案、剂量、周期及实际给药项目计费。','Cost depends on the prescribed regimen, doses, cycles and administration.','Biaya sesuai regimen, dosis, siklus dan cara pemberian yang diresepkan.','Caj mengikut rejimen, dos, kitaran dan kaedah pemberian yang ditetapkan.','O custo depende do esquema prescrito, das doses, dos ciclos e da administração.')],
  [/康复|rehab|pemulihan|reabilitação/i,
    t('按康复项目、单次时长和次数计费。','Based on the rehabilitation services, length and number of sessions.','Sesuai jenis rehabilitasi, durasi dan jumlah sesi.','Mengikut jenis pemulihan, tempoh dan bilangan sesi.','Conforme o tipo de reabilitação, a duração e o número de sessões.')],
  [/替换|重建|假体|dysplasia|augment|implant upgrade|reconstruction|rekonstruksi|pembinaan semula|reconstrução/i,
    t('按实际型号对比原方案，只计未包含的材料和差价。','Compare the selected implant with the base model. Count only the difference and excluded materials.','Bandingkan model implan. Hitung hanya selisih dan bahan di luar paket.','Bandingkan model implan. Kira hanya perbezaan harga dan bahan di luar pakej.','Compare os modelos e considere apenas a diferença e os materiais não incluídos.')],
  [/评估|assessment|evaluation|avaliação|penilaian|evaluasi/i,
    t('按本次评估需要追加的会诊、检查和计划工作计费。','Based on the additional consultations, tests and planning required for this assessment.','Sesuai konsultasi, tes dan perencanaan tambahan untuk evaluasi ini.','Mengikut konsultasi, ujian dan perancangan tambahan bagi penilaian ini.','Conforme as consultas, exames e planejamento adicionais desta avaliação.')],
  [/影像|化验|筛查|检验|检查|造影|PET|tests?|imaging|lab work|exames|ujian|pemeriksaan/i,
    t('按实际加做的检查种类、部位和次数计费。','Based on the additional tests, body sites and number of examinations.','Sesuai jenis, lokasi dan jumlah pemeriksaan tambahan.','Mengikut jenis, bahagian dan bilangan pemeriksaan tambahan.','Conforme o tipo, a região e a quantidade de exames adicionais.')],
]
const outside=t('仅在套餐未含时另计。','Only if excluded from the package.','Hanya jika tidak tercakup dalam paket.','Hanya jika tidak termasuk dalam pakej.','Só se não estiver incluído no pacote.')
export function scopeNote(row:Line,lang:Lang) {
  const note=row.note?.trim() || ''
  const basis=bases.find(([test])=>test.test(row.item))?.[1][lang]
  if (packageIncluded.test(note)) return note
  if (!basis || note.includes(basis)) return note
  if (/^(?:Only the additional services needed|仅按实际需要|Apenas os serviços|Hanya layanan|Hanya perkhidmatan)/i.test(note)) return basis
  if (packageUnknown.test(note)) return outside[lang]+(lang==='zh'?'':' ')+basis
  if (/穿颧|穿翼|zygomatic|pterygoid|zigom|pterigo/i.test(row.item) && !row.cny && /需专科评估后另计/.test(note)) {
    const condition=note.replace(/[；;]?需专科评估后另计。?$/,'').replace(/[。.]+$/,'')
    return !condition || condition==='—' || unitMismatch(row) ? basis : condition+(lang==='zh'?'。':'. ')+basis
  }
  if (unitMismatch(row) || !note || note==='—') return basis
  const clean=note.replace(/(?:[；;，,。]\s*)?(?:无法合理预?估(?:计|算)?|无合理估计|(?:药价|价格)差异大需另询|价格差异大|仅按实际需要的项目另计|no reasonable estimate|no reliable price|no safe estimate|harga obat mahal|harga berubah|tidak dapat diestimasi|tiada anggaran|valor imprevisível|medicamentos e ciclos não orçados)[^。;；.]*(?:[。.])?$/iu,'').trim()
  if (clean!==note || /药品种类未定|无法估|未定故|治疗计划评估|治疗方案改变|no .*estimate|unconfirmed|cannot be estimated|not assumed|unknown|não são incluídos|tiada |cannot be predicted|belum dapat|não orçados|not part of|no reliable|per session or course/i.test(note)) {
    const condition=clean.split(/[;；]/)[0].replace(/[,，.。]$/,'').trim()
    return condition && condition.length<125 && !/无法|未定故|不能合计|unconfirmed|unknown|sem estimativa|belum dapat/i.test(condition)
      ? condition+(lang==='zh'?'。':'. ')+basis : basis
  }
  return note
}
