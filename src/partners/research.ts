import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { dataDir } from '../report/pricing/refresh.js'
import {
  monitorIds,
  approvedReference,
  type Monitor,
} from '../report/pricing/references.js'
import { approvedUrl } from '../report/pricing/directory.js'
import { valid, plausible, complete } from '../report/pricing/retrieve.js'
import { sources, type SourceId } from '../report/pricing/catalog.js'
import { ExpertError } from '../expert/schema.js'

// One source may support part of a research question, never a hospital-specific quote by implication.
type Key = SourceId | Monitor
const common = [
  '合作医院与级别',
  '主诊医生与团队',
  '最新分项书面报价',
  '价格有效期与条款',
  '设备品牌与型号',
  '排期与治疗周期',
  '在院及返程后随访',
  '保险覆盖',
  '签证与支付配套',
  '跨国替代方案',
] as const
type Field = [string, Key[]]
function fields(links: Key[][], specific: Field[]): Field[] {
  if (links.length !== common.length) throw Error('Missing common fields')
  return [...common.map((name, i): Field => [name, links[i]]), ...specific]
}
export const research = {
  joint: fields(
    [
      ['tjuJoint', 'zjuHip', 'zjuKnee'],
      ['tjuJoint'],
      [],
      [],
      ['makoHip', 'makoKnee', 'makoPartial'],
      [],
      [],
      ['jointSupply'],
      [],
      ['sgHip', 'sgKnee', 'ramsay', 'summit'],
    ],
    [
      ['机器人装机与手术量', ['makoHip', 'makoKnee', 'makoPartial']],
      ['假体品牌及价格', ['jointSupply']],
      ['单髁、全膝、全髋及机器人加价', ['zjuHip', 'zjuKnee', 'nk']],
      ['翻修手术报价', []],
      ['住院与康复周期', []],
    ],
  ),
  spine: fields(
    [
      ['pkuSpine', 'tjuSpine'],
      ['tjuSpine'],
      [],
      [],
      ['spineNav'],
      [],
      [],
      ['spineSupply'],
      [],
      ['ukFusion', 'sgFusion', 'oss'],
    ],
    [
      ['内镜型号与装机', ['qmuEndoscopy', 'pkuSpine']],
      ['脊柱机器人与导航', ['spineNav']],
      ['节段及融合价差', ['cnMisFusion', 'cnPeld', 'nk']],
      ['耗材明细', ['spineSupply']],
      ['术后活动与返程', []],
    ],
  ),
  cart: fields(
    [
      ['shInternational', 'shJiahui'],
      ['nkHeme', 'hnHeme'],
      [],
      [],
      [],
      ['cartTime', 'shInternational'],
      [],
      ['cartPolicy'],
      [],
      ['smc', 'sgDrug', 'usCourse'],
    ],
    [
      ['已上市产品与适应症', ['axiHistory', 'whAxi', 'shRelma']],
      ['开展中心与床位', ['shInternational', 'nkHeme', 'hnHeme']],
      ['制备周期与物流', ['cartTime']],
      ['全周期费用与分项', ['shRelmaIntl', 'shJiahui', 'cnTrialNhl']],
      ['双靶点、通用型与体内研究', []],
      ['商保创新药目录', []],
    ],
  ),
  particle: fields(
    [
      ['shParticle', 'particleVolume'],
      ['pkuHead', 'pkuThorax'],
      [],
      [],
      ['ruijinProton'],
      ['protonTime'],
      [],
      ['nhsa'],
      [],
      ['sgProton', 'osaka', 'qst'],
    ],
    [
      ['中心清单与设备', ['shParticle', 'ruijinProton']],
      [
        '质子与重离子适用范围',
        ['shParticle', 'shLung', 'shPancreas', 'shBreastPelvic'],
      ],
      ['配置许可证与排期', []],
      ['疗程及住院费用拆分', ['protonTime', 'bj', 'cd', 'yy']],
      ['报销路径', ['nhsa']],
      ['国际患者服务', []],
    ],
  ),
}
export type Project = keyof typeof research
export const researchSql = `CREATE TABLE IF NOT EXISTS partner_research(
 site text NOT NULL REFERENCES partner_sites(id),project text NOT NULL,field text NOT NULL,
 revision int NOT NULL DEFAULT 1,data jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(site,project,field));`
