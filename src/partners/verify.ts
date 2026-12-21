import type { PoolClient } from 'pg'
import { indexSchedule, lookupSchedule, readIndex, schedules } from './schedules.js'
import { publicDocument, PublicSourceError } from '../report/pricing/publicDocument.js'
import { visible } from '../report/pricing/projects.js'
import { schedule } from '../report/pricing/refresh.js'
import { pool } from '../db/pool.js'
type Db = Pick<PoolClient, 'query'>
type Profile = {
  id: string
  site: string
  name: string
  department: string
  focus: string
  revision: number
  person_revision: number
  site_revision: number
}
type Facts = Record<string, string>
type Source = {
  key: string
  site: string
  url: string
  kind: string
  select: (p: Profile) => boolean
  extract: (html: string) => (p: Profile) => Facts | null
}

const sections: Record<string, RegExp> = {
  肿瘤妇科: /妇科/,
  胰腺肿瘤中心: /胰腺/,
  神经外科: /神经外科/,
  肝脏外科: /肝脏外科/,
  中西医结合科: /中西医结合/,
  胸外科: /胸外科/,
  '综合治疗科/其他': /^综合治疗$/,
  胃外科: /胃外科/,
  头颈肿瘤中心: /头颈/,
  骨软组织外科: /骨软组织/,
  乳腺肿瘤中心: /乳腺/,
  介入治疗科: /介入治疗/,
  头颈及神经内分泌肿瘤内科: /头颈.*内科|内科.*头颈/,
  大肠肿瘤中心: /大肠/,
  泌尿肿瘤中心: /泌尿/,
  影像与核医学: /超声诊断|核医学|放射诊断/,
  放射治疗中心: /放疗|放射治疗/,
  '肿瘤内科/大内科': /肿瘤内科|淋巴瘤科|肿瘤新药一期/,
}
export function outpatient(html: string) {
  return lookupSchedule(indexSchedule(html), sections)
}

export function hospitalDirectory(html: string) {
  if (!/<title>专家介绍[^<]*上海长征医院/.test(html))
    throw Error('unexpected directory')
  const index = new Map<string, Set<string>>()
  for (const block of html
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .split(/<div class="item">/)) {
    const dept = block.match(
      /<span class="sName left">\s*([^<>]+?)\s*<\/span>/,
    )?.[1]
    if (!dept) continue
    for (const hit of block.matchAll(
      /<a title="([^"]+)" href="https:\/\/www\.shcz\.com\/list\/\d+\/\d+\.html">([^<>]+)<\/a>/g,
    )) {
      const name = hit[1].trim()
      if (name !== hit[2].trim()) continue
      if (!index.has(name)) index.set(name, new Set())
      index.get(name)!.add(dept)
    }
  }
  if (!index.size) throw Error('empty directory')
  return (p: Profile) => {
    const dept = [...(index.get(p.name) ?? [])].find((d) =>
      p.department.split('/').includes(d),
    )
    return dept ? { department: dept } : null
  }
}
const catalog: Source[] = [
  {
    key: 'staff',
    site: 'changzheng',
    kind: '科室名录',
    url: 'https://www.shcz.com/list/245.html',
    select: () => true,
    extract: hospitalDirectory,
  },
  ...schedules.map((url, i) => ({
    key: 'clinic' + i,
    site: 'shca',
    kind: '门诊名单',
    url,
    select: (p: Profile) => !!sections[p.department],
    extract: outpatient,
  })),
  {
    key: 'joint',
    site: 'changzheng',
    kind: '医院专家介绍',
    url: 'https://www.shcz.com/list/1486/317.html',
    select: (p) => p.name === '周琦' && p.department.includes('关节外科'),
    extract: (html) => () => {
      const t = visible(html)
      if (
        !t.includes('周琦，关节外科副主任医师') ||
        !t.includes('上海长征医院')
      )
        return null
      const facts: Facts = { title: '关节外科副主任医师' }
      // Preserve both scope and period. Never infer annual replacement counts from a cumulative arthroscopy figure.
      const volume = t.match(/个人收治及主刀各类关节镜手术千余例/)?.[0]
      const articles = t.match(/第一作者发表SCI及核心期刊论文10余篇/)?.[0]
      if (volume) facts.volume = volume
      if (articles) facts.articles = articles
      return facts
    },
  },
  {
    key: 'shanghai',
    site: 'ruijin',
    kind: '公开报道',
    url: 'https://www.shanghai.gov.cn/nw4411/20260227/f9d07df8c2b74345bfe9045e94187111.html?siteId=1',
    select: (p) => p.name === '金佳斌' && p.department === '胰腺外科',
    extract: (html) => () =>
      visible(html).includes('瑞金医院胰腺外科主任医师金佳斌')
        ? { reference: '上海市政府报道 · 瑞金医院胰腺外科主任医师' }
        : null,
  },
  {
    key: 'award',
    site: 'ruijin',
    kind: '科研项目',
    url: 'https://rjvpn2.rjh.com.cn/2018RJPortal/doc/2019/03/26/27178.shtml',
    select: (p) => p.name === '孙晶' && p.department.includes('胃肠外科'),
    extract: (html) => () =>
      /完整结肠系膜切除术的关键技术与临床应用.{0,80}孙晶/.test(visible(html))
        ? { reference: '瑞金医院科研项目名单 · 结肠手术相关研究' }
        : null,
  },
]
const indexRoot = 'https://raw.githubusercontent.com/hhm54322/Studio-huanyu-Server/public-schedules/'

