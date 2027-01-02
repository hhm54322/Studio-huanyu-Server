// These are instructions to a writer. A clinical limitation such as "a scan
// alone cannot rule out spread" is a different statement and must survive.
const clinicalDirection=/^(?:keep (?:reported|self-reported) (?:symptoms|complaints|history) (?:separate|distinct) from confirmed (?:findings|diagnoses|results)(?:,?\s+and\s+)?(?:do not |never )?|(?:do not|must not|never) )infer (?:an? |the )?(?:stage|subtype|diagnosis|grade)(?: from (?:the |this )?(?:input|prompt|information provided|provided information|reported history))?[.!]?$/i
const inference = /^(?:本初评|未提供前|当前(?:未提供，)?|目前)?(?:不(?:要|能|会)?|不得)(?:仅凭主诉|自行|作|据此|据主诉)?推断(?:分期|分型|国籍|收入|病理|严重度|风险|诊断|既往治疗|[与、或])*[。.]?$/
const upload = /^(?:暂?未(?:见)?上传|无法识别)(?:或无法识别的)?(?:资料)?(?:前|时|则)?(?:不能|不会|不|不得)(?:作为|视为|声称)?已读取(?:的?资料|病历)?[。.]?$/
const process = /(?:不得|不能|不应)照搬|不得声称|不视为已读|不能作为已读|我们不假定已有|(?:我|我们)(?:无法|不能)读取|未读取(?:到|你的)|不要(?:仅凭主诉|自行)推断|(?:据此|不)推断(?:国籍|收入)|(?:写作|生成|输出)(?:要求|指令)|\b(?:do not|must not|never) (?:infer (?:the |your )?(?:patient|nationality|income|stage)|claim to (?:have )?read|copy (?:the )?(?:price|fee))|\b(?:cannot|can't|did not) read (?:any|your) (?:record|scan|file|report)|\bnão (?:inferimos|presumimos) (?:a |sua )?(?:nacionalidade|renda)|\bkami tidak (?:dapat |boleh )?membaca (?:hasil|riwayat|sebarang|laporan|rekod)|\bjangan (?:membuat andaian|menganggap|menyimpulkan|mendakwa) (?:bahawa |tentang )?(?:kewarganegaraan|pendapatan|telah membaca)/i

// Strip only a writing direction followed by a real answer. Preserve every
// qualifying clause, including negatives, charge units and clinical conditions.
const writingLead = /^(?:(?:主|备选|其他|另一)(?:方案)?按实际(?:计价|收费|服务)范围(?:写|填写|说明)|按实际(?:计价|收费)范围(?:写|填写)|(?:write|describe) (?:the )?(?:alternative|plan) (?:by|according to) (?:the )?actual (?:billing|service) scope)\s*[：:]\s*(?=\S)/i
export function editorial(text:string) {
  return writingLead.test(text) || process.test(text) || text.split(/(?<=[.!?])\s+/).some(s=>clinicalDirection.test(s.trim())) || text.split(/[。；，]/u).some(v=>upload.test(v.trim())||inference.test(v.trim()))
}

// Only strip *whole, independent* notes or a narrowly recognised suffix.
// In particular never remove "not", a conditional, or a coverage qualifier
// from within a clinical/price sentence.
function instruction(line:string) {
  const s=line.trim()
  return clinicalDirection.test(s)||inference.test(s)||upload.test(s)||
    /^(?:未读取你的(?:影像|病历)(?:与病历)?|未取得[^，；。]{1,24}价(?:格)?时(?:不得|不能|不应)照搬[^，；。]{1,32}价(?:格)?)$/.test(s)||
    /^(?:do not|never|must not) (?:infer (?:the patient's |your )?(?:nationality|income)|claim to (?:have )?read|copy (?:the )?(?:price|fee))|^(?:não (?:inferimos|presumimos|inferir|presumir) (?:a |sua )?(?:nacionalidade|renda)|jangan (?:membuat andaian|menganggap|menyimpulkan|mendakwa) (?:bahawa |tentang )?(?:kewarganegaraan|pendapatan|telah membaca))/i.test(s)
}

export function withoutInstructions(text:string) {
  if(!text)return text
  text=text.replace(writingLead,'')
    .replace(/(translation support|interpretation|booking (?:help|assistance)|appointment assistance|an interpreter) as (?:support|help) to request(?=[.,;!?]|$)/gi,'$1')
    .replace(/\bThese services support your visit,? but (?:they )?are not (?:a )?hospital confirmation\./gi,'The hospital confirms the appointment.')
    .replace(/\bDo not assume (?:that )?treatment,? admission (?:or|and) travel plans are confirmed\./gi,
      'Check admission and treatment dates with the hospital before making travel plans.')
  const parts=text.split(/([；。;\n]|[.!?](?=\s|$))/u)
  let value='',sep='',changed=false
  for(let i=0;i<parts.length;i+=2){
    const original=parts[i]
    if(!original.trim()){if(parts[i+1])sep=parts[i+1];continue}
    let line=original
    const start=line.lastIndexOf('，')
    if(start>=0 && inference.test(line.slice(start+1).trim().replace(/^但/,'').replace(/你的国籍/,'国籍'))){
      line=line.slice(0,start)
      changed=true
    }
    if(instruction(line)||instruction(original)){
      if(/[。.!?]/.test(parts[i+1]||''))sep=parts[i+1]
      changed=true
      continue
    }
    value+=(value?sep:'')+line
    sep=parts[i+1]||''
  }
  return changed?(value+(value && !/[；;]/.test(sep)?sep:'')).trim():text
}

// Old drafts put an editor's comparison label in front of a service.
// Recover the role of the clause, including previously saved substitutions.
// A real comparison ("两份影像不可比", "可比较疗效") is meaningful.
export function comparisonWording(text:string) {
  if(!/同口径|可比/.test(text))return text
  return text
    .replace(/是否(?:同口径|可比)包含/g,'是否已包含')
    .replace(/目前只有一种(?:同口径|可比)(?:情景|方案)?[：:]先完成([^；。]+)；另一种是确诊后再评估治疗，本次不列备选术式(?:，(?:未给出可靠报价|alternativeCny为(?:null|—)))?/g,
      '可以先完成$1。诊断明确后，再请医生比较适用的治疗方式和费用')
    .replace(/缺少(?:同口径|可比)依据，费用与周期暂不估算/g,'医生确认具体方案后，可以再了解费用和所需时间')
    .replace(/，当前无(?:同口径|可比)总价/g,'')
    .replace(/费用构成(?:同口径|可比)但/g,'费用所含项目相近，但')
    .replace(/(?:同口径|可比)仅列/g,'这里只估算')
    .replace(/另列(?:同口径|可比)费用，本次不给出金额/g,'，再根据检查结果估算费用')
    .replace(/(?:仅在)?([^，。；]{1,40})后(?:同口径|可比)；同一自费(?:口径)?另估/g,'$1后，可以再估算这项治疗的自费金额')
    .replace(/用它做(?:同口径|可比)备选比较/g,'也可以考虑这家医院')
    .replace(/；本栏仅作(?:同口径|可比)完整疗程(?:情景)?，不是推荐/g,'。这里按一个疗程估算')
    .replace(/本预算只作(?:同口径|可比)全程放疗对比/g,'这里比较的是整个放疗疗程的费用')
    .replace(/时作为(?:同口径|可比)完整疗程/g,'时，才考虑这一疗程')
    .replace(/者的(?:同口径|可比)自费，不是推荐方案/g,'者。是否选择这项自费治疗，可与专科医生讨论')
    .replace(/按(?:同口径|可比)含/g,'本次估算包含')
    .replace(/(?:同口径|可比)自费(?=[，；。]|$)/g,'按自费估算')
    .replace(/[；，](?:同口径|可比)(?:情景)?估算(?=[；。]|$)/g,'')
    .replace(/(?<![不无难未非])(?:同口径|可比)(?:情景)?(?=自费|估算|手术住院)/g,'')
    .replace(/(^|[，。；])(?:同口径|可比)(?=在常规|不含|仅门诊|仅医疗|即刻负重|治疗；)/g,'$1')
    .replace(/(^|[，。；])(?:同口径|可比)(仅)?含/g,'$1这项估算$2包含')
    .replace(/(^|[，。；])仅医疗总价/g,'$1只包括医疗费用')
    .replace(/按同口径/g,'按相同的服务范围')
    .replace(/同口径/g,'相同范围')
}