type Db = Pick<PoolClient, 'query'>
const iso = z.string().date()
const date = () =>
  new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
const edit = z
  .object({
    project: z.enum(['joint', 'spine', 'cart', 'particle']),
    site: z.string().regex(/^[a-z0-9-]{1,50}$/),
    field: z.string().max(60),
    revision: z.number().int().nonnegative(),
    data: z
      .object({
        note: z.string().trim().min(1).max(3000),
        source: z.string().trim().min(1).max(500),
        checked: iso,
        expires: iso,
        status: z.enum(['已核实', '估算数据', '存在冲突', '暂无可靠数据']),
      })
      .strict(),
  })
  .strict()
export async function saveResearch(db: Db, actor: string, input: unknown) {
  const { project, site, field, revision, data } = edit.parse(input)
  if (
    !research[project].some(([name]) => name === field) ||
    data.checked > date() ||
    data.expires < data.checked
  )
    throw new ExpertError(
      400,
      'INVALID_FIELD',
      '请检查项目、核查时间和有效期。',
    )
  const result = await db.query(
    revision === 0
      ? 'INSERT INTO partner_research(site,project,field,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING revision'
      : 'UPDATE partner_research SET data=$4,revision=revision+1,updated_at=now() WHERE site=$1 AND project=$2 AND field=$3 AND revision=$5 RETURNING revision',
    revision === 0
      ? [site, project, field, data]
      : [site, project, field, data, revision],
  )
  if (!result.rows.length)
    throw new ExpertError(409, 'STALE_RECORD', '该项已有更新，请刷新后再编辑。')
  await db.query(
    "INSERT INTO expert_audit(actor_id,action,resource_id,metadata) VALUES($1,'research_save',$2,$3)",
    [actor, site, { project, field, revision: result.rows[0].revision }],
  )
  return result.rows[0]
}
export async function readAnchor(key: Key, dir = dataDir()) {
  try {
    const state = JSON.parse(await readFile(join(dir, key + '.json'), 'utf8'))
    const item = state.lastGood
    if (
      !item ||
      item.id !== key ||
      !['changed', 'ok', 'recovered'].includes(state.status) ||
      !/^[a-f0-9]{64}$/.test(item.digest)
    )
      return null
    const age = Date.now() - Date.parse(item.checkedAt)
    if (!Number.isFinite(age) || age < 0 || age > 6 * 3600_000) return null
    const monitor = monitorIds.find((id) => id === key)
    if (monitor) {
      if (!approvedReference(monitor, item.url) || !item.summary) return null
      return {
        key,
        url: item.url,
        summary: item.summary,
        checkedAt: item.checkedAt,
      }
    }
    if (!Object.hasOwn(sources, key)) return null
    const id = key as SourceId
    if (
      !approvedUrl(id, item.url) ||
      !valid(id, undefined, item.validThrough) ||
      !complete(id, item) ||
      !plausible(item)
    )
      return null
    return {
      key,
      url: item.url,
      summary: sources[id].name + ' · ' + sources[id].scope,
      checkedAt: item.checkedAt,
    }
  } catch {
    return null
  }
}
export async function researchIndex(db: Db) {
  const records = (
    await db.query('SELECT * FROM partner_research ORDER BY project,field,site')
  ).rows
  const keys = [
    ...new Set(
      Object.values(research).flatMap((items) =>
        items.flatMap(([, ids]) => ids),
      ),
    ),
  ]
  const references = (
    await Promise.all(keys.map((key) => readAnchor(key)))
  ).filter((v) => v !== null)
  return {
    research,
    references,
    records: records.map((row) => ({
      ...row,
      status: row.data.expires < date() ? '已过期' : row.data.status,
    })),
  }
}
