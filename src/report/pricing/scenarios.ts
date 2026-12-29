import { complexImplant, complexImplantScope } from '../dentalKnowledge.js'
import type { GeneratedReport } from '../types.js'
import type { Evidence } from './catalog.js'
import { sources, productExample, lymphomaExample } from './benchmarks.js'
import { pathways } from './pathways.js'
import { hip } from './projects.js'

type Budget = GeneratedReport['aning']['budget']
type Row = Budget['medical'][number]
type Input = Pick<Budget,'medical'|'standard'|'standardNote'> &
  Partial<Pick<Budget,'disease'|'extras'|'alternative'|'alternativeNote'|'alternativeCny'|'planComparison'|'alternativeDescription'|'standardDescription'>>
type Language = 'zh'|'en'|'ms'|'id'|'pt'
type Bounds = [number,number]
const items = {
  zh:['单眼检查','显然验光','普通切片会诊','头颈部平扫','血常规','病原体','口腔护理与营养咨询各一次','含固定、模拟定位和一次调强计划','单眼超声乳化及植入手术费','非散光单焦点晶体一枚','根治术一次住院','围手术期化疗','周期','初次置换标准假体一套','集采示例，非医院报价','普通部计价示例'],
  en:['one eye','manifest refraction','routine slide review','head and neck, noncontrast','blood count','pathogen','one oral care visit and one nutrition consultation','immobilization, simulation and one IMRT plan','phacoemulsification and insertion in one eye','one non-toric monofocal lens','one admission for radical resection','perioperative chemotherapy','cycles','one primary hip implant system','procurement example, not a hospital quote','ordinary public rate example'],
  pt:['um olho','refração manifesta','revisão de lâminas','cabeça e pescoço sem contraste','hemograma','patógeno','um cuidado bucal e uma consulta nutricional','imobilização, simulação e um plano de IMRT','facoemulsificação e implante em um olho','uma lente monofocal não tórica','uma internação para ressecção radical','quimioterapia perioperatória','ciclos','uma prótese primária de quadril completa','exemplo de compra pública, sem cotação hospitalar','exemplo da tabela pública'],
  id:['satu mata','refraksi subjektif','tinjauan preparat rutin','kepala dan leher tanpa kontras','hitung darah','patogen','masing-masing satu perawatan mulut dan konsultasi gizi','imobilisasi, simulasi dan satu rencana IMRT','fakoemulsifikasi dan implantasi satu mata','satu lensa monofokal nontorik','satu kali rawat inap untuk reseksi radikal','kemoterapi perioperatif','siklus','satu set implan panggul primer','contoh pengadaan publik, bukan penawaran rumah sakit','contoh tarif publik reguler'],
  ms:['sebelah mata','refraksi subjektif','semakan slaid biasa','kepala dan leher tanpa kontras','kiraan darah','patogen','satu penjagaan mulut dan satu konsultasi pemakanan','imobilisasi, simulasi dan satu pelan IMRT','fakoemulsifikasi dan pemasangan kanta sebelah mata','satu kanta monofokal bukan torik','satu kemasukan wad bagi reseksi radikal','kemoterapi perioperatif','kitaran','satu set implan pinggul primer','contoh perolehan awam, bukan sebut harga hospital','contoh tarif awam biasa'],
}
const gastric = /胃癌|胃恶性肿瘤|(?:gastric|stomach) (?:cancer|carcinoma|adenocarcinoma)|câncer (?:gástrico|de estômago)|(?:kanser|kanker) (?:perut|lambung|gastrik)/i
const cataract = /白内障|cataract|catarata|katarak/i
const nasopharynx = /鼻咽|nasopharyn|nasofaring|\bNPC\b/i
const eye = /眼科|视力|ophthalm|eye exam|visual acuity|oftalm|mata|visão/i
const unilateral = /单眼|一眼|右眼|左眼|一侧|(?:one|single|left|right) eye|unilateral|um olho|satu mata|sebelah mata/i
const both = /双眼|两眼|双侧|双髋|翻修|bilateral|revision|revisão|revisi|both (?:eyes|hips)|ambos|kedua.dua|kedua mata/i
const publicRate = /普通部|三级普通|ordinary department|public tertiary|general department|tarifa pública|hospital público|rumah sakit (?:umum|publik|pemerintah)|hospital awam/i
const cart = /CAR[\s‑–-]?T\b/i
const treatment = /回输|输注|清淋|淋巴清除|lymphodeplet|infus|infus[aã]o|limfodeplesi/i
const without = /(?:不含|不包括|不计|排除|除外|excluding|excludes?|does not include|tidak termasuk|bukan |não inclui)[^.;；。]*/gi
const m = pathways
const cost = (n:number):Bounds => [n,n]

