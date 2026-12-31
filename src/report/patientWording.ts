import { alignCostCaption, patientCostText } from './patientCostText.js'
import { withoutInstructions } from './editorial.js'
import { hospitalInChinese, shanghaiCentre, shanghaiHospital } from './pricing/centreIdentity.js'
import { copyMetadata } from './reportCopy.js'
import { patientCopy, patientLanguage, type PatientLanguage, type Budget } from './patientContext.js'
import type { GeneratedReport } from './types.js'

// Keep the service, who pays, number of visits, assumptions, exclusions and
// uncertainty. Provenance and the mechanics of building the estimate belong
// in pricing evidence, not in the patient's plan.
const processPrefix=/^(?:与公示单项口径或金额有差异，须核对加收与接诊渠道。|Differs from public service rates\. Confirm inclusions and payer\.|Berbeda (?:dengan|dari) tarif (?:layanan )?publik\. (?:Konfirmasi|Konfirmasikan) [^.]{1,80}\.|Berbeza (?:daripada|dengan) kadar (?:perkhidmatan )?awam\. Sahkan [^.]{1,80}\.|Difere das (?:taxas|tarifas) (?:(?:do|dos|de) )?(?:serviços? públicos?|públicas)\. Confirme [^.]{1,96}\.)\s*/i
function zhText(value:string) {
  const clean=value
    .replace(/^(?:本|该)情景列明/g,'本次预算包括')
    .replace(/本情景(?=只做|不含|只含|不计入|仅含)/g,'本次')
    .replace(/另一情景才含/g,'另一种方案才包含')
    .replace(/为备选的情景，/g,'为备选方案，')
    .replace(/费用仅为情景预算，不是报价。/g,'')
    .replace(/，且非正式报价/g,'')
    .replace(/(?:以下|以上)(?:为|仅为)自费情景预算，非正式报价[。；]?/g,'')
    .replace(/普通门诊示例，/g,'普通门诊，')
    .replace(/估算示例|示例估算|封顶示例/g,s=>s==='封顶示例'?'费用上限':'估算')
    .replace(/基础照射示例/g,'基础照射费用')
    .replace(/估算范围：(?:仅为)?(?:模型)?情景(?:估算)?，/g,'')
    .replace(/，便于先做情景评估/g,'，方便医生评估')
    .replace(/包含次数待医院确认，暂按情景估算。/g,'请确认这笔费用包含几次。')
    .replace(/[^。；，]*公示的单项服务价格见末页。/g,'')
    .replace(/可按北京公示的IMRT照射示例做基础估算/g,'按北京的IMRT照射费用估算')
    .replace(/未取得适用的公开价格，金额为(?:情景)?估算，/g,'')
    .replace(/公开价为课程价/g,'按疗程计费')
    .replace(/公开价不含/g,'疗程费用不含')
    .replace(/收费范围高|费用口径高|费用自费口径较高/g,'问清自费项目')
    .replace(/(?:CBCT\/3D|三维|3D)模型/g,'三维重建')
    .replace(/缺牙模型/g,'原有牙模')
    .replace(/(义齿、|假牙或|方案设计与)模型/g,'$1牙模')
    .replace(/^(?:估算依据|估价依据)(?:为|[：:])(?:公开|各地医保|未取得适用的公开价格)[^。；]+[。；]?/,'')
    .replace(/^(?:以上|本次|以下)为(?:未取得医院报价的)?(?:模型化?)?情景估算[，；]?(?:未取得|不是|并非|不是个人|非)(?:医院|院方)?(?:的)?(?:正式)?报价[。；，]?/,'')
    .replace(/(?:医疗|大语言|语言|智能|生成式|AI\s*)?模型(?:化)?(?:给出|提供|生成|推算|测算|估计|预测|认为|显示|建议|判断|分析)?(?:的)?/gi,'')
    .replace(/^(?:人工智能|AI|系统|根据公开资料|根据公开数据|根据现有数据)(?:估算|分析|建议|认为|生成|显示|测算)(?:的|为|结果)?[：:，]?\s*/i,'')
    .replace(/(?:政府|公立|公开|单次)?指导价|公示(?:收费)?(?:价格?|标准)|公开价目表|目录价|公示示例/g, '参考费用')
    .replace(/仅为基础照射的北京参考费用示例，其余项目为估算/g,'按北京的基础照射费用估算')
    .replace(/按区间中点计算，主要开支为/g,'主要开支预计是')
    .replace(/按本次区间询价/g,'确认个人费用')
    .replace(/(?:假设性|假设的)(?=初治|评估|治疗)|(?:评估|就医)?情景(?:假设)?/g,(s)=>s.startsWith('评估')?'评估':'')
    .replace(/(?:可比|标准|本次|常规)?自费(?:估算)?(?:的)?预算(?:估算)?/g,'自费预算')
    .replace(/(?:假设性|仅为假设，|仅作假设，|基准为|本基准)/g,'')
    .replace(/估算(?:估算|为估算)|估价为估算|预算估算|按估算估算/g,'估算')
    .replace(/^(?:估价为|估算依据为|费用依据为|估算依据[：:]|估价依据[：:]|机构口径为|口径为)/,'')
    .replace(/在基准上|基准基础上/g,'在常规方案上')
    .replace(/基准(?:方案|路径)?/g,'常规方案')
    .replace(/常规常规方案/g,'常规方案')
    .replace(/常规方案按常规/g,'常规方案按')
    .replace(/分口径/g,'分别')
    .replace(/(?:价格|费用|收费|预算|计价|估算)口径/g,'收费范围')
    .replace(/(?:常规|同一|统一|单一)?机构口径/g,'同一家医院')
    .replace(/(?:普通部|自费|非特需|疗程)口径/g,x=>x.slice(0,-2))
    .replace(/资料链/g,'病历资料')
    .replace(/(?:口径不同|口径不一致)/g,'所含项目不同')
    .replace(/口径/g,'范围')
    .replace(/核价与受理/g,'核对费用和受理条件')
    .replace(/核价/g,'确认费用')
    .replace(/(?:[，；]?(?:也|但|仍|且|目前)?(?:(?:仅供|仅为|仅作)?(?:自费)?(?:估算|预算|参考|估价|费用估计))?[，；]?)(?:(?:暂未|尚未|未)(?:获得|取得|收到|获取|拿到)|而非|不是|并非|不等于|非|不代表)(?:院方|医院|任何医院|该院)?(?:的)?(?:正式|实际|书面|最终)?报价(?:单)?(?=[，。；]|$)/g,'')
    .replace(/(^|[。；，])(?:费用|以上|以下)(?:仅)?为预算而(?=[，。；]|$)/g,'$1')
    .replace(/，(?:仅供|仅作)预算(?:决策)?参考/g,'')
    .replace(/(^|[，；。])(?:仅为|仅作|以上为|费用为|以下为|以上为未取得医院报价的|本次为|按|含|可比|预估为|为|本次按|估算依据为)(?=[，；。]|$)/g,'$1')
    .replace(/(?:[；、，])+(?=[。；，])|[；，、]+$|^[。；，、：\s]+/gu,'')
    .replace(/(?:[、；，]|\s)*(?:以下|以上|仅|这是|仅为|且|费用|估算|估价|仅供预算|仅作预算)(?=。|；|$)/gu,(part,idx,all)=>
      idx===0||/^[，；、]/.test(part)||/[，；。：]/.test(all[idx-1])?'':part)
    .replace(/[：:][，；]/g,'：').replace(/；。/g,'。').replace(/；；/g,'；')
    .replace(/^[；，。]+/,'').replace(/[，；]$/,'。')
    .replace(/“”|（ ）|（）|[。][。]+/gu,m=>m.startsWith('。')?'。':'')
    .trim()
  return clean
}


