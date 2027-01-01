import { briefTopic, briefSpecialty, serviceInquiry } from './briefCatalogue.js'
import { consultationAliases, consultationTopics,formOnlyTopic,consultationTopic } from './consultationTopics.js'
import { currentSymptoms } from './currentSymptoms.js'
import { paediatricRequest } from './pricing/serviceTopics.js'
import type { ReportSubmissionInput } from '../validators/reportSubmission.js'

// Only non-personal questions that can be consumed in full by the catalogue
// and its request vocabulary are shared. This is NOT a disease classifier.
// An unknown word, a second diagnosis, an unparsed qualifier or a personal
// history stays in the individual request and never enters the shared store.
const languages = ['zh','en','id','ms','pt'] as const
export type KnowledgeLanguage = typeof languages[number]
export const knowledgeLanguage=(s:string):s is KnowledgeLanguage=>languages.some(lang=>lang===s)
const additionalTopics = [
  ['肺癌','Lung cancer','Kanker paru','Kanser paru-paru','Câncer de pulmão'],
  ['乳腺癌','Breast cancer','Kanker payudara','Kanser payudara','Câncer de mama'],
  ['白内障','Cataract','Katarak','Katarak','Catarata'],
  ['肝癌','Liver cancer','Kanker hati','Kanser hati','Câncer de fígado'],
  ['淋巴瘤','Lymphoma','Limfoma','Limfoma','Linfoma'],
  ['种植牙','Dental implants','Implan gigi','Implan gigi','Implantes dentários'],
  ['膝关节置换','Knee replacement','Penggantian lutut','Penggantian lutut','Substituição do joelho'],
  ['髋关节置换','Hip replacement','Penggantian pinggul','Penggantian pinggul','Substituição do quadril'],
  ['牙痛','Toothache','Sakit gigi','Sakit gigi','Dor de dente'],
  ['体检','Health check-up','Pemeriksaan kesehatan','Pemeriksaan kesihatan','Check-up'],
  ['半口种植','Single-arch dental implants','Implan gigi satu rahang','Implan gigi satu rahang','Implantes dentários em uma arcada'],
] as const
const formSpecialties = [
  ['心血管肿瘤','Cardiovascular tumours','Tumor kardiovaskular','Tumor kardiovaskular','Tumores cardiovasculares'],
  ['神经外科','Neurosurgery','Bedah saraf','Pembedahan saraf','Neurocirurgia'],
  ['脊柱外科','Spine surgery','Bedah tulang belakang','Pembedahan tulang belakang','Cirurgia da coluna'],
  ['高端体检','Comprehensive health check-up','Pemeriksaan kesehatan menyeluruh','Pemeriksaan kesihatan menyeluruh','Check-up completo'],
  ['牙科','Dentistry','Kedokteran gigi','Pergigian','Odontologia'],
  ['心内科与心胸外科','Cardiology and cardiothoracic surgery','Kardiologi dan bedah kardiotoraks',
    'Kardiologi dan pembedahan kardiotorasik','Cardiologia e cirurgia cardiotorácica'],
  ['内分泌与代谢科','Endocrinology and metabolism','Endokrinologi dan metabolisme',
    'Endokrinologi dan metabolisme','Endocrinologia e metabolismo'],
] as const
export const consultationNames=[...consultationTopics,...additionalTopics]

export function selectedTopic(purpose:string|undefined|null,language:KnowledgeLanguage) {
  if(!purpose || purpose==='other')return
  const topic=briefSpecialty(purpose)?.label
  if(!topic)return
  const chosen=briefTopic(purpose)
  if(chosen && (language==='zh'||language==='en'))return {topic,label:chosen[language==='en'?1:0],language}
  const label=[...additionalTopics,...formSpecialties,...consultationTopics].find(row=>row[0]===topic)?.[languages.indexOf(language)]
  if(label)return {topic,label,language}
}
const normal=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[‐‑]/g,'-')
  .replace(/[，,.。！？?!、;；：:\s]+/gu,' ').trim()