// Only supply the relevant vocabulary. The server prices compatible, detached
// units after the model has established the scope, including for archived rows.
export function pathwayContext(query:string) {
  const hints:string[]=['按需项目只按患者所问或已有材料确实涉及的范围拆分。复诊不能默认按专家或多学科会诊计。X线按部位与体位，CT区分平扫和增强，血常规不得代表整套化验。已有资料不重复收费。']
  if (complexImplant.test(query)) hints.push(complexImplantScope)
  if (/牙|口腔|dental|denture|gigi|odont|dente/i.test(query)) hints.push('种植方案中已含的临时修复、影像、复查、调改不再单列。另收时分清单颗、牙位、单颌，植骨注明简单或复杂、内外提升。穿颧和穿翼分别核对单颌、固定方式与材料，单枚手术费、半口套餐和技术差价不能替用。')
  if (/癌|肿瘤|白血病|淋巴瘤|cancer|tumou?r|câncer|kanker|kanser|lymphoma|linfoma|limfoma|leukemia|leucemia/i.test(query)) hints.push('基准已经含细胞产品时，改为院外结算不再加一次。桥接、移植评估、急救监护保留整项，不能用单个检查、药品或操作代替。不要凭病名给出个人用药方案。')
  if (/病理|切片|patholog|patolog|biops|lamina|preparat/i.test(query)) hints.push('已有切片复阅按例，单列已有切片病理会诊费。若问初诊与按需复阅，备选仅列初诊加一次复阅。不得将个人门诊意见混同多学科书面报告。追加免疫组化按标本和染色，FISH区分单项与组合，重新取材按部位和术式，分别单列，仅在需要时另列，不能同时计入复阅费。')
  if (cart.test(query)) hints.push('国内和国际渠道均保留原始提问里的亚型和既往线数。常规支持与重症监护不重复计费。核对制剂单针示例和院内费用之和，不能把单采、质控或生产费当成制剂。', '先区分诊疗评估和完整商业制剂疗程。一次制剂按具体产品及适应证，和院内单采、桥接、清淋、回输、住院分别列项。厂内制备和放行质检不得重复计入。禁止将医保支付标准作为国际现金价或由病名猜产品。')
  if (hip.test(query)) hints.push('初次单侧全髋置换如套餐除外假体，应单列整套标准假体，不重复计零件；套餐内常规查房、护理和住院复查不再建行，出院后复查另列。常规术前检查不重复列。区分单独取出内固定与同台加收。升级差价只比较同一来源同厂整套型号，翻修和特殊补强另列。')
  if (eye.test(query)) hints.push('普通视力、裂隙灯、显然验光按次，眼底镜与眼压按眼，确认单眼或双眼。')
  if (cataract.test(query)) hints.push('按手术眼数，单列超声乳化联合植入手术费和晶体本身，区分非散光单焦点、散光与多焦点，术前测量、材料加收及复诊另核。')
  if (gastric.test(query)) hints.push('胃癌根治术按住院事件，不套用单项切除术价；区分联合脏器切除与姑息手术。围手术期化疗注明预算周期数，常规化验及预处理不得重复。')
  if (nasopharynx.test(query)) hints.push('普通切片会诊、头颈MRI、血常规和EBV DNA、含固定的模拟定位与调强计划、照射和口腔营养支持分别注明单位。既有检查可复用时不要重复计费。')
  if (/质子|proton/i.test(query)) hints.push('照射与定位计划分开。普通部基础照射按同一适应症单疗程计费，有实际分次数用实际数，禁止由上限猜次数。短程、再照射、多疗程和混合粒子须明示。')
  return hints.length ? hints : undefined
}

