import {test} from 'node:test'
import assert from 'node:assert/strict'
import {internationalCycle,readCycleGuide,verifiedCycle} from './pricing/cellCycle.js'
import {cellProfile, requestedInternationalCourse} from './pricing/cellScope.js'
import {appliesToInfusion,relmaRate} from './pricing/relmaNotice.js'
import {readReference} from './pricing/references.js'
import {cellConsultation} from './pricing/cellVisit.js'
import {internationalVisits,chinaDay} from './pricing/internationalVisits.js'
import {ensureCellProduct} from './pricing/stageBudget.js'

test('A request for evaluation is not a treatment order, even when the next step is clear',()=>{
  for(const q of [
    'My lymphoma came back. What would assessment and CAR T cost? How long in China?',
    'Lymphoma recurred after two lines. How much for a full CAR-T course?',
    '淋巴瘤又复发了，想评估CAR-T，费用怎么准备？',
    '复发性淋巴瘤，想问 CAR-T 整个疗程费用。',
    '淋巴瘤的分型还没出，评估 CAR-T 要多少钱？',
  ]){
    const p=cellProfile(q)
    assert.equal(p?.listing,'imsLymphoma',q)
    assert.equal(p?.showOffer,false,q)
    assert.equal(p?.showDrug,false,q)
    assert.equal(requestedInternationalCourse(q),undefined,q)
  }
  for(const term of ['一线治疗后','一线治疗后，计划二线','经过二个周期治疗后','既往接受六次用药后']){
    const p=cellProfile('弥漫大B细胞淋巴瘤'+term+'复发。CAR-T整个疗程预算多少钱？')
    assert.ok(p)
    assert.equal(p.canBill,false,term)
  }
  for(const q of [
    'B细胞急性淋巴细胞白血病经过二线治疗后复发，CAR-T疗程要多少钱？',
    'B-ALL relapsed after two lines of therapy. How much would a complete CAR-T course cost?',
  ])assert.ok(requestedInternationalCourse(q),q)
  for(const q of [
    'Relapsed follicular lymphoma after two lines. What does a CAR-T course cost?',
    'Relapsed mantle cell lymphoma after two lines. Total price of CAR-T?',
    'Myeloma relapsed after three lines. What does one CAR-T course cost?',
    'T-cell lymphoma relapsed after two lines. Total CAR-T cost?',
    '复发弥漫大B细胞淋巴瘤，二线治疗后，ECOG 3，CAR-T全程多少钱？',
    'DLBCL relapsed after one line. Second line is planned. How much for a complete CAR-T course?',
    'DLBCL relapsed after two lines. CAR-T at PUMCH only, what is the full course cost?',
  ])assert.equal(requestedInternationalCourse(q),undefined,q)
})

test('Product synonyms select the same indication and never unlock a generic package',()=>{
  for(const name of ['倍诺达','瑞基奥仑赛','Relma-cel','relmacabtagene autoleucel','Carteyva®']){
    const q='Relapsed DLBCL after two lines. What would a full CAR-T course with '+name+' cost in China?'
    const p=cellProfile(q)
    assert.ok(p?.showDrug,name)
    assert.ok(!p.showOffer&&!p.canBill,name)
    assert.ok(!cellProfile(q.replace('DLBCL','B-ALL'))?.showDrug)
    const bill={standard:'CAR-T course',medical:[{item:name,note:'one dose',cny:[1,1] as [number,number]}]}
    ensureCellProduct(bill,'en')
    assert.equal(bill.medical[0].cny,null,name)
  }
  for(const product of ['阿基仑赛','奕凯达','axi-cel','Yescarta','HICARA','CNCT19','Puzo-cel','inaticabtagene autoleucel']){
    const p=cellProfile('Relapsed DLBCL after two lines. How much is a full CAR-T course with '+product+'?')
    assert.ok(!p?.showDrug&&!p?.showOffer&&!p?.canBill,product)
  }
})

