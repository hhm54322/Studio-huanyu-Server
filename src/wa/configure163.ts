// Run over SSH as the service account. Input must come from a pipe, never argv.
import { pool, tx } from './storage.js'
import { seal, transport, senderSchema } from './smtp.js'
async function configure() {
  if (process.stdin.isTTY || !process.env.WA_MAIL_KEY || !process.env.WA_DATABASE_URL) throw Error()
  let raw = ''
  for await (const chunk of process.stdin) {
    raw += chunk
    if (raw.length > 768) throw Error()
  }
  const [user, password] = raw.trim().split(/\r?\n/)
  if (!user.endsWith('@163.com')) throw Error()
  const sender = senderSchema.parse({ host: 'smtp.163.com', port: 465, user, from: user, password })
  const { config, secret } = seal(sender)
  const smtp = await transport(config, password)
  try {
    await smtp.verify()
  } finally {
    smtp.close()
  }
  await tx(async (db) => {
    await db.query('select id from wa_rules where id=1 for update')
    await db.query(
      'insert into wa_sender values(1,$1,$2) on conflict(id) do update set config=excluded.config,secret=excluded.secret',
      [config, secret],
    )
    await db.query("insert into wa_log(actor,action) values('运维','验证并更新告警发件服务')")
  })
  console.log('网易 SMTP 验证成功，发件服务已加密保存。')
}
try {
  await configure()
} catch {
  console.error('验证或保存失败，原设置未变。请检查客户端授权码和网易安全提示。')
  process.exitCode = 1
} finally {
  await pool.end()
}
