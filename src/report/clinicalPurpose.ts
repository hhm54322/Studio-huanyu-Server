import type { Budget, PatientLanguage } from './patientContext.js'
import { copiedDraft, forcesTests, quotedTime } from './guideReview.js'

// Take only a complete clinical thought from the writer's answer. The reason
// an option needs assessment must stay with it. An unsafe sentence about
// booking, uploading or prices need not discard the rest of the answer.
const visit = /赴华|来华|来中国|到中国|在中国|中国可|到院|专科|门诊|就诊|初诊|面诊|会诊|第二意见|China|(?:first|the|this|your) (?:specialist |outpatient |clinic )?(?:visit|appointment)\b|consult|outpatient|second opinion|Tiongkok|penilaian|pendapat|lawatan|avaliação|opinião/i
const decision = /是否|能否|确认|比较|适应|适合|查明|分期|分型|评估|判断|复核|确定|查清|明确|选择|决定|区别|鉴别|what|whether|eligib|clarif|compar|assess|review|decid|suitab|determin|check|revis|discut|definir|avalia|verificar|memastikan|menilai|menentukan|membanding|semakan|mengenal pasti|menyemak|periksa/i
const salesOrClaim = /病人多|均有可接诊|较多|^你已|你还没|^你来华|带齐|正式报价|\b(?:can confirm|can cure|budget scenario|planning scenario)\b|核价|便宜|先进|成熟|高水平|优势是|限制是|快速|很快|最快|保证|承诺|锁定|指定医院|可完成|一次完成|国家排名|中心排名|直通|预约成功|自费情景|只要|会为你安排|你的分期是|你已(?:经)?确诊|出院|立即|急诊|不宜来华|不能来华|不建议来华|必须|only after|can (?:travel|come) to China for (?:a |an )?(?:surgery|single|treatment)|guarantee|faster|quick access|confirmed diagnosis|definitely|immediately|same[- ]day|will (?:confirm|provide|perform)|unggul|keunggulan|dijamin|segera|layak menjalani|pasti sembuh|garanti|vantagem|acesso rápido/i
const internal = /(?:说明|情况|结论|可行性)?评分|[0-9]分|分数|均分|rank|score|pontuação|skor|费用仅供|基准|口径|情景|占位|[¥$￥€%％]|https?:|[\w.-]+@[\w.-]+|[0-9]{6,}|\b(?:model|llm|ai|estimate only)\b/i
const dependent = /^(?:且|因为|限制|但|然而|如果|除非|前提|同时|即使|也|若|再|否则|尚未|还需|另需|不应|不足|你的问题|主要限制|unless|but |however|only |if |yet |also |although|because|while |nor |dan |tapi |namun |tetapi |jika |se |porém |mas |caso )|(?:，|、|,|如果|就可|包括|;|[：:])$/iu
const priority = /来华|到院|门诊|对比|比较|判断|决定|确认|能否|是否|复核|取舍|in China|outpatient|second opinion|whether|if |compare|clarify|consulta|avaliar|pendapat|menilai|Tiongkok/i

