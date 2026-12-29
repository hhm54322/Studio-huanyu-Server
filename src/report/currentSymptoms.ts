// Screening the patient's present complaint is separate from choosing a
// specialty. A keyword in a file name, past diagnosis or list of possible
// complications is not a symptom the patient says they have now.
export type SafetyReason = 'airway'|'stroke'|'chest'|'breathing'|'spine'|'bleeding'|'consciousness'|
  'seizure'|'chemotherapy'|'diabetes'|'vision'|'oralFever'|'oralInfection'|'oralPain'|'urgentReview'|'emergency'|'headache'

const normalize=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’‘]/g,"'").replace(/\u00a0/g,' ')
const vague=/^(?:如果|若是?|万一|假如|请问如果|可能的并发症|出现(?:哪些|什么)|担心(?:出现|会有)|需要警惕|注意观察|预防|风险提示|如何避免|医生(?:说|提醒)(?:如果|若)|(?:what (?:happens |to do )?)?if\b|what (?:are|is) the (?:warning )?signs?|could (?:this|it) cause|risks? (?:of|include)|how (?:can|do) i prevent|(?:e )?se (?:eu |tiver|acontecer|apresentar)|jika\b|apabila\b|kalau\b)/i
const denied=/(?:没(?:有|出现|感觉到|发现|发|感到|伴|见)?(?!法)|并无|否认(?:有)?|未出现|未发现|无(?!法|力|意识|反应|尿)|不伴(?:有)?|并非|并没有|不存在|未伴|不再有|排除了|未见|从未|已无|未曾|未发生|无需担心|\b(?:without|den(?:y|ies|ied)|negative for|free of|absence of|no(?! longer breathing| (?:dente|peito|corpo|braco|ombro|lado|rosto|maxilar|olho|abdome|pescoco|hospital|joelho|estomago|momento|tratamento)\b)|no longer|never|do(?:es)? not have|not having|not experiencing|don'?t have|doesn'?t have|have not had|sem|nego|nega|nao (?:tenho|tem|ha|apresent[oa]|sinto|tive|estou com|senti)|(?:tidak|tak) (?:ada|mengalami|pernah|merasa|rasa|alami)|tiada|tanpa|bukan)\b)/i
const past=/(?:已(?:经)?(?:完全)?(?:缓解|康复|消失|退烧|退热|解除|痊愈|恢复|治愈)|既往曾|曾(?:经)?有|几年前|已不再|既往(?:史)?|去年|多年前|(?:\d+|[一二三四五六七八九十半几数]+)个?(?:年|月)前|(?:风险|并发症)(?:包括|有|是)|若出现|如果(?:出现|有)|避免出现|发生率|例如|可能出现|例如出现|术后会|会(?:导致|出现|引发)|(?:患者|术后)(?:是否)?会有|(?:会不会|是否会|可能会)(?:出现|发生|引发|导致)|\b(?:history of|previously treated|used to have|a year ago|a month ago|possible (?:symptoms|side effects)|could cause|is there a risk|last year|(?:months?|years?) ago|resolved|has now stopped|asymptomatic|risk of|in case of|if (?:i|he|she|they|we|you) (?:get|develop|have)|antecedentes de|historico de|ano passado|ha \d+ anos|ja passou|sem sintomas|riwayat|sejarah|tahun lalu|tahun lepas|sudah sembuh|sudah reda|telah pulih|sudah hilang|dah sembuh|pernah mengalami|ja melhorou)\b)/i
const active=/(但是?|不过|而现在|目前(?:却|又)?|当前|又出现|现(?:在)?(?:又|却|有|出现)|开始出现|仍有|同时有|[，,]\s*(?:我?(?:现在|突然|突发|有|出现|仍|开始)|伴有|I (?:have|feel|am)\b|tenho\b|saya\b)|\b(?:but|yet|however|now|currently|mas|agora|porem|atualmente|tapi|tetapi|namun|sekarang)\b)/gi
const negEnd=/^\s*(?:阴性|已(?:经)?(?:消失|缓解|退|好转|恢复)|已无|排除|不明显|[（(][-−][）)]|(?:is |has )?(?:absent|resolved|ruled out|gone|denied)\b)/
const clauses=(s:string,includeTransient=false)=>normalize(s).split(/[。！？!?\n;；]+|[.](?=\s|$)/).flatMap(sentence=>{
  if(vague.test(sentence.trim()))return []
  const parts=sentence.split(active)
  const chunks=[parts[0]]
  for(let j=1;j+1<parts.length;j+=2)chunks.push(parts[j]+parts[j+1])
  return chunks.map(p=>p.trim()).filter(c=>c&&!vague.test(c)&&
    !past.test(includeTransient?c.replace(/已(?:经)?(?:完全)?(?:缓解|消失|恢复)|\b(?:resolved|sudah reda|telah pulih|ja melhorou)\b/g,''):c))
})
const oral=/牙痛|牙疼|牙齿|牙根|牙龈|牙床|面颊|口腔|拔牙|智齿|牙周|牙髓|种植牙|牙科|tooth|teeth|dental|dentist|gums?\b|wisdom tooth|\bdentes?\b|gengiva|odont|gigi|gusi/i
const pain=/牙(?:齿|根|龈|周)?(?:剧烈|很|特别)?(?:痛|疼)|痛牙|牙髓炎|牙龈肿痛|牙疼明显|牙齿.{0,6}疼痛|tooth[ -]?ache|(?:dental|gum|tooth|teeth) pain|tooth hurts|pain (?:in|around) (?:my |the )?(?:tooth|teeth|gums?)|dor (?:de|no|na|nos) (?:dente|gengiva)|(?:sakit|nyeri) (?:gigi|gusi)|(?:gigi|gusi).{0,8}(?:sakit|nyeri)/i
const fever=/发(?:高)?热|发(?:高)?烧|高热|高烧|\b(?:fever|high temperature|febre|demam)\b/i
const chemo=/正在化疗|化疗(?:后|中|期间)|接受化疗|中性粒细胞(?:减少|缺乏)|neutropen|chemotherapy|chemo\b|quimioterapia|kemoterapi/i
const dentalAlarm=/张口受限|张不开嘴|口底肿|脸(?:部)?肿|面(?:部|颊)肿|牙龈(?:红)?肿|牙脓肿|牙根脓肿|流脓|dental abscess|swollen (?:jaw|face|cheek|gums?)|(?:jaw|face|cheek|gum) swelling|(?:facial|dental|tooth) swelling|(?:abscesso|abcesso) dent|(?:rosto|gengiva) inchad|(?:pipi|gusi|rahang|wajah|muka) bengkak|abses gigi/i
const nerve=/大小便(?:障碍|失禁)|(?:会阴|鞍区|肛周)(?:部)?麻木|双腿(?:突然|进行性)(?:无力|麻木)|突然尿潴留|saddle (?:anesthesia|anaesthesia|numbness)|(?:loss?|lost|losing) (?:of )?(?:bladder|bowel)(?: or bowel)? control|numbness (?:around|in) (?:my |the )?(?:genitals|groin|perineum)|perda (?:de |do )?controle (?:da bexiga|intestinal|urinario)|(?:hilang|kehilangan) kawalan (?:kencing|pundi kencing)|kehilangan kontrol (?:kandung kemih|buang air)/i

