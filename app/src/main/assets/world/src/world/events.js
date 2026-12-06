/**
 * 示例世界事件数据。
 *
 * AI 生成时建议保持同样的字段：
 *   id, time, title, type, x, z, description
 *   placeType, placeName, houseOwners
 *
 * placeType:
 *   village / city / town  -> 自动生成村落房屋
 *   mountain               -> 自动寻找附近山峰并放置山名
 *   island                 -> 自动生成岛屿和岛名
 *   ruin                   -> 生成遗迹石柱
 *   tower / observatory    -> 生成观测塔
 *
 * time 为 0~100 的时间轴刻度；x/z 是世界坐标，y 由地形高度自动计算。
 */
export const WORLD_META = {
  name: '山海纪元',
  story: '少年自青石城出发，沿北岭矿脉与长河渡口一路向西，穿过雾隐山与风蚀遗迹，最终在双塔同盟的钟声里走向新纪元。',
};

export const EVENT_TYPES = {
  nature: { label: '自然', color: '#6df5d4' },
  city: { label: '城邦', color: '#ffd166' },
  battle: { label: '战争', color: '#ff6b6b' },
  discovery: { label: '发现', color: '#76b7ff' },
  mystery: { label: '秘境', color: '#c792ff' },
};

export const WORLD_EVENTS = [
  {
    id: 'evt-001',
    time: 4,
    title: '潮汐初现',
    type: 'nature',
    placeType: 'nature',
    placeName: '潮汐湾',
    x: -38,
    z: -26,
    description: '海岸线第一次被记录，潮汐与风向开始影响附近的聚落。',
  },
  {
    id: 'evt-002',
    time: 12,
    title: '青石城奠基',
    type: 'city',
    placeType: 'village',
    placeName: '青石城',
    houseOwners: ['城主·石砚', '铁匠·阿岩', '药铺·青禾', '渔夫·老渡', '学堂·明川', '客栈·白露'],
    x: -18,
    z: 8,
    description: '山脚平原上的第一座城邦在青石河畔立起城墙。',
  },
  {
    id: 'evt-003',
    time: 22,
    title: '北岭矿脉',
    type: 'discovery',
    placeType: 'mountain',
    placeName: '北岭',
    x: 24,
    z: -34,
    description: '北岭山脉发现稀有矿脉，工匠与商队开始向高地聚集。',
  },
  {
    id: 'evt-004',
    time: 34,
    title: '黑潮之战',
    type: 'battle',
    placeType: 'village',
    placeName: '黑潮湾寨',
    houseOwners: ['寨主·海蛇', '弓手·阿潮', '船匠·木鲁', '渔女·汐音'],
    x: 39,
    z: 18,
    description: '沿海部族与外来舰队在东南海湾爆发冲突。',
  },
  {
    id: 'evt-005',
    time: 46,
    title: '风蚀遗迹',
    type: 'mystery',
    placeType: 'ruin',
    placeName: '风蚀遗迹',
    x: -44,
    z: 34,
    description: '西境沙丘下露出古老遗迹，墙面上刻着无法解读的星图。',
  },
  {
    id: 'evt-006',
    time: 57,
    title: '双塔同盟',
    type: 'city',
    placeType: 'village',
    placeName: '双塔城',
    houseOwners: ['北塔公爵', '南塔议长', '钟楼守·弥沙', '商队首领·洛河', '书记官·青简'],
    x: 6,
    z: 42,
    description: '南北两座贸易城邦签订同盟，开放边境与河道。',
  },
  {
    id: 'evt-007',
    time: 68,
    title: '天穹观测站',
    type: 'discovery',
    placeType: 'tower',
    placeName: '天穹观测站',
    x: 42,
    z: -8,
    description: '学者在东部高地建成观测站，开始记录星辰与季节变化。',
  },
  {
    id: 'evt-008',
    time: 78,
    title: '雾隐山口',
    type: 'mystery',
    placeType: 'mountain',
    placeName: '雾隐山',
    x: -8,
    z: -46,
    description: '中央山脉深处出现常年不散的白雾，探险队失去联络。',
  },
  {
    id: 'evt-009',
    time: 88,
    title: '长河决口',
    type: 'battle',
    placeType: 'village',
    placeName: '长河渡口',
    houseOwners: ['渡口老船夫', '河兵·石桥', '粮仓管事·丰年', '医者·芦苇'],
    x: -30,
    z: 44,
    description: '暴雨引发长河决口，平原上的联盟军队被迫转移。',
  },
  {
    id: 'evt-010',
    time: 96,
    title: '新纪元议和',
    type: 'city',
    placeType: 'village',
    placeName: '青石城·议事台',
    houseOwners: ['盟约书记·石砚', '各国使节', '青石卫队长', '钟楼守望者'],
    x: 18,
    z: 26,
    description: '各方在青石城签署停战协议，世界地图进入新的纪元。',
  },
].sort((a, b) => a.time - b.time);