function readable(text:string,lang:PatientLanguage) {
  let line=text.trim().replace(/\.$/,'').replace(/^(?:[（(]?\d[）)、.]|阿宁[：:])\s*/,'')
  if(lang==='zh') {
    line=line.replace(/^值得(?:先做)?进一步(?:来华)?评估[：:，]\s*/, '')
      .replace(/^来中国可以先做门诊评估，把/,'来中国初诊时可以请医生把')
      .replace(/^来中国先把(.{1,22})的原因查清楚，医生会结合(.+)判断$/,'来华初诊可以先查找$1的原因，医生可结合$2判断')
      .replace(/^来中国能先把分期查清楚/,'来华初诊时可以请医生评估分期')
      .replace(/，以及大致费用方向$/,'，并了解费用差异')
      .replace(/把调强放疗计划做规范/,'讨论调强放疗计划')
      .replace(/在资料齐全后比较/,'结合检查结果比较')
      .replace(/，这正是第二诊疗意见能发挥价值的部分$/,'')
      .replace(/^中国可提供(.+)，有利于形成第二诊疗意见$/,'在中国寻求第二意见时，可以咨询$1的安排')
      .replace(/^但应先完成([病理分期与复核确认]{2,22})，再讨论(.+)$/,'来华初诊可以先和医生讨论$1，再看$2各自的适用条件')
      .replace(/^但先把目标定为“(?:确认)?(能否.{2,26})”，而不是直接定疗程$/,'来华初诊可以先请医生判断$1')
      .replace(/^来华(?:最适合|适合|可以|可)先做(?=病理会诊|影像复核|病理复核|第二意见|专科评估)/,'来华后可请医生先做')
      .replace(/^(?:来华|赴华)的?核心(?:目标|价值)是/,'来华就诊可以请医生')
      .replace(/^来华可解决的是带齐资料做/,'来华初诊时可以咨询')
      .replace(/^(?:你希望就|你希望来华就)([^，；]{3,28})寻求第二诊疗意见，(?:国内|中国)[^，；]{0,14}专科可提供/,'来中国咨询$1时，可以和医生讨论')
      .replace(/，路径较清晰$/,'')
      .replace(/^来华可解决的是/,'在中国就诊可以讨论')
      .replace(/^中国可解决的是/,'来华就诊可以讨论')
      .replace(/^中国可评估/,'来华就诊可以评估')
      .replace(/，这比直接锁定[^。；]+$/,'')
      .replace(/在资料齐全后评估/,'由医生结合检查结果评估')
      .replace(/费用与停留。?$/,'费用和停留时间')
      .replace(/你现在就能约一个门诊/,'现在就可以咨询门诊安排')
      .replace(/^医生到院会/,'到院后，医生可以')
      .replace(/到院后医生会先复核/,'到院后可以请医生先复核')
      .replace(/原因方向/g,'可能的原因')
      .replace(/^你(?:已自述|自述|已)[^，；]{1,32}，(?:优势是可在中国完成|赴华优势是可|国内可先|赴华可完成)/,'来华初诊可以请医生评估是否需要')
      .replace(/^你(?:在寻求|的诉求是)第二诊疗意见，国内可先/,'来华寻求第二意见时，可以先请医生')
      .replace(/在同一团队完成/,'了解能否在同一团队完成')
      .replace(/并衔接调强放疗/,'，再讨论调强放疗是否适用')
      .replace(/复核病理与完成分期/,'复核病理并评估分期')
      .replace(/专业评估会确认/,'专业评估可以讨论')
      .replace(/，这是当前最可落实的(?:部分|目标)$/,'')
      .replace(/^来华可完成/,'来华后可以请医生评估是否需要')
      .replace(/费用路径/g,'相关费用')
    // A bare introductory clause about the patient's background can contain
    // identifying details. Keep only the self-contained purpose that follows.
    const opportunity=line.match(/^你[^，。；]{2,45}，((?:来华|赴华)(?:最适合|适合|可以|可|的?核心目标是|的?核心价值是).+)$/)
    if(opportunity)return readable(opportunity[1],lang)
    line=line.replace(/来华后可请医生先做/g,'来华后可请医生安排')
    if(/^\s*(?:你自述|你今年|这位患者|你是\d|这名|你已上传|你已带|你提供的.+显示)/.test(line))return ''
  }
  if(lang==='en') {
    line=line.replace(/^(?:worth (?:a )?further (?:assessment|evaluation):\s*|hi,\s*)/i,'')
      .replace(/^worth further (?:assessment|evaluation) if you want (an? )/i,'A consultation in China can help you discuss $1')
      .replace(/ and a possible same-course outpatient intervention in China$/i,' and whether an outpatient procedure might be appropriate')
      .replace(/^worth further (?:assessment|evaluation) if you want to /i,'A consultation in China can help you ')
      .replace(/^China can confirm (?:the )?main cause of ([^,]+), review (.+?), and set (.+)$/i,'At a visit in China, you can discuss possible causes of $1, review $2 and ask about $3')
      .replace(/abnormal indicators/i,'abnormal test results')
      .replace(/^China can provide /,'A visit to China could include ')
      .replace(/, but your uploaded records are not available.*$/i,'')
      .replace(/([a-z]+) review and ([A-Z]{2,8}) capability$/,'a $1 review to discuss whether $2 is an option')
      .replace(/, with [^,;.]{1,120} widely available [^,;.]*$/i,'')
  }
  if(lang==='id')line=line.replace(/^Layak lanjut penilaian awal:\s*/i,'')
    .replace(/^Layak lanjut penilaian kedua untuk /i,'Pendapat kedua di Tiongkok dapat membantu ')
    .replace(/membantu konfirmasi /i,'membantu memastikan ')
    .replace(/membantu evaluasi /i,'membantu menilai ')
  if(lang==='ms')line=line.replace(/^Awab,\s*/i,'').replace(/^Worth dinilai lanjut kerana China boleh beri /i,'Di China, anda boleh mendapatkan ')
  return line.replace(/^\p{Ll}/u,c=>c.toLocaleUpperCase(lang))
}

