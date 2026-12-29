// These are instructions to a writer. A clinical limitation such as "a scan
// alone cannot rule out spread" is a different statement and must survive.
const inference = /^(?:本初评|未提供前|当前(?:未提供，)?|目前)?(?:不(?:要|能|会)?|不得)(?:仅凭主诉|自行|作|据此|据主诉)?推断(?:分期|分型|国籍|收入|病理|严重度|风险|诊断|既往治疗|[与、或])*[。.]?$/
const upload = /^(?:暂?未(?:见)?上传|无法识别)(?:或无法识别的)?(?:资料)?(?:前|时|则)?(?:不能|不会|不|不得)(?:作为|视为|声称)?已读取(?:的?资料|病历)?[。.]?$/
const process = /(?:不得|不能|不应)照搬|不得声称|不视为已读|不能作为已读|我们不假定已有|(?:我|我们)(?:无法|不能)读取|未读取(?:到|你的)|不要(?:仅凭主诉|自行)推断|(?:据此|不)推断(?:国籍|收入)|(?:写作|生成|输出)(?:要求|指令)|\b(?:do not|must not|never) (?:infer (?:the |your )?(?:patient|nationality|income|stage)|claim to (?:have )?read|copy (?:the )?(?:price|fee))|\b(?:cannot|can't|did not) read (?:any|your) (?:record|scan|file|report)|\bnão (?:inferimos|presumimos) (?:a |sua )?(?:nacionalidade|renda)|\bkami tidak (?:dapat |boleh )?membaca (?:hasil|riwayat|sebarang|laporan|rekod)|\bjangan (?:membuat andaian|menganggap|menyimpulkan|mendakwa) (?:bahawa |tentang )?(?:kewarganegaraan|pendapatan|telah membaca)/i

export function editorial(text:string) {
  return process.test(text) || text.split(/[。；，]/u).some(v=>upload.test(v.trim())||inference.test(v.trim()))
}

// Only strip *whole, independent* notes or a narrowly recognised suffix.
// In particular never remove "not", a conditional, or a coverage qualifier
// from within a clinical/price sentence.
function instruction(line:string) {
  const s=line.trim()
  return inference.test(s)||upload.test(s)||
    /^(?:未读取你的(?:影像|病历)(?:与病历)?|未取得[^，；。]{1,24}价(?:格)?时(?:不得|不能|不应)照搬[^，；。]{1,32}价(?:格)?)$/.test(s)||
    /^(?:do not|never|must not) (?:infer (?:the patient's |your )?(?:nationality|income)|claim to (?:have )?read|copy (?:the )?(?:price|fee))|^(?:não (?:inferimos|presumimos|inferir|presumir) (?:a |sua )?(?:nacionalidade|renda)|jangan (?:membuat andaian|menganggap|menyimpulkan|mendakwa) (?:bahawa |tentang )?(?:kewarganegaraan|pendapatan|telah membaca))/i.test(s)
}

export function withoutInstructions(text:string) {
  if(!text)return text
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
