import 'dotenv/config'
import { campaignSettings } from './preset.js'
import { change, pool, tx } from './storage.js'

// Dry run by default. Applying a plan requires the exact reviewed revision.
try {
  if (!process.env.WA_DATABASE_URL) throw Error('WA_DATABASE_URL required')
  await tx(async db => {
    const { settings, revision } = (await db.query('select revision,settings from wa_rules where id=1')).rows[0]
    const next = campaignSettings(settings)
    console.table(next.numbers.map(({ name, phone, routes, status, confirmed, weight }) =>
      ({ name, phone, routes: routes?.join(', ') || '全站通用', status, confirmed, weight })))
    console.log('原版本', revision, '目标模式为权重轮询')
    if (process.argv[2] !== '--apply') return
    if (String(revision) !== process.argv[3]) throw Error('版本已变更，请重新预览')
    if (next.numbers.slice(0, 4).some(n => !n.confirmed || n.status !== 'active'))
      throw Error('请先在接待后台完成四个号码的收发验证并启用')
    if (next.numbers.slice(4).some(n => n.status === 'active'))
      throw Error('还有其他启用中的接待账号，请先在后台核对接待范围')
    if (!await change(db, 'importRoutes', revision, next)) throw Error('请重新预览')
  })
} finally {
  await pool.end()
}
