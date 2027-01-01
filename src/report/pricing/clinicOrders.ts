import { OrderLedger } from './orderLedger.js'
import { orderId, type OrderKind, type OrderMatch } from './orderMatch.js'
import type { EpisodeBill } from './episodeLedger.js'

// A price book is not a clinical service directory. Resolve the department
// independently and make clear which site, if any, supplied the example.
// Institutional programme pages, never an individual doctor's availability.
const departments={
  paediatricReview:['小儿外科','Paediatric surgery','https://www.pkufh.com/Html/Doctors/Main/Index_978.html',
    '先核对年龄和病理结果，确认由哪个儿童专科接诊。','Review age and pathology before choosing a paediatric service.'],
  recordsVisit:['血液内科','Haematology','https://www.pkufh.com/Html/Departments/Main/Index_1565.html',
    '把既往治疗经过与近期报告放在一起，判断下一步评估需要什么。','Review treatment history alongside recent reports and identify what further assessment may be useful.'],
  thoracicAssessment:['呼吸和危重症医学科','Respiratory medicine','https://www.pkufh.com/Html/Doctors/Main/Index_721.html',
    '先判断胸部症状可能的原因和紧急程度，再决定是否需要拍片。','Assess the cause and urgency of chest symptoms and decide whether imaging would help.'],
  stagingReview:['头颈肿瘤多学科门诊','Head and neck oncology','https://www.pkufh.com/Html/News/Articles/33367.html',
    '先讨论分期和治疗目标，带着评估结果再向粒子治疗中心咨询。','Clarify the stage and treatment goals before seeking a particle therapy opinion.'],
  concurrentPlatinum:['放射治疗科','Radiation oncology','https://www.pkufh.com/Html/Departments/Main/Detail_33.html',
    '复核鼻咽和颈部影像、病理及风险因素，讨论是否需要联合化疗。','Review the pathology, nasopharyngeal and neck scans and risk factors before discussing chemotherapy.'],
  consolidation:['胸部放疗科','Thoracic radiation oncology','https://www.zchospital.com/cn/expert/367',
    '先确认胸部病灶和受累淋巴结范围，再讨论放化疗及其后的评估时点。','Review tumour and lymph node extent, then discuss chemoradiotherapy and the timing of reassessment.'],
  cranialAndOral:['放射治疗科','Radiation oncology','https://www.pkufh.com/Html/Departments/Main/Detail_33.html',
    '结合脑部影像和神经系统症状，先讨论局部治疗的必要性和时机。','Review brain imaging and neurological symptoms to discuss the need and timing of local treatment.'],
  inductionResection:['胸外科','Thoracic surgery','https://www.pkufh.com/Html/Departments/Main/Index_1564.html',
    '评估能否切除、预期切除范围和术前治疗后的复查安排。','Review operability, the possible extent of resection and timing of reassessment after preoperative therapy.'],
  breast:['甲状腺乳腺外科','Breast surgery','https://www.pkufh.com/Html/Departments/Main/Detail_128.html',
    '根据病理分型和腋窝淋巴结情况，讨论能否保乳和治疗先后顺序。','Use pathology and lymph node findings to discuss breast conservation and treatment order.'],
} as const
export function serviceCard(kind:OrderKind){
  return departments[kind as keyof typeof departments]??departments.breast
}

