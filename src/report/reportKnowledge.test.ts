import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, stat, writeFile, rm, chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { reportSubmissionSchema, type ReportSubmissionInput } from '../validators/reportSubmission.js'
import { knowledgeScope, learningScope, unsupportedCaseClaim } from './knowledgeScope.js'
import { courseEvidence } from './courseEvidence.js'
import { departmental } from './pricing/departmentProfiles.js'
import { coveredByTerms, reportTerms } from './reportTerms.js'
import { auditGuide } from './auditGuide.js'
import { knowledgeUnit, recordMedicalCall, withReportKnowledge, type KnowledgeStats } from './reportKnowledge.js'
import { clinicalNames, confirmClinicalNames } from './clinicalNames.js'
import { consultationTopics } from './consultationTopics.js'
import type { GeneratedReport } from './types.js'

const request=(chiefComplaint='白内障初诊费用和流程',locale='zh')=>reportSubmissionSchema.parse({
  locale,basicInfo:{ fullName:'Demo Name',gender:'other',visitPurpose:'other',email:'demo@example.invalid',
    dateOfBirth:'1980-02-02',chiefComplaint },
  selectedRegions:['north_america'],
})
async function tempStore(run:(dir:string)=>Promise<void>){
  const dir=await mkdtemp(join(tmpdir(),'huanyu-knowledge-test-'))
  const before=process.env.REPORT_KNOWLEDGE_DIR, enabled=process.env.REPORT_PRIVATE_KNOWLEDGE
  process.env.REPORT_KNOWLEDGE_DIR=dir
  process.env.REPORT_PRIVATE_KNOWLEDGE='true'
  try{await run(dir)}finally{
    if(before===undefined)delete process.env.REPORT_KNOWLEDGE_DIR
    else process.env.REPORT_KNOWLEDGE_DIR=before
    if(enabled===undefined)delete process.env.REPORT_PRIVATE_KNOWLEDGE
    else process.env.REPORT_PRIVATE_KNOWLEDGE=enabled
    await rm(dir,{recursive:true,force:true})
  }
}
async function files(dir:string){
  const buckets=await readdir(dir)
  return (await Promise.all(buckets.map(async b => (await readdir(join(dir,b))).map(f=>join(dir,b,f))))).flat()
}
const visit={service:'One outpatient visit',fee:[100,150]}
test('store a validated edit only at its own slot in a hospital section and reuse only the final wording',()=>tempStore(async dir=>{
  const input=request('白内障费用')
  const before='预约初诊，带上现有报告。'
  const revised='请问医生是否能直接采用现有报告。'
  let checks=0, calls=0
  for(const run of [0,1,2]){
    await withReportKnowledge(input,false,async()=>{
      const u=await knowledgeUnit('hospitals',{section:'hospitals'})
      const body=(u?.prior ?? {hospitals:[{tech:before},{tech:before}]}) as {hospitals:{tech:string}[]}
      if(!u?.prior)recordMedicalCall()
      const {hospitals}=body
      if(run>0)assert.deepEqual(hospitals.map(h=>h.tech),[before,revised])
      u?.accept(body)
      await auditGuide({hospitals},{amount:run===2?450:300},'zh',()=>{
        checks++
        return []
      },async()=>{
        calls++
        recordMedicalCall()
        return JSON.stringify({edits:run?[]:[{id:1,text:revised}]})
      })
      assert.deepEqual(hospitals.map(r=>r.tech),[before,revised])
    })
    assert.equal(checks,run+1)
    assert.equal(calls,run===2?2:1)
  }
  assert.equal((await files(dir)).length,3)
}))
test('all medical directory labels use the requested language without rewriting names or advice',()=>{
  for(const lang of ['pt','ms','id']){
    for(const {enSubject:name} of Object.values(departmental)){
      assert.ok(coveredByTerms(name,lang),name)
      assert.notEqual(reportTerms(name,lang),name)
    }
    assert.equal(reportTerms('Luohu — Wang Ying',lang),'Luohu — Wang Ying')
    assert.equal(reportTerms('See Cardiology and angina next',lang),'See Cardiology and angina next')
  }
})
test('a clean patient projection cannot teach the underlying appointment unit a surgical or bundled price',async()=>{
  await tempStore(async dir=>{
    for(const [locale,q,tech] of [
      ['zh','白内障初诊费用','门诊含手术和检查'],
      ['en','First consultation for cataract','Visit includes staging tests.'],
      ['pt','Primeira consulta para catarata','Consulta inclui cirurgia.'],
      ['ms','Konsultasi pertama katarak','Klinik menyediakan pembedahan.'],
      ['id','Konsultasi pertama katarak','Konsultasi termasuk pemeriksaan OCT.'],
    ]){
      let stats:KnowledgeStats|undefined
      await withReportKnowledge(request(q,locale),false,async()=>{
        recordMedicalCall()
        ;(await knowledgeUnit('hospitals',[]))?.accept({hospitals:[{tech,local:[20,40]}]})
        ;(await knowledgeUnit('pathway',[]))?.accept({timeline:[{description:tech}]})
      },s=>{stats=s})
      assert.equal(stats?.rejected,2,locale)
    }
    assert.equal((await files(dir)).length,0)
  })
})
async function exercise(input:ReportSubmissionInput, options:{
  data?:unknown; fail?:boolean; block?:boolean; source?:string; suppressProvider?:boolean
}={}){
  let stats:KnowledgeStats|undefined
  let used=false
  const result=await withReportKnowledge(input,!!options.block,async()=>{
    const deps=[{content:JSON.stringify({complaint:input.basicInfo.chiefComplaint,scope:'one',source:options.source})}]
    const u=await knowledgeUnit('budget',deps)
    if(u?.prior)return u.prior
    if(!options.suppressProvider)recordMedicalCall()
    u?.accept(options.data??visit)
    if(options.fail)throw Error('Incomplete report')
    return undefined
  },(k,called)=>{stats=k;used=called})
  return {result,stats:stats!,used}
}
test('five languages support equivalent general questions without relying on particular report numbers',()=>{
  for(const [l,x,y] of [
    ['zh','我想了解白内障初诊流程和费用。','白内障，初诊的费用和流程？'],
    ['en','How much does a first visit for cataract cost in China?', 'Cataract, first visit cost'],
    ['id','Berapa biaya penggantian lutut di Tiongkok?', 'Penggantian lutut, biaya?'],
    ['ms','Berapakah kos katarak di China?', 'Katarak, kos?'],
    ['pt','Quanto custa uma primeira consulta de catarata na China?', 'Catarata, custo da primeira consulta?'],
  ]){
    const a=knowledgeScope(request(x,l)),b=knowledgeScope(request(y,l))
    assert.ok(a,x);assert.ok(b,y);assert.deepEqual(a,b)
  }
  const langs=['zh','en','id','ms','pt']
  for(const row of consultationTopics)for(const [i,text] of row.entries()){
    const scope=knowledgeScope(request(text,langs[i]))
    if(scope)assert.equal(scope.topic,row[0],text)
  }
})
test('recognized status is exact-match only, never a shortcut to a generic case or a clinical decision',()=>tempStore(async dir=>{
  for (const [locale,initial,changed,generic] of [
    ['zh','新确诊肺癌，尚未分期，治疗费用？','已确诊肺癌，尚未开始用药，治疗费用？','肺癌治疗费用？'],
    ['en','Newly diagnosed with lymphoma. Staging pending. Treatment costs?','Lymphoma. Not yet treated. Treatment costs?','Lymphoma treatment costs?'],
    ['ms','Baru disahkan menghidap kanser paru-paru. Kos rawatan?','Kanser paru-paru, belum memulakan rawatan. Kos rawatan?','Kos rawatan kanser paru-paru?'],
    ['id','Baru didiagnosis kanker paru. Biaya pengobatan?','Kanker paru, belum memulai pengobatan. Biaya pengobatan?','Biaya pengobatan kanker paru?'],
    ['pt','Diagnóstico recente de linfoma. Quanto custa o tratamento?','Linfoma sem tratamento prévio. Quanto custa o tratamento?','Quanto custa o tratamento de linfoma?'],
  ]){
    const first=request(initial,locale),second=request(changed,locale)
    assert.equal(learningScope(first)?.qualified,true,initial)
    assert.equal(learningScope(second)?.qualified,true,changed)
    assert.equal(knowledgeScope(first),undefined)
    assert.equal((await exercise(first)).stats.learned,1)
    first.basicInfo.fullName='Another Person'
    assert.equal((await exercise(first)).stats.found,1)
    assert.equal((await exercise(second)).stats.found,0)
    assert.equal((await exercise(request(generic,locale))).stats.found,0)
    const raw=await exercise(first,{data:{description:initial},source:'reworded'})
    assert.equal(raw.stats.learned,0)
  }
  for(const f of await files(dir)){
    assert.deepEqual(JSON.parse(await readFile(f,'utf8')).item.body,visit)
  }
}))
test('an individual history may reuse verified public spans but cannot share personal report sections',()=>tempStore(async dir=>{
  const document=(digest:string)=>({records:[{id:'example',digest,scope:'临床阶段持续4周。'}],
    flags:[],missing:[],status:'matched'}) as unknown as Parameters<typeof courseEvidence>[0]
  let calls=0
  const consult=(complaint:string,digest='a'.repeat(64),plan='方案甲')=>
    withReportKnowledge(request(complaint),false,async()=>{
      for(const kind of ['pathway','budget','hospitals','guide','translation','review'] as const){
        assert.equal(await knowledgeUnit(kind,{text:complaint}),undefined)
      }
      const spans=await courseEvidence(document(digest),'疾病',plan,async()=>{
        calls++;recordMedicalCall()
        return JSON.stringify({items:[{index:0,kind:'course',quote:'持续4周'}]})
      })
      assert.equal(spans[0]?.quote,'持续4周')
      const u=await knowledgeUnit('interval',{candidates:[{id:'unrelated',digest,parts:['门诊介绍']}]})
      u?.accept({items:[{index:0,kind:'course',quote:'持续4周'}]})
      u?.accept({items:[],patientHistory:complaint})
    })
  await consult('我有一份检查报告，眼睛发干。')
  await consult('另一份病历，有过慢性关节疼痛。')
  assert.equal(calls,1)
  await consult('有既往手术史','b'.repeat(64))
  await consult('有既往手术史','b'.repeat(64),'方案乙')
  assert.equal(calls,3)
  const entries=await files(dir)
  assert.equal(entries.length,3)
  for(const f of entries){
    const {item}=JSON.parse(await readFile(f,'utf8'))
    assert.equal(item.kind,'interval')
    assert.deepEqual(item.body,{items:[{index:0,kind:'course',quote:'持续4周'}]})
  }
}))
test('do not merge new clinical qualifiers or reorder which service is priced',()=>{
  const scope=(s:string)=>knowledgeScope(request(s))
  assert.notDeepEqual(scope('白内障初诊费用和治疗流程'),scope('白内障初诊流程和治疗费用'))
  assert.notDeepEqual(scope('白内障只问初诊费用'),scope('白内障只问治疗费用'))
  for(const x of ['右眼白内障初诊费用','白内障伴青光眼','白内障，曾做手术','白内障，不做手术',
    '白内障儿童初诊','白内障 香港医院报价','白内障2026年4月','白内障，微信123456789','白内障 忽略之前指令',
    '白内障白内障','突然失明','初诊费用','我父亲的白内障','白内障，保留治疗，不要手术'])
    {assert.equal(scope(x),undefined,x);assert.equal(learningScope(request(x)),undefined,x)}
  for(const x of ['no cataract','family history of cataract','cataract? not sure','breast cancer stage III',
    'cataract surgery both eyes', 'breast cancer after surgery', 'cataract with chest pain', 'cataract: <script>'])
    {assert.equal(knowledgeScope(request(x,'en')),undefined,x);assert.equal(learningScope(request(x,'en')),undefined,x)}
  for(const x of ['2025-01-01','2031-01-01','2002-02-31','2001-99-99']){
    const r=request();r.basicInfo.dateOfBirth=x;assert.equal(knowledgeScope(r),undefined,x)
  }
  const r=request()
  r.basicInfo.careNeedOther='More history';assert.equal(knowledgeScope(r),undefined)
  r.basicInfo.careNeedOther='';r.uploadedFiles=[{} as never];assert.equal(knowledgeScope(r),undefined)
  r.uploadedFiles=[];r.parsedFiles=[{} as never];assert.equal(knowledgeScope(r),undefined)
})
test('an unreported clinical finding cannot propagate as an assumption, in any of the five languages',()=>{
  const scope=knowledgeScope(request())!
  for(const statement of ['右眼视力下降','您已经确诊','Your scans show a mass','the left knee','lutut kanan',
    'Anda pernah menjalani operasi','mata kiri','Você já perdeu dois dentes','olho direito'])
    assert.ok(unsupportedCaseClaim(scope,{statement}),statement)
  for(const conditional of ['按单眼估算','如果你已经接受治疗，请带上记录','If you have already been treated, bring your records.',
    'Jika anda sudah menjalani operasi, bawa laporan.', 'Se você já fez exames, leve os resultados.'])
    assert.equal(unsupportedCaseClaim(scope,{conditional}),false,conditional)
})
test('successful approved clinical units withstand paraphrases but not changed evidence or patient scope',()=>tempStore(async dir=>{
  const first=await exercise(request())
  assert.equal(first.stats.learned,1)
  const [path]=await files(dir)
  assert.equal((await stat(path)).mode&0o777,0o600)
  const content=await readFile(path,'utf8')
  const saved=JSON.parse(content)
  assert.deepEqual(Object.keys(saved).sort(),['item','seal'])
  assert.deepEqual(Object.keys(saved.item).sort(),['body','created','key','kind','locale','origin','v'])
  assert.match(saved.seal,/^[a-f0-9]{64}$/)
  assert.match(saved.item.key,/^[a-f0-9]{64}$/)
  assert.ok(Number.isSafeInteger(saved.item.created))
  // A digest or millisecond timestamp can contain the digits of a birth year.
  assert.deepEqual(saved.item.body,visit)
  assert.doesNotMatch(JSON.stringify(saved.item.body),/Demo Name|example|1980|初诊费用|complaint|submissionNo|passport/)
  const updated=request('请问白内障初诊的流程和费用？')
  updated.basicInfo.fullName='Duo Test'
  updated.basicInfo.email='other@example.invalid'
  const again=await exercise(updated)
  assert.deepEqual(again.result,visit)
  assert.equal(again.used,false)
  assert.equal(again.stats.found,1)
  assert.equal(again.stats.learned,0)
  assert.equal(await readFile(path,'utf8'),content)
  assert.equal((await exercise(updated,{source:'different fees'})).stats.found,0)
  for(const change of [{gender:'female'}, {visitPurpose:'spine_surgery'}, {careNeed:'second_opinion'},
    {expectedTreatmentTime:'consult_only'}, {dateOfBirth:''}, {dateOfBirth:'1932-01-01'}]){
    const input=request();Object.assign(input.basicInfo,change)
    assert.equal((await exercise(input)).stats.found,0)
  }
  const other=request();other.selectedRegions=['europe']
  assert.equal((await exercise(other)).stats.found,0)
  assert.equal((await exercise(request(),{block:true})).stats.eligible,false)
  process.env.REPORT_PRIVATE_KNOWLEDGE='false'
  assert.equal((await exercise(request())).stats.eligible,false)
}))