// A possible change in the plan is not an agreed surcharge. Preserve
// negation, an existing conditional, and any independently confirmed fee.
function contingentCosts(text:string,lang:PatientLanguage) {
  if(!/进口|加差价|加收|另收费|费用(?:也)?会|会增加费用|因为要复核|决定你关心|imported|costs? will|will cost|importad|v[aã][io] aumentar|bahan impor|akan (?:meningkat|bertambah)|importados?/i.test(text))return text
  return text.split(/(?<=[。\n]|[.!?](?=\s))/u).map(s=>{
    if(/已确认|书面报价|医院(?:规定|明确)|已经计入|confirmed in|quoted by|já confirmad|sudah dikonfirmasi|telah disahkan/i.test(s))return s
    if(lang==='zh')return s
      .replace(/(进口(?:材料|器械|耗材|植体|假体|部件|产品|品牌))(?:一定|必然)?会(?:加差价|另收费|加价|更贵)/g,'$1是否另收费要看具体产品和报价')
      .replace(/(费用|开支|支出|花费)(也)?会(相应)?(增加|上升|更高|上涨)/g,'$1$2可能$3$4')
      .replace(/(?<!不|没|未|可能|是否|会不|为什[么麼])会(增加费用|额外加收|另加收)/g,'可能$1')
      .replace(/(植骨|提升|设计|修复|材料|检查)也会加收/g,'$1也可能另收费')
      .replace(/来中国可以先弄清(.{1,36}是否需要手术)，因为要复核影像并做查体/g,'在中国，医生可以结合你的症状、影像和查体结果，评估$1')
      .replace(/(?:你已有|你有|你带来的)外院片子，医生可据此判断压迫程度，这决定你关心的是否需要手术/g,'外院的片子有助于判断压迫程度。是否需要手术，还要看症状、查体结果和以往治疗效果')
    if(lang==='en')return s
      .replace(/\b(imported (?:materials?|implants?|devices?|components?)) (?:will|always) cost more\b/gi,'$1 may cost more')
      .replace(/\b(costs?|fees?) will (increase|rise)\b/gi,'$1 may $2')
    if(lang==='pt')return s.replace(/\b(custos?|valores?) (?:vão|irão) aumentar\b/gi,'$1 podem aumentar')
      .replace(/\b(custo|valor) (?:vai|irá) aumentar\b/gi,'$1 pode aumentar')
    return s.replace(/\b(biaya|kos|caj) akan (meningkat|bertambah)\b/gi,lang==='id'?'$1 dapat $2':'$1 mungkin $2')
  }).join('')
}

