import assert from 'node:assert/strict'
import {test} from 'node:test'
import {accessSources} from './pricing/clinicGuideSources.js'
import {mergeReviews,publishedGuides,reviewGuide} from './pricing/clinicPublication.js'
import {monitorIds} from './pricing/references.js'
import {PublicSourceError} from './pricing/publicDocument.js'
import {dentalVisit, preservationVisit} from './dentalVisit.js'

test('Only approved current administrative information can be attached to a hospital',async()=>{
  const {url,verify}=accessSources.dzSzDental
  const t=Date.now()-5*86400000
  const stamp={checkedAt:new Date(t).toISOString(),digest:'c'.repeat(64)}
  const real=await reviewGuide('dzSzDental',async link=>{
    assert.equal(link,url)
    return {...stamp,doc:verify.join(' ')}
  })
  assert.ok(real?.digest)
  const keys=['dzSzDental','dzSzDental','sysu','cms','__proto__','wrong']
  const good={dzSzDental:real}
  const [one]=publishedGuides(keys,good)
  assert.deepEqual(publishedGuides(keys,good),[one])
  assert.equal(one.url,url)
  assert.deepEqual(Object.keys(one).sort(),['checkedAt','digest','id','summary','summaryEn','url'])
  assert.equal(monitorIds.some(id=>Object.hasOwn(accessSources,id)),false)
  assert.deepEqual(publishedGuides(keys,good,t+365*86400000),[one])
  for(const invalid of [{checkedAt:'bad'},{checkedAt:new Date(Date.now()+86400000).toISOString()},{revision:'obsolete'},{digest:'broken'}]){
    assert.deepEqual(publishedGuides(keys,{dzSzDental:{...real,...invalid}}),[])
  }
  const interrupted=await reviewGuide('dzSzDental',async()=>{throw Error('unreachable')})
  assert.equal(interrupted,undefined)
  assert.equal(publishedGuides(keys,mergeReviews(good,{dzSzDental:interrupted}))[0].checkedAt,stamp.checkedAt)
  for (const withdrawn of [
    await reviewGuide('dzSzDental',async()=>({...stamp,doc:verify.join(' ')+' 暂停服务'})),
    await reviewGuide('dzSzDental',async()=>({...stamp,doc:'根管治疗'})),
    await reviewGuide('dzSzDental',async()=>{throw new PublicSourceError('http_410')}),
    await reviewGuide('dzSzDental',async()=>{throw new PublicSourceError('http_404')}),
  ]){
    assert.equal(withdrawn?.digest,null)
    const next=mergeReviews(good,{dzSzDental:withdrawn})
    assert.deepEqual(publishedGuides(keys,next),[])
    assert.deepEqual(publishedGuides(keys,mergeReviews(next,good)),[])
  }
})

test('A question about saving an existing tooth does not select an implant centre or catalogue',()=>{
  for(const prompt of ['牙痛伴发热','蛀牙，不考虑种植牙','根管治疗加牙冠多少钱','toothache with fever',
    'Root canal without implants','Dor de dente com febre','Tratamento de canal','Sakit gigi dan demam',
    'perawatan saluran akar','rawatan akar']){
    const goal=dentalVisit(prompt)
    assert.equal(goal.specific,true,prompt)
    assert.ok(goal.materials?.length)
    assert.match(goal.service??'',/牙体牙髓/)
    assert.doesNotMatch(goal.goals.join(' ')+goal.materials.join(' '),/植骨|半口|植体|贴面|种植牙/)
  }
  for(const prompt of ['牙疼，但还想了解下颌种植','toothache, missing teeth','牙齿美白','正畸',
    '牙齿缺失，全口种植','种植牙，既往根管治疗','dental implants','sem dentes','Rahang bawah tanpa gigi']){
    assert.equal(preservationVisit(prompt),false,prompt)
  }
})
