import { patientCopy, type PatientLanguage } from './patientContext.js'

// Classify what the person wants to discuss, not a diagnosis. A clinic with
// an implant catalogue can also see patients for tooth pain or a filling.
const rootCanal=/牙髓|根尖|根管|牙神经|杀神经|root[ -]?canal|endodont|pulpitis|pulpite|tratamento de canal|(?:saluran|kanal) akar|rawatan akar/i
const toothPain=/牙(?:齿|根|龈|周)?(?:很|剧烈|有点|一直|突然|特别|好|又|反复)?(?:疼|痛)|牙齿.{0,8}疼痛|蛀牙|虫牙|龋|牙脓肿|补牙|保牙|保住.*(?:牙|真牙)|tooth[ -]?ache|tooth (?:pain|hurts?)|pain (?:in|around) (?:my |the )?(?:tooth|teeth)|dental (?:pain|abscess|caries|filling)|cavit(?:y|ies)|tooth decay|save (?:the |my )?tooth|dor (?:de|no|nos) dente|c[aá]rie|(?:ab|abs)cesso dent|(?:sakit|nyeri) gigi|gigi (?:berlubang|sakit|nyeri)|abses gigi/i
const replacement=/种植|牙植体|人工牙根|穿颧|穿翼|无牙|缺[牙齿]|牙列缺失|牙缺失|义齿|假牙|全口修复|半口修复|all[\s‐‑–-]*on|implan|edentulous|missing teeth|denture|dentes? (?:perdidos?|ausentes?)|edentulismo|(?:perda|falta) (?:total )?d[eoa]s? dentes?|sem dentes|(?:sem|tanpa|kehilangan) gigi|gigi (?:hilang|palsu)/i
const restorations=/贴面|美学修复|牙齿美白|veneer|facetas? dent|laminados?|pemutihan gigi/i
const alignment=/正畸|牙齿矫正|牙套矫正|orthodont|ortodont|braces|aligner|aparelho (?:dental|ortod)|pendakap gigi|behel/i
const excluded=/不(?:要|做|考虑|想|需要)(?:做)?(?:种植牙?|植牙)|(?:no|without|sem|tanpa) (?:dental )?implan(?:tes?|ts?)?(?: gigi)?/gi
export const preservationTopic=(text:string)=>rootCanal.test(text)||toothPain.test(text)
export const implantTopic=(text:string)=>replacement.test(text.replace(excluded,''))
export const preservationVisit=(text:string)=>preservationTopic(text) && !implantTopic(text) && !alignment.test(text) && !restorations.test(text)

export function dentalVisit(text:string) {
  const preservation=preservationTopic(text)
  const replace=implantTopic(text)
  const goals:string[]=[]
  if(preservation)goals.push(
    '判断问题来自牙体、牙髓、根尖还是牙周，结合症状、口腔检查和必要的牙片说明能否保留患牙。发热不能直接诊断为牙源性感染。',
    '把为什么可能补牙、根管治疗后修复或无法保留才考虑拔除讲清，按主诉取舍。复诊次数受牙位、感染控制和修复选择影响。')
  if(replace)goals.push(
    '区分缺牙范围与天然牙状况。若讨论种植，核实骨量与牙周条件，说明临时修复、最终修复与复诊的区别。')
  if(alignment.test(text))goals.push('明确咬合、牙周状况和复诊可行性对矫治方式的影响。')
  if(restorations.test(text))goals.push('围绕美观诉求、牙体条件、牙数和材料取舍，判断是否适合修复。')
  const specific=preservationVisit(text)
  return {
    specific,
    goals:goals.length?goals:['根据牙位、牙齿及牙周状况和患者最想解决的问题明确专科方向，未提及的治疗不要预设。'],
    service:specific?'口腔全科、牙体牙髓病诊疗及根管治疗':undefined,
    rules:specific?[
      '未决定治疗时，先按一次口腔初诊估算，按需拍牙片单独说明。若咨询保牙费用，可在备选中用一颗可保留的牙作为明确假设，区分根管本身和含最终修复的总价。不要把初诊费用当成治疗费用。',
      '明确询问治疗的，按患牙位置、数量及实际询问范围估价。不要凭发热推断必须做根管，更不能套用种植、植骨或贴面价格。是否要做牙冠、是否需多次到院由检查结果决定。',
      '未指定机构的国内自费预算不代表推荐门诊的报价。不使用其他门诊的价格。未指定牙位的费用要交代估算的牙位及假设。',
    ]:[],
    materials:specific?['疼痛位置、何时开始、冷热及咬合是否诱发','肿胀或发热的时间和变化','如已有牙片或补牙、根管治疗记录可一并提供','用药和过敏情况']:undefined,
  }
}