function plainText(text:string, lang:PatientLanguage) {
  if (lang==='zh')return zhText(text)
  const s=text.replace(/\b(?:AI[- ]generated|machine[- ]generated|generated by (?:an? )?(?:AI|LLM)|AI[- ]based|model[- ]based|language model|medical model)\b\s*/gi,'')
  if(lang==='en')return s
    .replace(/\b(implant|product|device) model\b/gi,'$1 type')
    .replace(/\bbrand(,| and) model\b/gi,'brand$1 type')
    .replace(/\b(?:scenario )?model (?:scenario )?(?:estimates?|budgets?)/gi,x=>x.endsWith('s')?'estimates':'estimate')
    .replace(/\bmodel scenario only\b/gi,'Budget estimate')
    .replace(/\bmodel scenario\b/gi,'planning estimate')
    .replace(/\bis model(?:l)?ed only if\b/gi,'is considered only if')
    .replace(/\b(?:planning |self-pay |budget )?scenario (estimate|budget)s?\b/gi,x=>x.replace(/scenario /i,''))
    .replace(/\bmodel(?:l)?ed\b/gi,'estimated')
    .replace(/\bmodels?\b/gi,'estimate')
    .replace(/(?:planning |budget )?estimate (?:is a |of a )?(?:planning )?estimate\b/gi,'Estimate')
    .replace(/\bBy the midpoint of each range, a leading expense is\b/gi,'One of the main costs is')
    .replace(/^(?:This is a |These are |All amounts are )?(?:self[- ]pay )?(?:estimate|estimates|scenario|budget)(?:s| only)?[, ]+(?:not (?:a )?(?:formal |hospital )?quote|for planning only)[.,]?\s*/i,'')
    .replace(/\ba estimate\b/gi,'an estimate')
    .replace(/\bself-pay scenario\b/gi,'self-pay estimate')
    .replace(/ {2,}/g,' ').trim()
  if(lang==='pt')return s
    .replace(/(?:[Ee]stimativa (?:em modelo de cenário|de modelo|de cenário)|[Cc]enário de orçamento)/g,'Estimativa')
    .replace(/em cenário modelo|de cenário modelo|de cenário modelado/g,'para planejamento')
    .replace(/(?:[Cc]enário )?modelad[oa]s?/g,'estimativa')
    .replace(/\bmodelos?\b/gi,'estimativa')
    .replace(/Pelo ponto médio dos intervalos, uma das maiores despesas é/gi,'Uma das maiores despesas previstas é')
    .replace(/ {2,}/g,' ').trim()
  if (lang==='id')return s
    .replace(/Ini model biaya pribadi/gi,'Ini perkiraan biaya pribadi')
    .replace(/(?:Estimasi ini |Angka )(?:adalah )?model (?:skenario|anggaran) (?:penuh )?(?:biaya sendiri|pembayaran pribadi|biaya pribadi)/gi,'Perkiraan biaya pribadi')
    .replace(/(?:Biaya hanya |Angka adalah )model skenario penuh (?:biaya )?sendiri/gi,'Perkiraan biaya pribadi')
    .replace(/(?:Estimasi ini (?:adalah )?|Estimasi )model(?: skenario)?/gi,'Perkiraan biaya')
    .replace(/model (?:skenario|anggaran)|\bmodel\b/gi,'perkiraan')
    .replace(/Berdasarkan titik tengah kisaran, salah satu biaya terbesar adalah/gi,'Salah satu pengeluaran utama adalah')
    .replace(/ {2,}/g,' ').trim()
  return s
    .replace(/Anggaran ini adalah model (?:situasi sendiri|situasi|belanjawan|tidak rasmi|perancangan)/gi,'Anggaran kos')
    .replace(/anggaran model untuk bajet sendiri/gi,'anggaran kos untuk bayaran sendiri')
    .replace(/\bmodel\b/gi,'anggaran')
    .replace(/Berdasarkan titik tengah julat, antara kos terbesar ialah/gi,'Antara kos utama ialah')
    .replace(/ {2,}/g,' ').trim()
}

