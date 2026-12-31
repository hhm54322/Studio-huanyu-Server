import { onlyIfNeeded } from './conditionalServices.js'
import { recordsVisit } from '../visitGuidance.js'
import type { Episode, Language } from './episode.js'
import { evaluationOnly } from '../comparisonScope.js'

// A condition on an entire item is different from a test that may be
// included in an otherwise necessary work-up. Do not split a bundle's price.
const conditionalName = /^(?:可能(?:的)?|必要时(?:加做)?|按需(?:加做)?|如需|可选|conditional |optional |possible |eventual |opcional |(?:pemeriksaan|ujian) (?:lanjut )?bersyarat)|\b(?:if (?:clinically )?(?:required|indicated|necessary|needed)|when (?:clinically )?(?:indicated|required|needed)|as needed|only if|somente se necessário|se necessári[oa]|jika perlu|bila diperlukan|apabila diperlukan|bersyarat|opcional)\b|(?:按需另计|如需另计)[.)。 ）]*$/i
const mixed = /[，；（）()]|(?:及|与|和|加做|连同)|\b(?:and|with|plus|dan|com|e)\b/i
const plan = /定位|计划设计|模拟定位|simulation|dosimetr|treatment planning|radiotherapy planning|planejamento|perencanaan|perancangan/i
const plus = /加(?:做|放疗)|另加|加上|\b(?:add|plus|with additional|mais|tambahan|tambah)\b/i
const planningItem = /放疗定位|定位与计划|放疗计划|计划设计|(?:radiotherapy|radiation) (?:simulation|planning)|planejamento (?:da |de )?radioterapia|perencanaan radioterapi|perancangan radioterapi/i

// Match a condition on the row itself. "Additional contrast only if
// indicated" does not make the original scan optional. A price range, a
// change in quantity or a possible package inclusion is not a trigger.
const wholeCondition = /^(?:是否加做由(?:接诊|主管)?医生(?:决定|判断|定)|必要时才(?:做|查|需|用)|非人人必做|可不(?:做|用|选)|仅按需|按需加做|仅在.{1,18}时(?:加做|收取|计费)|仅在.{0,12}需要时|(?:可免收|可免除|免收此项|可减免此项)|(?:(?:add|needed|required|performed|charged|repeat scans) )?only (?:if|when)\b|(?:may|can) be (?:waived|omitted) (?:if|when)\b|optional test\b|apenas (?:se|quando|acrescentad[oa] após)\b|somente (?:se|quando)\b|pode ser dispensad[oa] se\b|(?:hanya|cuma) (?:jika|bila|apabila)\b|(?:dapat|boleh) (?:dibebaskan|dikecualikan) (?:jika|apabila)\b)/i
const excludesTests = /(?:不含|不包含|不包括)(?:任何|所有)?(?:检查|化验)(?=[、，。；\s]|$)|\b(?:excludes?|does not include|without|tidak (?:termasuk|mencakup)|tanpa|não inclui|exclui|sem) (?:any |all )?(?:tests|examinations|exames|tes|ujian|pemeriksaan)(?=[.,;]|$)/i
const opinion = /问诊|门诊|初诊|第二意见|consultation|second opinion|konsultasi|opini kedua|pendapat kedua|consulta|segunda opinião/i
const newTests = /验血|抽血|影像检查|检查费|化验|血常规|增强扫描|\b(?:MRI|CT|AFP|HBV|HCV|ECG|EKG|blood test|blood count|lab tests?|laboratory tests?|hemograma|ujian darah|tes darah|radiografia|tomografia|praoperasi|praoperatif|pré-operatório)\b/i
const existing = /复阅|复核|审阅|读片|已有|病历|查体|\b(?:re[- ]?read|review|opinion|consulta|consultation|konsultasi|revisão|semakan|ulasan|tinjauan|peninjauan|penelaahan|existing|records|physical examination)\b/i

