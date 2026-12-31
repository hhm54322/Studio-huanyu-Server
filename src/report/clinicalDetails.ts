import {patientCopy, type PatientLanguage, type Stage} from './patientContext.js'
import {cart} from './pricing/projects.js'

// Clinical rationale for a named method. No inference about a particular
// hospital's availability, a country's results, payment or individual benefit.
// Sources and review scope are recorded in docs/report-writing.md.
const beam=/放疗|放射治疗|调强|照射|粒子治疗|放射线|IMRT|VMAT|S[AB]RT|radi[oó]therap|radioterap|radiation|terapi radiasi/i
const proton=/质子(?!泵)|\bpr[oó]ton(?![ -]pump)/i
const carbon=/重离子|碳离子|(?:heavy|carbon)[ -]?ion|(?:íons?|feixe) de carbono|ion (?:karbon|berat)/i
const tooth=/种植牙|植体|牙(?:科|齿|列|弓|冠|桥)|缺牙|义齿|半口|全口|单颌|下颌|上颌|全颌|穿颧|All[\s‐‑–—-]*on[\s‐‑–—-]*[46]|dental|teeth|tooth|jaw|dent[aá]ri|dentes?|gigi|rahang|mandibular|full[- ]arch/i
export const immediateLoad=/即刻(?:负重|负载|承重|修复)|immediate[- ](?:loading|load|function)|carga imediata|(?:beban|pembebanan) (?:langsung|segera|serta[- ]merta)/i
const atOnce=/一(?:趟|次|天)(?:性)?(?:就能|可|能|即可)?完成|当天(?:就能|可|能|即可)?(?:完成|戴上永久)|same[- ]day (?:completion|permanent)|complet(?:e|ed|ion) in one (?:visit|trip)|conclu[íi].{0,16} numa só visita|selesai (?:dalam )?satu (?:lawatan|kunjungan)/i

export function impliesSingleTrip(text:string) {
  return text.split(/[，。；,;!?？]/).some(part=>atOnce.test(part) &&
    !/难以|未必|不能|无法|不保证|不一定|能否|是否|不代表|若|取决于|不必|如能|if |whether|not |não |tidak |apakah |sama ada/i.test(part))
}