test('A new bulletin changes the drug price and the effective infusion date as one checked fact', async()=>{
  const load=async(amount:number,date:string)=>{
    const doc='Carteyva® (relmacabtagene autoleucel, relma-cel) The medication cost is expected to decrease to approximately RMB '+
      amount.toLocaleString('en-US')+', the adjusted price will apply to infusions administered on or after '+date+
      ', and is also available to international patients. Three indications in adult patients: relapsed or refractory large B-cell lymphoma (r/r LBCL), relapsed or refractory follicular lymphoma (r/r FL), and relapsed or refractory mantle cell lymphoma (r/r MCL).'
    return readReference('shRelmaIntl',async()=>({doc:doc.replace('Three indications','three indications'),checkedAt:new Date().toISOString(),digest:'test'}))
  }
  for(const [price,date,iso] of [[317800,'February 1, 2027','2027-02-01'],[352150,'March 4, 2027','2027-03-04']] as const){
    const evidence=await load(price,date)
    assert.ok(evidence)
    const n=relmaRate(evidence)
    assert.equal(n?.cny,price)
    assert.equal(n?.effective,iso)
    assert.equal(relmaRate({...evidence,drugNotice:{...n!,cny:price+1}}),undefined)
    assert.equal(appliesToInfusion('infusion on '+iso,iso),true)
    assert.equal(appliesToInfusion('2026年12月31日回输',iso),false)
    assert.equal(appliesToInfusion('infusion on 2027-01-30',iso),false)
  }
})

test('Consultation reads one actual clinic and cannot include a package, another campus or a test',()=>{
  const profile=cellProfile('DLBCL relapsed after two lines. First specialist assessment and full CAR-T course cost?')!
  const notice=internationalVisits.imsLymphoma
  const checkedAt=new Date().toISOString(),date=chinaDay(Date.now())
  for(const cny of [673,1325]){
    const ref={id:'imsLymphoma',url:notice.url,checkedAt,digest:'f'.repeat(64),summary:notice.zh,summaryEn:notice.en,
      visitRates:[{clinic:'国际医疗(血液科)',cny,date},{clinic:'血液科门诊(西院国际医疗)',cny:cny+99,date}]}
    for(const lang of ['zh','en']as const){
      const found=cellConsultation(lang,'',profile,[ref])
      assert.deepEqual(found?.budget.medical.map(r=>r.cny),[[cny,cny]])
      assert.equal(found?.budget.alternativeCny,null)
      for(const refs of [[ref,ref],[{...ref,url:'https://invalid.example'}],[{...ref,visitRates:[{clinic:'国际医疗(妇科)',cny,date}]}]]){
        assert.equal(cellConsultation(lang,'',profile,refs),undefined)
      }
    }
  }
})


test('Myeloma treatment history separates a conditional example from a complete bill',()=>{
  for(const q of ['多发性骨髓瘤换过几次药后复发，如果能做 CAR-T，治疗费多少钱？',
    'Multiple myeloma relapsed after three lines. How much is a full CAR-T course?']){
    const p=cellProfile(q)
    assert.ok(p?.showOffer&&!p.canBill&&!p.showDrug)
    assert.equal(p.listing,'imsBlood')
  }
  for(const history of ['既往一线治疗后','三线治疗后但从未用过免疫调节剂，']){
    const p=cellProfile('多发性骨髓瘤'+history+'复发，如果能做 CAR-T，治疗费多少钱？')
    assert.ok(p&&!p.showOffer&&!p.canBill&&!p.showDrug)
  }
})

test('A cost question permits a conditional example without giving an unknown subtype a diagnosis or a package',()=>{
  for(const q of [
    '家人淋巴瘤又犯了，想先评估 CAR-T，若能做要备多少？',
    'My lymphoma came back after treatment. How much should I budget for a CAR T evaluation in China?',
    'My NHL has returned. Can I afford CAR-T in China?',
    '弥漫大B细胞淋巴瘤经过二线治疗后复发，CAR-T疗程要多少钱？',
    'Relapsed DLBCL after two lines. Full cost of Carteyva including hospital care?',
    'Relapsed mantle cell lymphoma after two lines including a BTK inhibitor. Total cost of CAR-T?',
  ]){
    const p=cellProfile(q)
    assert.ok(p?.showCycle&&!p.showOffer&&!p.canBill,q)
    assert.equal(p.listing,'imsLymphoma',q)
    if(p.unspecified)assert.ok(!p.showDrug)
  }
  const q='Refractory lymphoma. How much should we budget for CAR-T?'
  for(const request of [
    q+' T-cell lymphoma.',q+' B-ALL',q+' CD19 is negative',q+' Only the consultation.',
    q+' Axi-cel',q+' At Jiahui only',q+' At Shanghai SinoUnited Hospital',q+' after one line.',
    'Lymphoma, CAR T, assessment only. Cost?', 'My child has relapsed lymphoma. CAR-T costs?',
    '复发淋巴瘤，只问CAR-T评估费。','难治性淋巴瘤，想知道倍诺达单独药费，不算治疗。',
    'DLBCL relapsed after two lines. How much for Yescarta in China?',
    'Refractory DLBCL after two lines. What does the CAR-T drug alone cost?',
    '化疗后淋巴瘤复发，想问协和的CAR-T费用。','T细胞淋巴瘤复发，CAR-T费用？',
    'Hodgkin lymphoma, relapsed. CAR-T treatment cost?', 'After CAR-T, my lymphoma returned. Cost of treatment?',
  ])assert.ok(!cellProfile(request)?.showCycle,request)
})