// A standalone billing condition applies to the entire row. A qualifier on
// ONE component ("ward stay, ICU if needed") leaves the main service intact.
const contingent = /^(?:按需(?:使用)?(?:另计|计费?|另行收费)|未使用则不发生|不使用不收费|按触发项目另计|仅[^，；。]{1,28}时触发|非必做全包|[^，；。]{0,12}若不用可省|(?:billed |charged |performed )?(?:as needed|on demand|only if needed|only if used|if required)(?: only| and billed separately)?|charged separately if (?:needed|used)|(?:cobrad[oa]s? )?(?:apenas se (?:necessári[oa]s?|utilizad[oa]s?)|sob demanda)|(?:hanya )?(?:(?:dibayar|dikenakan|ditagih|dicaj)(?: berasingan| terpisah)? )?(?:jika|bila|apabila) (?:diperlukan|perlu|digunakan)(?: sahaja| saja)?)$/iu
const wholeTrigger = /^(?:按需(?:拔除|拔牙|查|检查|加做|复查|另收|收取)|只有.{1,18}才(?:做|用|收取)|when needed only|apenas quando necessário|hanya jika perlu)/i
const separatedMedicines=/(?:不含|排除|除外|不包括)[^。；]{0,44}(?:[、与和及，]|不含)(?:药费|用药|药品)(?:[，；。]|$)|(?:exclude[sd]?|excluding|without) (?:any )?(?:medication|medicines|drugs)|(?:não inclui|sem) medicamentos|tidak termasuk (?:obat|ubat)/i
const medicine=/^(?:基础用药|基本用药|对症用药|常规药费|(?:basic |routine )?(?:medicines?|medications?|drugs?)\b|medicamentos\b|(?:obat|ubat)(?:an)?\b)/i
export function conditionalCharge(item:string, note:string) {
  if(wholeTrigger.test(note.trim()) || note.split(/[。；;，,.!\n]/).some(part=>contingent.test(part.trim())))return true
  if (onlyIfNeeded(item,note) || /^(?:仅当|仅在)/.test(note.trim())) return true
  if (/(?:资料|报告|原片|检查结果|病历)(?:经审核|符合要求|被接受|认可|齐全)?后?可免收(?:此项|该项|本项)?(?:费用)?[，。；\s]*$/.test(note))return true
  if (/^(?:conditional add-on|optional add-on|仅按需加做|tambahan bersyarat|adicional condicional)/i.test(note)) return true
  if (conditionalName.test(item) && !mixed.test(item)) return true
  return note.split(/[。；;，,.!\n]/).some(part => wholeCondition.test(part.trim()))
}

// Once an outpatient alternative expressly covers existing records only,
// undecided repeat imaging is not an inevitable admission charge. Keep a
// multiprojection repeat intact. Postoperative and follow-up scans are distinct.
const retest = /复拍|重拍|重做|复查|重复|repeat|repeti|ulang|semula/i
const imaging = /[Xx]线|影像|磁共振|超声|\b(?:MRI|CT)\b|[Xx][ -]?ray|\bscan|imag|ressonância|tomografia|radiografia|ultrassom|rontgen|pencitraan|imbasan|imejan/i
const requiredScan=/复核|复阅|会诊|解读|重拍费用另计|复查另计|治疗中|术中|术后|随访|出院|疗效|定位|导航|术前必需|必须重做|必需|\breview\b|interpretation|second opinion|consulta|revisão|semakan|peninjauan|post[- ]?(?:op|treatment)|intraoperative|after (?:therapy|surgery)|discharge|follow[- ]?up|planning|mandatory|required regardless|pós[- ]|alta hospitalar|seguimento|pasca|selepas|susulan|tindak lanjut/i

export function deferredVisitItem(row:Episode['medical'][number], b:Episode){
  if (row.billing === 'included' || row.billing === 'historical') return false
  const name = row.item.trim()
  if(medicine.test(name) && separatedMedicines.test(b.standardNote) &&
      /按实际使用|是否用药|仅用时|if used|se utilizado|jika digunakan/i.test(row.note))return true
  if (retest.test(name) && imaging.test(name) && recordsVisit(b) &&
      !requiredScan.test(name+' '+row.note) &&
      !/含(?:手术|治疗|疗程)|包括治疗|加治疗|surgery (?:and|with)|procedure plus|com cirurgia|dan pembedahan/i.test(name))return true
  if (conditionalCharge(name,row.note||'')) return true
  if (opinion.test(b.standard) && excludesTests.test(b.standardNote) &&
      newTests.test(name) && !existing.test(name)) return true
  // A primary opinion and an explicitly extended planning visit are two
  // different budgets. Simulation belongs only to the extended option.
  return planningItem.test(name) && evaluationOnly(b.standard) &&
    !plan.test(b.standard+' '+b.standardNote) && plus.test(b.alternative) && plan.test(b.alternative)
}