export type Facts={tech:string;outcome:string}
export function clinicalDetails(method:string,stage:Stage,lang: PatientLanguage, indication=''):Facts|undefined {
  if(!method)return
  const tx=patientCopy(lang)
  const text=method.normalize('NFKC').replace(/(?:不做|无需|不含|非|无)(?:椎间|脊柱)?融合(?:术)?|\b(?:without|no|sem|tanpa)\s+(?:spinal\s+)?(?:fusion|fusão|fusi|cantuman|penyatuan)\b/giu,' ')
  const radiation=beam.test(text)||carbon.test(text)||proton.test(text)
  if(stage==='planning'){
    if(radiation)return {
      tech:tx('结合影像勾画照射范围和需要保护的器官。',
        'Scans help map the target and nearby organs to protect.',
        'As imagens ajudam a delimitar o alvo e os órgãos a proteger.',
        'Citra membantu memetakan sasaran dan organ yang perlu dilindungi.',
        'Imej membantu memetakan sasaran dan organ yang perlu dilindungi.'),
      outcome:tx('可讨论剂量分布和计划取舍，实际照射另行安排。',
        'Review dose distribution and trade-offs. Treatment is a separate step.',
        'Discuta a distribuição da dose e as opções. A irradiação é outra etapa.',
        'Bahas sebaran dosis dan pilihan rencana. Penyinaran dilakukan terpisah.',
        'Bincangkan taburan dos dan pilihan pelan. Penyinaran ialah langkah berasingan.')
    }
    return
  }
  if(stage==='consultation'){
    if(tooth.test(text) && /缺[牙齿]|牙列缺失|牙缺失|义齿|种植|无牙|All[\s‐‑–—-]*on[\s‐‑–—-]*[46]|missing teeth|edentulous|implan|sem dentes|tanpa gigi/i.test(text+indication) &&
      !/癌|肿瘤|c[aâ]ncer|tumou?r|kanker|kanser/i.test(text+indication))return {
      tech:tx('结合口腔状况和已有影像评估缺牙区及邻牙。',
        'The dentist reviews the gap, adjacent teeth and any available scans.',
        'O dentista avalia a região sem dentes, os dentes vizinhos e as imagens disponíveis.',
        'Dokter gigi menilai area gigi yang hilang, gigi sekitar, dan citra yang ada.',
        'Doktor gigi menilai kawasan kehilangan gigi, gigi bersebelahan dan imej yang ada.'),
      outcome:tx('了解可选修复方式、是否还需拍片和可能的就诊次数。',
        'Clarify restoration options, imaging needs and likely visits.',
        'Veja as opções de prótese, as imagens necessárias e o número provável de consultas.',
        'Ketahui pilihan penggantian gigi, kebutuhan pencitraan, dan perkiraan jumlah kunjungan.',
        'Ketahui pilihan gigi gantian, keperluan pengimejan dan anggaran bilangan lawatan.')
    }
    if(cart.test(text) || cart.test(indication) && !/试验|新药|临床研究|临床入组|clinical trial|research|ensaio|penelitian|kajian klinikal/i.test(text))return {
      tech:tx('结合疾病分型、历次用药和治疗反应，讨论是否值得进一步评估。',
        'The disease subtype and response to prior treatment guide the discussion.',
        'O subtipo da doença e a resposta aos tratamentos anteriores orientam a consulta.',
        'Subtipe penyakit dan respons terhadap terapi sebelumnya menjadi bahan pertimbangan.',
        'Subjenis penyakit dan tindak balas terhadap rawatan lalu membantu penilaian.'),
      outcome:tx('了解是否有继续评估的理由，以及还需要哪些结果。',
        'Clarify whether a full eligibility assessment makes sense and which results would help.',
        'Veja se vale avaliar a indicação em detalhe e quais resultados seriam úteis.',
        'Ketahui apakah penilaian kelayakan lebih lanjut diperlukan dan hasil apa yang membantu.',
        'Ketahui sama ada penilaian kelayakan lanjut sesuai dan keputusan yang diperlukan.')
    }
    if(/病理|免疫组化|patholog|patolog|histolog|bi[oó]ps|切片会诊|slide review/i.test(text))return {
      tech:tx('对照病理报告所描述的组织特征和已有检查结果。',
        'The review relates the tissue findings to the other available results.',
        'A avaliação relaciona os achados do tecido aos demais resultados disponíveis.',
        'Temuan pada jaringan dibandingkan dengan hasil pemeriksaan lain yang tersedia.',
        'Penemuan tisu dibandingkan dengan keputusan pemeriksaan lain yang ada.'),
      outcome:tx('区分哪些诊断依据已够用，哪些疑问需要再看切片。',
        'Clarify what the report establishes and whether slides need a second reading.',
        'Veja o que o laudo esclarece e se é preciso rever as lâminas.',
        'Pahami apa yang sudah jelas dari laporan dan apakah preparat perlu ditinjau ulang.',
        'Ketahui apa yang sudah jelas dan sama ada slaid perlu disemak semula.')
    }
    if(radiation)return {
      tech:tx('结合病灶位置和既往治疗讨论照射选择。',
        'The review considers the target location and prior treatment.',
        'A análise considera a localização da lesão e os tratamentos anteriores.',
        'Lokasi lesi dan terapi sebelumnya menjadi pertimbangan.',
        'Lokasi lesi dan rawatan terdahulu diambil kira.'),
      outcome:tx('了解是否值得进一步比较照射计划。',
        'Clarify whether comparing radiation plans would be useful.',
        'Veja se vale comparar planos de radioterapia.',
        'Ketahui manfaat membandingkan rencana penyinaran.',
        'Ketahui sama ada perbandingan pelan penyinaran akan membantu.')
    }
    if(/二次意见|第二(?:诊疗)?意见|复核|已有|原片|second[- ]opinion|records? review|second review|segunda opini|pendapat kedua|pandangan kedua/i.test(text))return {
      tech:tx('结合现有记录，复核原来的判断和建议。',
        'Existing records are reviewed in light of the earlier assessment and advice.',
        'A avaliação confronta os registros disponíveis com o parecer e as orientações anteriores.',
        'Rekam medis yang ada ditinjau bersama penilaian dan saran sebelumnya.',
        'Rekod sedia ada disemak bersama penilaian dan nasihat terdahulu.'),
      outcome:tx('了解哪些意见一致，哪些分歧会改变下一步。',
        'Identify points of agreement and any differences that would change the next step.',
        'Identifique os consensos e as diferenças que mudariam a próxima etapa.',
        'Kenali kesimpulan yang sama dan perbedaan yang dapat mengubah langkah berikutnya.',
        'Kenal pasti persamaan pandangan dan perbezaan yang boleh mengubah langkah seterusnya.')
    }
    if(/国际(?:医疗|门诊|部)|international (?:clinic|outpatient|first|department)|ambulatório internacional|klinik (?:internasional|antarabangsa)/i.test(text))return {
      tech:tx('国际门诊是接诊渠道，问诊和另开的检查要分开看。',
        'The international clinic is a way to access care. The visit and any new tests are separate services.',
        'O ambulatório internacional é uma via de atendimento. A consulta e os novos exames são serviços distintos.',
        'Klinik internasional adalah jalur layanan. Konsultasi dan pemeriksaan tambahan merupakan layanan berbeda.',
        'Klinik antarabangsa ialah saluran rawatan. Konsultasi dan ujian baharu ialah perkhidmatan berbeza.'),
      outcome:tx('确认能否看懂外院报告、提供所需语言的就诊意见。',
        'Check whether outside reports can be used and visit notes are available in your language.',
        'Confira se aceitam laudos externos e se o parecer pode ser entregue no seu idioma.',
        'Tanyakan apakah laporan dari tempat lain dapat digunakan dan ringkasan tersedia dalam bahasa Anda.',
        'Semak sama ada laporan luar diterima dan ringkasan lawatan boleh diberikan dalam bahasa anda.')
    }
    if(/补查|加查|补充检查|testing needs|additional test|exames adicionais|pemeriksaan tambahan|ujian tambahan/i.test(text))return {
      tech:tx('先看现有检查能否回答问题，再决定是否补查。',
        'The clinician reviews existing findings to decide whether more tests would help.',
        'O especialista revê os resultados para decidir se precisa de outros exames.',
        'Dokter meninjau hasil yang ada untuk menilai perlunya pemeriksaan tambahan.',
        'Doktor menyemak keputusan yang ada untuk menentukan keperluan ujian lanjut.'),
      outcome:tx('了解哪项结果会改变建议，是否需要回来听取解读。',
        'Find out what could change the advice and whether a return visit is needed.',
        'Veja o que pode mudar a orientação e se é preciso voltar para discutir os resultados.',
        'Ketahui hasil apa yang dapat mengubah saran dokter dan apakah perlu kembali.',
        'Ketahui keputusan yang boleh mengubah nasihat doktor dan sama ada perlu kembali.')
    }
    if(/门诊|初诊|首诊|就诊|专科咨询|outpatient|clinic visit|first (?:specialist )?(?:consult|visit)|consulta|konsultasi|pesakit luar|rawat jalan/i.test(text))return {
      tech:tx('医生从症状经过和既往诊疗情况入手。',
        'The clinician starts with your symptoms and previous care.',
        'O médico começa pelos sintomas e pelo histórico de tratamentos.',
        'Dokter meninjau gejala dan riwayat perawatan.',
        'Doktor meneliti gejala dan sejarah rawatan.'),
      outcome:tx('了解这次能判断什么，是否要检查或复诊。',
        'Clarify what can be decided now and whether tests or a follow-up would help.',
        'Veja o que pode ser definido agora e se precisa de exames ou retorno.',
        'Ketahui apa yang dapat diputuskan dan apakah perlu pemeriksaan atau kontrol.',
        'Ketahui perkara yang boleh diputuskan dan sama ada ujian atau susulan diperlukan.')
    }
    return
  }
  if(/不含|除外|排除|不做|不涉及|不包含|without |exclud|sem |tanpa |tidak termasuk/i.test(text))return
  if(cart.test(text) && !/移植|transplant|pemindahan/i.test(text))return {
    tech:tx('将改造后的T细胞回输，让它们识别相应的靶点。',
      'Modified T cells are infused to recognise a specific target.',
      'Células T modificadas são infundidas para reconhecer um alvo específico.',
      'Sel T yang telah dimodifikasi diinfuskan untuk mengenali target tertentu.',
      'Sel T yang diubah suai diberi melalui infusi untuk mengenal pasti sasaran tertentu.'),
    outcome:tx('既要看是否缓解、能维持多久，也要了解回输后的监测。',
      'Discuss the chance and duration of response and monitoring after infusion.',
      'Discuta a chance e a duração da resposta e o acompanhamento após a infusão.',
      'Bahas peluang respons, berapa lama bertahan, dan pemantauan setelah infus.',
      'Bincangkan kemungkinan dan tempoh tindak balas serta pemantauan selepas infusi.')
  }
  if(radiation && !/切除|手术|resect|surgery|operasi|pembedahan|cirurgia/i.test(text)){
    const p=proton.test(text), c=carbon.test(text)
    const imrt=/调强|IMRT|intensity[- ]modulated|intensidade modulada/i.test(text)
    const photon=/光子|photon|f[oó]ton/i.test(text) || imrt
    if((p||c) && photon)return
    if(p||c)return {
      tech:tx('利用粒子束在特定深度集中释放能量的特点来安排照射。',
        'Particle beams deliver much of their energy at a planned depth.',
        'Feixes de partículas concentram a energia em uma profundidade planejada.',
        'Berkas partikel memusatkan energi pada kedalaman yang direncanakan.',
        'Alur zarah menumpukan tenaga pada kedalaman yang dirancang.'),
      outcome:tx('可对照同一靶区的计划，看能否降低邻近器官的受照剂量。',
        'Compare plans for the same target to see if nearby organs receive less radiation.',
        'Compare planos para o mesmo alvo e veja se os órgãos próximos recebem menos radiação.',
        'Bandingkan rencana untuk sasaran yang sama agar terlihat apakah dosis ke organ sekitar lebih rendah.',
        'Bandingkan pelan bagi sasaran yang sama untuk menilai sama ada dos pada organ berdekatan lebih rendah.')
    }
    if(imrt){
      const head=/鼻咽癌|nasopharyng|nasofaring|nasofarínge/iu.test(indication)
      return {
        tech:tx('调节不同方向的射线强度，让剂量更贴合靶区形状。',
          'Varying beam intensity shapes the dose around the target.',
          'O ajuste da intensidade dos feixes adapta a dose ao formato do alvo.',
          'Intensitas berkas diatur agar sebaran dosis sesuai dengan bentuk sasaran.',
          'Keamatan sinaran dilaraskan supaya taburan dos mengikut bentuk sasaran.'),
        outcome:head?tx('除肿瘤控制外，还要看能否保护唾液腺、减轻口干。',
          'Consider tumour control, protection of the salivary glands and the risk of dry mouth.',
          'Considere o controle do tumor, a proteção das glândulas salivares e o risco de boca seca.',
          'Pertimbangkan pengendalian tumor, perlindungan kelenjar ludah, dan risiko mulut kering.',
          'Pertimbangkan kawalan tumor, perlindungan kelenjar air liur dan risiko mulut kering.'):
          tx('看靶区是否得到足够剂量，以及周围组织会受到多少照射。',
            'Check target coverage and the dose to nearby tissues.',
            'Verifique a cobertura do alvo e a dose nos tecidos ao redor.',
            'Tinjau cakupan sasaran dan dosis pada jaringan sekitar.',
            'Semak liputan sasaran dan dos pada tisu berdekatan.')
      }
    }
  }
  if(tooth.test(text+' '+indication) && /种植|穿颧|穿翼|即刻负重|植体|implan|All[\s‐‑–—-]*on[\s‐‑–—-]*[46]/i.test(text) &&
    !/眼内|人工晶体|人工关节|人工耳蜗|植入泵|cochlear|intraocular|pacemaker/i.test(text)) {
    if(immediateLoad.test(text))return {
      tech:tx('能否早期用牙取决于植体的初期稳定性等条件。',
        'Early use depends in part on implant stability at placement.',
        'O uso precoce depende, entre outros fatores, da estabilidade inicial dos implantes.',
        'Pemakaian dini antara lain bergantung pada stabilitas awal implan.',
        'Penggunaan awal bergantung antaranya pada kestabilan awal implan.'),
      outcome:tx('即刻负重时可能先用临时牙，最终修复时间要另问。',
        'The first teeth may be temporary. Check when the final restoration is fitted.',
        'Os primeiros dentes podem ser provisórios. Confirme a data da prótese definitiva.',
        'Gigi awal mungkin sementara. Tanyakan kapan gigi permanen dapat dipasang.',
        'Gigi awal mungkin sementara. Tanya bila gigi kekal boleh dipasang.')
    }
    return {
      tech:tx('植体固定在颌骨内，用来支撑上方的修复体。',
        'Implants in the jaw support the replacement teeth.',
        'Implantes no osso sustentam a prótese dentária.',
        'Implan pada tulang rahang menopang gigi pengganti.',
        'Implan pada tulang rahang menyokong gigi gantian.'),
      outcome:tx('了解愈合期如何进食、何时复查和装上最终修复体。',
        'Discuss eating during healing, review visits and the final fitting.',
        'Pergunte sobre a alimentação na cicatrização, os retornos e a prótese definitiva.',
        'Tanyakan tentang makan selama penyembuhan, kontrol, dan pemasangan gigi akhir.',
        'Tanya tentang pemakanan semasa pemulihan, lawatan susulan dan pemasangan gigi akhir.')
    }
  }
  const spine=/脊柱|腰椎|颈椎|椎间|椎管|滑脱|脊椎|spinal|spine|lumbar|lombar|vertebral|tulang belakang|spondylolisthes|espondilolistese|spondilolistesis/i
  if(spine.test(text+' '+indication) && !tooth.test(text)){
    if(/融合|[TOAP]LIF|arthrodes|artrodese|\bfusion|fusão|\bfusi\b|cantuman|penyatuan/i.test(text))return {
      tech:tx('让相邻椎骨逐渐愈合在一起，稳定相应节段。',
        'Adjacent vertebrae heal together to stabilise the treated segment.',
        'Vértebras vizinhas se unem para estabilizar o segmento tratado.',
        'Ruas tulang belakang yang berdekatan disatukan untuk menstabilkan bagian tersebut.',
        'Ruas tulang belakang bersebelahan dicantumkan untuk menstabilkan bahagian tersebut.'),
      outcome:tx('了解稳定性改善和活动度减少各会怎样影响日常生活。',
        'Weigh the value of added stability against less movement at the fused level.',
        'Considere o ganho de estabilidade e a redução do movimento no segmento operado.',
        'Pertimbangkan manfaat stabilitas dan berkurangnya gerak pada ruas yang disatukan.',
        'Pertimbangkan manfaat kestabilan dan pengurangan pergerakan pada ruas yang dicantumkan.')
    }
    if(/减压|decompression|descompress|dekompres|penyahmampatan/i.test(text))return {
      tech:tx('为受压的神经腾出空间。','Decompression makes room for compressed nerves.',
        'A descompressão abre espaço para os nervos comprimidos.',
        'Dekompresi memberi ruang bagi saraf yang tertekan.',
        'Penyahmampatan memberi ruang kepada saraf yang terhimpit.'),
      outcome:tx('请医生区分哪些症状和神经受压有关、哪些可能仍会存在。',
        'Ask which symptoms are due to pressure on the nerves and which may persist.',
        'Pergunte quais sintomas decorrem da compressão e quais podem persistir.',
        'Tanyakan gejala yang disebabkan tekanan pada saraf dan yang mungkin menetap.',
        'Tanya gejala yang berpunca daripada tekanan saraf dan yang mungkin berterusan.')
    }
  }
  if(/\bCABG\b|冠(?:状动脉|脉)(?:旁路|搭桥)|coronary artery bypass/i.test(text) &&
    !/支架|\bPCI\b|stent/i.test(text))return {
    tech:tx('用血管搭建新的血流通道，绕过冠状动脉狭窄处。',
      'A graft routes blood around a narrowed coronary artery.',
      'Um enxerto cria um desvio ao redor do estreitamento da artéria coronária.',
      'Cangkok pembuluh mengalihkan aliran darah melewati penyempitan arteri koroner.',
      'Cantuman salur darah mengalihkan aliran darah melepasi bahagian arteri koronari yang sempit.'),
    outcome:tx('结合供血改善的预期和手术风险，讨论日常活动的恢复。',
      'Consider how better blood flow and surgical risks affect recovery and daily activity.',
      'Discuta a melhora do fluxo sanguíneo, os riscos e a retomada das atividades.',
      'Bahas perbaikan aliran darah, risiko operasi, dan pemulihan aktivitas sehari-hari.',
      'Bincangkan peningkatan aliran darah, risiko pembedahan dan pemulihan aktiviti harian.')
  }
  if(/置换|arth?roplast|replacement|substituição|pengganti|gantian/i.test(text) &&
    !/revision|修订|翻修|revisão|semakan|revisi|单髁|partial|hemiarthro/i.test(text)){
    const knee=/全膝|total knee|\bTKA\b|total do joelho|lutut (?:total|penuh)|(?:total|keseluruhan) lutut/i.test(text)
    const hip=/全髋|total hip|\bTHA\b|total do quadril|(?:pinggul|panggul) (?:total|penuh)|(?:total|keseluruhan) (?:pinggul|panggul)/i.test(text)
    if(knee!==hip && /机器人|机械臂|rob[oóô]/i.test(text))return {
      tech:tx('机器人辅助医生规划假体位置，并在术中按计划定位。',
        'Robotic assistance helps the surgeon plan and position the implant.',
        'A assistência robótica ajuda o cirurgião a planejar e posicionar a prótese.',
        'Bantuan robot membantu dokter bedah merencanakan dan menentukan posisi implan.',
        'Bantuan robot membantu pakar bedah merancang dan menentukan kedudukan implan.'),
      outcome:tx('可与常规置换比较疼痛缓解、活动能力和康复要求。',
        'Compare pain relief, mobility and rehabilitation with conventional replacement.',
        'Compare alívio da dor, mobilidade e reabilitação com a cirurgia convencional.',
        'Bandingkan perbaikan nyeri, mobilitas, dan rehabilitasi dengan operasi konvensional.',
        'Bandingkan kelegaan sakit, pergerakan dan pemulihan dengan pembedahan biasa.')
    }
    if(knee!==hip)return {
      tech:knee?tx('用假体替换膝关节磨损的关节面。',
        'Implants replace the damaged surfaces of the knee.',
        'A prótese substitui as superfícies danificadas do joelho.',
        'Implan menggantikan permukaan sendi lutut yang rusak.',
        'Implan menggantikan permukaan sendi lutut yang rosak.'):
        tx('替换受损的股骨头和髋臼关节面。',
          'The damaged ball and socket surfaces of the hip are replaced.',
          'São substituídas a cabeça do fêmur e a superfície do encaixe do quadril.',
          'Kepala tulang paha dan permukaan soket panggul yang rusak diganti.',
          'Kepala tulang paha dan permukaan soket pinggul yang rosak diganti.'),
      outcome:tx('结合康复安排，了解疼痛、走路和上下楼能改善多少。',
        'Discuss pain relief, walking and stairs in the context of rehabilitation.',
        'Avalie o alívio da dor e a capacidade de andar e subir escadas com a reabilitação.',
        'Bahas perbaikan nyeri, kemampuan berjalan dan naik tangga selama rehabilitasi.',
        'Bincangkan kelegaan sakit serta keupayaan berjalan dan menaiki tangga semasa pemulihan.')
    }
  }
}
