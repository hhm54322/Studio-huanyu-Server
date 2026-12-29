import { projects } from './projects.js'
// Reviewed examples are a separate evidence class from the hospital's quote.
// An individual listing is not a payable bill. Use these records for verification only.
export const sources = {
  axicabtagene: {
    url:projects.whAxi.url, date:projects.whAxi.date, unit:'dose', cny:1200000,
    verify:/2025-08-21.*120万元／针的复星凯特阿基仑赛注射液/s,
  },
  relmacabtagene: {
    url:projects.shRelma.url, date:projects.shRelma.date, unit:'vial', cny:1290000,
    verify:/时间：2026-11-17.*瑞基奥仑赛注射液（CAR-T）.*进医保前，其定价为129万元\/支/s,
  },
  product: {
    url:'https://www.hunan.gov.cn/hnszf/hnyw/zwdt/202607/t20260729_34035687.html',
    date:'2026-07-29', unit:'dose', cny:999000, relma:1290000,
    verify:/纳基奥仑赛注射液.{0,60}瑞基奥仑赛注射液.{0,60}定价分别为99\.9万元\/针、129万元\/针/,
  },
  indication: {
    url:'https://www.nhsa.gov.cn/attach/Ypsn2026/YPSW202600459/YPSW202600459%28ppt%29.pdf',
    pages:[1,2,3,4,5,6], verify:/纳基奥仑赛.{0,800}成人.{0,40}(?:B-ALL|B细胞急性淋巴细胞白血病)/i,
  },
  visit: {
    url:'https://www.gamyy.cn/gzb/convenience/medical_guide/96279.html',
    unit:'visit', cny:[300,1600],
    verify:/国际医疗部门诊诊查费从300元\/次至1600元\/次/,
  },
  shanghaiProton: {
    url:'https://www.shanghai.gov.cn/cmsres/9f/9fe53154f12b48e6af2e21011a4d85b6/88dfc070e86bdef0778f1ca3ac98abc8.pdf',
    date:'2026-04-20',pages:[9],amount:40000,next:15000,cap:170000,
    verify:/013401030050000外照射治疗（质子放疗）.{0,220}次400004000040000每增加一次加收15000元，同一适应症每疗程最高不超过170000元/,
  },
  externalBeam: {
    url:'https://www.cancerresearchuk.org/about-cancer/nasopharyngeal-cancer/treatment/radiotherapy/external',
    weeks:[5,7], perWeek:5,
    verify:/nasopharyngealcancer.*onceaday,fromMondaytoFriday.*between5and7weeks/is,
  },
  eye: {
    url:'https://www.jining.gov.cn/art/2026/4/9/art_85456_2875014.html',
    date:'2026-04-09', pressure:12,slit:12,fundus:10,refraction:10,oct:180,
    verify:/梁山县人民医院.*310300007验光.{0,40}项10(?=310).*310300027眼压检查.{0,65}次12(?=310).*310300048裂隙灯检查次12(?=310).*310300056眼底检查.{0,35}次10(?=310).*310300064光学相干断层成相\(OCT\).{0,40}单侧180(?=310)/s,
  },
}
export const bAll = /(?:\bB(?:-cell )?[\s‑–-]?ALL\b|LLA[- ]B\b|(?:LLA|ALL) sel B|B(?:细胞|系)急性淋巴(?:细胞)?白血病|急性B淋巴细胞白血病|B[- ]cell acute lymphoblastic leuk[ae]+mia|leucemia (?:linfoblástica|linfoide) aguda (?:de células )?B\b|leukemia limfoblastik akut (?:sel )?B\b)/i
export const productItem = /细胞(?:制剂|产品|药品)|CAR[\s‑-]?T制剂|纳基奥仑赛|(?:cell |CAR[\s‑-]?T )?(?:drug |cell )?product\b|produto (?:de células|celular|CAR)|produk (?:sel|CAR)|inaticabtagene/i
