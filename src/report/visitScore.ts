// A visit feasibility score is an editorial sentence. Its withdrawal must not
// suppress the patient's answer on the same line, a clinical scale or a fee.
const scoreText = /(?:来华|赴华|来中国|在华|到中国)?(?:就医|看病|治疗)?(?:的)?可行性(?:评分|得分|暂评|评估分数|分数|评估)?|(?:来华|赴华)就医(?:安排)?(?:评分|分数)|\bfeasibility (?:score|rating)\b|\b(?:your |the )?score for (?:arranging|seeking|receiving|getting|accessing|planning|obtaining) (?:medical )?(?:care|treatment|healthcare)\b|\b(?:skor|nilai) (?:kelayakan|kebolehlaksanaan)|\bpontua[çc][ãa]o (?:de |da )?viabilidade/iu
const number=/\d{1,3}\s*(?:[分點点]|\/\s*100\b|out of (?:a possible )?100\b|de 100\b|dari 100\b|points?\b|pontos?\b)|(?:评分|得分|score|is|adalah|ialah|é)\s*(?:为|是|[:：])?\s*\d{1,3}(?:\s*[.!。]|$)/iu
const standalone=/^(?:(?:本次|此次|此次评估|您的|你的)?(?:评分|得分|总分|分数)|(?:your |the |our )?(?:score|rating)|(?:a |sua )?pontuação|skor)\s*(?:为|是|[:：]|is|é|ialah|adalah|anda|de|of|\s)*\d{1,3}\s*(?:分|\/\s*100\b|out of 100\b|de 100\b|dari 100\b)/iu

export function withoutVisitScore(source:string) {
  if(!source || !number.test(source))return source
  return source.split('\n').map(line=>{
    const clauses=line.split(/(?<=[，。！？；;])|(?<=[.!?,])\s+/u)
    const retained=clauses.filter(s=>!(number.test(s) && (scoreText.test(s)||standalone.test(s.trim()))))
    if(retained.length===clauses.length)return line
    return retained.map(s=>s.trim()).filter(Boolean).join(' ').replace(/([。！？；，]) /g,'$1')
      .replace(/[，；]$/,'。').replace(/[,;]$/,'.')
  }).filter(p=>p.trim()).join('\n').trim()
}
