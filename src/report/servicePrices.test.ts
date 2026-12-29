import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from './aningBudget.js'
import { applyOptionalRates } from './pricing/optional.js'
import { verifyPrices } from './pricing/chargeCatalog.js'
import { registry, serviceRates } from './pricing/unitLabels.js'
import { matchesSchedule, pathways } from './pricing/pathways.js'
import { partnerEstimate, singleArchOffer } from './dentalKnowledge.js'
import type { Evidence } from './pricing/catalog.js'

type Quote = Parameters<typeof applyOptionalRates>[0]
type Row = Quote['medical'][number]
const line = (item:string, note='—'):Row => ({item,note,cny:null,billing:'conditional'})
const receipt = ():Evidence => ({status:'no_match',records:[],flags:[],missing:[]})
const cases = {
  zh:['同步化疗','普通病房住院','复杂穿翼或穿颧技术','术后辅助系统治疗药物','治疗计划评估','院外康复治疗','牙周基础治疗','额外PET-CT','眼部B超或眼眶影像','植骨或上颌窦提升','并发症或二次处理','术后复查与影像'],
  en:['Concurrent chemotherapy','General ward stay','Bridging or salvage therapy before CAR-T','Dysplasia-specific implant or augments','Treatment planning assessment','CAR-T eligibility baseline tests','ICU and advanced life support','Private room upgrade','Implant upgrade','Allogeneic transplant evaluation after CAR-T','Extra sessions beyond the assumed course','Tocilizumab and severe CRS or ICANS management'],
  id:['Terapi sistemik pasca operasi','Penanganan komplikasi','Rehabilitasi rawat jalan','Tes kelayakan','Evaluasi rencana pengobatan','Kamar pribadi','Pemeriksaan tambahan','Terapi periodontal','Perawatan intensif'],
  ms:['Rawatan sistemik tambahan','Ubat khusus mahal selepas pembedahan','Rawatan komplikasi atau jangka panjang','Penilaian perancangan rawatan','Ujian tambahan','Rawatan periodontal','Rawatan rapi','Pemulihan selepas discaj'],
  pt:['Exames complementares','Terapia sistêmica pré ou pós-cirúrgica','Manejo de complicação ou reintervenção','Avaliação do planejamento do tratamento','Tratamento periodontal','Reabilitação ambulatorial','Avaliação para transplante','Cuidados intensivos'],
}
for(const lang of Object.keys(cases) as (keyof typeof cases)[]){
  test(lang+' · changing diagnosis cannot convert the original service to a drug, test or procedure',()=>{
    for(const standard of ['CAR-T for relapsed B-ALL','膝关节置换 鼻咽癌 上颌牙种植','Lung and breast cancer, liver surgery','Hip replacement with prosthesis, IMRT']){
      const b:Quote={standard,medical:[{item:'Implant and consumables',cny:[1200,8000],note:'—'}],
        extras:cases[lang].map(s=>line(s,'MDT'))}
      const evidence=receipt()
      const before=structuredClone(b)
      applyOptionalRates(b,lang,evidence)
      assert.deepEqual(b,before)
      assert.equal(evidence.optionalPrices,undefined)
    }
  })
  test(lang+' · explicitly named matching procedures have traceable non-additive prices',()=>{
    for(const rate of [serviceRates.oct,serviceRates.cornea,serviceRates.field,serviceRates.adjust,serviceRates.endothelium]){
      const b:Quote={standard:'A',medical:[{item:'A',cny:[100,500],note:'—'}],extras:[line(rate.name[lang])]}
      const evidence=receipt()
      applyOptionalRates(b,lang,evidence)
      assert.deepEqual(b.extras![0].cny,rate.cny)
      assert.equal(evidence.optionalPrices?.[0].url,registry[rate.source].url)
      assert.equal(evidence.optionalPrices?.[0].original?.item,rate.name[lang])
      assert.deepEqual(total(b.medical),[100,500])
      if(lang!=='zh') assert.doesNotMatch(JSON.stringify(b),/\p{Script=Han}/u)
      const before=structuredClone({b,evidence})
      applyOptionalRates(b,lang,evidence)
      assert.deepEqual({b,evidence},before)
    }
  })
}
test('exact tests remain separate, a partly matched group stays intact, package conditions win',()=>{
  const b:Quote={standard:'牙科',medical:[],extras:[
    line('OCT与视野检查'),line('角膜内皮镜与角膜地形图'),
    line('血常规复查与肝功能'),line('植骨或引导骨再生'),
    line('临时义齿调整','先问清方案中是否已含此项，再确认是否需要另付。'),
    {...line('髋臼骨小梁垫块','G20/50-10'),billing:'replacement'},
    line('眼科OCT','双眼总价'), line('重症监护及救治'),
  ]}
  const e=receipt()
  applyOptionalRates(b,'zh',e)
  assert.deepEqual(b.extras?.map(v=>v.cny?.[0]??null),[180,100,80,80,null,null,null,null,null,null])
  assert.equal(b.extras?.[7].billing,'replacement')
  assert.equal(e.optionalPrices?.length,4)
  const first=structuredClone({b,e})
  applyOptionalRates(b,'zh',e)
  assert.deepEqual({b,e},first)
})
test('saved quotes remain independent unless the quoted scope contradicts the billed item',()=>{
  const b:Quote={standard:'A',medical:[],extras:[
    {...line('同步化疗','每瓶，仅药价'),cny:[57.76,57.76]},
    {...line('ICU and advanced life support','Per bed-day'),cny:[300,300]},
    {...line('住院','按本次实际住院账单'),cny:[12000,20000]},
    {...line('Implant upgrade','full price'),cny:[3000,5000]},
    {...line('Treatment planning assessment','one separate international expert visit'),cny:[1000,4000]},
  ]}
  applyOptionalRates(b,'zh',receipt())
  assert.deepEqual(b.extras?.map(v=>v.cny),[null,null,[12000,20000],null,null])
})
test('expired automatic selections cannot be restored as independent quotes on repeated reads',()=>{
  const b:Quote={standard:'A',medical:[],extras:[{...line('穿颧种植体植入术','历史手术费'),cny:[1500,1500]}]}
  const evidence=receipt()
  evidence.optionalPrices=[{item:'穿颧种植体植入术',unit:'zygoma',source:'nmgDental',date:'2021',url:'https://www.nmgsyy.cn/plate_page.html?id=2153',cny:[1500,1500]}]
  for(let i=0;i<2;i++){
    applyOptionalRates(b,'zh',evidence)
    assert(!b.extras?.some(x=>x.cny))
    assert.equal(evidence.optionalPrices,undefined)
  }
})
test('the public source excludes arch quotations, single prices cannot activate a complex partner estimate',()=>{
  const s='上海鼎植口腔 发布时间：2026-04-02 方案四：疑难复杂型（需要穿颧穿翼技术）种植体：专用穿颧/穿翼种植体牙冠：根据情况定制 总价：单颗30000元起，半口/全口另议 以上价格不含植骨费用'
  assert(matchesSchedule(pathways.dingzhiScope,s))
  for(const x of ['单颗','30000','另议','元起','不含植骨','上海','2026-04-02'])assert(!matchesSchedule(pathways.dingzhiScope,s.replace(x,'变更')))
  assert(!Object.hasOwn(registry,'dingzhiScope'))
  for(const name of ['穿翼','穿颧','VIIV','pterygoid','zigomático','zygomatic']){
    const term='单颌种植即刻负重 '+name
    assert.equal(singleArchOffer(term),undefined)
    assert.equal(partnerEstimate(term),undefined)
  }
})
test('price parsing binds a material to its own model and unit',()=>{
  const s='骨小梁髋臼垫块G20/50-10TT0000014205个28000.00'
  verifyPrices('quzhou',s)
  for(const changed of [s+s,s.replace('个','盒'),s.replace('G20','G30'),s.replace('28000','2800')])assert.throws(()=>verifyPrices('quzhou',changed))
})
test('a specific method, time, or separate charge needs its own evidence',()=>{
  const b:Quote={standard:'Consultation',medical:[],extras:[
    line('Repeat blood count','Assess anemia'),
    line('Simple oral bone graft','If needed'),
    line('Outpatient exercise therapy','145 minutes'),
    line('Repeat CT without contrast','two regions'),
    line('复查CT平扫','一次两个部位'),
    line('Konsultasi ulang spesialis','kontrol'),
    {...line('Denture adjustment','Included in the package'),cny:[20,20]},
    line('五分类血常规','另计'),
    line('Simple oral bone graft','Surgical fee only, materials excluded'),
    line('Outpatient exercise therapy','45 minutes'),
    line('CT ulang tanpa kontras','dua bagian'),
    line('Repetição de TC sem contraste','duas regiões'),
  ]}
  const e=receipt()
  applyOptionalRates(b,'en',e)
  assert.deepEqual(b.extras?.map(r=>!!r.cny),[false,false,false,false,false,false,false,true,true,true,false,false])
  assert.equal(e.optionalPrices?.length,3)
})
