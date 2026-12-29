import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from './aningBudget.js'
import { applyOptionalRates } from './pricing/optional.js'
import { optionalVocabulary } from './pricing/optionalServices.js'
import { prices, verifyPrices } from './pricing/chargeCatalog.js'
import { registry, serviceRates } from './pricing/unitLabels.js'
import type { Evidence } from './pricing/catalog.js'

type Quote = Parameters<typeof applyOptionalRates>[0]
type Row = Quote['medical'][number]
const line = (item:string, note='—'):Row => ({item,note,cny:null,billing:'conditional'})
const receipt = ():Evidence => ({status:'no_match',records:[],flags:[],missing:[]})
const languages = ['zh','en','id','ms','pt'] as const

for (const locale of languages) {
  test(locale+' · all optional units are independently traceable, reusable and non-additive',()=>{
    for (const [id,rate] of Object.entries(serviceRates)) {
      const main:Row={item:'A',cny:[100,500],note:'—'}
      const b:Quote={standard:'A',medical:[main],extras:[line(rate.name[locale])]}
      const evidence=receipt()
      applyOptionalRates(b,locale,evidence)
      assert.equal(b.extras!.length,1,id)
      assert.deepEqual(b.extras![0].cny,rate.cny,id)
      assert.equal(evidence.optionalPrices?.[0].unit,rate.unit,id)
      assert.equal(evidence.optionalPrices?.[0].url,registry[rate.source].url)
      assert.deepEqual(total(b.medical),[100,500])
      if(locale!=='zh') assert.doesNotMatch(JSON.stringify(b.extras),/\p{Script=Han}/u)
      const snapshot=structuredClone({b,evidence})
      applyOptionalRates(b,locale,evidence)
      assert.deepEqual({b,evidence},snapshot,id)
    }
    const names=optionalVocabulary('Dental work, hip replacement, CAR-T, IMRT, cataracts',locale)!
    assert(names.includes(serviceRates.scaling.name[locale]))
    assert(names.includes(serviceRates.oct.name[locale]))
    assert(!names.includes(serviceRates.vincristine.name[locale]))
  })
}
test('split only the purchased units and preserve the non-drug basis of the core estimate',()=>{
  const rows:[string,string,string,number[]][]=[
    ['牙科种植','植骨或上颌窦提升','zh',[1231,3033]],
    ['牙科种植','临时义齿或重衬','zh',[80,20]],
    ['右眼视力下降','OCT与视野检查','zh',[180,100]],
    ['鼻咽癌','同步化疗','zh',[57.76,5]],
    ['前列腺癌','联合内分泌治疗药物','zh',[1073.75]],
    ['Non-small cell lung cancer','Postoperative systemic therapy','en',[86]],
    ['Kanker paru','Terapi sistemik pasca operasi','id',[86]],
    ['Kanser paru-paru','Ubat khusus mahal selepas pembedahan','ms',[4966.2]],
    ['Câncer de fígado','Terapia sistêmica pré ou pós-cirúrgica','pt',[498]],
    ['Breast cancer','Perioperative targeted or systemic drugs','en',[5500,24.15]],
    ['胰腺占位','新辅助或辅助化疗药物及给药','zh',[18.9,5]],
    ['乳腺癌','靶向或内分泌治疗','zh',[5500,79.02]],
    ['CAR-T for relapsed B-ALL','Bridging or salvage therapy before CAR-T','en',[153.18]],
    ['CAR-T','Tocilizumab and severe CRS or ICANS management','en',[830]],
    ['Transplant','ICU and advanced life support','en',[300,15]],
    ['Hip replacement','Private room upgrade','en',[42]],
  ]
  for (const [standard,item,locale,amounts] of rows) {
    const b:Quote={standard,medical:[],extras:[line(item)]}
    applyOptionalRates(b,locale as typeof languages[number],receipt())
    assert.deepEqual(b.extras?.map(i=>i.cny),amounts.map(n=>[n,n]),item)
  }
})
test('an independent quote wins, a hypothetical product change or reserve cannot duplicate an actual charge',()=>{
  const product:Row={item:'CAR-T 细胞制剂',note:'—',cny:[1290000,1290000]}
  const b:Quote={standard:'CAR-T',medical:[product],extras:[
    line('院外CAR-T药品或特药通道'),line('Donor-derived or alternative product'),
    line('院外购药与特药','单独购买抗感染药物'),{...line('ICU bed'),cny:[900,1200]}]}
  applyOptionalRates(b,'zh',receipt())
  assert.deepEqual(b.extras?.map(x=>x.cny),[[26.45,26.45],[900,1200]])
  assert.deepEqual(total(b.medical),product.cny)
  const dental:Quote={standard:'种植手术',medical:[{...product,item:'术前CBCT'}],extras:[line('植骨评估预备金'),{...line('植骨手术'),cny:[3000,5000]}]}
  applyOptionalRates(dental,'zh',receipt())
  assert.deepEqual(dental.extras?.map(r=>r.item),['植骨手术'])
})
test('avoid wrong anatomy, unsupported strengths, fixed courses, different imaging or bundled services',()=>{
  for(const [standard,item,note] of [
    ['肺癌','靶向口服药物','按处方'],['Breast cancer','systemic drugs','paclitaxel 100 mg'],
    ['Hip replacement','Dysplasia reconstruction materials','already included'],
    ['Knee replacement','Bone graft','—'],['Lymphoma','PET/CT','PSMA scan'],
    ['Cataracts','Coronary OCT','—'],['CAR-T','Bridging therapy','—'],
    ['B-ALL CAR-T','Bridging therapy before CAR-T','cytarabine'],
    ['CAR-T','Tocilizumab 400 mg for CRS','—'],['CAR-T','托珠单抗与CRS处理','400毫克'],
    ['Small cell lung cancer','Postoperative systemic therapy','—'],
    ['肺癌','额外影像或增强CT','—'],['Cancer','Treatment planning assessment package','—'],
  ]) {
    const b:Quote={standard,medical:[],extras:[line(item,note)]}
    applyOptionalRates(b,'en',receipt())
    assert.equal(b.extras![0].cny,null,item)
  }
})
test('the price verifier rejects an issuer, unit, pack, manufacturer or amount mismatch',()=>{
  const augment='骨小梁髋臼垫块G20/50-10TT0000014205个28000.00'
  verifyPrices('quzhou',augment)
  for(const changed of [augment+augment,augment.replace('个','盒'),augment.replace('G20','G30'),augment.replace('28000','2800')])
    assert.throws(()=>verifyPrices('quzhou',changed))
  const vial='顺铂注射液注射剂50ml:50mg1瓶/盒齐鲁制药有限公司盒57.76司库奇'
  assert.equal(Number(prices.cisplatin.check.exec(vial)?.[1]),prices.cisplatin.cny)
  assert(!prices.cisplatin.check.test(vial.replace('齐鲁','某某')))
  assert(!prices.cisplatin.check.test(vial.replace('1瓶','3瓶')))
})
