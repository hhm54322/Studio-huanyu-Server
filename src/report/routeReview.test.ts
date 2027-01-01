import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseExchange,reportExchange,cnyPerUsd,convertUsd} from './pricing/exchange.js'
import {reconcileRoutePrices} from './routeReview.js'
import type {GeneratedReport} from './types.js'

type Report=GeneratedReport['aning']
const rates=reportExchange()
const feed=(rates:string)=>({
  checkedAt:'2026-12-29T10:53:24.000Z',digest:'2'.repeat(64),
  doc:"<gesmes:Envelope>European Central Bank<Cube time='2026-12-28'>"+rates+"</Cube></gesmes:Envelope>",
})
const xml=Object.entries(rates.perEuro).filter(([code])=>code!=='EUR')
  .map(([currency,num])=>"<Cube currency='"+currency+"' rate='"+num+"'/>").join('\n')

test('require a complete, unique fixing of the same date from the daily publication',()=>{
  assert.deepEqual(parseExchange(feed(xml)).perEuro,rates.perEuro)
  assert.deepEqual(parseExchange({...feed(xml),checkedAt:'2027-01-28T12:00:00.000Z'}).perEuro,rates.perEuro)
  assert.equal(cnyPerUsd(rates),6.6831)
  assert.deepEqual(convertUsd([1000,5000],'USD',rates),[1000,5000])
  assert.equal(convertUsd([12,500],'XXX',rates),null)
  assert.equal(convertUsd(null,'USD',rates),null)
  for(const invalid of [feed(''),feed(xml+xml),feed(xml+"<Cube time='2026-12-27'/>"),
    feed(xml.replace('173.58','0')),feed(xml.replace('CNY','CNH')),
    {...feed(xml),checkedAt:'2026-12-20T12:00:00.000Z'},{...feed(xml),checkedAt:'invalid'}])
    assert.throws(()=>parseExchange(invalid))
  const prior={...rates,day:'2026-12-24',perEuro:{...rates.perEuro,USD:1.09}}
  assert.equal(reportExchange(prior).perEuro.USD,1.09)
})
const row=(country:string,currency:string,local:number[],method='Specialist consultation')=>({
  country,currency,method,local,usd:[150,380],experience:'Outpatient',scores:[3,null,null,null,null],
})
const sample=(...others:ReturnType<typeof row>[])=>({
  budget:{standard:'Visit',alternative:'Review',alternativeCny:[100,200],medical:[{cny:[100,200]}]},
  world:{routes:[row('China','CNY',[100,200]),row('China','CNY',[500,600]),...others]},
}) as unknown as Report
test('derive both USD bounds from one currency source, preserving billed local amounts',()=>{
  const a=sample(row('新加坡','SGD',[80000,180000]),row('Singapura','SGD',[150000,300000]),
    row('Japão','JPY',[3000000,8000000]),row('Jepun','JPY',[5000000,15000000]))
  reconcileRoutePrices(a,rates)
  assert.equal(a.rate,6.6831)
  assert.deepEqual(a.world.routes[2].local,[80000,180000])
  assert.deepEqual(a.world.routes[2].usd,[80000,180000].map(v=>Math.round(v*1.0677/1.3892)))
  assert.deepEqual(a.world.routes[4].usd,[3000000,8000000].map(v=>Math.round(v*1.0677/173.58)))
  const once=structuredClone(a)
  reconcileRoutePrices(a,rates)
  assert.deepEqual(a,once)
})
test('do not use a different currency, deposit, public coverage, free lower bound or a remote visit as a full self-pay visit',()=>{
  for(const r of [row('United States','JPY',[500,1200]),row('Inggris','GBP',[0,200]),
    row('United Kingdom','GBP',[50,200],'NHS assessment'),
    row('Singapore','SGD',[5000,900],'Consultation'),row('Japan','JPY',[2000,5000],'Clinical trial'),
    row('Japan','JPY',[3000000,6000000],'Proton or carbon ion therapy'),
    row('新加坡','SGD',[30000,60000],'IMRT（按需要联合化疗）'),
    row('US','USD',[250,400]),row('Jepang','JPY',[500,5000],'Appointment deposit'),
    {...row('UK','GBP',[400,800],'First specialist assessment and records review'),experience:'You can start remotely.'}]){
    const a=sample(r)
    reconcileRoutePrices(a,rates)
    assert.equal(a.world.routes[2].local,null,r.method)
    assert.equal(a.world.routes[2].usd,null)
    assert.equal(a.world.routes[2].scores[0],null)
  }
})
test('a missing primary cost is not filled by an opaque estimate abroad',()=>{
  const a=sample(row('Japan','JPY',[1000000,5000000],'Treatment course'),row('Japan','JPY',[20000,50000]))
  a.budget.medical[0].cny=null
  reconcileRoutePrices(a,rates)
  assert.equal(a.world.routes[2].usd,null)
  assert.deepEqual(a.world.routes[3].local,[20000,50000])
})

test('keep one evaluation, never assign one range to competing or optional procedures',()=>{
  for(const method of [
    '上颌穿颧或穿翼复杂种植','保乳/乳房切除+前哨淋巴结活检±重建',
    'Zygomatic or pterygoid implants','Mastectomy with or without reconstruction',
    'Ressecção minimamente invasiva ou assistida por robô','Mastectomia ± reconstrução',
    'Operasi terbuka atau laparoskopi','Pembedahan dengan atau tanpa rekonstruksi',
  ]){
    const a=sample(row('Japan','JPY',[850000,900000],method))
    reconcileRoutePrices(a,rates)
    assert.equal(a.world.routes[2].local,null,method)
    assert.equal(a.world.routes[2].usd,null,method)
  }
  for(const method of ['骨科或运动医学初诊','Consultation to compare grafting or implants',
    'Avaliação de alternativas','Konsultasi endokrinologi + HbA1c/TSH','Penilaian awal']){
    const a=sample(row('Japan','JPY',[30000,40000],method))
    reconcileRoutePrices(a,rates)
    assert.deepEqual(a.world.routes[2].local,[30000,40000],method)
  }
})
