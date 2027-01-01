import test from 'node:test'
import assert from 'node:assert/strict'
import { clinicalNames } from './clinicalNames.js'
import type { GeneratedReport } from './types.js'
import { institutionalTeams } from './institutionalTeams.js'
import { verifiedProcedures } from './pricing/clinicalAvailability.js'
import { clinicalServices } from './pricing/serviceEvidence.js'
import { profileSource } from './pricing/references.js'
import { consultationDepartments } from './pricing/internationalVisits.js'
import { departmental } from './pricing/departmentProfiles.js'
import type { Evidence } from './pricing/catalog.js'

const snapshot = (id: string, entry: { url: string; zh: string; en: string }, ageDays = 0) => ({
  id,
  url: entry.url,
  summary: entry.zh,
  summaryEn: entry.en,
  digest: '1'.repeat(64),
  checkedAt: new Date(Date.now() - ageDays * 86400000).toISOString(),
})
const service = (disease: string, standard: string) =>
  ({
    disease,
    standard,
    standardNote: '',
    medical: [{ item: standard, cny: [1, 2] }],
  }) as Parameters<typeof institutionalTeams>[1]

test('a bilingual head and neck enquiry uses the same current hospital scope and no dental quote', () => {
  const ref = snapshot('pkuNeck', consultationDepartments.pkuNeck)
  for(const lang of ['zh', 'en']){
    const disease=lang==='zh'?'口腔癌手术':'Oral cancer surgery'
    const plan=service(disease, lang==='zh'?'手术切除':'Surgical resection')
    const get=(row:typeof ref)=>institutionalTeams('头颈部肿瘤',plan,lang,disease,{flags:[],references:[row]} as unknown as Evidence)
    const [site]=get(ref)!.hospitals
    assert.equal(site.doctors[0].department,lang==='zh'?'头颈外科':'Head and neck surgery')
    assert.equal(site.fee,'')
    assert.equal(get({...ref,summaryEn:'Unmatched service'}),undefined)
  }
})

test('broad form selections do not import an incidental diagnosis or an adult service', () => {
  const entries = [
    ...(['ttNeuro', 'btHeartClinic', 'btCardiac', 'pkuUrology'] as const).map(k => snapshot(k, departmental[k])),
    ...(['shChildNeuro', 'shChildDental', 'pkuRenalClinic', 'btCordClinic', 'shChild'] as const)
      .map(k => snapshot(k, consultationDepartments[k])),
  ]
  const evidence = { flags: [], references: entries } as unknown as Evidence
  for (const [form, topic, wanted] of [
    ['神经外科', 'Spinal cord disorders', 'Spine and spinal cord centre'],
    ['综合医学评估', 'Inoperable kidney cancer', 'Genitourinary medical oncology'],
    ['综合医学评估', 'Pediatric brain tumor', 'Paediatric neurosurgery'],
    ['牙科', 'Pediatric dentistry', 'Paediatric dentistry'],
    ['综合医学评估', 'Pediatric cancer', 'Paediatric haematology and oncology'],
  ]) {
    for (const label of ['综合医学评估',topic]) {
      const result = institutionalTeams(form, service(label,'Initial consultation'), 'en', topic, evidence)
      assert.deepEqual(result?.hospitals.map(h=>h.doctors[0].department), [wanted], topic)
    }
  }
  for (const [form, topic] of [['心内科与心胸外科','复杂心律失常'],['神经外科','脑血管病变']]) {
    assert.equal(institutionalTeams(form, service(topic,'初诊咨询'),'zh',topic,evidence), undefined)
  }
  assert.equal(institutionalTeams('神经外科', service('胶质瘤','初诊咨询'),'zh','胶质瘤',evidence,[], '2022-04-01'), undefined)
})