test('One complete self-pay cycle, unbound to any hospital, follows fresh figures and infusion terms',async()=>{
  const checkedAt=new Date().toISOString()
  const date=chinaDay(Date.now())
  const listing=internationalVisits.imsLymphoma
  const q='Refractory lymphoma. What is the cost of CAR T treatment in China?'
  const profile=cellProfile(q)!
  const display=(v:number)=>v.toLocaleString('en-US')
  const consult={id:'imsLymphoma',url:listing.url,checkedAt,digest:'a'.repeat(64),summary:listing.zh,summaryEn:listing.en,
    visitRates:[{clinic:'国际医疗(血液科)',cny:817,date}]}
  const bulletin=await readReference('shRelmaIntl',async()=>({doc:'Carteyva® (relmacabtagene autoleucel, relma-cel) the medication cost is expected to decrease to approximately RMB 340,000, the adjusted price will apply to infusions administered on or after January 1, 2026, and is also available to international patients. three indications in adult patients: relapsed or refractory large B-cell lymphoma (r/r LBCL), relapsed or refractory follicular lymphoma (r/r FL), and relapsed or refractory mantle cell lymphoma (r/r MCL).',digest:'test',checkedAt}))
  assert.ok(bulletin)
  for(const amount of [342350,336200]){
    const values=[amount+124120,amount+270180]
    const range=values.map(display).join('–')
    const doc='Updated 2025-11-02 (effective 1 January 2026), relmacabtagene autoleucel (Carteyva) lowered its listed drug price to RMB '+display(amount)+'; for eligible self-pay cases, an illustrative full medical course is roughly RMB '+range+' (approx. USD 1), subject to hospital confirmation. '+
      'Relmacabtagene autoleucel (Carteyva, CD19 B-cell lymphomas): Following the national update (effective 1 January 2026), the listed drug price dropped to RMB '+display(amount)+' (approx. USD 1). Keeping hospital care estimates constant, an illustrative full medical cycle is roughly RMB '+range+' (approx. USD 1), subject to each hospital’s international self-pay billing policy. '+
      'CAR-T cell product Work-up, imaging & apheresis Lymphodepletion & infusion Inpatient stay & routine labs CRS / ICANS & supportive care Pre-departure follow-up Non-medical travel & lodging'
    const guide=readCycleGuide(doc,checkedAt)
    assert.ok(guide)
    const refs:Parameters<typeof internationalCycle>[0]=[consult,guide,bulletin]
    assert.deepEqual(internationalCycle(refs,q)?.total,values)
    for(const text of [doc.replace(range,'1,000–2,000'),doc.replace('apheresis',''),doc.replace('self-pay','insured'),doc+' withdrawn',doc+doc])
      assert.equal(readCycleGuide(text,checkedAt),null)
    assert.equal(verifiedCycle({...guide,cycleEstimate:{...guide.cycleEstimate!,listedCny:amount+1}}),undefined)
    for(const r of [[guide],[bulletin],[...refs,guide],[...refs,bulletin],[...refs.slice(0,2),{...bulletin,url:'https://example.com'}]])
      assert.equal(internationalCycle(r,q),undefined)
    assert.equal(internationalCycle(refs,'infusion on 2025-12-31'),undefined)
    assert.equal(internationalCycle(refs,'infusion in December 2025'),undefined)
    assert.equal(internationalCycle(refs,'2025年12月回输'),undefined)
    for(const lang of ['zh','en'] as const){
      const result=cellConsultation(lang,q,profile,refs)!
      assert.deepEqual(result.budget.medical.map(m=>m.cny),[[consult.visitRates[0].cny,consult.visitRates[0].cny]])
      assert.equal(result.budget.alternativeCny,null)
      for(const value of values){
        const printed=lang==='zh'?String(value/10000):display(value)
        assert.ok(result.budget.uncertainty.includes(printed))
        assert.ok(result.budget.planComparison!.includes(printed))
        assert.ok(!JSON.stringify(result.sites).includes(printed))
        assert.ok(!cellConsultation(lang,q,profile,[consult,bulletin])!.budget.planComparison!.includes(printed))
      }
    }
  }
})