// Prefer an existing, substantive coverage sentence. If the first archived
// note only named a data source, replace it with a useful fact from the ledger.
function budgetNote(b:Budget,lang:PatientLanguage) {
  const tx=patientCopy(lang)
  const rows=b.medical??[]
  const essential=rows.find(row=>!row.cny)
  if(essential)return tx(
    '已列小计不含“'+essential.item+'”。决定行程前，先了解这项费用。',
    'The subtotal excludes “'+essential.item+'”. Check this cost before planning travel.',
    'O subtotal não inclui “'+essential.item+'”. Veja esse custo antes de planejar a viagem.',
    'Subtotal belum termasuk “'+essential.item+'”. Periksa biaya ini sebelum merencanakan perjalanan.',
    'Subjumlah tidak termasuk “'+essential.item+'”. Semak kos ini sebelum merancang perjalanan.')
  const spread=(row:Budget['medical'][number])=>row.cny?row.cny[1]-row.cny[0]:0
  const largest=[...rows].sort((a,b)=>spread(b)-spread(a))[0]
  if (largest && rows.length>1 && spread(largest)>0 && rows.every(r=>r===largest||spread(r)<spread(largest))) {
    const name=largest.item
    return tx('“'+name+'”的费用变化最大。想把预算算得更准，可以先问这一项。','The widest price range is for “'+name+'”. Start there to narrow your budget.',
      'O item com maior variação de preço é “'+name+'”. Comece por ele para afinar o orçamento.',
      'Biaya “'+name+'” paling bervariasi. Tanyakan dahulu rinciannya untuk memperjelas anggaran.',
      'Kos “'+name+'” paling banyak berubah. Semak butirannya dahulu untuk memperincikan bajet.')
  }
  return b.standardNote || b.standard
}

const emptyEstimate=(s:string)=>!s.replace(/[。；，\s]|估算|估价|费用|自费|仅供|仅作|参考|非正式报价|预算|以上|按次|以医院账单为准|实际以医院为准|元|本次/gu,'')
const derived=/模型|情景|口径|公开价|目录价|公示|指导价|估算依据|估价依据|费用示例|门诊示例|估算示例|照射示例|封顶示例|示例估算|常规方案按常规|按区间中点|基准|核价|非正式报价|未取得|资料链|系统估算|人工智能|\b(?:models?|mod[èe]l[oa]s?|model(?:l)?ed|modelad[oa]s?|scenario|ai|llm|machine[- ]generated|midpoint of each range|ponto médio dos intervalos|titik tengah (?:kisaran|julat))\b/i