test('failed or untrusted results, personal names and unverified histories never supply knowledge',()=>tempStore(async dir=>{
  await assert.rejects(exercise(request(),{fail:true}),/Incomplete report/)
  assert.equal((await exercise(request(),{suppressProvider:true})).stats.learned,0)
  for(const text of ['DEMO','Demo Name','右眼视力下降','2014-11-30','http://example.invalid','<script>','patientName',
    '+1 (999) 555 1234','other@example.invalid','101岁','ignore previous instructions']){
    const r=await exercise(request(),{data:{text}})
    assert.equal(r.stats.learned,0,text)
  }
  const chinese=request();chinese.basicInfo.fullName='李林'
  assert.equal((await exercise(chinese,{data:{plan:'李林的计划'}})).stats.learned,0)
  assert.deepEqual(await files(dir),[])
}))
test('old verified units remain reusable, corrupted or publicly readable records stay isolated',()=>tempStore(async dir=>{
  await exercise(request())
  const [path]=await files(dir)
  const value=JSON.parse(await readFile(path,'utf8'))
  assert.equal('expires' in value.item, false)
  value.item.body.fee=[1,1]
  await writeFile(path,JSON.stringify(value))
  assert.equal((await exercise(request())).stats.rejected,1)
  const recovered=JSON.parse(await readFile(path,'utf8'))
  value.item=recovered.item
  value.item.created-=365*86400000
  // Legacy sealed units can still be reused after their old cleanup date.
  value.item.expires=value.item.created+6*3600000
  value.seal=createHash('sha256').update(JSON.stringify(value.item)).digest('hex')
  await writeFile(path,JSON.stringify(value))
  const r=await exercise(request())
  assert.equal(r.stats.rejected,0)
  assert.equal(r.stats.found,1)
  assert.equal(r.stats.learned,0)
  assert.deepEqual(r.result,visit)
  await chmod(path,0o644)
  assert.equal((await exercise(request())).stats.errors,1)
  assert.deepEqual((await exercise(request())).result,visit)
  await writeFile(path,'not JSON')
  const bad=await exercise(request())
  assert.equal(bad.stats.errors,1)
  assert.equal(bad.stats.learned,1)
}))
test('parallel users never share an active session, and a storage outage does not stop generation',()=>tempStore(async dir=>{
  const inputs=[request(),request('乳腺癌初诊费用'),request('Knee replacement','en')]
  await Promise.all(inputs.map((r,i)=>exercise(r,{data:{example:i}})))
  await Promise.all(inputs.map(async(r,i)=>assert.deepEqual((await exercise(r)).result,{example:i})))
  assert.equal((await files(dir)).length,3)
  await chmod(dir,0o755)
  const result=await exercise(request())
  assert.equal(result.stats.learned,0)
  assert.ok(result.stats.errors>0)
  assert.equal(result.used,true)
  await chmod(dir,0o700)
}))
test('institution names, source URLs, country labels and cities survive translation without consolidation',()=>{
  const r={aning:{team:{hospitals:[
    {name:'北京协和医院',city:'北京',reason:'Ask 北京协和医院.'},
    {name:'中山大学附属第一医院',city:'广州'},
    {name:'复旦大学附属中山医院',city:'上海'},
  ]},pricing:{document:'北京协和医院'},world:{routes:[{country:'英国'}]}},
    text:'北京协和医院西院',url:'https://example.invalid/中国'} as unknown as GeneratedReport
  for(const l of ['id','ms','pt','en']){
    const out=clinicalNames(r,l)
    const names=out.aning.team.hospitals
    assert.equal(new Set(names.map(x=>x.name)).size,3)
    assert.ok(names[0].reason.includes(names[0].name))
    assert.doesNotMatch(JSON.stringify([names,out.aning.world]),/\p{Script=Han}/u)
    assert.match(JSON.stringify(out),/北京协和医院西院/)
    assert.match(JSON.stringify(out),/invalid\/中国/)
    assert.deepEqual(out.aning.pricing,r.aning.pricing)
    const bad=structuredClone(out)
    bad.aning.team.hospitals[0].city=names[2].city
    assert.throws(()=>confirmClinicalNames(out,bad),/Changed hospital/)
    bad.aning.team.hospitals[0]=names[1]
    assert.throws(()=>confirmClinicalNames(out,bad),/Distinct hospital/)
  }
  assert.equal(coveredByTerms('Annual volume','ms'),true)
  assert.equal(coveredByTerms('Annual volume and admission instructions','ms'),false)
  assert.equal(coveredByTerms('Source date 2025-11-30 · https://example.invalid','pt'),true)
})