test('verified hospital services resolve the requested treatment in either language without a provider call', () => {
  for (const zh of [true, false]) {
    const disease = zh ? '胰头癌，否认糖尿病' : 'Pancreatic cancer, no diabetes'
    const b = service(disease, zh ? '胰十二指肠切除术' : 'Whipple surgery')
    const reference = snapshot('btPancreas', verifiedProcedures.btPancreas)
    const data = {
      flags: [],
      references: [
        reference,
        snapshot('btEndo', departmental.btEndo),
        snapshot('btBreastSurgery', departmental.btBreastSurgery),
      ],
    } as unknown as Evidence
    const get = (request: string, e = data) => institutionalTeams(disease, b, zh ? 'zh' : 'en', request, e)
    const t = get(disease)
    assert.ok(t)
    assert.equal(t.hospitals.length, 1)
    const [h] = t.hospitals
    assert.equal(h.doctors[0].department, zh ? '肝胆胰外科' : 'Hepatobiliary and pancreatic surgery')
    assert.equal(h.fee, '')
    assert.equal(h.wait, '')
    assert.doesNotMatch(JSON.stringify(t), /糖尿|血糖|内分泌|diabet|endocrin|breast|乳腺/i)
    // Internal directory keys stay canonical until evidence and city checks.
    const publicTeam = clinicalNames({ aning: { team: t } } as unknown as GeneratedReport, zh ? 'zh' : 'en')
      .aning.team
    if (!zh) assert.doesNotMatch(JSON.stringify(publicTeam), /\p{Script=Han}/u)
    assert.equal(get(zh ? '指定上海某医院' : 'At another hospital'), undefined)
    assert.equal(get(disease, { ...data, flags: ['missing_reference:btPancreas'] }), undefined)
    for (const override of [
      { url: 'https://example.invalid/unsupported' },
      { checkedAt: new Date(Date.now() + 86400000).toISOString() },
      { checkedAt: 'invalid' },
      { summary: 'unsupported' },
      { digest: '' },
    ]) {
      const stale = structuredClone(data)
      Object.assign(stale.references![0], override)
      assert.equal(get(disease, stale), undefined)
    }
  }
})

test('a service match uses only the exact hospital, procedure and age group, including bilingual narratives',()=>{
  for(const [id,locale,disease,method,unit,other] of [
    ['btBypass','zh','冠心病','冠脉搭桥手术','心脏外科','冠脉支架植入术'],
    ['pumchLumbar','en','Lumbar spinal stenosis','Endoscopic lumbar decompression','Orthopaedics','Lumbar decompression with fusion'],
    ['btLens','zh','右眼白内障','白内障超声乳化手术','眼科中心','飞秒激光白内障手术'],
    ['btTrunkImrt','en','Breast cancer','IMRT radiotherapy','Radiation oncology','Proton IMPT'],
    ['szHeadNeckImrt','zh','口咽癌','调强放疗','放射治疗科','重离子放疗'],
    ['btGlioma','en','Glioma','Brain tumour resection','Neurosurgery','Radiotherapy'],
  ] as const){
    const reference=snapshot(id,clinicalServices[id],540)
    const evidence={flags:[],references:[reference]} as unknown as Evidence
    const get=(method:string,dob?:string)=>institutionalTeams(disease,service(disease,method),locale,
      disease,evidence,[],dob)
    const site=get(method)?.hospitals[0]
    assert.equal(site?.level,unit,id)
    assert.equal(site?.fee,'')
    assert.equal(site?.wait,'')
    assert.equal(get(other),undefined)
    assert.equal(get(method,(new Date().getFullYear()-8)+'-01-01'),undefined)
    reference.summary='unrelated'
    assert.equal(get(method),undefined)
  }
})

test('a directory biography can match a specialty without borrowing a fee, wait or appointment',()=>{
  const refs=(['tjuJoint','tjuSpine','pkuSpine','pkuHead'] as const).map(id=>snapshot(id,profileSource(id)))
  const evidence={flags:[],references:refs} as unknown as Evidence
  const find=(subject:string,plan:string,dob?:string)=>institutionalTeams(subject,service(subject,plan),'en',subject,evidence,[],dob)
  const spine=find('Lumbar spinal stenosis','Lumbar decompression surgery')
  assert.deepEqual(spine?.hospitals.map(h=>h.name),['天津市天津医院','北京大学人民医院'])
  for(const h of spine!.hospitals){
    assert(!h.fee && !h.wait && /spine|spinal/i.test(h.reason))
    assert.notEqual(h.tech,h.reason)
    assert.doesNotMatch(h.reason,/travel|fly|flight|days?|guaranteed|¥|CNY/i)
  }
  assert.notEqual(spine!.hospitals[0].fit,spine!.hospitals[1].fit)
  assert.equal(find('Lumbar spinal stenosis','Lumbar decompression surgery',(new Date().getFullYear()-6)+'-01-01'),undefined)
  assert.equal(find('Spinal metastases','Lumbar decompression surgery'),undefined)
  assert.equal(find('Lung cancer','Hip replacement surgery'),undefined)
  assert.equal(find('Hip arthritis','Total hip replacement')?.hospitals[0].name,'天津市天津医院')
  assert.equal(find('Head and neck cancer','Proton therapy'),undefined)
  for(const ref of refs)ref.url='https://invalid.example'
  assert.equal(find('Lumbar spinal stenosis','Lumbar decompression surgery'),undefined)
})

