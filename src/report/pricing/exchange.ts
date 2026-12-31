import { z } from 'zod'
import { publicDocument } from './publicDocument.js'
import { SourceStore } from './refresh.js'

// One ECB publication per report. Amounts remain in the local billing
// currency. No rate is inferred from a model's pair of estimated ranges.
export const exchangeSource='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
const value=z.number().finite().positive()
export const exchangeSchema=z.object({
  source:z.literal(exchangeSource), day:z.string().date(), checkedAt:z.string().datetime(),
  digest:z.string().regex(/^[a-f0-9]{64}$/),
  perEuro:z.object({EUR:z.literal(1),CNY:value,USD:value,SGD:value,GBP:value,JPY:value}).catchall(value),
}).refine(x=>x.day<=x.checkedAt.slice(0,10) &&
  Date.parse(x.checkedAt)-Date.parse(x.day)<=8*86400000 &&
  Object.keys(x.perEuro).every(k=>/^[A-Z]{3}$/.test(k)))
export type Exchange=z.infer<typeof exchangeSchema>
// Published reference captured with the release. A validated later feed
// supersedes it for new reports. Stored reports keep their original fixing.
let latest=exchangeSchema.parse({
  source:exchangeSource,day:'2026-12-28',checkedAt:'2026-12-29T10:53:24.000Z',
  digest:'3bc4e1bded8cf7709513845836c16afb8b9a39d284fafc904ec67acc71422d11',
  perEuro:{EUR:1,USD:1.0677,JPY:173.58,CZK:24.518,DKK:7.4747,GBP:0.83538,HUF:365.85,PLN:4.443,
    RON:5.3487,SEK:11.2335,CHF:0.9237,ISK:135.60,NOK:10.6288,TRY:55.1446,AUD:1.6424,BRL:6.0621,
    CAD:1.5321,CNY:7.1355,HKD:8.3699,IDR:19696.93,ILS:3.55,INR:99.8255,KRW:1430.08,MXN:21.3089,
    MYR:4.4496,NZD:1.9853,PHP:68.815,SGD:1.3892,THB:36.345,ZAR:19.0743},
})
export function parseExchange({doc,checkedAt,digest}:Awaited<ReturnType<typeof publicDocument>>):Exchange {
  const days=[...doc.matchAll(/<Cube\s+time=['"](\d{4}-\d\d-\d\d)['"]\s*>/g)]
  if(days.length!==1 || doc.match(/<Cube\s+time=/g)?.length!==1 ||
      !doc.includes('European Central Bank') || !doc.trim().endsWith('</gesmes:Envelope>'))
    throw Error('Invalid daily reference')
  const perEuro:Record<string,number>={EUR:1}
  for(const [,code,n] of doc.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]\s*\/>/g)){
    if(Object.hasOwn(perEuro,code))throw Error('Repeated currency')
    perEuro[code]=Number(n)
  }
  return exchangeSchema.parse({source:exchangeSource,day:days[0][1],checkedAt,digest,perEuro})
}
const store = new SourceStore<Exchange>(undefined, undefined, undefined, (id, row) =>
  id === 'ecb-daily' && exchangeSchema.safeParse(row).success && row.day >= latest.day &&
  Date.now() - Date.parse(row.day) <= 8 * 86400000, 8 * 86400000)

export async function restoreExchange() {
  if (process.env.REPORT_PRICE_LOOKUP === 'false') return
  const saved = await store.get('ecb-daily')
  if (saved && saved.day >= latest.day) latest = saved
}

export async function refreshExchange() {
  const fresh = await store.refresh('ecb-daily', async () => parseExchange(await publicDocument(exchangeSource)))
  if (!fresh || fresh.day < latest.day) return null
  latest = fresh
  return fresh
}
export function reportExchange(saved?:Exchange){
  const prior=exchangeSchema.safeParse(saved)
  return prior.success && prior.data.day<=new Date().toISOString().slice(0,10)
    ? prior.data : structuredClone(latest)
}
export const cnyPerUsd=(fx:Exchange)=>Number((fx.perEuro.CNY/fx.perEuro.USD).toFixed(4))
export function convertUsd(local:[number,number]|null,currency:string,fx:Exchange):[number,number]|null{
  if(!local || !Object.hasOwn(fx.perEuro,currency))return null
  // Use the exact reference shown in the heading for every CNY amount.
  const divisor=currency==='CNY'?cnyPerUsd(fx):fx.perEuro[currency]/fx.perEuro.USD
  return [Math.round(local[0]/divisor),Math.round(local[1]/divisor)]
}
