import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PoolClient } from 'pg'
import { publishIndex, readIndex, schedules } from './schedules.js'
import { verifyPartners } from './verify.js'

const url = schedules[0]
const html = '<title>复旦大学附属肿瘤医院</title>' +
  Array.from({length:10}, (_,i) => '<tr><th>乳腺外科' + i + '</th><a>甲' + i + '</a></tr>').join('')
const at = new Date(Date.now() - 120000).toISOString()
const raw = publishIndex(url, html, at)
const source = (doc:string) => ({doc, checkedAt: new Date().toISOString(), digest:'a'.repeat(64)})

test('schedule index excludes names and rejects damage, stale or mismatched sources', () => {
  assert.ok(!raw.includes('甲'))
  assert.equal(readIndex(raw, url).rows.length, 10)
  assert.throws(() => readIndex(raw.replace('乳腺','胸部'), url))
  assert.throws(() => readIndex(raw, schedules[1]))
  assert.throws(() => readIndex(raw, url, Date.parse(at) + 6*3600000))
  assert.throws(() => readIndex(raw, url, Date.parse(at) - 1))
  assert.throws(() => publishIndex(url, html.replace('复旦大学','其他大学'), at))
  assert.throws(() => publishIndex(url, html.slice(0,90), at))
})

async function check(read:(url:string)=>Promise<ReturnType<typeof source>>){
  const updates:any[][]=[]
  const db = {query:async (_sql:string, params?:any[])=>{
    if(params)updates.push(params)
    return {rows:[{name:'甲1', department:'乳腺肿瘤中心', site:'shca', id:'sample'}]}
  }} as unknown as PoolClient
  const stats=await verifyPartners(db,read)
  return {stats, updates, rows:updates.map(p=>JSON.parse(p[0])[0])}
}

test('connection failure uses only a recent matching index with original date and source',async()=>{
  const direct=await check(async()=>source(html))
  const copy=await check(async u=>{
    if(schedules.includes(u))throw Object.assign(Error(),{code:35})
    assert(u.startsWith('https://raw.githubusercontent.com/hhm54322/Studio-huanyu-Server/public-schedules/'))
    return source(raw)
  })
  assert.equal(copy.stats[0].via,'scheduled-index')
  assert.deepEqual(copy.rows[0].facts,direct.rows[0].facts)
  assert.equal(copy.rows[0].facts.clinic,'乳腺外科1')
  assert.equal(copy.updates[0][2],url)
  assert.equal(copy.updates[0][3],at)
  assert.equal(copy.updates[0][4],readIndex(raw,url).digest)
  assert.equal(copy.rows[1].status,'来源异常')
})

test('a valid negative result or changed page cannot be overridden by the index',async()=>{
  let count=0
  const result=await check(async u=>{
    count++
    return source(u===url?html.replace('甲1','乙1'):'<title>其他</title>')
  })
  assert.equal(count,2)
  assert.deepEqual(result.rows.map(r=>r.status),['未检出','来源异常'])
})

test('certificate errors do not trigger alternate reads',async()=>{
  let count=0
  const result=await check(async()=>{count++;throw Object.assign(Error(),{code:60})})
  assert.equal(count,2)
  assert(result.stats.every(r=>!r.available))
})