const emergency=/紧急|立即就医|急诊|emergency|emergência|kecemasan|gawat darurat|emergent care/i
const safetyIf=/^(?:若(?:有|出现|发生)|如(?:有|出现|发生)|如果|if |se |caso |jika |sekiranya |bila )/i

// A conditional warning for future symptoms must not be lost when another
// sentence needs to change. Current emergencies already take the triage path.
export function safetyAdvice(source:string,lang:PatientLanguage) {
  const line=source?.split(/[\n。；;]+|(?<=[.!?])\s+/u).map(s=>s.trim()
    .replace(/^.*，(急性[^，；。]{2,36}需先当地急诊)$/,'若出现$1')
    .replace(/^(acute [^;]{1,98}) need local emergency care first\.?$/i,'If you develop $1, seek local emergency care first')
    .replace(/^if you /,'If you ')
    .replace(/^jika /,'Jika ')
    .replace(/^se /,'Se ')
    .replace(/mimis berterusan/gi,'hidung berdarah berterusan')
    .replace(/nyeri dada, sesak nafas atau gejala cemas/i,'sakit dada, sesak nafas atau tanda kecemasan lain')
    .replace(/(?:sila|cari) kecemasan tempatan (?:dahulu|dulu)/i,'dapatkan rawatan kecemasan di tempat anda dengan segera')
    .replace(/ketoasis/i,'ketoasidosis')
  ).find(s=>
    safetyIf.test(s) && emergency.test(s) && !internal.test(s) && !copiedDraft.test(s) &&
    !/升级|预约|费用|一定能|肯定|航班|安排手术|quote|consultation fee|flight|book |appoint|upgrade|pagamento|preço|bayaran|biaya/i.test(s) &&
    /(?:就近|当地|立即|先|直接).{0,14}(?:急诊|就医)|(?:seek|go to|call|attend|procure|dirija|pergi|cari|dapatkan|periksa|segera|hubungi|use local|tangani).{0,72}(?:emergency|emergência|kecemasan|gawat darurat)/i.test(s))
  if(!line)return ''
  return /[。.!?]$/.test(line)?line:line+(lang==='zh'?'。':'.')
}

// A sentence picked out of the middle of a paragraph has to work on its
// own. References inside a complete paragraph are fine. A detached subject
// is grounds to pick a different explanation, not to reject the report.
export function needsAntecedent(text:string,lang:PatientLanguage){
  if(!text||lang!=='zh'&&lang!=='en')return false
  const first=text.trim().split(/[。！？\n]|[.!?](?=\s|$)/u,1)[0]
  const ref=lang==='zh'
    ? /^(?:这些|那些|上述|以上|两者|前者|后者|它们|他们|该项)(?:能否|是否|可|都|需要|有|会|适合)|(?:核对|查看|复核|比较|提交|上传|带上|看看)(?:一下)?(?:它们|两者|上述内容|这些)(?=[，。；、\s]|$)/u.exec(first)
    : /^(?:they (?:can|may|will|could|would|should)|these (?:can|may|will|should|are)|those (?:can|may|will|should|are)|the (?:former|latter))\b|\b(?:review|read|interpret|assess|check|compare|use|accept|send|share|upload|bring|discuss|consider|examine|submit|evaluate)(?:ing|s)?\s+(?:them|it|these|those)\b(?!\s+(?:records?|reports?|images?|scans?|findings|tests?|results|choices|options|symptoms?|questions?|documents?|steps?|medicines?|treatments?))/iu.exec(first)
  if(!ref)return false
  const earlier=first.slice(0,ref.index)
  return lang==='zh'?!/病历|报告|资料|影像|方案|检查|结果|意见|建议|选择|手术|治疗/u.test(earlier):
    !/\b(?:medical history|records?|reports?|documents?|files?|imaging|MRI|CT|biops(?:y|ies)|images?|scans?|slides?|findings|tests?|results?|treatments?|procedures?|recommendations?|opinions?|options?|symptoms?|choices|questions?|medicines?|plans?)\b/iu.test(earlier)
}