// A separate trip to hear the results of optional tests is conditional too.
// A follow-up for existing results, treatment or planned care stays in scope.
const resultsOnly = /^(?:复诊看结果|复诊解读本次检查结果|follow[- ]?up (?:to review|for) (?:these |new )?test results|retorno para ver os resultados dos exames|kontrol hasil tes baru|susulan untuk keputusan ujian baharu)$/i
export function dependentVisit(b:Episode, options:Episode['medical']){
  if(!options.length || !opinion.test(b.standard) || !options.some(r=>newTests.test(r.item) || /检查|磁共振|化验/.test(r.item)))return
  const remaining=b.medical.filter(r=>!options.includes(r))
  if(remaining.length!==2 || !remaining.some(r=>r.cny && (opinion.test(r.item)||/医事服务费/.test(r.item))))return
  const follow=remaining.find(r=>resultsOnly.test(r.item) && !existing.test(r.note) && !/原有|外院|prior|previous|anteriores|sebelum/i.test(r.note))
  if(follow){
    options.push(follow)
    options.sort((x,y)=>b.medical.indexOf(x)-b.medical.indexOf(y))
  }
}

const descriptions = {
  zh: ['放疗评估与计划','根据病理和影像评估放疗适用性。表内计入定位与计划设计，不含照射。'],
  en: ['Radiotherapy assessment and planning','The team reviews your records to assess suitability. The estimate includes simulation and planning, excluding radiation delivery.'],
  id: ['Evaluasi dan perencanaan radioterapi','Tim menelaah rekam medis untuk menilai kesesuaian radioterapi. Biaya mencakup simulasi dan perencanaan, tanpa penyinaran.'],
  ms: ['Penilaian dan perancangan radioterapi','Pasukan menyemak rekod untuk menilai kesesuaian radioterapi. Anggaran meliputi simulasi dan perancangan, tanpa penyinaran.'],
  pt: ['Avaliação e planejamento da radioterapia','A equipe analisa os exames para avaliar a indicação. O valor inclui simulação e planejamento, sem as sessões de irradiação.'],
}

export function alignVisitDescription(b:Episode,lang:Language){
  const names=b.medical.filter(r=>r.cny).map(r=>r.item).join(' ')
  if(!planningItem.test(names))return
  const [planning,description]=descriptions[lang]
  if (lang==='zh')
    b.standardNote=b.standardNote.replace(/仅含评估复核(?=[，。；]|$)/,'仅含评估复核、定位与计划设计')
  if(/(?:质子|pr[oó]ton|重离子|carbon ion)/i.test(b.standard) &&
     /IMRT|光子|photon/i.test(names) && !/质子|重离子|pr[oó]ton|carbon ion/i.test(names)){
    b.standard=planning
  }
  if(/按疗程实施|含.{0,18}照射实施|includes? (?:the )?(?:full course|irradiation)|inclui o tratamento completo|termasuk penyinaran/i.test(b.standardDescription ?? ''))
    b.standardDescription=description
}

