import { z } from 'zod'

// Operators may enter a path with a language prefix. Keep matching segment-based:
// /dental matches /dental/implants, but never /dental-implant or /dentalist.
export function routePath(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 192) return
  const path = value.trim().replace(/^\/(en|zh|id|ms|pt)(?=\/|$)/i, '').replace(/\/$/, '') || '/'
  if (!value.trim().startsWith('/') || value.includes('//')) return
  if (path !== '/' && !/^(?:\/[a-z0-9][a-z0-9_-]{0,63}){1,6}$/.test(path)) return
  if (/^\/(?:api|admin|go|hospital|expert-review|assets|images)(?:\/|$)/.test(path)) return
  return path
}
export const routesSchema = z.array(z.string().transform((value, ctx) => {
  const path = routePath(value)
  if (path) return path
  ctx.addIssue({ code: 'custom', message: '请输入有效的页面路径，不含域名、参数和锚点' })
  return z.NEVER
})).max(64).transform((paths) => [...new Set(paths)].sort()).optional()

export const routeChoices: Record<string, string> = {
  '/': '首页', '/why-china': '为什么选择中国', '/trust': '信任与常见问题',
  '/dental': '牙科及下级页面', '/dental-implant': '种植牙广告落地页',
  '/dental/implants': '种植牙介绍', '/dental/doctors': '牙科医生详情',
  '/dental/doctors/tan-zhaolin': '谭兆林', '/dental/doctors/che-yinglin': '车英林',
  '/dental/doctors/wan-qiancheng': '万前程', '/dental/doctors/li-teng': '李腾',
  '/dental/doctors/huang-jianrong': '黄建荣', '/dental/doctors/zheng-rui': '郑锐',
  '/dental/doctors/jiang-gang': '蒋刚',
  '/hospitals': '医院', '/doctors': '医生', '/cases': '患者案例',
  '/diseases-technologies': '疾病与技术', '/insurance': '保险指南',
  '/steps': '就医步骤', '/steps/toolkit-detail': '就医工具详情',
  '/guides': '全部指南', '/guides/assessment': '评估指南', '/guides/companions': '陪同指南',
  '/guides/medication-entry': '药品入境指南', '/guides/muslim': '穆斯林指南',
  '/guides/steps-flow': '流程指南', '/guides/visa': '签证指南',
  '/news': '新闻与资讯', '/about': '关于我们', '/contact': '联系我们',
  '/privacy': '隐私政策', '/terms': '服务条款', '/report': '评估报告',
  '/my-services': '我的服务', '/professional-report': '专业报告',
}

// Legacy buttons sometimes provide only a logical page name. Never match the
// acquisition landing page when the visitor is now on a different page.
export function clickPath(q: Record<string, unknown>): string | undefined {
  const path = routePath(q.contact_path)
  if (path) return path
  if (q.src === 'landing' || q.page === 'patient-dental-implant-landing') return '/dental-implant'
  if (q.page === 'patient-dental-implant') return '/dental/implants'
  if (q.page === 'patient-dental-doctor') return '/dental/doctors'
  if (q.page === 'patient-home') return '/'
  return Object.keys(routeChoices).find((p) => q.page === 'patient-' + p.slice(1).replaceAll('/', '-'))
}

const defaults = new Map([['zh', 'CN'], ['en', 'UK'], ['id', 'ID'], ['ms', 'MY'], ['pt', 'PT']])

export function sourceCode(q: Record<string, unknown>) {
  const path = clickPath(q)
  const country = typeof q.country === 'string' && /^[a-z]{2}$/i.test(q.country)
    ? q.country.toUpperCase()
    : defaults.get(typeof q.lang === 'string' ? q.lang.toLowerCase() : '') || 'UK'
  const category = path === '/dental-implant' || path === '/dental/implants' ? 'IMP'
    : path === '/dental' || path?.startsWith('/dental/') ? 'DEN'
    : path === '/why-china' || path === '/oncology' || path?.startsWith('/oncology/') || path === '/diseases-technologies' ? 'ONC' : 'GEN'
  return '[' + country + '-' + category + ']'
}
