import { z } from 'zod'

// Calendar days spent in China exclude home recovery between trips.
const day = z.number().int().min(0).max(3650)
const range = z.tuple([day, day]).refine(([a, b]) => a <= b)
const duration = range.refine(([a]) => a > 0)
export const schedule = z.object({
  trips: z.array(duration).max(12),
  arrival: range.nullable(),
  treatmentDays: duration.nullable(),
  continuous: z.boolean(),
  // Assigned after pricing from the reviewed reference set, never from the intake.
  reference: z.object({
    range: duration, unit: z.enum(['week','month','day']),
    series: z.boolean(), staged: z.boolean(), study: z.boolean(), healing:z.boolean().optional(),
  }).optional(),
  reviewOnly: z.boolean().optional(),
  planningOnly: z.boolean().optional(),
  dailyLiving: z.boolean().optional(),
})
export const proposedSchedule = schedule.omit({reference:true, dailyLiving:true, reviewOnly:true, planningOnly:true}).extend({trips:schedule.shape.trips.min(1)})
export type Schedule = z.infer<typeof schedule>
export function stayRange(s: Schedule) {
  return s.trips.reduce<[number, number]>(([a, b], [x, y]) => [a + x, b + y], [0, 0])
}
export function timingIssue(s: Schedule, days: number) {
  if (!s.trips.length) return '行程估算缺少各次在华天数'
  const [low, high] = stayRange(s)
  if (days < low || days > high) return '生活费天数须落在各次在华天数合计区间内'
  if (s.arrival && s.arrival[1] > s.trips[0][1]) return '抵达到初诊不能超过首次行程'
  if (
    s.continuous &&
    s.treatmentDays &&
    (s.trips.length !== 1 ||
      low < s.treatmentDays[0] ||
      high < s.treatmentDays[1] ||
      days < s.treatmentDays[0])
  )
    return '连续在华完成疗程必须留足治疗天数，不能只算检查或实际就诊日'
}
export const voice = `称呼对方为“你”，不要用“这位患者”“患者本人”“基准”“口径”等第三人称或内部表达。以阿宁的口吻和眼前这位患者交谈，用日常语言说清每个选择对他的影响。先回答他关心的事，再结合已有信息解释原因，最后给一个可以采取的行动。患者自述和检查证实的事实须区分。说人话，句子有主语和动作。说清做完这一步，患者就能决定什么。术语首次出现解释用途。不用病历电报体、审核口气或重复栏目标题。每段只承担一个任务，不堆清单或反复免责声明。保留必要的风险和紧急提示。禁止输出内部审核过程、网址、虚假承诺、无依据的对比和排名。`
export const writing = {
  budget: '像在陪患者看账单。开头直说怎样看这两笔钱，读者能据此判断自己先看哪一栏。解释两种选择各自在解决什么问题、谁需要额外评估。先说两笔钱能否相加，避免把同一次服务算两次。名称只写治疗方式，价格出处、计费限制写在说明。区分费用大项、波动原因和另计项。提醒资料能否复用由接诊方决定。首段不堆检查清单。',
  world:
    '比较同一目标下的实际取舍。等待栏说明咨询时问哪一个环节；技术栏说明能解决什么；疗效栏说明应比较什么结果。初诊评估只写这次看诊能弄清什么、带走什么结论，不谈疗效或预后。不据价格或样本量推断技术或疗效高低。',
  hospitals:
    '每院用一个情况对应一个有资料支持的科室或服务，原因要回答为什么先咨询这里，具体要解决什么。待确认事项不能充当优先推荐的理由。选院总结先解决本人的第一诉求，再说何时换一家。用“如果你……，可以先……”把具体需求和选择连起来，避免每家重复相同理由。岗位写能帮患者解决什么，不透露医生身份。',
  pathway:
    '准备清单按已有、如有、到院后再评估区分，写明如何获取或携带及用途。没有检查可以联系来华初诊，不能把检查当成来华前必须完成的任务。requiredRecords只说明申请收费评估前确认可用材料，requiredTests为空则不要求补做。升级解释能多核对哪笔费用、哪些医院和专家以及付费前的受理条件。家属最后一条专门照顾陪伴者本人。',
}
const short = z.string().trim().min(1).max(100)
const pair = z.tuple([short, z.string().trim().min(1).max(380)])
export const guide = z.object({
  courseTitle: short,
  timingLabels: z.array(short).length(3).optional(),
  captions: z.array(short).length(4),
  faq: z.array(pair).length(7),
  family: z.array(pair).length(3),
  serviceIntro: z.array(z.string().trim().min(1).max(175)).length(3),
})
