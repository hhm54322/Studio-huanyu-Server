import { clinicalDetails, surgicalQuestion } from './clinicalDetails.js'
import { selfPayWording } from './pricing/selfPay.js'
import { specialtyQuestion } from './clinicalIntent.js'
import { alignCostCaption, patientChargeName, patientCostText, patientEstimate } from './patientCostText.js'
import { alignPlanExplanation } from './patientComparison.js'
import { comparisonWording, withoutInstructions } from './editorial.js'
import { hospitalInChinese, shanghaiCentre, shanghaiHospital } from './pricing/centreIdentity.js'
import { copyMetadata } from './reportCopy.js'
import { patientCopy, patientLanguage, visitStage, type PatientLanguage, type Budget } from './patientContext.js'
import type { GeneratedReport } from './types.js'
import { compatibleOptions, lowerArchOnly } from './implantSite.js'

// Keep the service, who pays, number of visits, assumptions, exclusions and
// uncertainty. Provenance and the mechanics of building the estimate belong
// in pricing evidence, not in the patient's plan.
const processPrefix=/^(?:与公示单项口径或金额有差异，须核对加收与接诊渠道。|Differs from public service rates\. Confirm inclusions and payer\.|Berbeda (?:dengan|dari) tarif (?:layanan )?publik\. (?:Konfirmasi|Konfirmasikan) [^.]{1,80}\.|Berbeza (?:daripada|dengan) kadar (?:perkhidmatan )?awam\. Sahkan [^.]{1,80}\.|Difere das (?:taxas|tarifas) (?:(?:do|dos|de) )?(?:serviços? públicos?|públicas)\. Confirme [^.]{1,96}\.)\s*/i
// The "price reminder" answers what would change this estimate. Remove a
// complete qualification only. Matching a suffix inside a sentence used to
// leave its subject behind, and could also erase a real provider condition.
function priceConditions(note:string, field:string|undefined) {
  const reminder=field==='quoteNote' || field==='costFactors'
  if(!reminder && !/报价|自费建模|自费区间建模/.test(note))return note
  const copy = note
    .replace(/未(?:做检查|确诊)前，?任何(?:金额|总价)都只能(?:算|是)(?:情景)?假设(?:情景)?(?=。|；|$)/g,'检查结果和诊断明确后，可以再核对治疗预算')
    .replace(/未确诊前只能做检查预算假设，不能把单项检查价当成完整治疗价/g,'这里估的是检查费用，治疗费用要等诊断和方案明确后才能估算')
    .replace(/做(?:情景)?预算假设/g,'估算费用')
    .replace(/目前没有检查结果和医院报价，无法给出可靠金额/g,'检查后可以请医生说明哪些项目需要另付费')
    .replace(/目前资料不足，无法给出可靠估算/g,'可以请医生结合已有资料判断还需要哪些检查')
  const parts = copy.split(/([。，；、])/u)
  let result = '', boundary = ''
  for (let i=0; i<parts.length; i+=2) {
    const clause = parts[i].trim()
    const label = clause.replace(/^(?:估算范围|估算依据)[：:]/, '').replace(/(?:模型化?|情景(?:假设)?)/g, '')
    const redundant = /^(?:以上|以下|费用|本次)?(?:仅为?|为|作)?(?:估算|预算|假设)$/.test(label) && parts.length>3 ||
      (reminder && /^(?:以上|以下)(?:仅)?为自费(?:估算|预算|假设)?$/.test(label) && parts.length>3) ||
      (reminder && /^(?:本(?:初评|报告|评估|次(?:评估)?)|这份(?:报告|评估)|当前(?:金额|数字)|目前|以上|现阶段|本页)?(?:只[有作]|仅[为作]|只能做|仅供)?(?:自费)?(?:预算|估算|估价|参考|预算参考|参考价)?$/.test(label)) ||
      /^(?:本(?:初评|报告|评估|次(?:评估)?)|当前(?:金额|数字)|目前|现阶段|我们)?(?:未(?:给出|取得|收到|拿到|获得)|没有(?:可核实的)?|不提供|不承诺|不是|不能当作?|非|并非|不作为)(?:院方|医院|个人)?(?:的)?(?:正式|书面|实际)?(?:承诺|金额|价格|报价单?)(?:与排期)?$/.test(label) ||
      /^未取得(?:医院|院方)报价前(?:仅作预算|不承诺金额(?:与排期)?)$/.test(label) ||
      /^(?:以上|以下|本|当前|这|金额|费用|参考区间)?(?:仅|只)?(?:为|作)?(?:自费)?(?:估算|预算|估价)?(?:而非|并非|非|不是|不代表|不能当作?)(?:院方|医院|该院)?(?:正式|书面)?报价(?:或保证)?$/.test(label) ||
      /^(?:以上为)?未取得(?:医院|院方)(?:正式)?报价的(?:自费)?估算$/.test(label) ||
      /^未取得(?:医院|院方)报价$/.test(label) && /^(?:仅为|以上为|以下为)/.test(parts[i+2] || '')
    if (clause && !redundant) {
      if (result) result+=boundary
      result+=parts[i]
      boundary=''
    }
    const end=parts[i+1]
    if (end && boundary!=='。' && (boundary!=='；' || end==='。')) boundary=end
  }
  if(!result)return reminder || field==='patientReminders'||field==='reminders' ? '' : note
  return (result+(/。$/.test(copy) || boundary==='。' ? '。' : ''))
    .replace(/(^|。)(?=会随.{1,85}(?:浮动|变动|变化))/g,'$1费用')
    .replace(/自费建模/g,'自费估算')
    .replace(/依据公开常规自费区间建模/g,'按常规自费估算')
}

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
    .replace(/^也不能当作个人治疗方案(?=。|$)/,'这份预算不能代替医生为你制定的治疗方案')
    .replace(/(?:医疗|大语言|语言|智能|生成式|AI\s*)?模型(?:化)?(?:给出|提供|生成|推算|测算|估计|预测|认为|显示|建议|判断|分析)?(?:的)?/gi,'')
    .replace(/^(?:人工智能|AI|系统|根据公开资料|根据公开数据|根据现有数据)(?:估算|分析|建议|认为|生成|显示|测算)(?:的|为|结果)?[：:，]?\s*/i,'')
    .replace(/(?:政府|公立|公开|单次)?指导价|公示(?:收费)?(?:价格?|标准)|公开价目表|目录价|公示示例/g, '参考费用')
    .replace(/仅为基础照射的北京参考费用示例，其余项目为估算/g,'按北京的基础照射费用估算')
    .replace(/按区间中点计算，主要开支为/g,'本次费用包括')
    .replace(/按本次区间询价/g,'确认个人费用')
    .replace(/^(估算范围[：:][^。；，]+)的情景(?=[，。；]|$)/,'$1')
    .replace(/(适用于[^。；，]+的)情景(?=[。；，]|$)/g,'$1情况')
    // A reference to a hypothetical budget still needs an object after
    // removing internal drafting language.
    .replace(/((?:本次)?(?:预算|估算|估价|价格|费用|金额|数字|疗程|方案|安排))(?:只作|仅作|仅作为|只作为|仅为)(?:常见|一般|常规)?(?:情景(?:假设)?|假设)?(?=[，。；！？]|$)/gu,'$1仅供参考')
    // Keep a predicate for a quantity or duration qualified by a scenario.
    // A global deletion used to leave “次数只是常见。” in the final PDF.
    .replace(/(次数|天数|时长|剂量|数量|疗程|周期|用量|住院时间|治疗时间)(?:只(?:是|作)|仅(?:作|为)|为)?(?:常见|常规|一般)?情景假设(?=[。，；！？]|$)/g,'$1仅供参考，具体安排由医生根据病情决定')
    .replace(/(?:只是|仅为|属于|为)(?:常见|常规|一般)?情景假设(?=[。，；！？]|$)/g,'仅供参考')
    .replace(/(?:假设性|假设的)(?=初治|评估|治疗)/g,'')
    .replace(/(评估|就医)?情景(?:假设)?/g,(term,prefix,offset,source)=>{
      if(prefix)return prefix
      const previous=source.slice(0,offset)
      if(/(?:常见|常规|一般|具体|类似|不同|上述|适用的|本次的|这种|另一种)$/.test(previous))return '情况'
      if(/(?:该|此|本|本次)$/.test(previous))return '方案'
      if(/(?:按|为|属于|是)$/.test(previous))return '估算'
      return ''
    })
    .replace(/(?:可比|标准|本次|常规)?自费(?:估算)?(?:的)?预算(?:估算)?/g,'自费预算')
    .replace(/(?:假设性|仅为假设，|仅作假设，|基准为|本基准)/g,'')
    .replace(/估算(?:估算|为估算)|估价为估算|预算估算|按估算估算/g,'估算')
    .replace(/^(?:估价为|估价依据为|估算依据为|费用依据为|估算依据[：:]|估价依据[：:]|机构口径为|口径为)/,'')
    .replace(/在基准上|基准基础上/g,'在常规方案上')
    .replace(/基准(?:方案|路径)?/g,'常规方案')
    .replace(/常规([A-Z][A-Z0-9+-]{1,15})常规方案/g,'常规$1方案')
    .replace(/常规常规方案/g,'常规方案')
    .replace(/评估（不是推荐）/g,'适用性评估')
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
    .replace(/(^|[，；。])(?:也|但|仍|且|目前)?(?:暂未|尚未|未)(?:获得|取得|收到|获取|拿到)(?:院方|医院|任何医院|该院)?(?:的)?(?:正式|实际|书面|最终)?报价(?:单)?(?=[，。；]|$)/g,'$1')
    .replace(/(^|[。；，])(?:费用|以上|以下)(?:仅)?为预算而(?=[，。；]|$)/g,'$1')
    .replace(/，(?:仅供|仅作)预算(?:决策)?参考/g,'')
    .replace(/(^|[，；。])(?:仅为|仅作|以上为|费用为|以下为|以上为未取得医院报价的|本次为|按|含|可比|预估为|为|本次按|估算依据为)(?=[，；。]|$)/g,'$1')
    .replace(/(?:[；、，])+(?=[。；，])|[；，、]+$|^[。；，、：\s]+/gu,'')
    .replace(/(?:[、；，]|\s)*(?:以下|以上|仅|这是|仅为|且|费用|估算|估价|仅供预算|仅作预算)(?=。|；|$)/gu,(part,idx,all)=>
      idx===0||/^[，；、]/.test(part)||/[，；。：]/.test(all[idx-1])?'':part)
    .replace(/[：:][，；]/g,'：').replace(/；。/g,'。').replace(/；；/g,'；')
    .replace(/[，、]属于(?=[，；。])/g,'').replace(/(^|[。；])(?:它|这份估算|这是|仅为)[，；](?=具体金额|实际费用|是否)/g,'$1')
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

