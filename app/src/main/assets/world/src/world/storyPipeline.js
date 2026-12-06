/**
 * 剧情 ↔ 世界 ↔ 文章 的提示词管线。
 *
 * 这个文件不直接调用任何大模型，只负责：
 * 1. 把剧情文本变成“生成世界 JSON”的提示词；
 * 2. 提取 / 校验 AI 返回的世界 JSON；
 * 3. 把世界地形、地点、事件压缩成写作上下文；
 * 4. 把上下文注入章节写作提示词。
 */

export const WORLD_SCHEMA_EXAMPLE = `{
  "worldName": "世界名称",
  "story": "用 2~4 句话概括原剧情",
  "seed": 12345,
  "terrainType": "mountains",
  "width": 120,
  "depth": 120,
  "segments": 128,
  "heightScale": 14,
  "events": [
    {
      "id": "evt-001",
      "time": 4,
      "title": "事件标题",
      "type": "city",
      "placeType": "village",
      "placeName": "青石城",
      "houseOwners": ["城主·石砚", "铁匠·阿岩"],
      "x": -18,
      "z": 8,
      "description": "这个事件在原剧情中发生了什么。"
    }
  ]
}`;

/** 根据剧情生成“世界观/地形 JSON”的提示词。 */
export function buildWorldPrompt(storyText, {
  worldNameHint = '',
  preferredTerrain = '',
} = {}) {
  const story = String(storyText || '').trim();
  const system = [
    '你是小说世界构建师，同时负责把剧情转换成 Aurora3D 世界地图 JSON。',
    '你必须严格输出一个 JSON 对象，不要 Markdown 代码块，不要解释。',
    '地形只能使用 mountains / plains / ocean 三种之一。',
    '地点类型 placeType 只能使用 village / mountain / island / ruin / tower / nature。',
    '所有地点必须有 x/z 世界坐标，范围建议 -50 到 50。',
    '事件必须按原剧情中的时间顺序排列，time 使用 0~100 的数字。',
    '如果原剧情提到村庄/城邦，用 placeType=village，并给出 houseOwners。',
    '如果原剧情提到山脉/山，用 placeType=mountain，placeName 写山名。',
    '如果原剧情提到岛屿/海岛，用 placeType=island，placeName 写岛名。',
    '如果原剧情提到遗迹，用 placeType=ruin。',
    '世界必须从原剧情推导，不要套用示例地名。',
    '',
    'JSON schema 示例：',
    WORLD_SCHEMA_EXAMPLE,
  ].join('\n');

  const user = [
    `请阅读下面的原剧情/小说片段，为它生成一个可渲染的世界：`,
    '----原剧情开始----',
    story || '（用户还没有输入剧情，请生成一个空世界）',
    '----原剧情结束----',
    worldNameHint ? `世界名称倾向：${worldNameHint}` : '',
    preferredTerrain ? `地形类型倾向：${preferredTerrain}` : '',
    '要求：',
    '1. 提取剧情中的地理、村庄、山脉、岛屿、遗迹和关键事件；',
    '2. 每个地点给出符合剧情的 placeName 和 placeType；',
    '3. 村庄/城邦给出 houseOwners（房屋主人姓名）；',
    '4. 事件 x/z 坐标分布在合理的世界范围内；',
    '5. 只输出 JSON 对象，不要输出任何解释。',
  ].filter(Boolean).join('\n');

  return {
    system,
    user,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
}

/** 从 AI 输出中提取 JSON（兼容 ```json 代码块和前后解释文字）。 */
export function extractWorldJson(text) {
  let raw = String(text || '').trim();
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('AI 输出中没有找到 JSON 对象');
  }
  const parsed = JSON.parse(raw.slice(start, end + 1));
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AI 返回的不是 JSON 对象');
  }
  if (!Array.isArray(parsed.events)) {
    parsed.events = [];
  }
  if (!parsed.terrainType) parsed.terrainType = 'plains';
  return parsed;
}

