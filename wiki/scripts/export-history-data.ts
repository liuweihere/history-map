import { createRequire } from "node:module";
import { access, mkdir, mkdtemp, open, readFile, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildTimelineMilestones } from "./timeline-milestone-parser.mjs";
import { buildFootprintRoute } from "./footprint-route.mjs";

type FrontmatterValue = string | number | boolean | string[] | undefined;

type FrontmatterRecord = Record<string, FrontmatterValue>;

type StoryCompileConfig = {
  storyId: string;
  eventFile: string;
  childStoryFile: string;
  parentNoteFile: string;
  mapLayerFile: string;
  sourcePageFiles: string[];
  requiredMapSourceIds: string[];
  outputEventFile: string;
  outputStoryFile: string;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const PERSON_FILE_BY_ID: Record<string, string> = {
  person_liu_bang: "wiki/entities/people/刘邦.md",
  person_xiang_yu: "wiki/entities/people/项羽.md",
  person_cai_lun: "wiki/entities/people/蔡伦.md",
  person_han_ming_di: "wiki/entities/people/汉明帝.md",
  person_zhang_zhong_jing: "wiki/entities/people/张仲景.md",
  person_cao_cao: "wiki/entities/people/曹操.md",
  person_liu_bei: "wiki/entities/people/刘备.md",
  person_cao_zhi: "wiki/entities/people/曹植.md",
  person_wang_rong: "wiki/entities/people/王戎.md",
  person_ji_shao: "wiki/entities/people/嵇绍.md",
  person_guan_ning: "wiki/entities/people/管宁.md",
  person_hua_xin: "wiki/entities/people/华歆.md",
  person_xie_daoyun: "wiki/entities/people/谢道韫.md",
  person_wang_xizhi: "wiki/entities/people/王羲之.md",
  person_gu_kai_zhi: "wiki/entities/people/顾恺之.md",
  person_zu_ti: "wiki/entities/people/祖逖.md",
  person_wang_huizhi: "wiki/entities/people/王徽之.md",
  person_yang_xiu: "wiki/entities/people/杨修.md",
  person_han_he_di: "wiki/entities/people/汉和帝.md",
  person_zhang_xiu: "wiki/entities/people/张绣.md",
  person_lv_ma_tong: "wiki/entities/people/吕马童.md",
  person_cao_e: "wiki/entities/people/曹娥.md",
  person_ma_su: "wiki/entities/people/马谡.md",
  person_zhuge_liang: "wiki/entities/people/诸葛亮.md",
  person_zhang_he: "wiki/entities/people/张郃.md",
  person_wang_ping: "wiki/entities/people/王平.md",
  person_si_ma_yi: "wiki/entities/people/司马懿.md",
  person_si_ma_zhao: "wiki/entities/people/司马昭.md",
  person_cao_shuang: "wiki/entities/people/曹爽.md",
  person_cao_mao: "wiki/entities/people/曹髦.md",
  person_kong_rong: "wiki/entities/people/孔融.md",
  person_li_ying: "wiki/entities/people/李膺.md",
  person_chen_ji: "wiki/entities/people/陈纪.md",
  person_chen_shi: "wiki/entities/people/陈寔.md",
  person_cui_yan: "wiki/entities/people/崔琰.md",
  person_ji_kang: "wiki/entities/people/嵇康.md",
  person_si_ma_yan: "wiki/entities/people/司马炎.md",
  person_shi_chong: "wiki/entities/people/石崇.md",
  person_wang_kai: "wiki/entities/people/王恺.md",
  person_sun_chu: "wiki/entities/people/孙楚.md",
  person_wang_ji: "wiki/entities/people/王济.md",
  person_zhang_han: "wiki/entities/people/张翰.md",
  person_wei_jie: "wiki/entities/people/卫玠.md",
  person_wang_dao: "wiki/entities/people/王导.md",
  person_si_ma_rui: "wiki/entities/people/司马睿.md",
  person_zhou_yi: "wiki/entities/people/周顗.md",
  person_wang_xianzhi: "wiki/entities/people/王献之.md",
  person_zhi_dun: "wiki/entities/people/支遁.md",
  person_huan_wen: "wiki/entities/people/桓温.md",
  person_xie_an: "wiki/entities/people/谢安.md",
  person_xie_xuan: "wiki/entities/people/谢玄.md",
  person_fu_jian: "wiki/entities/people/苻坚.md",
  person_tao_yuan_ming: "wiki/entities/people/陶渊明.md",
  person_zhou_ya_fu: "wiki/entities/people/周亚夫.md",
  person_han_wen_di: "wiki/entities/people/汉文帝.md",
  person_zhou_ping_wang: "wiki/entities/people/周平王.md",
  person_guan_zhong: "wiki/entities/people/管仲.md",
  person_bao_shuya: "wiki/entities/people/鲍叔牙.md",
  person_qi_huan_gong: "wiki/entities/people/齐桓公.md",
  person_cao_gui: "wiki/entities/people/曹刿.md",
  person_lu_zhuang_gong: "wiki/entities/people/鲁庄公.md",
  person_cao_mo: "wiki/entities/people/曹沫.md",
  person_jin_xian_gong: "wiki/entities/people/晋献公.md",
  person_xun_xi: "wiki/entities/people/荀息.md",
  person_gong_zhi_qi: "wiki/entities/people/宫之奇.md",
  person_bai_li_xi: "wiki/entities/people/百里奚.md",
  person_qin_mu_gong: "wiki/entities/people/秦穆公.md",
  person_jin_wen_gong: "wiki/entities/people/晋文公.md",
  person_jie_zi_tui: "wiki/entities/people/介子推.md",
  person_xian_zhen: "wiki/entities/people/先轸.md",
  person_zi_yu: "wiki/entities/people/子玉.md",
  person_chu_zhuang_wang: "wiki/entities/people/楚庄王.md",
  person_wu_ju: "wiki/entities/people/伍举.md",
  person_wang_sun_man: "wiki/entities/people/王孙满.md",
  person_cheng_ying: "wiki/entities/people/程婴.md",
  person_gongsun_chu_jiu: "wiki/entities/people/公孙杵臼.md",
  person_zhao_wu: "wiki/entities/people/赵武.md",
  person_tu_an_gu: "wiki/entities/people/屠岸贾.md",
  person_lao_zi: "wiki/entities/people/老子.md",
  person_kong_zi: "wiki/entities/people/孔子.md",
  person_yin_xi: "wiki/entities/people/尹喜.md",
  person_zhuan_zhu: "wiki/entities/people/专诸.md",
  person_wu_zi_xu: "wiki/entities/people/伍子胥.md",
  person_sun_wu: "wiki/entities/people/孙武.md",
  person_gou_jian: "wiki/entities/people/勾践.md",
  person_fu_chai: "wiki/entities/people/夫差.md",
  person_liu_shan: "wiki/entities/people/刘禅.md",
  person_si_ma_zhong: "wiki/entities/people/司马衷.md",
  person_jia_nan_feng: "wiki/entities/people/贾南风.md",
  person_si_ma_lun: "wiki/entities/people/司马伦.md",
  person_si_ma_yue: "wiki/entities/people/司马越.md",
  person_wang_dun: "wiki/entities/people/王敦.md",
  person_wang_meng: "wiki/entities/people/王猛.md",
  person_liu_yu: "wiki/entities/people/刘裕.md",
  person_si_ma_dewen: "wiki/entities/people/司马德文.md",
  person_tan_daoji: "wiki/entities/people/檀道济.md",
  person_yuan_hong: "wiki/entities/people/元宏.md",
  person_feng_taihou: "wiki/entities/people/冯太后.md",
  person_xiao_daocheng: "wiki/entities/people/萧道成.md",
  person_liu_zhun: "wiki/entities/people/刘准.md",
  person_chu_yuan: "wiki/entities/people/褚渊.md",
  person_wang_jingze: "wiki/entities/people/王敬则.md",
  person_xiao_yan: "wiki/entities/people/萧衍.md",
  person_hou_jing: "wiki/entities/people/侯景.md",
  person_xiao_gang: "wiki/entities/people/萧纲.md",
  person_xiao_yi: "wiki/entities/people/萧绎.md",
  person_wang_seng_bian: "wiki/entities/people/王僧辩.md",
  person_chen_ba_xian: "wiki/entities/people/陈霸先.md",
  person_zu_chong_zhi: "wiki/entities/people/祖冲之.md",
  person_chen_shu_bao: "wiki/entities/people/陈叔宝.md",
  person_zhang_li_hua: "wiki/entities/people/张丽华.md",
  person_kong_gui_pin: "wiki/entities/people/孔贵嫔.md",
  person_han_qin_hu: "wiki/entities/people/韩擒虎.md",
  person_he_ruo_bi: "wiki/entities/people/贺若弼.md",
  person_jia_si_xie: "wiki/entities/people/贾思勰.md",
  person_li_dao_yuan: "wiki/entities/people/郦道元.md",
  person_yang_jian: "wiki/entities/people/杨坚.md",
  person_yu_wen_chan: "wiki/entities/people/宇文阐.md",
  person_yang_guang: "wiki/entities/people/杨广.md",
  person_yang_yong: "wiki/entities/people/杨勇.md",
  person_yang_su: "wiki/entities/people/杨素.md",
  person_du_gu_huang_hou: "wiki/entities/people/独孤皇后.md",
};

const FACTION_FILE_BY_ID: Record<string, string> = {
  faction_han_army: "wiki/entities/factions/汉军.md",
  faction_chu_army: "wiki/entities/factions/楚军.md",
  faction_caocao_forces: "wiki/entities/factions/曹军.md",
};

const PLACE_FILE_BY_ID: Record<string, string> = {
  place_gaixia: "wiki/entities/places/垓下.md",
  place_wujiang: "wiki/entities/places/乌江.md",
  place_luoyang_eastern_han: "wiki/entities/places/洛阳-东汉.md",
  place_tianzhu: "wiki/entities/places/天竺.md",
  place_nanyang: "wiki/entities/places/南阳.md",
  place_changsha: "wiki/entities/places/长沙.md",
  place_xuchang: "wiki/entities/places/许都.md",
  place_wancheng: "wiki/entities/places/宛城.md",
  place_yecheng: "wiki/entities/places/邺城.md",
  place_luoyang: "wiki/entities/places/洛阳.md",
  place_beihai: "wiki/entities/places/北海.md",
  place_jiankang: "wiki/entities/places/建康.md",
  place_jingkou: "wiki/entities/places/京口.md",
  place_shanyin: "wiki/entities/places/山阴.md",
  place_shanxian: "wiki/entities/places/剡县.md",
  place_lanting: "wiki/entities/places/兰亭.md",
  place_shangyu: "wiki/entities/places/上虞.md",
  place_jieting: "wiki/entities/places/街亭.md",
  place_qishan: "wiki/entities/places/祁山.md",
  place_hanzhong: "wiki/entities/places/汉中.md",
  place_wu_zhang_yuan: "wiki/entities/places/五丈原.md",
  place_xie_gu: "wiki/entities/places/斜谷.md",
  place_yingchuan: "wiki/entities/places/颍川.md",
  place_wujun: "wiki/entities/places/吴郡.md",
  place_yuzhang: "wiki/entities/places/豫章.md",
  place_jincheng: "wiki/entities/places/金城.md",
  place_feishui: "wiki/entities/places/淝水.md",
  place_wuling: "wiki/entities/places/武陵.md",
  place_chaisang: "wiki/entities/places/柴桑.md",
  place_chang_an: "wiki/entities/places/长安.md",
  place_xi_liu: "wiki/entities/places/细柳.md",
  place_haojing: "wiki/entities/places/镐京.md",
  place_luoyi: "wiki/entities/places/洛邑.md",
  place_tangfu: "wiki/entities/places/堂阜.md",
  place_linzi: "wiki/entities/places/临淄.md",
  place_qufu: "wiki/entities/places/曲阜.md",
  place_changshao: "wiki/entities/places/长勺.md",
  place_kedi: "wiki/entities/places/柯地.md",
  place_jiang: "wiki/entities/places/绛.md",
  place_yu: "wiki/entities/places/虞.md",
  place_guo: "wiki/entities/places/虢.md",
  place_wan: "wiki/entities/places/宛.md",
  place_yong: "wiki/entities/places/雍.md",
  place_kuiqiu: "wiki/entities/places/葵丘.md",
  place_chengpu: "wiki/entities/places/城濮.md",
  place_ying: "wiki/entities/places/郢.md",
  place_hangu_guan: "wiki/entities/places/函谷关.md",
  place_gusu: "wiki/entities/places/姑苏.md",
  place_kuaiji: "wiki/entities/places/会稽.md",
  place_diqiu: "wiki/entities/places/帝丘.md",
  place_chen: "wiki/entities/places/陈.md",
  place_cai: "wiki/entities/places/蔡.md",
  place_ye: "wiki/entities/places/叶.md",
  place_wuchang: "wiki/entities/places/武昌.md",
  place_jiangling: "wiki/entities/places/江陵.md",
  place_bashang: "wiki/entities/places/灞上.md",
  place_pengze: "wiki/entities/places/彭泽.md",
  place_licheng: "wiki/entities/places/历城.md",
  place_pingcheng: "wiki/entities/places/平城.md",
  place_taicheng: "wiki/entities/places/台城.md",
  place_gaoyang: "wiki/entities/places/高阳郡.md",
  place_renshou_gong: "wiki/entities/places/仁寿宫.md",
  place_zhuojun: "wiki/entities/places/涿郡.md",
  place_yuhang: "wiki/entities/places/余杭.md",
};

const STORY_CONFIGS: StoryCompileConfig[] = [
  {
    storyId: "story_000_xiang_yu_wujiang",
    eventFile: "wiki/entities/events/前202-项羽乌江自刎.md",
    childStoryFile: "wiki/synthesis/child-stories/前202-项羽乌江自刎-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前202-项羽乌江自刎-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前202-项羽乌江自刎-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前202-项羽乌江自刎-史料提要.md",
      "wiki/sources/前202-项羽乌江自刎-史记摘录.md",
      "wiki/sources/前202-项羽乌江自刎-亲子讲述提纲.md",
      "wiki/sources/前202-项羽乌江自刎-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_xiang_yu_wujiang_historical_digest",
      "source_xiang_yu_wujiang_reading_note",
    ],
    outputEventFile: "event_xiang_yu_wujiang_202_bce.json",
    outputStoryFile: "story-000-xiang-yu-wujiang.json",
  },
  {
    storyId: "story_001_cai_lun_zao_zhi",
    eventFile: "wiki/entities/events/105-蔡伦造纸.md",
    childStoryFile: "wiki/synthesis/child-stories/105-蔡伦造纸-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/105-蔡伦造纸-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/105-蔡伦造纸-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/105-蔡伦造纸-史料提要.md",
      "wiki/sources/105-蔡伦造纸-亲子讲述提纲.md",
      "wiki/sources/105-蔡伦造纸-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_cai_lun_zao_zhi_historical_digest",
      "source_cai_lun_zao_zhi_reading_note",
    ],
    outputEventFile: "event_cai_lun_zao_zhi_105_ce.json",
    outputStoryFile: "story-001-cai-lun-zao-zhi.json",
  },
  {
    storyId: "story_002_han_ming_di_qiu_fa",
    eventFile: "wiki/entities/events/67-汉明帝求法.md",
    childStoryFile: "wiki/synthesis/child-stories/67-汉明帝求法-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/67-汉明帝求法-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/67-汉明帝求法-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/67-汉明帝求法-史料提要.md",
      "wiki/sources/67-汉明帝求法-亲子讲述提纲.md",
      "wiki/sources/67-汉明帝求法-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_han_ming_di_qiu_fa_historical_digest",
      "source_han_ming_di_qiu_fa_reading_note",
    ],
    outputEventFile: "event_han_ming_di_qiu_fa_67_ce.json",
    outputStoryFile: "story-002-han-ming-di-qiu-fa.json",
  },
  {
    storyId: "story_003_zhang_zhong_jing",
    eventFile: "wiki/entities/events/200-名医张仲景.md",
    childStoryFile: "wiki/synthesis/child-stories/200-名医张仲景-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/200-名医张仲景-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/200-名医张仲景-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/200-名医张仲景-史料提要.md",
      "wiki/sources/200-名医张仲景-亲子讲述提纲.md",
      "wiki/sources/200-名医张仲景-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhang_zhong_jing_historical_digest",
      "source_zhang_zhong_jing_reading_note",
    ],
    outputEventFile: "event_zhang_zhong_jing_200_ce.json",
    outputStoryFile: "story-003-zhang-zhong-jing.json",
  },
  {
    storyId: "story_004_zhu_jiu_lun_ying_xiong",
    eventFile: "wiki/entities/events/199-曹操煮酒论英雄.md",
    childStoryFile: "wiki/synthesis/child-stories/199-曹操煮酒论英雄-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/199-曹操煮酒论英雄-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/199-曹操煮酒论英雄-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/199-曹操煮酒论英雄-史料提要.md",
      "wiki/sources/199-曹操煮酒论英雄-亲子讲述提纲.md",
      "wiki/sources/199-曹操煮酒论英雄-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhu_jiu_lun_ying_xiong_historical_digest",
      "source_zhu_jiu_lun_ying_xiong_reading_note",
    ],
    outputEventFile: "event_zhu_jiu_lun_ying_xiong_199_ce.json",
    outputStoryFile: "story-004-zhu-jiu-lun-ying-xiong.json",
  },
  {
    storyId: "story_005_wang_mei_zhi_ke",
    eventFile: "wiki/entities/events/199-望梅止渴.md",
    childStoryFile: "wiki/synthesis/child-stories/199-望梅止渴-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/199-望梅止渴-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/199-望梅止渴-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/199-望梅止渴-史料提要.md",
      "wiki/sources/199-望梅止渴-亲子讲述提纲.md",
      "wiki/sources/199-望梅止渴-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wang_mei_zhi_ke_historical_digest",
      "source_wang_mei_zhi_ke_reading_note",
    ],
    outputEventFile: "event_wang_mei_zhi_ke_199_ce.json",
    outputStoryFile: "story-005-wang-mei-zhi-ke.json",
  },
  {
    storyId: "story_006_cao_zhi_qi_bu_cheng_shi",
    eventFile: "wiki/entities/events/220-曹植七步成诗.md",
    childStoryFile: "wiki/synthesis/child-stories/220-曹植七步成诗-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/220-曹植七步成诗-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/220-曹植七步成诗-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/220-曹植七步成诗-史料提要.md",
      "wiki/sources/220-曹植七步成诗-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_cao_zhi_qi_bu_cheng_shi_historical_digest",
    ],
    outputEventFile: "event_cao_zhi_qi_bu_cheng_shi_220_ce.json",
    outputStoryFile: "story-006-cao-zhi-qi-bu-cheng-shi.json",
  },
  {
    storyId: "story_007_wang_rong_dao_bian_ku_li",
    eventFile: "wiki/entities/events/245-王戎道边苦李.md",
    childStoryFile: "wiki/synthesis/child-stories/245-王戎道边苦李-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/245-王戎道边苦李-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/245-王戎道边苦李-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/245-王戎道边苦李-史料提要.md",
      "wiki/sources/245-王戎道边苦李-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wang_rong_dao_bian_ku_li_historical_digest",
    ],
    outputEventFile: "event_wang_rong_dao_bian_ku_li_245_ce.json",
    outputStoryFile: "story-007-wang-rong-dao-bian-ku-li.json",
  },
  {
    storyId: "story_008_ji_shao_he_li_ji_qun",
    eventFile: "wiki/entities/events/280-嵇绍鹤立鸡群.md",
    childStoryFile: "wiki/synthesis/child-stories/280-嵇绍鹤立鸡群-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/280-嵇绍鹤立鸡群-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/280-嵇绍鹤立鸡群-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/280-嵇绍鹤立鸡群-史料提要.md",
      "wiki/sources/280-嵇绍鹤立鸡群-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_ji_shao_he_li_ji_qun_historical_digest",
    ],
    outputEventFile: "event_ji_shao_he_li_ji_qun_280_ce.json",
    outputStoryFile: "story-008-ji-shao-he-li-ji-qun.json",
  },
  {
    storyId: "story_009_guan_ning_ge_xi",
    eventFile: "wiki/entities/events/190-管宁割席.md",
    childStoryFile: "wiki/synthesis/child-stories/190-管宁割席-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/190-管宁割席-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/190-管宁割席-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/190-管宁割席-史料提要.md",
      "wiki/sources/190-管宁割席-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_guan_ning_ge_xi_historical_digest",
    ],
    outputEventFile: "event_guan_ning_ge_xi_190_ce.json",
    outputStoryFile: "story-009-guan-ning-ge-xi.json",
  },
  {
    storyId: "story_010_xie_daoyun_yong_xue",
    eventFile: "wiki/entities/events/375-谢道韫咏雪.md",
    childStoryFile: "wiki/synthesis/child-stories/375-谢道韫咏雪-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/375-谢道韫咏雪-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/375-谢道韫咏雪-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/375-谢道韫咏雪-史料提要.md",
      "wiki/sources/375-谢道韫咏雪-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_xie_daoyun_yong_xue_historical_digest",
    ],
    outputEventFile: "event_xie_daoyun_yong_xue_375_ce.json",
    outputStoryFile: "story-010-xie-daoyun-yong-xue.json",
  },
  {
    storyId: "story_011_wang_xizhi_tan_fu_dong_chuang",
    eventFile: "wiki/entities/events/330-王羲之坦腹东床.md",
    childStoryFile: "wiki/synthesis/child-stories/330-王羲之坦腹东床-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/330-王羲之坦腹东床-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/330-王羲之坦腹东床-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/330-王羲之坦腹东床-史料提要.md",
      "wiki/sources/330-王羲之坦腹东床-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wang_xizhi_tan_fu_dong_chuang_historical_digest",
    ],
    outputEventFile: "event_wang_xizhi_tan_fu_dong_chuang_330_ce.json",
    outputStoryFile: "story-011-wang-xizhi-tan-fu-dong-chuang.json",
  },
  {
    storyId: "story_012_gu_kai_zhi_jian_zhi_jia_jing",
    eventFile: "wiki/entities/events/380-顾恺之渐至佳境.md",
    childStoryFile: "wiki/synthesis/child-stories/380-顾恺之渐至佳境-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/380-顾恺之渐至佳境-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/380-顾恺之渐至佳境-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/380-顾恺之渐至佳境-史料提要.md",
      "wiki/sources/380-顾恺之渐至佳境-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_gu_kai_zhi_jian_zhi_jia_jing_historical_digest",
    ],
    outputEventFile: "event_gu_kai_zhi_jian_zhi_jia_jing_380_ce.json",
    outputStoryFile: "story-012-gu-kai-zhi-jian-zhi-jia-jing.json",
  },
  {
    storyId: "story_013_zu_ti_wen_ji_qi_wu",
    eventFile: "wiki/entities/events/313-祖逖闻鸡起舞.md",
    childStoryFile: "wiki/synthesis/child-stories/313-祖逖闻鸡起舞-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/313-祖逖闻鸡起舞-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/313-祖逖闻鸡起舞-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/313-祖逖闻鸡起舞-史料提要.md",
      "wiki/sources/313-祖逖闻鸡起舞-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zu_ti_wen_ji_qi_wu_historical_digest",
    ],
    outputEventFile: "event_zu_ti_wen_ji_qi_wu_313_ce.json",
    outputStoryFile: "story-013-zu-ti-wen-ji-qi-wu.json",
  },
  {
    storyId: "story_014_wang_huizhi_xue_ye_fang_dai",
    eventFile: "wiki/entities/events/360-王徽之雪夜访戴.md",
    childStoryFile: "wiki/synthesis/child-stories/360-王徽之雪夜访戴-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/360-王徽之雪夜访戴-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/360-王徽之雪夜访戴-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/360-王徽之雪夜访戴-史料提要.md",
      "wiki/sources/360-王徽之雪夜访戴-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wang_huizhi_xue_ye_fang_dai_historical_digest",
    ],
    outputEventFile: "event_wang_huizhi_xue_ye_fang_dai_360_ce.json",
    outputStoryFile: "story-014-wang-huizhi-xue-ye-fang-dai.json",
  },
  {
    storyId: "story_015_yang_xiu_jue_miao_hao_ci",
    eventFile: "wiki/entities/events/199-杨修绝妙好辞.md",
    childStoryFile: "wiki/synthesis/child-stories/199-杨修绝妙好辞-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/199-杨修绝妙好辞-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/199-杨修绝妙好辞-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/199-杨修绝妙好辞-史料提要.md",
      "wiki/sources/199-杨修绝妙好辞-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_yang_xiu_jue_miao_hao_ci_historical_digest",
    ],
    outputEventFile: "event_yang_xiu_jue_miao_hao_ci_199_ce.json",
    outputStoryFile: "story-015-yang-xiu-jue-miao-hao-ci.json",
  },
  {
    storyId: "story_016_wang_xizhi_lan_ting_ya_ji",
    eventFile: "wiki/entities/events/353-王羲之兰亭雅集.md",
    childStoryFile: "wiki/synthesis/child-stories/353-王羲之兰亭雅集-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/353-王羲之兰亭雅集-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/353-王羲之兰亭雅集-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/353-王羲之兰亭雅集-史料提要.md",
      "wiki/sources/353-王羲之兰亭雅集-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wang_xizhi_lan_ting_ya_ji_historical_digest",
    ],
    outputEventFile: "event_wang_xizhi_lan_ting_ya_ji_353_ce.json",
    outputStoryFile: "story-016-wang-xizhi-lan-ting-ya-ji.json",
  },
  {
    storyId: "story_017_ma_su_shi_jieting",
    eventFile: "wiki/entities/events/228-马谡失街亭.md",
    childStoryFile: "wiki/synthesis/child-stories/228-马谡失街亭-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/228-马谡失街亭-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/228-马谡失街亭-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/228-马谡失街亭-史料提要.md",
      "wiki/sources/228-马谡失街亭-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_ma_su_shi_jieting_historical_digest",
    ],
    outputEventFile: "event_ma_su_shi_jieting_228_ce.json",
    outputStoryFile: "story-017-ma-su-shi-jieting.json",
  },
  {
    storyId: "story_018_wu_zhang_yuan",
    eventFile: "wiki/entities/events/234-五丈原.md",
    childStoryFile: "wiki/synthesis/child-stories/234-五丈原-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/234-五丈原-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/234-五丈原-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/234-五丈原-史料提要.md",
      "wiki/sources/234-五丈原-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wu_zhang_yuan_historical_digest",
    ],
    outputEventFile: "event_wu_zhang_yuan_234_ce.json",
    outputStoryFile: "story-018-wu-zhang-yuan.json",
  },
  {
    storyId: "story_019_si_ma_yi_zhuang_bing",
    eventFile: "wiki/entities/events/248-司马懿装病.md",
    childStoryFile: "wiki/synthesis/child-stories/248-司马懿装病-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/248-司马懿装病-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/248-司马懿装病-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/248-司马懿装病-史料提要.md",
      "wiki/sources/248-司马懿装病-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_si_ma_yi_zhuang_bing_historical_digest",
    ],
    outputEventFile: "event_si_ma_yi_zhuang_bing_248_ce.json",
    outputStoryFile: "story-019-si-ma-yi-zhuang-bing.json",
  },
  {
    storyId: "story_020_si_ma_zhao_de_ye_xin",
    eventFile: "wiki/entities/events/260-司马昭的野心.md",
    childStoryFile: "wiki/synthesis/child-stories/260-司马昭的野心-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/260-司马昭的野心-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/260-司马昭的野心-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/260-司马昭的野心-史料提要.md",
      "wiki/sources/260-司马昭的野心-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_si_ma_zhao_de_ye_xin_historical_digest",
    ],
    outputEventFile: "event_si_ma_zhao_de_ye_xin_260_ce.json",
    outputStoryFile: "story-020-si-ma-zhao-de-ye-xin.json",
  },
  {
    storyId: "story_021_kong_rong_xiao_shi_liao_liao",
    eventFile: "wiki/entities/events/163-孔融小时了了.md",
    childStoryFile: "wiki/synthesis/child-stories/163-孔融小时了了-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/163-孔融小时了了-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/163-孔融小时了了-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/163-孔融小时了了-史料提要.md",
      "wiki/sources/163-孔融小时了了-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_kong_rong_xiao_shi_liao_liao_historical_digest",
    ],
    outputEventFile: "event_kong_rong_xiao_shi_liao_liao_163_ce.json",
    outputStoryFile: "story-021-kong-rong-xiao-shi-liao-liao.json",
  },
  {
    storyId: "story_022_chen_tai_qiu_yu_you_qi",
    eventFile: "wiki/entities/events/165-陈太丘与友期.md",
    childStoryFile: "wiki/synthesis/child-stories/165-陈太丘与友期-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/165-陈太丘与友期-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/165-陈太丘与友期-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/165-陈太丘与友期-史料提要.md",
      "wiki/sources/165-陈太丘与友期-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_chen_tai_qiu_yu_you_qi_historical_digest",
    ],
    outputEventFile: "event_chen_tai_qiu_yu_you_qi_165_ce.json",
    outputStoryFile: "story-022-chen-tai-qiu-yu-you-qi.json",
  },
  {
    storyId: "story_023_cao_cao_chuang_tou_zhuo_dao_ren",
    eventFile: "wiki/entities/events/216-曹操床头捉刀人.md",
    childStoryFile: "wiki/synthesis/child-stories/216-曹操床头捉刀人-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/216-曹操床头捉刀人-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/216-曹操床头捉刀人-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/216-曹操床头捉刀人-史料提要.md",
      "wiki/sources/216-曹操床头捉刀人-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_cao_cao_chuang_tou_zhuo_dao_ren_historical_digest",
    ],
    outputEventFile: "event_cao_cao_chuang_tou_zhuo_dao_ren_216_ce.json",
    outputStoryFile: "story-023-cao-cao-chuang-tou-zhuo-dao-ren.json",
  },
  {
    storyId: "story_024_ji_kang_guang_ling_san",
    eventFile: "wiki/entities/events/263-嵇康广陵散.md",
    childStoryFile: "wiki/synthesis/child-stories/263-嵇康广陵散-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/263-嵇康广陵散-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/263-嵇康广陵散-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/263-嵇康广陵散-史料提要.md",
      "wiki/sources/263-嵇康广陵散-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_ji_kang_guang_ling_san_historical_digest",
    ],
    outputEventFile: "event_ji_kang_guang_ling_san_263_ce.json",
    outputStoryFile: "story-024-ji-kang-guang-ling-san.json",
  },
  {
    storyId: "story_025_san_guo_gui_jin",
    eventFile: "wiki/entities/events/280-三国归晋.md",
    childStoryFile: "wiki/synthesis/child-stories/280-三国归晋-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/280-三国归晋-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/280-三国归晋-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/280-三国归晋-史料提要.md",
      "wiki/sources/280-三国归晋-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_san_guo_gui_jin_historical_digest",
    ],
    outputEventFile: "event_san_guo_gui_jin_280_ce.json",
    outputStoryFile: "story-025-san-guo-gui-jin.json",
  },
  {
    storyId: "story_026_zhen_liu_shu_shi",
    eventFile: "wiki/entities/events/285-枕流漱石.md",
    childStoryFile: "wiki/synthesis/child-stories/285-枕流漱石-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/285-枕流漱石-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/285-枕流漱石-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/285-枕流漱石-史料提要.md",
      "wiki/sources/285-枕流漱石-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhen_liu_shu_shi_historical_digest",
    ],
    outputEventFile: "event_zhen_liu_shu_shi_285_ce.json",
    outputStoryFile: "story-026-zhen-liu-shu-shi.json",
  },
  {
    storyId: "story_027_chun_lu_zhi_si",
    eventFile: "wiki/entities/events/302-莼鲈之思.md",
    childStoryFile: "wiki/synthesis/child-stories/302-莼鲈之思-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/302-莼鲈之思-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/302-莼鲈之思-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/302-莼鲈之思-史料提要.md",
      "wiki/sources/302-莼鲈之思-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_chun_lu_zhi_si_historical_digest",
    ],
    outputEventFile: "event_chun_lu_zhi_si_302_ce.json",
    outputStoryFile: "story-027-chun-lu-zhi-si.json",
  },
  {
    storyId: "story_028_kan_sha_wei_jie",
    eventFile: "wiki/entities/events/312-看杀卫玠.md",
    childStoryFile: "wiki/synthesis/child-stories/312-看杀卫玠-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/312-看杀卫玠-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/312-看杀卫玠-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/312-看杀卫玠-史料提要.md",
      "wiki/sources/312-看杀卫玠-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_kan_sha_wei_jie_historical_digest",
    ],
    outputEventFile: "event_kan_sha_wei_jie_312_ce.json",
    outputStoryFile: "story-028-kan-sha-wei-jie.json",
  },
  {
    storyId: "story_029_yi_guan_nan_du",
    eventFile: "wiki/entities/events/317-衣冠南渡.md",
    childStoryFile: "wiki/synthesis/child-stories/317-衣冠南渡-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/317-衣冠南渡-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/317-衣冠南渡-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/317-衣冠南渡-史料提要.md",
      "wiki/sources/317-衣冠南渡-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_yi_guan_nan_du_historical_digest",
    ],
    outputEventFile: "event_yi_guan_nan_du_317_ce.json",
    outputStoryFile: "story-029-yi-guan-nan-du.json",
  },
  {
    storyId: "story_030_guan_zhong_kui_bao",
    eventFile: "wiki/entities/events/351-管中窥豹.md",
    childStoryFile: "wiki/synthesis/child-stories/351-管中窥豹-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/351-管中窥豹-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/351-管中窥豹-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/351-管中窥豹-史料提要.md",
      "wiki/sources/351-管中窥豹-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_guan_zhong_kui_bao_historical_digest",
    ],
    outputEventFile: "event_guan_zhong_kui_bao_351_ce.json",
    outputStoryFile: "story-030-guan-zhong-kui-bao.json",
  },
  {
    storyId: "story_031_zhi_dun_fang_he",
    eventFile: "wiki/entities/events/358-支遁放鹤.md",
    childStoryFile: "wiki/synthesis/child-stories/358-支遁放鹤-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/358-支遁放鹤-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/358-支遁放鹤-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/358-支遁放鹤-史料提要.md",
      "wiki/sources/358-支遁放鹤-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhi_dun_fang_he_historical_digest",
    ],
    outputEventFile: "event_zhi_dun_fang_he_358_ce.json",
    outputStoryFile: "story-031-zhi-dun-fang-he.json",
  },
  {
    storyId: "story_032_mu_you_ru_ci",
    eventFile: "wiki/entities/events/369-木犹如此.md",
    childStoryFile: "wiki/synthesis/child-stories/369-木犹如此-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/369-木犹如此-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/369-木犹如此-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/369-木犹如此-史料提要.md",
      "wiki/sources/369-木犹如此-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_mu_you_ru_ci_historical_digest",
    ],
    outputEventFile: "event_mu_you_ru_ci_369_ce.json",
    outputStoryFile: "story-032-mu-you-ru-ci.json",
  },
  {
    storyId: "story_033_fei_shui_zhi_zhan",
    eventFile: "wiki/entities/events/383-淝水之战.md",
    childStoryFile: "wiki/synthesis/child-stories/383-淝水之战-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/383-淝水之战-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/383-淝水之战-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/383-淝水之战-史料提要.md",
      "wiki/sources/383-淝水之战-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_fei_shui_zhi_zhan_historical_digest",
    ],
    outputEventFile: "event_fei_shui_zhi_zhan_383_ce.json",
    outputStoryFile: "story-033-fei-shui-zhi-zhan.json",
  },
  {
    storyId: "story_034_tao_hua_yuan_ji",
    eventFile: "wiki/entities/events/421-桃花源记.md",
    childStoryFile: "wiki/synthesis/child-stories/421-桃花源记-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/421-桃花源记-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/421-桃花源记-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/421-桃花源记-史料提要.md",
      "wiki/sources/421-桃花源记-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_tao_hua_yuan_ji_historical_digest",
    ],
    outputEventFile: "event_tao_hua_yuan_ji_421_ce.json",
    outputStoryFile: "story-034-tao-hua-yuan-ji.json",
  },
  {
    storyId: "story_035_zhou_ya_fu_zhi_jun",
    eventFile: "wiki/entities/events/前158-周亚夫治军.md",
    childStoryFile: "wiki/synthesis/child-stories/前158-周亚夫治军-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前158-周亚夫治军-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前158-周亚夫治军-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前158-周亚夫治军-史料提要.md",
      "wiki/sources/前158-周亚夫治军-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhou_ya_fu_zhi_jun_historical_digest",
    ],
    outputEventFile: "event_zhou_ya_fu_zhi_jun_158_bce.json",
    outputStoryFile: "story-035-zhou-ya-fu-zhi-jun.json",
  },
  {
    storyId: "story_036_zhou_ping_wang_dong_qian",
    eventFile: "wiki/entities/events/前770-周平王东迁.md",
    childStoryFile: "wiki/synthesis/child-stories/前770-周平王东迁-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前770-周平王东迁-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前770-周平王东迁-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前770-周平王东迁-史料提要.md",
      "wiki/sources/前770-周平王东迁-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhou_ping_wang_dong_qian_historical_digest",
    ],
    outputEventFile: "event_zhou_ping_wang_dong_qian_770_bce.json",
    outputStoryFile: "story-036-zhou-ping-wang-dong-qian.json",
  },
  {
    storyId: "story_037_guan_bao_zhi_jiao",
    eventFile: "wiki/entities/events/前685-管鲍之交.md",
    childStoryFile: "wiki/synthesis/child-stories/前685-管鲍之交-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前685-管鲍之交-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前685-管鲍之交-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前685-管鲍之交-史料提要.md",
      "wiki/sources/前685-管鲍之交-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_guan_bao_zhi_jiao_historical_digest",
    ],
    outputEventFile: "event_guan_bao_zhi_jiao_685_bce.json",
    outputStoryFile: "story-037-guan-bao-zhi-jiao.json",
  },
  {
    storyId: "story_038_cao_gui_lun_zhan",
    eventFile: "wiki/entities/events/前684-曹刿论战.md",
    childStoryFile: "wiki/synthesis/child-stories/前684-曹刿论战-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前684-曹刿论战-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前684-曹刿论战-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前684-曹刿论战-史料提要.md",
      "wiki/sources/前684-曹刿论战-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_cao_gui_lun_zhan_historical_digest",
    ],
    outputEventFile: "event_cao_gui_lun_zhan_684_bce.json",
    outputStoryFile: "story-038-cao-gui-lun-zhan.json",
  },
  {
    storyId: "story_039_cao_mo_jie_qi_huan_gong",
    eventFile: "wiki/entities/events/前681-曹沫劫齐桓公.md",
    childStoryFile: "wiki/synthesis/child-stories/前681-曹沫劫齐桓公-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前681-曹沫劫齐桓公-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前681-曹沫劫齐桓公-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前681-曹沫劫齐桓公-史料提要.md",
      "wiki/sources/前681-曹沫劫齐桓公-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_cao_mo_jie_qi_huan_gong_historical_digest",
    ],
    outputEventFile: "event_cao_mo_jie_qi_huan_gong_681_bce.json",
    outputStoryFile: "story-039-cao-mo-jie-qi-huan-gong.json",
  },
  {
    storyId: "story_040_jia_tu_mie_guo",
    eventFile: "wiki/entities/events/前655-假途灭虢.md",
    childStoryFile: "wiki/synthesis/child-stories/前655-假途灭虢-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前655-假途灭虢-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前655-假途灭虢-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前655-假途灭虢-史料提要.md",
      "wiki/sources/前655-假途灭虢-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_jia_tu_mie_guo_historical_digest",
    ],
    outputEventFile: "event_jia_tu_mie_guo_655_bce.json",
    outputStoryFile: "story-040-jia-tu-mie-guo.json",
  },
  {
    storyId: "story_041_wu_gu_da_fu",
    eventFile: "wiki/entities/events/前655-五羖大夫.md",
    childStoryFile: "wiki/synthesis/child-stories/前655-五羖大夫-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前655-五羖大夫-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前655-五羖大夫-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前655-五羖大夫-史料提要.md",
      "wiki/sources/前655-五羖大夫-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wu_gu_da_fu_historical_digest",
    ],
    outputEventFile: "event_wu_gu_da_fu_655_bce.json",
    outputStoryFile: "story-041-wu-gu-da-fu.json",
  },
  {
    storyId: "story_042_qi_huan_gong_cheng_ba",
    eventFile: "wiki/entities/events/前651-齐桓公称霸.md",
    childStoryFile: "wiki/synthesis/child-stories/前651-齐桓公称霸-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前651-齐桓公称霸-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前651-齐桓公称霸-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前651-齐桓公称霸-史料提要.md",
      "wiki/sources/前651-齐桓公称霸-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_qi_huan_gong_cheng_ba_historical_digest",
    ],
    outputEventFile: "event_qi_huan_gong_cheng_ba_651_bce.json",
    outputStoryFile: "story-042-qi-huan-gong-cheng-ba.json",
  },
  {
    storyId: "story_043_chong_er_liu_wang",
    eventFile: "wiki/entities/events/前636-重耳流亡与介子推.md",
    childStoryFile: "wiki/synthesis/child-stories/前636-重耳流亡与介子推-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前636-重耳流亡与介子推-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前636-重耳流亡与介子推-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前636-重耳流亡与介子推-史料提要.md",
      "wiki/sources/前636-重耳流亡与介子推-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_chong_er_liu_wang_historical_digest",
    ],
    outputEventFile: "event_chong_er_liu_wang_636_bce.json",
    outputStoryFile: "story-043-chong-er-liu-wang.json",
  },
  {
    storyId: "story_044_cheng_pu_zhi_zhan",
    eventFile: "wiki/entities/events/前632-城濮之战.md",
    childStoryFile: "wiki/synthesis/child-stories/前632-城濮之战-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前632-城濮之战-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前632-城濮之战-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前632-城濮之战-史料提要.md",
      "wiki/sources/前632-城濮之战-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_cheng_pu_zhi_zhan_historical_digest",
    ],
    outputEventFile: "event_cheng_pu_zhi_zhan_632_bce.json",
    outputStoryFile: "story-044-cheng-pu-zhi-zhan.json",
  },
  {
    storyId: "story_045_yi_ming_jing_ren",
    eventFile: "wiki/entities/events/前611-一鸣惊人.md",
    childStoryFile: "wiki/synthesis/child-stories/前611-一鸣惊人-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前611-一鸣惊人-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前611-一鸣惊人-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前611-一鸣惊人-史料提要.md",
      "wiki/sources/前611-一鸣惊人-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_yi_ming_jing_ren_historical_digest",
    ],
    outputEventFile: "event_yi_ming_jing_ren_611_bce.json",
    outputStoryFile: "story-045-yi-ming-jing-ren.json",
  },
  {
    storyId: "story_046_chu_zhuang_wang_wen_ding",
    eventFile: "wiki/entities/events/前606-楚庄王问鼎.md",
    childStoryFile: "wiki/synthesis/child-stories/前606-楚庄王问鼎-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前606-楚庄王问鼎-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前606-楚庄王问鼎-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前606-楚庄王问鼎-史料提要.md",
      "wiki/sources/前606-楚庄王问鼎-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_chu_zhuang_wang_wen_ding_historical_digest",
    ],
    outputEventFile: "event_chu_zhuang_wang_wen_ding_606_bce.json",
    outputStoryFile: "story-046-chu-zhuang-wang-wen-ding.json",
  },
  {
    storyId: "story_047_zhao_shi_gu_er",
    eventFile: "wiki/entities/events/前597-赵氏孤儿.md",
    childStoryFile: "wiki/synthesis/child-stories/前597-赵氏孤儿-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前597-赵氏孤儿-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前597-赵氏孤儿-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前597-赵氏孤儿-史料提要.md",
      "wiki/sources/前597-赵氏孤儿-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhao_shi_gu_er_historical_digest",
    ],
    outputEventFile: "event_zhao_shi_gu_er_597_bce.json",
    outputStoryFile: "story-047-zhao-shi-gu-er.json",
  },
  {
    storyId: "story_048_lao_zi_chu_guan_wen_li",
    eventFile: "wiki/entities/events/前518-老子出关与孔子问礼.md",
    childStoryFile: "wiki/synthesis/child-stories/前518-老子出关与孔子问礼-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前518-老子出关与孔子问礼-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前518-老子出关与孔子问礼-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前518-老子出关与孔子问礼-史料提要.md",
      "wiki/sources/前518-老子出关与孔子问礼-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_lao_zi_chu_guan_wen_li_historical_digest",
    ],
    outputEventFile: "event_lao_zi_chu_guan_wen_li_518_bce.json",
    outputStoryFile: "story-048-lao-zi-chu-guan-wen-li.json",
  },
  {
    storyId: "story_049_zhuan_zhu_ci_wang_liao",
    eventFile: "wiki/entities/events/前515-专诸刺王僚.md",
    childStoryFile: "wiki/synthesis/child-stories/前515-专诸刺王僚-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前515-专诸刺王僚-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前515-专诸刺王僚-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前515-专诸刺王僚-史料提要.md",
      "wiki/sources/前515-专诸刺王僚-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zhuan_zhu_ci_wang_liao_historical_digest",
    ],
    outputEventFile: "event_zhuan_zhu_ci_wang_liao_515_bce.json",
    outputStoryFile: "story-049-zhuan-zhu-ci-wang-liao.json",
  },
  {
    storyId: "story_050_sun_wu_lian_bing",
    eventFile: "wiki/entities/events/前512-孙武练兵.md",
    childStoryFile: "wiki/synthesis/child-stories/前512-孙武练兵-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前512-孙武练兵-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前512-孙武练兵-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前512-孙武练兵-史料提要.md",
      "wiki/sources/前512-孙武练兵-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_sun_wu_lian_bing_historical_digest",
    ],
    outputEventFile: "event_sun_wu_lian_bing_512_bce.json",
    outputStoryFile: "story-050-sun-wu-lian-bing.json",
  },
  {
    storyId: "story_051_kong_zi_zhou_you_lie_guo",
    eventFile: "wiki/entities/events/前497-孔子周游列国.md",
    childStoryFile: "wiki/synthesis/child-stories/前497-孔子周游列国-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前497-孔子周游列国-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前497-孔子周游列国-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前497-孔子周游列国-史料提要.md",
      "wiki/sources/前497-孔子周游列国-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_kong_zi_zhou_you_lie_guo_historical_digest",
    ],
    outputEventFile: "event_kong_zi_zhou_you_lie_guo_497_bce.json",
    outputStoryFile: "story-051-kong-zi-zhou-you-lie-guo.json",
  },
  {
    storyId: "story_052_wo_xin_chang_dan",
    eventFile: "wiki/entities/events/前494-卧薪尝胆.md",
    childStoryFile: "wiki/synthesis/child-stories/前494-卧薪尝胆-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/前494-卧薪尝胆-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/前494-卧薪尝胆-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/前494-卧薪尝胆-史料提要.md",
      "wiki/sources/前494-卧薪尝胆-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wo_xin_chang_dan_historical_digest",
    ],
    outputEventFile: "event_wo_xin_chang_dan_494_bce.json",
    outputStoryFile: "story-052-wo-xin-chang-dan.json",
  },
  {
    storyId: "story_053_le_bu_si_shu",
    eventFile: "wiki/entities/events/264-乐不思蜀.md",
    childStoryFile: "wiki/synthesis/child-stories/264-乐不思蜀-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/264-乐不思蜀-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/264-乐不思蜀-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/264-乐不思蜀-史料提要.md",
      "wiki/sources/264-乐不思蜀-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_le_bu_si_shu_historical_digest",
    ],
    outputEventFile: "event_le_bu_si_shu_264_ce.json",
    outputStoryFile: "story-053-le-bu-si-shu.json",
  },
  {
    storyId: "story_054_he_bu_shi_rou_mi",
    eventFile: "wiki/entities/events/290-何不食肉糜.md",
    childStoryFile: "wiki/synthesis/child-stories/290-何不食肉糜-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/290-何不食肉糜-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/290-何不食肉糜-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/290-何不食肉糜-史料提要.md",
      "wiki/sources/290-何不食肉糜-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_he_bu_shi_rou_mi_historical_digest",
    ],
    outputEventFile: "event_he_bu_shi_rou_mi_290_ce.json",
    outputStoryFile: "story-054-he-bu-shi-rou-mi.json",
  },
  {
    storyId: "story_055_jia_hou_zhuan_quan",
    eventFile: "wiki/entities/events/291-贾后专权.md",
    childStoryFile: "wiki/synthesis/child-stories/291-贾后专权-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/291-贾后专权-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/291-贾后专权-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/291-贾后专权-史料提要.md",
      "wiki/sources/291-贾后专权-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_jia_hou_zhuan_quan_historical_digest",
    ],
    outputEventFile: "event_jia_hou_zhuan_quan_291_ce.json",
    outputStoryFile: "story-055-jia-hou-zhuan-quan.json",
  },
  {
    storyId: "story_056_ba_wang_zhi_luan",
    eventFile: "wiki/entities/events/300-八王之乱.md",
    childStoryFile: "wiki/synthesis/child-stories/300-八王之乱-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/300-八王之乱-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/300-八王之乱-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/300-八王之乱-史料提要.md",
      "wiki/sources/300-八王之乱-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_ba_wang_zhi_luan_historical_digest",
    ],
    outputEventFile: "event_ba_wang_zhi_luan_300_ce.json",
    outputStoryFile: "story-056-ba-wang-zhi-luan.json",
  },
  {
    storyId: "story_057_wang_dun_zhi_luan",
    eventFile: "wiki/entities/events/322-王敦之乱.md",
    childStoryFile: "wiki/synthesis/child-stories/322-王敦之乱-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/322-王敦之乱-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/322-王敦之乱-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/322-王敦之乱-史料提要.md",
      "wiki/sources/322-王敦之乱-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_wang_dun_zhi_luan_historical_digest",
    ],
    outputEventFile: "event_wang_dun_zhi_luan_322_ce.json",
    outputStoryFile: "story-057-wang-dun-zhi-luan.json",
  },
  {
    storyId: "story_058_huan_wen_bei_fa",
    eventFile: "wiki/entities/events/354-桓温北伐.md",
    childStoryFile: "wiki/synthesis/child-stories/354-桓温北伐-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/354-桓温北伐-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/354-桓温北伐-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/354-桓温北伐-史料提要.md",
      "wiki/sources/354-桓温北伐-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_huan_wen_bei_fa_historical_digest",
    ],
    outputEventFile: "event_huan_wen_bei_fa_354_ce.json",
    outputStoryFile: "story-058-huan-wen-bei-fa.json",
  },
  {
    storyId: "story_059_gui_yuan_tian_ju",
    eventFile: "wiki/entities/events/406-归园田居.md",
    childStoryFile: "wiki/synthesis/child-stories/406-归园田居-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/406-归园田居-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/406-归园田居-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/406-归园田居-史料提要.md",
      "wiki/sources/406-归园田居-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_gui_yuan_tian_ju_historical_digest",
    ],
    outputEventFile: "event_gui_yuan_tian_ju_406_ce.json",
    outputStoryFile: "story-059-gui-yuan-tian-ju.json",
  },
  {
    storyId: "story_060_chuan_shen_zhao_shi",
    eventFile: "wiki/entities/events/364-传神写照.md",
    childStoryFile: "wiki/synthesis/child-stories/364-传神写照-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/364-传神写照-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/364-传神写照-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/364-传神写照-史料提要.md",
      "wiki/sources/364-传神写照-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_chuan_shen_zhao_shi_historical_digest",
    ],
    outputEventFile: "event_chuan_shen_zhao_shi_364_ce.json",
    outputStoryFile: "story-060-chuan-shen-zhao-shi.json",
  },
  {
    storyId: "story_061_liu_yu_jian_song",
    eventFile: "wiki/entities/events/420-刘裕建宋.md",
    childStoryFile: "wiki/synthesis/child-stories/420-刘裕建宋-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/420-刘裕建宋-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/420-刘裕建宋-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/420-刘裕建宋-史料提要.md",
      "wiki/sources/420-刘裕建宋-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_liu_yu_jian_song_historical_digest",
    ],
    outputEventFile: "event_liu_yu_jian_song_420_ce.json",
    outputStoryFile: "story-061-liu-yu-jian-song.json",
  },
  {
    storyId: "story_062_chang_chou_liang_sha",
    eventFile: "wiki/entities/events/431-唱筹量沙.md",
    childStoryFile: "wiki/synthesis/child-stories/431-唱筹量沙-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/431-唱筹量沙-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/431-唱筹量沙-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/431-唱筹量沙-史料提要.md",
      "wiki/sources/431-唱筹量沙-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_chang_chou_liang_sha_historical_digest",
    ],
    outputEventFile: "event_chang_chou_liang_sha_431_ce.json",
    outputStoryFile: "story-062-chang-chou-liang-sha.json",
  },
  {
    storyId: "story_063_xiao_wen_di_qian_du_luo_yang",
    eventFile: "wiki/entities/events/494-孝文帝迁都洛阳.md",
    childStoryFile: "wiki/synthesis/child-stories/494-孝文帝迁都洛阳-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/494-孝文帝迁都洛阳-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/494-孝文帝迁都洛阳-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/494-孝文帝迁都洛阳-史料提要.md",
      "wiki/sources/494-孝文帝迁都洛阳-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_xiao_wen_di_qian_du_luo_yang_historical_digest",
    ],
    outputEventFile: "event_xiao_wen_di_qian_du_luo_yang_494_ce.json",
    outputStoryFile: "story-063-xiao-wen-di-qian-du-luo-yang.json",
  },
  {
    storyId: "story_064_xiao_dao_cheng_jian_nan_qi",
    eventFile: "wiki/entities/events/479-萧道成建南齐.md",
    childStoryFile: "wiki/synthesis/child-stories/479-萧道成建南齐-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/479-萧道成建南齐-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/479-萧道成建南齐-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/479-萧道成建南齐-史料提要.md",
      "wiki/sources/479-萧道成建南齐-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_xiao_dao_cheng_jian_nan_qi_historical_digest",
    ],
    outputEventFile: "event_xiao_dao_cheng_jian_nan_qi_479_ce.json",
    outputStoryFile: "story-064-xiao-dao-cheng-jian-nan-qi.json",
  },
  {
    storyId: "story_065_liang_wu_di_she_shen_tong_tai_si",
    eventFile: "wiki/entities/events/527-梁武帝舍身同泰寺.md",
    childStoryFile: "wiki/synthesis/child-stories/527-梁武帝舍身同泰寺-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/527-梁武帝舍身同泰寺-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/527-梁武帝舍身同泰寺-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/527-梁武帝舍身同泰寺-史料提要.md",
      "wiki/sources/527-梁武帝舍身同泰寺-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_liang_wu_di_she_shen_tong_tai_si_historical_digest",
    ],
    outputEventFile: "event_liang_wu_di_she_shen_tong_tai_si_527_ce.json",
    outputStoryFile: "story-065-liang-wu-di-she-shen-tong-tai-si.json",
  },
  {
    storyId: "story_066_hou_jing_zhi_luan",
    eventFile: "wiki/entities/events/548-侯景之乱.md",
    childStoryFile: "wiki/synthesis/child-stories/548-侯景之乱-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/548-侯景之乱-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/548-侯景之乱-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/548-侯景之乱-史料提要.md",
      "wiki/sources/548-侯景之乱-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_hou_jing_zhi_luan_historical_digest",
    ],
    outputEventFile: "event_hou_jing_zhi_luan_548_ce.json",
    outputStoryFile: "story-066-hou-jing-zhi-luan.json",
  },
  {
    storyId: "story_067_zu_chong_zhi_tui_suan_yuan_zhou_lv",
    eventFile: "wiki/entities/events/462-祖冲之推算圆周率.md",
    childStoryFile: "wiki/synthesis/child-stories/462-祖冲之推算圆周率-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/462-祖冲之推算圆周率-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/462-祖冲之推算圆周率-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/462-祖冲之推算圆周率-史料提要.md",
      "wiki/sources/462-祖冲之推算圆周率-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_zu_chong_zhi_tui_suan_yuan_zhou_lv_historical_digest",
    ],
    outputEventFile: "event_zu_chong_zhi_tui_suan_yuan_zhou_lv_462_ce.json",
    outputStoryFile: "story-067-zu-chong-zhi-tui-suan-yuan-zhou-lv.json",
  },
  {
    storyId: "story_068_chen_hou_zhu_wang_guo",
    eventFile: "wiki/entities/events/589-陈后主亡国.md",
    childStoryFile: "wiki/synthesis/child-stories/589-陈后主亡国-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/589-陈后主亡国-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/589-陈后主亡国-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/589-陈后主亡国-史料提要.md",
      "wiki/sources/589-陈后主亡国-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_chen_hou_zhu_wang_guo_historical_digest",
    ],
    outputEventFile: "event_chen_hou_zhu_wang_guo_589_ce.json",
    outputStoryFile: "story-068-chen-hou-zhu-wang-guo.json",
  },
  {
    storyId: "story_069_jia_si_xie_yu_qi_min_yao_shu",
    eventFile: "wiki/entities/events/533-贾思勰与《齐民要术》.md",
    childStoryFile: "wiki/synthesis/child-stories/533-贾思勰与《齐民要术》-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/533-贾思勰与《齐民要术》-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/533-贾思勰与《齐民要术》-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/533-贾思勰与《齐民要术》-史料提要.md",
      "wiki/sources/533-贾思勰与《齐民要术》-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_jia_si_xie_yu_qi_min_yao_shu_historical_digest",
    ],
    outputEventFile: "event_jia_si_xie_yu_qi_min_yao_shu_533_ce.json",
    outputStoryFile: "story-069-jia-si-xie-yu-qi-min-yao-shu.json",
  },
  {
    storyId: "story_070_li_dao_yuan_zhuan_xie_shui_jing_zhu",
    eventFile: "wiki/entities/events/515-郦道元撰写《水经注》.md",
    childStoryFile: "wiki/synthesis/child-stories/515-郦道元撰写《水经注》-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/515-郦道元撰写《水经注》-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/515-郦道元撰写《水经注》-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/515-郦道元撰写《水经注》-史料提要.md",
      "wiki/sources/515-郦道元撰写《水经注》-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_li_dao_yuan_zhuan_xie_shui_jing_zhu_historical_digest",
    ],
    outputEventFile: "event_li_dao_yuan_zhuan_xie_shui_jing_zhu_515_ce.json",
    outputStoryFile: "story-070-li-dao-yuan-zhuan-xie-shui-jing-zhu.json",
  },
  {
    storyId: "story_071_yang_jian_cheng_di_jian_sui",
    eventFile: "wiki/entities/events/581-杨坚称帝建隋.md",
    childStoryFile: "wiki/synthesis/child-stories/581-杨坚称帝建隋-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/581-杨坚称帝建隋-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/581-杨坚称帝建隋-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/581-杨坚称帝建隋-史料提要.md",
      "wiki/sources/581-杨坚称帝建隋-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_yang_jian_cheng_di_jian_sui_historical_digest",
    ],
    outputEventFile: "event_yang_jian_cheng_di_jian_sui_581_ce.json",
    outputStoryFile: "story-071-yang-jian-cheng-di-jian-sui.json",
  },
  {
    storyId: "story_072_yang_guang_duo_wei",
    eventFile: "wiki/entities/events/604-杨广夺位.md",
    childStoryFile: "wiki/synthesis/child-stories/604-杨广夺位-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/604-杨广夺位-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/604-杨广夺位-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/604-杨广夺位-史料提要.md",
      "wiki/sources/604-杨广夺位-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_yang_guang_duo_wei_historical_digest",
    ],
    outputEventFile: "event_yang_guang_duo_wei_604_ce.json",
    outputStoryFile: "story-072-yang-guang-duo-wei.json",
  },
  {
    storyId: "story_073_sui_yang_di_xiu_da_yun_he",
    eventFile: "wiki/entities/events/605-隋炀帝修大运河.md",
    childStoryFile: "wiki/synthesis/child-stories/605-隋炀帝修大运河-age7.md",
    parentNoteFile: "wiki/synthesis/parent-notes/605-隋炀帝修大运河-家长说明.md",
    mapLayerFile: "wiki/entities/map-layers/605-隋炀帝修大运河-地图计划.md",
    sourcePageFiles: [
      "wiki/sources/605-隋炀帝修大运河-史料提要.md",
      "wiki/sources/605-隋炀帝修大运河-小星星讲述.md",
    ],
    requiredMapSourceIds: [
      "source_sui_yang_di_xiu_da_yun_he_historical_digest",
    ],
    outputEventFile: "event_sui_yang_di_xiu_da_yun_he_605_ce.json",
    outputStoryFile: "story-073-sui-yang-di-xiu-da-yun-he.json",
  },
];