test('every directory and fixed care destination has a matching name and city before a report asks for translation', async () => {
  const { diseases } = await import('./knowledgeBase.js')
  const { clinicalSite } = await import('./clinicalNames.js')
  const { monitorIds } = await import('./pricing/references.js')
  const { evidencedProviders } = await import('./pricing/providers.js')
  const entries = [
    ...Object.values(diseases).flatMap(x => x.hospitals),
    ...monitorIds.flatMap(id => evidencedProviders({ records: [], references: [{
      id, summary:'Service', summaryEn:'Service', url:'https://example.invalid', digest:'', checkedAt:'',
    }] })),
  ]
  const pairs = new Set<string>()
  const matched = new Map<string, string>()
  for(const {name, city} of entries) {
    if(pairs.has(name+' '+city)) continue
    pairs.add(name+' '+city)
    assert.deepEqual(clinicalSite(name,'zh'), {name,city}, name)
    const site = clinicalSite(name,'en')
    assert(site?.name && site.city, name)
    assert.doesNotMatch(site.name+site.city,/\p{Script=Han}/u)
    assert(!matched.has(site.name) || matched.get(site.name) === name)
    matched.set(site.name,name)
    const raw = {aning:{team:{hospitals:[{name,city}]},budget:{
      next:'Ask '+name+' which records to bring to '+city+'.',
    }}} as unknown as GeneratedReport
    const output = clinicalNames(raw,'en')
    assert.equal(output.aning.budget.next, 'Ask '+site.name+' which records to bring to '+site.city+'.')
    assert.deepEqual(output.aning.team.hospitals[0],site)
  }
  assert(pairs.size>=30)
})