// Illustrative, self-pay orders for an unbound enquiry. No dose is
// calculated from a patient record. Standardised treatment quantities
// are used solely to compare the cost of a stated set of services.
// Each provider's tariff, unit rules and acquisition date are retained.
export function clinicOrder({kind,fractions}:OrderMatch,zh:boolean):EpisodeBill|undefined {
  if(fractions!==undefined&&
    (kind==='breastAdjuvant'?fractions!==25:kind!=='concurrentPlatinum'&&kind!=='consolidation'))return
  const pick=(cn:string,en:string)=>zh?cn:en
  const zhejiang=kind==='consolidation'
  const book=new OrderLedger(zhejiang?'zhejiangCancer':'pkufh')
  const source=orderId(kind)
  book.reference(serviceCard(kind)[2])
  const clinic=zhejiang?pick('浙江省肿瘤医院','Zhejiang Cancer Hospital'):
    pick('北京大学第一医院','Peking University First Hospital')
  const opening=zh?'以'+clinic+'普通部全额自费为例，':'For general-service self-pay care at '+clinic+', '
  const labs=(n:number)=>book.group(pick('血常规及肝肾功能监测','Blood counts, ALT and creatinine'),
    pick('血常规、丙氨酸氨基转移酶和肌酐各计 '+n+' 次，其他化验按医嘱调整。',
      'Includes '+n+' checks each of blood counts, ALT and creatinine. Extra tests depend on clinical need.'),
    ['cbc',n],['alt',n],['creatinine',n])
  function consultation(){
    if(!book.rule('bjOfficeTerms'))return
    book.group(pick('专科初诊及已有报告解读','First specialist consultation with your existing reports'),
      pick('按副主任医师门诊一次计，医生当面看已有结果。不含重新读片、取样或书面会诊。',
        'One visit with an associate chief physician to discuss existing results. A formal second reading, biopsy or written opinion is separate.'),
      ['visit'],['associate'])
  }
  const mdt=()=>{
    if(!book.rule('bjOfficeTerms'))return
    book.group(pick('多学科门诊评估','Multidisciplinary assessment'),
      pick('按两个受邀科室各一位主任医师参加一次讨论估算，已含门诊内的资料解读。',
        'One joint assessment with two invited chief physicians from different departments, including discussion of existing reports.'),
      ['teamVisit',2])
  }
  function slides(markers=0){
    book.group(pick(markers?'病理切片会诊与免疫组化':'院外病理切片会诊',markers?'Pathology review and immunostaining':'Outside slide review'),
      pick('按高级职称病理医生复核不超过 10 张切片'+(markers?'，另做 '+markers+' 张常规免疫组化染色。':'，额外制片或染色另计。'),
        'Review of up to 10 slides by a senior pathologist'+(markers?', with routine immunostaining on '+markers+' slides.':'. Additional preparation or staining costs extra.')),
      ['slides'],...markers?[['ihc',markers] as ['ihc',number]]:[])
  }
  const imaging=(region:string,n=1)=>book.group(pick('增强磁共振及对比剂','Contrast MRI and contrast agent'),
    pick(region+'，按 '+n+' 个部位、同一次检查用一瓶对比剂估算。',region+', '+n+' region'+(n>1?'s':'')+' in one visit, with one vial of contrast.'),
    ['mrEnhanced',n],['mrAgent'])
  function surgeryAdmission(lung:boolean,axillary:boolean) {
    // One operation with a second procedure through the same incision.
    // Stay is an explicit planning example, not a prediction of discharge.
    if(lung) {
      book.reference('https://pubmed.ncbi.nlm.nih.gov/32309203/')
      book.reference('https://www.jnjmedtech.com/system/files/pdf/laparoscopic-stapler-comparison-chart.pdf')
      book.surgery(pick('肺叶切除与胸腔淋巴结清扫','Lobectomy and thoracic lymph node dissection'),
        pick('按单侧常规肺叶切除并经同一切口清扫淋巴结计。全肺切除或袖式切除的费用不同。',
          'One standard lobectomy with lymph node dissection through the same incision. A pneumonectomy or sleeve resection would cost differently.'),
        'lobectomy','chestNodes',true)
      book.group(pick('胸腔镜吻合器及钉仓','Thoracoscopic stapler and reloads'),
        pick('以一把吻合器和五个配套钉仓为例。实际数量取决于切除范围。',
          'One stapler and five compatible reloads in this example. The number used depends on the extent of resection.'),
        ['stapler'],['reloadWhite',3],['reloadGreen',2])
    } else {
      book.surgery(axillary?pick('单侧乳房切除与腋窝淋巴结清扫','Unilateral mastectomy and axillary dissection'):
        pick('单侧乳房切除与前哨淋巴结切除','Unilateral mastectomy and sentinel node excision'),
        pick('按同一切口完成两项操作、不做乳房重建估算。术式和腋窝处理由外科医生评估。',
          'Both procedures through one incision, without reconstruction. Your surgeon will advise on breast and lymph node surgery.'),
        'mastectomy',axillary?'axillary':'sentinel',true)
    }
    book.group(pick('全身麻醉、手术病理及病房照护','General anaesthesia, surgical pathology and ward care'),
      pick('按麻醉 '+(lung?3:2)+' 小时、手术标本常规病理一次、三人间及住院诊查 5–7 天估算，含首日一级护理和其余天数二级护理。',
        (lung?'Three':'Two')+' hours of anaesthesia, one routine pathology exam and 5–7 days in a three-bed ward with daily rounds and nursing.'),
      [lung?'bronchial':'general'],...lung?[['extraChest'] as ['extraChest']]:[],['diagnosis'],['bed',[5,7]],['dailyReview',[5,7]],['nursing1'],['nursing2',[4,6]])
  }
  function imrt(n:number) {
    const cap=zhejiang?30:24
    const delivery=zh?'以常规分割 '+n+' 次为例，基础照射'+(n>cap?'最多按 '+cap+' 次收费。':'按实际次数计费。'):
      'For '+n+' conventionally fractionated sessions, '+(n>cap?'the basic delivery charge is capped at '+cap+' sessions.':'delivery is billed per session.')
    book.conventionalImrt(pick('调强放疗定位、计划与验证','IMRT simulation, planning and verification'),
      pick('包含一次模拟定位、一套调强计划和一次验证。','One simulation, one intensity-modulated plan and one verification.'),
      pick('调强放疗基础照射','Basic IMRT delivery'),delivery,[n,n])
  }
  if(kind==='paediatricReview'){
    consultation()
    return book.finish(source,{
      standard:pick('儿童外科初诊和已有资料复核','Paediatric surgical assessment and records discussion'),
      caption:pick('一次儿童专科面诊','One paediatric specialist consultation'),
      standardNote:opening+pick('包括一次小儿外科门诊和已有报告解读。','the estimate covers one paediatric surgical visit to discuss existing reports.'),
      decision:pick('先确认就诊人的年龄和病理结果。未成年人需要由儿童专科判断诊断和治疗范围，再讨论是否需要手术。',
        'Confirm the patient’s age and pathology findings. A paediatric team needs to assess the diagnosis before considering surgery.'),
      advice:pick('如需重新判断切片或补做影像，项目会由儿童专科根据已有资料确定。',
        'The paediatric team can check whether a formal slide review or more imaging is needed.'),
      limits:pick('新检查、手术和住院费用需按儿童专科评估后的方案核算。',
        'Further tests, surgery and hospital care depend on the paediatric assessment.'),
      action:pick('请发来患者年龄和已有病理报告，我们可以先协助确认接诊科室和预约要求。',
        'Send the patient’s age and available pathology reports. We can help identify the right clinic and check appointment requirements.'),
    })
  }
  if(kind==='recordsVisit'){
    consultation()
    const price=book.separateRate('slides')?.toLocaleString('en-US')
    return book.finish(source,{
      standard:pick('血液科专科初诊与报告解读','Haematology consultation and records discussion'),
      caption:pick('一次面诊，含已有报告解读','One visit to discuss existing results'),
      standardNote:opening+pick('一次血液科面诊包括询问病史和分析现有检查报告。','one haematology appointment covers your history and discussion of existing test reports.'),
      decision:pick('血液科会结合病理报告和既往治疗记录，讨论下一步评估需要哪些资料。','A haematologist can review your pathology reports and treatment history with you and identify what else is needed.'),
      advice:price?pick('若请高级职称病理医生复核外院切片，不超过 10 张的基础费为 '+price+' 元。',
        'If you need a senior pathologist to re-read up to 10 outside slides, the separate base fee is CNY '+price+'.'):
        pick('病理医生另行复核切片时，费用取决于切片数量和是否需要补做染色。',
          'A separate pathology review depends on the number of slides and whether new stains are needed.'),
      limits:pick('补做检查、新活检和额外染色另计。','New tests, a new biopsy and additional staining would be separate.'),
      action:pick('带上已有报告和各线治疗记录，我们可以帮你确认是否需要携带切片。','We can check whether to bring slides alongside your reports and treatment history before you travel.'),
    })
  }
  if(kind==='thoracicAssessment'){
    consultation()
    book.group(pick('胸部 CT 平扫','Chest CT without contrast'),
      pick('以医生需要新做一次胸部平扫为例。如已有可用影像，先请医生判断是否需要重拍。','One chest scan if needed. Bring any earlier images so the doctor can check whether a repeat is necessary.'),['ct'])
    return book.finish(source,{
      standard:pick('胸部症状初诊和胸部 CT','Initial chest assessment and chest CT'),
      caption:pick('一次门诊和一次胸部平扫','One consultation and a chest CT'),
      standardNote:opening+pick('包括一次专科门诊和一次胸部 CT 平扫。','the example covers one specialist visit and a chest CT without contrast.'),
      decision:pick('先由呼吸专科结合症状和已有影像查明原因。仅凭目前资料还不能确定肿瘤类型或是否需要放疗。',
        'Start with a respiratory review of your symptoms and any scans. The available information cannot establish a tumour type or whether radiotherapy is needed.'),
      advice:pick('增强扫描、取样、病理和分期检查要按发现的病变安排。','Contrast imaging, biopsy, pathology and staging depend on what the initial review shows.'),
      limits:pick('如需做分期检查，可以先把现有影像发给专科，确认哪些检查能沿用。','If staging is needed, ask the specialist which of your previous scans can be used.'),
      action:pick('把症状开始的时间和已有胸部检查发给我们，可以先帮你确认来华需挂哪一科。','Send your symptom timeline and any chest reports so we can help identify the right clinic in China.'),
    })
  }
  if(kind==='stagingReview'){
    mdt()
    slides(2)
    imaging(pick('头颈部增强检查','Head and neck MRI'),2)
    book.group(pick('全身 PET-CT 和显像剂','Whole-body PET-CT and tracer'),
      pick('一次从头到脚的扫描，按躯干检查加全身扩展及一份显像药估算。重复扫描另计。',
        'One head-to-toe scan, including the whole-body extension to the trunk scan and a tracer allowance.'),
      ['petTorso'],['petWhole'],['fdg',10])
    return book.finish(source,{
      standard:pick('头颈肿瘤多学科评估与分期检查','Head and neck cancer assessment and staging'),
      caption:pick('含病理会诊与示例分期影像','Includes pathology and staging scans'),
      standardNote:opening+pick('包括一次多学科评估、病理复核、增强磁共振和全身 PET-CT。','this covers a multidisciplinary review, pathology, contrast MRI and whole-body PET-CT.'),
      decision:pick('先请放疗科确认肿瘤范围、淋巴结及远处病灶，再比较不同放疗技术对吞咽、唾液腺等功能的影响。','Staging helps the team compare treatment options and how each could affect swallowing and salivary function.'),
      advice:pick('示例按需要补齐两种影像计算，已有检查能沿用时可少做相应项目。','This assumes both scans are needed. Suitable existing scans can reduce the cost.'),
      limits:pick('治疗前牙科处理、放疗定位及照射由后续方案决定。','Dental treatment, radiotherapy simulation and treatment depend on the subsequent plan.'),
      action:pick('发来病理报告和影像清单，我们可以帮你确认哪些能沿用，再咨询粒子中心是否适合。','Send a list of scans and pathology reports so we can check what can be reused and ask a particle centre about suitability.'),
    })
  }
  return therapy()
  function therapy():EpisodeBill|undefined {
    // Trials and protocols inform quantities only. The unit prices come
    // exclusively from the general-care schedule of the selected site.
    const drugGuidance='https://www.nhc.gov.cn/yzygj/c100067/202601/460c2377aa294b55baacd339b8b19eb8/files/%E6%96%B0%E5%9E%8B%E6%8A%97%E8%82%BF%E7%98%A4%E8%8D%AF%E7%89%A9%E4%B8%B4%E5%BA%8A%E5%BA%94%E7%94%A8%E6%8C%87%E5%AF%BC%E5%8E%9F%E5%88%99%EF%BC%882025%E5%B9%B4%E7%89%88%EF%BC%89.pdf'
    const ct=(n:number)=>book.group(pick('增强 CT 和对比剂','Contrast CT with contrast agent'),
      pick('一次检查按 '+n+' 个部位和两瓶 50 毫升对比剂估算。','One scan covering '+n+' regions and two 50 ml bottles of contrast.'),
      ['ctEnhanced',n],['ctAgent',2])
    const preop=(lung:boolean)=>{
      book.group(pick('心电图、血检与术前评估','ECG, blood tests and surgical assessment'),
        pick((lung?'肺通气功能、心电图各一次':'心电图一次')+'，血常规、丙氨酸氨基转移酶和肌酐各两次。',
          'One ECG'+(lung?' and a lung function test':'')+', plus two checks each of blood counts, ALT and creatinine.'),
        ['ecg'],...lung?[['spirometry'] as ['spirometry']]:[],['cbc',2],['alt',2],['creatinine',2])
    }
    const more=pick('示例计入表内药品、检查和服务，其他用药、额外耗材、并发症处置和延长住院另计。',
      'This example covers the listed medicines, tests and services. Other drugs, additional supplies, complications and longer stays cost extra.')
    const ask=pick('把近期病理、影像和已有方案发给我们，可以先核对要做的项目和次数，再安排来华时间。',
      'Send the latest pathology, scans and any proposed plan. We can check the expected services and visits before you book travel.')
    if(kind==='concurrentPlatinum'&&fractions&&Number.isInteger(fractions)&&fractions>=33&&fractions<=35){
      book.reference('https://ascopubs.org/doi/10.1200/JCO.20.03237')
      book.reference('https://pmc.ncbi.nlm.nih.gov/articles/PMC8974421/')
      book.reference('https://pmc.ncbi.nlm.nih.gov/articles/PMC13009139/')
      consultation()
      slides()
      imaging(pick('鼻咽及颈部','Nasopharynx and neck'),2)
      book.group(pick('血浆 EB 病毒检测','Plasma EBV DNA test'),pick('按一次病毒核酸定量检测估算。','One quantitative viral DNA test.'),['ebv'])
      imrt(fractions)
      // Reference adult BSA 1.6 m². Two 100 mg/m² cycles, not a
      // patient-specific dose. No double billing for IV administration.
      book.group(pick('两周期同步化疗用药和输液','Two cycles of concurrent chemotherapy'),
        pick('以顺铂两周期、每周期配药和输液各一次并含一种止吐药为例。用量取决于体表面积和肾功能。',
          'Two cycles of cisplatin, with preparation, infusion and one anti-nausea medicine per cycle. Amounts vary with body size and kidney function.'),
        ['cisplatin',32],['preparation',2],['infusion',2],['antiemetic',2])
      labs(7)
      return book.finish(source,{
        standard:pick('鼻咽癌调强放疗与同步化疗示例','Nasopharyngeal IMRT and concurrent chemotherapy example'),
        caption:pick('含放疗、两周期化疗及所列检查','Radiotherapy, two chemotherapy cycles and listed tests'),
        standardNote:opening+pick('包括评估、'+fractions+' 次调强放疗、两周期同步化疗和所列复查。','the estimate covers assessment, '+fractions+' IMRT sessions, two concurrent chemotherapy cycles and the listed tests.'),
        decision:pick('先复核分期和风险。只有肿瘤科确认需要同步化疗，才需要把这部分用药计入预算。',
          'Review stage and risk first. The chemotherapy cost applies only if your oncology team recommends concurrent treatment.'),
        advice:pick('如果只需放疗，或采用其他药物和周期，费用会相应变化。住院、补液和营养支持按需要安排。',
          'Radiotherapy alone or a different regimen would change this estimate. Admission, hydration and nutritional support depend on your needs.'),
        limits:more,action:ask,quantity:[fractions,fractions],
      })
    }
    if(kind==='consolidation'&&fractions===30){
      book.reference(drugGuidance+'#page=107')
      book.reference('https://www.eviq.org.au/getmedia/b844e223-d310-4514-9bcb-4ce27374cf45/ID-379-Respiratory-NSCLC-Chemoradiation-Definitive-Cisplatin-and-Etoposide-protocol-and-PI.pdf.aspx')
      book.group(pick('门诊、病理会诊与免疫组化','Clinic visit, pathology and immunostaining'),
        pick('普通门诊、院外病理会诊各一次，免疫组化一项。','One outpatient visit, one outside pathology review and one immunostain.'),
        ['zVisit'],['zSlides'],['zIhc'])
      book.group(pick('胸部增强 CT 与复查','Contrast chest CT and reassessment'),
        pick('治疗前后各一次，每次含一瓶对比剂。如可沿用已有影像，无需重复。','Two scans with one bottle of contrast each. Earlier scans may be reusable.'),
        ['zCte',2],['zAgent',2])
      book.group(pick('全身 PET-CT 与显像剂','Whole-body PET-CT and tracer'),
        pick('按一次躯干扫描、全身扩展和一份显像药估算。','One trunk scan with a whole-body extension and one tracer unit.'),
        ['zPetTorso'],['zPetExtra'],['zFdg'])
      imrt(fractions)
      // One EP reference course, BSA 1.6 m². The catalogue explicitly
      // permits pricing these two products per mg. Days 1/29 overlap.
      book.group(pick('两周期同步化疗及止吐药','Two chemotherapy cycles and anti-nausea medication'),
        pick('以依托泊苷和顺铂为例，含四次止吐用药，输液服务单列。','Etoposide and cisplatin with four anti-nausea treatments. Infusions are listed separately.'),
        ['zCis',320],['zEto',800],['zAntiemetic',4])
      // Thirteen four-weekly administrations in a 52-week example.
      // The commercial presentation is 500 mg. Zero-price donated stock
      // and externally supplied vials are separate catalogue rows.
      book.group(pick('免疫巩固药费（一年示例）','Consolidation medicine, one-year example'),
        pick('若治疗后病情未进展且适合巩固治疗，以度伐利尤单抗 13 次、每次 3 支的全额自费药价估算。',
          'If there is no progression and your team recommends consolidation, this example prices 13 visits with three vials of durvalumab per visit.'),
        ['durvalumab',39])
      book.group(pick('输液及血液监测','Infusion services and blood monitoring'),
        pick('化疗输液 12 天，巩固输液 13 次。血常规、丙氨酸氨基转移酶和肌酐各 19 次。',
          'Twelve chemotherapy infusion days and 13 consolidation infusions. Includes 19 checks each of blood counts, ALT and creatinine.'),
        ['zInfusion',25],['zCbc',19],['zAlt',19],['zCr',19])
      return book.finish(source,{
        standard:pick('调强放疗、同步化疗及免疫巩固示例','IMRT with concurrent chemotherapy and consolidation example'),
        caption:pick('含两周期化疗、放疗及一年巩固用药','Two chemotherapy cycles, radiotherapy and a year of consolidation'),
        standardNote:opening+pick('按在杭省级公立医院放疗标准和该院公开价，计入所列检查、同步放化疗和一年免疫巩固。','the listed tests, chemoradiotherapy and a year of immunotherapy use the provincial radiotherapy schedule and hospital prices.'),
        decision:pick('仅以医生确认不能手术的局部晚期非小细胞肺癌为例。放化疗后要重新评估能否接受免疫巩固。',
          'This example assumes confirmed unresectable, locally advanced non-small cell lung cancer. Eligibility for consolidation needs reassessment after chemoradiotherapy.'),
        advice:pick('免疫药是主要开支。能否开始、实际用几次和选用哪种药，都要看复查结果和耐受情况。',
          'Immunotherapy is the largest cost. Follow-up findings and tolerance determine whether it starts, which product is used and how many visits are needed.'),
        limits:pick('按普通门诊安排，国际门诊收费不同。住院、额外影像引导和其他支持用药另计。',
          'This assumes general outpatient care. International services have different charges. Admission, extra image guidance and other supportive medicines are separate.'),
        action:ask,quantity:[30,30],
      })
    }
    if(kind==='cranialAndOral'){
      book.reference(drugGuidance)
      consultation()
      book.group(pick('靶向药费（三个月示例）','Targeted medicine, three-month example'),
        pick('若专科确认适用，以奥希替尼 30 片装三盒估算。更换药品或规格会影响药费。','If appropriate, this prices three 30-tablet packs of osimertinib. The product and pack size affect the cost.'),
        ['osimertinib',3])
      book.group(pick('放疗模拟定位、计划和验证','Simulation, planning and verification'),
        pick('常规光子放疗定位、计划和验证各一次。','One simulation, plan and verification for conventional radiation.'),['simulation'],['plan'],['verification'])
      book.group(pick('常规全脑放疗','Conventional whole-brain radiation'),
        pick('以医生选择普通外照射 10 次为例。立体定向放疗需另做预算。','Ten conventional treatment sessions in this example. Stereotactic treatment has a different cost.'),['ordinaryBeam',10])
      imaging(pick('头颅增强检查','Brain MRI'))
      ct(3)
      labs(3)
      return book.finish(source,{
        standard:pick('三个月靶向药与常规全脑放疗示例','Three months of targeted medicine and conventional whole-brain radiation'),
        caption:pick('三个月用药、一次放疗疗程和所列检查','Three months of medicine, radiation and listed tests'),
        standardNote:opening+pick('计入专科门诊、三盒靶向药、一次常规全脑放疗疗程和所列复查。','this covers a visit, three medicine packs, a conventional radiation course and the listed follow-up tests.'),
        decision:pick('脑部病灶的数量、位置和症状会影响是否需要放疗及放疗方式。先请专科评估再按所选方案安排。',
          'The number, location and symptoms of brain lesions influence the need for radiation and its type. Review these with your specialist first.'),
        advice:pick('这里只算前三个月药费。如需继续服药，可根据后续处方和复查频率再做预算。',
          'The medicine cost covers the first three months only. Further treatment and tests depend on the next review.'),
        limits:more,action:ask,
      })
    }
    if(kind==='inductionResection'){
      book.reference('https://pubmed.ncbi.nlm.nih.gov/40454705/')
      consultation()
      slides()
      ct(2)
      imaging(pick('头颅增强检查','Brain MRI'))
      book.group(pick('术前靶向药费示例','Preoperative targeted medicine example'),
        pick('以研究中的九周用药窗口估算。若按 30 片整盒购买奥希替尼，需要三盒，剩余药片不重复计费。',
          'For a nine-week study window, buying osimertinib in 30-tablet packs would require three packs. Leftover tablets are counted only once.'),
        ['osimertinib',3])
      preop(true)
      surgeryAdmission(true,false)
      return book.finish(source,{
        standard:pick('术前靶向治疗与肺叶切除预算示例','Preoperative targeted therapy and lobectomy example'),
        caption:pick('含术前用药、手术及示例住院费用','Medicine, surgery and listed inpatient care'),
        standardNote:opening+pick('计入术前复核和用药、单侧肺叶切除与淋巴结清扫、麻醉、主要耗材及所列病房费用。',
          'this includes review, preoperative medicine, one lobectomy, lymph node dissection, anaesthesia, major supplies and listed ward costs.'),
        decision:pick('先由胸外科评估能否切除，并由肿瘤科复核基因结果。术前用药仅为费用示例，不能据此确定治疗顺序。',
          'Ask the thoracic surgeon about resectability and the oncologist to review the genetic report. The medicine example does not determine your treatment sequence.'),
        advice:pick('如果需要联合化疗、扩大切除或术后长期用药，需根据新方案另做预算。',
          'Combination chemotherapy, more extensive surgery and long-term medication after surgery would require a different budget.'),
        limits:more,action:ask,
      })
    }
    if(kind==='breastPerioperative'||kind==='breastAdjuvant'){
      const peri=kind==='breastPerioperative',adjuvant=kind==='breastAdjuvant'
      mdt()
      slides(4)
      // Costs reflect a single example of packaged quantities, not a
      // choice between drugs. BSA 1.6 m²; the carboplatin example assumes
      // a 500 mg order. Round to whole packs independently at each visit.
      if(peri){
        book.reference('https://www.eviq.org.au/medical-oncology/breast/neoadjuvant-adjuvant/4152-breast-neoadjuvant-adjuvant-carboplatin-pacl')
        book.group(pick('术前两阶段化疗药费','Preoperative chemotherapy medicines'),
          pick('以紫杉醇和卡铂、随后多柔比星和环磷酰胺各四周期为例，用量随身体状况调整。',
            'Four cycles of paclitaxel and carboplatin followed by four of doxorubicin and cyclophosphamide in this example. Actual doses vary.'),
          ['paclitaxel',60],['carboplatin',20],['doxorubicin',40],['cyclophosphamide',20])
        book.group(pick('术前及术后免疫药费','Immunotherapy before and after surgery'),
          pick('若适合帕博利珠单抗，以术前 8 次、术后 9 次，每次两支估算。术后是否继续取决于专科评估。',
            'If appropriate, the example prices two vials of pembrolizumab per visit for eight visits before surgery and nine afterwards, subject to reassessment.'),
          ['pembrolizumab',34])
      }
      const tests=peri?19:6
      book.group(pick('围手术期检查和血液监测','Perioperative tests and blood monitoring'),
        pick('心电图一次，血常规、丙氨酸氨基转移酶和肌酐各 '+tests+' 次。',
          'One ECG and '+tests+' checks each of blood counts, ALT and creatinine.'),
        ['ecg'],['cbc',tests],['alt',tests],['creatinine',tests])
      surgeryAdmission(false,peri)
      if(adjuvant){
        book.reference('https://www.eviq.org.au/getmedia/6a96f78b-4ba4-4c1e-b46e-6494fe231820/ID-24-Breast-adjuvant-TC-DOCEtaxel-and-CYCLOPHOSPHamide-protocol-and-PI.pdf.aspx')
        book.reference('https://pmc.ncbi.nlm.nih.gov/articles/PMC9273574/')
        book.group(pick('四周期辅助化疗及输液','Four cycles of adjuvant chemotherapy'),
          pick('以多西他赛和环磷酰胺为例，含四次输液、八组配药和四次止吐用药。',
            'Docetaxel and cyclophosphamide, four infusions, eight drug preparations and four anti-nausea treatments.'),
          ['docetaxel',24],['cyclophosphamide',20],['infusion',4],['preparation',8],['antiemetic',4])
        imrt(25)
      }
      if(peri)book.group(pick('配药、输液和止吐药','Preparation, infusions and anti-nausea medicine'),
        pick('同日联合用药按一条输液通路计算，含 41 组配药、25 次输液和八次止吐用药。',
          'One infusion service per treatment day. Includes 41 preparations, 25 infusions and eight anti-nausea treatments.'),
        ['infusion',25],['preparation',41],['antiemetic',8])
      return book.finish(source,{
        standard:peri?pick('三阴性乳腺癌围手术期费用示例','Perioperative triple-negative breast cancer example'):
          pick('乳房切除、辅助化疗及调强放疗示例','Mastectomy, chemotherapy and IMRT example'),
        caption:peri?pick('化疗、免疫药、手术和所列住院服务','Chemotherapy, immunotherapy and listed surgical care'):
          pick('手术、四周期化疗和常规分割放疗','Surgery, four chemotherapy cycles and radiation'),
        standardNote:opening+(peri?pick('计入评估、术前化疗、围手术期免疫用药、单侧手术和所列住院服务。',
          'this covers review, preoperative chemotherapy, perioperative immunotherapy, surgery on one side and the listed inpatient care.'):
          pick('只有医生确认需要时，才按单侧手术、四周期化疗和 25 次常规分割调强放疗准备这笔预算。',
            'this assumes unilateral surgery, four cycles of chemotherapy and 25 conventional IMRT sessions, only if your team recommends all three.')),
        decision:peri?pick('请先看最新病理、分期和身体状况，再和医生讨论是否适合术前化疗联合免疫治疗。术式要根据治疗反应重新评估。',
          'Review pathology, stage and general health before discussing preoperative immunotherapy with chemotherapy. Response can affect the choice of surgery.'):
          pick('先看病理、受体结果和分期。这里用一条可能的路径帮助准备预算，实际术式及是否要做后续治疗取决于专科评估。',
            'The example illustrates one possible pathway. Pathology, receptor tests and stage guide the type of surgery and whether additional treatment is appropriate.'),
        advice:peri?pick('免疫药是这份预算的主要开支。实际用药次数、能否保乳以及是否需要放疗，都会改变费用。放疗未计入。',
          'Immunotherapy is the largest expense. The number of visits, breast conservation and any later radiation can change the budget. Radiation is separate.'):
          pick('保乳、乳房重建或不同的术后方案需要分别估算。','Breast conservation, reconstruction or a different postoperative plan require separate estimates.'),
        limits:more,action:ask,...(adjuvant?{quantity:[25,25] as [number,number]}:{}),
      })
    }
  }
}
