// Asking about an intervention, or explaining the decision to have one,
// does not book that intervention. This check is used only for text claiming
// what the *current* visit, quoted service or care step actually delivers.
const procedure=/(?:手术|切除术?|术后|术前麻醉|住院治疗|假体植入|植体植入|种植体|放疗照射|化疗给药|细胞回输|注射治疗|置换术|超声乳化|植入晶体)|\b(?:surgery|surger(?:ies|y)|operation|operative|preoperative|post[- ]?op(?:erative)?|inpatient admission|infusion|irradiation|radiotherapy|chemotherapy|resection|implantation|phacoemulsification|arthroplasty|lobectomy|transplantation|cirurgias?|operaç(?:ão|ões)|internação|pós[- ]operatóri[oa]|quimioterapia|radioterapia|reinfusão|ressecção|facoemulsificação|implante de lente|pembedahan|operasi|praoperasi|pascaoperasi|bedah|rawat inap|kemasukan wad|radioterapi|kemoterapi|infus|penggantian sendi|penanaman implan|fakoemulsifikasi)\b/iu
const notDelivered=/(?:费用|价格|价格通常)(?:低于|高于)|不计划|不代表|尚未|不能确定|判断|可行性|适用|比较|先分清|再谈|不预设|讨论|权衡|复阅|病历|可切除性|是否|评估|适应证|能否|需不需要|决定|适合|考虑|必要性|风险|另约|另计|另收|另行|另付|不含|不包括|未含|不做|排除|假如|如果|一旦|若需|可选|既往|上次|曾经|手术记录|治疗记录|病史|复核|诊断|\b(?:no (?:surgery|treatment|operation)|does not|do not|not (?:include|confirmed|indicated)|doesn.t include|no need|assessment|before compar\w*|explain\w*|resectability|compare|eligibility|alternative|whether|if|eligib\w+|suitab\w+|discuss\w*|consider\w*|assess\w*|evaluate|decid\w*|indications?|risks?|separately|separate|extra|prior|previous|history|records?|reports?|review|options?|need for|possible|excluding|excludes?|not included|before deciding|sem|se|caso|consulta|discutir|parecer|critérios|alternativas|quando necessária|indica[çc]\w+|necessidade|avalia\w*|opç[ãõ]\w*|riscos?|histórico|anterior|relatórios?|não inclui|à parte|separado|apakah|jika|bila|sekiranya|adakah|sama ada|kesesuaian|pemeriksaan|semak|pakar bedah|menilai|penilaian|perlu atau tidak|membahas|berbincang|pilihan|risiko|riwayat|rekam|rekod|terdahulu|sebelumnya|laporan|menentukan|tidak termasuk|kelayakan|bukan|berasingan|terpisah)\b/iu
const department=/^(?:(?:cardiac|thoracic|spine|breast|general|vascular|orthop[ae]+dic) surgery|cirurgia (?:torácica|geral|cardíaca)|(?:pakar )?(?:bedah|pembedahan) (?:toraks|saraf|am|umum|jantung))$/iu
export function interventionAtVisit(line:string|undefined){
  if(!line)return false
  return line.split(/[。！？.!?;；\n]/).some(part=>
    (procedure.test(part)||replacement.test(part))&&!department.test(part.trim())&&!notDelivered.test(part))
}
const replacement=/更换关节|替换关节|切开|移植术|置入假体|植入人工|植入假体|置换关节|关节置换|换晶体|\b(?:replac(?:ing|es?|ement)|mengganti\w*|menukar|penggantian|mengeluarkan|menanam|membuang|substitui\w*|troca|replace|remove\w*)\b.{0,45}(?:\bjoint\b|knee|hip |lens|prosthes|sendi|lutut|pinggul|lensa|katarak|prótese|articulação|lente|catarata|joelho)/iu

// Quoting a single visit abroad needs corroboration in the service
// description. A copied method label does not suffice.
const addedService=/检查|检验|化验|活检|手术|治疗费|住院|切片|用药|(?:\b(?:tests?|work[- ]?up|scans?|blood work|biopsy|staging|imaging|surgery|operation|treatment|procedures?|exames?|rastreio|cirurgia|tratamento|biópsia|tes|ujian|pemeriksaan|operasi|pembedahan|pengobatan|rawatan|biopsi|OCT|CT|MRI|PET|X-ray|CBC)\b)/iu
const bundled=/并做|包含|包括|(?:费用|价格|诊费|套餐|门诊|初诊|就诊)含|\b(?:adds?|includ\w*|plus|bundle\w*|together with|inclui|incluem|acrescent\w+|incluíd\w+|termasuk|mencakup|ditambah|meliputi)\b/iu
const outsideVisit=/另行|另付|另约|另计|单独|不(?:包)?含|不包括|除外|未含|是否|如果|如需|若需|按需|\b(?:exclu\w*|without|does not|not includ\w*|separate\w*|charged extra|cost extra|if|whether|não inclui|à parte|separad\w*|caso|tidak termasuk|secara terpisah|berasingan|terpisah|caj tambahan|biaya tambahan|jika|sekiranya)\b/iu
export function addedToVisit(text:string) {
  return text.split(/[。！？.!?;；\n]/).some(s=>addedService.test(s) && bundled.test(s) && !outsideVisit.test(s))
}
export function singleVisitDescription(text:string|undefined){
  if(!text || interventionAtVisit(text) || addedToVisit(text))return false
  return /问诊|门诊|就诊|初诊|接诊|专科医生|面诊|病史|复核现有|已有(?:资料|报告)|\b(?:visit|appointment|consult\w*|specialist|medical history|existing records|outpatient|especialista|clínica|ambulat[oó]rio|histórico|konsultasi|klinik|dokter|doktor|pakar|kunjungan|lawatan|rundingan|janji temu)\b/iu.test(text)
}

// Reject the original task result before learning it, even if today's
// patient projection later removes or rewrites the offending field.
export function reusableVisitContent(kind:string, value:unknown) {
  function allowed(v:unknown):boolean {
    if(typeof v==='string')return !interventionAtVisit(v) && !addedToVisit(v)
    if(v && typeof v==='object')return Object.values(v).every(allowed)
    return true
  }
  if(kind==='world'){
    const routes=(value as {routes?:{tech?:string}[]})?.routes
    if(!Array.isArray(routes) || !routes.length ||
       routes.some(row=>typeof row?.tech!=='string' || !singleVisitDescription(row.tech)))return false
  }
  return allowed(value)
}