const require = createRequire(import.meta.url);

// 中国全景默认视野：[west, south, east, north]，map-layer 缺 map_bounds 时使用。
const DEFAULT_MAP_BOUNDS = [78.0, 15.5, 132.0, 44.5];

function loadZod() {
  const lookupPaths = [
    path.join(ROOT, "node_modules"),
    process.env.NODE_PATH,
    process.env.CODEX_NODE_MODULES,
    "/Users/mialiu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules",
  ].filter((value): value is string => Boolean(value));

  for (const lookupPath of lookupPaths) {
    try {
      const resolved = require.resolve("zod", { paths: [lookupPath] });
      return require(resolved);
    } catch {
      // Try next candidate.
    }
  }

  try {
    return require("zod");
  } catch {
    throw new Error(
      "Unable to load Zod. Install it locally or make it available via NODE_PATH before running export.",
    );
  }
}

const { z } = loadZod();

const stringArraySchema = z.array(z.string().min(1));

const eventFrontmatterSchema = z.object({
  type: z.literal("event"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: z.string().min(1),
  source_refs: stringArraySchema.min(1),
  year: z.number().int(),
  period: z.string().min(1),
  era: z.string().min(1),
  event_type: z.string().min(1),
  factions: stringArraySchema,
  people: stringArraySchema.min(1),
  places: stringArraySchema.min(1),
  content_mode: z.string().min(1),
  child_ready: z.boolean(),
  map_required: z.boolean(),
  certainty: z.enum(["high", "medium", "low"]),
  sources: stringArraySchema.min(1),
  causes: stringArraySchema.optional(),
  effects: stringArraySchema.optional(),
});

const childStoryFrontmatterSchema = z.object({
  type: z.literal("child_story"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: z.string().min(1),
  source_refs: stringArraySchema.min(1),
  event: z.string().min(1),
  age_level: z.number().int(),
  content_mode: z.string().min(1),
  child_ready: z.boolean(),
  tags: z.array(z.string().min(1)).min(1),
});

const parentNoteFrontmatterSchema = z.object({
  type: z.literal("parent_note"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: z.string().min(1),
  source_refs: stringArraySchema.min(1),
  event: z.string().min(1),
});

// Phase 2 · 故事地图参考审定绑定（PLAN V3 §2/§3/§7 夜间变体）。
// map_ref 由 wiki 在地图计划 frontmatter 以扁平 map_ref_* 键维护（现有
// frontmatter 解析器为扁平结构），导出时组装为嵌套 map_ref 对象透传至
// story JSON。status="proposed" = 候选待人工审定（不作正式地图激活，手绘
// 回退）；status="approved" = 人工批准（须非空理由 + 可校验版本），批准后
// 无需改码激活。候选不含 AI 审定理由；rationale 由人工填写。
const mapRefOutputSchema = z.object({
  snapshot_id: z.string().min(1),
  rationale: z.string(),
  status: z.enum(["proposed", "approved"]),
  data_version: z.object({
    index_sha256: z.string().optional(),
    snapshot_sha256: z.string().optional(),
    adapter_version: z.string().optional(),
  }).optional(),
}).optional();

const mapLayerFrontmatterSchema = z.object({
  type: z.literal("map_layer"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: z.string().min(1),
  source_refs: stringArraySchema.min(1),
  year: z.number().int(),
  event: z.string().min(1),
  display_type: z.string().min(1),
  certainty: z.enum(["high", "medium", "low"]),
  geojson_file: z.string(),
  map_bounds: z.preprocess(
    (value) => (Array.isArray(value) ? value.map((item) => Number(item)) : value),
    z.array(z.number()).length(4).optional(),
  ),
  related_factions: stringArraySchema,
  related_places: stringArraySchema,
  map_ref_snapshot_id: z.string().optional(),
  map_ref_rationale: z.string().optional(),
  map_ref_status: z.enum(["proposed", "approved"]).optional(),
  map_ref_index_sha256: z.string().optional(),
  map_ref_snapshot_sha256: z.string().optional(),
  map_ref_adapter_version: z.string().optional(),
});

const factionFrontmatterSchema = z.object({
  type: z.literal("faction"),
  id: z.string().min(1),
  title: z.string().min(1),
  name: z.string().min(1),
  review_status: z.string().min(1),
  color: z.string().min(1),
  source_refs: stringArraySchema.min(1),
});

const placeFrontmatterSchema = z.object({
  type: z.literal("place"),
  id: z.string().min(1),
  title: z.string().min(1),
  name: z.string().min(1),
  review_status: z.string().min(1),
  certainty: z.enum(["high", "medium", "low"]),
  source_refs: stringArraySchema.min(1),
  lat: z.number(),
  lng: z.number(),
  map_label: z.string().min(1),
});

const personFrontmatterSchema = z.object({
  type: z.literal("person"),
  id: z.string().min(1),
  title: z.string().min(1),
  name: z.string().min(1),
  review_status: z.string().min(1),
  roles: stringArraySchema.min(1),
  source_refs: stringArraySchema.min(1),
});

type NarrationStatus = "recorded" | "placeholder" | "unknown";

const sourceFrontmatterSchema = z.object({
  type: z.literal("source"),
  id: z.string().min(1),
  title: z.string().min(1),
  created: z.string().min(1),
  updated: z.string().min(1),
  review_status: z.string().min(1),
  source_refs: stringArraySchema.min(1),
  content_mode: z.string().min(1),
  child_ready: z.boolean(),
  narration_status: z.enum(["recorded", "placeholder", "unknown"]).optional(),
  sources: stringArraySchema.min(1),
});

const storyBundleSchema = z.object({
  story_id: z.string().min(1),
  tags: z.array(z.string().min(1)).min(1),
  review_status: z.string().min(1),
  // narration_status：真实口述状态，从「小星星讲述」source 正文编译。
  // recorded = 已有真实转写；placeholder = 占位待回填；unknown = 无法判定。
  // 与 timeline 的 story_status（recorded/planned=是否有故事包/可打开）分离。
  narration_status: z.enum(["recorded", "placeholder", "unknown"]).default("unknown"),
  timeline: z.object({
    year: z.number().int(),
    label: z.string().min(1),
    lesson: z.string().min(1),
  }),
  event: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    type: z.string().min(1),
    year: z.number().int(),
    result: z.string().min(1),
    importance: z.string().min(1),
  }),
  sources: z.object({
    page_ids: stringArraySchema.min(1),
    raw_files: stringArraySchema.min(1),
    bibliography: stringArraySchema.min(1),
  }),
  people: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      role: z.string().min(1),
    }),
  ),
  factions: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      color: z.string().min(1),
    }),
  ),
  places: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      certainty: z.enum(["high", "medium", "low"]),
      lat: z.number(),
      lng: z.number(),
      map_label: z.string().min(1),
    }),
  ),
  child_story: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
  }),
  panel: z.object({
    child_spotlight: z.string().min(1),
    year_tags: z.array(z.string().min(1)).min(1),
    map_focus: z.array(z.string().min(1)).min(1),
    reading_keys: z.array(
      z.object({
        label: z.string().min(1),
        value: z.string().min(1),
      }),
    ).min(1),
    memory_anchors: z.array(z.string().min(1)).min(1),
    parent_prompt: z.array(z.string().min(1)).min(1),
    source_boundary: z.array(z.string().min(1)).min(1),
  }),
  narration_flow: z.array(
    z.object({
      label: z.string().min(1),
      value: z.string().min(1),
    }),
  ).min(1),
  scene: z.object({
    deck: z.string().min(1),
    map_headline: z.string().min(1),
    map_headline_en: z.string().min(1),
    meta_label: z.string().min(1),
    caption: z.string().min(1),
    // 按需叠加的历史政权边界（public/data/historical/<id>.geojson）。
    // null = 纯净 8 大区底座（传记类故事）；有值 = 战争/割据故事淡入政权色块。
    overlay_boundary: z.enum(["chuhan", "sanguo"]).nullable().optional(),
    bounds: z.array(z.number()).length(4),
    annotations: z.array(
      z.object({
        kind: z.enum(["region", "disturbance"]),
        label: z.string().min(1),
        left: z.string().optional(),
        right: z.string().optional(),
        top: z.string().optional(),
        bottom: z.string().optional(),
      }),
    ),
    legend: z.array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
      }),
    ),
    markers: z.array(
      z.object({
        place_id: z.string().min(1),
        subtitle: z.string().min(1),
        kind: z.enum(["capital", "uprising"]),
      }),
    ),
    geojson: z.object({
      type: z.literal("FeatureCollection"),
      features: z.array(z.object({}).passthrough()),
    }),
  }),
  map_plan: z.object({
    id: z.string().min(1),
    display_type: z.string().min(1),
    certainty: z.enum(["high", "medium", "low"]),
    map_ref: mapRefOutputSchema,
  }),
});

