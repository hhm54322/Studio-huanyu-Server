// Only public hospital URLs are requested. No application credentials or DB.
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { publishIndex, schedules } from '../src/partners/schedules.ts'

for (const [i, url] of schedules.entries()) {
  const { stdout } = await promisify(execFile)('curl', [
    '-qfsS', '--compressed', '--proto', '=https', '--retry', '2',
    '--max-time', '35', '--max-filesize', '7000000',
    '-A', 'Huanyu-Public-Tariff-Check/1.0', '-w', '\n%{http_code}', url,
  ], { maxBuffer: 7004096, timeout: 115000 })
  if (!stdout.endsWith('\n200')) throw Error('Unexpected schedule status')
  const content = publishIndex(url, stdout.slice(0,-4), new Date().toISOString())
  await writeFile(join(process.argv[2], 'clinic' + i + '.json'), content)
  console.log('Checked schedule', i, JSON.parse(content).index.rows.length)
}