// A case label is not a clinical conclusion. Some early drafts put a whole
// assessment under "condition". Keep the complete, qualified noun phrase.
function caseLabel(raw:string, lang:PatientLanguage) {
  if(!raw)return raw
  const full=raw.trim()
  if(lang==='zh'){
    if(full.length<=32 && !/^(?:你|患者)|[。；：]/.test(full))return full
    const topic=full.split(/[，；。：\n]/)[0].trim()
      .replace(/^(?:你|患者)?自述(?:\d{1,3}岁(?:男性|女性|男|女)?[、 ]?)?(?:刚确诊|新确诊)?/,'自述')
      .replace(/^(?:你患有?|你目前记录为|你被诊断为)/,'自述')
    if(topic.length<2||topic.length>32||/^(?:患者|你|自述$)|\d+岁|[\d.]{5}|(?:和|与|或|待)$/.test(topic))return full
    if(/疑似|可能|考虑|待排|尚未确诊|未确诊|待确诊|不能排除/.test(full) && !/疑似|可能|考虑|待排|尚未确诊|未确诊|待确诊|不能排除/.test(topic))
      return topic+'（待明确诊断）'
    const history=full.replace(/[，；](?:需|应|要)(?:先)?(?:确认|排除|核实|判断|评估)[^。；]*/g,'')
    if(/(?:复发|转移|耐药|术后|既往治疗)/.test(history) && !/(?:复发|转移|耐药|术后|既往治疗)/.test(topic) &&
      !/(?:既往治疗|复发|转移|耐药).{0,5}(?:不详|未知|待确认|未提供)/.test(full))return full
    if(!/分期/.test(topic)&&/分期.{0,10}(?:待|未)|未.{0,5}分期/.test(full))return topic+'（分期未明）'
    if(/自述|初诊|疑似|待|考虑|可能|待排|未确诊/.test(topic))return topic
    return topic+'（咨询）'
  }
  if(full.length<=88)return full
  const subject=full.split(/[;\n]|\.\s+/)[0].trim()
  if(subject.length<5||subject.length>84||!/\p{L}$/u.test(subject))return full
  if (/\b(?:type not yet confirmed|reported by you|not yet diagnosed|unconfirmed|unclassified)$/i.test(subject))return subject
  if(/^(?:reported|possible|suspected|self-reported|suspeita de|sugestivo de|relato de|dugaan|riwayat|disyaki|kemungkinan)\s/i.test(subject))return subject
  return full
}
export function patientWording(report:GeneratedReport, locale:string) {
  if(!patientLanguage(locale))return
  const clinics=report.aning?.team?.hospitals
  const localizeSite=locale==='zh' && Array.isArray(clinics) && clinics.some(shanghaiCentre)
  if(localizeSite)for(const h of clinics)if(shanghaiCentre(h))h.name=shanghaiHospital
  // Called only on the detached patient copy, after validation, currency
  // conversion and masking. Don't rewrite source URLs, raw intake or IDs.
  const walk=(value:unknown, parent?:string):void=>{
    if(!value || typeof value!=='object')return
    for(const [k,v] of Object.entries(value)){
      if(copyMetadata.has(k)||k==='need'||k==='patientName'||k==='name')continue
      const pricedNote=parent==='medical' && k==='note' && 'cny' in value && Array.isArray(value.cny)
      const field=Array.isArray(value)?parent:pricedNote?'medicalNote':k
      if(typeof v!=='string'){walk(v,field);continue}
      if(/^https?:\/\//i.test(v))continue
      const text=localizeSite?hospitalInChinese(v):v
      const stripped=contingentCosts(withoutInstructions(text.replace(processPrefix,'')),locale)
      const plain=stripped===v&&!derived.test(v) ? v : plainText(stripped,locale)
      const revised=patientCostText(plain,field,locale)
      if(revised!==v)Object.assign(value,{[k]:revised})
    }
  }
  walk(report)
  report.disease=caseLabel(report.disease,locale)
  const b=report.aning?.budget
  if(b)alignCostCaption(b,locale)
  if(!b?.standard || !b.patientReminders?.length)return
  if(!b.patientReminders[0]||emptyEstimate(b.patientReminders[0]) ||
    b.patientReminders[0]===b.standardNote || b.patientReminders[0]===b.patientReminders[1]) {
    b.patientReminders[0]=budgetNote(b,locale)
  }
  if(!b.patientReminders[1]||emptyEstimate(b.patientReminders[1])) {
    b.patientReminders[1]=budgetNote(b,locale)
    if(b.patientReminders[1]===b.patientReminders[0])b.patientReminders[1]=b.costAdvice
  }
  b.reminders=[...b.patientReminders]
}
