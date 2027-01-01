// A visit feasibility score is an editorial sentence. Its withdrawal must not
// suppress the patient's answer on the same line, a clinical scale or a fee.
const scoreText = /(?:来华|赴华|来中国|在华|到中国)?(?:就医|看病|治疗)?(?:的)?可行性(?:评分|得分|暂评|评估分数|分数|评估)?|(?:来华|赴华)就医(?:安排)?(?:评分|分数)|\bfeasibility (?:score|rating)\b|\b(?:your |the )?score for (?:arranging|seeking|receiving|getting|accessing|planning|obtaining) (?:medical )?(?:care|treatment|healthcare)\b|\b(?:skor|nilai) (?:kelayakan|kebolehlaksanaan)|\bpontua[çc][ãa]o (?:de |da )?viabilidade/iu
const number=/\d{1,3}\s*(?:(?:分(?!钟|期|析|类|别|配|子|割)|[點点])|\/\s*100\b|out of (?:a possible )?100\b|de 100\b|dari 100\b|points?\b|pontos?\b)|(?:评分|得分|score|is|adalah|ialah|é)\s*(?:为|是|[:：])?\s*\d{1,3}(?:\s*[.!。]|$)/iu
const standalone=/^(?:(?:本次|此次|此次评估|您的|你的)?(?:评分|得分|总分|分数)|(?:your |the |our )?(?:score|rating)|(?:a |sua )?pontuação|skor)\s*(?:为|是|[:：]|is|é|ialah|adalah|anda|de|of|\s)*\d{1,3}\s*(?:分|\/\s*100\b|out of 100\b|de 100\b|dari 100\b)/iu

// A feasibility assessment, clinical scale or time interval is not the
// site's rating. Require an actual scoring expression in the same clause.
const explicitRating = /可行性(?:评分|得分|暂评|评级|打分|等级|评估分数|分数)|(?:来华|赴华)就医(?:安排)?(?:评分|分数)|(?:本次|这份报告|本报告|我们|我给)(?:给出)?(?:评分|打分|评级|星级)|[一二三四五六七八九十1-5]颗?星(?!期|级酒店)|[★☆⭐]|\b(?:feasibility (?:score|rating)|(?:one|two|three|four|five|[1-5])[- ]stars?)\b/iu
export function mentionsVisitScore(text: string) {
  return text.split(/[，。！？；;,\n]|[.!?](?!\d)/u).some(part =>
    explicitRating.test(part) || (number.test(part) && (scoreText.test(part) || standalone.test(part.trim()))))
}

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