const timelineRailSchema = z.object({
  milestones: z.array(
    z.object({
      // 持久身份：在课程源维护，修改标题/年份/重排不改变身份。
      // 禁止凭年份标题派生（旧 ms-{year}-{label} 方案已废弃）。
      milestone_id: z.string().min(1),
      // render_key：唯一渲染键（React key），等于 milestone_id（全部唯一）。
      render_key: z.string().min(1),
      year: z.number().int(),
      period: z.string().min(1),
      label: z.string().min(1),
      note: z.string().min(1),
      lesson: z.string().min(1),
      story_id: z.string().nullable(),
      story_status: z.enum(["recorded", "planned"]),
      narration_status: z.enum(["recorded", "placeholder", "unknown"]).default("unknown"),
      region_id: z.string().nullable().default(null),
      duplicate: z.boolean().default(false),
      duplicate_index: z.number().int().min(0).default(0),
      duplicate_count: z.number().int().min(1).default(1),
    }),
  ).min(1),
});

const eventBundleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  year: z.number().int(),
  period: z.string().min(1),
  era: z.string().min(1),
  type: z.string().min(1),
  review_status: z.string().min(1),
  source_refs: z.array(z.string()).min(1),
  sources: z.object({
    page_ids: stringArraySchema.min(1),
    raw_files: stringArraySchema.min(1),
    bibliography: stringArraySchema.min(1),
  }),
  people: z.array(z.string()).min(1),
  factions: z.array(z.string()),
  places: z.array(z.string()).min(1),
  result: z.string().min(1),
  importance: z.string().min(1),
  child_summary: z.string().min(1),
  questions: z.array(z.string()).min(1),
  map_plan_id: z.string().min(1),
  child_story_id: z.string().min(1),
  parent_note_id: z.string().min(1),
});

