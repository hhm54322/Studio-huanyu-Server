import { oralCancer } from './serviceTopics.js'
import { dentalPartner } from '../dentalKnowledge.js'
// Curated identity, clinical scope and evidence are inseparable. Never source names from the model.
const pku = ['北京大学肿瘤医院', '北京', 'Peking University Cancer Hospital'] as const
const bt = ['北京清华长庚医院', '北京', 'Beijing Tsinghua Changgung Hospital'] as const
type Institution = readonly [string, string, string]
function profile(
  org: Institution,
  url: string,
  scope: RegExp,
  name: string,
  enName: string,
  subject: string,
  enSubject: string,
  verify: string[],
  exclude?: RegExp,
) {
  return {
    url,
    org,
    name,
    enName,
    subject,
    enSubject,
    match: (s: string) => scope.test(s) && !exclude?.test(s) && !(org === dz && oralCancer.test(s)),
    verify: [org === dz ? '鼎植口腔深圳' : org[0], name, ...verify],
    zh: org[0] + ' · ' + name + ' · ' + subject + '，出诊另核',
    en: org[2] + ' · ' + enName + ' · ' + enSubject + '. Confirm availability',
  }
}
const dentalSite = (
  slug: string,
  scope: RegExp,
  name: string,
  enName: string,
  subject: string,
  enSubject: string,
  verify: string[],
) => ({
  url: 'https://www.univadoc.com/dental/doctors/' + slug + '?lang=zh',
  match: (s: string) =>
    !oralCancer.test(s) &&
    /口腔|牙|植体|种植|正畸|齿科|dental implant|teeth|tooth|periodont|all[ -]?on|edentulous|orthodont/i.test(
      s,
    ) &&
    scope.test(s) &&
    !/不做种植|不考虑种植|no implants|without implants/i.test(s),
  name,
  verify: ['深圳·口腔', ...verify],
  zh:
    '平台牙科名录（深圳）· ' +
    name +
    ' · ' +
    subject +
    '。执业门店、出诊另核，未确认在合作机构坐诊',
  en:
    'Platform dental directory, Shenzhen · ' +
    enName +
    ' · ' +
    enSubject +
    '. Confirm clinic and availability. No partner affiliation established.',
})
const pk = 'https://www.bjcancer.org.cn/Html/Departments/Main/DoctorTeam_'
const btRoot = 'https://www.btch.edu.cn/ksdh/'
const dz = [dentalPartner.name, dentalPartner.city, 'Shenzhen Dingzhi Dental'] as const
const dzRoot = 'https://ft.shdingzhidental.com/zj-yczz/'
const noImplant = /不做种植|不考虑种植|no implants|without implants/i
export const departmental = {
  dzLuohu: profile(
    dz,
    dzRoot + '327.html',
    /种植牙|口腔种植|牙科.{0,120}(?:种植|植体)|牙齿种植|无牙颌|半口种植|全口种植|dental implants?|all[ -]?on[ -]?[46]|edentulous/i,
    '鲍立锋',
    'Bao Lifeng',
    '罗湖店，种植修复',
    'Luohu, implant restoration',
    ['鲍立锋鼎植口腔深圳羅湖旗艦店種植院長', '微創種植、全口種植及缺骨種植'],
    noImplant,
  ),
  dzFumin: profile(
    dz,
    dzRoot + '326.html',
    /牙周|种植牙|缺牙|无牙颌|穿颧|穿翼|半口种植|全口种植|牙科.{0,120}植体|dental implants?|periodont|all[ -]?on[ -]?[46]|edentulous/i,
    '刘昭',
    'Liu Zhao',
    '福民店，种植及牙周手术',
    'Fumin, implant and periodontal surgery',
    ['刘昭VIIV穿顴穿翼專利種植', '牙周手術等鼎植口腔深圳福民旗艦店種植院長'],
  ),
  dzOrtho: profile(
    dz,
    dzRoot + '329.html',
    /正畸|隐形矫治|牙齿矫正|贴面|牙齿美学|aligners?|orthodont|veneers?/i,
    '王瑛',
    'Wang Ying',
    '福民店，正畸及美学修复',
    'Fumin, orthodontics and aesthetic restoration',
    [
      '王瑛成人及兒童錯頜畸形正畸治療',
      '微創美學修復技術',
      '鼎植口腔深圳福民旗艦店正畸醫療技術院長',
    ],
  ),

  pkuMammary: profile(
    pku,
    pk + '1212.html?siteId=21212',
    /乳腺癌|乳腺肿瘤|kanker payudara|kanser payudara|câncer de mama|breast (?:cancer|tumou?r|carcinoma)/i,
    '范照青',
    'Fan Zhaoqing',
    '乳腺肿瘤诊断与外科治疗',
    'Breast tumour diagnosis and surgery',
    [
      '乳腺癌预防治疗中心',
      '范照青职称：副教授主任医师擅长：乳腺肿瘤早期诊断、外科治疗及系统性治疗',
    ],
  ),
  pkuPulmonary: profile(
    pku,
    pk + '1768.html',
    /肺癌|肺腺癌|肺鳞癌|肺恶性|lung (?:cancer|carcinoma)|NSCLC|kan[ks]er paru|câncer de pulmão/i,
    '方健',
    'Fang Jian',
    '肺癌内科评估',
    'Lung cancer medical oncology',
    ['胸部肿瘤内二科', '方健职称：主任医师擅长：肺癌的内科综合诊疗及个体化治疗'],
  ),
  pkuHepatic: profile(
    pku,
    pk + '1208.html',
    /肝癌|肝细胞癌|肝脏肿瘤|胰腺癌|肝胆胰|kan[ks]er hati|câncer de fígado|liver cancer|hepatocellular|pancreatic (?:cancer|adenocarcinoma)|\bHCC\b/i,
    '邢宝才',
    'Xing Baocai',
    '肝胆胰外科评估',
    'Hepatobiliary and pancreatic surgery',
    ['肝胆胰外一科', '邢宝才职称：教授主任医师', '肝癌、肝门胆管癌、胰腺癌的切除'],
  ),
  pkuDigestive: profile(
    pku,
    pk + '1223.html',
    /结直肠癌|直肠癌|结肠癌|胃癌|食管癌|乙状结肠.{0,4}癌|(?:colorectal|colon|rectal|gastric|stomach|[o]?esophageal) (?:cancer|adenocarcinoma)/i,
    '李燕',
    'Li Yan',
    '消化道肿瘤内科评估',
    'Gastrointestinal oncology',
    ['消化肿瘤内科', '李燕职称：主任医师擅长：主要从事胃癌﹑结直肠癌﹑食管癌'],
  ),
  pkuUrology: profile(
    pku,
    pk + '1782.html',
    /前列腺癌|膀胱癌|肾癌|(?:prostate|bladder|kidney) cancer|radical cystectomy/i,
    '杜鹏',
    'Du Peng',
    '泌尿肿瘤微创外科',
    'Urologic cancer surgery',
    ['泌尿外科', '杜鹏职称：副教授主任医师擅长：泌尿肿瘤外科微创手术', '腹腔镜前列腺癌根治'],
  ),
  pkuLymph: profile(
    pku,
    'https://www.bjcancer.org.cn/Html/Doctors/Main/Index_31157.html',
    /淋巴瘤|lymphoma|DLBCL/i,
    '谢彦',
    'Xie Yan',
    '淋巴瘤诊疗及细胞免疫治疗研究',
    'Lymphoma and cellular immunotherapy research',
    ['谢彦-北京大学肿瘤医院', '主任医师专业擅长：淋巴瘤的诊断与治疗', '细胞免疫治疗'],
  ),
  sysuNpc: profile(
    ['中山大学肿瘤防治中心', '广州', 'Sun Yat-sen University Cancer Center'],
    'https://www.sysu.edu.cn/info/2711/36302.htm',
    /鼻咽癌|kan[ks]er nasofaring|câncer de nasofaringe|nasopharyngeal (?:cancer|carcinoma)/i,
    '马骏',
    'Ma Jun',
    '鼻咽癌临床诊治和研究',
    'Nasopharyngeal cancer care and research',
    ['马骏-中山大学', '学术专长：鼻咽癌临床诊治和研究', '中山大学肿瘤防治中心常务副主任'],
  ),
  tedaCardiac: profile(
    ['天津泰达国际心血管病医院', '天津', 'TEDA International Cardiovascular Hospital'],
    'https://mstu.tju.edu.cn/info/1165/5701.htm',
    /心血管肿瘤|心脏肿瘤|心脏占位|心房黏液瘤|tumor cardíaco|tumor jantung|(?:heart|cardiac|cardiovascular) (?:tumou?r|mass|myxoma)/i,
    '苗齐',
    'Miao Qi',
    '心血管外科、心脏罕见肿瘤研究',
    'Cardiovascular surgery and rare cardiac tumour research',
    [
      '苗齐职称：主任医师所属医院：天津泰达国际心血管病医院',
      '心脏罕见肿瘤的发病机制及临床诊疗研究',
    ],
  ),
  btNeuro: profile(
    bt,
    btRoot + 'wkb/sjwk/ysjs_sjwk/87848.htm',
    /脑动脉瘤|颅内动脉瘤|脑出血|脑梗|脑血管|intracranial aneurysm|cerebral aneurysm|cerebrovascular|stroke/i,
    '任远',
    'Ren Yuan',
    '脑血管病介入与微创外科',
    'Cerebrovascular interventions',
    ['姓名：任远职务：主治医师', '常见脑血管病的神经介入治疗', '颅内动脉瘤'],
  ),
  btHeartClinic: profile(
    bt,
    btRoot + 'xxgzx/xznk/ysjs_xznk/b5abd47b52f74514afa7cb1b754e8f16.htm',
    /心绞痛|冠心病|coronary artery disease|jantung koroner|jantung koronari|doença coronariana|\bangina\b/i,
    '田颖',
    'Tian Ying',
    '心血管内科，冠心病与心绞痛',
    'Cardiology and angina',
    ['姓名：田颖职务：主任医师', '擅长高血压高脂血症冠心病心绞痛'],
  ),
  btCardiac: profile(
    bt,
    btRoot + 'xxgzx/ystdxxg/2c578bedb8804cf4b15d2dc136eddc82.htm',
    /冠心病|冠脉|心脏瓣膜|瓣膜病|冠状动脉|搭桥|coronary|heart valve|valvular disease|CABG/i,
    '董念国',
    'Dong Nianguo',
    '心血管中心，冠心病与心脏瓣膜外科',
    'Coronary and heart valve surgery',
    ['姓名：董念国职务：主任医师', '心脏瓣膜疾病及微创手术、冠心病及微创杂交手术'],
  ),
  ttNeuro: profile(
    ['首都医科大学附属北京天坛医院', '北京', 'Beijing Tiantan Hospital'],
    'https://www.ccmu.edu.cn/jyjx/rczy/gjjrc/27cab0559dfd4131b0dba99115348112.htm',
    /脑肿瘤|胶质瘤|颅内肿瘤|脑膜瘤|brain tumou?r|glioma|glioblastoma|meningioma/i,
    '张伟',
    'Zhang Wei',
    '神经肿瘤外科',
    'Neurosurgical oncology',
    ['张伟，首都医科大学附属北京天坛医院主任医师', '神经肿瘤外科', '脑胶质瘤'],
    /动脉瘤|脑出血|脑梗|aneurysm|stroke/i,
  ),
  btThyroidSurgery: profile(
    bt,
    btRoot + 'wkb/pwk/ysjs_pwk/27225.htm',
    /甲状腺(?:乳头状|滤泡|髓样|未分化)?(?:癌|肿瘤|恶性)|thyroid (?:cancer|carcinoma|tumou?r)|(?:papillary|medullary) thyroid/i,
    '刘安阳','Liu Anyang','甲状腺肿瘤外科','Thyroid cancer surgery',
    ['姓名：刘安阳','甲状腺癌开放手术'],
  ),
  btBreastSurgery: profile(
    bt,
    btRoot + 'wkb/pwk/ysjs_pwk/ee9b2a37fb1f484b9aaacc10771956ec.htm',
    /乳腺(?:癌|肿瘤|浸润|结节)|乳房肿瘤|保乳|乳癌|breast (?:cancer|mass|surgery|carcinoma|tumou?r)|mastectomy|lumpectomy/i,
    '李宗翰','Li Zonghan','乳腺外科','Breast surgery',
    ['姓名：李宗翰','乳腺癌的外科手术及综合治疗'],
  ),
  btPancreasSurgery: profile(
    bt,
    btRoot + 'wkb/gdywk/ysjs_gdwk/38980.htm',
    /胰腺(?:癌|肿瘤|导管|肿块)|胰头(?:癌|肿块|肿瘤)|胰十二指肠切除|pancreatic (?:cancer|mass|carcinoma|adenocarcinoma|tumou?r)|pancreaticoduodenectomy|whipple/i,
    '王学栋','Wang Xuedong','肝胆胰外科','Hepatopancreatobiliary surgery',
    ['姓名：王学栋','胰腺癌的精准根治性切除术'],
  ),
  btRheumatology: profile(
    bt,
    btRoot + 'nkb/hxzlk/ysjs_hxzlk/85140.htm',
    /类风湿性?关节炎|rheumatoid arthritis/i,
    '张倩茹','Zhang Qianru','风湿免疫科','Rheumatology',
    ['风湿免疫科','擅长类风湿关节炎'],
    /置换|replacement|arthroplasty/i,
  ),
  btEndo: profile(
    bt,
    btRoot + 'nkb/nfmdxk/ysjs_nfmdxk/21549.htm',
    /内分泌|代谢科|糖尿病|甲状腺|diabetes|diabetic|endocrin|thyroid/i,
    '赵文惠',
    'Zhao Wenhui',
    '内分泌与代谢科，糖尿病及甲状腺疾病',
    'Endocrinology, diabetes and thyroid disorders',
    ['姓名：赵文惠职务：主任医师', '擅长糖尿病，甲状腺疾病'],
  ),
  btHealth: profile(
    bt,
    btRoot + 'xqkyjkyxb/jkglk/ysjs_jkglk/index.htm',
    /体检|高危人群肿瘤早筛|健康管理|health screen|pemeriksaan (?:kesihatan|kesehatan)|check[ -]?up/i,
    '丁磊',
    'Ding Lei',
    '健康管理中心',
    'Health management centre',
    ['健康管理中心', '丁磊科主任，副主任医师'],
  ),
  btHeme: profile(
    bt,
    'https://www.btch.edu.cn/jxky/yjxkdtr/xkdtrlb/dtrnkb/76364.htm',
    /慢性粒细胞白血病|骨髓瘤|\bCML\b|chronic myeloid leuka?emia|myeloma/i,
    '李利红',
    'Li Lihong',
    '血液内科',
    'Haematology',
    ['姓名：李利红专业：血液内科职称：主任医师', '多发性骨髓瘤基础与临床', '慢性粒细胞白血病'],
  ),
  btGeneral: profile(
    bt,
    btRoot + 'xqkyjkyxb/qkyxk/qkysjs/851ebe5bf33d427983af01ce50a4a16f.htm',
    /综合医学评估|诊断未明|原因不明|不明原因|general assessment|undiagnosed|unknown cause|unexplained|tanpa sebab|sem causa definida/i,
    '王志翊',
    'Wang Zhiyi',
    '全科医学科，不明原因症状初评',
    'General medicine for unexplained symptoms',
    ['姓名：王志翊', '兼全科医学科主任', '不明原因症状诊治'],
  ),
}
export const dentalDirectory = {
  hyChe: dentalSite(
    'che-yinglin',
    /种植|缺牙|植体|dental implant|all[ -]?on|edentulous|missing teeth/i,
    '车英林',
    'Che Yinglin',
    '单颗、多颗及半口种植修复',
    'Single and full arch restoration',
    ['专业领域种植修复（单颗/多颗缺失的种植与上部修复）', '全口/半口无牙颌种植（All-on-4/6）'],
  ),
  hyZheng: dentalSite(
    'zheng-rui',
    /正畸|矫正|orthodont|aligner|all[ -]?on[ -]?4/i,
    '郑锐',
    'Zheng Rui',
    '数字化种植、隐形正畸认证',
    'Guided implants and aligner certification',
    ['Invisalign隐适美中国认证医生', '无牙颌All-on-4种植'],
  ),
  hyHuang: dentalSite(
    'huang-jianrong',
    /牙周|松动牙|periodont/i,
    '黄建荣',
    'Huang Jianrong',
    '牙周与松动牙保存',
    'Periodontal care',
    ['牙周病系统性治疗', '松动牙保存性治疗'],
  ),
  hyWan: dentalSite(
    'wan-qiancheng',
    /穿颧|穿翼|上颌窦|zygomatic|pterygoid|sinus lift/i,
    '万前程',
    'Wan Qiancheng',
    '穿颧穿翼及上颌窦提升',
    'Zygomatic, pterygoid and sinus lift techniques',
    ['穿颧骨/穿翼板高难种植', '上颌窦提升'],
  ),
  hyLi: dentalSite(
    'li-teng',
    /骨增量|骨量不足|缺骨|bone (?:loss|graft)|GBR/i,
    '李腾',
    'Li Teng',
    '骨增量与数字化种植',
    'Bone augmentation and digital implants',
    ['专业领域数字化种植技术复杂骨增量种植技术'],
  ),
  hyJiang: dentalSite(
    'jiang-gang',
    /前牙|美学种植|数字化导板|guided implant|anterior implant/i,
    '蒋刚',
    'Jiang Gang',
    '前牙种植美学修复',
    'Anterior implant restoration',
    ['数字化导板种植All-on-4/All-on-6种植前牙种植美学修复'],
  ),
}
