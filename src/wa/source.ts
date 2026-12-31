// Source descriptions are for authenticated statistics and exports only.
// Translate public route names and button positions, never form answers or private paths.
const pages: Record<string, string> = {
  'patient-home': '首页',
  'patient-why-china': '为什么选择中国',
  'patient-trust': '信任与常见问题',
  'patient-insurance': '保险指南',
  'patient-hospitals': '中国医院',
  'patient-doctors': '中国医生',
  'patient-report': '就医评估报告',
  'patient-professional-report': '专业报告',
  'patient-my-services': '我的服务',
  'patient-cases': '患者案例',
  'patient-dental': '牙科服务页',
  'patient-dental-implant': '种植牙详情页',
  'patient-dental-doctor': '牙科医生详情页',
  'patient-dental-implant-landing': '种植牙落地页',
  'patient-diseases-technologies': '疾病与技术',
  'patient-equipment': '设备详情页',
  'patient-visa': '签证办理',
  'patient-steps': '就医步骤',
  'patient-toolkit-detail': '就医工具详情页',
  'patient-guide': '就医指南',
  'patient-news': '新闻与资讯',
  'patient-about': '关于我们',
  'patient-contact': '联系我们',
  'patient-privacy': '隐私政策',
  'patient-terms': '服务条款',
}
const buttons: Record<string, string> = {
  'implant-landing-booking': '右上角咨询按钮',
  'implant-landing-hero': '首屏免费评估按钮',
  'implant-landing-sticky': '悬浮咨询按钮',
  'implant-landing-final': '底部免费评估按钮',
  'implant-landing-phone': '底部 WhatsApp 文字链接',
  'implant-landing-social': '页脚 WhatsApp 链接',
  'm08-direct': '阿宁助手转人工',
  'm08-direct-quote': '阿宁助手问报价',
  'm08-direct-report': '阿宁助手问报告',
  'm08-direct-appointment': '阿宁助手约就诊',
  'm08-direct-records': '阿宁助手咨询病历',
  'm06-whatsapp': '提交咨询后联系人工',
  'm08-whatsapp': '阿宁引导后联系人工',
  floating: '悬浮咨询按钮',
  'static-footer': '静态页脚咨询按钮',
  'footer-shared': '页脚咨询按钮',
  'why-china-consult': '页面底部咨询按钮',
  'footer-report': '报告页脚咨询按钮',
  'report-result-top': '报告顶部咨询按钮',
  'report-result-body': '报告正文咨询按钮',
  'professional-report-payment': '专业报告付款咨询',
  'professional-report-help': '专业报告帮助',
}
const languages: Record<string, string> = {
  en: '英文',
  zh: '中文',
  id: '印尼语',
  ms: '马来语',
  pt: '葡萄牙语',
}
// The patient site supplies public paths only. Enforce this at the redirect
// boundary too, so a manually crafted URL cannot persist a private report URL.
const paths = new Set([
  '/',
  '/why-china',
  '/trust',
  '/insurance',
  '/hospitals',
  '/doctors',
  '/report',
  '/cases',
  '/dental',
  '/dental/implants',
  '/dental-implant',
  '/diseases-technologies',
  '/steps',
  '/steps/toolkit-detail',
  '/guides/assessment',
  '/guides/companions',
  '/guides/medication-entry',
  '/guides/muslim',
  '/guides/steps-flow',
  '/guides/visa',
  '/news',
  '/about',
  '/contact',
  '/terms',
  '/privacy',
])
export function publicPath(value: unknown) {
  return typeof value === 'string' && (paths.has(value) || /^\/dental\/doctors\/[a-z-]{1,64}$/.test(value))
    ? value
    : undefined
}
const platforms: Record<string, string> = {
  fb: 'Facebook',
  facebook: 'Facebook',
  'facebook.com': 'Facebook',
  ig: 'Instagram',
  instagram: 'Instagram',
  'instagram.com': 'Instagram',
  meta: 'Meta',
  google: 'Google',
  googleads: 'Google',
  bing: 'Bing',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  baidu: '百度',
  wechat: '微信',
  whatsapp: 'WhatsApp',
}
const label = (dict: Record<string, string>, key: string) => (Object.hasOwn(dict, key) ? dict[key] : '')
const paid = /^(?:cpc|ppc|cpm|cpa|paid|display|retargeting)(?:$|[_ -])/i

// Previous clicks only have the routing and UTM columns. Do not infer a
// language or traffic channel from today's defaults for historical rows.
type Source = {
  src: string
  page: string
  entry: string
  utm_source: string
  utm_medium: string
  utm_campaign: string
  source_context?: { code?: string; lang?: string; channel?: string; landing?: string; contact_path?: string } | null
}
function channelName(row: Source) {
  const source = row.utm_source?.trim() || ''
  const medium = row.utm_medium?.trim() || ''
  const platform =
    label(platforms, source.toLowerCase()) || (/^(unknown|none|direct)$/i.test(source) ? '' : source)
  const channel = row.source_context?.channel
  // "meta" is also the legacy landing-page fallback. It proves neither
  // Facebook traffic nor an ad click in the absence of explicit tags.
  let kind = ''
  if (paid.test(medium)) kind = '付费广告'
  else if (/^(?:organic(?:[_ -]search)?|seo)$/i.test(medium)) kind = '自然搜索'
  else if (/^referral$/i.test(medium)) kind = '外部推荐'
  else if (!medium) {
    if (channel === 'paid') kind = '付费广告'
    if (channel === 'organic-search') kind = '自然搜索'
    if (channel === 'referral') kind = '外部推荐'
  }
  return [platform, kind].filter(Boolean).join(' ') || '渠道未标注'
}

export function describeSource(row: Source) {
  const direct = row.src === 'direct'
  const page = row.src === 'landing' ? '种植牙落地页' : label(pages, row.page) || '其他站内页面'
  const language = label(languages, row.source_context?.lang || '')
  const button =
    label(buttons, row.entry) ||
    (row.src === 'landing' && label(buttons, 'implant-landing-' + row.entry)) ||
    (/^footer-\d+-\d+$/.test(row.entry) ? '页脚咨询按钮' : '其他咨询按钮')
  const origin = direct ? 'WhatsApp 直链' : '独立站'
  const channel = channelName(row)
  const place = direct ? '' : page + (language ? '（' + language + '）' : '') + ' → ' + button
  const campaign = row.utm_campaign?.trim()
  const lines = ['【' + origin + '】' + channel, place, campaign && '广告活动 · ' + campaign].filter(Boolean)
  return { origin, channel, place, summary: lines.join('\n') }
}

// Keep the full HY1 representation for authorized operators and CSV reconciliation.
export function trackingSource(row: Source) {
  const context = row.source_context
  if (!context) return ''
  return [
    'HY1',
    'lang=' + (context.lang || 'en'),
    ...(row.src === 'landing' ? ['topic=dental'] : []),
    ...(context.code ? ['code=' + context.code] : []),
    'page=' + row.page,
    'entry=' + row.entry,
    'channel=' + (row.src === 'landing' && context.channel === 'unknown' ? 'meta' : context.channel),
    ...(['landing', 'contact_path'] as const).filter((k) => context[k]).map((k) => k + '=' + context[k]),
    ...(['utm_source', 'utm_medium', 'utm_campaign'] as const)
      .filter((k) => row[k])
      .map((k) => k + '=' + row[k]),
  ].join(' | ')
}