// ===== 诗与人物足迹（spec 0001 §3.1 / §3.2）=====
// 诗不是故事包：不进 STORY_CONFIGS、不占时间线里程碑（ADR 0003）。
// 足迹只由可辩护站点构成（ADR 0004）；站点年份与地点分两个可信度（ADR 0002）。
const footprintCertaintySchema = z.enum(["high", "medium", "low"]);

const footprintPlaceSchema = z.object({
  place_id: z.string().min(1),
  name: z.string().min(1),
  lng: z.number(),
  lat: z.number(),
});

const poemOutputSchema = z.object({
  poem_id: z.string().min(1),
  title: z.string().min(1),
  author_id: z.string().min(1),
  author_name: z.string().min(1),
  base_text: z.string().min(1),
  lines: z.array(z.string().min(1)).min(1),
  tags: z.array(z.string().min(1)).min(1),
  // 年份与年份可信度由诗目与系年表回填（SPEC 0005）；写作地与地点可信度
  // 只由人物页「## 足迹」的站点行提供——非站诗不编造地点可信度。
  writing_year: z.number().int().optional(),
  year_certainty: footprintCertaintySchema.optional(),
  writing_place: z
    .object({
      place_id: z.string().min(1),
      name: z.string().min(1),
      modern_location: z.string(),
      lng: z.number(),
      lat: z.number(),
    })
    .optional(),
  place_certainty: footprintCertaintySchema.optional(),
});

const footprintStopSchema = z.object({
  order: z.number().int().min(1),
  year: z.number().int(),
  year_certainty: footprintCertaintySchema,
  kind: z.enum(["poem", "narrative"]),
  poem_id: z.string().min(1).nullable(),
  line: z.string().min(1),
  place: footprintPlaceSchema,
  place_certainty: footprintCertaintySchema,
  connects: z.boolean(),
});

const footprintRouteFeatureSchema = z
  .object({
    type: z.literal("Feature"),
    properties: z.object({ segment: z.enum(["solid", "dashed"]) }),
    // 只允许 LineString / MultiLineString，禁止 Polygon（套娃色块事故根因）。
    geometry: z
      .object({
        type: z.enum(["LineString", "MultiLineString"]),
      })
      .passthrough(),
  })
  .passthrough();

const personOutputSchema = z.object({
  person_id: z.string().min(1),
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)),
  search_keys: z.array(z.string().min(1)).min(1),
  lifespan: z.string().min(1),
  dynasty_label: z.string().min(1),
  has_footprint: z.boolean(),
  poem_ids: z.array(z.string().min(1)),
  stops: z.array(footprintStopSchema),
  route: z.object({
    type: z.literal("FeatureCollection"),
    features: z.array(footprintRouteFeatureSchema),
  }),
});

function parseScalar(rawValue: string): FrontmatterValue {
  const value = rawValue.trim();
  if (value === "") return "";
  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "[]") return [];
  if (value.startsWith("[") && value.endsWith("]")) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];

    const items: string[] = [];
    let current = "";
    let quote: '"' | "'" | null = null;

    for (let index = 0; index < inner.length; index += 1) {
      const character = inner[index];

      if ((character === '"' || character === "'") && (index === 0 || inner[index - 1] !== "\\")) {
        if (quote === character) {
          quote = null;
        } else if (quote === null) {
          quote = character;
        }
        current += character;
        continue;
      }

      if (character === "," && quote === null) {
        const parsed = parseScalar(current);
        if (typeof parsed !== "string") {
          items.push(String(parsed));
        } else if (parsed.trim()) {
          items.push(parsed.trim());
        }
        current = "";
        continue;
      }

      current += character;
    }

    const parsed = parseScalar(current);
    if (typeof parsed !== "string") {
      items.push(String(parsed));
    } else if (parsed.trim()) {
      items.push(parsed.trim());
    }

    return items.map((item) => item.trim());
  }
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseFrontmatter(markdown: string): { frontmatter: FrontmatterRecord; body: string } {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    throw new Error("Missing frontmatter block.");
  }

  const [, rawFrontmatter, body] = match;
  const frontmatter: FrontmatterRecord = {};
  let currentArrayKey: string | null = null;

  for (const rawLine of rawFrontmatter.split("\n")) {
    if (!rawLine.trim()) continue;

    const arrayItemMatch = rawLine.match(/^\s*-\s+(.*)$/);
    if (arrayItemMatch) {
      if (!currentArrayKey || !Array.isArray(frontmatter[currentArrayKey])) {
        throw new Error(`Array item found without active array key: "${rawLine}"`);
      }
      (frontmatter[currentArrayKey] as string[]).push(String(parseScalar(arrayItemMatch[1])));
      continue;
    }

    const keyValueMatch = rawLine.match(/^([A-Za-z0-9_-]+):(?:\s*(.*))?$/);
    if (!keyValueMatch) {
      throw new Error(`Unsupported frontmatter syntax: "${rawLine}"`);
    }

    const [, key, rawValue = ""] = keyValueMatch;
    const parsedValue = parseScalar(rawValue);

    if (rawValue.trim() === "") {
      frontmatter[key] = [];
      currentArrayKey = key;
    } else {
      frontmatter[key] = parsedValue;
      currentArrayKey = null;
    }
  }

  return { frontmatter, body };
}

function parseMarkdownSections(markdownBody: string): Map<string, string> {
  const sections = new Map<string, string>();
  const lines = markdownBody.split("\n");
  let currentHeading = "__intro__";
  let buffer: string[] = [];

  const flush = () => {
    sections.set(currentHeading, buffer.join("\n").trim());
  };

  for (const line of lines) {
    const headingMatch = line.match(/^##\s+(.+)$/);
    if (headingMatch) {
      flush();
      currentHeading = headingMatch[1].trim();
      buffer = [];
      continue;
    }
    if (line.startsWith("# ")) continue;
    buffer.push(line);
  }

  flush();
  return sections;
}

function extractListItems(sectionText: string): string[] {
  return sectionText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- ") || /^\d+\.\s+/.test(line))
    .map((line) => line.replace(/^-\s+/, "").replace(/^\d+\.\s+/, "").trim())
    .filter(Boolean);
}

function compactText(sectionText: string): string {
  const bullets = extractListItems(sectionText);
  if (bullets.length > 0) return bullets.join("；");
  return sectionText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
}

function extractParagraphText(sectionText: string): string {
  return sectionText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => Boolean(line) && !line.startsWith("- ") && !/^\d+\.\s+/.test(line))
    .join(" ");
}

function extractFirstSentence(sectionText: string): string {
  return extractParagraphText(sectionText).replace(/^["“]|["”]$/g, "").trim();
}

function extractKeyValueItems(sectionText: string): Array<{ label: string; value: string }> {
  return extractListItems(sectionText)
    .map((item) => {
      const [label, value] = item.split("｜").map((part) => part.trim());
      if (!label || !value) return null;
      return { label, value };
    })
    .filter((item): item is { label: string; value: string } => Boolean(item));
}

function extractSingleValue(sectionText: string): string {
  return (
    extractParagraphText(sectionText) ||
    extractListItems(sectionText)[0] ||
    compactText(sectionText)
  ).trim();
}

function extractLegendItems(sectionText: string): Array<{ key: string; label: string }> {
  return extractListItems(sectionText)
    .map((item) => {
      const [key, label] = item.split("｜").map((part) => part.trim());
      if (!key || !label) return null;
      return { key, label };
    })
    .filter((item): item is { key: string; label: string } => Boolean(item));
}

type SceneMarker = {
  place_id: string;
  subtitle: string;
  kind: "capital" | "uprising";
};

function extractSceneMarkerItems(sectionText: string): SceneMarker[] {
  return extractListItems(sectionText)
    .map((item) => {
      const [placeId, subtitle, kindRaw] = item.split("｜").map((part) => part.trim());
      if (!placeId || !subtitle || !kindRaw) return null;
      if (kindRaw !== "capital" && kindRaw !== "uprising") {
        throw new Error(`Unsupported scene marker kind: ${kindRaw}`);
      }
      return { place_id: placeId, subtitle, kind: kindRaw };
    })
    .filter((item): item is SceneMarker => Boolean(item));
}