test('a confirmed provider profile only supports its exact department, never a second priced procedure', () => {
  const data = {
    flags: [],
    references: [
      snapshot('btBreastSurgery', departmental.btBreastSurgery),
      snapshot('btEndo', departmental.btEndo),
    ],
  } as unknown as Evidence
  const disease = '乳腺癌，拟术后内分泌治疗'
  const t = institutionalTeams(disease, service(disease, '保乳手术'), 'zh', disease, data)
  assert.equal(t?.hospitals.length, 1)
  assert.equal(t?.hospitals[0].doctors[0].department, '乳腺外科')
  assert.doesNotMatch(JSON.stringify(t), /糖尿|血糖|甲状腺|内分泌科/)
  assert.equal(institutionalTeams('肝癌', service('肝癌', '肝切除术'), 'zh', '咨询手术', data), undefined)
})

test('a partner referral uses its own campus and department and cannot inherit public fees or another centre’s work', () => {
  const evidence = { flags: [], references: [] } as unknown as Evidence
  for (const [name, city, unit, english, subject, procedure] of [
    [
      '上海交通大学医学院附属瑞金医院海南医院',
      '琼海',
      '普外科',
      'General surgery',
      '胰腺癌',
      '胰十二指肠切除术',
    ],
    ['海军军医大学第二附属医院', '上海', '胸外科', 'Thoracic surgery', '肺癌', '胸腔镜肺叶切除'],
    [
      '复旦大学附属肿瘤医院',
      '上海',
      '乳腺肿瘤中心',
      'Breast cancer centre',
      '乳腺癌',
      '保乳手术及前哨淋巴结活检',
    ],
  ]) {
    for (const language of ['zh', 'en']) {
      const plan = service(subject, procedure)
      const get = (department = unit, at = city, b = plan) =>
        institutionalTeams(subject, b, language, subject, evidence, [
          {
            hospital: { name, city: at, service: '' },
            subject: subject + ' · 外科治疗',
            personId: 'test',
            roleId: 'test',
            department,
          },
        ])
      const result = get()
      assert.ok(result, subject)
      const h = result.hospitals[0]
      assert.equal(h.name, name)
      assert.equal(h.city, city)
      assert.equal(h.doctors[0].department, language === 'zh' ? unit : english)
      assert.equal(h.fee, '')
      assert.equal(h.wait, '')
      assert.equal(get('内分泌与代谢科'), undefined)
      assert.equal(get(unit, '南京'), undefined)
      assert.equal(get(unit, city, service(subject, '专科门诊初诊与已有资料复核')), undefined)
    }
  }
})

test('an English hospital key must match the full translated institution and its own campus city', async () => {
  const { resolveClinicalKey } = await import('./clinicalNames.js')
  const primary = { name: '上海交通大学医学院附属瑞金医院', city: '上海' }
  const branch = { name: '上海交通大学医学院附属瑞金医院海南医院', city: '琼海' }
  const name = 'Ruijin Hospital affiliated with Shanghai Jiao Tong University School of Medicine'
  const match = { name, city: 'Shanghai' }
  resolveClinicalKey(match, [branch, primary], 'en')
  assert.deepEqual(match, primary)
  for (const site of [
    { name, city: 'Qionghai' },
    { name: name + ' Hainan', city: 'Shanghai' },
    { name: 'Ruijin Hospital', city: 'Shanghai' },
    { name, city: 'Beijing' },
  ]) {
    const input = { ...site }
    resolveClinicalKey(input, [primary, branch], 'en')
    assert.deepEqual(input, site)
  }
})