// A cast, a physical replica or a device type is part of the patient's
// care. Separate those meanings before removing attribution to a writer.
function clinicalTerms(s:string,lang:PatientLanguage,dental:boolean) {
  if(lang==='zh')return s
    .replace(/(?:口腔|牙列|牙齿|牙颌|牙科)模型/g,'牙模')
    .replace(/(?:三维|3D)(?:打印)?(?:解剖|器官|骨骼)?模型/gi,'三维重建')
  if(lang!=='en')return s
  const terms=s
    .replace(/\b(?:dental|orthodontic|tooth) model(s?)\b/gi,'dental cast$1')
    .replace(/\bplaster model(s?)\b/gi,'plaster cast$1')
    .replace(/\b(3D(?:[ -]printed)?|printed|anatomical|physical) model(s?)\b/gi,'$1 replica$2')
    .replace(/\b(implant|product|device|lens|prosthesis|prosthetic|valve|pacemaker) model(s?)\b/gi,'$1 type$2')
    .replace(/\bbrand(,| and) model(s?)\b/gi,'brand$1 type$2')
  if(!dental)return terms
  const records=/\b(?:imaging|impressions?|x-rays?|scans?|photos?|casts?|records?|cbct|radiographs?)\s*(?:,|and|or)\s*(?:and |or )?$/i
  const next=/^\s*(?:,|and|or)\s*(?:and |or )?(?:imaging|impressions?|x-rays?|scans?|photos?|casts?|records?|cbct|radiographs?)\b/i
  return terms.replace(/\bmodels?\b/gi,(word:string,index:number)=>{
    const before=terms.slice(0,index),after=terms.slice(index+word.length)
    if ((records.test(before)&&/^\s*(?:,|and\b|or\b|[.);]|$)/i.test(after))||next.test(after))
      return word.toLowerCase()==='models'?'dental casts':'dental cast'
    return word
  })
}

