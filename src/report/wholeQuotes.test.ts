import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseBook,readBook,requestKey,wholeQuote,consistentReceipt,type Base } from './pricing/wholeQuotes.js'
import { checkSource,wholeSources } from './pricing/wholeSources.js'
import { applyOptionalRates } from './pricing/optional.js'
import type { Evidence } from './pricing/catalog.js'

const file='TEST ONLY · Complete rehabilitation course, excluded from package A'
const digest=createHash('sha256').update(file).digest('hex')
const scope={institution:'test-hospital',branch:'A',channel:'international',unit:'course',quantity:1,
  service:'post-op-rehab',inclusions:['all-sessions','consumables'],exclusions:['inpatient'],
  charge:'excluded',package:'test-A'}
const rate={scope,kind:'provider-quotation',cny:[125,175],locator:'p.1',exclusionLocator:'p.2',
  checked:'2025-06-01',effective:'2025-06-01',expires:'2099-01-01',document:'https://test.invalid/doc',digest}
const base:Base={standard:'A',medical:[{item:'Package A',note:'',cny:[1000,1000]}]}
const row={item:'Rehabilitation',note:'Full course',cny:null}
const approval={request:requestKey(base,row,'en','case'),scope,tariff:'test',review:'QA',validThrough:'2099-01-01'}
const data={tariffs:{test:rate},approvals:[approval]}
const items={en:'Post-discharge rehabilitation',zh:'出院后康复',pt:'Reabilitação após alta',
  id:'Rehabilitasi setelah pulang',ms:'Pemulihan selepas discaj'}
for(const lang of Object.keys(items) as (keyof typeof items)[]) {
  test(lang+' · only a reviewed whole service in the same package can supply both bounds',()=>{
    const line={...row,item:items[lang]}
    const a={...approval,request:requestKey(base,line,lang,'case')}
    const book=parseBook({...data,approvals:[a]})
    const q=wholeQuote(base,line,lang,'case',book)
    assert.deepEqual(q?.cny,[125,175])
    assert.equal(q?.url,'urn:sha256:'+digest)
    assert.equal(wholeQuote(base,line,lang,'case B',book),undefined)
    assert.equal(wholeQuote(base,{...line,note:'Two sessions'},lang,'case',book),undefined)
    assert.equal(wholeQuote({...base,standard:'B'},line,lang,'case',book),undefined)
    assert.equal(wholeQuote(base,line,lang,'case',parseBook({...data,approvals:[a,a]})),undefined)
    for(const change of [{institution:'B'},{branch:'B'},{channel:'ordinary'},{package:'test-B'},
        {inclusions:['one session']},{exclusions:[]},{quantity:2},{unit:'session'},{service:'physiotherapy'}]) {
      assert.throws(()=>parseBook({...data,approvals:[{...a,scope:{...scope,...change}}]}))
    }
    const b={...base,extras:[{...line,cny:[125,175] as [number,number]}]}
    const e:Evidence={status:'matched',records:[],missing:[],flags:[],optionalPrices:[{
      source:'test',url:'https://test.invalid/doc',unit:'course',digest,item:line.item,cny:[125,175],original:line}]}
    applyOptionalRates(b,lang,e,'case')
    assert.equal(b.extras[0].cny,null)
    assert.equal(e.optionalPrices,undefined)
  })
}
test('private documents must exist and match the approved digest',()=>{
  const dir=mkdtempSync(join(tmpdir(),'quote-test-'))
  try {
    mkdirSync(join(dir,'evidence'))
    const path=join(dir,'book.json')
    const doc=join(dir,'evidence',digest)
    writeFileSync(path,JSON.stringify(data))
    assert.throws(()=>readBook(path))
    writeFileSync(doc,'changed')
    assert.throws(()=>readBook(path))
    writeFileSync(doc,file)
    assert.deepEqual(wholeQuote(base,row,'en','case',readBook(path))?.cny,[125,175])
  } finally { rmSync(dir,{recursive:true,force:true}) }
})
test('explicit package exclusion, validity and same baseline are mandatory',()=>{
  for(const change of [{exclusionLocator:undefined},{effective:null},{expires:null},{cny:[120,80]},
      {document:wholeSources.dingzhi.url},{kind:'published-self-pay'}])
    assert.throws(()=>parseBook({...data,tariffs:{test:{...rate,...change}}}))
  const expired=parseBook({...data,tariffs:{test:{...rate,expires:'2025-06-02'}}})
  assert.equal(wholeQuote(base,row,'en','case',expired),undefined)
  const other={...scope,charge:'upgrade'}
  assert.throws(()=>parseBook({tariffs:{test:{...rate,scope:other}},approvals:[{...approval,scope:other}]}))
})
test('a changed hospital tariff or unit cannot silently update the knowledge base',()=>{
  const s='International Patients_Peking University People No.11 Xizhimen South Street Expert consultation: 1,000 – 4,000 RMB per visit. Inpatient ward (if needed): 1,000 – 1,500 RMB per day. Additional examination or treatment costs'
  checkSource(wholeSources.pkuph,s)
  for (const part of ['Xizhimen','4,000','per visit','per day','Additional examination'])
    assert.throws(()=>checkSource(wholeSources.pkuph,s.replace(part,'changed')))
  const book=parseBook({tariffs:{},approvals:[]})
  assert.deepEqual(Object.keys(book.tariffs).sort(),['pkuph-expert','pkuph-ward'])
  assert.equal(wholeQuote(base,row,'en','case',book),undefined)
})

test('unrelated issuers, reused locators and cross-channel lines cannot make up one order',()=>{
  const other={...row,item:'Mobility assessment'}
  const second={...scope,service:'mobility-assessment',unit:'visit',inclusions:['mobility']}
  const all=[row,other],b={...base,medical:all}
  function inspect(change:object,locator='p.3'){
    const revised={...second,...change}
    const book=parseBook({tariffs:{test:rate,two:{...rate,scope:revised,locator}},approvals:[
      {...approval,request:requestKey(b,row,'en','case')},
      {...approval,request:requestKey(b,other,'en','case'),scope:revised,tariff:'two'},
    ]})
    const receipts=all.map(item=>wholeQuote(b,item,'en','case',book)!)
    assert.ok(receipts.every(Boolean))
    assert.ok(receipts.every(v=>!JSON.stringify(v).includes('Identity')))
    return receipts.filter(v=>consistentReceipt(v,receipts))
  }
  assert.equal(inspect({}).length,2)
  for(const x of [{branch:'south'},{institution:'Another'},{channel:'self-pay'},{service:scope.service}])
    assert.equal(inspect(x).length,0)
  assert.equal(inspect({},'Ｐ.１').length,0)
})
test('an explicit payer or travel period cannot be overridden by an old quote approval',()=>{
  const check=(need:string,channel='international')=>{
    const service={...scope,channel}
    const a={...approval,scope:service,request:requestKey(base,row,'zh',need)}
    return wholeQuote(base,row,'zh',need,parseBook({tariffs:{test:{...rate,scope:service}},approvals:[a]}))
  }
  assert.ok(check('自费康复疗程'))
  assert.ok(!check('康复预算','insurance'))
  assert.ok(!check('医保报销后康复费用多少'))
  assert.ok(!check('治疗费用，计划于 2099年5月来华'))
  assert.ok(!check('以前实际支付的治疗费用，2025年3月的账单'))
  assert.throws(()=>parseBook({tariffs:{test:{...rate,scope:{...scope,exclusions:['ＣＯＮＳＵＭＡＢＬＥＳ']}}},approvals:[]}))
})