// Public patient information on examination and tooth preservation.
// https://wjw.beijing.gov.cn/bmfw_20143/jkzs/jksh/202411/t20241118_3944347.html
// https://www.fuzhou.gov.cn/zgfzzt/swjw/fzwj/jkkp/202411/t20241101_491900.html
export function dentalDecision(lang:PatientLanguage,request:string) {
  const tx=patientCopy(lang)
  const ready=rootCanal.test(request)
  return {
    intro:ready
      ?tx('在中国，可以找牙体牙髓科评估这颗牙能否保留。医生会结合口腔检查和牙片，看牙根周围的情况和牙齿还剩多少能用来修复。',
        'An endodontist in China can assess whether the tooth can be saved. An exam and dental X-rays help show the condition around the root and how much tooth remains for a restoration.',
        'Na China, um endodontista pode avaliar se é possível preservar o dente. O exame e a radiografia ajudam a avaliar a região da raiz e quanto do dente resta para a restauração.',
        'Di Tiongkok, dokter gigi spesialis konservasi gigi dapat menilai apakah gigi masih bisa dipertahankan. Pemeriksaan dan rontgen membantu menilai area akar dan sisa gigi yang bisa direstorasi.',
        'Di China, pakar endodontik boleh menilai sama ada gigi masih boleh diselamatkan. Pemeriksaan dan sinar-X membantu menilai kawasan akar dan baki struktur gigi untuk dipulihkan.')
      :tx('这颗牙能不能保住，先要看受损的部位和程度。在中国，口腔科医生会检查患牙和牙龈，必要时拍牙片，判断牙髓和牙根周围有没有受累。',
        'Whether the tooth can be saved depends on where and how badly it is damaged. In China, a dentist can examine the tooth and gums and take an X-ray if needed to assess the pulp and the area around the root.',
        'A possibilidade de preservar o dente depende da área afetada e da extensão do dano. Na China, o dentista examina o dente e a gengiva e, se necessário, pede uma radiografia para avaliar a polpa e a região da raiz.',
        'Apakah gigi bisa dipertahankan bergantung pada letak dan luas kerusakan. Di Tiongkok, dokter gigi memeriksa gigi dan gusi. Bila perlu, foto rontgen membantu menilai pulpa dan area sekitar akar.',
        'Peluang menyelamatkan gigi bergantung pada bahagian yang terjejas dan tahap kerosakan. Di China, doktor gigi akan memeriksa gigi dan gusi. Jika perlu, sinar-X membantu menilai pulpa dan kawasan sekitar akar.'),
    priority:ready
      ?tx('如果适合做根管治疗，还要看之后怎样修复。询价时要分清根管治疗费和补牙或做牙冠的费用。',
        'If root canal treatment is suitable, ask how the tooth would be restored and whether the estimate covers the filling or crown.',
        'Se houver indicação de tratar o canal, pergunte como o dente será restaurado e se o orçamento inclui a restauração ou a coroa.',
        'Jika perawatan saluran akar sesuai, tanyakan cara merestorasi gigi dan apakah biaya tambalan atau mahkota sudah termasuk.',
        'Jika rawatan salur akar sesuai, tanya bagaimana gigi akan dipulihkan dan sama ada caj tampalan atau korona sudah termasuk.')
      :tx('如果蛀洞还浅，可能补牙就够了。如果牙髓感染但牙齿还能修复，医生可能建议根管治疗，再修复牙齿。',
        'A shallow cavity may only need a filling. If the pulp is infected but the tooth can be saved, a dentist may recommend root canal treatment followed by a restoration.',
        'Uma cárie superficial pode precisar apenas de restauração. Se a polpa estiver infectada e for possível preservar o dente, o dentista pode indicar tratamento de canal seguido de restauração.',
        'Lubang yang dangkal mungkin cukup ditambal. Jika pulpa terinfeksi tetapi gigi masih bisa dipertahankan, dokter dapat menyarankan perawatan saluran akar lalu restorasi.',
        'Kaviti yang cetek mungkin hanya memerlukan tampalan. Jika pulpa dijangkiti tetapi gigi masih boleh diselamatkan, doktor mungkin mencadangkan rawatan salur akar diikuti pemulihan gigi.'),
    next:tx('告诉我们是前牙还是后牙、哪里不舒服。即使手边没有牙片，也可以先咨询国内哪家门诊合适、保牙大约要花多少钱、需要去几次。',
      'Tell us which tooth is affected and for how long. Even without an X-ray, you can ask us about clinics in China, likely costs to save the tooth and the number of visits.',
      'Diga qual dente incomoda e há quanto tempo. Mesmo sem radiografia, pode consultar nossa equipe sobre clínicas na China, o custo estimado para preservar o dente e o número de visitas.',
      'Beri tahu kami gigi mana yang bermasalah dan sejak kapan. Meski belum ada foto rontgen, Anda bisa menanyakan pilihan klinik di Tiongkok, perkiraan biaya untuk mempertahankan gigi dan jumlah kunjungan.',
      'Beritahu kami gigi yang bermasalah dan sejak bila. Walaupun belum ada sinar-X, anda boleh bertanya tentang pilihan klinik di China, anggaran kos untuk menyelamatkan gigi dan bilangan lawatan.'),
    uncertainty:tx('同样是保牙，牙位和剩余牙体会影响治疗难度、修复方式和总费用。已有牙片可以帮助医生先了解情况。',
      'Tooth location and remaining tooth structure affect the complexity of treatment, the restoration and the total cost. An existing X-ray can help the dentist review the case.',
      'A posição do dente e a estrutura preservada influenciam a complexidade, a restauração e o custo total. Se tiver radiografia, ela pode ajudar o dentista.',
      'Posisi dan sisa struktur gigi memengaruhi kesulitan perawatan, jenis restorasi dan biaya total. Foto rontgen yang sudah ada dapat membantu dokter menilai kondisi gigi.',
      'Kedudukan gigi dan baki strukturnya mempengaruhi kerumitan rawatan, jenis pemulihan dan jumlah kos. Sinar-X sedia ada boleh membantu doktor menilai keadaan gigi.'),
  }
}
