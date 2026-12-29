import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyOptionalRates} from './pricing/optional.js'
import {matchesSchedule,pathways} from './pricing/pathways.js'
import {classifyCharges,chargeCopy} from './chargeScope.js'
import type {Evidence} from './pricing/catalog.js'
import {total} from './aningBudget.js'

type Quote=Parameters<typeof applyOptionalRates>[0]
const row=(item:string,amount?:number):Quote['medical'][number]=>({item,note:'—',cny:amount?[amount,amount]:null})
const history=():Evidence=>({status:'no_match',flags:[],records:[],missing:[]})
const samples={
  zh:['全髋置换','全髋置换套餐','标准假体','术前影像及化验复核','取出内固定物','假体升级差价','复查膝关节X线','复查血常规或复查CT','关节复诊','多学科会诊','免疫组化、FISH或再次活检','病历翻译或陪同口译','淋巴瘤'],
  en:['Total hip replacement','Hip package','Standard implant','Preoperative imaging and lab review','Hardware removal if required','Implant upgrade difference','Repeat knee X-rays','Repeat blood count or repeat CT imaging','Follow-up joint review','Written multidisciplinary opinion after material review','Added immunohistochemistry, FISH or repeat biopsy','Document translation or medical report interpretation','Possible lymphoma'],
  id:['Penggantian panggul total','Paket operasi','Implan standar','Pemeriksaan rutin praoperasi','Pelepasan alat fiksasi internal','Peningkatan implan','Rontgen lutut ulang','Hitung darah ulang atau CT ulang','Konsultasi ulang spesialis','Konsultasi multidisiplin','Imunohistokimia, FISH atau biopsi ulang','Terjemahan dokumen atau juru bahasa','Limfoma'],
  ms:['Penggantian pinggul penuh','Pakej pembedahan','Implan standard','Ujian rutin prapembedahan','Pembuangan alat fiksasi dalaman','Naik taraf implan','Sinar-X lutut ulangan','Kiraan darah ulangan atau CT ulangan','Lawatan susulan pakar','Konsultasi pelbagai disiplin','Imunohistokimia, FISH atau biopsi semula','Terjemahan rekod atau jurubahasa','Limfoma'],
  pt:['Artroplastia total do quadril','Pacote cirúrgico','Prótese padrão','Exames de rotina pré-operatórios','Retirada de material de fixação interna','Troca da prótese','Repetição de radiografia do joelho','Repetição de hemograma ou repetição de TC','Consulta de retorno','Consulta multidisciplinar','Imuno-histoquímica, FISH ou repetição de biópsia','Tradução de documentos ou intérprete','Linfoma'],
}
for (const lang of Object.keys(samples) as (keyof typeof samples)[]) {
  test(lang+' · the matched package absorbs routine tests and pairs both implant differences',()=>{
    const [standard,pack,implant,covered,removal,upgrade]=samples[lang]
    const b={standard,standardNote:'',alternative:'',alternativeNote:'',alternativeCny:null,costAdvice:'',
      medical:[row(pack,39000),{...row(implant),cny:[5896,7008] as [number,number]}],
      extras:[row(covered),row(removal),row(upgrade)]}
    const e=history()
    e.records.push({id:'zjuHip',url:'https://en.z2hospital.com',issuer:'ZJU',scope:'',date:'',checkedAt:'2026-01-01',validThrough:'2099-12-31',digest:'',
      items:[{method:'hip',source:'zjuHip',currency:'CNY',code:'Standard',amount:39000,unit:'case'}]})
    e.scenarios=[{item:implant,source:'hipSystem',unit:'system',date:pathways.hipSystem.date,url:pathways.hipSystem.url,quantity:1,cny:[5896,7008]}]
    const unrelated=structuredClone(b)
    classifyCharges(unrelated,[],chargeCopy[lang])
    assert.equal(unrelated.extras.length,3)
    classifyCharges(b,e.records,chargeCopy[lang])
    applyOptionalRates(b,lang,e)
    assert.deepEqual(b.extras.map(r=>r.cny),[[1081,1081],[919,2031]])
    assert.deepEqual(total(b.medical),[44896,46008])
    assert.match(b.extras[1].note,/7008 → 7927 \(\+919\).*5896 → 7927 \(\+2031\)/)
    b.medical[1].cny=[10000,10000]
    applyOptionalRates(b,lang,e)
    assert.equal(b.extras[1].cny,null)
  })
  test(lang+' · retain the requested scope rather than guessing a subtype for each mixed service',()=>{
    const [xray,repeat,visit,mdt,path,translation,disease]=samples[lang].slice(6)
    const b={standard:disease,medical:[row('A',300)],extras:[xray,repeat,visit,mdt,path,translation].map(item=>row(item))}
    const e=history()
    applyOptionalRates(b,lang,e)
    assert.equal(b.extras.length,6)
    assert.deepEqual(b.extras[0].cny,[32,32])
    assert.deepEqual(b.extras.slice(1).map(x=>x.item),[repeat,visit,mdt,path,translation])
    for(const i of [1,3,4,5]) assert.equal(b.extras[i].cny,null)
    assert.equal(e.optionalPrices?.length,b.extras.filter(r=>r.cny).length)
    assert.equal(e.scenarios,undefined)
    assert.deepEqual(total(b.medical),[300,300])
    const first=structuredClone({b,e})
    applyOptionalRates(b,lang,e)
    assert.deepEqual({b,e},first)
    if (lang!=='zh') assert.doesNotMatch(JSON.stringify(b),/\p{Script=Han}/u)
  })
}
test('do not substitute an unrelated price, lose a mixed component or override a quote',()=>{
  const items=['Repeat PET-CT','Repeat contrast-enhanced CT','Repeat blood chemistry','Blood count and renal function','Bone marrow biopsy','Repeat biopsy','Implant upgrade','Hardware removal','Repeat CT and MRI','FISH panel','FISH 3项','Translation from French','Document translation into Portuguese','Medical report interpretation','CT scan with contrast','Repeat CT of two regions','Repeat CT or unknown service']
  const b={standard:'Consultation',medical:[row('A',300)],extras:[...items.map(item=>row(item)),row('Repeat CT',798),{...row('Repeat blood count'),billing:'included' as const}]}
  const before=structuredClone(b)
  applyOptionalRates(b,'en',history())
  assert.deepEqual(b.extras.map(r=>[r.item,r.cny]),before.extras.map(r=>[r.item,r.cny]))
  assert.deepEqual(b.medical,before.medical)
})
test('a language direction is independent of locale and an existing quote takes priority',()=>{
  const b={standard:'',medical:[row('A',300)],extras:[row('Document translation'),row('Repeat pathology review or immunohistochemistry')]}
  const e=history()
  applyOptionalRates(b,'pt',e,'Chinese to English')
  assert.deepEqual(b.extras.map(r=>r.cny),[[470,470],[80,80],[110,110]])
  b.extras[0].cny=[540,540]
  applyOptionalRates(b,'pt',e)
  assert.deepEqual(b.extras[0].cny,[540,540])
  assert.equal(e.optionalPrices?.length,2)
})
test('quantity, unit or language changes must fail the tariff check',()=>{
  const s='012301010010000X线摄影成像部位/体位部位/体位32.00 012301020010000计算机体层成像(CT)平扫部位部位168.00'
  assert(matchesSchedule(pathways.gongqing,s))
  assert(!matchesSchedule(pathways.gongqing,s.replace('体位','全套')))
  assert(!matchesSchedule(pathways.gongqing,s.replace('168','188')))
  assert(!matchesSchedule(pathways.recordsTranslation,'中文译为英文,470元/千中文字 英文病历翻译为中文是220元/千英文词'))
})
