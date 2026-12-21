import { closePool } from '../db/pool.js'
import { transact, assert } from '../channel/db.js'
import { action } from '../channel/domain.js'

try {
  const email = process.env.ADMIN_EMAIL,
    pass = process.env.ADMIN_PASSWORD
  assert(email && pass, '请设置 ADMIN_EMAIL 和 ADMIN_PASSWORD')
  await transact(async (db) => {
    const admins = await db.sql.query(
      "SELECT id FROM channel_accounts WHERE doc->>'role'='admin' LIMIT 1",
    )
    assert(!admins.rowCount, '已有管理员，无需重复初始化')
    await action(
      db,
      { id: 'system', created: '', name: '系统', role: 'admin' },
      'user',
      {
        email,
        pass,
        name: '运营管理员',
        role: 'admin',
      },
    )
  })
  console.log('运营管理员已创建')
} finally {
  await closePool()
}
