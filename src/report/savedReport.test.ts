import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeView } from '../partners/freeView.js'
import { consultationBudget, contradictoryRoute } from './comparisonScope.js'
import { needsVisitReferences } from './savedReport.js'
import { matchesReference } from './pricing/references.js'
import { sectionConflict } from './serviceScope.js'

const general = {
  id: 'consultationArrival', url: 'https://chinamedservices.com/china-medical-visa-faq/',
  digest: 'a'.repeat(64), checkedAt: '2026-12-28T00:01:00Z',
  planningDays: [2, 4] as [number, number], summary: 'test', summaryEn: 'test',
}
function fixture(status = 'insufficient') {
  return {
    score: 65, aning: {
      rate: 7.2,
      budget: {
        disease: '心房占位', standard: '心房占位评估与外科会诊', alternative: '手术',
        score: null, scoreBasis: { version: 4, status },
        standardNote: '仅含评估与检查，不含手术', uncertainty: '', reminders: ['总预算待核'],
        medical: [{item:'门诊会诊',cny:[720,1440]}, {item:'开胸心房占位切除',cny:[7200,14400]}],
      },
      world: { routes: [{country:'中国',method:'心房占位评估与外科会诊',tech:'会诊',local:[7920,15840]}] },
      team: {hospitals:['北京','北京','广州'].map(city=>({city,name:'待核实',doctors:[]})),
        timeline:[{}, {title:'抵达后',time:'抵沪后就诊'}]},
    },
  }
}

test('public replay separates disputed charges, reconciles price, recomputes a resource score without changing its source', () => {
  const origin = fixture()
  const view = freeView(origin, 'zh', [], [general]) as any
  assert.equal(view.aning.rate,6.6831)
  assert.deepEqual(view.aning.world.routes[0].usd,[108,215])
  assert.equal(view.aning.budget.medical.length,1)
  assert.equal(view.aning.budget.extras?.length ?? 0,0)
  assert.equal(view.aning.budget.schedule.reviewOnly,true)
  assert.equal(view.aning.budget.firstVisit,'抵达后约2–4天')
  assert.doesNotMatch(view.aning.team.timeline[1].time,/抵沪/)
  assert.equal(view.score,5)
  assert.equal(view.aning.budget.scoreBasis.focus,'resources')
  assert.equal(view.aning.budget.factors.technology,0)
  assert.equal(view.aning.team.hospitals.length,2)
  assert.deepEqual(origin,fixture())
})

test('a warning keeps planning conditional on safe travel and rejects a different source', () => {
  assert.equal(needsVisitReferences(fixture('urgent')),true)
  const current=fixture('urgent')
  current.aning.team.timeline.push({}, {})
  const result=freeView(current,'zh',[],[general]) as any
  assert.ok(result.aning.alert)
  assert.equal(result.score,0)
  assert.equal(result.aning.budget.scoreBasis.focus,'hold')
  assert.equal(result.aning.budget.firstVisit,'抵达后约2–4天')
  assert.match(result.aning.team.timeline[0].time,/医生确认适合出行/)
  for (const [source,ref] of [[fixture('mismatch'), general],[fixture(),{ ...general,url:'https://example.invalid' }]] as const) {
    const result = freeView(source, 'zh', [], [ref]) as any
    assert.equal(result.aning.budget.firstVisit,undefined)
  }
})

test('do not compare swapped or mutually exclusive procedures, or treat an alternative as primary', () => {
  for(const [x,y] of [['全髋置换','全膝置换'],['质子','重离子'],['IMRT','肺叶切除'],['单颗种植','All-on-6'],['All-on-4','All-on-6'],['CAR-T','造血干细胞移植'],['腰椎融合术','单纯减压'],['CABG','PCI']]) {
    assert.equal(contradictoryRoute(x,y),true)
    assert.equal(contradictoryRoute(y,x),true)
    assert.equal(contradictoryRoute(x+'与'+y,x),false)
    assert.equal(contradictoryRoute(x,'不含'+y),false)
  }
  assert.equal(contradictoryRoute('CABG','PCI sebagai alternatif'),false)
  const origin = fixture()
  origin.aning.world.routes[0].tech = '肺叶切除'
  origin.aning.world.routes[0].method = origin.aning.budget.standard = 'IMRT'
  const a=(freeView(origin,'zh') as any).aning
  assert.equal(a.world.routes[0].usd,null)
  assert.deepEqual(a.budget.medical[0].cny,[720,1440])
})

test('itemisation distinguishes consultation, planning, and treatment', () => {
  const classify = (standard:string,standardNote:string,item:string) =>
    consultationBudget({standard,standardNote,medical:[{item,cny:[1,2]}]})
  assert.equal(classify('颅内病变切除评估','不含手术','影像复核'),true)
  assert.equal(classify('CAR-T细胞治疗评估','仅含评估与筛查','血液检查'),true)
  assert.equal(classify('质子放疗评估与疗程情景','不含手术','质子放疗照射'),false)
  assert.equal(classify('单颗种植评估','含种植','种植体及基台'),false)
  assert.equal(sectionConflict('team',{standardNote:'不含上颌窦提升'},'下颌单颌种植'),'')
  assert.ok(sectionConflict('team',{item:'上颌窦提升'},'下颌单颌种植'))
})

