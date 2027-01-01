import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeBudgetDraft, total } from './aningBudget.js'
import { useSelfPayEpisode } from './archiveEstimates.js'
import type { Episode } from './pricing/episode.js'
import type { Evidence } from './pricing/catalog.js'
import { knownBudget } from './pricing/episodeBudget.js'
import { directMatch, episodeMatch } from './pricing/episodeMatch.js'
import { episodeLedger, postoperativeLimit } from './pricing/episodeLedger.js'
import { episodeSources, localEpisode, radiationRows, readEpisodeSource, refreshEpisodeSources } from './pricing/episodeSources.js'
import { pharmacyBill, readPharmacy, refreshPharmacy } from './pricing/pharmacy.js'
import { alignQuantity, extendedCharge, unresolvedRate } from './pricing/quantity.js'
import { detachUnsupported, incompatibleEstimate } from './pricing/rangeBasis.js'
import { insuredAmount, selfPayWording } from './pricing/selfPay.js'
import { requestedTests, selectTests } from './pricing/examScope.js'

const cn='我确诊了鼻咽癌，想来中国接受常规调强放疗，整个疗程大概多少钱？'
const en='I have stage I nasopharyngeal cancer and want IMRT in China. How much will my course cost?'
const digest='d'.repeat(64)
const line=(item:string,note:string,cny:[number,number]=[500,29000])=>({item,note,cny})
const make=(standard:string,...medical:Episode['medical']):Episode=>({
  standard,medical,standardNote:'',alternative:'',alternativeNote:'',alternativeCny:null,extras:[],costAdvice:'',
})
const scratch=async(run:()=>Promise<void>|void)=>{
  const saved=process.env.REPORT_SOURCE_DIR
  const dir=await mkdtemp(join(tmpdir(),'huanyu-fee-'))
  try{process.env.REPORT_SOURCE_DIR=dir;await run()}finally{
    if(saved===undefined)delete process.env.REPORT_SOURCE_DIR
    else process.env.REPORT_SOURCE_DIR=saved
    await rm(dir,{recursive:true,force:true})
  }
}
test('a paid quantity comes only from the particular charge, denomination and count',()=>{
  assert.deepEqual(extendedCharge([0.29,13.37],[3,5]),[0.87,66.85])
  assert.deepEqual(extendedCharge([1900,1900],[20,35],24),[38000,45600])
  for(const q of [[1.5,2],[0,12],[3,1],[1,Number.MAX_SAFE_INTEGER]] as [number,number][])
    assert.equal(extendedCharge([5,400],q),undefined)
  for(const [item,note,unit,quantity,lang] of [
    ['病房床位（每天）','普通床位费，不含用药。','day',4,'zh'],
    ['Home nursing','Nursing support for two nights.','nights',2,'en'],
    ['人工关节','双侧关节各一个。','joint',2,'zh'],
    ['Eye examination','Both eyes.','eye',2,'en'],
    ['复诊','3次复诊。','visit',3,'zh'],
    ['冠修复','2颗牙。','颗',2,'zh'],
    ['Treatment','For 6 cycles.','cycle',6,'en'],
  ] as const){
    const draft={medical:[{item,note,cny:null,unitCny:'[43.15,182.56]',unit,quantity:String(quantity)}]}
    normalizeBudgetDraft(draft,undefined,lang)
    const [row]=draft.medical
    assert.deepEqual(row.cny,[4315*quantity/100,18256*quantity/100])
    assert.equal(Object.hasOwn(row,'unitCny'),false)
    const once=structuredClone(draft)
    normalizeBudgetDraft(draft,undefined,lang)
    assert.equal(alignQuantity(draft.medical,lang),false)
    assert.deepEqual(draft,once)
  }
})
test('contradictory rates are isolated without overwriting any other amount',()=>{
  for(const overrides of [
    {note:'总计7天。'}, {unit:'month',note:'This is per day.'},{quantity:undefined},
    {quantity:-1},{unit:'eye',note:'single',item:'单眼检查'},{quantity:2,unit:'cycle',note:'for 3 cycles'},
    {unitCny:[1,2,3]},{note:'首日原价，之后半价。'},{note:'折扣后报价。'},
    {note:'Billed in USD'},{item:'IMRT'},{cny:[1,5]}, {unit:'unrecognized'},
  ]){
    const fixed=line('Assessment','One consultation.')
    const row={item:'Ward care',note:'Stay in a regular ward.',cny:null,unitCny:[50,700],unit:'day',quantity:5,...overrides}
    const draft={medical:[fixed,row]}
    normalizeBudgetDraft(draft,undefined,'en',true)
    assert.deepEqual(draft.medical[0],fixed)
    assert.equal(draft.medical[1].cny,null,JSON.stringify(overrides))
  }
  assert.equal(unresolvedRate(line('Bed fee per day','Scheduled trip length is 12 days.')),true)
  assert.equal(unresolvedRate(line('病房费','每天单价，不含药品。计划来华10天。')),true)
  assert.equal(unresolvedRate(line('住院','按本次住院合计，按日收费。')),false)
})
test('valid wide intervals remain intact, even on readback. Mixed endpoints and discounts do not',()=>{
  for(const [item,note] of [
    ['住院手术','下限按单眼，上限按双眼。'],
    ['Therapy','The low end covers 2 cycles. The high end covers 6 cycles.'],
    ['Operation','Based on a deposit quoted for the procedure.'],
    ['药费','费用参考多家医院报价。'],
    ['手术','下限为普通病房、上限为单人间。'],
    ['门诊','普通部或国际门诊预约一次。'],
    ['肿瘤手术','按肺叶或全肺切除计费。'],
    ['手术及麻醉','保乳或全切，是否重建会影响金额。'],
  ]){
    const b=make('Surgery',line(item,note),line('Consultation','One ordinary visit.'))
    assert.equal(incompatibleEstimate(b),true,note)
    assert.equal(detachUnsupported(b,'zh'),true)
    assert.equal(b.medical[0].cny,null)
    assert.deepEqual(b.medical[1].cny,[500,29000])
  }
  assert(insuredAmount('含赠药政策减免'))
  assert(insuredAmount('After patient assistance'))
  for(const note of ['一次住院，按实际手术时间和监护需要计价，不考虑赠药政策。','No discounts. One hospital admission.','全额自费，不含医保报销。']){
    const b=make('Surgery',line('Admission',note,[20000,250000]))
    assert.equal(incompatibleEstimate(b),false)
    assert.equal(detachUnsupported(b,'en'),false)
    assert.deepEqual(total(b.medical),[20000,250000])
  }
  for (const [note,expected] of [
    ['Excludes lab tests, an upgraded implant, international or VIP services and complications.',false],
    ['Excludes new scans, but includes international or VIP services.',true],
    ['不含术后复诊、药物及护理，国际部或特需门诊升级费用也未计入。',false],
    ['不含术后检查，但包含国际部或特需门诊。',true],
  ] as const) {
    const b=make('First visit',line('Visit','一次普通门诊。'))
    b.alternative='Surgery'
    b.alternativeCny=[25000,65000]
    b.alternativeNote=note
    assert.equal(incompatibleEstimate(b),expected,note)
  }
})
test('matching the requested tests does not add subsequent treatment or unrelated imaging',()=>{
  const example=(rows:Episode['medical']):Parameters<typeof selectTests>[0]=>({
    ...make('Tests and care',...rows),schedule:undefined,reminders:[],extras:[],firstVisit:'One visit.',next:'Arrange tests.',
  })
  for(const [request,lang,rows] of [
    ['松动的牙想查一下，做全口牙周检查加全景片大概要花多少钱？','zh',['牙周专科初诊','口腔全景片','牙周洁治','复查']],
    ['Please tell me the price for a full-mouth gum assessment and panoramic dental X-ray.','en',['Gum assessment','Panoramic X-ray','Scaling','Follow-up visit']],
    ['How much for an ECG and a complete blood count?','en',['ECG','CBC','Follow-up visit','Elective surgery']],
  ] as const){
    const b=example(rows.map((item,i)=>line(item,'One procedure.',[i+1,i+1])))
    assert(selectTests(b,lang,request),request)
    assert.deepEqual(total(b.medical),[3,3])
    assert.equal(b.medical.length,2)
    assert.equal(b.schedule?.dailyLiving,undefined)
  }
  for(const q of ['检查牙周系统和口腔全景片，还想做龈下刮治，多少钱？','Full-mouth gum assessment, OPG and scaling. How much?',
    'I had an MRI and a CBC. How much for surgery?','已有全口牙周检查和全景片结果，想比较治疗价格。'])
    assert.equal(requestedTests(q),undefined,q)
})
test('a line with another provider, currency or clinic cannot be silently added to an unrelated visit',()=>{
  for(const [one,two] of [[{facility:'A医院'},{facility:'B医院'}],[{channel:'普通部'},{channel:'international'}],
    [{note:'按甲医院公示价格计费。'},{note:'乙医院收费标准。'}],
    [{note:'Alpha Hospital: day case.'},{note:'Bravo Hospital: care.'}]]){
    const draft={medical:[{...line('Service A','One session.'),...one},{...line('Service B','One session.'),...two},
      line('Review','Review of patient records.')] as (Record<string,unknown>)[]}
    normalizeBudgetDraft(draft,undefined,'en',true)
    assert.deepEqual(draft.medical.map(v=>v.cny),[null,null,[500,29000]])
  }
  const same={medical:[{...line('First','One test.'),facility:'Alpha Hospital'},{...line('Second','One lab.'),facility:'Alpha Hospital'},
     {...line('Third','Independent quote.'),currency:'USD'}] as (Record<string,unknown>)[]}
  normalizeBudgetDraft(same,undefined,'en',true)
  assert.deepEqual(same.medical.map(v=>v.cny),[[500,29000],[500,29000],null])
})
test('coverage and gift programmes do not drive the gross drug budget; keep travel insurance untouched',()=>{
  assert.equal(selfPayWording('药价随厂家、规格、赠药和医保政策变化。','zh'),'药价随厂家、规格和实际用量变化。')
  assert.equal(selfPayWording('Drug prices vary with strength and insurance coverage.','en'),
    'Drug prices vary with strength and the quantity needed.')
  for(const [text,locale] of [['Actual costs depend on entry requirements and insurance coverage.','en'],
    ['本次自费，不含特需服务或医保报销。','zh'],['Does my insurance cover the medication?','en']])
    assert.equal(selfPayWording(text,locale),text)
})
test('an alternative imaging technique is not the upper endpoint of a different exam',()=>{
  for(const [name,note] of [
    ['分期检查（CT或 PET-CT）','PET-CT显著抬高上限。'],
    ['全身影像评估','常规胸腹CT或PET-CT按一种计，PET-CT取上限。'],
    ['头颈部增强 MRI','增强扫描与造影剂另计。'],
    ['Contrast-enhanced MRI','Excludes the contrast-enhanced scan.'],
    ['CT or MRI','The high end assumes an MRI.'],
  ]){
    const b=make('Follow-up visit',line('Visit','One session.'),line(name,note))
    assert(detachUnsupported(b,'en'),note)
    assert.equal(b.medical[1].cny,null)
    assert.deepEqual(b.medical[0].cny,[500,29000])
  }
  for(const [name,note] of [['增强CT','按一个部位，造影剂另计。'],['PET-CT','One scan at the high end of a quoted price list.'],
    ['Contrast-enhanced CT','The contrast agent is billed separately.']])
    assert(!detachUnsupported(make('Imaging',line(name,note)),'en'))
})
test('one institutional list and a separate clinical frequency, no regional maximum as an invoice',()=>scratch(()=>{
  for(const [request,lang] of [[cn,'zh'],[en,'en']] as const){
    const known=knownBudget(request,lang)
    assert(known)
    assert.deepEqual(total(known.budget.medical),[880+430+86+108+1680*33,880+430+86+108+1680*35])
    assert.equal(known.episode.basis.lines?.length,5)
    assert.equal(known.episode.basis.quantitySource?.digest,episodeSources.ordinaryNpcFractions.sha)
    assert.equal(known.episode.basis.digest,episodeSources.xhImrt.sha)
    const reopened=structuredClone(known.budget)
    assert(useSelfPayEpisode(reopened,lang,request,undefined,known.episode.basis))
    assert.deepEqual(reopened.medical,known.budget.medical)
    assert.deepEqual(total(reopened.medical),[56944,60304])
    assert.match(postoperativeLimit(lang==='zh') || '',/51,840/)
  }
  const exact=knownBudget(en.replace('IMRT','30 fractions of IMRT'),'en')
  assert(exact)
  assert.deepEqual(total(exact.budget.medical),[51904,51904])
  assert.equal(exact.episode.basis.quantitySource,undefined)
  for(const [q,language] of [[cn.replace('放疗，','放疗，共三十次，'),'zh'],[en.replace('IMRT','IMRT, 30 sessions,'),'en']] as const)
    assert.deepEqual(total(knownBudget(q,language)!.budget.medical),[51904,51904])
}))
test('clinical scope, previous treatment and named providers constrain eligibility even with an identical fee heading',()=>{
  const b=make('Conventional IMRT',line('Planning','First plan.'),line('IMRT delivery','One course.'))
  b.disease='Nasopharyngeal cancer'
  for(const suffix of [
    ' I want care at West China Hospital.',' This is recurrent disease.',' I need concurrent chemotherapy.',
    ' My plan includes IGRT.',' I already had radiotherapy.',' 70 Gy in 35 fractions.',
    ' My appointment is at a private clinic.',' I have a written quote.',' I want the delivery only.',
    ' I want proton therapy.',' 24 fractions billed with a cap.',' Compare two different treatment choices.',
  ]){
    const request=en+suffix
    assert.equal(directMatch(request),undefined,suffix)
    if(!/Compare/.test(suffix))assert.equal(episodeMatch(b,request),undefined,suffix)
  }
  for(const text of ['My father had nasopharyngeal cancer. How much does IMRT cost?',
    'I do not have nasopharyngeal cancer. What is the IMRT cost?',
    'I have confirmed breast cancer, what is the cost of IMRT?'])
    assert.equal(episodeMatch(b,text),undefined,text)
})
test('observed costs are marked as historical and never split, mark up, or pool study arms',()=>scratch(()=>{
  for(const [source,expected] of [
    ['pdAdmission',[115000,162000]],['vatsAdmission',[36145,36145]],['conservingAdmission',[35208.9,45860.3]],
  ] as const){
    for(const zh of [true,false]){
      const ref=episodeLedger({source},zh)!
      assert.match(ref.standard,/历史住院费参考|historical inpatient costs/)
      assert(ref.standardNote.includes(episodeSources[source].period))
      assert.equal(ref.medical.length,1)
      assert.deepEqual(total(ref.medical),expected)
      assert.equal(ref.basis.basis,source==='vatsAdmission'?'inpatient-mean':'inpatient-iqr')
      if(!zh)assert.doesNotMatch(JSON.stringify(ref.medical),/\p{Script=Han}/u)
    }
  }
  assert.equal(episodeLedger({source:'pdAdmission'},true)?.basis.median,135400)
  assert.equal(episodeLedger({source:'pdAdmission'},true)?.basis.digest,episodeSources.pdAdmission.sha)
  assert.deepEqual(total(episodeLedger({source:'bjWorkup'},false)!.medical),[1160,1160])
}))
test('a change to one tariff is verified and republished as a complete table, never spliced with stale entries',()=>scratch(async()=>{
  const table=(amount:number)=>'上海交通大学医学院附属新华医院 物价编码 项目名称 除外内容 单价<table>'+
    radiationRows.map(([code,name,unit],i)=>'<tr><td>'+code+'</td><td>'+name+'</td><td></td><td>'+unit+
      '</td><td>'+(i===4?amount:episodeSources.xhImrt.amounts[i])+'</td></tr>').join('')+'</table>'
  let calls=0
  const page=(doc:string)=>({doc,digest,checkedAt:new Date().toISOString()})
  assert.equal(readEpisodeSource('xhImrt',page(table(1500).replace('>次<','>日<'))),null)
  assert.equal(readEpisodeSource('xhImrt',page(table(1500).replace('<td></td>','<td>另付材料</td>'))),null)
  assert.equal(readEpisodeSource('xhImrt',page(table(1500)+table(1600))),null)
  await refreshEpisodeSources(async()=>{calls++;return page(table(1500))},['xhImrt'])
  assert.equal(calls,2)
  assert.deepEqual(total(knownBudget(cn,'zh')!.budget.medical),[51004,54004])
  assert.equal(calls,2)
  await refreshEpisodeSources(async()=>page('已撤回'),['xhImrt'])
  assert.equal(localEpisode('xhImrt'),null)
  assert.equal(knownBudget(cn,'zh'),undefined)
  await refreshEpisodeSources(async()=>{throw Object.assign(Error('timeout'),{code:'ETIMEDOUT'})},['xhImrt'])
  assert.equal(localEpisode('xhImrt'),null)
}))
test('pack price applies only to the identified product and number of packs, never a course',()=>scratch(()=>{
  const request='我只想算奥希替尼片 80mg×30片/盒，两盒多少钱？'
  const title='奥希替尼片'
  const b=make(title,line(title,'自费药品。'))
  const e:Pick<Evidence,'budgetBasis'>={}
  assert(pharmacyBill(b,e,request,'zh'))
  assert.deepEqual(b.medical[0].cny,[9932.4,9932.4])
  assert.equal(e.budgetBasis?.source,'hxPharmacy')
  assert(pharmacyBill(b,e,request,'zh'))
  assert.deepEqual(b.medical[0].cny,[9932.4,9932.4])
  const price='Full self-pay cost of two boxes of alectinib 150 mg, 224 capsules each?'
  const pills=make('Alectinib',line('Alectinib','Two packs.'))
  assert(pharmacyBill(pills,{},price,'en'))
  assert.deepEqual(total(pills.medical),[24599.68,24599.68])
  assert.doesNotMatch(JSON.stringify(pills.medical),/\p{Script=Han}/u)
  for(const q of ['80mg 30片/盒，3个月多少钱','40mg 30片/盒，2盒多少钱','80mg 30片/盒，2到3盒多少钱',
    '80mg 30片/盒，在上海瑞金医院2盒多少钱','80mg 30片/盒，每月2盒多少钱']){
    assert.equal(pharmacyBill(make(title,line(title,'')),{},title+q,'zh'),false,q)
  }
  assert.equal(pharmacyBill(make(title+'治疗全程',line(title,'药费和复诊')),{},request,'zh'),false)
  const row='<tr><td>1</td><td>甲磺酸奥希替尼片</td><td>80mg*30片</td><td>盒</td><td>阿斯利康</td><td>4999</td></tr>'
  const parse=(body:string)=>readPharmacy('hxPharmacy',{doc:'北京市朝阳区桓兴肿瘤医院 常用药品价格公示 维护日期：2026-12-10'+
    '<table><tr><td>序号</td><td>药品名称</td><td>规格</td><td>单位</td><td>厂家</td><td>价格（元）</td></tr>'+body+'</table>',digest,checkedAt:new Date().toISOString()})
  assert.equal(Object.values(parse(row)!.prices)[0],4999)
  assert.equal(parse(row+row),null)
  assert.equal(parse(row.replace('阿斯利康','另一厂家')),null)
  assert.equal(parse(row.replace('30片','14片')),null)
}))
test('withdrawing a package removes its prior amount, not a different medicine or a current bill',()=>scratch(async()=>{
  const request='我要自费买2盒奥希替尼片 80mg 30片/盒，药价是多少？'
  const title='甲磺酸奥希替尼片'
  const b=make(title,line(title,'两盒药品。'))
  const e:Pick<Evidence,'budgetBasis'>={}
  assert(pharmacyBill(b,e,request,'zh'))
  await refreshPharmacy(async()=>({doc:'撤回',digest,checkedAt:new Date().toISOString()}),['hxPharmacy'])
  assert(pharmacyBill(b,e,request,'zh'))
  assert.equal(b.medical[0].cny,null)
  assert.equal(e.budgetBasis?.kind,'partial')
  const own=make(title,line(title,'实际支付的发票金额。',[3344,3344]))
  assert(!pharmacyBill(own,{},request,'zh'))
  assert.equal(own.medical[0].cny?.[0],3344)
}))
test('admission explanations retain inclusions, exclusions and change factors without converting travel days into charges',()=>{
  const rows=[
    line('住院护理','含护理与用药，按天计。'),
    line('住院床位','按住院天数和病房类型，化疗与手术期间另算'),
    line('Hospital stay','Charged per day. Excludes the operating theatre.'),
  ]
  const original=total(rows)
  assert(alignQuantity(rows.slice(0,2),'zh'))
  assert(alignQuantity(rows.slice(2),'en'))
  assert.match(rows[0].note,/含护理与用药。$/)
  assert.match(rows[1].note,/化疗与手术期间另算。$/)
  assert.match(rows[2].note,/Excludes the operating theatre\.$/)
  assert.equal(alignQuantity(rows.slice(0,2),'zh'),false)
  assert.deepEqual(total(rows),original)
})
