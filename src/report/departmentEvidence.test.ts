import { test } from 'node:test'
import assert from 'node:assert/strict'
import { teamEvidence } from './pricing/teamEvidence.js'
import { departmental, dentalDirectory } from './pricing/departmentProfiles.js'
import { eligible, parseServices, serviceGroups, serviceMethods } from './pricing/departmentFees.js'
import { readReference, matchesReference, resourceFacts } from './pricing/references.js'
import { evidencedProviders } from './pricing/providers.js'
import { readTariffs, type Evidence } from './pricing/catalog.js'
import { selectSources } from './pricing/retrieve.js'
import { budget } from './aningSchema.js'
import { dentalPartner } from './dentalKnowledge.js'
import { total } from './aningBudget.js'

const evidence = (
  p:
    | (typeof departmental)[keyof typeof departmental]
    | (typeof dentalDirectory)[keyof typeof dentalDirectory],
  id: string,
): Evidence => ({
  status: 'no_match',
  flags: [],
  missing: [],
  records: [],
  references: [
    {
      id,
      url: p.url,
      summary: p.zh,
      summaryEn: p.en,
      checkedAt: new Date().toISOString(),
      digest: 'a'.repeat(64),
    },
  ],
})
function hospital(name: string, city: string) {
  return {
    name,
    city,
    level: '',
    profile: '',
    fee: '询价',
    volume: '',
    wait: '',
    tech: '',
    mdt: '',
    international: '',
    fit: '',
    reason: '',
    doctors: [{ role: '专科评估', department: '专科', duty: '核实', why: '咨询' }],
  } as Parameters<typeof teamEvidence>[0]
}
test('all specialty profiles must match both name and city and have source provenance', () => {
  for (const [id, p] of Object.entries(departmental)) {
    const e = evidence(p, id)
    const [{ name, city }] = evidencedProviders(e)
    assert.equal(name, p.org[0])
    for (const zh of [true, false]) {
      const h = hospital(name, city)
      teamEvidence(h, e, zh)
      assert.ok(h.doctors[0].role.includes(zh ? p.name : p.enName))
      assert.equal(h.fee, '询价')
    }
    for (const h of [hospital(name, '异地'), hospital('同城其他医院', city)]) {
      teamEvidence(h, e, true)
      assert.equal(h.doctors.length, 1)
    }
    const h = hospital(name, city)
    e.flags.push('missing_reference:' + id)
    teamEvidence(h, e, true)
    e.flags = []
    e.references![0].url = 'https://example.org/'
    teamEvidence(h, e, true)
    assert.equal(h.doctors.length, 1)
  }
})
test('an unrelated recommendation on a dental detail page cannot verify a doctor', async () => {
  const get = async (doc: string) => ({
    doc,
    checkedAt: new Date().toISOString(),
    digest: 'a'.repeat(64),
  })
  for (const [id, p] of Object.entries(dentalDirectory)) {
    const key = id as keyof typeof dentalDirectory
    const intro = '<h1>' + p.name + '医生的牙科专长与病例</h1>'
    const identity = '<p>' + p.name + '</p>'
    const facts = p.verify.map(t => '<p>' + t + '</p>')
    const title = '<title>' + p.name + '医生 | Univadoc</title>'
    const page = title + intro + identity + facts.join('') + '<p>¥1,080/颗</p>'
    const ref = await readReference(key, () => get(page))
    assert.ok(ref)
    assert.equal(ref.visitRates, undefined)
    assert.doesNotMatch(ref.summary + ref.summaryEn, /1080|1,080/)
    assert.deepEqual(resourceFacts(key, '牙科缺牙', '种植'), [])
    for (const other of [
      title + intro + '<p>其他医生</p>' + facts.join(''),
      title + '<h1>其他医生</h1>' + identity + facts.join(''),
      intro + identity + facts[0] + '<p>相关推荐</p>' + facts.slice(1).join(''),
      '<title>' + facts.join('') + '</title>' + intro + identity,
      page.replace('深圳', '上海'),
    ]) assert.equal(await readReference(key, () => get(other)), null, id)
    const e = evidence(p, id)
    assert.deepEqual(evidencedProviders(e), [])
    const h = hospital(dentalPartner.name, dentalPartner.city)
    const ownProfile = h.profile
    teamEvidence(h, e, true)
    assert.equal(h.doctors.length, 1)
    assert.equal(h.profile, ownProfile)
    assert.ok(!h.profile?.includes(p.zh.split(' · ')[1]))
  }
})
test('explicit indications, terminology and excluded services', () => {
  assert.equal(matchesReference('ttNeuro', '神经外科 脑动脉瘤'), false)
  assert.equal(matchesReference('btNeuro', '神经外科 脑动脉瘤'), true)
  assert.equal(matchesReference('hyChe', '牙科 牙周检查，不做种植'), false)
  assert.equal(matchesReference('pkuLymph', '白血病'), false)
  assert.equal(matchesReference('pkuLymph', 'DLBCL'), true)
  assert.equal(matchesReference('pkuDigestive', '结肠癌'), true)
  assert.equal(eligible('lungOp', '只做门诊，不做肺叶切除'), false)
  for(const title of ['胸腔镜右上肺叶切除','VATS right upper lobectomy','Thoracoscopic lobectomy','left lower lobectomy'])
    assert.equal(eligible('lungOp',title),true,title)
  for(const title of ['双侧肺叶切除','复杂右肺叶切除','Complex right upper lobectomy','Bilateral lung lobectomy','Thyroid lobectomy','Segmentectomy','Lung wedge resection'])
    assert.equal(eligible('lungOp',title),false,title)
  assert.equal(eligible('gastro', '无痛电子胃镜'), false)
  assert.equal(eligible('breastOp', '改良根治术'), false)
  assert.equal(eligible('cranialComplex', '常规颅内病变切除'), false)
  assert.ok(!selectSources('华中科技大学医院 routine health checkup', false).includes('hustExam'))
  assert.equal(eligible('visit', 'outpatient consultation'), true)
  assert.deepEqual(selectSources('HbA1c and TSH', false), ['linshu'])
  assert.deepEqual(selectSources('冠状动脉旁路移植', false), ['nkOps'])
  assert.equal(
    new Set(Object.values(serviceGroups).flat()).size,
    Object.keys(serviceMethods).length,
  )
})
test('zero ranges do not become free care or a partial sum', () => {
  const row = budget.shape.medical.element.parse({ item: '检测', note: '待核', cny: [0, 0] })
  assert.equal(row.cny, null)
  assert.equal(total([row]), null)
})
test('standard visit amount is read from price not reimbursement or copay', () => {
  const fee = '项目价格（三级医院）项目价格（二级医院）项目价格（一级医院及基层医疗卫生机构）' +
    'AAAA0005门诊诊查费（普通门诊）指主治及以下医师提供服务。涵盖首诊建档、询问病情、查体、一般物理检查、阅读分析检查检验结果、病历书写等。次503020基本医疗保险基金定额支付40元/次'
  const [visit] = readTariffs('bjVisit', fee)
  assert.equal(visit.amount, 50)
  assert.equal(visit.code, 'AAAA0005')
  for (const s of [
    fee + fee,
    fee.replace('50', '60'),
    fee.replace('三级', '一级'),
    fee.replace('病历书写', '单独收费'),
    fee.replace('门诊诊查费', '互联网诊查费'),
    '北京市人民政府门户网站医事服务费收费和报销标准单位：元项目名称三级医院二级医院普通门诊5040103028220191副主任医师',
  ])
    assert.deepEqual(readTariffs('bjVisit', s), [])
})
test('a screening price can never be derived from an isolated subtotal', () => {
  assert.deepEqual(readTariffs('hustExam', '体检服务：体检基础套餐时间：2023-08-01血常规十六项分析24尿常规十一项分析7彩色超声肝脏、胆囊、脾脏、双肾240健康体检结果10小计460友情链接'), [])
  assert.deepEqual(
    parseServices('nkOps', '手术费013302000250001颅内病变切除费（常规）-儿童（加收）次1050'),
    [],
  )
  assert.deepEqual(parseServices('linshu', '血细胞分析五分类(免费)化验费项0使用使用使用'), [])
})