function extractSceneGeojson(sectionText: string): {
  type: "FeatureCollection";
  features: Array<Record<string, unknown>>;
} {
  const codeBlockMatch = sectionText.match(/```json\n([\s\S]*?)\n```/);
  if (!codeBlockMatch) {
    throw new Error("Scene geojson section missing ```json code block.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(codeBlockMatch[1]);
  } catch (error) {
    throw new Error(`Scene geojson JSON.parse failed: ${(error as Error).message}`);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { type?: unknown }).type !== "FeatureCollection" ||
    !Array.isArray((parsed as { features?: unknown }).features)
  ) {
    throw new Error("Scene geojson must be a GeoJSON FeatureCollection with a features array.");
  }

  return parsed as { type: "FeatureCollection"; features: Array<Record<string, unknown>> };
}

function extractAnnotationItems(sectionText: string): Array<{
  kind: "region" | "disturbance";
  label: string;
  left?: string;
  right?: string;
  top?: string;
  bottom?: string;
}> {
  return extractListItems(sectionText)
    .map((item) => {
      const [kindRaw, label, positionRaw] = item.split("｜").map((part) => part.trim());
      if (!kindRaw || !label) return null;
      if (kindRaw !== "region" && kindRaw !== "disturbance") {
        throw new Error(`Unsupported annotation kind: ${kindRaw}`);
      }

      const annotation: {
        kind: "region" | "disturbance";
        label: string;
        left?: string;
        right?: string;
        top?: string;
        bottom?: string;
      } = { kind: kindRaw, label };

      if (positionRaw) {
        for (const part of positionRaw.split(";")) {
          const [positionKey, positionValue] = part.split(":").map((segment) => segment.trim());
          if (!positionKey || !positionValue) continue;
          if (positionKey === "left" || positionKey === "right" || positionKey === "top" || positionKey === "bottom") {
            annotation[positionKey] = positionValue;
          }
        }
      }

      return annotation;
    })
    .filter(
      (
        item,
      ): item is {
        kind: "region" | "disturbance";
        label: string;
        left?: string;
        right?: string;
        top?: string;
        bottom?: string;
      } => Boolean(item),
    );
}

function stripWikiMarkup(value: string): string {
  return value.replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_match, target, _pipe, alias) => {
    return alias ?? target;
  }).trim();
}

const SOURCE_BOUNDARY_HEADINGS = [
  "正史与文学区分",
  "正史 / 文学区分",
  "史料边界",
  "典故出处与史料分层（重要）",
] as const;

function cleanBoundaryLine(value: string): string {
  const withoutTrailingWikiPointer = value.replace(
    /(?:[（(]?\s*(?:参见|详见|参看)\s*\[\[[^\]]+\]\]\s*[）)]?[。；;]?)\s*$/g,
    "",
  );
  return stripWikiMarkup(withoutTrailingWikiPointer)
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

function narrowBoundarySubsection(sectionText: string): string {
  const subsections = new Map<string, string>();
  let currentHeading: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (currentHeading) {
      subsections.set(currentHeading, buffer.join("\n").trim());
    }
  };

  for (const line of sectionText.split("\n")) {
    const subMatch = line.match(/^###\s+(.+)$/);
    if (subMatch) {
      flush();
      currentHeading = subMatch[1].trim();
      buffer = [];
      continue;
    }
    if (currentHeading) buffer.push(line);
  }
  flush();

  for (const heading of SOURCE_BOUNDARY_HEADINGS) {
    const sub = subsections.get(heading);
    if (sub && sub.trim().length > 0) return sub;
  }
  return sectionText;
}

function extractBoundaryLines(sectionText: string): string[] {
  const bullets = extractListItems(sectionText).map(cleanBoundaryLine).filter(Boolean);
  if (bullets.length > 0) return bullets;

  return sectionText
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => Boolean(line) && !/^#{1,6}\s/.test(line))
        .map((line) => line.replace(/^>\s*/, "").trim())
        .filter(Boolean)
        .join(" "),
    )
    .map(cleanBoundaryLine)
    .filter(Boolean);
}

function extractSourceBoundary(sections: Map<string, string>): string[] {
  const collected: string[] = [];
  const seen = new Set<string>();
  for (const heading of SOURCE_BOUNDARY_HEADINGS) {
    const raw = sections.get(heading);
    if (!raw || !raw.trim()) continue;
    const narrowed = narrowBoundarySubsection(raw);
    for (const item of extractBoundaryLines(narrowed)) {
      if (!seen.has(item)) {
        seen.add(item);
        collected.push(item);
      }
    }
  }
  return collected;
}

function parseMarkdownTable(markdownBody: string): Array<Record<string, string>> {
  const tableLines = markdownBody
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));

  if (tableLines.length < 3) {
    throw new Error("Timeline table not found or incomplete.");
  }

  const cells = (line: string) =>
    line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());

  const headers = cells(tableLines[0]);
  const rows = tableLines.slice(2);

  return rows.map((row) => {
    const values = cells(row);
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = values[index] ?? "";
    });
    return record;
  });
}

async function readMarkdownPage(pagePath: string, rootDir: string = ROOT) {
  const absolutePath = path.join(rootDir, pagePath);
  const content = await readFile(absolutePath, "utf8");
  const { frontmatter, body } = parseFrontmatter(content);
  return { absolutePath, frontmatter, body, sections: parseMarkdownSections(body) };
}

function failWithContext(label: string, error: unknown): never {
  if (error instanceof z.ZodError) {
    const message = error.issues
      .map((issue: { path: Array<string | number>; message: string }) => {
        return `${label}: ${issue.path.join(".") || "(root)"} ${issue.message}`;
      })
      .join("\n");
    throw new Error(message);
  }

  if (error instanceof Error) {
    throw new Error(`${label}: ${error.message}`);
  }

  throw new Error(`${label}: ${String(error)}`);
}

function stableOrder<T>(items: T[], getKey: (item: T) => string): T[] {
  return [...items].sort((a, b) => getKey(a).localeCompare(getKey(b), "zh-Hans-CN"));
}

const NON_ANCHOR_CLASSIC_PATTERNS: RegExp[] = [
  /^(女儿口述|儿童口述|孩子口述|小星星讲述|家长讲述|家长说明|亲子讲义|亲子讲述|亲子讲述提纲|亲子共读|儿童改写|项目来源规划)$/,
  /(女儿|儿童|孩子|小星星)口述|家长(讲述|说明)|亲子(讲义|讲述|共读)/,
  /[\\/]/,
  /\.(md|markdown|pdf|txt|json|csv|yaml|yml)$/i,
  /漫画世说新语|世说新语来了|歪歪兔|戴建业|果麦|三全本|全注全译|中华书局|精装典藏版|轻松读懂小古文|小学生必背|75\+80|^底本\s*p\./i,
  /藏在地图里的史记|写给孩子的[〈《<]?史记[〉》>]?|天子与诸侯|谋臣与名相|国难思良将|诸子与百家|士人的绝唱|孙立权|李大成|卢丽艳|刘鹤|麦芽文化|陈曦|周旻|韩兆琦|张大可|丁德科|杨照|商务印书馆|吉林出版集团|史记通解|史记百讲/,
];

function compactEditionKey(value: string): string {
  return value
    .replace(/[\s·・《》「」『』]/g, "")
    .trim()
    .toLowerCase();
}

async function loadRegisteredReadingEditions(rootDir: string): Promise<Set<string>> {
  const editions = new Set<string>();
  let page: Awaited<ReturnType<typeof readMarkdownPage>>;
  try {
    page = await readMarkdownPage("wiki/sources/历史来源总表.md", rootDir);
  } catch {
    return editions;
  }

  const anchorClassics = new Set<string>();
  for (const [heading, text] of page.sections) {
    if (!heading.startsWith("一、")) continue;
    for (const match of text.matchAll(/《([^《》]+)》/g)) {
      const title = match[1].trim();
      if (title) anchorClassics.add(title);
    }
  }

  for (const [heading, text] of page.sections) {
    if (!heading.startsWith("二、")) continue;
    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      if (!line.startsWith("|")) continue;
      const firstCell = line.split("|")[1]?.trim() ?? "";
      if (!firstCell || firstCell === "共读读本" || firstCell === "底本名称" || /^:?-+/.test(firstCell)) {
        continue;
      }
      editions.add(firstCell);
      editions.add(compactEditionKey(firstCell));
      for (const match of firstCell.matchAll(/《([^《》]+)》/g)) {
        const inner = match[1].trim();
        if (!inner || anchorClassics.has(inner)) continue;
        editions.add(inner);
        editions.add(compactEditionKey(inner));
        const stem = inner.split(/[！!：:（(]/)[0]?.trim() ?? "";
        if (stem && !anchorClassics.has(stem)) {
          editions.add(stem);
          editions.add(compactEditionKey(stem));
        }
      }
    }
  }

  return editions;
}

function expandClassicRef(rawRef: string): string[] {
  const trimmed = rawRef.trim().replace(/・/g, "·");
  if (!trimmed) return [];

  if (/^(?:《[^《》]+》[、，,\s]*){2,}$/.test(trimmed)) {
    return [...trimmed.matchAll(/《([^《》]+)》/g)]
      .map((match) => match[1].trim())
      .filter(Boolean);
  }

  const singleWrapped = trimmed.match(/^《([^《》]+)》((?:（[^）]+）|\([^)]+\))?)$/);
  if (singleWrapped) {
    return [`${singleWrapped[1].trim()}${singleWrapped[2].trim()}`];
  }

  return [trimmed];
}

function isAnchorClassicRef(ref: string, readingEditions: Set<string>): boolean {
  if (!ref || ref.startsWith("source_")) return false;
  if (readingEditions.has(ref) || readingEditions.has(compactEditionKey(ref))) {
    return false;
  }
  return !NON_ANCHOR_CLASSIC_PATTERNS.some((pattern) => pattern.test(ref));
}

function buildAnchorBibliography(rawRefs: string[], readingEditions: Set<string>): string[] {
  const candidates = uniqueStrings(
    rawRefs
      .filter((ref) => !ref.startsWith("source_"))
      .flatMap(expandClassicRef)
      .filter((ref) => isAnchorClassicRef(ref, readingEditions)),
  );
  return candidates.filter(
    (item) => !candidates.some((other) => other !== item && other.startsWith(`${item}·`)),
  );
}

function uniqueStrings(items: string[]): string[] {
  return [...new Set(items)].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
}

async function assertFileExists(label: string, filePath: string) {
  try {
    await access(filePath);
  } catch {
    throw new Error(`${label}: missing file ${filePath}`);
  }
}

async function readEntityPages(
  ids: string[],
  fileMap: Record<string, string>,
  label: string,
  rootDir: string = ROOT,
) {
  return Promise.all(
    ids.map(async (id) => {
      const fileName = fileMap[id];
      if (!fileName) {
        throw new Error(`No file mapping configured for ${label} ${id}.`);
      }
      return readMarkdownPage(fileName, rootDir);
    }),
  );
}