export function applyPathways(b:Input, e:Evidence, locale:string, intake='') {
  if (!Object.hasOwn(items,locale)) return
  const lang=locale as Language
  const [side,manifest,slide,region,cbc,,support,plan,procedure,lens,operation,chemo,cycles,implant,procurement,ordinary]=items[lang]
  const context=[b.disease,b.standard,b.standardNote].join(' ')
  // In particular, keep public trial or insurance rates out of a private bill.
  if (/医保报销后|报销后自付|net of reimbursement|after insurance|após reembolso|setelah penggantian|selepas tuntutan/i.test(context)) return
  const scope = context.replace(without,'')
  const publicOnly=publicRate.test(scope) && !/特需|国际部|私立|private|\bVIP\b|international (?:wing|department)|jabatan antarabangsa/i.test(scope)
  // Never displace a patient-specific quote, contracted price or invoice.
  const rows=b.medical
  if (/院方已报价|正式报价单|实际账单|发票金额|written quote (?:received|provided)|hospital invoice|confirmed (?:hospital )?quote|cotação confirmada|fatura hospitalar|sebut harga disahkan|tagihan aktual/i.test([context,...rows.map(r=>r.note)].join(' '))) return
  const one=(test:RegExp) => {
    const matches=rows.filter(r=>test.test(r.item))
    return matches.length===1 ? matches[0] : undefined
  }
  const city=(zh:string,en:string)=>lang==='zh'?zh:en
  const reference=(source:keyof typeof pathways|'product'|'relma',unit:string,quantity:number,
                   row:Row,range:Bounds,note:string) => {
    const s=source==='product' || source==='relma' ? sources.product : m[source]
    if (!('date' in s) || !range.every(x=>Number.isSafeInteger(x)&&x>0) || range[0]>range[1] ||
        !Number.isSafeInteger(quantity) || quantity<1 || s.date>new Date(Date.now()+28800000).toISOString().slice(0,10)) return
    row.cny=range
    row.billing='separate'
    row.note=note
    const entry={source,unit,quantity,item:row.item,date:s.date,url:s.url,cny:range}
    e.scenarios ??= []
    const index=e.scenarios.findIndex(x=>x.source===source && x.item===row.item)
    if (index>=0) e.scenarios[index]=entry
    else e.scenarios.push(entry)
  }
  // A self-pay second read of existing outside slides, not a new specimen,
  // biopsy, molecular panel, or an international-clinic rate.
  const slides=/病理切片|切片(?:复阅|会诊|复核)|(?:tissue |pathology )?slides?\b|lâminas|preparat|slaid/i
  const reread=/复阅|复核|会诊|重读|review|re-?read|revisão|tinjauan|semakan/i
  const additional=/取材|活检|染色|免疫|分子|基因|bi[oó]ps|stain|immun|imuno|molecular|marker|IHC|FISH|pewarnaan|coloração|biópsia/i
  const reviews=(b.extras??[]).filter(r=>slides.test(r.item) && reread.test(r.item))
  if (reviews.length===1 && !publicOnly && /自费|特需|self[- ]pay|out.of.pocket|particular|mandiri|biaya sendiri|bayar sendiri/i.test(context)
      && !rows.some(r=>slides.test(r.item) && reread.test(r.item))) {
    const row=reviews[0]
    if(!row.cny && !additional.test(row.item) && row.billing!=='included' &&
        !/套餐|包价|标本|多例|按张|per slide|per specimen|multiple cases|bundled|package|included|含在|多家|指定医院|only at|exclusive/i.test(row.item+' '+row.note)) {
      const note={
        zh:'北京协和医院 2020 年特需自费示例，每例不限切片数，追加染色另计。',
        en:'PUMCH 2020 special-clinic self-pay example per case, any slide count. Extra stains excluded.',
        pt:'Exemplo particular do PUMCH em 2020 por caso, sem limite de lâminas. Colorações à parte.',
        ms:'Contoh bayaran sendiri klinik khas PUMCH 2020 bagi satu kes, tanpa had slaid. Pewarnaan berasingan.',
        id:'Contoh biaya mandiri klinik khusus PUMCH 2020 per kasus, tanpa batas preparat. Pewarnaan terpisah.',
      }[lang]
      reference('pumchSlides','slide-review',1,row,cost(m.pumchSlides.caseFee),note)
      row.billing='conditional'
    }
  }
  const j=m.jining, y=m.yantai
  const jn=city('济宁','Jining')+' 2026 · '+ordinary
  const yt=city('烟台','Yantai')+' 2024 · '+ordinary
  if (publicOnly && eye.test(context) && !both.test(scope+' '+rows.map(r=>r.item).join(' '))) {
    const exam=one(/视力、眼压|visual acuity|acuidade visual|ketajaman (?:penglihatan|visual)/i)
    if (exam && !exam.cny && /眼压|tonometr|tekanan/i.test(exam.item) &&
        /裂隙灯|slit.lamp|lâmpada de fenda|lampu (?:celah|slit)/i.test(exam.item) &&
        /眼底镜|ophthalmoscop|oftalmos[ck]op|funduscop/i.test(exam.item) &&
        !/OCT|造影|视野|photograph|angiogr|field/i.test(exam.item)) {
      reference('jining','acuity+pressure+slit+fundus',1,exam,cost(j.acuity+j.pressurePerEye+j.slit+j.fundusPerEye),jn+' · '+side)
    }
    const refraction=one(/验光|refraction|refração|refraksi/i)
    if (refraction && !refraction.cny && /矫正|corrected|corrigida|koreksi|dibetulkan/i.test(refraction.item) &&
        !/散瞳|cyclopleg|ciclopl|siklopleg/i.test(refraction.item))
      reference('jining','manifest',1,refraction,cost(j.manifest),jn+' · '+manifest)
  }
  if(publicOnly && nasopharynx.test(context) && /IMRT|调强/i.test(b.standard) && e.records?.some(r=>r.id==='bj') &&
      one(/IMRT|调强/i)?.note.includes(city('北京','Beijing'))) {
    const fill=(pattern:RegExp,contents:RegExp,unit:string,n:number,amount:Bounds,caption:string)=>{
      const row=one(pattern)
      if(row && !row.cny && contents.test(row.item+' '+row.note) && !/增强|PET|造影|免疫组化|contrast.enhanced|immunohisto/i.test(row.item+' '+row.note))
        reference('yantai',unit,n,row,amount,yt+' · '+caption)
    }
    fill(/病理复核|slide review|pathology review|revisão de lâminas|(?:semakan|tinjauan) patologi/i,/切片|slide|lâmina|preparat|slaid/i,'review',1,cost(y.slide),slide)
    fill(/分期影像|staging imaging|imagem de estadiamento|pencitraan stadium|pengimejan peringkat/i,/头颈MRI|head and neck MRI|MRI kepala dan leher|RM de cabeça e pescoço/i,'MRI-region',2,[y.mri[0]*2,y.mri[1]*2],region+' · MRI × 2')
    fill(/EBV/i,/EBV[ -]?DNA/i,'CBC+EBV-DNA',1,cost(y.cbc+y.pathogen),cbc+' + EBV DNA')
    fill(/必要支持|supportive care|cuidados de suporte|perawatan suportif|penjagaan sokongan/i,/口腔.{0,5}营养|oral.{0,16}nutri|mulut.{0,16}(?:gizi|pemakanan)/i,'oral+consultation',1,cost(y.oralCare+y.consultation),support)
    const planning=one(/定位计划|simulation and planning|simulação e planejamento|simulasi dan per[ae]ncanaan/i)
    if (planning && !planning.cny && !rows.some(r=>r!==planning&&/模拟定位|模具|固定|immobiliz|simulação|simulasi/i.test(r.item))) {
      const p=m.beijingPlan
      reference('beijingPlan','simulation+plan+IMRT',1,planning,cost(p.simulation+p.planning+p.modulation),city('北京','Beijing')+' · '+plan)
    }
  }
  if (hip.test(b.standard) && !both.test(b.standard+' '+rows.map(r=>r.item).join(' ')) && e.records?.some(r=>r.id==='zjuHip' &&
      r.validThrough && r.validThrough>=new Date(Date.now()+28800000).toISOString().slice(0,10) &&
      r.items.some(x=>x.source===r.id && x.method==='hip' && x.currency==='CNY' && x.unit==='case' &&
        rows.some(q=>/套餐|包价|package|pacote|paket|pakej/i.test(q.item) && q.cny?.every(v=>v===x.amount))))) {
    const system=one(/假体|implan|prótese|prosthe/i)
    if(system && !system.cny && /标准|常规|standard|padrão|standar|biasa/i.test(system.item) &&
       !/定制|陶瓷|进口|翻修|custom|ceramic|cerâmic|import|revisi/i.test(system.item))
      reference('hipSystem','system',1,system,[m.hipSystem.metal,m.hipSystem.ceramic],implant+' · '+procurement+' 2024')
  }
  if(publicOnly && cataract.test(context) && unilateral.test(context+" "+rows.map(r=>r.item).join(" ")) && !both.test(scope+' '+rows.map(r=>r.item).join(' '))) {
    const surgery=one(/白内障超声乳化|phacoemulsification|facoemulsificação|fakoemulsifikasi/i)
    const device=one(/单焦|monofoca|monofok|lensa (?:buatan )?asas|standard monofocal lens/i)
    if (surgery && device && surgery!==device &&
      !/全包|打包|含晶体|含人工晶|手术套餐|including (?:the )?lens|includes (?:a |the )?lens|lensa disertakan|termasuk (?:kanta|lensa)|inclui (?:a )?lente/i.test(surgery.note) &&
      !/散光矫正|多焦|飞秒|toric|multifoc|torik|tóric|femto/i.test(device.item+' '+surgery.item) &&
      !/套餐|住院|package|inpatient|internação|rawat inap|wad|pakej/i.test(surgery.item)) {
      reference('yantai','phaco+insertion',1,surgery,cost(y.phaco),yt+' · '+procedure)
      reference('lens','monofocal',1,device,cost(m.lens.standard),lens+' · '+procurement+' 2024')
    }
  }
  if(publicOnly && gastric.test(context) && !/联合脏器|姑息性手术|multivisceral|palliative surgery|cirurgia paliativa|paliatif/i.test(scope)) {
    const resection=one(/胃切除|胃癌根治|gastric resection|gastrectom|gastrektomi/i)
    const h=city('湖北','Hubei')
    if (resection && !/联合脏器|姑息|palliativ|multivisceral|paliativ|paliatif|robot/i.test(resection.item+' '+resection.note) && /住院|inpatient|admission|internação|rawat inap|wad/i.test(resection.item+' '+resection.note) &&
        !/机器人|rob[oó]t|化疗|chemother|quimioter|kemoter/i.test(resection.item))
      reference('gastric','admission',1,resection,[m.gastric.resection[0],m.gastric.resection[1]],h+' · '+operation)
    const peri=one(/围手术期化疗|perioperative chemotherapy|quimioterapia perioperatória|kemoterapi perioperatif/i)
    const n=Number(peri?.item.match(/(\d+)\s*(?:个?周期|cycles?|ciclos?|kitaran|siklus)/i)?.[1])
    if(peri && n>0 && n<=12 && !/靶向|免疫|targeted|immuno|imuno|[-–]\s*\d/i.test(peri.item)) {
      const [lo,hi]=m.gastric.cycle
      // A pathway is a plausibility interval. Do not stretch a compatible
      // regimen estimate to cover every regimen in the source.
      if(peri.cny && peri.cny[0]>=lo*n && peri.cny[1]<=hi*n)
        reference('gastric','cycle',n,peri,peri.cny,chemo+' · '+n+' '+cycles+' · '+h)
    }
  }
  // The prescription and eligibility remain unknown. Use one *named* dated
  // product example only for a corresponding one-course treatment scenario.
  // Never splice an insured price or a future reimbursement standard into it.
  if(!cart.test(b.standard) || !rows.some(r=>treatment.test(r.item)) ||
     e.flags?.includes('exclude_adult_drug_examples') ||
     /多次回输|多疗程|二次回输|供者来源制剂|异体制剂|双靶点|研究制剂|multiple (?:courses|infusions)|two doses|allogeneic CAR|dual.target|investigational product|trial only|clinical trial product/i.test(scope)) return
  const drug=one(/药品覆盖范围核对|Drug coverage check|制剂|细胞产品|(?:cell |CAR[ ‑–-]?T )product|produto (?:celular|de células)|produk (?:sel|CAR)|produto CAR|inaticabtagene|relmacabtagene/i)
  if (!drug || (drug.cny && !/历史|historical|históric|terdahulu/i.test(drug.note) &&
      (!e.records?.some(r=>r.id==='whAxi'||r.id==='shRelma') || /阿基仑赛|瑞基奥仑赛|纳基奥仑赛|axicabtagene|relmacabtagene|inaticabtagene/i.test(drug.item+' '+drug.note))) || /评估|筛查|咨询|检测|assessment|screening|evaluation|avaliação|penilaian/i.test(drug.item)) return
  const query=[b.disease,b.standard,drug.item,intake].join(' ')
  const leukemia=productExample(query)
  // A dated manufacturer list price is a drug-only example. In an
  // international channel require an explicit matching subtype. Keep the
  // hospital component independent and never import a local service fee.
  const largeB = /大[ＢB]细胞|\b(?:D?LBCL|LDGCB)\b|large B[ -]cell|grandes células B|sel B besar/i
  if (!leukemia && (!lymphomaExample(query) || (!publicOnly && !largeB.test(query)))) return
  if (/多发性骨髓瘤|骨髓瘤|T细胞恶性|myeloma|mieloma|T.cell malignan|NK\/T|axi.cel|axicabtagene|阿基仑赛|Yescarta|Kymriah|Tecartus|brexucabtagene|lisocabtagene|BCMA|tiragem|mantle.cell|套细胞|NK.cell|Burkitt|伯基特|CD22/i.test(query+' '+(/历史|historical|históric|terdahulu/i.test(drug.note)?'':drug.note))) return
  const collection=one(/采集|单采|leukapheresis|leucaférese|leukaferesis|leukoferesis/i)
  if (!collection) return
  const preparation=rows.filter(r=>r!==collection && r!==drug &&
     /制备与质控|制备费|^manufacturing|^produção celular|^pengeluaran sel|^produksi sel/i.test(r.item))
  if(preparation.some(r=>/回输|采集|运输|住院|infusion|shipment|collection|admission/i.test(r.item))) return
  const [name,illness,price,collect,collectionBasis]={
    zh:['CAR-T 细胞制剂',leukemia?'成人复发难治 B-ALL':'如符合成人复发难治大 B 细胞淋巴瘤适应证','2026-07 单针标价示例，制备与质控不重复计费','院内细胞单采','单采基础费一次，循环量超出 2,000 ml 另计'],
    en:['CAR-T cell product',leukemia?'Eligible adults with relapsed or refractory B-ALL':'If eligible for treatment of adult relapsed or refractory LBCL','July 2026 list price example for one dose, without a second manufacturing charge','Hospital leukapheresis','One base collection fee, extra above 2,000 ml'],
    pt:['Produto celular CAR-T',leukemia?'Adultos elegíveis com LLA-B recidivada ou refratária':'Se elegível para LBCL recidivado ou refratário em adultos','Exemplo de uma dose em julho de 2026, sem duplicar a fabricação','Leucaférese hospitalar','Uma coleta básica, acréscimo acima de 2.000 ml'],
    ms:['Produk sel CAR-T',leukemia?'Dewasa yang layak dengan LLA sel B berulang atau refraktori':'Jika layak bagi LBCL dewasa berulang atau refraktori','Contoh harga satu dos Julai 2026, tanpa caj pengeluaran berganda','Leukaferesis di hospital','Satu caj asas, tambahan jika melebihi 2,000 ml'],
    id:['Produk sel CAR-T',leukemia?'Dewasa yang memenuhi syarat dengan LLA sel B kambuh atau refrakter':'Jika memenuhi syarat untuk LBCL dewasa kambuh atau refrakter','Contoh harga satu dosis Juli 2026, tanpa biaya produksi ganda','Leukaferesis di rumah sakit','Satu biaya dasar, tambahan jika lebih dari 2.000 ml'],
  }[lang]
  const combined = /制备|manufactur|produção|pengeluaran|produksi/i.test(collection.item)
  if(combined && (!publicOnly || /桥接|回输|住院|bridging|infusion|admission/i.test(collection.item))) return
  const split = /不含细胞制剂/.test(b.standardNote) && /含制剂/.test(b.alternativeNote || '') &&
    /仅评估|只做.{0,7}评估/.test(b.planComparison || '')
  if(!split && !/评估阶段不含.+治疗阶段含/.test(b.standardNote) && /不含细胞制剂|不含制剂|excludes (?:the )?cell product/i.test(b.standardNote)) return
  if(split) {
    // Some old dual reports put the assessment label on the treatment
    // ledger. Identify its itemized work-up before exchanging the headings.
    const workup=rows.filter(r=>/病理|分期|靶点|器官功能/.test(r.item) && !treatment.test(r.item))
    if(!workup.length || workup.some(r=>!r.cny)) return
    b.alternativeCny=workup.reduce<Bounds>((p,r)=>[p[0]+r.cny![0],p[1]+r.cny![1]],[0,0])
    b.alternative='仅评估与检测'
    const overview=b.standardDescription
    b.standardDescription=b.alternativeDescription?.replace('确认可向后','确认可行后')
    b.alternativeDescription=overview
    b.alternativeNote=workup.map(r=>r.item).join('、')
    b.standardNote='公立三级医院普通部自费示例，含评估、一次制剂、采集、回输与住院观察，不含长期随访。'
  }
  if(combined) {
    collection.item=collection.chartLabel=collect
    reference('jining','apheresis-base',1,collection,cost(j.collection),jn+' · '+collectionBasis)
  }
  b.medical=rows.filter(r=>!preparation.includes(r))
  const product=leukemia ? (lang==='zh'?'纳基奥仑赛':'Inaticabtagene autoleucel') :
    (lang==='zh'?'瑞基奥仑赛':'Relmacabtagene autoleucel')
  drug.item=name
  drug.chartLabel=name
  reference(leukemia?'product':'relma','dose',1,drug,cost(leukemia?sources.product.cny:sources.product.relma),
    [product,illness,price].join(' · '))
  e.flags=(e.flags??[]).filter(f=>f!=='drug_cost_unconfirmed' && f!=='unverified_drug_range')
}