const ranked = /主要(?:支出|费用|开销)|金额最大|最大(?:开销|支出|费用)|大头|较主要|占比最高|biggest|largest|main (?:expense|cost)|maior (?:despesa|custo)|terbesar|paling besar/i
const fees = /估价|多少钱|费用|报价|预算|estimat|cost|fees?|orçamento|preço|valor|kos|bayaran|biaya/i
export function alignOptionalCopy(b:Episode,options:Episode['medical'],lang:Language){
  const remaining = b.medical.map(r=>r.item).join(' ')
  const movedItems = options.map(r=>r.item).join(' ')
  const removedSupport = /支持/.test(movedItems) && !/支持/.test(remaining)
  const removedReview = /复查|监测|随访/.test(movedItems) && !/复查|监测|随访/.test(remaining)
  // Keep the writer's clinical explanation, removing only a now-obsolete
  // inclusion. Questions about an extra or a different option are retained.
  const align=(text:string)=>text.replace(/(?<![不未包])(?:包含|包括|含|计入)[^。，；\n]+/g, clause=>{
    if(removedSupport)clause=clause.replace(/[、和与及](?:疗程内)?必要支持(?:治疗)?(?=[与及和、]|$)/g,'')
    if(removedReview)clause=clause.replace(/[、和与及](?:期内|疗程后|治疗后)?复查(?=[与及和、]|$)/g,'')
    return clause
  })
  if(lang==='zh' && (removedSupport || removedReview)) {
    if(b.standardNote)b.standardNote=align(b.standardNote)
    if(b.standardDescription)b.standardDescription=align(b.standardDescription)
    if(b.costAdvice)b.costAdvice=align(b.costAdvice)
    for(const notes of [b.reminders,b.patientReminders])notes?.forEach((s,i)=>notes[i]=align(s))
    for(const entry of b.guide?.faq??[])if(fees.test(entry[0]))entry[1]=align(entry[1])
  }
  const deferredFollowup=options.some(r=>resultsOnly.test(r.item))
  if (deferredFollowup) {
    b.standardNote=b.standardNote.replace(/(一次门诊问诊查体)及医生认为必要的基础检查与复诊/,'$1')
    if (/仅换科室方向/.test(b.alternativeNote) && /检查与复诊/.test(b.alternativeNote)){
      b.alternativeNote=b.alternativeNote.replace(/可比仅换科室方向，仍只含/,'按另一个门诊情景估算，含')
      b.planComparison='如果只需问诊和查体，可参考初诊费用。医生建议补查时，备选方案还包含基础检查和复诊。'
    }
  }
  // Archived captions and FAQs may still call a now-conditional line the
  // main expense. Only revise claims that refer to the moved charge.
  const top=b.medical.filter(r=>r.cny).sort((x,y)=>y.cny![0]+y.cny![1]-x.cny![0]-x.cny![1])[0]
  const moved=(s:string)=>options.some(r=>s.toLowerCase().includes(r.item.toLowerCase()))
  if(top && (moved(b.costAdvice||'') && ranked.test(b.costAdvice) ||
        b.guide?.captions?.[0] && moved(b.guide.captions[0]))) {
    const name=top.chartLabel || top.item
    const unique=top.cny && !b.medical.some(r=>r!==top && r.cny && r.cny[0]+r.cny[1]>=top.cny![0]+top.cny![1])
    const title=b.medical.length>1 && unique ? ({
      zh:'主要支出为',en:'Main cost · ',id:'Biaya utama · ',ms:'Kos utama · ',pt:'Principal custo · ',
    })[lang]+name : b.medical.length===1?name:b.medical.map(r=>r.chartLabel||r.item).join(lang==='zh'?'、':', ')
    if(b.guide?.captions)b.guide.captions[0]=title
    const scope=b.medical.map(r=>r.item).join(lang==='zh'?'、':', ')
    const detail={
      zh:'本次按'+scope+'估算。是否加做其他项目，由医生看过资料后判断。',
      en:'This estimate covers '+scope+'. Ask which additional services you need after the review.',
      id:'Perkiraan ini mencakup '+scope+'. Tanyakan layanan tambahan yang diperlukan setelah peninjauan.',
      ms:'Anggaran ini meliputi '+scope+'. Selepas semakan, tanya perkhidmatan tambahan yang diperlukan.',
      pt:'A estimativa inclui '+scope+'. Após a avaliação, pergunte quais outros serviços serão necessários.',
    }[lang]
    b.costAdvice=detail
    if(lang==='zh' && b.next && moved(b.next))b.next=b.next.replace(/这一笔主要费用/g,'的收费条件')
    for(const qa of b.guide?.faq??[]){
      if(fees.test(qa[0]) && moved(qa[1]) && (ranked.test(qa[1]) || deferredFollowup))
        qa[1]=b.standardNote||detail
    }
  }
  if(!options.some(r=>/^(?:可能(?:的)?|必要时|按需).{0,8}化疗/.test(r.item)))return
  // Wording left in historical base titles is a promise to include the
  // drug. The medicine remains on the conditional list with its trigger.
  b.standard=b.standard.replace(/[（(]按需要联合化疗[）)]/g,'')
  b.standardNote=b.standardNote.replace(/可能(?:同期|联合|诱导)?化疗[、，]/g,'')
  for(const r of options)r.item=r.item.replace(/^可能(?:的)?化疗$/, '化疗')
}