test('specialty lookup covers initial priority terms without treating generic symptoms as diagnoses', () => {
  for(const term of ['髋骨关节炎','股骨头坏死','髋关节发育不良','创伤性关节炎']) {
    assert.ok(matchesReference('imsJoint',term))
  }
  for(const term of ['类风湿关节炎','Rheumatoid arthritis']){
    assert.equal(matchesReference('imsJoint',term),false)
    assert.equal(matchesReference('imsRheumatology',term),true)
    assert.equal(matchesReference('btRheumatology',term),true)
  }
  assert.equal(matchesReference('imsJoint','类风湿关节炎，评估膝关节置换'),true)
  for(const term of ['B细胞急性淋巴细胞白血病','多发性骨髓瘤','T细胞恶性肿瘤']) {
    assert.ok(matchesReference('imsBlood',term))
  }
  assert.ok(matchesReference('btGyn','宫颈癌'))
  assert.ok(matchesReference('shParticle','重离子治疗'))
  assert.equal(matchesReference('imsJoint','疲劳'),false)
  assert.equal(matchesReference('imsBlood','血糖高'),false)
  assert.ok(matchesReference('agingAssessment','衰老干预'))
  assert.equal(matchesReference('agingAssessment','细胞治疗，衰老干预'),false)
})

test('assessment qualifiers preserve the original paired assessment price on the first read',()=>{
  const draft=fixture()
  Object.assign(draft.aning.budget,{
    standard:'腰椎椎间孔镜微创减压',standardNote:'按公立三级医院普通部自费、仅评估口径估算；含门诊阅片与术式适配评估，不含手术、住院、麻醉与耗材。',
    medical:[{item:'门诊评估与阅片',note:'按次',cny:[800,1200]}],
    alternative:'腰椎单节段减压融合内固定',alternativeCny:[1000,2000],
    alternativeNote:'仅评估口径；含门诊评估与术式判断，不含手术与内固定耗材。',
  })
  draft.aning.world.routes=[draft.aning.budget.standard,draft.aning.budget.alternative].map(method=>({
    country:'中国',method,tech:'手术',local:[800,1200],currency:'CNY',scores:[null,null,null,null,null],
  }))
  const a=freeView(draft,'zh',[],[general]) as any
  const b=freeView(a,'zh',[],[general]) as any
  assert.match(a.aning.world.routes[1].method,/仅评估/)
  assert.deepEqual(a.aning.world.routes[1].local,[1000,2000])
  assert.deepEqual(a.aning.world.routes[1],b.aning.world.routes[1])
})

test('assessment and tests never take a procedure title or a foreign procedure price in either direction',()=>{
  for(const [locale,standard,opinion,scan,surgery,alt] of [
    ['en','Routine shoulder replacement','Orthopedic second opinion','Shoulder MRI','Complex shoulder surgery','Standard review. Excludes treatment and complications.'],
    ['zh','常规髋关节置换','骨科第二诊疗意见','髋关节影像检查','复杂髋关节置换手术','按同一自费范围，不含治疗和并发症处理。'],
  ] as const) {
    const zh=locale==='zh'
    const medical=[{item:opinion,cny:[600,800],note:opinion},{item:scan,cny:[300,900],note:scan}]
    const budget={standard,standardNote:alt,alternative:surgery,alternativeNote:alt,alternativeCny:[6500,8800],
      standardDescription:standard,alternativeDescription:surgery,disease:'QA',uncertainty:'',reminders:[],medical,extras:[]}
    assert.match(sectionConflict('budget',budget,''),/评估/)
    const routes=[standard,surgery,standard,surgery].map((method,i)=>({
      country:i<2?zh?'中国':'China':zh?'美国':'United States',method,tech:method,currency:i<2?'CNY':'USD',
      local:i===0?[900,1700]:[6500,8800],usd:[600,850],scores:[1,2,3,4,5]}))
    const raw={aning:{budget,rate:7,team:{hospitals:[],timeline:[]},world:{routes,interpretation:[]}}}
    const original=structuredClone(raw)
    const first=freeView(raw,locale) as any
    assert.deepEqual(raw,original)
    const result=freeView(first,locale) as any
    for(const {aning:{budget:b,world:w}} of [first,result]){
      assert.match(b.standard,/第二诊疗意见|Second opinion/)
      assert.deepEqual(b.medical.map((r:any)=>r.cny),[[600,800],[300,900]])
      assert.equal(b.schedule.reviewOnly,true)
      assert.deepEqual(w.routes[0].local,[900,1700])
      assert.equal(w.routes[0].method,b.standard)
      assert.equal(b.alternativeCny,null)
      for(const row of w.routes.slice(1)) {
        assert.equal(row.usd,null)
        assert.equal(row.local,null)
      }
      assert(!JSON.stringify([b.guide,w.interpretation,b.standardDescription,b.alternativeNote,b.costAdvice]).includes(surgery))
    }
  }
})
