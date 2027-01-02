import {hasOtherSite} from './providerSheet.js'

// Asking for hospital recommendations does not bind a price to a site.
// Leave names, cities, campuses, branded packages and explicit preferences
// intact. Never use a generic service for an explicitly named institution.
export function withoutGenericRequest(request:string) {
  // A standalone list item is a request for options. Do not strip named hospitals.
  return request
    .replace(/\b(?:recommend|advise on|suggest|which|what|list|find|suitable|recommended) (?:the |a )?hospitals?\b(?!\s+(?:called|named|of)\b)/gi,' ')
    .replace(/(^|[,;:]\s*|\b(?:my|the|a|one|an|and|or|expected|estimated|total|about|for|of|during|long|typical)\s+)hospital (?:stay|days?|admission|time|length of stay|fees?|costs?|expenses?)\b/gi,'$1')
    .replace(/(^|[,;:]\s*|\band\s+|\bor\s+)hospitals\b(?=\s*(?:[,;.!?]|$|and\b|or\b))/gi,'$1').replace(/推荐(?:哪些|哪家|合适的|的)?医院|医院(?:推荐|选择|建议|对比|安排|比较|排名|情况)|(?:哪家|哪些|什么|合适的|国内的?|中国的?)医院|(?:^|[、，,；;：:。和与及\s])(?:想?了解|咨询|推荐|想知道|看看)?医院(?:(?:和|及|与)?(?:专家|医生))?(?=[、，,；;和与及。！？\s]|$)|\bhospital (?:recommendations?|options?|selection)\b|\b(?:suitable|recommended|possible|which|what|recommend) hospitals?\b/gi,' ')
}

export function specifiesSite(request:string) {
  const names=withoutGenericRequest(request)
  return hasOtherSite(names) || /附属|指定|只考虑|仅限|鼎植|瑞金|和睦家|复旦|华西|中山|嘉会|\b(?:PUMCH|Fudan|Ruijin|Jiahui|Dingzhi|United Family|West China)\b/i.test(names)
}
