import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { guideScope, serviceBudget } from './pricing/serviceGuide.js'
import { archGuide, extractGuide, refreshServiceGuides, singleArch } from './pricing/servicePublication.js'

test('price only the requested treatment, site, unit and stage',()=>{
  const procedures=['All-on-4','all on 4','All‑on‑4','All-on-four']
  for(const procedure of procedures){
    for(const [location,arch] of [['bottom teeth','lower'],['maxillary','upper'],['one jaw','single']]){
      assert.equal(guideScope('How much for '+procedure+' including both bridges on the '+location+'?'),arch)
      const topic='Consultation topic – '+location+' '+procedure+'\n'
      for(const question of ['What would I pay for a consultation only?', 'What would the abutments alone cost?',
        'How much is the final bridge on its own?', 'How much including a bone graft?', 'The cost at Sunrise Clinic?',
        'I have already completed the surgery. How much to repair my bridge?', 'What does it cost for both arches?']){
        assert.equal(guideScope(topic+question),undefined,question)
      }
    }
    for(const [site,arch] of [['上颌','upper'],['下牙','lower'],['半口','single']]){
      const topic=site+'做'+procedure
      assert.equal(guideScope(topic+'的费用，包括临时桥和最终桥吗？'),arch)
      for(const clause of ['只问初诊费用','想单问临时牙多少钱','去深圳做要多少钱','做两颌多少钱','加上植骨多少钱','想问单颗费用','在某某口腔医院做多少钱'])
        assert.equal(guideScope(topic+'，'+clause),undefined,clause)
      assert.equal(guideScope(topic+'多少钱？','2019-04-01'),undefined)
    }
  }
})

test('the collector publishes the complete scope atomically, with no per-report fetch',async()=>{
  const prior=process.env.REPORT_SOURCE_DIR
  const dir=await mkdtemp(join(tmpdir(),'guide-source-'))
  process.env.REPORT_SOURCE_DIR=dir
  try {
    // Synthetic tariff. Only a change to the whole price may flow through.
    const page=(range:string)=>{
      const answers=[
        'One figure covers '+singleArch.included.join(', ')+'. A '+singleArch.excluded.join(', ')+' must be re-quoted.',
        'A single All-on-4 arch costs ¥'+range+' guide range, depending on the fixture system and whether the definitive bridge is ceramic. Both jaws, All-on-6, grafting or zygomatic implants change the figure.',
        'First trip is 10–14 days for consultation and the provisional bridge. Heal for six months. A second trip is another 10–14 days for the definitive bridge.',
      ]
      return '<p>From ¥500</p><script id="patient-faq-schema">'+JSON.stringify({mainEntity:answers.map(text=>({acceptedAnswer:{text}}))})+'</script>'
    }
    const amounts:[number,number]=[75000,136000]
    const doc=page('75,000–136,000')
    const observation={doc,digest:'b'.repeat(64),checkedAt:new Date().toISOString()}
    let reads=0
    const get=async()=>{reads++;return observation}
    assert.deepEqual(extractGuide(doc),amounts)
    for(const invalid of [doc+doc.slice(doc.indexOf('<script')),doc.replace('abutments','crowns'),doc.replace('¥','£').replace('¥','€'),
      doc.replace('single All-on-4 arch','single fixture'),doc.replace('provisional,','optional provisional,'),
      doc.replace('10–14','8–9'),page('161000–70000')]){
      assert.equal(extractGuide(invalid),undefined)
    }
    await refreshServiceGuides(get)
    const calls=reads
    for(const [lang,request] of [['zh','上颌 All-on-4 全程需要多少费用？'],['en','What would I pay for upper All-on-4?']]){
      const result=serviceBudget(request,lang)
      assert.equal(result?.guideSource.scope.channel,'self-pay')
      assert.equal(result?.budget.singlePlan,true)
      assert.equal(result?.budget.alternativeCny,null)
      assert.deepEqual(result?.budget.medical.map(m=>m.cny),[amounts])
    }
    assert.equal(reads,calls)
    await refreshServiceGuides(async()=>({...observation,doc:doc.replace('definitive bridge','crown')}))
    assert.equal(archGuide(),null)
    assert.equal(serviceBudget('What does lower All-on-4 cost in China?','en'),undefined)
    await refreshServiceGuides(get)
    assert.deepEqual(archGuide()?.cny,amounts)
  }finally{
    if(prior===undefined)delete process.env.REPORT_SOURCE_DIR
    else process.env.REPORT_SOURCE_DIR=prior
    await rm(dir,{recursive:true,force:true})
  }
})
