// Reviewed billing units. Public service schedules, procurement examples and
// clinical pathways have different denominators. Keep them distinct on disk
// and in the model context. Nothing here is an institution's quotation.
export const pathways = {
  pumchSlides: {
    url:'https://www.pumch.cn/detail/12703.html', date:'2020-03-01', caseFee:800,
    verify:/外院病理会诊流程及注意事项.*2020\.03\.01.*特需会诊:800元\/例\(不限制切片数量\).*特需会诊费用为自费.*免疫组化染色等工作,则另行收费/s,
  },
  jining: {
    url:'https://www.jining.gov.cn/jcms/jcms_files/jcms1/web1/site/attach/0/50345bd64fbf411c85e588752a827ffb.pdf', pages:[29,30,31,32,65], date:'2026-04-09',
    acuity:2, pressurePerEye:10, fundusPerEye:32, slit:13, manifest:18,
    collection:1980, extra:198, baseMl:2000, stepMl:1000,
    verify:/三级医院价格\(元\).*012403000010000视力检查费\(普通\).{1,155}次2220%.*012403000040000显然验光费.{1,125}次181614100%.*012403000050000眼压检查费.{1,130}单侧1098.*012403000210000眼底镜检查费.{1,130}单侧3229250%.*012403000310000裂隙灯检查费.{1,130}次1311100%.*013108000020000血细胞单采费.{1,165}次1980176015401.{1,14}≤2000ml,每增加1000ml.{1,24}198、176、154元/s,
  },
  yantai: {
    url:'https://www.yantai.gov.cn/cms_files/complat3/49/attach/202512/d71b2a12fbda453781847e539755fc9b.pdf', date:'2024', pages:[1,5,7,8,10,11,12,16,17,19,25,26,28,39,61,71,74,76,77,78,85,86,87,97,98,99,100,106,112,116,147,155,165,174,194,200,216],
    mdt:300, stain:110, fish:1080, fishPanel:2380, superficialNode:380,
    consultation:6, oralCare:18, mri:[450,480], cbc:17, pathogen:74, slide:80, phaco:3000,
    verify:/烟台市公立医疗机构.*2024版.*营养咨询.*普通门诊诊察费.{1,60}次654.*111000005多学科会诊.{1,160}次300270-以三个学科为基础.*一般专项护理包括口腔护理.{1,45}次181614.*1\.5T磁共振平扫每部位450210200001c3\.0T及以上磁共振平扫每部位480.*250101015c五分类项17.*250403065各类病原体DNA测定.{1,35}项74每类病原体测定计费一次.*270500002免疫组织化学染色诊断每标本,每种染色110.*270700001原位杂交技术项212荧光原位杂交\(FISH\)每项1080元,三项以上\(含三项\)每次2380元.*270800008普通病理会诊次80.*330406010白内障超声乳化摘除术\+人工晶体植入术人工晶体、粘弹剂、乳化专用刀次300027002400.*330900002体表淋巴结摘除术含活检每个部位380340305/s,
  },
  gongqing: {
    url:'https://www.gongqing.gov.cn/wsjkwyh/fdzdgknr_187293/ggqsydwxx/wsjk/202604/t20260429_7230828.html',
    date:'2026-04-29', xray:32, plainCT:168,
    verify:/012301010010000X线摄影成像部位\/体位部位\/体位32\.00.*012301020010000计算机体层成像\(CT\)平扫部位部位168\.00/s,
  },
  hangzhou: {
    url:'https://z.hangzhou.com.cn/2020/hzrmzfgb/content/content_9277711.html',
    date:'2026-06-25', fixation:1081,
    verify:/自2026年6月25日起执行.*三级二级及以下基层.*013315000620000内固定装置取出费通过手术取出内固定装置.{1,130}次1081919919门诊按20%计价甲/s,
  },
  pkuph: {
    url:'https://english.pkuph.cn/care/overview_g7yU_57.html',
    checkedAt:'2026-12-29', expert:[1000,4000] as [number,number],
    verify:/Expertconsultation:1,000–4,000RMBpervisit\./,
  },
  recordsTranslation: {
    url:'https://www.medtranslation.org/'+encodeURIComponent('病历翻译价格'),
    checkedAt:'2026-12-29', enZh:220, zhEn:470,
    verify:/中文译为英文,470元\/千中文字.*英文病历翻译为中文是220元\/千中文字/s,
  },
  interpreting: {
    url:'https://www.artlangs.cn/newsDetail/translation-newsdetail/29324.html',
    date:'2025-07-28', escort:[1600,1800] as [number,number],
    verify:/口译类:医疗陪同口译1600-1800元\/人\/天/,
  },
  // Exclusion evidence, never a tariff. The clinic explicitly prices the
  // two arch scopes separately from its single-tooth starting amount.
  dingzhiScope: {
    url:'https://www.shdingzhidental.com/dzzx/550.html',date:'2026-04-02',
    verify:/上海鼎植口腔.*发布时间:2026-04-02.*方案四:疑难复杂型\(需要穿颧穿翼技术\)种植体:专用穿颧\/穿翼种植体牙冠:根据情况定制总价:单颗30000元起,半口\/全口另议.*以上价格不含植骨费用/s,
  },
  cqDental: {
    url:'https://ylbzj.cq.gov.cn/ztzl/ylfwjgxmlxzn/ylfwjgxmlxzn/202606/t20260608_15735679.html',
    date:'2023-05-05',
    verify:/植骨手术费与骨粉、骨膜价格分开计价.*本通知自2023年5月5日起施行.*口腔内复杂植骨包括上颌窦外提升植骨/s,
  },
  quzhou: {
    url:'https://www.qzhospital.com/yyhc.aspx?page=87', checkedAt:'2026-12-29',
    verify:/医用耗材--衢州市人民医院.*骨小梁髋臼垫块/s,
  },
  beijingPlan: {
    url:'https://www.beijing.gov.cn/zhengce/zhengcefagui/202606/W020260625406676685807.pdf',
    date:'2026-07-11',pages:[102,103],simulation:1900,planning:1500,modulation:1500,
    verify:/LAFZ0001放疗模拟定位.{1,125}模具设计与制作.{1,150}次1900.*LAAZ0001放疗计划制定.{1,195}次1500.*LAAZ0001JSX01放疗计划制定-调强计划制定\(加收\)次1500/s,
  },
  hipSystem: {
    url:'https://ylbzj.cq.gov.cn/zwgk_535/gstz/202411/t20241125_13830709_wap.html', date:'2024-11-25', metal:5896, ceramic:7008, ceramicPair:7927,
    verify:/人工关节集中带量采购协议期满接续采购.*按中选价格向患者收费.*合金-聚乙烯类髋关节产品系统A1天津正天医疗器械有限公司天津正天医疗器械有限公司5896.*陶瓷-聚乙烯类髋关节产品系统A1天津正天医疗器械有限公司天津正天医疗器械有限公司7008.*陶瓷-陶瓷类髋关节产品系统A2天津正天医疗器械有限公司天津正天医疗器械有限公司7927/s,
  },
  lens: {
    url:'https://ylbzj.cq.gov.cn/zwgk_535/gstz/202406/t20240613_13290267.html',date:'2024-06-13', standard:790,
    verify:/按中选价格向患者收费.*非球面-单焦点-非散光\(非预装\)A无锡蕾明视康科技有限公司无锡蕾明视康科技有限公司7901人工晶体/s,
  },
  gastric: {
    url:'https://wjw.hubei.gov.cn/bmdt/ztzl/323gjxd/hybz/202206/P020260312618203220917.pdf',
    date:'2022',pages:[276,277,278,279,280,281], resection:[30000,50000], cycle:[2000,15000],
    verify:/胃癌术前化疗临床路径.*参考费用标准:每周期2000-15000元.*胃癌辅助化疗临床路径.*参考费用标准:2000-15000元.*胃癌根治手术临床路径.*参考费用标准:3-5万元.*胃癌根治术临床路径表单/s,
  },
}

export function matchesSchedule(source: { verify:RegExp }, doc:string) {
  return source.verify.test(doc.replace(/<[^>]*>/g,'').normalize('NFKC').replace(/[\s\u0001]/g,''))
}