test('same service scopes across public locales, with exclusions and negation', async () => {
  const { eligible } = await import('./pricing/departmentFees.js')
  const { applies } = await import('./pricing/projects.js')
  for (const phrase of ['konsultasi', 'consulta ambulatorial', 'rawat jalan', 'pesakit luar', 'No prior surgery. Consultation requested']) {
    assert.ok(eligible('visit',phrase),phrase)
  }
  for(const phrase of ['tanpa konsultasi','tidak perlu konsultasi','sem consulta','não quero consulta']) {
    assert.ok(!eligible('visit', phrase),phrase)
  }
  assert.ok(eligible('cranialComplex','pembuangan lesi intrakranium biasa dan kompleks'))
  assert.ok(eligible('cranial','ressecção de lesão intracraniana simples'))
  assert.ok(eligible('heartMass','remoção de tumor cardíaco'))
  assert.ok(!eligible('heartMass','tumor cardíaco'))
  assert.ok(!eligible('breastOp','mastectomia radical modificada'))
  assert.ok(!eligible('lungOp','lobektomi paru kompleks'))
  assert.ok(eligible('cbcLab','kiraan darah penuh'))
  assert.ok(eligible('cbcLab','hemograma'))
  assert.ok(applies('decompression','descompressão lombar'))
  assert.ok(applies('fusion','fusi lumbal'))
  assert.ok(!applies('fusion','fusão cervical'))
})