type Reader = (url: string) => ReturnType<typeof publicDocument>
function retryable(error: unknown) {
  if (error instanceof PublicSourceError) return /^http_5\d\d$/.test(error.reason)
  const code = String((error as NodeJS.ErrnoException)?.code)
  return ['6','7','18','28','35','52','55','56','ABORT_ERR','EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT','EPROTO'].includes(code)
}

async function fetchPartner(source: Source, read: Reader) {
  let response
  try {
    response = await read(source.url)
  } catch (err) {
    if (!retryable(err)) throw err
    if (schedules.includes(source.url)) {
      // Only on transport failure. A changed HTML layout or missing doctor
      // must never be overridden by an older copy of the schedule.
      const copy = await read(indexRoot + source.key + '.json')
      const index = readIndex(copy.doc, source.url)
      return {
        via: 'scheduled-index', digest: index.digest, checkedAt: index.checkedAt,
        lookup: lookupSchedule(index.rows, sections),
      }
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
    response = await read(source.url)
  }
  return {
    via: 'direct', digest: response.digest, checkedAt: response.checkedAt,
    lookup: source.extract(response.doc),
  }
}

export async function verifyPartners(
  db: Db,
  read: Reader = publicDocument,
) {
  const { rows } =
    await db.query<Profile>(`SELECT r.id,r.site,r.revision,s.revision AS site_revision,p.revision AS person_revision,
 p.data->>'name' AS name,r.data->>'department' AS department,r.data->>'focus' AS focus
 FROM partner_roles r JOIN partner_sites s ON s.id=r.site JOIN partner_people p ON p.id=r.person
 WHERE r.data->>'active'='true' AND s.data->>'active'='true' AND p.data->>'active'='true'`)
  const stats = []
  for (const source of catalog) {
    const targets = rows.filter(
      (p) => p.site === source.site && source.select(p),
    )
    if (!targets.length) continue
    let lookup: ReturnType<Source['extract']> | undefined
    let digest = ''
    let at = new Date().toISOString()
    let via = 'failed'
    try {
      const result = await fetchPartner(source, read)
      lookup = result.lookup
      digest = result.digest
      via = result.via
      at = result.checkedAt
    } catch (error) {
      console.warn('Partner source unavailable', source.key,
        error instanceof PublicSourceError ? error.reason : (error as NodeJS.ErrnoException)?.code ?? 'invalid source')
    }
    const checks = targets.map((p) => {
      const facts = lookup?.(p)
      return {
        ...p,
        check_id: source.key + ':' + p.id,
        status: !lookup ? '来源异常' : facts ? '有对应记录' : '未检出',
        facts: facts ?? {},
      }
    })
    // Negative and failed checks invalidate prior matches. Staff edits always invalidate evidence.
    await db.query(
      `INSERT INTO partner_evidence (id,role_id,kind,url,checked_at,status,facts,digest,role_revision,person_revision,site_revision)
 SELECT check_id,id,$2,$3,$4::timestamptz,status,facts,$5,revision,person_revision,site_revision
 FROM jsonb_to_recordset($1::jsonb) AS x(check_id text,id text,status text,facts jsonb,revision integer,person_revision integer,site_revision integer)
 ON CONFLICT(id) DO UPDATE SET checked_at=excluded.checked_at,url=excluded.url,kind=excluded.kind,status=excluded.status,
 facts=excluded.facts,digest=excluded.digest,role_revision=excluded.role_revision,person_revision=excluded.person_revision,site_revision=excluded.site_revision
 WHERE partner_evidence.checked_at<=excluded.checked_at
    OR (partner_evidence.status='来源异常' AND excluded.status<>'来源异常' AND excluded.checked_at>now()-interval '6 hours')`,
      [JSON.stringify(checks), source.kind, source.url, at, digest],
    )
    stats.push({
      key: source.key,
      via,
      available: !!lookup,
      matched: checks.filter((r) => r.status === '有对应记录').length,
    })
  }
  return stats
}

export function startPartnerChecks() {
  if (
    process.env.REPORT_PRICE_LOOKUP === 'false' ||
    process.env.PARTNER_CHECKS === 'false'
  )
    return () => {}
  return schedule(async () => {
    if (
      !(await pool.query("SELECT to_regclass('partner_roles') AS ready"))
        .rows[0].ready
    )
      return
    const stats = await verifyPartners(pool)
    if (stats.length) console.info('Partner checks', stats)
  })
}
