// Reviewed first observations for an empty private store. Keys describe
// price units, not symptoms or sample reports. Each checksum covers the
// complete row including notes, channel, codes and exclusions, except the
// amount itself. A price change can therefore be confirmed independently.
export const orderTables = {
  orderVisit: {
    layout:"bjService",term:"门诊诊查费",checkedAt:"2027-01-01T19:34:49.901Z",
    digest:"240b09a411adafaf7f0ad0069ab45de6d8497a54b26f42c44a5a214db8796382",items:{
      visit:["门诊诊查费(普通门诊)","","次","AAAA0005YB3","b779db066f2fd2e0540dcfbb76df7d0fac1680dc87654488f90a942393487bc8",50.0],
      associate:["门诊诊查费(普通门诊)-副主任医师(加收)","","次","AAAA0005JSX01YB3","e0f69c71dede00cf4dcca8e237e1817aedaf4c2c5eaaa495f2080c90f38ff305",10.0],
    },
  },
  orderTeamvisit: {
    layout:"bjService",term:"多学科",checkedAt:"2027-01-01T19:33:59.926Z",
    digest:"e65206ce05f43dc551c3afbdb75a5ea5d03ea401eab409f3402c78682b505d6d",items:{
      teamVisit:["多学科诊疗费(主任医师)","","次","AAAA0013","0deec691fb326910d81f7cedd74ea8b75b50c535bbdcc1104ce26d51a6eb7aa2",96.0],
    },
  },
  orderDiagnosis: {
    layout:"bjService",term:"病理诊断费",checkedAt:"2027-01-01T19:35:03.061Z",
    digest:"ac8c29b62c71dd2eadb777f23e8894b51cdd52beca055f4bf753ebc8ed1d486b",items:{
      diagnosis:["病理诊断费","","次","BADC0001","acfbe519c3e9f41f458e436e8e5bdd8d4fc3466a7c4b7007fe275d2f98e1f4dd",150.0],
      slides:["病理诊断费(院外会诊)","","次","BADC0001","c866bb5e19db7404bd60ce636e39926087c0a85b23494bd8bcfa78e5e3746a4d",300.0],
    },
  },
  orderIhc: {
    layout:"bjService",term:"免疫组织化学",checkedAt:"2027-01-01T19:33:55.755Z",
    digest:"f950439087d6d8c12c84ee476790291459a2884c7fc68ac6dcb9f2b696c4f2a2",items:{
      ihc:["病理样本免疫组织化学染色检查费(常规)","","每切片","BEBA0002","0ea79236e827109e7f0fb52c0fd49a3e07e954a955a80ab2c1d5c53dff0580af",150.0],
    },
  },
  orderEcg: {
    layout:"bjService",term:"常规心电图",checkedAt:"2027-01-01T19:45:30.308Z",
    digest:"e07d5c06d72144c2b022a1475398c7130321d8faf83a882861b6ca90ba605fad",items:{
      ecg:["常规心电图检查费","","次","FKA10002","a2694b8211143370bf633715ab8168a05648a31f4ca5de0d28bdb32729f35632",35.0],
    },
  },
  orderSpirometry: {
    layout:"bjService",term:"肺通气功能",checkedAt:"2027-01-01T19:45:32.347Z",
    digest:"c566422b99833e46e804f1cdb875f4fdb4ccac69f38e9fc2670b42f4588d6720",items:{
      spirometry:["肺通气功能检查费","","次","FJB00002","03c4a0bd643f06a54ec61c377dd71e9de7893d97683a390ff872b79124243f4c",224.0],
    },
  },
  orderCbc: {
    layout:"bjService",term:"血细胞",checkedAt:"2027-01-01T19:33:58.373Z",
    digest:"b8c0faab1a0cb46383fc6ce0ace7ab04ebd226ca7515d3744f7dd1ee3767cf05",items:{
      cbc:["全血细胞计数+5分类检测","","次","CAAB1000","192a246719b5ea04a3a4d20b3e9c23978267c7e5c88daf08e70f19d3a3a3f4aa",20.0],
    },
  },
  orderAlt: {
    layout:"bjService",term:"丙氨酸氨基",checkedAt:"2027-01-01T19:39:42.515Z",
    digest:"e6fa0ee6654984612c17a53530f1303a53092151447f3e8ee6ce4652d92afc0c",items:{
      alt:["丙氨酸氨基转移酶(ALT)测定","","项","CECA1000","a359b388ddad0e995473391e3cba92c8366dbaf98defe9757b76999d7a57fa06",4.5],
    },
  },
  orderCreatinine: {
    layout:"bjService",term:"肌酐",checkedAt:"2027-01-01T19:39:43.506Z",
    digest:"ed9e0d67be1871bec67cb55b91ee657d6061b579202e34d6a7ca224149be89ec",items:{
      creatinine:["肌酐(Cr)测定","","项","CEEB8000","b0fdcbe97bb7bb78d38dfb0e609437d7124521e54c09d35f40d7ae2c0ca5bf3f",7.0],
    },
  },
  orderMrenhanced: {
    layout:"bjService",term:"磁共振",checkedAt:"2027-01-01T19:33:53.473Z",
    digest:"ca720dbbdfe83a648ad585896c399fd6f98ebb20e0088541d3687926a1537f0b",items:{
      mrEnhanced:["磁共振(MR)增强","","部位","ECBBB002","1e2db627c34527706924b0343e1fba897019cd356a3377081f8fa39e63e882e0",555.0],
    },
  },
  orderCtenhanced: {
    layout:"bjService",term:"计算机体层",checkedAt:"2027-01-01T19:34:48.432Z",
    digest:"f23f1cd2a8f0ee19f2fa25a121083d914dca74994edb9ad63258a7c2bc6bd0c1",items:{
      ctEnhanced:["计算机体层成像(CT)增强","","部位","EBBBN002","c562bb81264615d55ca9bb493553a0bcaf6d9d5153b49c041bbc43ca2add6c06",203.0],
      ct:["计算机体层成像(CT)平扫","","部位","EBABN002","ac609d348609946dc0f2b367223faebee25a440a66e2251af502439725061e45",133.0],
    },
  },
  orderMragent: {
    layout:"bjDrug",term:"钆特酸",checkedAt:"2027-01-01T19:35:05.509Z",
    digest:"dcb54c523793ba75ccc9e93fe7c7a9c11bab87d0b62e20305437d0f3b53b4d27",items:{
      mrAgent:["钆特酸葡胺注射液","15ml:5.654g/瓶(佳迪显)","瓶","XV08CAG004B002020101445","00f338ed41f88b6e18a7d151163f2c19f636c1f77ebafdae4e1fe09abdb5b525",26.88],
    },
  },
  orderCtagent: {
    layout:"bjDrug",term:"碘海醇注射液",checkedAt:"2027-01-01T19:35:07.763Z",
    digest:"16398690c96cc8b9f968f26288df43681d498d36c38f5ceebe7d397ffa54c4e8",items:{
      ctAgent:["碘海醇注射液","17.5g:50ml/瓶(欧乃派克)","瓶","XV08ABD107B002090100839","372e5006aee250d48afcfd44183fb2cf0f458d4e630ab751904580cb67f0e880",47.75],
    },
  },
  orderEbv: {
    layout:"bjService",term:"EB病毒",checkedAt:"2027-01-01T19:33:56.738Z",
    digest:"af50a47f84953b5d300e022d46b7c6092e2d4604a1ae3a77c95bd98664f71ace",items:{
      ebv:["EB病毒脱氧核糖核酸扩增定量检测","","次","CLBH8000","874934ed3745428a8a86961bdc54e665d5559a7d3f7932edf52874e139613d28",120.0],
    },
  },
  orderSimulation: {
    layout:"bjService",term:"放疗模拟定位",checkedAt:"2027-01-01T19:33:45.413Z",
    digest:"c79e8975db925db0d86025eb6ddebc8d0846c0477bcc143c4026018d63b542dc",items:{
      simulation:["放疗模拟定位","","次","LAFZ0001","da9e1e8084d64e6719d23fa20f15daefd319b8a4894205e24041fafaa58f07ac",1900.0],
    },
  },
  orderPlan: {
    layout:"bjService",term:"放疗计划",checkedAt:"2027-01-01T19:33:46.217Z",
    digest:"3b04bfd47c94d048eb03308d3873fc01349c1f5a76170c042094dfe06539d130",items:{
      plan:["放疗计划制定","","次","LAAZ0001","d0ce8dc8b227c461ccfb393aaa4d99650d7bd73d6952cb668b1603ea967da7a7",1500.0],
      verification:["放疗计划验证","","次","LABZ0001","ddfffc134a7bb81b034cb5065b3c07b9324c529a615fe2e71228a4069395cfe8",1340.0],
      modulation:["放疗计划制定-调强计划制定(加收)","","次","LAAZ0001JSX01","c750d91df6aae9b553dd777848b7ab72576c750bfb8e4d7ab45513452cd6942d",1500.0],
    },
  },
  orderImrt: {
    layout:"bjService",term:"光子线-调强",checkedAt:"2027-01-01T19:33:46.987Z",
    digest:"3b883b455d5cdb7f114962f131acef823c62fd43f4745463f6814378b1232bff",items:{
      imrt:["外照射治疗(光子线-调强)","","次","LADZ0003","479b7ff1afb10ad4f2dfc3e681c473de024d628e8bb4d6b1b49f2423bbc1a84d",1900.0],
      imrtLimit:["外照射治疗(光子线-调强)(最高限价)","","次","LADZ0003","c1f5d7efb745c10c04039ca3c1cc5cbc0c0f123171ae8ecaf6adcbacf6a22afc",45600.0],
    },
  },
  orderOrdinarybeam: {
    layout:"bjService",term:"外照射治疗",checkedAt:"2027-01-01T19:33:16.054Z",
    digest:"3c789fb3f1244c7fb0b3317290b6eee536a52209d655169f0e88b82fc631a233",items:{
      ordinaryBeam:["外照射治疗(普通)","","次","LADZ0001","bd871a014804b633f6e2f1ff6417a2e14920b9023caae5593ff703683147a4d8",480.0],
    },
  },
  orderInfusion: {
    layout:"bjService",term:"静脉输液",checkedAt:"2027-01-01T19:33:48.766Z",
    digest:"4605ec45d4047388a7154f3c231bdc14c170505be91c30aa970fbdbc4984062f",items:{
      infusion:["注射费(静脉输液)","","次","AAAB0007","6bda70f540950bcbfd048b045a112579acae0e692e590a0bff9b2d2033bd4eda",8.0],
    },
  },
  orderPreparation: {
    layout:"bjService",term:"药品集中",checkedAt:"2027-01-01T19:34:58.173Z",
    digest:"09dc343bd13cb1cf4d85290a7219b5364da3ab1396fc7d1f2139395ea6af62f5",items:{
      preparation:["药品集中配置费(危害药品)","","组","ADAA0003","e3fc269fed52ccec801f2500017c7105220115342b49348534ec1124d4490805",28.0],
    },
  },
  orderOsimertinib: {
    layout:"bjDrug",term:"奥希替尼",checkedAt:"2027-01-01T19:33:15.933Z",
    digest:"7018497a9792e754ebadbe84174c52cfe25dbf7429357f26b87d8b0ff5df3fd3",items:{
      osimertinib:["甲磺酸奥希替尼片","80mg*30片/盒","盒(30)","XL01EBA298A001020201359","3a176290600a1b013d974ecb2af6091f3bc956069c800c51a58142bb00800c04",4966.2],
    },
  },
  orderPembrolizumab: {
    layout:"bjDrug",term:"帕博利珠",checkedAt:"2027-01-01T19:33:16.052Z",
    digest:"bc604f90c6b20bde41f30eb9e08d2dcb97594ef7d68b7821c1762c8f864df8d9",items:{
      pembrolizumab:["帕博利珠单抗注射液","100mg:4ml/支@","支","XL01FFP134B002010182352","3dc96c2975d38c7db85255000f38db43895547696e5138abf4acdb3b6e8cd578",17918.0],
    },
  },
  orderCisplatin: {
    layout:"bjDrug",term:"顺铂",checkedAt:"2027-01-01T19:33:15.908Z",
    digest:"9a403322adfd0f23164cc3e2382e26bb4a79c49f9675bf4db784ce4883bb630c",items:{
      cisplatin:["注射用顺铂","10mg/支","支","XL01XAS166B014010104021","9b688b35346f7edbe1b7dd3fb23bebbffdc588f48a850cd95beeb0cd1991caa0",7.75],
    },
  },
  orderPaclitaxel: {
    layout:"bjDrug",term:"紫杉醇注射液",checkedAt:"2027-01-01T19:33:41.923Z",
    digest:"5a3917d0aac0f06e442727d76bb7b9527691ddae00c29235c130339f32cd074b",items:{
      paclitaxel:["紫杉醇注射液","5ml:30mg/瓶","瓶","XL01CDZ046B002010102317","c3a95d31ada6dace94fbc61e358bc1701d79fde896589dad4a181941137a45da",34.89],
    },
  },
  orderCarboplatin: {
    layout:"bjDrug",term:"卡铂",checkedAt:"2027-01-01T19:33:41.365Z",
    digest:"632a0de7192c99e9bb74ce333f0cca2fd90d0c222e34aa14a92517a81c327b0f",items:{
      carboplatin:["卡铂注射液","100mg*10ml/支","支","XL01XAK014B002010204021","da7854cc091f0aa2761dcf3a599d371081e31471475701289c1ad1c193097725",55.88],
    },
  },
  orderDoxorubicin: {
    layout:"bjDrug",term:"多柔比星",checkedAt:"2027-01-01T19:33:43.316Z",
    digest:"887c9c258a749e8dd80922d27296cc3efa4cda2eb569a21518c31aa3530906fa",items:{
      doxorubicin:["注射用盐酸多柔比星","10MG/支","支","XL01DBD174B014010100549","93dce98486fc92a126f050df503a4b15bb0b8e815d80e526c23248afa1c3ed8f",22.92],
    },
  },
  orderCyclophosphamide: {
    layout:"bjDrug",term:"环磷酰胺",checkedAt:"2027-01-01T19:33:44.145Z",
    digest:"b5fdcd96e1d65829b084c3706f23c49fcac4c08e68f90ac5ce0d95332535d7ee",items:{
      cyclophosphamide:["注射用环磷酰胺","0.2g/支","支","XL01AAH040B001010278259","82d68bba4aadc99b345e04dfa420f1096daf584d61f5b3f0f73edff3c4ef576b",24.15],
    },
  },
  orderDocetaxel: {
    layout:"bjDrug",term:"多西他赛注射液",checkedAt:"2027-01-01T19:35:09.172Z",
    digest:"3b7c8d08620eb8b3b452cfe766a5c0e50e10eae420ebec2b71591f9993aa28c9",items:{
      docetaxel:["多西他赛注射液","(1ml:20mg)/瓶","瓶","XL01CDD194B002050104021","e9ef9a93c2f68cc413841214fbab01cfe199c3f365052a910bd9aba316feac56",26.79],
    },
  },
  orderAntiemetic: {
    layout:"bjDrug",term:"福沙匹坦",checkedAt:"2027-01-01T19:45:17.997Z",
    digest:"ecb4ab902bf9e63ae902f514ade2f6de95e3b1c73d3283cedc2ffca148f0f836",items:{
      antiemetic:["注射用福沙匹坦双葡甲胺","0.15g/瓶","瓶","XA04ADF719B001010204021","6127e24bed87ef27c9a2f249a306540db11b62ad4765e4a7e32f352567526adb",8.98],
    },
  },
  orderMastectomy: {
    layout:"bjService",term:"乳腺",checkedAt:"2027-01-01T19:39:12.169Z",
    digest:"2e42721dc84fa2c9c75a354382b1d6445a22315f98e0eca3b9efdf590212cf26",items:{
      mastectomy:["乳腺全切除费","","单侧","HYA73315","cd11f5086be6502bae63fe00a1cde6d7caa8e186044c41c5e6be954bcbc0aa84",2180.0],
    },
  },
  orderAxillary: {
    layout:"bjService",term:"淋巴结清扫",checkedAt:"2027-01-01T19:34:02.451Z",
    digest:"76062a61f99b04905d2ed149308930e446c2b47f9ba0d72895de7299c6b8284c",items:{
      axillary:["淋巴结清扫费(腋窝)","","单侧","HNN6U301","00dee1ad9671c1ed982cf2a66044009a7f35bf93e639118cbe2197ad6a757970",1375.0],
    },
  },
  orderSentinel: {
    layout:"bjService",term:"前哨",checkedAt:"2027-01-01T19:34:56.519Z",
    digest:"228151e81c9bac5c66e96429bea9b945565976e2d4b0180b95f045d96b808cbe",items:{
      sentinel:["前哨淋巴结切除","","次","HNN6U301","c69919f103ad586a188bb84a0cd1d81497a595a8b64530be842842c2a6ef9ce1",920.0],
    },
  },
  orderLobectomy: {
    layout:"bjService",term:"肺叶切除",checkedAt:"2027-01-01T19:33:51.834Z",
    digest:"9bfa3f87e0321a364da624421b69b77bf4fef8da4879c019ac98e6ea33ae001d",items:{
      lobectomy:["肺叶切除费(常规)","","单侧","HJB00011","db9ca13249179f2fa6b08ec0023891c547600a9bd9fdb1f9d5363be44c70e978",7200.0],
    },
  },
  orderChestnodes: {
    layout:"bjService",term:"胸腔淋巴",checkedAt:"2027-01-01T19:39:51.793Z",
    digest:"27951e11505728aba7cd23bd11720907af5b0c2ecdcdbda529c930763d4fbf2f",items:{
      chestNodes:["胸腔淋巴清扫费","","次","HJB00036","b5d740ad5d09b64686a8a65276b5e4a259e51547e5495a7c728444ac6dff0d7a",3300.0],
    },
  },
  orderStapler: {
    layout:"bjMaterial",term:"腔镜直线型切割吻合器",checkedAt:"2027-01-01T19:39:54.772Z",
    digest:"ce50918371f80ef2292ad9d9540fc24c981f0828010e9709f6c7809cf57e3c27",items:{
      stapler:["电动腔镜直线型切割吻合器和钉仓爱惜康PSEE45A","","个","C11010417200006090980000002","b53119e180c22669a4cb15b785a85f9e7901926624e388f19a7d6cf20f5f19a1",3600.0],
      reloadWhite:["电动腔镜直线型切割吻合器和钉仓爱惜康GST45W","","个","C11010517302002090980000001","a924a96de3c781569d50405a845d4c8c515568bf3ac823933c589c2b22ae4384",2160.0],
      reloadGreen:["电动腔镜直线型切割吻合器和钉仓爱惜康GST45G","","个","C11010517302002090980000004","2c21190be1c595663305435836d833d9bb540f1ce9ecd37e806ae7f8e01d0dee",1900.0],
    },
  },
  orderGeneral: {
    layout:"bjService",term:"全身麻醉",checkedAt:"2027-01-01T19:33:59.060Z",
    digest:"8b7cada1a6beae0351b0ab287be50968b36121ee1d48ccbe908d5082d45518c2",items:{
      general:["全身麻醉费(插管或喉罩)","","次","HAA42006","1243d6782e5ee7b77577300b7395fcc39cc372f0f8bcb86cff57255f591a638a",976.0],
      bronchial:["全身麻醉费(支气管内麻醉)","","次","HAA42007","c0c9c644dea32103ad73b369afef96b5a87c7f97cc6dfc6aa60ff24a321ce01b",1030.0],
      extraChest:["全身麻醉费(支气管内麻醉)(加收)","","小时","HAA42007","d74e23f02e318f8df95cf3be4233f06de2305e395c4e09b4a4e57255c783baa6",515.0],
    },
  },
  orderDailyreview: {
    layout:"bjService",term:"住院诊查",checkedAt:"2027-01-01T19:39:48.390Z",
    digest:"ae1c016b2ae13d3d4d36824ceb04cca12ea570601520aeb9d73ed241f6b1a203",items:{
      dailyReview:["住院诊查费(普通)","","日","AAAA0011","51e3d25f83858c91a832ac21979d50beb5452578e004e57ae0f54353c13b6a4e",100.0],
    },
  },
  orderBed: {
    layout:"bjService",term:"床位费",checkedAt:"2027-01-01T19:33:57.522Z",
    digest:"1b66f1d129c43e8f6cdff793d0a96a19ac8374970588a5b1e27e00271290c782",items:{
      bed:["床位费(三人间)","","床位·日","AAAA0020","c8040e40735a2ff643c2391482ad00b2485c09260b7f3b6ec9320be34b107347",70.0],
    },
  },
  orderNursing1: {
    layout:"bjService",term:"护理",checkedAt:"2027-01-01T19:40:11.695Z",
    digest:"03baedaa9cc723bfb9a1c55813bf3f9a059a3fbf38e551a4155a905a2ac7fce6",items:{
      nursing1:["I级护理","","日","ACAC0002","ae9676598d8bf005a55217a954221d4fa091aec5112babf52eac68991fe20f5c",72.0],
      nursing2:["II级护理","","日","ACAB0002","25a8a2e7d22a5d8c0789f949333b355c38cc2381a440d981c2bfb17fc60a3c65",31.0],
    },
  },
  orderDurvalumab: {
    layout:"zDrug",term:"度伐",checkedAt:"2027-01-01T19:35:27.158Z",
    digest:"ea7379b1e58e08768b2dacc68bcf18a3421cd09b6b28742ae511bc69c527e20f",items:{
      durvalumab:["◇●(英飞凡)度伐利尤单抗注射液","500mg/10ml*1支","支","","aa2903ffd4c3441ae99ab2b874d31c5d313085c2ca36d8eae070212a01e3e311",18087.2],
    },
  },
  orderZCis: {
    layout:"zDrug",term:"顺铂",checkedAt:"2027-01-01T19:36:04.060Z",
    digest:"9b3cd841ad89281dd41c27436bc2f87a4219b3726d9b31fdf10d696234c51c88",items:{
      zCis:["(mg)顺铂注射液","1mg","mg","","180f2d332fa2c32a486c316238ea0826b8dadcc210f71b9b040e308310c6577a",1.1552],
    },
  },
  orderZEto: {
    layout:"zDrug",term:"依托泊苷",checkedAt:"2027-01-01T19:36:05.495Z",
    digest:"b12c5abc2feade06b8fd7dabeb6c7f8fe94e79b992a51e32a596440d7780ce53",items:{
      zEto:["(mg)依托泊苷注射液","100mg/5ml*1mg","mg","","af0863f9133f59f53e03fc187bdada74ab8acbce7ae217457d2b32ba14372352",0.235],
    },
  },
  orderZinfusion: {
    layout:"zService",term:"静脉输液",checkedAt:"2027-01-01T19:36:25.031Z",
    digest:"a05ee5290567fa749154bb7795308747986d50f15af92e31842c489b61d62b9a",items:{
      zInfusion:["静脉输液(门诊/输液器)","","次","","f39b83d37a6ac5c8561d02e0d9ec783e11c772bcd237c7212e9c211c8be2a81c",11.8],
    },
  },
  orderZcbc: {
    layout:"zService",term:"血常规",checkedAt:"2027-01-01T19:36:34.893Z",
    digest:"179c3db4762eba21ab80f66e30dc5ae3cfc24ebb5103d48f46a512cf835c39b2",items:{
      zCbc:["血常规(五分类)","","次","","3c2b84a58f355d05583b0fe5b8bc7c2ce7226f2f5590b67c20c23adbd7e82d5e",15.0],
    },
  },
  orderZcr: {
    layout:"zService",term:"肌酐测定",checkedAt:"2027-01-01T19:44:34.702Z",
    digest:"9926e57a1a2f2df73a00e3a130de5ed2627374decacd9c7d94c2eb78f24a5c2a",items:{
      zCr:["肌酐测定","","项","","3b93bf5a2f8b52e4a3ac4ef367311b12992750abbca5c52d71bc7dd08081ded4",4.0],
    },
  },
  orderZalt: {
    layout:"zService",term:"丙氨酸氨基",checkedAt:"2027-01-01T19:44:36.092Z",
    digest:"2cee136a0d62e5bcd4dfaff2f34a8b718d26aee4700dc10fd508fff7b7d20ebf",items:{
      zAlt:["血清丙氨酸氨基转移酶测定","","项","","7aad2e86178b410cfa2b100e49e2b4a9dec17d177f4519eb4b475291f128d0fd",3.0],
    },
  },
  orderZcte: {
    layout:"zService",term:"计算机体层成像",checkedAt:"2027-01-01T19:44:37.405Z",
    digest:"4a450bddd4aaf80b6db6645a0955fab7a4d115be035a639d7580fe521675b07c",items:{
      zCte:["计算机体层成像(CT)增强","","部位","","4556da8fd1e944184546a89016b0e5d9282ee36e2fe4e30b0e09da66c350c545",189.0],
    },
  },
  orderZagent: {
    layout:"zDrug",term:"碘海醇",checkedAt:"2027-01-01T19:36:14.542Z",
    digest:"8e5bafe4ec106fb6c3e83c6a1bb3194f77fd228daae77bb25f94f4421be7ba56",items:{
      zAgent:["(欧乃派克)碘海醇注射液","30g/100ml*1瓶","瓶","","ddfc44696e1805e4f69646d4f0f6bbb4fe8c7b6c635481222aaff0a8971efe0e",81.5],
    },
  },
  orderZvisit: {
    layout:"zService",term:"门诊诊查费",checkedAt:"2027-01-01T19:44:43.754Z",
    digest:"1109c37ffdd9e4f1b0672ed66ddc338a433d79010a1e22545ff68a60b046eccd",items:{
      zVisit:["门诊诊查费(普通门诊)","","次","","9eaa93070e23ce1d8e86117f1a1f0b7ee9ff291cdb72f50c77557bc79be784e1",15.3],
    },
  },
  orderZslides: {
    layout:"zService",term:"会诊",checkedAt:"2027-01-01T19:36:38.678Z",
    digest:"ccef8ce04ab46b0b512345fc83a494d3454a146aaf00302a72b24ae7d0596afe",items:{
      zSlides:["病理会诊费(院外)","","次","","10435782445f83e344f8db8b9e18dca472f6b5ed11990d843feefbfa427485ab",86.3],
    },
  },
  orderZihc: {
    layout:"zService",term:"免疫组织化学",checkedAt:"2027-01-01T19:44:47.628Z",
    digest:"db3af8e28ff29c105df721528b6d3dec0210ba6a6b4d309943ac1ecf69ec71f6",items:{
      zIhc:["免疫组织化学染色诊断","","项","","6b9e27831d560ca1f9f6709d3cc29ccf864e2dcd43eb9728d9f8a02300e7be07",109.0],
    },
  },
  orderZantiemetic: {
    layout:"zDrug",term:"福沙匹坦",checkedAt:"2027-01-01T19:45:18.657Z",
    digest:"110634d2f5b2b469edd90d7fc812914ac74248c3170ab45d7861e5eca6908dc0",items:{
      zAntiemetic:["●(欧得安)注射用福沙匹坦双葡甲胺","0.15g*1瓶","瓶","","50f07fdd8e53c5503b5e5b4015ac217d035a76ca912349b9cfef9b1d47d3c967",8.98],
    },
  },
  orderZpettorso: {
    layout:"zService",term:"正电子",checkedAt:"2027-01-01T19:44:55.737Z",
    digest:"5a1bc1a4a91e609f0ddaccdcd6525825b92f754adb768b8bd6027f803d95fec7",items:{
      zPetTorso:["正电子发射计算机断层显像/计算机断层扫描(PET/CT)(躯干)","","部位","","2418977e37f73fc52307439fbb59b0cc2571eb051d01d61e5425309b70e995a6",3275.0],
      zPetExtra:["正电子发射计算机断层显像/计算机断层扫描(PET/CT)(躯干)-全身加收(加收)","","次","","2c3b02cc87583f7a352bb726b30ccea01a5eb3a98746428788bc00c11b32b1cd",980.0],
    },
  },
  orderPettorso: {
    layout:"bjService",term:"正电子发射",checkedAt:"2027-01-01T19:33:54.948Z",
    digest:"a21b84dfee76c56e48bf761029b794baeee129c0c2c6be4904c59a7fece27e4a",items:{
      petTorso:["正电子发射计算机断层显像/计算机断层扫描(PET/CT)(躯干)","","部位","EEFBC003","203c8b5ca5a6d2053344c28f118def2f978018d8d8bf2005c2d54c77af13dce7",4000.0],
      petWhole:["正电子发射计算机断层显像/计算机断层扫描(PET/CT)(躯干)-全身(加收)","","次","EEFBC003JSX01","df6f543a68f74a5d559827d597cbe05b522dbc2f1b8d38f682001b92d9d65ee3",1000.0],
    },
  },
  orderFdg: {
    layout:"bjDrug",term:"18F",checkedAt:"2027-01-01T19:51:29.262Z",
    digest:"d46669c90aacc68fdf8708b5c2a1015d5718a0ea300ef4379fceeec0dc50da64",items:{
      fdg:["氟[18F]脱氧葡糖注射液","1MCI/支(安迪科)","支","XV09IXF061B002010179271","a24ac75341b80e183d3574ff6ea6b9f1a3492cf0de49ee732692ba1df2e84e84",150.0],
    },
  },
  orderZfdg: {
    layout:"zDrug",term:"脱氧葡萄糖",checkedAt:"2027-01-01T19:51:26.141Z",
    digest:"2004feb3c5cea4781098113d62b05db121c6425d38098d35719dbb9a673dce82",items:{
      zFdg:["氟[18F]脱氧葡萄糖","10mci*1支","支","","ab464edcc869bbecd78735b1fe53eb28cd5d1235be9000a46f449a2df08b2507",800.0],
    },
  },
} as const