function plainText(text:string, lang:PatientLanguage) {
  if (lang==='zh')return zhText(text)
  const s=text.replace(/\b(?:AI[- ]generated|machine[- ]generated|generated by (?:an? )?(?:AI|LLM)|AI[- ]based|model[- ]based|language model|medical model)\b\s*/gi,'')
  if(lang==='en')return s
    .replace(/\b(?:the |our |a )(?:(?:pricing|cost|budget) )?model (?:estimates|suggests|indicates) that /gi,'')
    .replace(/\b(?:scenario )?model (?:scenario )?(?:estimates?|budgets?)\b/gi,x=>x.endsWith('s')?'estimates':'estimate')
    .replace(/\bmodel scenario only\b/gi,'Budget estimate')
    .replace(/\b(?:model scenario|planning estimate) for budget planning\b/gi,'budget estimate')
    .replace(/\bEstimates are (?:model|estimate) (?:options|scenarios) for /gi,'These estimates assume ')
    .replace(/\bmodel scenario\b/gi,'planning estimate')
    .replace(/\bis model(?:l)?ed only if\b/gi,'is considered only if')
    .replace(/\b(?:planning |self-pay |budget )?scenario (estimate|budget)s?\b/gi,x=>x.replace(/scenario /i,''))
    .replace(/\bmodel(?:l)?ed\b/gi,'estimated')
    .replace(/\b(?:the )?(?:budget|cost|pricing) models?\b/gi,'estimate')
    .replace(/(?:planning |budget )?estimate (?:is a |of a )?(?:planning )?estimate\b/gi,'Estimate')
    .replace(/\bBy the midpoint of each range, a leading expense is\b/gi,'The estimate includes')
    .replace(/^(?:This is a |These are |All amounts are )?(?:self[- ]pay )?(?:estimate|estimates|scenario|budget)(?:s| only)?[, ]+(?:not (?:a )?(?:formal |hospital )?quote|for planning only)[.,]?\s*/i,'')
    .replace(/\b([Aa]) estimate\b/g,'$1n estimate')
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

const emptyEstimate=(s:string)=>!s.replace(/[。；，\s]|估算|估价|费用|自费|仅供|仅作|参考|决策|非正式报价|预算|以上|以下|这[是份]|为|仅为|建模|按常规|按次|以医院账单为准|实际以医院为准|元|本次/gu,'')
const derived=/模型|情景|口径|(?:只作|仅作|仅作为|只作为|仅为)(?=[，。；！？]|$)|公开价|目录价|公示|指导价|估算依据|估价依据|费用示例|门诊示例|估算示例|照射示例|封顶示例|示例估算|常规方案按常规|常规[A-Z][A-Z0-9+-]{1,15}常规方案|评估（不是推荐）|按区间中点|基准|核价|非正式报价|未取得|资料链|系统估算|人工智能|\b(?:models?|mod[èe]l[oa]s?|model(?:l)?ed|modelad[oa]s?|scenario|ai|llm|machine[- ]generated|midpoint of each range|ponto médio dos intervalos|titik tengah (?:kisaran|julat))\b/i

// Preserve the conditional nature of a question about a hypothetical case.
// Don't carry editorial notes into the heading or remove a clinical specimen.
function readerContext(text:string,lang:PatientLanguage) {
  if(lang==='en')return text
    .replace(/,\s*not (?:by|from) (?:the )?(?:sample|example|test) (?:text|input|prompt)(?=[.;!?]|$)/gi,'')
    .replace(/\b(?:the )?(?:sample|example|test) (?:text|input|prompt) (?:says|mentions|describes|states)(?: that)?\s+/gi,'the question concerns ')
    .replace(/\b(?:the )?(?:user input|input|prompt) (?:says|mentions|describes|states)(?: that)?\s+/gi,'the information you provided mentions ')
    .replace(/[,;]\s*treated only as (?:an? )?unverified self-report\b/gi,', which needs clinical confirmation')
  if(lang==='zh')return text
    .replace(/(?:测试文本|示例文本|样例文字|输入文本|患者输入|用户输入)(?:中)?(?:提到|提及|写到|显示|描述)(?:了)?/g,'你提到')
    .replace(/(?:模拟病例|示例病例|测试病例|样例病例)(?:中)?(?:提到|提及|描述)(?:了)?/g,'假设情况是')
  return text
}

// A case label is not a clinical conclusion. Some early drafts put a whole
// assessment under "condition". Keep the complete, qualified noun phrase.
function labelSubject(full:string, separators:RegExp) {
  let depth=0
  for (let i=0;i<full.length;i++) {
    const c=full[i]
    if (/[（(【\[]/.test(c)) depth++
    else if (/[）)】\]]/.test(c)) depth--
    else if (!depth && separators.test(c)) return full.slice(0,i)
  }
  return full
}

export function caseLabel(raw:string, lang:PatientLanguage) {
  if(!raw)return raw
  const full=raw.trim()
  if(lang==='en'){
    const name=labelSubject(full,/[;,\n]/)
    const detail=full.slice(name.length)
    if(name.length>=4 && name.length<=72 && /[a-z)]$/i.test(name)) {
      if (/\bthe question concerns\b/i.test(detail)) return name+' (for review)'
      if (/^;\s*(?:stage|type|pathology|subtype|grade|biomarkers?)\b/i.test(detail) &&
          /need(?:s)? confirmation|to be confirmed|needs clinical confirmation/i.test(detail))
        return name+' (details to be confirmed)'
    }
  }
  if(lang==='zh'){
    if(full.length<=32 && !/^(?:你|患者)|[。；：]/.test(full))return full
    const topic=labelSubject(full,/[，；。：\n]/).trim()
      .replace(/^(?:你|患者)?自述(?:\d{1,3}岁(?:男性|女性|男|女)?[、 ]?)?(?:刚确诊|新确诊)?/,'自述')
      .replace(/^(?:你患有?|你目前记录为|你被诊断为)/,'自述')
    if(/[（(【\[][^（）()【】\[\]]*$/.test(topic))return full
    if(topic.length<2||topic.length>32||/^(?:患者|你|自述$)|\d+岁|[\d.]{5}|(?:和|与|或|待)$/.test(topic))return full
    const qualify = (term:string) => topic.endsWith('）')
      ? topic.replace(/（([^（）]+)）$/,(_, prior:string) =>
          prior==='待确认' && term==='待明确诊断' ? '（'+term+'）' : '（'+prior+'，'+term+'）')
      : topic+'（'+term+'）'
    if(/疑似|可能|考虑|待排|尚未确诊|未确诊|待确诊|不能排除/.test(full) && !/疑似|可能|考虑|待排|尚未确诊|未确诊|待确诊|不能排除/.test(topic))
      return qualify('待明确诊断')
    const history=full.replace(/[，；](?:需|应|要)(?:先)?(?:确认|排除|核实|判断|评估)[^。；]*/g,'')
    if(/(?:复发|转移|耐药|术后|既往治疗)/.test(history) && !/(?:复发|转移|耐药|术后|既往治疗)/.test(topic) &&
      !/(?:既往治疗|复发|转移|耐药).{0,5}(?:不详|未知|待确认|未提供)/.test(full))return full
    if(!/分期/.test(topic)&&/分期.{0,10}(?:待|未)|未.{0,5}分期/.test(full))return qualify('分期未明')
    if(/自述|初诊|疑似|待|考虑|可能|待排|未确诊/.test(topic))return topic
    return topic+'（咨询）'
  }
  if(full.length<=88)return full
  const subject=full.split(/[;\n]|\.\s+/)[0].trim()
  if(subject.length<5||subject.length>84||!/\p{L}$/u.test(subject))return full
  if(lang==='en' && /^(?:biopsy[- ](?:confirmed|proven)|pathology[- ]confirmed|histologically confirmed)\s/i.test(subject) &&
    !/\b(?:suspected|not confirmed|diagnosis pending|rule out|possible)\b/i.test(full))return subject
  if (/\b(?:type not yet confirmed|reported by you|not yet diagnosed|unconfirmed|unclassified)$/i.test(subject))return subject
  if(/^(?:reported|possible|suspected|self-reported|suspeita de|sugestivo de|relato de|dugaan|riwayat|disyaki|kemungkinan)\s/i.test(subject))return subject
  return full
}
// The heading already asks the reader what is still unclear. Earlier
// reports echoed a writing instruction about "eliminating the unknown".
// Keep the individual finding, its consequences and how it can be assessed.
function decisionText(text:string,locale:string) {
  if (locale === 'en') {
    const content = text.replace(/^(?:the )?(?:biggest|main|key|largest) (?:unknown|uncertainty|variable)(?: is |: )/i,'')
    return content && content !== text ? content[0].toUpperCase()+content.slice(1) : text
  }
  if (locale !== 'zh') return text
  const content=text.replace(/^(?:现在|目前|当前)?(?:最大|主要)的?(?:变数|未知(?:项|因素)?|不确定性)(?:是|为|在于|[：:])\s*/,'')
  if (!content || content===text) return text
  // Match only a detached statement of what resolves the question. Keep
  // clinical phrases such as "消除疼痛" and "无法消除风险" untouched.
  const question = content
    .replace(/^([^，；。]{1,22}?(?:不足|不够|异常|不稳|不佳))需(?:要)?([^，；。]{2,32})(?=[，；。]|$)/u,'如果$1，是否需要$2')
    .replace(/([。；])谁能确认[：:]/g,'$1')
  return question.replace(/([；。，])(?:请)?(?:需(?:用|凭|以)?|用|通过)([^；。]{2,74}?)(?:后可|后|来|可)?消除(?:大部分不确定性)?(后)?(?=[,，。；]|$)/gu,
    (all,_sep:string,raw:string,then?:string)=>{
      if (!/影像|结果|评估|确认|复核|面诊|测量|检查|查体|化验|会诊|诊断|资料|病理|分期|检测|病历|片子|超声|[A-Z]{2}/.test(raw) ||
        /(?:不|未|不能|无法|未必|难以|有望|可以|能够|能否|逐步|尽量|尽快|避免|如何|彻底)$/.test(raw)) return all
      const source = raw
        .replace(/([和、与])医生(面诊|检查|测量)/g,'$1$2')
        .replace(/骨(?:宽度高度|高度宽度)/g,'骨高度和宽度')
        .replace(/影像加(当面)?查体/g,'影像和$1查体')
        .replace(/在国内复核$/,'的复核结果')
      if (then) return '。医生结合'+source+'作出判断后'
      if (/^由.{1,12}复核$/.test(source)) return '。这需要'+source
      if (/，由[^，；。]{2,18}复核$/.test(source)) return '。可结合'+source+'判断'
      if (/书面|正式评估|询价|排期/.test(source))
        return '。可参考'+source.replace('自费询价','的自费报价')+'进一步了解'
      if (source.indexOf('确认')>0 && !source.endsWith('确认'))
        return '。医生可结合'+source
      return '。医生可结合'+source+'进一步判断'
    })
}

function decisionCopy(b: Budget, locale: PatientLanguage) {
  if (locale !== 'zh') return
  if (b.planComparison)b.planComparison=b.planComparison.replace(/后台服务与设备费更高/g,'可能增加设备使用和配套服务费')
  for (const row of b.guide?.faq ?? []) {
    if (/^(?:如果|哪些)?检查结果变化(?:后)?[，,]?(?:为什么)?(?:费用)?(?:会|可能|可能会)多花钱[？?]$/.test(row[0]))
      row[0]='检查结果不同，哪些情况可能需要另付费？'
  }
  const feeHint=budgetNote(b,locale)
  for (const lines of [b.reminders, b.patientReminders]) {
    if (!lines) continue
    for (let i=0;i<lines.length;i++) {
      lines[i]=lines[i]
        .replace(/^(?:(?:以上为|估算是|费用为)?自费(?:估算|预算)?，)?依据(?:是)?主诉[与和、][与和、主诉常规口腔种植收费结构项目参考价科室单元假设条件区间]{2,24}(?:估算|推导|拆分)?。?$/,feeHint)
        .replace(/^(?:这是同一服务范围下的估算|仅作预算(?:决策参考|比较)|仅用于预算决策|自费与主诉拆分|估算基于自费与(?:公开参考|参考价)|项目按公开常规自费拆分|不能(?:作为|当作?)(?:个人)?(?:治疗|付款)?(?:承诺(?:价格)?|依据|方案))。?$/,feeHint)
        .replace(/^不能当作国际患者实付或保证。?$/,'预约前可以问医院，国际患者选择普通门诊或国际门诊，费用有哪些差别。')
        .replace(/^以上为未获医院正式报价的自费估算，仅用于比较预算，不构成治疗建议或排期承诺。?$/,'请先和医生讨论方案，再向医院确认费用和可预约的日期。')
        .replace(/^以上为未确诊资料下的评估估算。?$/,'目前按初步评估估算，诊断明确后再看后续治疗费用。')
        .replace(/^估价依据当前主诉和牙科常规，资料不足时只作评估预算。?$/,'这次先按你描述的情况估算口腔评估费用。医生检查后，可以再了解修复方案和费用。')
        .replace(/^依据是([^，。；]+自费)，不能当作个人方案或承诺。?$/,'按$1估算。适合你的方案还要与医生讨论。')
        .replace(/^(?:估算仅按自费合作机构|按自费合作机构(?:估算)?)。?$/,'这里按合作机构的自费方案估算，预约前可以请对方列明包含的服务。')
        .replace(/^(?:本估算是自费预算|以上为估算|仅为自费预算)[，；](?=.)/,'')
        .replace(/^(?:估算仅?按|估算(?:仅)?基于)(?:合作机构)?自费(?:合作机构)?[和与]([^，。；]{2,36}?)的?假设(?=[，。；]|$)/,(_,item:string)=>item==='主诉'?'按你描述的情况估算自费支出':'按'+item+'估算自费支出')
        .replace(/^自费与([^。，；]{2,24})参考。$/,'按$1估算自费支出。')
        .replace(/，仅为假设(?=。|$)/g,'')
        .replace(/资料复用由接诊方决定/g,'已有资料能否沿用，由接诊医生判断')
        .replace(/资料未上传(?=。|$)/g,'如果有检查资料，可以发来一起评估')
        .replace(/^估算基于自费与公开参考，未核实时仅作预算范围。?$/,feeHint)
        .replace(/；未核实医院不能外推到全国。/g,'。各医院的收费可能不同。')
        .replace(/仅作评估备选且无可靠全疗程总价/g,'可作为备选方案先做评估，疗程费用取决于评估后的治疗计划')
        .replace(/不能外推到全国或未核实医院/g,'其他医院的收费可能不同')
    }
  }
}

// Use the same service name in its heading, the price comparison and any
// quotation in the explanation. Keep self-pay status without a second verb.
function serviceTitle(text:string, field?:string) {
  const asTitle=(s:string)=>s.replace(/[。；]+$/,'').replace(/，自费估算$/,'（自费）')
  if(field==='standard'||field==='alternative'||field==='method'||field==='label')return asTitle(text)
  return text.includes('。”') ? text.replace(/“([^“”\n]{1,138}。)”(?=估算|计算|比较|的费用|方案)/g,(_,name:string)=>'“'+asTitle(name)+'”') : text
}

// A pending internal check is not a useful instruction. State who can
// answer it and what decision depends on it. Clinical uncertainty stays.
function patientDecisionText(value:string,field:string|undefined,locale:string) {
  // Adjuvant describes the role of a treatment. A treatment method cannot
  // be the mutually exclusive alternative to that role. Keep genuine
  // comparisons such as targeted therapy versus adjuvant chemotherapy.
  if (locale==='zh') value=value
    .replace(/(?:用|做|选择|考虑|接受|采用)?(靶向|内分泌|免疫)(?:治疗|用药|药物|药)?(?:还是|抑或)辅助治疗(?=[，。、；？\s]|$)/gu,
      '是否需要辅助$1治疗')
    .replace(/(?:做|选择|接受|采用)?(放疗|化疗)(?:还是|抑或)辅助治疗(?=[，。、；？\s]|$)/gu,
      '是否需要辅助$1')
  if (locale==='en') value=value.replace(
    /\b((?:targeted|endocrine|hormone|immune|radiation) (?:treatment|therapy)|immunotherapy|chemotherapy|radiotherapy) (?:or|versus|vs\.?) adjuvant (?:therapy|treatment)\b/gi,
    '$1 as adjuvant treatment')
  if (locale==='zh') value=value.replace(/(?:本院|我院)(?=将|会|可|的|医生|专科|评估|复核|复查|面诊|初诊|检查|医疗|就诊|收费|接诊|确认|决定|安排)/gu,'接诊医院')
  if(locale==='en')return value.replace(/\bour hospital\b/gi,'the treating hospital').replace(
    /The key difference is that this option covers ([^,.]+) only, while a treatment option would add confirmed diagnosis, therapy and follow-up and cannot be priced from current materials\./ig,
    'This estimate covers $1 only. Once the diagnosis is clear, ask which treatments and follow-up visits you might need and what they would cost.')
  if(locale!=='zh')return value
  let s=value.replace(/参考参考费用/g,'参考费用')
    .replace(/，待核资料(?=[。；]|$)/g,'（需结合病历复核）')
    .replace(/列出手术指征待核点/g,'判断还需要哪些信息才能决定是否手术')
    .replace(/^(骨量与[^。；，]+)待核(?=[。；]|$)/g,'可请医生评估$1')
    .replace(/；非正式估算(?=[。；]|$)/g,'')
    .replace(/为参考非报价/g,'为估算费用')
    .replace(/影像和医院书面确认进一步了解，未核实前不承诺排期或疗效/g,'影像了解可选方案，具体时间请以医院回复为准')
    .replace(/未核实你适合哪种术式/g,'需要医生评估哪种术式适合你')
    .replace(/停留时长待(?:评估|定)/g,'停留时间视就诊安排而定')
  return s
}

// Archived notes may already contain a second, auto-appended sentence.
// Preserve the meaning of the qualification before removing internal terms.
function chargeSentences(note:string,locale:string) {
  if(locale==='zh')return note
    .replace(/(?:仅为|只是|属于)(?:模型)?情景(?:假设|估算)(?=\s|[，。；]|$)/g,'为预算参考')
    .replace(/(?:尚未|未)定品种前只是范围/g,'选定药品后可进一步核对费用')
    .replace(/([^。！？；\s])\s+(?=预约前可以先问清这笔费用包括几次。|超过套餐所含次数的部分另收费。)/g,'$1。')
  if(locale==='en')return note.replace(/([a-z0-9)])\s+(?=Ask how many sessions this price covers\.|This fee applies only to sessions beyond those included in your plan\.)/g,'$1. ')
  return note
}

export function patientWording(report:GeneratedReport, locale:string) {
  if(!patientLanguage(locale))return
  const dental=/口腔|牙科|种植牙|缺牙|牙齿|牙冠|牙周|牙弓|\b(?:tooth|teeth|dental|molar|dentist|orthodontic|denture|dentistry)\b/i.test([report.aning?.budget?.standard,report.disease].join(' '))
  const lowerOnly=lowerArchOnly([report.need,report.aning?.budget?.standard,report.disease].join('\n'))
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
      // Keep the patient ledger and its summary in sync. A cost increment
      // is not a clinical term such as bone or soft tissue augmentation.
      const charge=locale==='zh' && (parent==='medical'||parent==='breakdown') && k==='item' ? patientChargeName(v) : v
      const scoped=lowerOnly&&!pricedNote&&k!=='item' ? compatibleOptions(charge):charge
      const localized=localizeSite?hospitalInChinese(scoped):locale==='en' ?
        scoped.replace(/This is the fastest way to (?:clarify|assess) /g,'This can help assess ') : scoped
      const sentences=field==='medicalNote' || field==='note' ? chargeSentences(localized,locale) : localized
      const text=locale==='zh' ? priceConditions(comparisonWording(sentences.replace(/覆盖义疹/g,'覆盖义齿').replace(/不在表内(?=若涉及)/g,'不在表内。')),field) : sentences
      const stripped=contingentCosts(withoutInstructions(readerContext(text.replace(processPrefix,''),locale)),locale)
      const plain=stripped===v&&!derived.test(v) ? v : plainText(clinicalTerms(stripped,locale,dental),locale)
      const pricedText=patientCostText(plain,field,locale)
      const clean=parent==='living'?pricedText:selfPayWording(pricedText,locale)
      const caption=locale==='en' ? patientEstimate(clean,field)
        : locale==='zh' ? serviceTitle(clean,field) : clean
      // Resolve the service and the remaining question before polishing the
      // final sentence. An archived view must not need a second render.
      const decision=field==='uncertainty' ? decisionText(caption,locale) : caption
      const stale=/^(?:比较预期改善、主要风险和恢复期需要的帮助|Compare expected improvement, key risks and support during recovery)[.。]?$/i.test(decision)
      const b=report.aning?.budget
      const outcome=stale && b && surgicalQuestion(b.standard,b.disease,locale)
      const revised=outcome || patientDecisionText(decision,field,locale)
      if(revised!==v)Object.assign(value,{[k]:revised})
    }
  }
  walk(report)
  report.disease=caseLabel(report.disease,locale)
  const b=report.aning?.budget
  if(b) {
    b.disease=caseLabel(b.disease,locale)
    const team=report.aning?.team
    // Correcting an unrelated department or localising two older labels
    // can collapse a distinct technique and referral into the same line.
    // Preserve the referral. Explain the clinical focus only, without
    // attributing a procedure or an appointment to that institution.
    if((locale==='zh'||locale==='en') && b.standard && b.medical?.length){
      for(const h of clinics??[]){
        if(!h.tech || h.tech.trim()!==h.reason?.trim())continue
        const unit=h.doctors?.[0]?.department || h.profile || ''
        const stage=visitStage(b)
        const clinical=specialtyQuestion(unit,b.standard,locale) ||
          clinicalDetails(b.standard,stage,locale,b.disease)?.tech ||
          (stage==='surgery' && surgicalQuestion(b.standard,b.disease,locale))
        h.tech=clinical && clinical!==h.reason ? clinical : locale==='zh'
          ? '可请医生说明现有结果能回答什么，哪些发现会改变下一步建议。'
          : 'Ask what your current results can establish and which findings would change the next step.'
      }
    }
    // Only the final page and PDF supply the lead-in. Earlier validation
    // still needs the conditional so it cannot mistake an offer for a requirement.
    if (team) {
      for(const material of team.preparation??[]){
        if(locale==='zh' && /慢病与用药记录|既往病史与用药记录/.test(material.title)&&
          /便于费用沟通|了解医保/.test(material.description))
          material.description='如有慢性病，请带上用药清单和近期检查结果。'
      }
      if (locale==='zh') {
        team.optional=(team.optional || '').replace(/^(?:有则提供|如有(?:则|请)?提供)[：:，, ]*(?=[\p{L}\d])/u,'')
        team.background=(team.background || '').replace(/^(?:需了解的个人情况|直接影响本次判断的病史信息)[：:]\s*(?=\S)/u,'')
      } else if (locale==='en') {
        team.optional=(team.optional || '').replace(/^If available,\s+(?:you (?:can|may) )?(?:provide|send|submit|bring|include|add)\s+(?=[a-z\d])(prior|recent|a|an|the|your|any|current|previous|existing)?\b/i,
          (_match,first:string|undefined)=>first ? first.replace(/^[a-z]/,c=>c.toUpperCase()) : '')
      }
    }
    if(team && locale==='zh' && b.guide?.faq?.length) {
      // Never presume a language barrier. Keep the help available as an option.
      for(const pair of b.guide.faq){
        if(/不懂普通话或医学术语|听不懂医学术语/.test(pair[0])){
          pair[0]='看诊时遇到不熟悉的医学术语，怎样弄清楚？'
          pair[1]='可以请医生用日常语言说明检查结果会怎样影响治疗选择，再把下一步安排写下来。需要口译时，可提前了解时间和费用。'
          continue
        }
        if(/中文沟通|语言不通|语言障碍|不会(?:说)?中文|不太会(?:说)?中文|中文不(?:够|好|流利|熟练)|听不懂中文|不懂中文|(?:不懂|不会说?|听不懂)普通话|不说中文|不熟悉中文|不擅长中文|不通中文|中文说得不好/.test(pair[0])){
          pair[0]='怎样提前安排就诊沟通？'
          pair[1]='预约时告诉我们你习惯使用的语言。需要口译或报告翻译时，我们可以提前核对可安排的时间与费用。'
        }
      }
    }
    if(locale==='zh' && team && team.quoteNote==='' && !team.costFactors)
      team.quoteNote='确定方案后，可以请医院分别列出已包含的项目、另收费的条件和你需要自付的金额。'
    decisionCopy(b,locale)
    // Align the final sentences, after legacy field names and editorial
    // labels have been resolved, in both restored and newly generated views.
    if(locale==='zh' || locale==='en')alignPlanExplanation(b)
    alignCostCaption(b,locale)
  }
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