export function currentSymptoms(complaint:string, speciality=''):SafetyReason|undefined {
  if(!complaint?.trim())return
  const parts=clauses(complaint)
  // Negation applies to a list but not across a new positive assertion.
  const mentions=(pattern:RegExp,transient=false)=>(transient?clauses(complaint,true):parts).some(c=>{
    for(const m of c.matchAll(new RegExp(pattern.source,'gi'))){
      const before=c.slice(0,m.index)
      const after=c.slice((m.index||0)+m[0].length)
      if(denied.test(before)||/^(?:demam|sakit|nyeri)\b/.test(m[0]) && /\b(?:tidak|tak)\s*$/.test(before))continue
      if(negEnd.test(after)&&!(transient&&/^(?:已(?:经)?(?:恢复|消失|缓解)|\s*(?:has |is )?resolved)/.test(after)))continue
      if(/^(?:没有|未见|不存在|的(?:风险|可能性|并发症|发生率)|怎么办才好.*预防|史(?!且)| (?:risk|prevention)\b)/.test(after))continue
      return true
    }
    return false
  })
  if(mentions(/无法呼吸|呼吸不了|不能呼吸|喘不过气|呼吸(?:极度|非常|十分|严重)困难|严重(?:的)?呼吸困难|喉咙(?:肿|发紧)|喉头水肿|舌头(?:突然)?肿|吞不下口水|嘴唇发(?:紫|绀)|can(?:not| not|'t) breathe|severe (?:difficulty breathing|shortness of breath)|struggl(?:e|ing) to breathe|gasping|throat (?:is )?(?:closing|swollen)|swollen (?:tongue|throat)|blue lips|nao consigo respirar|garganta fechando|(?:tidak (?:bisa|boleh|dapat)|tak boleh) bernafas|(?:tidak bisa|sulit sekali) bernapas|tercungap-cungap/))return 'airway'
  if(mentions(/(?:突然|突发|新发|刚出现).{0,9}(?:偏瘫|口角歪斜|说话不清|言语不清|口齿不清|无法说话|一侧.{0,4}(?:无力|麻木)|偏侧无力|一边脸歪)|嘴歪眼斜|口角歪斜|面部歪斜|突发偏瘫|fac(?:e|ial) (?:is )?droop|slurred speech|sudden.{0,24}(?:one.sided weakness|weakness on one side|arm weakness|speech difficulty)|boca torta|fala arrastada|fraqueza subita (?:em|de) um lado|(?:wajah|muka) (?:mencong|senget)|bicara pelo|pertuturan tidak jelas|(?:tiba.tiba|mendadak).{0,20}lemah (?:sebelah|satu sisi)/,true))return 'stroke'
  if(mentions(/(?:突然|突发|爆炸样|雷击样).{0,6}(?:剧烈头痛|头剧痛|头疼得厉害|剧烈头疼)|sudden(?:ly)?.{0,20}(?:very |extremely )?(?:severe|painful) headache|thunderclap headache|dor de cabeca (?:subita.{0,8}(?:intensa|forte)|(?:intensa|forte).{0,8}subita)|sakit kepala (?:mendadak|tiba.tiba).{0,14}(?:hebat|teruk)/))return 'headache'
  if(mentions(/胸(?:口|部)?(?:剧烈|持续|突然)?(?:疼|痛)|心前区痛|胸口压榨|chest (?:pain|pressure|tightness)|pain in (?:my |the )?chest|dor (?:forte )?no peito|(?:nyeri|sakit|tekanan)(?: di| pada)? dada/))return 'chest'
  if(mentions(/昏迷|(?:失去|丧失)意识|意识(?:不清|障碍|丧失|模糊)|突然意识混乱|叫不醒|晕厥|晕倒|unconscious|cannot (?:be )?w(?:a|o)ke|passed out|faint(?:ed|ing)|sudden confusion|desmai(?:o|ei|ou)|inconsciente|confusao subita|pengsan|pingsan|tidak sedar|tidak sadar/))return 'consciousness'
  if(mentions(/抽搐|癫痫发作|having (?:a )?seizure|first seizure|seizure.{0,10}(?:now|ongoing)|convuls(?:ao|oes|ions?)|kejang(?:-kejang)?|sawan/))return 'seizure'
  if(mentions(/呼吸困难|难以呼吸|呼吸费力|气喘加重|呼吸急促|呼吸不畅|(?:trouble|difficulty|difficulties|hard time) breathing|hard to breathe|difficulty in breathing|short(?:ness)? of breath|breathless|dificuldade (?:em|para|de) respirar|falta de ar|sesak (?:nafas|napas)|(?:sukar|sulit|susah) berna[pf]as/))return 'breathing'
  if(mentions(/大出血|吐血|呕血|咯血|咳血|出血不止|血流不止|vomit(?:ing)? blood|cough(?:ing)? up blood|(?:heavy|uncontrolled|severe) bleeding|vomit(?:o|ando) (?:com |de )?sangue|tosse com sangue|hemorragia intensa|(?:muntah|batuk) darah|p[ae]ndarahan (?:hebat|teruk|banyak)/))return 'bleeding'
  if(mentions(nerve))return 'spine'
  if(mentions(/突然(?:失明|看不见|视力丧失)|视力突然(?:丧失|消失)|突发眼痛|sudden (?:loss of vision|vision loss|blindness)|suddenly (?:cannot|can't) see|perda subita (?:da |de )?visao|(?:penglihatan|pandangan) (?:tiba.tiba |mendadak )?hilang|(?:buta|tidak dapat melihat) (?:mendadak|tiba.tiba)/))return 'vision'
  if(mentions(fever)&&mentions(chemo))return 'chemotherapy'
  if(mentions(/酮症酸中毒|严重低血糖|血酮.{0,4}(?:过高|显著升高)|ketoacidosis|severe hypo(?:glyc[a]?emia)?\b|cetoacidose|hipoglicemia grave|ketoasidosis|hipoglikemia (?:berat|teruk)/))return 'diabetes'
  const dental=mentions(pain)||mentions(oral)||speciality==='dental'
  if(dental&&mentions(/(?:眼周|颈部|脖子|眼睛周围).{0,4}肿|吞咽困难|不能吞咽|(?:trouble|difficulty) swallowing|(?:neck|eye) swelling|dificuldade (?:em|para|de) engolir|(?:sulit|sukar|susah) menelan/))return 'airway'
  if(dental&&mentions(fever)&&mentions(pain))return 'oralFever'
  if(dental&&mentions(dentalAlarm))return 'oralInfection'
  if(dental&&(mentions(pain)&&mentions(/剧痛|痛得|疼得|难忍|明显|厉害|严重|睡不着|severe|unbearable|intens[ao]|insuportavel|parah|teruk|sangat/)))return 'oralPain'
  if(mentions(/肌力(?:快速|突然|进行性)下降|剧痛|持续呕吐|无法进食进水|黄疸加重|心悸加重|持续高烧|高热不退|持续高热|严重脱水|persistent vomiting|cannot keep fluids down|worsening jaundice|vomitos persistentes|ictericia (?:pior|agrav)|muntah (?:terus|berterusan)|penyakit kuning semakin/))return 'urgentReview'
  return undefined
}