const word=(s:string)=>new RegExp('(?<![a-zà-ÿ])'+s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')+'(?![a-zà-ÿ])','gu')
const aliasesFor=(name:string)=>Object.hasOwn(consultationAliases,name) ?
  consultationAliases[name as keyof typeof consultationAliases] : []

// A historical form may contain just the directory title. Resolve only a
// complete, unambiguous label, never a substring from a clinical narrative.
// This display lookup does not broaden eligibility for sharing report data.
type Topic = (typeof consultationNames)[number]
const exactLabels=new Map<string,Topic|null>()
const titleKey=(value:string)=>normal(value).replace(/\b(of|in) the /g,'$1 ')
for(const row of consultationNames){
  for(const s of [...row,...aliasesFor(row[0])]){
    const key=titleKey(s)
    const existing=exactLabels.get(key)
    if(existing===undefined)exactLabels.set(key,row)
    else if(existing?.[0]!==row[0])exactLabels.set(key,null)
  }
}
function directoryEntry(value:string) {
  if(!value || value.length>200)return
  return exactLabels.get(titleKey(value))??undefined
}
export function consultationLabel(value:string, language:KnowledgeLanguage) {
  return directoryEntry(value)?.[languages.indexOf(language)]
}

// An exact form selection can refine its own parent service on an
// assessment. Never replace a clinical narrative or another organ.
export function consultationFocus(request:string, heading:string, language:KnowledgeLanguage) {
  const selected = directoryEntry(consultationTopic(request))
  if (!selected) return
  const parent = formSpecialties.find(names => names.some(s=>normal(s)===normal(heading)))?.[0]
  const matches = selected[0]===consultationLabel(heading,'zh') ||
    /^(?:综合医学评估|general medical (?:assessment|evaluation))$/i.test(heading) ||
    (parent && serviceInquiry(selected[0]).includes(parent))
  if (matches) return selected[languages.indexOf(language)]
}

// Used for topic matching only, never for visible prose or price retrieval.
export function consultationTerms(value:string) {
  const row=directoryEntry(value)
  return row && row[0]+' '+row[1]
}

const subjects=languages.map((_,i)=>consultationNames.flatMap(row=>{
  const aliases=aliasesFor(row[0])
  const forms=new Set([normal(row[i]),...aliases.map(normal)])
  return [...forms].map(term=>({rx:word(term),name:row[0],label:row[i],term}))
}).sort((a,b)=>b.term.length-a.term.length))
// Keep every material distinction, including whether the question asks
// about treatment as well as consultation, and whether it is ONLY a visit.
const goals={
  visit:['初次门诊','首次门诊','专科初诊','首次就诊','第一次就诊','初诊','first specialist consultation','first consultation','initial consultation','first visit','konsultasi pertama','konsultasi awal','konsultasi pakar pertama','lawatan pertama','primeira consulta','consulta inicial'],
  consult:['门诊','咨询','就诊','面诊','consultation','specialist visit','outpatient visit','konsultasi','rundingan','consulta'],
  opinion:['第二诊疗意见','第二意见','second opinion','pendapat kedua','pandangan kedua','segunda opinião'],
  review:['复核已有资料','已有资料复核','评估已有资料','复核报告','病历复核','review of existing records','review of my records','review my records','review my reports','revisão de exames','revisão de laudos','tinjauan rekam medis','semakan rekod'],
  records:['要准备哪些资料','需要什么材料','带哪些检查报告','需要哪些材料','哪些资料','什么资料','所需材料','要带什么','带什么','准备什么','怎么准备','records','documents','which records should i bring','which documents should i bring','what records should i bring','what documents do i need','what to bring','what should i bring','dokumen','dokumen apa yang harus dibawa','dokumen apa yang perlu dibawa','dokumen yang perlu dibawa','rekam medis','rekod','documentos','documentos devo levar','que documentos levar','quais exames devo levar','laudos'],
  assessment:['评估','assessment','evaluation','evaluasi','penilaian','avaliação'],
  tests:['检查','复查','tests','exams','testing','pemeriksaan','exames'],
  price:['得花多少钱','得花多少','花多少钱','花多少','需要多少预算','花费','要花多少钱','要多少钱','多少钱','大概费用','费用','价格','收费','预算','how much would it cost','how much does it cost','how much','how much could','pricing','fees','fee','costs','cost','budget','biaya','biayanya','perkiraan biaya','harganya','harga','anggaran','kos','kosnya','anggaran kos','bayaran','orçamento','preços','preço','custos','custo','previsão de custo','quanto custa','quanto custam','quanto custaria','quanto custaria em média','quanto devo reservar','qual o valor','valor'],
  time:['住多久','需要多久','要几天','多少天','几天','多久','时间','行程','how long','how many days','duration','time','schedule','waktu','berapa lama','berapa hari','masa','tempoh','tempo','duração','quantos dias','por quantos dias','quanto tempo','por quanto tempo'],
  path:['就医流程','看病流程','怎么就医','流程','怎么走','怎么安排','步骤','process','steps','pathway','how to arrange','prosedur','proses','alur','langkah','como funciona','etapas'],
  places:['医院','科室','hospital','hospitals','department','hospitais','rumah sakit','jabatan'],
  options:['可选择哪些','有哪些选择','方案','选择','怎么治','如何治疗','治疗方式','治疗方法','有哪些方法','options','choices','approaches','opções','pilihan'],
  treatment:['治疗','诊疗','看病','care','treatment','treatments','therapy','to treat','get treated','pengobatan','berobat','terapi','rawatan','mendapatkan rawatan','tratamento','tratar'],
  procedure:['手术','surgery','operation','cirurgia','operasi','pembedahan'],
  stay:['停留','住宿','在华停留','stay','accommodation','hotel','hospedagem','penginapan','tinggal','ficar','ficarei','permanecer'],
  trips:['分次来华','往返次数','需要来几次','去几次','几趟','how many trips','number of visits','berapa kali','quantas viagens','quantas visitas'],
  feasibility:['是否需要','可行性','是否适合','能否','可不可以','feasibility','is it possible','can i get','apakah perlu','bolehkah','é possível','seria possível'],
  restoration:['修复','restoration','restorasi','restauração','pemulihan gigi'],
  only:['只了解','只想','只问','仅问','仅','只','only','just','apenas','hanya','sahaja','saja'],
  selfPay:['自费','self-pay','self pay','particular','biaya sendiri','bayar sendiri'],
}
const ignored=[
  '想去中国','如果去中国','如果来华','如果到中国','如果在中国','可以有哪些','希望了解','希望知道','想咨询','我想','大约要','通常要','预计要','准备去','需要准备','大概要','看','做','要','去','来','一般','通常','约','大致','请问一下','介绍一下',
  'can you tell me','would like to know','could you tell me','i would like an estimate','get an estimate','could i get','would i need to','will i need to','should i','should i plan to','would i','will i','would it','does it','could it','will it','it','usually','roughly','about','typically','approximately','will','there','please tell me','in china','travel to china','if i go to china','if i travel to china','when visiting china',
  'bisakah saya','saya ingin mengetahui','saya mau tahu','saya ingin bertanya','boleh saya tahu','ingin tahu','nak tahu','mahu tahu','boleh saya','saya perlu','di sana','kira-kira','biasanya','perlu','yang diperlukan','untuk saya','quanto','por favor','poderia informar','gostaria de saber o','preciso','devo','teria de','no país','aproximadamente','em média','para o','em','na china',
  '我想了解一下','我想了解','想了解一下','想了解','我想知道','想知道','我想咨询一下','请问','我想问','想问','请介绍','来中国','去中国','到中国','在中国','赴华','来华','中国','就医','请','我','想','了解','知道','问','的','是','大概','大约','和','与','及','还有','以及','需要','多少','吗','呢','如何','怎么','有','哪些',
  'does','i would like to know','i want to know','i am looking for','i would like','could you explain','tell me about','please','what are my','what are','what is','what','the','is','are','in','to','for','of','and','an','a','i','want','china','can i','do i need','would','be','an estimate','estimate',
  'berapakah','saya ingin tahu','saya ingin','saya mahu tahu','saya mahu','saya','berapa','apakah','apa','untuk','dan','di','ke','tiongkok','bagaimana','yang','tentang','anggaran','gostaria de saber','quero saber','quais são','qual é','quais','qual','para','uma','um','de','na','do','da','os','as','o','e',
]
type Goal=keyof typeof goals
const tokens=[...Object.entries(goals),['',ignored] as [string,string[]]].flatMap(
  ([kind,words])=>words.map(s=>({rx:word(s),len:s.length,kind:kind as Goal|''})))
  .sort((a,b)=>b.len-a.len)
export type KnowledgeScope={
  topic:string;label:string;language:KnowledgeLanguage;goals:Goal[]
  focus?:Goal[]
  qualified?:true
  selectionOnly?:true
}
const clinicalGoals=new Set<Goal>(['visit','consult','opinion','review','assessment','tests','treatment','procedure','options','stay'])
const firstVisitGoals=new Set<Goal>(['visit','price','time','path','records','places','only','selfPay','stay'])
export function firstVisitOnly(scope: KnowledgeScope) {
  return scope.goals.includes('visit') && scope.goals.every(k=>firstVisitGoals.has(k))
}
export const firstVisitRule='本次只问首次专科门诊。收费和各国比较只描述一次问诊，技术栏写清这次如何看病史或已有资料。国际门诊是另一种预约渠道，不默认提供翻译或加做检查。检查、治疗、手术、术后恢复或住院只能作为后续可能性，不安排进本次行程；不得把治疗价格写到问诊名下。'
export function knowledgeScope(input:ReportSubmissionInput):KnowledgeScope|undefined{
  return recognize(input,false)
}
// Descriptions of a clinical stage are NOT filler. This vocabulary only
// decides whether the entire question is non-identifying. For such records
// retain the *exact* intake in the dependency hash. Never pool "no report"
// with a normal result or reuse a price across stages. No new fact or
// diagnosis is inferred here and all patient prompts keep the original text.
const qualifiers=[
  ...['还没','尚未','暂未','没有','未'].flatMap(status=>[
    ...['治疗','用药','放疗','化疗','放化疗','免疫治疗','靶向治疗','系统治疗','术前治疗'].flatMap(course=>
      ['开始','接受过','接受','进行过','做过','做'].map(verb=>status+verb+course)),
    ...['影像评估','影像检查','专科检查','口腔检查','骨量评估','病理检查','基因检测','分期检查'].flatMap(test=>
      ['做','做过','完成','进行'].map(verb=>status+verb+test)),
  ]),
  '角化型','非角化型','未分化型','鳞状细胞','腺癌','原位','浸润性','早期','局部晚期','转移性','局限性','分次','是否需要分次',
  'non-keratinizing','nonkeratinizing','squamous cell','localized','locally advanced','early-stage','metastatic',
  'belum menjalani radioterapi','belum menjalani kemoterapi','belum memulakan kemoterapi','stadium awal','peringkat awal',
  'sem quimioterapia prévia','ainda não comecei o tratamento','em estágio inicial','localmente avançado','metastático',
  '刚确诊为','刚确诊','已确诊为','确诊为','已确诊','新确诊','确诊','病理确诊','活检确诊','刚活检确诊','自述',
  '病理分型','病理类型','病理报告','分期资料','分期结果','病理','基因检测结果','分期','活检结果','影像资料','检查结果','检查报告',
  '尚未提供','未提供','暂未提供','暂无报告','尚未分期','还没有分期','未分期','尚不清楚','仍不明确','还没有检查','尚未检查','还没做检查','尚未做检查',
  '还未开始治疗','尚未开始治疗','还没开始治疗','未开始治疗','从未接受治疗','尚未接受治疗','未治疗','未做过治疗',
  '尚未放化疗','尚未化疗','尚未放疗',
  '上颌','下颌','单颌','多个牙位缺失','多颗牙缺失','多颗缺牙','牙齿缺失','缺牙','缺失多颗牙','尚未评估骨量','考虑',
  'newly diagnosed with','recently diagnosed with','diagnosed with','newly diagnosed','diagnosis of',
  'no staging yet','not staged yet','staging is pending','staging pending','staging has not been completed',
  'no pathology report yet','pathology is pending','pathology pending','no reports yet','no test results yet',
  'treatment has not started','no prior treatment','no treatment yet','not yet treated','untreated',
  'missing teeth','multiple missing teeth','upper jaw','lower jaw','considering',
  'baru didiagnosis dengan','baru didiagnosis','baru disahkan menghidap','baru didiagnos','belum menjalani pemeriksaan','belum ada hasil pemeriksaan',
  'belum ada laporan','belum ada keputusan ujian','belum ditentukan stadiumnya','stadium belum diketahui','peringkat belum diketahui',
  'belum menjalani pengobatan','belum memulai pengobatan','belum mendapat rawatan','belum memulakan rawatan',
  'kehilangan beberapa gigi','rahang atas','rahang bawah','sedang mempertimbangkan',
  'diagnóstico recente de','diagnóstico confirmado de','acabei de receber o diagnóstico de','recém-diagnosticada com','recém-diagnosticado com',
  'sem exames ainda','ainda não tenho exames','sem laudo ainda','estadiamento pendente','sem estadiamento','ainda sem estadiamento',
  'ainda não iniciei o tratamento','sem tratamento prévio','ainda sem tratamento','perda de vários dentes','arcada superior','arcada inferior',
].sort((a,b)=>b.length-a.length).map(word)
export function learningScope(input:ReportSubmissionInput){
  return recognize(input,true)
}
function recognize(input:ReportSubmissionInput,allowQualified:boolean):KnowledgeScope|undefined{
  const p=input.basicInfo, idx=languages.indexOf(input.locale as KnowledgeLanguage)
  const q=normal(p.chiefComplaint)
  if(idx<0 || q.length>190 || p.careNeedOther?.trim() || input.parsedFiles.length ||
    input.uploadedFiles.length || currentSymptoms(q) || paediatricRequest(p.dateOfBirth,q) ||
    input.selectedRegions.some(s=>!['north_america','europe','japan_korea','southeast_asia',
      'middle_east','australia_new_zealand'].includes(s)))return
  // A selected topic without narrative is a general enquiry. It supplies
  // neither symptoms nor a diagnosis. Keep it separate from specific goals.
  const form=formOnlyTopic(p.chiefComplaint)
  if(form){
    const selected=selectedTopic(p.visitPurpose,languages[idx])
    if(selected && selected.topic===form)return {...selected,goals:[],selectionOnly:true}
    // A narrower selection under a general umbrella requires its own scope.
    const label=consultationNames.find(row=>row[0]===form)?.[idx]
    if(label && ((p.visitPurpose==='dental' && /种植牙|All-on/i.test(form)) ||
      (p.visitPurpose==='lung_cancer' && /小细胞肺癌/.test(form))))
      return {topic:form,label,language:languages[idx],goals:[],selectionOnly:true}
    return
  }
  if(!q){
    if(p.chiefComplaint?.trim())return
    const selected=selectedTopic(p.visitPurpose,languages[idx])
    if(selected)return {...selected,goals:[],selectionOnly:true}
    return
  }
  for(const {name,label,term,rx} of subjects[idx]){
    const rest=q.replace(rx,' ')
    if(rest===q)continue
    if(paediatricRequest('',name))return
    if((q.length-rest.length) !== term.length-1)return
    const found=new Set<Goal>()
    const order:{at:number;kind:Goal}[]=[]
    let remaining=rest
    if(allowQualified)for(const part of qualifiers)remaining=remaining.replace(part,s=>' '.repeat(s.length))
    const clinical=remaining!==rest
    for(const {rx:part,kind} of tokens){
      remaining=remaining.replace(part,(v:string,at:number)=>{
        if(kind){
          found.add(kind)
          order.push({at,kind})
        }
        // Preserve all offsets while consuming longer expressions first.
        return ' '.repeat(v.length)
      })
      if(!remaining.trim())break
    }
    if(remaining.trim())return
    // "Cost of assessment and treatment options" and "assessment
    // options and cost of treatment" have the same set of words.
    const qualified=found.has('only') || [...found].filter(k=>clinicalGoals.has(k)).length>1
    const focus=qualified ? order.sort((a,b)=>a.at-b.at).map(v=>v.kind) : undefined
    return {topic:name,label,language:languages[idx],goals:[...found].sort(),focus,
      ...(clinical?{qualified:true as const}:{})}
  }
}

// A generic question contains no unreported side, stage, prior care or
// personal findings. Distinguish proposed scenarios from claims about the
// patient. Explicitly qualified cases never pass through this shared route.
const lateral=/(?:[左右](?:眼|耳|侧(?:乳房|乳腺|肺|膝|髋)|膝|髋|肩|手|足|腿|腕|肘|臂)|\b(?:left|right)(?:-hand)? (?:knee|hip|breast|eye|ear|leg|shoulder|arm|wrist|elbow|foot|ankle)|\b(?:lutut|pinggul|mata|telinga|bahu|payudara|kaki|tangan) (?:kanan|kiri)|\b(?:joelho|quadril|olho|ouvido|mama|anca|perna|ombro|braço) (?:direit|esquerd)[ao])/iu
export const receiptClaim=/(?:我(?:们)?(?:手里|手上)?(?:已|已经)(?:有|收到|看到|拿到)|你已(?:经)?(?:提供|上传|发来)|(?:we|I) (?:already have|have received|have reviewed) your|you (?:have |already )?(?:submitted|uploaded)|recebemos (?:os )?seus|kami (?:sudah |telah )?(?:menerima|menyemak)|anda (?:telah|sudah) (?:mengunggah|menghantar))/iu
const inventedHistory=/(?:您|你)(?:已(?:经)?|曾(?:经)?|之前|目前已)(?:确诊|接受|进行|做过|完成|出现|切除|使用|服用|注射|失去|缺失)|(?:您|你)的(?:化验|检查|病理|影像|结果|报告)(?:已|明确)?(?:证实|显示|提示)|\b(?:you (?:have already|previously|have previously|were diagnosed with|underwent)|your (?:test results?|scans?|pathology|biopsy|reports?) (?:show|confirm|indicate)|anda (?:telah|sudah|pernah) (?:menjalani|kehilangan|didiagnosis|menerima)|voc[eê] (?:já |anteriormente )?(?:perdeu|fez|recebeu|foi diagnosticad[oa]|passou por))\b/iu
export function unsupportedCaseClaim(scope:KnowledgeScope,value:unknown){
  const text=typeof value==='string' ? value : JSON.stringify(value) || ''
  if(!lateral.test(scope.label) && lateral.test(text))return true
  return text.split(/["。！？.!?\n]/).some(sentence=>{
    const i=sentence.search(receiptClaim.test(sentence) ? receiptClaim : inventedHistory)
    return i>=0 && !/(?:如果|若|如|假如|一旦|是否|\b(?:if|whether|unless|bila|jika|sekiranya|apabila|caso|se)\b)[^，,]{0,38}$/iu.test(sentence.slice(0,i))
  })
}

export const generalQuestionRule='来华就医咨询按实际提问回答，保留每种选择的适用前提。不可替患者添加左右侧、既往治疗、诊断、症状、数量、分期、检查结论或声称看过未提供的材料。预算中的单次、单侧、数量只作为明确的计费单位。'
