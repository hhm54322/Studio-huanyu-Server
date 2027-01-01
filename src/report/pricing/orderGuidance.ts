import type { GeneratedReport } from '../types.js'
import { basicMaterials, teamRoles, visitActions } from '../carePlan.js'
import { clinicOrder,serviceCard } from './clinicOrders.js'
import { orderKind } from './orderMatch.js'

export function alignOrderGuidance(report:GeneratedReport,lang:'zh'|'en',request:string){
  const {budget:b,team:t,pricing}=report.aning
  const kind=orderKind(pricing?.budgetBasis?.source)
  if(!kind||report.aning.alert)return
  const zh=lang==='zh'
  const expected=clinicOrder({kind,fractions:b.imrtSessions??undefined},zh)
  if(!expected||expected.basis.digest!==pricing?.budgetBasis?.digest||b.standard!==expected.standard||
      expected.medical.length!==b.medical.length||expected.medical.some((r,i)=>r.item!==b.medical[i].item||
        r.cny?.some((n,j)=>n!==b.medical[i].cny?.[j])))return
  // The cost introduction already carries this clinical decision. Do not
  // repeat it as an adjacent description of the same single alternative.
  if(b.singlePlan&&b.standardDescription?.trim()===b.planComparison?.trim())delete b.standardDescription
  const site=serviceCard(kind)
  const pick=(cn:string,en:string)=>zh?cn:en
  const zhejiang=kind==='consolidation'
  const name=zhejiang?pick('浙江省肿瘤医院','Zhejiang Cancer Hospital'):pick('北京大学第一医院','Peking University First Hospital')
  const city=zhejiang?pick('杭州','Hangzhou'):pick('北京','Beijing')
  const department=site[zh?0:1],goal=site[zh?3:4]
  const early=kind==='thoracicAssessment'||kind==='paediatricReview'
  const records=kind==='recordsVisit'
  const contact=pick('预约时先确认普通部能否接诊、需要的证件和口译安排。','Confirm access to the general clinic, identification requirements and interpreting before booking.')
  const title=pick('专科评估','Specialist assessment')
  const wait=pick('确认门诊日期和检查安排后再购买机票。','Check appointment and test dates before booking travel.')
  const cost=pick('以上费用按普通部测算。特需、国际门诊需单独询价。','The example uses general-service rates. Ask separately about private or international care.')
  const role=pick(department+'医生',department+' specialist')
  const consult=pick('请医生说明哪些检查结果会改变下一步安排。','Ask which findings would change the next step.')
  // Replace a recommendation atomically. Do not carry the prior hospital's
  // contact, doctor's name, schedule or departmental volume onto this card.
  const primary={
    name,city,level:department,levelLabel:pick('建议科室','Suggested department'),highlight:title,choiceSummary:name+' · '+department,
    profile:pick('可先向'+department+'咨询现有资料能否用于初评。','Check which records the '+department.toLowerCase()+' service can use for the initial review.'),
    tech:goal,international:contact,wait,fee:cost,feeLabel:pick('自费就诊','Self-pay visits'),volume:'',
    fit:pick('希望在出行前了解专科评估和自费项目的患者。','Patients comparing assessment options and self-pay costs before travel.'),
    reason:expected.decision,mdt:consult,doctors:[{role,department,duty:goal,why:consult}],contacts:[role],
  }
  const alternatives=early?[]:t.hospitals.filter(h=>h.name!==name &&
    !(zhejiang?/浙江省肿瘤医院|Zhejiang Cancer Hospital/i:/北京大学第一医院|北大医院|Peking University First Hospital/i).test(h.name))
  t.hospitals=[primary,...alternatives].slice(0,3)
  t.selection=pick('费用示例取自'+name+'普通部。'+goal,'The general clinic at '+name+' is the basis of the cost example. '+goal)
  if(b.singlePlan&&b.planComparison&&b.message?.includes(b.planComparison)){
    b.planComparison=expected.advice
  }
  if(early||records){
    const material=pick(records?'已有病理报告和历次治疗记录':'已有检查报告',records?'pathology reports and treatment history':'available test reports')
    const {titles,steps}=visitActions(b,lang,department,material)
    t.timeline.forEach((item,i)=>Object.assign(item,{title:titles[i],description:steps[i]}))
    t.timeline[1].description=goal
    if(early){
      t.preparation=basicMaterials(lang)
      t.roles=teamRoles(department,lang)
      t.teamOverview=goal
      t.requiredRecords=material
      t.optional=pick('如有，请带原始影像和近期就诊记录。','Bring original scans and recent medical notes if available.')
      t.background=pick('请说明症状何时出现、近期变化和目前在用的药。','Describe when symptoms started, any changes and current medicines.')
      t.upgradeIntro=expected.decision
      t.upgrade=pick('可以先核对既往资料、接诊科室和补查安排，再按医生意见细化预算。','Review the records, clinic choice and likely tests before refining the budget.')
      t.advancedQuestion=pick('这次需要直接安排治疗吗？','Should treatment be arranged now?')
      t.advancedAnswer=expected.decision
      if(b.guide)b.guide.faq[4]=[t.advancedQuestion,t.advancedAnswer]
      if(report.concerns?.length)report.concerns[0]={concern:t.advancedQuestion,solution:t.advancedAnswer}
    }
    if(records&&b.guide) {
      t.timeline[3].title=pick('确认后续安排','Confirm next steps')
      t.timeline[3].description=pick('问清下一步所需的资料和检查，是否需要另外申请书面意见。','Check which reports or tests are needed next and whether a written opinion requires a separate request.')
      b.guide.faq[5]=[pick('回国后怎样衔接复查？','How can I arrange follow-up at home?'),
        pick('就诊时问清需要复查的项目和时间，回国后和当地血液科确认安排。','Ask about the timing of further checks and discuss the plan with your local haematologist.')]
    }
    if(kind==='thoracicAssessment'){
      const old=b.disease
      report.disease=b.disease=pick('胸部症状评估','Assessment of chest symptoms')
      if(report.need===old)report.need=b.disease
      const prompt=pick('如呼吸困难正在加重或伴有胸痛，请立即就近急诊。','If breathing is getting worse or you have chest pain, seek emergency care immediately.')
      if(!b.message.includes(prompt))b.message=prompt+'\n'+b.message
    }
  }
  if(kind==='concurrentPlatinum'&&/诱导|induction/i.test(request)&&b.guide){
    b.guide.faq[2]=[pick('如果先做诱导化疗，费用会怎样变化？','How would induction chemotherapy change the cost?'),
      pick('表内按同步放化疗计。先做诱导化疗会改变药物、周期和到院时间，需结合分期和风险决定，不能沿用表中的两周期药费。',
        'This estimate uses concurrent treatment. Induction changes the drug schedule, cycle count and visits. Your team can assess its role based on stage and risk.')]
  }
}