async function compileStory(
  config: StoryCompileConfig,
  timelineRows: Array<Record<string, string>>,
  outputDir: string,
  rootDir: string = ROOT,
  readingEditions: Set<string> = new Set(),
) {
  const [eventPage, childStoryPage, parentNotePage, mapLayerPage, ...sourcePageDocs] =
    await Promise.all([
      readMarkdownPage(config.eventFile, rootDir),
      readMarkdownPage(config.childStoryFile, rootDir),
      readMarkdownPage(config.parentNoteFile, rootDir),
      readMarkdownPage(config.mapLayerFile, rootDir),
      ...config.sourcePageFiles.map((file) => readMarkdownPage(file, rootDir)),
    ]);

  const event = eventFrontmatterSchema.parse(eventPage.frontmatter);
  const childStory = childStoryFrontmatterSchema.parse(childStoryPage.frontmatter);
  const parentNote = parentNoteFrontmatterSchema.parse(parentNotePage.frontmatter);
  const mapLayer = mapLayerFrontmatterSchema.parse(mapLayerPage.frontmatter);
  const parsedSourceDocs = sourcePageDocs.map((page) => ({
    page,
    fm: sourceFrontmatterSchema.parse(page.frontmatter),
  }));
  const sourcePages = stableOrder(
    parsedSourceDocs.map((entry) => entry.fm),
    (item) => item.id,
  );

  // 真实口述状态：从「小星星讲述」source 页正文与显式 frontmatter 声明编译。
  // 只有在 content_mode=儿童口述 的 source 页显式声明 narration_status=recorded
  // 且正文不含占位标记时才允许输出 recorded；否则仅按正文判定 placeholder/unknown。
  const narrationSourceEntry = parsedSourceDocs.find(
    ({ fm }) => fm.content_mode === "儿童口述",
  );
  const narrationStatus: NarrationStatus = narrationSourceEntry
    ? resolveNarrationStatus(
        config.storyId,
        narrationSourceEntry.fm,
        narrationSourceEntry.page.body,
      )
    : "unknown";

  const sourcePageIds = sourcePages.map((page) => page.id);
  const sourcePageIdSet = new Set(sourcePageIds);
  const rawSourceFiles = uniqueStrings(sourcePages.flatMap((page) => page.sources));
  const bibliography = buildAnchorBibliography(
    [
      ...event.source_refs,
      ...sourcePages.flatMap((page) => page.source_refs),
    ],
    readingEditions,
  );
  if (bibliography.length === 0) {
    throw new Error(
      `Story ${config.storyId} (${config.eventFile}) bibliography 为空：净化后至少需要 1 项古代主轴原典。`,
    );
  }

  if (childStory.event !== event.id) {
    throw new Error(
      `Child story event mismatch: expected ${event.id}, received ${childStory.event}.`,
    );
  }

  if (parentNote.event !== event.id) {
    throw new Error(
      `Parent note event mismatch: expected ${event.id}, received ${parentNote.event}.`,
    );
  }

  if (mapLayer.event !== event.id) {
    throw new Error(
      `Map layer event mismatch: expected ${event.id}, received ${mapLayer.event}.`,
    );
  }

  for (const sourcePageId of sourcePageIds) {
    if (!event.source_refs.includes(sourcePageId)) {
      throw new Error(`Event source_refs is missing canonical source page ${sourcePageId}.`);
    }
    if (!childStory.source_refs.includes(sourcePageId)) {
      throw new Error(`Child story source_refs is missing canonical source page ${sourcePageId}.`);
    }
    if (!parentNote.source_refs.includes(sourcePageId)) {
      throw new Error(`Parent note source_refs is missing canonical source page ${sourcePageId}.`);
    }
  }

  for (const requiredSourceId of config.requiredMapSourceIds) {
    if (!mapLayer.source_refs.includes(requiredSourceId)) {
      throw new Error(`Map layer source_refs is missing required source page ${requiredSourceId}.`);
    }
  }

  for (const sourceFile of event.sources) {
    if (!rawSourceFiles.includes(sourceFile)) {
      throw new Error(`Event sources contains ${sourceFile}, but no source page exposes it.`);
    }
  }

  for (const sourcePage of sourcePages) {
    for (const sourceRef of sourcePage.source_refs.filter((ref) => ref.startsWith("source_"))) {
      if (!sourcePageIdSet.has(sourceRef)) {
        throw new Error(`Source page ${sourcePage.id} references missing source page ${sourceRef}.`);
      }
    }
  }

  for (const rawSourceFile of rawSourceFiles) {
    await assertFileExists("raw source", path.join(rootDir, "raw/sources", rawSourceFile));
  }

  const historyMeaningSection = eventPage.sections.get("历史意义") ?? "";
  const eventResult =
    compactText(eventPage.sections.get("结果") ?? "") ||
    (Array.isArray(event.effects) ? event.effects.join("；") : "") ||
    compactText(historyMeaningSection);
  const eventImportance =
    compactText(eventPage.sections.get("为什么重要") ?? "") ||
    extractParagraphText(historyMeaningSection) ||
    compactText(historyMeaningSection);
  const eventQuestions = extractListItems(eventPage.sections.get("亲子问题") ?? "");
  const childSummary = compactText(eventPage.sections.get("儿童讲述") ?? "");

  if (!eventResult) throw new Error("Event page missing 结果 section content.");
  if (!eventImportance) throw new Error("Event page missing 为什么重要 section content.");
  if (eventQuestions.length === 0) throw new Error("Event page missing 亲子问题 list.");
  if (!childSummary) throw new Error("Event page missing 儿童讲述 section content.");

  const childSpotlight =
    extractFirstSentence(mapLayerPage.sections.get("先看地图") ?? "") ||
    extractFirstSentence(mapLayerPage.sections.get("儿童提示语") ?? "");
  const yearTags = extractListItems(mapLayerPage.sections.get("年度标签") ?? "");
  const mapFocus = extractListItems(mapLayerPage.sections.get("地图阅读步骤") ?? "");
  const readingKeys = extractKeyValueItems(mapLayerPage.sections.get("阅读抓手") ?? "");
  const memoryAnchors = extractListItems(mapLayerPage.sections.get("记忆锚点") ?? "");
  const parentPrompt = extractListItems(parentNotePage.sections.get("适合追问孩子的问题") ?? "");
  const sourceBoundary = extractSourceBoundary(parentNotePage.sections);
  const sceneDeck = extractSingleValue(mapLayerPage.sections.get("页首导语") ?? "");
  const sceneHeadline = extractSingleValue(mapLayerPage.sections.get("地图标题") ?? "");
  const sceneHeadlineEn = extractSingleValue(mapLayerPage.sections.get("地图标题英文") ?? "");
  const sceneMetaLabel = extractSingleValue(mapLayerPage.sections.get("焦点标签") ?? "");
  const sceneCaption = extractSingleValue(mapLayerPage.sections.get("地图注脚") ?? "");
  const sceneAnnotations = extractAnnotationItems(mapLayerPage.sections.get("地图注记") ?? "");
  const sceneLegend = extractLegendItems(mapLayerPage.sections.get("图例") ?? "");
  const sceneBounds = Array.isArray(mapLayer.map_bounds) ? mapLayer.map_bounds : DEFAULT_MAP_BOUNDS;
  const sceneMarkers = extractSceneMarkerItems(mapLayerPage.sections.get("场景标记") ?? "");
  const sceneGeojson = extractSceneGeojson(mapLayerPage.sections.get("场景几何") ?? "");
  const narrationFlow = extractKeyValueItems(mapLayerPage.sections.get("讲述脉络") ?? "");
  if (narrationFlow.length === 0) throw new Error("Map layer page missing 讲述脉络 list.");

  if (!childSpotlight) throw new Error("Map layer page missing 先看地图 or 儿童提示语 content.");
  if (yearTags.length === 0) throw new Error("Map layer page missing 年度标签 list.");
  if (mapFocus.length === 0) throw new Error("Map layer page missing 地图阅读步骤 list.");
  if (readingKeys.length === 0) throw new Error("Map layer page missing 阅读抓手 list.");
  if (memoryAnchors.length === 0) throw new Error("Map layer page missing 记忆锚点 list.");
  if (parentPrompt.length === 0) throw new Error("Parent note page missing 适合追问孩子的问题 list.");
  if (sourceBoundary.length === 0) {
    throw new Error(
      `Story ${config.storyId} (${config.parentNoteFile}) missing 史料性质边界 section (${SOURCE_BOUNDARY_HEADINGS.join(" / ")}).`,
    );
  }
  if (!sceneDeck) throw new Error("Map layer page missing 页首导语 content.");
  if (!sceneHeadline) throw new Error("Map layer page missing 地图标题 content.");
  if (!sceneHeadlineEn) throw new Error("Map layer page missing 地图标题英文 content.");
  if (!sceneMetaLabel) throw new Error("Map layer page missing 焦点标签 content.");
  if (!sceneCaption) throw new Error("Map layer page missing 地图注脚 content.");
  if (sceneLegend.length === 0) throw new Error("Map layer page missing 图例 list.");
  if (sceneMarkers.length === 0) throw new Error("Map layer page missing 场景标记 list.");
  if (sceneGeojson.features.length === 0) throw new Error("Map layer page missing 场景几何 features.");

  for (const marker of sceneMarkers) {
    if (!event.places.includes(marker.place_id)) {
      throw new Error(
        `Scene marker place_id ${marker.place_id} is not listed in event places [${event.places.join(", ")}].`,
      );
    }
  }

  // 时间线行匹配优先级（同年多故事时必须精确，否则会静默取到别人的行）：
  // 1) 年份 + 「事件」列与 event 标题一致（常规路径）
  // 2) story_id 列命中（时间线用短名，如「绝妙好辞」vs「杨修绝妙好辞」；
  //    点亮后 story_id 是权威指针）
  // 3) 年份 + 该行 story_id 为空（新故事首次导出时，占位行还没点亮 → 就是它）
  // 4) 该年只有一行 → 直接用
  // 5) 其余情况视为数据歧义，报错停下，绝不猜
  const rowMatchesYear = (row: Record<string, string>) => row["年份"] === String(event.year);
  const rowStoryId = (row: Record<string, string>) => stripWikiMarkup(row["story_id"]?.trim() || "");
  const timelineRow =
    timelineRows.find(
      (row) =>
        rowMatchesYear(row) &&
        stripWikiMarkup(row["事件"]?.trim() || "") === event.title,
    ) ??
    timelineRows.find((row) => rowStoryId(row) === config.storyId) ??
    (() => {
      const yearRows = timelineRows.filter(rowMatchesYear);
      const unlit = yearRows.filter((row) => rowStoryId(row) === "");
      if (unlit.length === 1) return unlit[0];
      if (yearRows.length === 1) return yearRows[0];
      throw new Error(
        `Timeline year ${event.year} is ambiguous: ${yearRows.length} rows, ` +
          `${unlit.length} of them without story_id, and none matches event title ` +
          `"${event.title}" or story_id "${config.storyId}". ` +
          `Set the timeline 事件 column to match the event title, or fill the planned row's story_id.`,
      );
    })();
  if (!timelineRow) {
    throw new Error(`Timeline is missing year ${event.year}.`);
  }

  const [personPages, factionPages, placePages] = await Promise.all([
    readEntityPages(event.people, PERSON_FILE_BY_ID, "person", rootDir),
    readEntityPages(event.factions, FACTION_FILE_BY_ID, "faction", rootDir),
    readEntityPages(event.places, PLACE_FILE_BY_ID, "place", rootDir),
  ]);

  const people = stableOrder(
    personPages.map((page) => personFrontmatterSchema.parse(page.frontmatter)),
    (item) => item.id,
  );
  const factions = stableOrder(
    factionPages.map((page) => factionFrontmatterSchema.parse(page.frontmatter)),
    (item) => item.id,
  );
  const places = stableOrder(
    placePages.map((page) => placeFrontmatterSchema.parse(page.frontmatter)),
    (item) => item.id,
  );

  const eventJson = eventBundleSchema.parse({
    id: event.id,
    title: event.title,
    year: event.year,
    period: event.period,
    era: event.era,
    type: event.event_type,
    review_status: event.review_status,
    source_refs: event.source_refs,
    sources: {
      page_ids: sourcePageIds,
      raw_files: rawSourceFiles,
      bibliography,
    },
    people: stableOrder([...event.people], (item) => item),
    factions: stableOrder([...event.factions], (item) => item),
    places: stableOrder([...event.places], (item) => item),
    result: eventResult,
    importance: eventImportance,
    child_summary: childSummary,
    questions: eventQuestions,
    map_plan_id: mapLayer.id,
    child_story_id: childStory.id,
    parent_note_id: parentNote.id,
  });

  const storyJson = storyBundleSchema.parse({
    story_id: config.storyId,
    tags: assertTags(
      `child-stories/${config.storyId}`,
      Array.isArray(childStory.tags) ? childStory.tags : [],
      STORY_TAGS,
      "故事页",
    ),
    review_status: event.review_status,
    narration_status: narrationStatus,
    timeline: {
      year: event.year,
      label: event.title,
      lesson: timelineRow["孩子要理解"],
    },
    event: {
      id: event.id,
      title: event.title,
      type: event.event_type,
      year: event.year,
      result: eventResult,
      importance: eventImportance,
    },
    sources: {
      page_ids: sourcePageIds,
      raw_files: rawSourceFiles,
      bibliography,
    },
    people: people.map((person) => ({
      id: person.id,
      name: person.name,
      role: person.roles[0],
    })),
    factions: factions.map((faction) => ({
      id: faction.id,
      name: faction.name,
      color: faction.color,
    })),
    places: places.map((place) => ({
      id: place.id,
      name: place.name,
      certainty: place.certainty,
      lat: place.lat,
      lng: place.lng,
      map_label: place.map_label,
    })),
    child_story: {
      id: childStory.id,
      title: childStoryPage.body
        .split("\n")
        .find((line) => line.startsWith("# "))
        ?.replace(/^#\s+/, "")
        .trim() ?? childStory.title,
    },
    panel: {
      child_spotlight: childSpotlight,
      year_tags: yearTags,
      map_focus: mapFocus,
      reading_keys: readingKeys,
      memory_anchors: memoryAnchors,
      parent_prompt: parentPrompt,
      source_boundary: sourceBoundary,
    },
    narration_flow: narrationFlow,
    scene: {
      deck: sceneDeck,
      map_headline: sceneHeadline,
      map_headline_en: sceneHeadlineEn,
      meta_label: sceneMetaLabel,
      caption: sceneCaption,
      // 政权叠加声明：wiki 地图计划「政权叠加」区块填写 chuhan/sanguo；
      // 未填写 → null（纯净 8 大区底座）
      overlay_boundary: extractSingleValue(mapLayerPage.sections.get("政权叠加") ?? "").trim() || null,
      bounds: sceneBounds,
      annotations: sceneAnnotations,
      legend: sceneLegend,
      markers: sceneMarkers,
      geojson: sceneGeojson,
    },
    map_plan: {
      id: mapLayer.id,
      display_type: mapLayer.display_type,
      certainty: mapLayer.certainty,
      map_ref: mapLayer.map_ref_snapshot_id
        ? {
            snapshot_id: mapLayer.map_ref_snapshot_id,
            rationale: mapLayer.map_ref_rationale ?? "",
            status: mapLayer.map_ref_status,
            data_version: {
              index_sha256: mapLayer.map_ref_index_sha256,
              snapshot_sha256: mapLayer.map_ref_snapshot_sha256,
              adapter_version: mapLayer.map_ref_adapter_version,
            },
          }
        : undefined,
    },
  });

  await writeFile(
    path.join(outputDir, config.outputEventFile),
    `${JSON.stringify(eventJson, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(outputDir, config.outputStoryFile),
    `${JSON.stringify(storyJson, null, 2)}\n`,
    "utf8",
  );

  return narrationStatus;
}

// 发布阶段使用的 fs 操作集合。默认指向 node:fs/promises；测试可通过
// runExport({ fsOps }) 注入受控失败，精确复现发布阶段某一文件操作出错时的
// 数据保全行为。注入仅作用于发布阶段（备份/搬运/回滚/锁），编译/读取阶段
// 始终使用真实 fs，避免测试意外改变编译语义。
type PublishFs = {
  mkdir: typeof mkdir;
  mkdtemp: typeof mkdtemp;
  readdir: typeof readdir;
  rename: typeof rename;
  unlink: typeof unlink;
  rm: typeof rm;
  writeFile: typeof writeFile;
  readFile: typeof readFile;
  open: typeof open;
};

const DEFAULT_PUBLISH_FS: PublishFs = {
  mkdir,
  mkdtemp,
  readdir,
  rename,
  unlink,
  rm,
  writeFile,
  readFile,
  open,
};

// 判定输出目录中属于「生成物」的文件名：发布阶段只移动/清理这些文件，
// 所有未知非生成文件（README、手写 JSON 等）一律原位保留，不被搬运、
// 不被覆盖、不被删除。
function isGeneratedExportName(fileName: string): boolean {
  return (
    fileName.startsWith("event_") ||
    fileName.startsWith("story-") ||
    fileName.startsWith("poem_") ||
    fileName.startsWith("person_") ||
    fileName === "timeline-rail.json"
  );
}

// 发布阶段发布失败且回滚未能完整恢复旧产物时抛出。backupDir 被保留不删除，
// 操作者可据此人工恢复。runExport 据此类型保留并发锁（fail-closed）。
class ExportRollbackIncompleteError extends Error {
  readonly backupDir: string;
  readonly cause: unknown;
  constructor(backupDir: string, cause: unknown) {
    super(
      `导出发布失败且回滚未能完整恢复旧产物。可恢复备份保留于：${backupDir}\n` +
        `请检查输出目录是否完整，不完整则从上述备份恢复旧生成物，` +
        `确认无误后删除同级 .export-lock 与残留暂存/备份目录再重跑。\n` +
        `原始失败原因：${cause instanceof Error ? cause.message : String(cause)}`,
    );
    this.name = "ExportRollbackIncompleteError";
    this.backupDir = backupDir;
    this.cause = cause;
  }
}

// acquireExportLock：原子排他创建（open 'wx' = O_CREAT|O_EXCL）守卫同目标并发导出。
// 创建成功即获得所有权；锁已存在 → fail-closed（抛错），绝不删除/覆盖他人锁。
// 写入 ownerTag（pid + 时间 + stagingDir）便于 releaseExportLock 核验归属。
//
// 历史的 readFile(check)→writeFile(act) 是非原子 check-then-write，存在 TOCTOU
// 窗口：两个并发导出可同时读到 ENOENT 后各自建锁，双双获得所有权，互斥被击穿。
// 改用单次 open('wx') 原子排他创建：由内核保证「创建即唯一拥有」，EEXIST 即失败。
//
// open('wx') 成功后若 handle.writeFile 或 handle.close 抛错，错误在 lockHeld = true
// 之前传播到 runExport → finally 不释放锁 → 空锁/半成品锁残留，所有后续导出永久
// fail-closed。修复：acquireExportLock 在 open 成功后若 write/close 失败，先尝试
// 清理自有残留（cleanupLockResidue 验证内容为空或匹配 ownerTag 才 unlink），使后续
// 导出可恢复正常重试；所有权不明确时保留锁并抛诊断错误（fail-closed）。
//
// EEXIST→ENOENT 窗口（锁在 EEXIST 与读取间被释放）用有界重试收敛，杜绝无界递归。

// EEXIST→ENOENT 重试上限：该窗口极小（EEXIST 后到 readFile 之间的微秒级间隙），
// 正常情况下 0~1 次即可收敛。3 次上限覆盖极端抖动，超出则 fail-closed。
const MAX_EEXIST_ENOENT_RETRIES = 3;

async function acquireExportLock(
  fs: PublishFs,
  lockPath: string,
  ownerTag: string,
  _eexistRetry = 0,
) {
  let handle;
  try {
    // 原子排他创建：文件不存在则创建并独占；已存在则抛 EEXIST（不覆盖他人锁）。
    handle = await fs.open(lockPath, "wx");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      // 锁已存在 → fail-closed。读取现有 ownerTag 用于诊断，绝不删除/覆盖。
      // 极小窗口：EEXIST 后读取时锁已被他人释放（ENOENT）→ 有界重试原子创建。
      let existing: string | null = null;
      try {
        existing = await fs.readFile(lockPath, "utf8");
      } catch (readError) {
        if ((readError as NodeJS.ErrnoException).code !== "ENOENT") throw readError;
        // 锁在 EEXIST 与读取之间被释放 → 重试原子创建（有界，杜绝无界递归）。
        if (_eexistRetry >= MAX_EEXIST_ENOENT_RETRIES) {
          throw new Error(
            `导出锁创建反复 EEXIST→ENOENT（已重试 ${_eexistRetry} 次），` +
            `疑似竞争抖动：${lockPath}\n` +
            `请稍后重试；若持续失败请手动核查锁文件状态。`,
          );
        }
        return acquireExportLock(fs, lockPath, ownerTag, _eexistRetry + 1);
      }
      throw new Error(
        `导出锁已存在，同目标并发导出被拒绝（fail-closed）：${lockPath}\n` +
        `锁内容：\n${existing}\n` +
        `若为残留锁（进程意外退出），请先核查输出目录与同级 export-backup-* ` +
        `备份完整性，确认无误后手动删除该锁再重跑。本实现不会自动清除他人/残留锁。`,
      );
    }
    throw error;
  }

  // open('wx') 成功 — 我们创建了文件。写入 ownerTag。
  // 分别捕获 write/close 错误，避免 finally 中 close 抛错覆盖 write 的根因错误。
  let writeError: unknown = null;
  try {
    await handle.writeFile(ownerTag, "utf8");
  } catch (error) {
    writeError = error;
  }

  let closeError: unknown = null;
  try {
    await handle.close();
  } catch (error) {
    closeError = error;
  }

  if (writeError !== null || closeError !== null) {
    // 清理自有残留：我们用 open('wx') 创建了文件，但 write/close 失败后
    // runExport 的 lockHeld 未设 → finally 不释放锁 → 残留永久阻塞后续导出。
    // cleanupLockResidue 验证内容为空或匹配 ownerTag 才 unlink（安全约束：
    // 所有权不明确时不删除可能是他人锁的文件）。
    const cleaned = await cleanupLockResidue(fs, lockPath, ownerTag);
    const cause = (writeError ?? closeError) as Error;
    const causeMsg = cause instanceof Error ? cause.message : String(cause);
    if (cleaned) {
      throw new Error(
        `导出锁写入/关闭失败，残留锁已自动清理（后续导出可正常重试）：${causeMsg}\n` +
        `锁路径：${lockPath}`,
      );
    } else {
      throw new Error(
        `导出锁写入/关闭失败，残留锁未能自动清理（所有权不明确或读取失败）：${causeMsg}\n` +
        `锁路径：${lockPath}\n` +
        `请手动核查锁文件内容：若为本进程残留（空或本进程 ownerTag）可安全删除后重跑；` +
        `若为他人锁请勿删除。`,
      );
    }
  }
}

// cleanupLockResidue：open('wx') 成功后 write/close 失败时清理自有残留锁。
// 返回 true 表示残留已清除（或本就不存在）；false 表示无法安全清除（保留为 fail-closed）。
//
// 安全约束：仅当锁内容可验证为本进程所有时才 unlink：
//   - content === ownerTag → write 成功但 close 失败 → 确为本进程锁
//   - content === "" → write 失败前未写入任何数据 → 确为本进程空残留
//   - 其他 → 所有权不明确（可能手动删除+他人重建竞争）→ 不 unlink，fail-closed
//
// 注意：releaseExportLock 的 read→unlink 同样不是对手动删除活锁原子的。
// 若用户手动删除活锁、另一进程在读取与 unlink 之间重建锁，releaseExportLock
// 可能读到新 owner 的内容。本实现通过 ownerTag 精确匹配缓解（仅删除内容完全
// 匹配本进程 ownerTag 的锁），但不能声称对他人锁的原子解除。常规路径（持有者
// 正常释放）和错误路径（write/close 失败清理）均明确可诊断。
async function cleanupLockResidue(
  fs: PublishFs,
  lockPath: string,
  ownerTag: string,
): Promise<boolean> {
  let content: string | null = null;
  try {
    content = await fs.readFile(lockPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return true; // 已不存在
    // 无法读取 → 无法验证所有权 → 保留为 fail-closed。
    return false;
  }
  if (content === ownerTag || content === "") {
    try {
      await fs.unlink(lockPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
      return false; // unlink 失败 → 保留为 fail-closed。
    }
    return true;
  }
  // 内容不匹配本进程 ownerTag 且非空 → 所有权不明确 → 不 unlink，fail-closed。
  return false;
}

// releaseExportLock：仅当锁内容仍是本进程 ownerTag 才删除，绝不误删他人锁。
async function releaseExportLock(fs: PublishFs, lockPath: string, ownerTag: string) {
  let current: string | null = null;
  try {
    current = await fs.readFile(lockPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return; // 锁已不存在，无需释放。
  }
  if (current !== ownerTag) {
    // 锁不属于本进程（他人持有或被替换）——不删除。
    return;
  }
  await fs.unlink(lockPath);
}

// publishOutputs：串行发布，备份优先，失败即精确回滚。
//
// 步骤：
//   1. mkdir outputDir（如不存在），readdir 取旧生成物名单；
//   2. 串行 rename 每个旧生成物 outputDir→backupDir，记录 movedToBackup
//      （任一失败→回滚）；
//   3. 串行 rename 暂存产物 stagingDir→outputDir，记录 publishedFromStaging
//      （任一失败→回滚）；
//   4. 回滚（精确）：
//        a. 先把 publishedFromStaging 中已落入 outputDir 的新产物移回 staging
//           （或 rm），腾出槽位——这些名字可能与旧产物同名，必须先清；
//        b. 再把 movedToBackup 中的旧产物从 backupDir 搬回 outputDir；
//        c. movedToBackup 之外、仍在 outputDir 的旧产物从未被移动，保持不动。
//      回滚完整→删除 backupDir 后重抛原始失败；回滚不完整（任何 backup 文件
//      无法搬回）→保留 backupDir 并抛 ExportRollbackIncompleteError。
// 非生成物全程不动（既不搬入 backup，也不清理）。
async function publishOutputs(
  fs: PublishFs,
  outputDir: string,
  stagingDir: string,
  backupDir: string,
) {
  await fs.mkdir(outputDir, { recursive: true });
  const existing = await fs.readdir(outputDir);
  const oldGenerated = existing.filter((fileName) => isGeneratedExportName(fileName));

  const movedToBackup: string[] = [];
  const publishedFromStaging: string[] = [];

  try {
    // 1. 旧生成物 → 备份（串行）。
    for (const name of oldGenerated) {
      await fs.rename(path.join(outputDir, name), path.join(backupDir, name));
      movedToBackup.push(name);
    }
    // 2. 暂存产物 → 输出（串行）。
    const staged = await fs.readdir(stagingDir);
    for (const name of staged) {
      await fs.rename(path.join(stagingDir, name), path.join(outputDir, name));
      publishedFromStaging.push(name);
    }
  } catch (publishError) {
    // 回滚 a：清理 outputDir 中已落入的新产物（搬回 staging 或 rm）。
    for (const name of publishedFromStaging) {
      const p = path.join(outputDir, name);
      try {
        await fs.rename(p, path.join(stagingDir, name));
      } catch {
        try {
          await fs.rm(p, { force: true });
        } catch {
          // 尽力而为；若清理失败，下方 backup 恢复同名文件会因目标存在而失败，
          // 落入不完整回滚（保留备份），仍可人工恢复。
        }
      }
    }
    // 回滚 b：把已移入备份的旧产物搬回 outputDir。
    let rollbackFailed = false;
    for (const name of movedToBackup) {
      try {
        await fs.rename(path.join(backupDir, name), path.join(outputDir, name));
      } catch {
        rollbackFailed = true;
        // 继续尝试其余文件，最大化恢复；备份目录保留供人工恢复。
      }
    }
    if (rollbackFailed) {
      throw new ExportRollbackIncompleteError(backupDir, publishError);
    }
    // 回滚完整：删除 backupDir（旧产物已恢复原位），重抛原始发布失败。
    try {
      await fs.rm(backupDir, { recursive: true, force: true });
    } catch {
      // backupDir 删除失败不影响输出一致性；残留空目录无害，忽略。
    }
    throw publishError;
  }
}

// detectNarrationStatus：从「小星星讲述」source 正文识别占位标记。
function detectNarrationStatus(sourceBody: string): "placeholder" | "unknown" {
  if (
    sourceBody.includes("占位状态") ||
    sourceBody.includes("待回填") ||
    sourceBody.includes("儿童口述记录位")
  ) {
    return "placeholder";
  }
  return "unknown";
}

function resolveNarrationStatus(
  storyId: string,
  sourceFrontmatter: z.infer<typeof sourceFrontmatterSchema>,
  sourceBody: string,
): NarrationStatus {
  const bodyStatus = detectNarrationStatus(sourceBody);
  if (sourceFrontmatter.narration_status === "recorded") {
    if (bodyStatus === "placeholder") {
      throw new Error(
        `Story ${storyId} (${sourceFrontmatter.id}) 声明 narration_status=recorded，但正文仍含占位标记（占位状态/待回填/儿童口述记录位），禁止冒充真实口述。`,
      );
    }
    return "recorded";
  }
  if (sourceFrontmatter.narration_status === "placeholder") {
    return "placeholder";
  }
  return bodyStatus;
}

async function exportTimelineRail(
  timelineRows: Array<Record<string, string>>,
  narrationByStoryId: Map<string, NarrationStatus>,
  outputDir: string,
) {
  // 使用生产解析函数（timeline-milestone-parser.mjs）：
  // - milestone_id 从课程源 milestone_id 列读取（持久，非年份标题派生）
  // - 缺失/重复 milestone_id 报错（清楚列出冲突行）
  const milestones = buildTimelineMilestones(timelineRows, narrationByStoryId);

  const timelineRail = timelineRailSchema.parse({ milestones });
  await writeFile(
    path.join(outputDir, "timeline-rail.json"),
    `${JSON.stringify(timelineRail, null, 2)}\n`,
    "utf8",
  );
}

// ===== 诗与人物足迹编译（spec 0001 §3.4）=====
// 与故事包相同的事务语义：全部产物先写入同一 staging 目录，任一校验失败即抛错，
// 旧产物原封不动（发布阶段统一由 acquireExportLock → publishOutputs 处理）。

type FootprintCertainty = "high" | "medium" | "low";

type PlaceIndexEntry = {
  place_id: string;
  name: string;
  map_label: string;
  modern_location: string;
  lng: number;
  lat: number;
  certainty: string;
};

type CompiledPoem = {
  poem_id: string;
  title: string;
  author_id: string;
  author_name: string;
  base_text: string;
  lines: string[];
  tags: string[];
};

// 星槎「星宿图谱」的标签词汇表（ADR 0015）。标签是一等数据：写在 wiki 页
// frontmatter 的 tags 里，导出时原样透传；写错/写随意词会在这里硬失败，
// 而不是在站点上静默消失。
const SUBJECT_TAGS = ["人物", "山河/都城", "器物/发明", "制度/战事"] as const;

// 题材是第二层标签（SPEC 0005）：回答「这首诗写的是什么类型的情感/场景」，
// 与主题轴（写的是人/地方/器物/制度）正交。可选，判不清就不写。
const THEME_TAGS = [
  "山水", "送别", "思乡", "边塞", "咏物", "田园", "怀古", "讽喻", "羁旅", "节日", "哲理", "爱国",
] as const;

// 故事允许：四个主题标签 + 典故徽章（ADR 0016）。故事不写「诗文」，也不写题材。
const STORY_TAGS = [...SUBJECT_TAGS, "典故"] as const;
// 诗页允许：诗文（形式，必填）+ 主题标签 + 题材标签。
const POEM_TAGS = ["诗文", ...SUBJECT_TAGS, ...THEME_TAGS] as const;

function assertTags(
  relPath: string,
  tags: string[],
  allowed: readonly string[],
  label: string,
): string[] {
  if (tags.length === 0) {
    throw new Error(`${relPath}: 缺少 tags（${label}，见 ADR 0015 / SPEC 0005）。`);
  }
  for (const tag of tags) {
    if (!allowed.includes(tag)) {
      throw new Error(
        `${relPath}: 未知标签 ${JSON.stringify(tag)}；${label}只允许 ${allowed.join(" / ")}。`,
      );
    }
  }
  return tags;
}

type CompiledStop = {
  order: number;
  year: number;
  year_certainty: FootprintCertainty;
  kind: "poem" | "narrative";
  poem_id: string | null;
  line: string;
  place: { place_id: string; name: string; lng: number; lat: number };
  place_certainty: FootprintCertainty;
  connects: boolean;
};

type CompiledFootprint = {
  person_id: string;
  name: string;
  aliases: string[];
  search_keys: string[];
  lifespan: string;
  dynasty_label: string;
  has_footprint: boolean;
  poem_ids: string[];
  stops: CompiledStop[];
  route: ReturnType<typeof buildFootprintRoute>;
};

const FOOTPRINT_TABLE_HEADERS = [
  "年份",
  "年份可信度",
  "写作地",
  "place_id",
  "地点可信度",
  "类型",
  "诗",
  "一句",
] as const;

const FORBIDDEN_POEM_SECTIONS = ["释义", "译文", "赏析", "注释"] as const;

// 导出 id 会直接拼进产物文件名，限定字符集以防路径穿越。
const SAFE_ID_PATTERN = /^[a-z0-9][a-z0-9_]*$/;

function sortChinese(a: string, b: string): number {
  return a.localeCompare(b, "zh-Hans-CN");
}

// 目录扫描：按文件名排序保证结果确定；目录不存在返回 null（视为 0 个，不报错）。
async function listMarkdownFileNames(dirPath: string): Promise<string[] | null> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => entry.name)
      .sort(sortChinese);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// 与 readMarkdownPage 同语义，额外返回正文在文件中的起始行偏移，
// 用于校验错误信息给出文件真实行号（不改动 readMarkdownPage 的既有签名/行为）。
async function readMarkdownPageWithLineOffset(pagePath: string, rootDir: string = ROOT) {
  const absolutePath = path.join(rootDir, pagePath);
  const content = await readFile(absolutePath, "utf8");
  const { frontmatter, body } = parseFrontmatter(content);
  const sections = parseMarkdownSections(body);
  const bodyLineOffset = content.slice(0, content.length - body.length).split("\n").length - 1;
  return { absolutePath, frontmatter, body, sections, bodyLineOffset };
}

function frontmatterString(record: FrontmatterRecord, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

function frontmatterStringArray(record: FrontmatterRecord, key: string): string[] {
  const value = record[key];
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function parseCoordinate(value: FrontmatterValue): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function findHeadingBodyLineIndex(body: string, heading: string): number {
  const lines = body.split("\n");
  return lines.findIndex((line) => {
    const match = line.match(/^##\s+(.+)$/);
    return Boolean(match) && match![1].trim() === heading;
  });
}

// 小节内表格行的正文行下标（0 起），与 parseMarkdownTable 的取行规则一致。
function tableBodyLineIndexes(body: string, heading: string): number[] {
  const lines = body.split("\n");
  let inside = false;
  const indexes: number[] = [];
  lines.forEach((line, index) => {
    const match = line.match(/^##\s+(.+)$/);
    if (match) {
      inside = match[1].trim() === heading;
      return;
    }
    if (inside && line.trim().startsWith("|")) indexes.push(index);
  });
  return indexes;
}

function parseFootprintCertainty(
  rawValue: string,
  relPath: string,
  lineNumber: number,
  column: string,
): FootprintCertainty {
  const value = rawValue.trim();
  if (value === "high" || value === "medium" || value === "low") return value;
  throw new Error(
    `${relPath}:${lineNumber}: 「${column}」只能是 high / medium / low，实际 "${rawValue}"。`,
  );
}

// 地点索引：按 place_id 建坐标索引。缺 lat/lng 的地点不进索引（唯一来源是地点页，
// 站点行不写坐标，避免两处漂移）。
async function buildPlaceIndex(rootDir: string): Promise<Map<string, PlaceIndexEntry>> {
  const directory = path.join(rootDir, "wiki/entities/places");
  const fileNames = await listMarkdownFileNames(directory);
  const index = new Map<string, PlaceIndexEntry>();
  if (!fileNames) return index;

  for (const fileName of fileNames) {
    const relPath = `wiki/entities/places/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const lng = parseCoordinate(page.frontmatter.lng);
    const lat = parseCoordinate(page.frontmatter.lat);
    if (lng === null || lat === null) continue;

    const placeId = frontmatterString(page.frontmatter, "id");
    if (!placeId) {
      // 与足迹无关的地点页缺 id 不应拖垮整条导出；站点引用时会在人物页校验处报错。
      console.warn(`[export] 地点页有坐标但缺少 id，未进地点索引：${relPath}`);
      continue;
    }
    if (index.has(placeId)) {
      throw new Error(`${relPath}: 地点 id "${placeId}" 重复，地点索引必须唯一。`);
    }

    index.set(placeId, {
      place_id: placeId,
      name: frontmatterString(page.frontmatter, "name") || frontmatterString(page.frontmatter, "title"),
      map_label: frontmatterString(page.frontmatter, "map_label"),
      modern_location: frontmatterString(page.frontmatter, "modern_location"),
      lng,
      lat,
      certainty: frontmatterString(page.frontmatter, "certainty"),
    });
  }

  return index;
}

// 诗页编译（spec §2.1 / §3.1）。fail-closed：任何结构偏差直接抛错，带文件路径与行号。
async function compilePoemPages(rootDir: string): Promise<Map<string, CompiledPoem>> {
  const directory = path.join(rootDir, "wiki/entities/poems");
  const fileNames = await listMarkdownFileNames(directory);
  const poems = new Map<string, CompiledPoem>();
  if (!fileNames) return poems;

  for (const fileName of fileNames) {
    const relPath = `wiki/entities/poems/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const { frontmatter, body, sections, bodyLineOffset } = page;
    const lineOf = (bodyLineIndex: number) =>
      bodyLineIndex >= 0 ? bodyLineOffset + bodyLineIndex + 1 : bodyLineOffset + 1;

    if (frontmatter.type !== "poem") {
      throw new Error(`${relPath}: type 必须是 "poem"，实际 ${JSON.stringify(frontmatter.type)}。`);
    }

    const poemId = frontmatterString(frontmatter, "id");
    if (!poemId.startsWith("poem_")) {
      throw new Error(`${relPath}: id 必须以 poem_ 开头，实际 "${poemId}"。`);
    }
    if (!SAFE_ID_PATTERN.test(poemId)) {
      throw new Error(`${relPath}: id 只能包含小写字母/数字/下划线，实际 "${poemId}"。`);
    }

    const title = frontmatterString(frontmatter, "title");
    if (!title) throw new Error(`${relPath}: title 不能为空。`);

    const authorId = frontmatterString(frontmatter, "author_id");
    if (!authorId) throw new Error(`${relPath}: author_id 不能为空。`);

    const authorName = frontmatterString(frontmatter, "author");
    if (!authorName) throw new Error(`${relPath}: author 不能为空（用于导出的 author_name）。`);

    const baseText = frontmatterString(frontmatter, "base_text");
    if (!baseText) throw new Error(`${relPath}: base_text 不能为空（须写明底本与核对状态）。`);

    // 正文之外只允许「## 原文」：注释/译文/赏析小节一律失败（ADR 0001，
    // spec §2.1「正文之外只允许 ## 原文 一个小节」）。
    for (const forbidden of FORBIDDEN_POEM_SECTIONS) {
      if (sections.has(forbidden)) {
        throw new Error(
          `${relPath}:${lineOf(findHeadingBodyLineIndex(body, forbidden))}: ` +
            `出现禁止小节「## ${forbidden}」——诗页只收原文，释义/译文/赏析/注释不得入库。`,
        );
      }
    }

    const extraSections = [...sections.keys()].filter(
      (heading) => heading !== "__intro__" && heading !== "原文",
    );
    if (extraSections.length > 0) {
      const heading = extraSections[0];
      throw new Error(
        `${relPath}:${lineOf(findHeadingBodyLineIndex(body, heading))}: ` +
          `正文之外只允许「## 原文」一个小节，出现多余小节：` +
          extraSections.map((name) => `## ${name}`).join("、") +
          "。",
      );
    }

    if (!sections.has("原文")) {
      throw new Error(`${relPath}: 缺少「## 原文」小节。`);
    }

    // 一行一句，去空行，保留原文标点。
    const lines = (sections.get("原文") ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      throw new Error(
        `${relPath}:${lineOf(findHeadingBodyLineIndex(body, "原文"))}: 「## 原文」正文为空。`,
      );
    }

    if (poems.has(poemId)) {
      throw new Error(`${relPath}: 诗 id "${poemId}" 重复，诗页 id 必须唯一。`);
    }

    const tags = assertTags(relPath, frontmatterStringArray(frontmatter, "tags"), POEM_TAGS, "诗页");
    if (!tags.includes("诗文")) {
      throw new Error(`${relPath}: 诗页的 tags 必须包含「诗文」（ADR 0015）。`);
    }

    poems.set(poemId, {
      poem_id: poemId,
      title,
      author_id: authorId,
      author_name: authorName,
      base_text: baseText,
      lines,
      tags,
    });
  }

  return poems;
}