function eventPosition(event) {
  const x = Number(event.x ?? event.position?.x ?? event.position?.[0] ?? event.coord?.[0] ?? 0);
  const z = Number(event.z ?? event.position?.z ?? event.position?.[2] ?? event.coord?.[2] ?? 0);
  const y = Number(event.y ?? event.position?.y ?? event.position?.[1] ?? event.coord?.[1]);
  return { x, y, z };
}

/** 把世界 JSON 压缩成写作 AI 能直接使用的上下文。 */
export function worldToWritingContext(world) {
  if (!world || typeof world !== 'object') return '';
  const events = Array.isArray(world.events) ? [...world.events] : [];
  events.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));

  const lines = [];
  lines.push(`【世界名称】${world.worldName || world.name || '未命名世界'}`);
  if (world.story) lines.push(`【世界剧情】${world.story}`);
  lines.push(`【地形】${world.terrainType || 'plains'}；seed=${world.seed ?? '未指定'}`);
  if (world.width || world.depth) {
    lines.push(`【地图范围】${world.width || '?'} × ${world.depth || '?'}`);
  }

  const places = new Map();
  for (const event of events) {
    const placeName = event.placeName || event.title || '未命名地点';
    if (!places.has(placeName)) {
      const pos = eventPosition(event);
      places.set(placeName, {
        name: placeName,
        type: event.placeType || event.type || 'place',
        x: pos.x,
        z: pos.z,
        owners: Array.isArray(event.houseOwners) ? event.houseOwners : [],
        events: [],
      });
    }
    places.get(placeName).events.push(event);
  }

  if (places.size) {
    lines.push('【地点与建筑】');
    for (const place of places.values()) {
      const owner = place.owners.length ? `；房屋主人：${place.owners.join('、')}` : '';
      lines.push(`- ${place.name}（${place.type}，坐标 ${place.x}, ${place.z}）${owner}`);
    }
  }

  if (events.length) {
    lines.push('【时间线事件】');
    for (const event of events) {
      const time = Number(event.time);
      const label = Number.isFinite(time) ? `T+${String(Math.round(time)).padStart(3, '0')}` : '时间未知';
      lines.push(
        `- ${label}｜${event.title || '未命名事件'}｜地点：${event.placeName || '未知'}｜${event.description || ''}`
      );
    }
  }

  return lines.join('\n');
}

/** 构造“结合地形写下一章”的提示词。 */
export function buildChapterPrompt({
  world,
  title = '',
  genre = '',
  style = '',
  chapterNumber = 1,
  chapterTitle = '',
  previousStory = '',
  chapterLength = 1200,
} = {}) {
  const context = worldToWritingContext(world);
  const system = [
    '你是一位文笔精湛的华语小说作家。',
    '你必须严格按照给定的世界地形、地点和事件时间线写作，不能改变地名、山名、岛名、房屋主人和已经发生的事件。',
    '写作时要让角色在这些真实地点之间行动，利用山脉、村庄、岛屿、遗迹的距离和地貌推动剧情。',
    '直接输出小说正文，不要解释、不要标题序号、不要 Markdown。',
  ].join('\n');

  const user = [
    `小说标题：《${title || (world?.worldName ?? '未命名')}》`,
    genre ? `题材：${genre}` : '',
    style ? `风格：${style}` : '',
    `这是第 ${chapterNumber} 章${chapterTitle ? `《${chapterTitle}》` : ''}，目标约 ${chapterLength} 字。`,
    '',
    '【世界地形与剧情上下文·必须遵守】',
    context || '（暂无世界地图数据，请根据标题自行构建，但不要与已有剧情冲突）',
    '',
    previousStory
      ? `【前文结尾】\n${String(previousStory).slice(-10000)}\n【前文结束】`
      : '【前文】这是开篇章节，请交代主角与所处地形的关系。',
    '',
    '请紧接前文写作：人物从当前地点出发，经过或到达世界地图上的具体地点；',
    '让地形成为剧情的一部分（山地难行、岛屿隔绝、村庄提供落脚点、遗迹埋藏线索），',
    '同时推动主线冲突，并在结尾留下自然的悬念或阶段性收束。',
  ].filter(Boolean).join('\n');

  return {
    system,
    user,
    context,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
}
