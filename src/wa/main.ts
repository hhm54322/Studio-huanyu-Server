import 'dotenv/config'
import { setup, pool, deliver } from './storage.js'
import { appFor, account } from './app.js'
await setup()
if (process.argv[2] === 'account') {
  await account(process.argv[3], process.env.WA_PASSWORD || '')
  await pool.end()
} else {
  const app = await appFor(process.env.WA_ORIGIN || 'https://huanyumedical.com')
  await app.listen({ host: '127.0.0.1', port: Number(process.env.WA_PORT || 3096) })
  const tick = () => void deliver().catch(() => console.error('WA mail queue unavailable'))
  const timer = setInterval(tick, 15000)
  tick()
  const shutdown = async () => {
    clearInterval(timer)
    await app.close()
    await pool.end()
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}