// 人物足迹编译（spec §2.2 / §3.2）。
// 只编译「含 ## 足迹 小节或含 poem_ids 字段」的人物页，其余跳过（不报错）。
async function compileFootprintPages(
  rootDir: string,
  placeIndex: Map<string, PlaceIndexEntry>,
  poems: Map<string, CompiledPoem>,
): Promise<CompiledFootprint[]> {
  const directory = path.join(rootDir, "wiki/entities/people");
  const fileNames = await listMarkdownFileNames(directory);
  const footprints: CompiledFootprint[] = [];
  if (!fileNames) return footprints;

  const seenPersonIds = new Set<string>();

  for (const fileName of fileNames) {
    const relPath = `wiki/entities/people/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const { frontmatter, body, sections, bodyLineOffset } = page;

    // 是否编译：只认「## 足迹」小节或 poem_ids 字段；其余人物页跳过（不报错）。
    const hasFootprintSection = sections.has("足迹");
    const hasPoemIdsField = Object.prototype.hasOwnProperty.call(frontmatter, "poem_ids");
    if (!hasFootprintSection && !hasPoemIdsField) continue;

    // 进入编译的页面必须声明 type: person（写错/漏写不得静默丢弃）。
    if (frontmatter.type !== "person") {
      throw new Error(
        `${relPath}: 含「## 足迹」/ poem_ids 的页面 type 必须是 "person"，` +
          `实际 ${JSON.stringify(frontmatter.type)}。`,
      );
    }

    const lineOf = (bodyLineIndex: number) =>
      bodyLineIndex >= 0 ? bodyLineOffset + bodyLineIndex + 1 : bodyLineOffset + 1;

    const personId = frontmatterString(frontmatter, "id");
    if (!personId) throw new Error(`${relPath}: 人物页缺少 id。`);
    if (!SAFE_ID_PATTERN.test(personId)) {
      throw new Error(`${relPath}: id 只能包含小写字母/数字/下划线，实际 "${personId}"。`);
    }
    if (seenPersonIds.has(personId)) {
      throw new Error(`${relPath}: 人物 id "${personId}" 重复。`);
    }
    seenPersonIds.add(personId);

    const name = frontmatterString(frontmatter, "name");
    if (!name) throw new Error(`${relPath}: name 不能为空。`);

    const lifespan = frontmatterString(frontmatter, "lifespan");
    if (!lifespan) throw new Error(`${relPath}: lifespan 不能为空（抽屉身份行需要）。`);

    const dynastyLabel = frontmatterString(frontmatter, "dynasty_label");
    if (!dynastyLabel) {
      throw new Error(`${relPath}: dynasty_label 不能为空（抽屉身份行需要）。`);
    }

    const aliases = [...new Set(frontmatterStringArray(frontmatter, "aliases"))];
    const courtesyName = frontmatterString(frontmatter, "courtesy_name");

    // search_keys = name ∪ courtesy_name ∪ aliases，去重保序，首项必须是 name。
    const searchKeys: string[] = [];
    for (const key of [name, courtesyName, ...aliases]) {
      if (key && !searchKeys.includes(key)) searchKeys.push(key);
    }

    const poemIds = [...new Set(frontmatterStringArray(frontmatter, "poem_ids"))];
    for (const poemId of poemIds) {
      const poem = poems.get(poemId);
      if (!poem) {
        throw new Error(
          `${relPath}: poem_ids 引用了未导出的诗 "${poemId}"（检查 entities/poems 是否存在该页）。`,
        );
      }
      if (poem.author_id !== personId) {
        throw new Error(
          `${relPath}: poem_ids 中的 "${poemId}" 作者是 ${poem.author_id}，与本页 ${personId} 不一致。`,
        );
      }
    }

    const stops: CompiledStop[] = [];

    if (hasFootprintSection) {
      const sectionText = sections.get("足迹") ?? "";
      const headingLine = lineOf(findHeadingBodyLineIndex(body, "足迹"));
      const tableLineIndexes = tableBodyLineIndexes(body, "足迹");

      if (tableLineIndexes.length === 0) {
        throw new Error(`${relPath}:${headingLine}: 「## 足迹」下没有表格。`);
      }

      // 列名必须逐字匹配且顺序固定（缺失/多余都失败，并列出实际表头）。
      const headerLine = tableLineIndexes[0];
      const tableLines = sectionText
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.startsWith("|"));
      const actualHeaders = tableLines[0]
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
      const headersMatch =
        actualHeaders.length === FOOTPRINT_TABLE_HEADERS.length &&
        FOOTPRINT_TABLE_HEADERS.every((header, index) => actualHeaders[index] === header);

      if (!headersMatch) {
        throw new Error(
          `${relPath}:${lineOf(headerLine)}: 「## 足迹」表头必须逐字为 ` +
            `[${FOOTPRINT_TABLE_HEADERS.join(" | ")}]，实际 [${actualHeaders.join(" | ")}]。`,
        );
      }

      let rows: Array<Record<string, string>>;
      try {
        rows = parseMarkdownTable(sectionText);
      } catch (error) {
        throw new Error(
          `${relPath}:${headingLine}: 「## 足迹」表格解析失败：${(error as Error).message}`,
        );
      }

      let previousYear: number | null = null;

      rows.forEach((row, index) => {
        const rowLine = lineOf(tableLineIndexes[index + 2] ?? tableLineIndexes[tableLineIndexes.length - 1]);

        const rawYear = (row["年份"] ?? "").trim();
        if (!/^-?\d+$/.test(rawYear)) {
          throw new Error(`${relPath}:${rowLine}: 「年份」必须是整数，实际 "${rawYear}"。`);
        }
        const year = Number(rawYear);
        if (!Number.isSafeInteger(year)) {
          throw new Error(`${relPath}:${rowLine}: 「年份」超出安全整数范围："${rawYear}"。`);
        }
        if (previousYear !== null && year <= previousYear) {
          throw new Error(
            `${relPath}:${rowLine}: 站点必须按年份严格升序且不重复，` +
              `${year} 不大于上一站 ${previousYear}。`,
          );
        }
        previousYear = year;

        const yearCertainty = parseFootprintCertainty(
          row["年份可信度"] ?? "",
          relPath,
          rowLine,
          "年份可信度",
        );
        const placeCertainty = parseFootprintCertainty(
          row["地点可信度"] ?? "",
          relPath,
          rowLine,
          "地点可信度",
        );

        const kindRaw = (row["类型"] ?? "").trim();
        if (kindRaw !== "诗文站" && kindRaw !== "骨架站") {
          throw new Error(
            `${relPath}:${rowLine}: 「类型」只能是 诗文站 / 骨架站，实际 "${kindRaw}"。`,
          );
        }

        const poemCell = (row["诗"] ?? "").trim();
        let poemId: string | null = null;
        if (kindRaw === "诗文站") {
          if (!poemCell) {
            throw new Error(`${relPath}:${rowLine}: 诗文站的「诗」列不能为空。`);
          }
          const poem = poems.get(poemCell);
          if (!poem) {
            throw new Error(
              `${relPath}:${rowLine}: 「诗」引用了未导出的诗 "${poemCell}"。`,
            );
          }
          if (poem.author_id !== personId) {
            throw new Error(
              `${relPath}:${rowLine}: 诗 "${poemCell}" 的作者是 ${poem.author_id}，` +
                `与本页 ${personId} 不一致。`,
            );
          }
          if (!poemIds.includes(poemCell)) {
            throw new Error(
              `${relPath}:${rowLine}: 站点引用的诗 "${poemCell}" 未出现在本页 poem_ids 里` +
                `（spec §2.2：poem_ids 必须与诗页 id 逐一对应）。`,
            );
          }
          poemId = poemCell;
        } else if (poemCell !== "—") {
          throw new Error(
            `${relPath}:${rowLine}: 骨架站的「诗」列必须写「—」，实际 "${poemCell}"。`,
          );
        }

        const placeId = (row["place_id"] ?? "").trim();
        if (!placeId) {
          throw new Error(`${relPath}:${rowLine}: 「place_id」不能为空。`);
        }
        const place = placeIndex.get(placeId);
        if (!place) {
          throw new Error(
            `${relPath}:${rowLine}: place_id "${placeId}" 不在地点索引里` +
              `（检查 entities/places 是否存在该页且有 lat/lng）。`,
          );
        }
        if (place.lat < 18 || place.lat > 54 || place.lng < 73 || place.lng > 135) {
          throw new Error(
            `${relPath}:${rowLine}: 地点 ${placeId} 坐标越界 ` +
              `(lng=${place.lng}, lat=${place.lat})，须满足 18≤lat≤54、73≤lng≤135。`,
          );
        }

        const line = (row["一句"] ?? "").trim();
        if (!line) {
          throw new Error(`${relPath}:${rowLine}: 「一句」不能为空。`);
        }

        stops.push({
          order: stops.length + 1,
          year,
          year_certainty: yearCertainty,
          kind: kindRaw === "诗文站" ? "poem" : "narrative",
          poem_id: poemId,
          line,
          place: {
            place_id: place.place_id,
            name: place.name,
            lng: place.lng,
            lat: place.lat,
          },
          place_certainty: placeCertainty,
          // 年份不可考（low）的站只进诗单，不参与连线（ADR 0002）。
          connects: yearCertainty !== "low",
        });
      });
    }

    footprints.push({
      person_id: personId,
      name,
      aliases,
      search_keys: searchKeys,
      lifespan,
      dynasty_label: dynastyLabel,
      has_footprint: stops.length > 0,
      poem_ids: poemIds,
      stops,
      // §3.3 的纯函数按扁平坐标工作；站点 JSON 里坐标只在 place 下（唯一来源）。
      route: buildFootprintRoute(
        stops.map((stop) => ({
          year: stop.year,
          connects: stop.connects,
          lng: stop.place.lng,
          lat: stop.place.lat,
        })),
      ),
    });
  }

  return footprints.sort((a, b) => sortChinese(a.person_id, b.person_id));
}

