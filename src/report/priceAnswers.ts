import type { GeneratedReport } from './types.js'
import { bAll } from './pricing/benchmarks.js'

type Report = GeneratedReport['aning']
const text = {
  zh:['出院后复查','仅供转诊联系，现有专科资料不支持推荐。','请先联系对口专科。','主要支出','不含','对比相同范围的服务','两种方案分开估算。'],
  en:['Follow-up after discharge','Referral contact only. The specialty listed does not establish a match.','Ask for the relevant specialty team.','Main priced item','Excludes','Compare like services','The two options are priced separately.'],
  id:['Tindak lanjut setelah pulang','Hanya kontak rujukan. Spesialisasi yang tercantum belum sesuai.','Hubungi tim spesialis terkait.','Biaya utama','Belum termasuk','Bandingkan layanan setara','Kedua pilihan dihitung terpisah.'],
  ms:['Susulan selepas discaj','Hubungan rujukan sahaja. Kepakaran yang disenaraikan belum sepadan.','Hubungi pasukan pakar berkaitan.','Kos utama','Tidak termasuk','Bandingkan perkhidmatan setara','Kedua-dua pilihan dianggarkan berasingan.'],
  pt:['Acompanhamento após a alta','Apenas contato para encaminhamento. A especialidade indicada não confirma a adequação.','Procure a equipe da especialidade correspondente.','Principal despesa estimada','Exclui','Compare serviços equivalentes','As duas opções são orçadas separadamente.'],
}
const referralMismatch = /(?:specialty|speciality|research|focus).{0,30}(?:does not|may not|doesn’t) match|专科.{0,14}不匹配|especialidade.{0,18}não corresponde|(?:kepakaran|spesialisasi).{0,18}tidak (?:sesuai|sepadan)/i
const formats = /written (?:opinion|review).{0,75}video|书面.{0,15}视频|parecer escrito.{0,35}vídeo|(?:pendapat|ulasan) bertulis.{0,30}video|pendapat tertulis.{0,30}video/i
const homeTime = /回国|返程后|back home|return home|após o retorno|de volta|setelah pulang|selepas pulang/i
const admission = /安排住院|plan admission|admission if|internação|rencanakan rawat inap|rancang kemasukan/i

// Project the checked scope into existing copy slots only. Unmatched items never use
// a second price calculation or a historical list in place of the service.
export function alignAnswers(a:Report, lang:keyof typeof text, faq?:string[]) {
  const {budget:b, team, world:w} = a
  const [home,mismatch,contact,main,excludes,compare,apart] = text[lang]
  // Old comparison cells often concatenate an empty label and an actual
  // finding. Keep the finding and preserve uncertainty for all estimates.
  if (lang === 'zh') for (const route of w.routes) {
    if (route.outcome) route.outcome = route.outcome
      .replace(/^疗效(?:证据)?待核实[：:，](?=.)/,'')
      .replace(/，疗效(?:条件)?待核实(?=。?$)/,'')
    if (!route.wait) continue
    route.wait=route.wait.replace(/^排期待确认。(?=预审约[\d数])/,'')
      .replace(/首诊(?:与|及)开治待排期[。]?$/,'首诊和治疗日期由接诊中心安排。')
    if (!route.wait.includes('待核实')) continue
    const review = route.wait.match(/预审(?:约)?(?:[\d\-–]+|数)(?:天|周|个月)/)?.[0]
    if (review && /，首诊/.test(route.wait)) route.wait = review + '（非院方排期）'
    else if (/^排期待确认。预审/.test(route.wait)) {
      const steps = route.wait.slice('排期待确认。'.length).replace(/(?:均需|均)?待核实$/,'').replace(/与开期$/,'与开治')
      route.wait = '预约时询问' + steps + (steps.endsWith('时间')?'':'时间')
    }
  }
  const scope = [b.disease,b.standard,b.standardNote].join(' ')
  if (bAll.test(scope) && a.pricing) {
    const unrelated = new Set(['whAxi','shRelma','smc','nice','qd'])
    a.pricing.records = (a.pricing.records ?? []).filter(r=>!unrelated.has(r.id))
    a.pricing.flags = (a.pricing.flags ?? []).filter(f=>!unrelated.has(f.split(':').at(-1)!))
    a.pricing.missing = (a.pricing.missing ?? []).filter(f=>!unrelated.has(f))
    b.reminders = (b.reminders ?? []).filter(t=>!/阿基仑赛|瑞基奥仑赛|axicabtagene|relmacabtagene/i.test(t))
  }
  const missing = b.medical.filter(r=>!r.cny).map(r=>r.item)
  const dominant = b.medical.filter(r=>r.cny).sort((a,b)=>b.cny![0]+b.cny![1]-a.cny![0]-a.cny![1])[0]
  const end = lang==='zh' ? '。' : '.'
  if (missing.length && dominant) {
    const principal = main + ' · ' + (dominant.chartLabel || dominant.item)
    b.costAdvice = principal + end
    if (b.guide?.captions && principal.length <= 100) b.guide.captions[0] = principal
    const scope = excludes + ' · ' + missing.join(' · ') + end
    if (faq && scope.length <= 380 && /unknown.{0,65}total|total.{0,30}planning range|estimate covers.{0,40}product|计入总额|已含全部/i.test(faq[1])) {
      const items = b.medical.filter(i=>i.cny).map(i=>i.chartLabel || i.item).join(' · ') + end
      faq[1] = items.length + scope.length < 380 ? items + ' ' + scope : scope
    }
  }
  if (formats.test(w.interpretation?.join(' ')) && !formats.test([b.standard,b.alternative,...w.routes.map(r=>r.method)].join(' '))) {
    w.interpretation = [compare + ' · ' + b.standard, b.planComparison || apart, b.alternativeDescription || b.alternative]
  }
  for (const event of team.timeline ?? []) {
    if (!homeTime.test(event.time) || !admission.test(event.title)) continue
    const match = b.guide?.faq.find(([q])=>homeTime.test(q) || /returning home|居住地|当地随访/i.test(q))
    if (match) Object.assign(event,{title:home,description:match[1]})
  }
  for (const h of team.hospitals) {
    if (!referralMismatch.test(h.reason+' '+h.fit)) continue
    h.reason = h.choiceSummary = mismatch
    h.fit = h.highlight = contact
  }
}
