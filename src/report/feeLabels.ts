export function meaningfulBudgetText(value: string) {
  const s = value
    .trim()
    .replace(/[。！？.!?]+$/u, '')
    .trim()
  return (
    !!s &&
    !/^(?:[一二三四五六七八九十A-Z\d]|(?:生活|明细|项目|示例|样例|提醒|说明|备注|费用|生活费|item|example|placeholder|note|reminder|living(?: expenses?)?)\s*[-#]?\s*\d*|估算范围|波动因素|不含项目|独立收费项目|当次收费项目|本次哪项服务在什么条件下会改变费用|先询价|核实|待核实|询价|待询价|TBD|N\/?A|verify|ask for (?:a )?quote|price on request)$/iu.test(
      s,
    )
  )
}