// 反向回填：站点引用的诗补 writing_year / year_certainty / writing_place /
// place_certainty；没有站点引用的诗不带这四个键（键直接不出现，不写 null）。
// 诗目与系年表 → 诗的系年（SPEC 0005）：诗目表是诗页年份的**唯一权威**。
// 「足迹=不进」的行同样回填**年份**（写作地仍只由足迹站点提供）。
// 表头/列数/单表逐字校验与 verify 侧同一口径：表头写错必须硬失败，
// 否则年份会静默变成 null，诗又回到「全堆末尾」的老症状。
const POEM_CATALOG_HEADERS = [
  "诗题",
  "poem_id",
  "年份",
  "年份可信度",
  "写作时地",
  "place_id",
  "足迹",
  "依据与异说",
] as const;

type CatalogStamp = {
  year: number | null;
  year_certainty: FootprintCertainty | null;
  place_id: string | null;
};

async function compilePoemCatalogStamps(
  rootDir: string,
  placeIndex: Map<string, PlaceIndexEntry>,
): Promise<Map<string, CatalogStamp>> {
  const stamps = new Map<string, CatalogStamp>();
  const directory = path.join(rootDir, "wiki/sources");
  const fileNames = await listMarkdownFileNames(directory);
  if (!fileNames) return stamps;

  for (const fileName of fileNames) {
    if (!fileName.endsWith("-诗目与系年.md")) continue;
    const relPath = `wiki/sources/${fileName}`;
    const page = await readMarkdownPageWithLineOffset(relPath, rootDir);
    const { body, sections, bodyLineOffset } = page;
    const section = sections.get("诗目与系年");
    if (!section) continue;

    const headingBodyLine = findHeadingBodyLineIndex(body, "诗目与系年");
    const lineOf = (bodyLineIndex: number) =>
      bodyLineIndex >= 0 ? bodyLineOffset + bodyLineIndex + 1 : bodyLineOffset + 1;

    const tableLineIndexes = tableBodyLineIndexes(body, "诗目与系年");
    if (tableLineIndexes.length === 0) {
      throw new Error(
        `${relPath}:${lineOf(headingBodyLine)}: 「## 诗目与系年」下没有表格。`,
      );
    }

    const tableLines = section
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|"));
    const separatorCount = tableLines.filter((line) => /^\|[\s:|-]+\|$/.test(line)).length;
    if (separatorCount > 1) {
      throw new Error(
        `${relPath}:${lineOf(tableLineIndexes[0])}: 「## 诗目与系年」只允许一张表，实际 ${separatorCount} 张。`,
      );
    }

    const actualHeaders = tableLines[0]
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    const headersMatch =
      actualHeaders.length === POEM_CATALOG_HEADERS.length &&
      POEM_CATALOG_HEADERS.every((header, index) => actualHeaders[index] === header);
    if (!headersMatch) {
      throw new Error(
        `${relPath}:${lineOf(tableLineIndexes[0])}: 「## 诗目与系年」表头必须逐字为 ` +
          `[${POEM_CATALOG_HEADERS.join(" | ")}]，实际 [${actualHeaders.join(" | ")}]。`,
      );
    }

    let rows: Array<Record<string, string>>;
    try {
      rows = parseMarkdownTable(section);
    } catch (error) {
      throw new Error(
        `${relPath}:${lineOf(tableLineIndexes[0])}: 「## 诗目与系年」表格解析失败：${(error as Error).message}`,
      );
    }

    rows.forEach((row, index) => {
      const rowLine = lineOf(
        tableLineIndexes[index + 2] ?? tableLineIndexes[tableLineIndexes.length - 1],
      );
      const poemId = (row["poem_id"] ?? "").trim();
      if (!poemId || poemId === "—") return; // 骨架站行

      const rawYear = (row["年份"] ?? "").trim();
      const rawCertainty = (row["年份可信度"] ?? "").trim();
      const rawPlaceId = (row["place_id"] ?? "").trim();

      let year: number | null;
      let yearCertainty: FootprintCertainty | null;
      if (rawYear === "—") {
        if (rawCertainty !== "—") {
          throw new Error(
            `${relPath}:${rowLine}: 年份为「—」时「年份可信度」也必须写「—」，实际 "${rawCertainty}"。`,
          );
        }
        year = null;
        yearCertainty = null;
      } else {
        if (!/^-?\d+$/.test(rawYear)) {
          throw new Error(
            `${relPath}:${rowLine}: 诗 "${poemId}" 的年份必须是整数或「—」，实际 "${rawYear}"。`,
          );
        }
        year = Number(rawYear);
        yearCertainty = parseFootprintCertainty(rawCertainty, relPath, rowLine, "年份可信度");
      }

      const placeId = rawPlaceId === "—" || rawPlaceId === "" ? null : rawPlaceId;
      if (placeId && !placeIndex.has(placeId)) {
        throw new Error(
          `${relPath}:${rowLine}: place_id "${placeId}" 不在地点索引里` +
            `（检查 entities/places 是否缺页或缺 id）。`,
        );
      }

      if (stamps.has(poemId)) {
        throw new Error(
          `${relPath}:${rowLine}: 诗 "${poemId}" 重复登记` +
            `（同一张表内重复行或跨表重复），系年必须唯一。`,
        );
      }

      stamps.set(poemId, { year, year_certainty: yearCertainty, place_id: placeId });
    });
  }

  return stamps;
}

function buildPoemOutputs(
  poems: Map<string, CompiledPoem>,
  footprints: CompiledFootprint[],
  placeIndex: Map<string, PlaceIndexEntry>,
  catalogStamps: Map<string, CatalogStamp>,
): Array<Record<string, unknown>> {
  const stopStamps = new Map<
    string,
    {
      year: number;
      year_certainty: FootprintCertainty;
      place_id: string;
      place_certainty: FootprintCertainty;
      person_id: string;
    }
  >();

  for (const footprint of footprints) {
    for (const stop of footprint.stops) {
      if (!stop.poem_id) continue;
      const existing = stopStamps.get(stop.poem_id);
      if (existing) {
        throw new Error(
          `诗 "${stop.poem_id}" 被多个足迹站点引用` +
            `（${existing.person_id} 与 ${footprint.person_id}），写作时地必须唯一。`,
        );
      }
      stopStamps.set(stop.poem_id, {
        year: stop.year,
        year_certainty: stop.year_certainty,
        place_id: stop.place.place_id,
        place_certainty: stop.place_certainty,
        person_id: footprint.person_id,
      });
    }
  }

  // 诗目表与足迹表对同一首诗必须给出一致的年份与写作地，否则各说各话。
  for (const poem of poems.values()) {
    if (!stopStamps.has(poem.poem_id)) continue;
    if (!catalogStamps.has(poem.poem_id)) {
      throw new Error(
        `诗 "${poem.poem_id}"（${poem.title}）已进足迹，但诗目与系年表里没有这一行；` +
          `诗目表是诗页系年的唯一权威，必须逐首登记。`,
      );
    }
  }

  for (const [poemId, catalog] of catalogStamps) {
    const fromStop = stopStamps.get(poemId);
    if (!fromStop) continue;
    if (catalog.year === null) {
      throw new Error(
        `诗 "${poemId}" 已进足迹（${fromStop.year} 年），但诗目表「年份」写的是「—」；` +
          `诗目表是诗页系年的唯一权威，必须给出年份。`,
      );
    }
    const yearConflict = catalog.year !== fromStop.year;
    const placeConflict =
      catalog.place_id !== null && catalog.place_id !== fromStop.place_id;
    if (yearConflict || placeConflict) {
      throw new Error(
        `诗 "${poemId}" 的系年在诗目表与足迹表不一致：` +
          `《${poems.get(poemId)?.title ?? poemId}》诗目表 ${catalog.year ?? "—"} 年 / ${catalog.place_id ?? "—"}，` +
          `足迹表 ${fromStop.year} 年 / ${fromStop.place_id}。`,
      );
    }
  }

  return [...poems.keys()].sort(sortChinese).map((poemId) => {
    const poem = poems.get(poemId)!;
    const fromStop = stopStamps.get(poemId);
    const fromCatalog = catalogStamps.get(poemId);
    // 年份以诗目表为准（SPEC 0005：不成站的诗也要有年份）；缺失时退回足迹表。
    const year = fromCatalog?.year ?? fromStop?.year ?? null;
    const yearCertainty =
      fromCatalog?.year_certainty ?? fromStop?.year_certainty ?? null;

    const output: Record<string, unknown> = {
      poem_id: poem.poem_id,
      title: poem.title,
      author_id: poem.author_id,
      author_name: poem.author_name,
      base_text: poem.base_text,
      lines: poem.lines,
      tags: poem.tags,
    };

    if (year !== null) {
      output.writing_year = year;
      output.year_certainty = yearCertainty;
    }

    // 写作地只由足迹站点提供：诗目表没有「地点可信度」列，非站诗不编造地点可信度。
    if (fromStop) {
      const place = placeIndex.get(fromStop.place_id);
      if (!place) {
        throw new Error(`诗 "${poemId}" 的写作地 ${fromStop.place_id} 不在地点索引里。`);
      }
      output.writing_place = {
        place_id: place.place_id,
        name: place.name,
        modern_location: place.modern_location,
        lng: place.lng,
        lat: place.lat,
      };
      output.place_certainty = fromStop.place_certainty;
    } else if (fromCatalog?.place_id) {
      const place = placeIndex.get(fromCatalog.place_id);
      if (!place) {
        throw new Error(`诗 "${poemId}" 的写作地 ${fromCatalog.place_id} 不在地点索引里。`);
      }
      // 诗目与系年表只有 8 列、没有「地点可信度」，所以非站诗写写作地但不写
      // 地点可信度（schema 里两者都是可选的），不编造一个可信度出来。
      output.writing_place = {
        place_id: place.place_id,
        name: place.name,
        modern_location: place.modern_location,
        lng: place.lng,
        lat: place.lat,
      };
    }


    try {
      return poemOutputSchema.parse(output) as Record<string, unknown>;
    } catch (error) {
      failWithContext(`${poemId}.json`, error);
    }
  });
}

// 编译并写入 staging：文件按 id 排序，JSON 与既有产物同格式（2 空格 + 尾换行）。
async function compileFootprintArtifacts(
  rootDir: string,
  outputDir: string,
): Promise<{ poemCount: number; footprintCount: number }> {
  const placeIndex = await buildPlaceIndex(rootDir);
  const poems = await compilePoemPages(rootDir);
  const footprints = await compileFootprintPages(rootDir, placeIndex, poems);
  const catalogStamps = await compilePoemCatalogStamps(rootDir, placeIndex);
  const poemOutputs = buildPoemOutputs(poems, footprints, placeIndex, catalogStamps);

  for (const poem of poemOutputs) {
    await writeFile(
      path.join(outputDir, `${poem.poem_id}.json`),
      `${JSON.stringify(poem, null, 2)}\n`,
      "utf8",
    );
  }

  for (const footprint of footprints) {
    let output: unknown;
    try {
      output = personOutputSchema.parse(footprint);
    } catch (error) {
      failWithContext(`${footprint.person_id}.json`, error);
    }
    await writeFile(
      path.join(outputDir, `${footprint.person_id}.json`),
      `${JSON.stringify(output, null, 2)}\n`,
      "utf8",
    );
  }

  return { poemCount: poemOutputs.length, footprintCount: footprints.length };
}

// 事务式导出：先把全部产物写入暂存目录，校验/编译全部成功后再提交发布。
//
// 发布阶段（acquireExportLock ~ releaseExportLock 之间）是数据安全核心：
//   1. acquireExportLock 守卫同目标并发导出（fail-closed，不抢/不删他人锁）；
//   2. mkdtemp 同级备份目录；
//   3. publishOutputs 串行备份旧产物→串行发布暂存产物，任一失败即回滚
//      （把备份搬回输出）；回滚不完整则保留备份并抛 ExportRollbackIncompleteError；
//   4. 成功才删除备份目录并释放锁；回滚完整也释放锁（输出已一致，允许重试）；
//      回滚不完整（备份保留、输出可能不一致）则保留锁，强制人工核查。
// 任一编译/校验失败发生在发布之前，旧产物原封不动（仅清理暂存目录）。
//
// 进程意外退出恢复（不新建文档，仅在此说明）：锁文件残留→下次导出 fail-closed；
// 备份目录可能残留旧产物。操作者需 (a) 检查 outputDir 完整性，不完整则从同级
// export-backup-* 恢复旧生成物；(b) 删除残留 export-stage-*/export-backup-*；
// (c) 确认无误后删除 .export-lock 再重跑。本实现不自动清理他人/残留锁。
//
// rootDir/outputDir 可注入供隔离测试；fsOps 可注入发布阶段 fs 操作以精确
// 复现发布失败（见 site/test/export-publish-failure.test.mjs）。注入仅作用于
// 发布阶段，编译/读取阶段始终用真实 fs。
// 注意：acquireExportLock 已改用 open('wx')（O_CREAT|O_EXCL）原子排他创建，
// 无 TOCTOU 窗口，同目标并发导出由内核保证严格互斥（见并发锁回归测试）。
async function runExport({
  rootDir = ROOT,
  outputDir,
  fsOps,
}: { rootDir?: string; outputDir?: string; fsOps?: Partial<PublishFs> } = {}) {
  const fs: PublishFs = { ...DEFAULT_PUBLISH_FS, ...fsOps };
  const resolvedOutputDir = outputDir ?? path.join(rootDir, "06_Exports/json");
  const timelinePage = await readMarkdownPage(
    "wiki/synthesis/curriculum/小星星历史时间线.md",
    rootDir,
  );
  const timelineRows = parseMarkdownTable(timelinePage.body);
  const readingEditions = await loadRegisteredReadingEditions(rootDir);

  // 暂存目录与目标输出目录同父级，保证 rename 在同一文件系统（跨平台可靠）。
  const outputParent = path.dirname(resolvedOutputDir);
  await mkdir(outputParent, { recursive: true });
  const stagingDir = await mkdtemp(path.join(outputParent, "export-stage-"));
  const lockPath = path.join(outputParent, ".export-lock");
  const ownerTag = `${process.pid}\n${new Date().toISOString()}\n${stagingDir}`;

  let lockHeld = false;
  let backupPreserved = false;
  let poemCount = 0;
  let footprintCount = 0;

  try {
    // 先编译故事包（收集每条的 narration_status），再导出时间线，
    // 使 timeline-rail 的 narration_status 从真实编译结果派生，
    // 而非凭 story_id 存在就标 recorded。
    // 任何 compileStory 抛错或 exportTimelineRail 内 buildTimelineMilestones
    // 校验失败都会在此抛出，此时尚未进入发布阶段，旧产物不受影响。
    const narrationByStoryId = new Map<string, NarrationStatus>();
    for (const config of STORY_CONFIGS) {
      const narrationStatus = await compileStory(
        config,
        timelineRows,
        stagingDir,
        rootDir,
        readingEditions,
      );
      narrationByStoryId.set(config.storyId, narrationStatus);
    }

    await exportTimelineRail(timelineRows, narrationByStoryId, stagingDir);

    // 诗与人物足迹：同一 staging 目录、同一发布事务（校验失败整体回滚）。
    const footprintArtifacts = await compileFootprintArtifacts(rootDir, stagingDir);
    poemCount = footprintArtifacts.poemCount;
    footprintCount = footprintArtifacts.footprintCount;

    // ===== 发布阶段（受并发锁保护）=====
    await acquireExportLock(fs, lockPath, ownerTag);
    lockHeld = true;
    const backupDir = await fs.mkdtemp(path.join(outputParent, "export-backup-"));
    await publishOutputs(fs, resolvedOutputDir, stagingDir, backupDir);
    // 发布成功：删除备份目录。
    await fs.rm(backupDir, { recursive: true, force: true });
  } catch (error) {
    if (error instanceof ExportRollbackIncompleteError) {
      backupPreserved = true;
    }
    throw error;
  } finally {
    // 无论成功或失败都移除暂存目录（成功时已搬空，失败时丢弃半成品或回滚迁入物）。
    // 用真实 rm 而非注入 fs，避免测试注入的失败干扰最终清理。
    await rm(stagingDir, { recursive: true, force: true });
    // 输出一致（发布成功，或失败但回滚已完整恢复旧产物）→ 释放锁允许重试；
    // 备份被保留（输出可能不一致）→ 保留锁，强制人工核查后再清除。
    if (lockHeld && !backupPreserved) {
      await releaseExportLock(fs, lockPath, ownerTag);
    }
  }

  console.log(`Exported ${STORY_CONFIGS.length} history story bundle(s) successfully.`);
  console.log(`Exported ${poemCount} poem(s) and ${footprintCount} footprint(s).`);
}

async function main() {
  await runExport();
}

export { runExport, STORY_CONFIGS };

// 仅在直接执行时运行 main()（import 时不自动执行）
const isMainModule = fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "");
if (isMainModule) {
  main().catch((error) => failWithContext("export-history-data", error));
}
