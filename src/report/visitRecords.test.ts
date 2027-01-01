import test from 'node:test'
import assert from 'node:assert/strict'
import { caseFacts } from './caseFacts.js'
import type { Budget } from './patientContext.js'
import { applicableVisitItems, clarifyCombinedVisit, alignVisitRecords, alignRecordReview } from './visitRecords.js'
import type { GeneratedReport } from './types.js'

const visit=(zh:boolean)=>({
  standard:zh?'眼科门诊初诊':'Initial specialist consultation',standardNote:zh?'只含问诊':'Only the consultation',
  medical:[{item:zh?'门诊问诊':'Specialist consultation',cny:[300,500]}],
  alternative:zh?'眼科初诊加一次超声检查':'Initial visit plus one ultrasound scan',
  alternativeCny:[700,950],alternativeBasis:'independent',
  alternativeNote:zh?'在初诊基础上增加一次超声检查；超声按需另计。':'Includes the visit and one ultrasound scan. The scan is charged separately if needed.',
  extras:(zh?['超声检查（一次）','第二次超声检查','两次超声检查','病理切片复核','视野检查']:['Ultrasound scan','Second ultrasound scan','Two ultrasound scans','Pathology slide review','Eye pressure test'])
    .map(item=>({item,billing:'conditional',cny:null,note:''})),
  reminders:[zh?'本次只估算眼科门诊。':'This only estimates the visit.','','']
} as unknown as Budget)

test('review of existing slides does not imply a new specimen is to be taken',()=>{
  for(const lang of ['zh','en'] as const){
    const zh=lang==='zh'
    const role={title:zh?'病理科':'Pathologist',description:zh?'取得组织后安排切片复核。':'The slide review will take place after tissue is obtained.'}
    const a={budget:visit(zh),team:{roles:[role]}} as unknown as GeneratedReport['aning']
    const before=structuredClone(a.budget.medical)
    alignRecordReview(a,lang,caseFacts(zh?'我有活检报告。':'I have the biopsy report.'))
    assert.match(role.description,/原有切片|original slides/)
    assert.deepEqual(before,a.budget.medical)
  }
})

test('availability of review material comes from history, never from missing uploads or a disease name',()=>{
  for(const s of ['没有做过活检，也没开过刀。','尚未做活检','未进行穿刺活检','No biopsy yet','I have not had a tissue biopsy.'])
    assert.equal(caseFacts(s).noSpecimen,true,s)
  for(const s of ['肿瘤门诊','活检已做，暂时拿不到报告','No records uploaded.','I had a biopsy last week.','没做穿刺活检。已有术后病理报告。','No biopsy this time. I have pathology slides from a previous surgery.'])
    assert(!caseFacts(s).noSpecimen,s)
})

test('a combined charge covers the named count only and excludes future specimen review from present advice',()=>{
  for(const lang of ['zh','en'] as const){
    const zh=lang==='zh',b=visit(zh),before=structuredClone(b)
    assert(clarifyCombinedVisit(b,lang))
    assert.deepEqual(b.alternativeCny,before.alternativeCny)
    assert.deepEqual(b.medical,before.medical)
    assert.doesNotMatch(b.alternativeNote,/另计|charged separately/i)
    const rows=applicableVisitItems(b,caseFacts(zh?'没做过活检':'No biopsy yet'),lang)
    assert.deepEqual(rows,[b.extras![1],b.extras![2],b.extras![4]])
    b.extras![0].cny=[120,125]
    assert.deepEqual(applicableVisitItems(b,caseFacts(''),lang),b.extras)
    for(const variant of [{alternativeBasis:'variable'},{alternativeCny:[100,200]},{alternativeNote:'初诊不含超声，如需超声则按需另计。'}]){
      const draft={...before,...variant} as Budget
      assert(!clarifyCombinedVisit(draft,lang))
    }
  }
})

test('unavailable specimens affect optional items, FAQs and support advice without losing a future diagnostic condition',()=>{
  const b=visit(false),reply='Ask about a pathology slide review at this visit.'
  b.extras!.push({item:'Rehabilitation',note:'Not applicable to this visit.',billing:'conditional',cny:null})
  const report={aning:{budget:{...b,uncertainty:reply,costAdvice:'Costs depend on whether another scan is needed.',
    guide:{faq:Array.from({length:7},(_,i)=>['Question?',i===2||i===5?reply:'Useful answer.']),family:[['How can I help?',reply]]}},
    team:{costFactors:reply,preparation:[],teamOverview:'After a future biopsy the clinician may need a pathology review.'}}} as unknown as GeneratedReport
  alignVisitRecords(report,'en','No biopsy yet. Only asking for a consultation.')
  assert.doesNotMatch(JSON.stringify(report.aning.budget),/pathology|Rehabilitation/i)
  assert.match(report.aning.team.teamOverview!,/future biopsy/)
  const once=structuredClone(report)
  alignVisitRecords(report,'en','No biopsy yet. Only asking for a consultation.')
  assert.deepEqual(report,once)
})