// A complete explanation about the actual billed service can answer the
// patient's main question without repeating a destination or appointment.
function explainsCost(line:string,b:Budget,lang:PatientLanguage){
  if(lang!=='zh'&&lang!=='en')return false
  if(!/(?:费用|价格|预算|花费).{0,10}(?:取决于|主要看|受.{1,28}影响)|\b(?:costs?|fees?|price|budget)\b[^.?!]{0,84}\b(?:depends? (?:mainly |largely )?on|var(?:y|ies) (?:with|by|depending on)|is affected by)\b/i.test(line))return false
  const named=[b.standard,...(b.medical??[]).map(r=>r.item)].join(' ').toLowerCase()
  const terms=lang==='zh'?line.match(/\p{Script=Han}{3,}/gu)?.flatMap(s=>Array.from({length:s.length-2},(_,i)=>s.slice(i,i+3)))
    : line.toLowerCase().match(/\b[a-z]{5,}\b/g)
  return terms?.some(word=>named.includes(word)&&!/^(?:成本会|手术费|费用主|自费预|治疗费|费用取|治疗的|单项费|价格主|depends|usually|first|single|budget|price|costs|visit|estimate|consultation|review|procedure|course|surgery|treatment|tests|standard|prior|hospital|medical|total|including|additional|before|after|about|whether|which|patient|during|includes|final|other|based|charge|charges|service|services)$/.test(word))
}

export function recoverPurpose(b:Budget,lang:PatientLanguage,unsafe:(s:string)=>boolean) {
  const zh=lang==='zh'
  const source=b.message||''
  if(!source)return
  const segments=source.split(/[\n。；;]+|(?<=[.!?])\s+/u)
  if(segments.some(line=>emergency.test(line) && !safetyIf.test(line.trim()) &&
    !/排除需急诊|需先当地急诊|need local emergency care first/i.test(line)))return
  const lines=segments.filter(line=>!emergency.test(line)).map(line=>readable(line,lang)).filter(s=>
    s.length>=(zh?16:48) && s.length<(zh?124:278) &&
    !dependent.test(s)&&!needsAntecedent(s,lang)&&!salesOrClaim.test(s)&&!internal.test(s)&&!quotedTime.test(s)&&
    !forcesTests(s)&&!copiedDraft.test(s)&&!unsafe(s)&&
    ((visit.test(s)&&decision.test(s))||explainsCost(s,b,lang)) &&
    !/经验(?:较|最)?集中|最合适|更快|快速|当天(?:完成|安排)|一次就诊即可|有望治愈|widely available|without waiting|prompt access|short waiting/i.test(s)&&
    !/初诊可确认能否接诊|先了解能否做|可行性(?:暂评|评估|分数)|能否接诊并获取|会做|你带来的|可借来华完成|可在.{1,20}完成|英文书面|指定|一趟|^值得|[/:：]\s*\d{2,3}\b|de viabilidade|^(?:Ainda|Vier)\b|(?:only|one|a single) (?:stay|trip)|will need to|should plan|anda layak|dan rawatan|clinically cleared|same[- ]course|快速/i.test(s)&&
    !/^\b(?:Worth|Layak|Feasible|You asked)\b|(?:请先|先补|[，,]再$)|(?:^[\S ]{0,10}[:：])|^.{0,30}岁|(?:没有|尚无|未见|未提供).{1,25}无法/.test(s))
  const best=lines.find(s=>priority.test(s))??lines[0]
  if(!best)return
  return /[。？！.!?]$/.test(best)?best:best+(zh?'。':'.')
}
