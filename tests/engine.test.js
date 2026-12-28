'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Tags = require('../js/tags.js');
const Anniversaries = require('../js/anniversaries.js');
const Menstrual = require('../js/menstrual.js');
const Todos = require('../js/todos.js');
const Analysis = require('../js/analysis.js');
const Store = require('../js/store.js');

function contact(id, name, positiveTags, negativeTags, extra) {
  return Object.assign({
    id,
    name,
    company: '',
    title: '',
    contact: '',
    notes: '',
    positiveTags: positiveTags || [],
    negativeTags: negativeTags || [],
    isDemo: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }, extra || {});
}

// ---------------------------------------------------------------------------
// 标签：规范化、推荐、去重
// ---------------------------------------------------------------------------

test('标签规范化：整理空白、全角字符，英文忽略大小写', () => {
  assert.equal(Tags.normalizeTag('  喜欢   安静  '), '喜欢 安静');
  assert.equal(Tags.tagKey('  ＨＴＭＬ  '), 'html');
  assert.equal(Tags.tagKey('Html'), Tags.tagKey('HTML'));
  assert.equal(Tags.validateTag('   ').ok, false);
  assert.equal(Tags.validateTag('一二三四五六七八九十一二三四五六七八九十一').ok, false);
  assert.equal(Tags.validateTag('一二三四五六七八九十一二三四五六七八九十').ok, true);
});

test('展示字段保留全角标点，标签与搜索仍做全角半角归一', () => {
  assert.equal(Tags.normalizeDisplay('  活动（测试）  '), '活动（测试）');
  assert.equal(Tags.normalizeDisplay('  林   晓  '), '林 晓');
  assert.equal(Tags.normalizeTag('  ＡＢＣ  '), 'ABC');
  assert.equal(Tags.tagKey('ＡＢＣ'), 'abc');
});

test('标签推荐：输入任意片段即时匹配已有标签，中英文均可', () => {
  const contacts = [
    contact('a', '甲', ['擅长沟通', 'HTML5'], ['不喜欢电话沟通']),
    contact('b', '乙', ['Html 排版', '擅长公开表达'], [])
  ];

  const zh = Tags.suggestTags(contacts, '沟通');
  // 同样包含“沟通”时，更凝练的标签排在前面；没有完全同名标签时仍允许创建新标签。
  assert.deepEqual(zh.suggestions.map((t) => t.label), ['擅长沟通', '不喜欢电话沟通']);
  assert.equal(zh.canCreate, true);
  assert.equal(zh.createLabel, '沟通');

  const en = Tags.suggestTags(contacts, 'hTmL');
  assert.deepEqual(en.suggestions.map((t) => t.label), ['HTML5', 'Html 排版']);
  assert.equal(en.exactExisting, null);
  assert.equal(en.canCreate, true);

  const exact = Tags.suggestTags(contacts, 'html5');
  assert.equal(exact.exactExisting.label, 'HTML5');
  assert.equal(exact.canCreate, false);

  const none = Tags.suggestTags(contacts, '完全不存在');
  assert.equal(none.suggestions.length, 0);
  assert.equal(none.canCreate, true);
  assert.equal(none.createLabel, '完全不存在');
});

test('标签推荐：排除当前联系人已拥有的标签，并提示重复', () => {
  const contacts = [contact('a', '甲', ['擅长沟通', '守时'], ['不喜欢电话沟通'])];
  const result = Tags.suggestTags(contacts, '擅长沟通', { excludeKeys: ['擅长沟通', '守时', '不喜欢电话沟通'] });
  assert.equal(result.suggestions.length, 0);
  assert.ok(result.duplicate);
  assert.equal(result.duplicate.label, '擅长沟通');
  assert.equal(result.canCreate, false);

  const partial = Tags.suggestTags(contacts, '沟通', { excludeKeys: ['擅长沟通', '不喜欢电话沟通'] });
  assert.equal(partial.suggestions.length, 0);
  assert.equal(partial.canCreate, true);
});

test('添加标签：同一联系人内正负两侧都不允许重复，已有标签复用规范写法', () => {
  const contacts = [contact('a', '甲', ['HTML5'], []), contact('b', '乙', [], [])];
  const b = contacts[1];

  const ok = Tags.addTag(b, 'pos', '  html5 ', contacts);
  assert.equal(ok.ok, true);
  assert.equal(ok.label, 'HTML5');
  assert.deepEqual(ok.contact.positiveTags, ['HTML5']);
  assert.deepEqual(b.positiveTags, [], '不应修改传入对象');

  const same = Tags.addTag(ok.contact, 'pos', 'html5', contacts);
  assert.equal(same.ok, false);
  assert.match(same.error, /正向标签中/);

  const opposite = Tags.addTag(ok.contact, 'neg', 'ＨＴＭＬ５', contacts);
  assert.equal(opposite.ok, false);
  assert.match(opposite.error, /正向标签中/);
  assert.match(opposite.error, /不能重复添加同一标签/);

  const fresh = Tags.addTag(ok.contact, 'neg', '无法接受安静场合', contacts);
  assert.equal(fresh.ok, true);
  assert.deepEqual(fresh.contact.negativeTags, ['无法接受安静场合']);

  const removed = Tags.removeTag(fresh.contact, 'neg', '无法接受安静场合');
  assert.deepEqual(removed.negativeTags, []);
  assert.deepEqual(removed.positiveTags, ['HTML5']);
});

test('首页搜索：按姓名、备注、标签、公司、职位、联系方式匹配并给出原因', () => {
  const contacts = [
    contact('a', '林晓', ['擅长沟通', '喜欢安静环境'], [], { company: '星图科技', title: '产品经理', notes: '大学同学，喜欢先理清背景' }),
    contact('b', '周远', ['喜欢热闹氛围'], ['无法接受安静场合'], { notes: '独立设计师' })
  ];

  const byNote = Tags.searchContacts(contacts, { query: '大学' });
  assert.equal(byNote.length, 1);
  assert.equal(byNote[0].contact.name, '林晓');
  assert.ok(byNote[0].reasons.some((r) => r.text === '备注中包含关键词'));

  const byTag = Tags.searchContacts(contacts, { query: '安静' });
  assert.equal(byTag.length, 2);
  assert.ok(byTag[0].reasons.some((r) => r.text === '标签：喜欢安静环境'));
  assert.ok(byTag[1].reasons.some((r) => r.text === '标签：无法接受安静场合'));

  const byName = Tags.searchContacts(contacts, { query: '周' });
  assert.equal(byName.length, 1);
  assert.ok(byName[0].reasons.some((r) => r.text === '姓名：周远'));

  const byCompany = Tags.searchContacts(contacts, { query: '星图' });
  assert.equal(byCompany.length, 1);
  assert.ok(byCompany[0].reasons.some((r) => r.kind === 'company'));

  assert.equal(Tags.searchContacts(contacts, { query: '不存在' }).length, 0);
});

test('首页搜索：点击标签筛选按正负方向精确过滤，并可与关键词组合', () => {
  const contacts = [
    contact('a', '甲', ['擅长沟通'], ['守时']),
    contact('b', '乙', ['守时'], ['擅长沟通'])
  ];

  const pos = Tags.searchContacts(contacts, { tagFilter: { key: Tags.tagKey('擅长沟通'), label: '擅长沟通', polarity: 'pos' } });
  assert.deepEqual(pos.map((r) => r.contact.id), ['a']);
  assert.equal(pos[0].reasons[0].text, '标签：擅长沟通');

  const neg = Tags.searchContacts(contacts, { tagFilter: { key: Tags.tagKey('擅长沟通'), label: '擅长沟通', polarity: 'neg' } });
  assert.deepEqual(neg.map((r) => r.contact.id), ['b']);

  const combined = Tags.searchContacts(contacts, {
    query: '守时',
    tagFilter: { key: Tags.tagKey('守时'), label: '守时', polarity: 'pos' }
  });
  assert.deepEqual(combined.map((r) => r.contact.id), ['b']);
  assert.equal(combined[0].reasons.some((r) => r.text === '标签：守时'), true);

  const noMatch = Tags.searchContacts(contacts, {
    query: '乙',
    tagFilter: { key: Tags.tagKey('守时'), label: '守时', polarity: 'neg' }
  });
  assert.equal(noMatch.length, 0);
});

// ---------------------------------------------------------------------------
// 分析引擎
// ---------------------------------------------------------------------------

test('冲突：同一主题一正一负时列出双方、原始标签、主题与依据', () => {
  const contacts = [
    contact('a', 'A', ['喜欢安静环境'], []),
    contact('b', 'B', [], ['无法接受安静场合'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, contacts);

  assert.equal(result.conflicts.length, 1);
  const conflict = result.conflicts[0];
  assert.equal(conflict.topicId, 'quiet');
  assert.equal(conflict.title, '活动环境偏好可能不一致');
  assert.equal(conflict.sides[0].name, 'A');
  assert.equal(conflict.sides[0].polarity, 'pos');
  assert.deepEqual(conflict.sides[0].tags, ['喜欢安静环境']);
  assert.equal(conflict.sides[1].name, 'B');
  assert.equal(conflict.sides[1].polarity, 'neg');
  assert.deepEqual(conflict.sides[1].tags, ['无法接受安静场合']);
  assert.match(conflict.basis, /喜欢安静环境/);
  assert.match(conflict.basis, /无法接受安静场合/);
  assert.match(conflict.basis, /安静环境/);
  assert.match(conflict.disclaimer, /不是对任何人的确定判断/);

  assert.equal(result.canDo.length, 1);
  assert.match(result.canDo[0].text, /安静/);
  assert.deepEqual(result.canDo[0].evidence.map((e) => e.name), ['A']);
  assert.equal(result.cautions.length, 1);
  assert.deepEqual(result.cautions[0].evidence.map((e) => e.name), ['B']);
});

test('未发现明确冲突：主题无关或没有相反标签时不强行判定', () => {
  const contacts = [
    contact('a', 'A', ['喜欢户外活动', '擅长文字沟通'], []),
    contact('b', 'B', [], ['不喜欢电话沟通'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, contacts);
  assert.equal(result.conflicts.length, 0);
  assert.ok(result.canDo.length >= 2);
  assert.equal(result.cautions.length, 1);
  assert.equal(result.manual.some((m) => m.type === 'unmatched'), false);
});

test('不确定表述、未匹配规则、多主题标签不参与冲突，只进入人工确认', () => {
  const contacts = [
    contact('a', 'A', ['可能不喜欢大型聚会', '喜欢猫', '不喜欢直接沟通'], []),
    contact('b', 'B', ['喜欢大型聚会', '讨厌猫'], ['无法接受安静场合'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, contacts);

  assert.equal(result.conflicts.length, 0);
  const types = result.manual.map((m) => m.type);
  assert.ok(types.includes('uncertain'));
  assert.ok(types.includes('unmatched'));
  assert.ok(types.includes('mismatch'));

  const uncertain = result.manual.find((m) => m.tag === '可能不喜欢大型聚会');
  assert.equal(uncertain.type, 'uncertain');
  assert.match(uncertain.reason, /不确定表述/);

  const unmatched = result.manual.find((m) => m.tag === '喜欢猫');
  assert.equal(unmatched.type, 'unmatched');
  assert.match(unmatched.reason, /不参与自动建议与冲突判断/);

  const mismatch = result.manual.find((m) => m.tag === '不喜欢直接沟通');
  assert.equal(mismatch.type, 'mismatch');
  assert.match(mismatch.reason, /分类可能不一致/);
});

test('标签文字与所在正负分类相反时，不按错误分类参与冲突分析', () => {
  const contacts = [
    contact('a', 'A', ['喜欢安静环境'], []),
    contact('b', 'B', ['无法接受安静场合'], []) // 语义是负向，却放在正向
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, contacts);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.manual.length, 1);
  assert.equal(result.manual[0].type, 'mismatch');
  assert.equal(result.manual[0].name, 'B');
});

test('同一个人自己的相反主题标签不构成人际冲突', () => {
  const contacts = [
    contact('a', 'A', ['喜欢安静环境'], ['无法接受安静场合'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a'] }, contacts);
  assert.equal(result.conflicts.length, 0);
});

test('多人同主题：按不同联系人两两生成冲突，重复参与者只计一次', () => {
  const contacts = [
    contact('a', 'A', ['喜欢安静环境'], []),
    contact('b', 'B', [], ['无法接受安静场合']),
    contact('c', 'C', [], ['受不了太安静'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b', 'c', 'b', 'missing'] }, contacts);
  assert.equal(result.participantCount, 3);
  assert.equal(result.conflicts.length, 2);
  const pairs = result.conflicts.map((item) => item.sides.map((s) => s.name).join('-')).sort();
  assert.deepEqual(pairs, ['A-B', 'A-C']);
  assert.ok(Analysis.classifyTag('受不了太安静').status === 'mapped');
});

test('同一相对偏好组但不同主题：只提示人工确认，不判定为冲突', () => {
  const contacts = [
    contact('a', 'A', ['喜欢安静环境'], []),
    contact('b', 'B', ['喜欢热闹氛围'], [])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, contacts);
  assert.equal(result.conflicts.length, 0);
  const related = result.manual.filter((m) => m.type === 'related');
  assert.equal(related.length, 1);
  assert.match(related[0].title, /环境氛围/);
  assert.ok(related[0].evidence.some((e) => e.tag === '喜欢安静环境'));
  assert.ok(related[0].evidence.some((e) => e.tag === '喜欢热闹氛围'));
});

test('同一相对偏好组方向一致时不提示分歧', () => {
  const contacts = [
    contact('a', 'A', ['喜欢安静环境'], []),
    contact('b', 'B', [], ['不喜欢热闹'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, contacts);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.manual.filter((m) => m.type === 'related').length, 0);
});

test('同一对人已有明确冲突时，不再为同一偏好组重复生成相关提示', () => {
  const contacts = [
    contact('a', 'A', ['喜欢安静环境'], []),
    contact('b', 'B', ['喜欢热闹氛围'], ['无法接受安静场合'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, contacts);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.manual.filter((m) => m.type === 'related').length, 0);
});

test('计划与变化：需要提前计划与喜欢即兴安排构成冲突；与喜欢按流程方向一致', () => {
  assert.equal(Analysis.classifyTag('需要提前计划').status, 'mapped');
  assert.equal(Analysis.classifyTag('需要提前计划').topic, 'spontaneity');
  assert.equal(Analysis.classifyTag('需要提前计划').polarity, 'neg');

  const conflictContacts = [
    contact('a', 'A', ['喜欢即兴安排'], []),
    contact('b', 'B', [], ['需要提前计划'])
  ];
  const conflict = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, conflictContacts);
  assert.equal(conflict.conflicts.length, 1);
  assert.equal(conflict.conflicts[0].topicId, 'spontaneity');

  const alignedContacts = [
    contact('a', 'A', ['喜欢按流程'], []),
    contact('b', 'B', [], ['需要提前计划'])
  ];
  const aligned = Analysis.analyzeActivity({ participantIds: ['a', 'b'] }, alignedContacts);
  assert.equal(aligned.conflicts.length, 0);
  assert.equal(aligned.manual.filter((m) => m.type === 'related').length, 0);
});

test('主题标签与建议汇总：同一主题合并依据，建议语气为组织参考', () => {
  const contacts = [
    contact('a', 'A', ['擅长公开表达'], []),
    contact('b', 'B', ['擅长文字沟通'], ['对当众发言感到紧张']),
    contact('c', 'C', [], ['不够果断'])
  ];
  const result = Analysis.analyzeActivity({ participantIds: ['a', 'b', 'c'] }, contacts);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].topicId, 'public_speaking');
  assert.equal(result.conflicts[0].sides[0].name, 'A');
  assert.equal(result.conflicts[0].sides[1].name, 'B');

  const publicSpeaking = result.canDo.find((item) => item.topicId === 'public_speaking');
  assert.ok(publicSpeaking);
  assert.match(publicSpeaking.text, /可邀请/);

  const unmatched = result.manual.find((m) => m.tag === '不够果断');
  assert.equal(unmatched.type, 'unmatched');
});

test('语义不匹配的标签不会仅因文字包含关键词就被判为冲突', () => {
  // “需要安静才能专注”是正向时间/环境偏好，但“不需要安静”应归为负向。
  assert.equal(Analysis.classifyTag('需要安静才能专注').topic, 'quiet');
  assert.equal(Analysis.classifyTag('需要安静才能专注').polarity, 'pos');
  assert.equal(Analysis.classifyTag('不需要安静').topic, 'quiet');
  assert.equal(Analysis.classifyTag('不需要安静').polarity, 'neg');
  assert.equal(Analysis.classifyTag('从不迟到').topic, 'punctuality');
  assert.equal(Analysis.classifyTag('从不迟到').polarity, 'pos');
  assert.equal(Analysis.classifyTag('经常迟到').polarity, 'neg');
});

test('没有参与人时返回空结果与空统计', () => {
  const result = Analysis.analyzeActivity({ participantIds: [] }, [contact('a', 'A', ['擅长沟通'], [])]);
  assert.equal(result.hasParticipants, false);
  assert.equal(result.canDo.length, 0);
  assert.equal(result.cautions.length, 0);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.manual.length, 0);
  assert.equal(result.stats.conflicts, 0);
});

test('示例数据：两个活动都包含可展示的冲突与人工确认项', () => {
  const seed = Store.createSeedState();
  assert.equal(seed.contacts.length, 4);
  assert.ok(seed.contacts.every((c) => c.isDemo === true));
  assert.ok(seed.activities.every((a) => a.isDemo === true));

  const exchange = Analysis.analyzeActivity(seed.activities[0], seed.contacts);
  assert.equal(exchange.conflicts.length, 2);
  assert.ok(exchange.conflicts.some((c) => c.topicId === 'quiet'));
  assert.ok(exchange.conflicts.some((c) => c.topicId === 'spontaneity'));
  assert.ok(exchange.manual.some((m) => m.type === 'uncertain' && m.tag === '可能不喜欢大型聚会'));
  assert.equal(exchange.canDo.length, 10);
  assert.equal(exchange.cautions.length, 6);

  const dinner = Analysis.analyzeActivity(seed.activities[1], seed.contacts);
  assert.equal(dinner.conflicts.length, 2);
  assert.ok(dinner.conflicts.some((c) => c.topicId === 'public_speaking'));
  assert.ok(dinner.conflicts.some((c) => c.topicId === 'punctuality'));
  assert.equal(dinner.manual.filter((m) => m.type === 'uncertain').length, 2);
});

// ---------------------------------------------------------------------------
// 本地存储（Node 中使用内存 storage 模拟 localStorage）
// ---------------------------------------------------------------------------

class MemoryStorage {
  constructor() {
    this.map = new Map();
    this.failWrites = false;
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

function installStorage(storage) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true
  });
}

test('存储：首次打开展示示例数据，刷新后保留用户修改，删除示例后不自动补回', () => {
  const storage = new MemoryStorage();
  installStorage(storage);

  let info = Store.load();
  assert.equal(info.storageAvailable, true);
  assert.equal(Store.getState().contacts.length, 4);
  assert.equal(Store.getState().activities.length, 2);
  assert.ok(storage.getItem(Store.STORAGE_KEY), '首次打开应写入存档');

  // 新增联系人 + 关联活动，再模拟重新打开
  const created = Store.saveContact({ name: '  测试联系人  ', positiveTags: ['擅长沟通'], negativeTags: [] });
  assert.equal(created.ok, true);
  assert.equal(created.contact.name, '测试联系人');
  const activity = Store.saveActivity({ name: '新活动', participantIds: [created.contact.id, 'not-exist'] });
  assert.equal(activity.ok, true);
  assert.deepEqual(activity.activity.participantIds, [created.contact.id]);

  Store.load();
  assert.equal(Store.getState().contacts.length, 5);
  assert.ok(Store.findActivity(activity.activity.id));

  // 删除示例联系人应同步从活动中移除，并在重新打开后保持
  const removed = Store.deleteContact('demo-contact-lin');
  assert.equal(removed.ok, true);
  assert.equal(removed.affectedActivities, 2);
  Store.load();
  assert.equal(Store.getState().contacts.length, 4);
  assert.equal(Store.findContact('demo-contact-lin'), null);
  assert.ok(Store.getState().activities.every((a) => !a.participantIds.includes('demo-contact-lin')));

  // 删除全部示例数据并重新打开，不应自动补回
  ['demo-contact-zhou', 'demo-contact-chen', 'demo-contact-su', created.contact.id].forEach((id) => Store.deleteContact(id));
  Store.getState().activities.slice().forEach((a) => Store.deleteActivity(a.id));
  Store.load();
  assert.equal(Store.getState().contacts.length, 0);
  assert.equal(Store.getState().activities.length, 0);
});

test('存储：损坏的存档不直接丢弃，载入示例并在下次保存前备份', () => {
  const storage = new MemoryStorage();
  installStorage(storage);
  storage.setItem(Store.STORAGE_KEY, '{ 这不是合法 JSON');

  const info = Store.load();
  assert.match(info.loadNotice, /存档格式异常/);
  assert.equal(Store.getState().contacts.length, 4);

  const saved = Store.saveContact({ name: '新联系人', positiveTags: [], negativeTags: [] });
  assert.equal(saved.persisted, true);
  assert.equal(Store.getInfo().loadNotice, '', '备份完成后异常提示应在下次保存后清除');
  const backupKeys = Array.from(storage.map.keys()).filter((key) => key.startsWith(Store.STORAGE_KEY + '.backup.'));
  assert.equal(backupKeys.length, 1);
  assert.equal(storage.getItem(backupKeys[0]), '{ 这不是合法 JSON');
  assert.doesNotThrow(() => JSON.parse(storage.getItem(Store.STORAGE_KEY)));
});

test('存储：写入失败时保留内存修改并返回可理解的错误状态', () => {
  const storage = new MemoryStorage();
  installStorage(storage);
  Store.load();
  storage.failWrites = true;

  const saved = Store.saveContact({ name: '暂时无法落盘', positiveTags: [], negativeTags: [] });
  assert.equal(saved.ok, true);
  assert.equal(saved.persisted, false);
  assert.match(saved.error, /保存到本地存储失败/);
  assert.equal(Store.getInfo().storageAvailable, false);
  assert.ok(Store.getState().contacts.some((c) => c.name === '暂时无法落盘'), '本次会话内仍应可用');

  storage.failWrites = false;
  const retried = Store.saveContact({ name: '恢复保存', positiveTags: [], negativeTags: [] });
  assert.equal(retried.persisted, true);
  assert.equal(Store.getInfo().storageError, '');
});

// ---------------------------------------------------------------------------
// 纪念日、日历提醒、性别与全字段搜索
// ---------------------------------------------------------------------------

test('纪念日日期解析：校验真实公历日期与范围', () => {
  assert.equal(Anniversaries.normalizeDate(' 2026-05-20 '), '2026-05-20');
  assert.equal(Anniversaries.normalizeDate('2026-02-30'), '');
  assert.equal(Anniversaries.normalizeDate('2026-13-01'), '');
  assert.equal(Anniversaries.normalizeDate('1899-12-31'), '');
  assert.equal(Anniversaries.normalizeDate('2026/05/20'), '');
  assert.equal(Anniversaries.formatMonthDay('1992-05-20'), '5月20日');
  assert.equal(Anniversaries.formatFullDate('1992-05-20'), '1992年5月20日');
});

test('纪念日下一次提醒：今天、明天、跨年、2 月 29 日与未来日期', () => {
  const today = Anniversaries.nextOccurrence('1992-05-20', new Date(2026, 4, 20));
  assert.equal(today.days, 0);
  assert.equal(today.isToday, true);
  assert.equal(today.stamp, '2026-05-20');

  const tomorrow = Anniversaries.nextOccurrence('1992-05-20', new Date(2026, 4, 19));
  assert.equal(tomorrow.days, 1);
  assert.equal(tomorrow.stamp, '2026-05-20');

  const nextYear = Anniversaries.nextOccurrence('1992-05-20', new Date(2026, 4, 21));
  assert.equal(nextYear.days, 364);
  assert.equal(nextYear.stamp, '2027-05-20');

  // 2 月 29 日：平年按 2 月 28 日提醒，闰年正常在 2 月 29 日提醒
  const nonLeap = Anniversaries.nextOccurrence('2000-02-29', new Date(2026, 1, 27));
  assert.equal(nonLeap.stamp, '2026-02-28');
  assert.equal(nonLeap.days, 1);
  assert.equal(Anniversaries.matchesDate('2000-02-29', 2026, 2, 28), true);
  assert.equal(Anniversaries.matchesDate('2000-02-29', 2026, 3, 1), false);
  const leap = Anniversaries.nextOccurrence('2000-02-29', new Date(2028, 1, 28));
  assert.equal(leap.stamp, '2028-02-29');
  assert.equal(leap.days, 1);

  // 未来原始日期不会提前到原始年份之前提醒
  const future = Anniversaries.nextOccurrence('2030-01-01', new Date(2026, 11, 28));
  assert.equal(future.stamp, '2030-01-01');
  assert.equal(future.year, 2030);
});

test('纪念日提醒：今日列表、指定日期、即将到来排序与单联系人列表', () => {
  const contacts = [
    contact('a', '林晓', [], [], {
      gender: '女',
      anniversaries: [
        { id: 'a1', title: '生日', date: '1992-05-20' },
        { id: 'a2', title: '认识纪念日', date: '2024-05-20' }
      ]
    }),
    contact('b', '周远', [], [], {
      gender: '男',
      anniversaries: [{ id: 'b1', title: '生日', date: '1991-05-22' }]
    }),
    contact('c', '陈嘉', [], [], { gender: '男', anniversaries: [] })
  ];

  const todayEntries = Anniversaries.todayEntries(contacts, new Date(2026, 4, 20));
  assert.equal(todayEntries.length, 2);
  assert.ok(todayEntries.every((entry) => entry.contact.id === 'a' && entry.days === 0));

  const onDate = Anniversaries.entriesOnDate(contacts, 2026, 5, 22);
  assert.equal(onDate.length, 1);
  assert.equal(onDate[0].contact.name, '周远');

  const upcoming = Anniversaries.upcoming(contacts, new Date(2026, 4, 20));
  assert.equal(upcoming.length, 3);
  assert.deepEqual(upcoming.map((entry) => entry.days), [0, 0, 2]);
  assert.ok(upcoming.slice(0, 2).every((entry) => entry.contact.name === '林晓'));
  assert.deepEqual(new Set(upcoming.slice(0, 2).map((entry) => entry.anniversary.title)), new Set(['生日', '认识纪念日']));
  assert.equal(upcoming[2].contact.name, '周远');

  const one = Anniversaries.forContact(contacts[0], new Date(2026, 4, 19));
  assert.equal(one.length, 2);
  assert.ok(one.every((item) => item.next.days === 1));
});

test('性别规范化与搜索：备注、性别、纪念日均可作为匹配原因', () => {
  assert.equal(Tags.normalizeGender('男'), '男');
  assert.equal(Tags.normalizeGender(' 女 '), '女');
  assert.equal(Tags.normalizeGender('male'), '男');
  assert.equal(Tags.normalizeGender('Female'), '女');
  assert.equal(Tags.normalizeGender('其他'), '');
  assert.equal(Tags.normalizeGender(null), '');

  const contacts = [
    contact('a', '林晓', ['擅长沟通'], [], {
      notes: '大学同学，读书会认识，喜欢先理清背景',
      company: '星图科技',
      title: '产品经理',
      contact: '138-0000-0001',
      gender: '女',
      anniversaries: [
        { id: 'a1', title: '生日', date: '1992-05-20' },
        { id: 'a2', title: '认识纪念日', date: '2024-10-08' }
      ]
    }),
    contact('b', '周远', ['喜欢热闹氛围'], [], { notes: '独立设计师', gender: '男', anniversaries: [] })
  ];

  const byNote = Tags.searchContacts(contacts, { query: '读书会' });
  assert.equal(byNote.length, 1);
  assert.equal(byNote[0].contact.name, '林晓');
  assert.ok(byNote[0].reasons.some((reason) => reason.kind === 'notes' && reason.text === '备注中包含关键词'));

  const byGender = Tags.searchContacts(contacts, { query: '男' });
  assert.equal(byGender.length, 1);
  assert.equal(byGender[0].contact.name, '周远');
  assert.ok(byGender[0].reasons.some((reason) => reason.kind === 'gender' && reason.text === '性别：男'));

  const byTitle = Tags.searchContacts(contacts, { query: '生日' });
  assert.deepEqual(byTitle.map((item) => item.contact.name), ['林晓']);
  assert.ok(byTitle[0].reasons.some((reason) => reason.kind === 'anniversary' && reason.text === '纪念日：生日 · 5月20日'));

  const byMonthDay = Tags.searchContacts(contacts, { query: '5月20日' });
  assert.deepEqual(byMonthDay.map((item) => item.contact.name), ['林晓']);
  const byDashDate = Tags.searchContacts(contacts, { query: '10-08' });
  assert.deepEqual(byDashDate.map((item) => item.contact.name), ['林晓']);
  assert.ok(byDashDate[0].reasons.some((reason) => reason.text === '纪念日：认识纪念日 · 10月8日'));

  const byCompany = Tags.searchContacts(contacts, { query: '星图' });
  assert.equal(byCompany.length, 1);
  assert.equal(Tags.searchContacts(contacts, { query: '不存在' }).length, 0);

  // 老数据缺少 gender / anniversaries 字段时不应报错
  const legacy = [contact('old', '老数据', ['守时'], [], {})];
  assert.equal(Tags.searchContacts(legacy, { query: '老数据' }).length, 1);
});

test('存储：性别与纪念日的保存、校验、移除、刷新保留与旧存档兼容', () => {
  const storage = new MemoryStorage();
  installStorage(storage);
  Store.load();

  const saved = Store.saveContact({
    name: '测试性别', gender: '女', positiveTags: [], negativeTags: [], notes: '备注可搜索'
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.contact.gender, '女');
  assert.deepEqual(saved.contact.anniversaries, []);

  const id = saved.contact.id;
  const added = Store.addAnniversary(id, { title: '  生日  ', date: '1995-03-08' });
  assert.equal(added.ok, true);
  assert.equal(added.anniversary.title, '生日');
  assert.equal(added.anniversary.date, '1995-03-08');
  assert.equal(added.persisted, true);

  // 校验：空名称、非法日期、重复名称
  assert.equal(Store.addAnniversary(id, { title: '  ', date: '2026-01-01' }).ok, false);
  assert.match(Store.addAnniversary(id, { title: '旅行纪念', date: '2026-02-30' }).error, /有效的纪念日日期/);
  assert.match(Store.addAnniversary(id, { title: '生日', date: '2000-01-01' }).error, /已经记录过/);
  assert.equal(Store.findContact(id).anniversaries.length, 1);

  // 编辑联系人时不传 anniversaries 不应丢失纪念日；性别可更新
  const edited = Store.saveContact({
    id, name: '测试性别（已编辑）', gender: '男', positiveTags: ['守时'], negativeTags: [], notes: '备注可搜索'
  });
  assert.equal(edited.ok, true);
  assert.equal(edited.contact.gender, '男');
  assert.equal(edited.contact.anniversaries.length, 1);
  assert.equal(edited.contact.anniversaries[0].title, '生日');

  // 重新加载后仍保留，并可被搜索到
  Store.load();
  const reloaded = Store.findContact(id);
  assert.equal(reloaded.gender, '男');
  assert.equal(reloaded.anniversaries[0].date, '1995-03-08');
  const byGender = Tags.searchContacts(Store.getState().contacts, { query: '男' });
  assert.ok(byGender.some((item) => item.contact.id === id));
  const byAnniversary = Tags.searchContacts(Store.getState().contacts, { query: '3月8日' });
  assert.ok(byAnniversary.some((item) => item.contact.id === id));
  const byNote = Tags.searchContacts(Store.getState().contacts, { query: '备注可搜索' });
  assert.ok(byNote.some((item) => item.contact.id === id));

  // 移除纪念日
  const removed = Store.removeAnniversary(id, added.anniversary.id);
  assert.equal(removed.ok, true);
  assert.equal(removed.persisted, true);
  assert.deepEqual(Store.findContact(id).anniversaries, []);
  assert.equal(Store.removeAnniversary(id, added.anniversary.id).ok, false);

  // 旧存档缺少 gender 与 anniversaries 时正常载入并补全默认值
  const oldState = {
    version: 1,
    seeded: true,
    contacts: [{ id: 'old-contact', name: '旧存档联系人', positiveTags: ['守时'], negativeTags: [] }],
    activities: []
  };
  storage.setItem(Store.STORAGE_KEY, JSON.stringify(oldState));
  Store.load();
  const oldContact = Store.findContact('old-contact');
  assert.equal(oldContact.gender, '');
  assert.deepEqual(oldContact.anniversaries, []);

  // 示例数据包含性别与纪念日；示例“认识纪念日”会在 6 天后提醒
  const seeded = Store.createSeedState();
  assert.ok(seeded.contacts.every((item) => item.gender === '男' || item.gender === '女'));
  assert.ok(seeded.contacts.some((item) => item.anniversaries.length > 0));
  const seededUpcoming = Anniversaries.upcoming(seeded.contacts, new Date());
  assert.ok(seededUpcoming.some((entry) => entry.anniversary.title === '认识纪念日' && entry.days === 6));
});

// ---------------------------------------------------------------------------
// 生理期日历与生理期提醒
// ---------------------------------------------------------------------------

test('生理期日历：记录校验（日期、周期、经期天数与提醒天数）', () => {
  const now = new Date(2026, 11, 28);
  const ok = Menstrual.validate({ lastStart: '2026-12-20', cycleLength: 28, periodLength: 5, remindDays: 2 }, now);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { lastStart: '2026-12-20', cycleLength: 28, periodLength: 5, remindDays: 2 });

  assert.equal(Menstrual.validate({ lastStart: '2026-12-29', cycleLength: 28, periodLength: 5, remindDays: 2 }, now).ok, false, '开始日期不能晚于今天');
  assert.match(Menstrual.validate({ lastStart: '2026-02-30', cycleLength: 28, periodLength: 5, remindDays: 2 }, now).error, /有效的上次月经开始日期/);
  assert.match(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 20, periodLength: 5, remindDays: 2 }, now).error, /周期长度/);
  assert.match(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 46, periodLength: 5, remindDays: 2 }, now).error, /周期长度/);
  assert.match(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 28.5, periodLength: 5, remindDays: 2 }, now).error, /周期长度/);
  assert.match(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 28, periodLength: 1, remindDays: 2 }, now).error, /经期天数/);
  assert.match(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 28, periodLength: 11, remindDays: 2 }, now).error, /经期天数/);
  assert.equal(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 21, periodLength: 10, remindDays: -1 }, now).ok, true, '-1 表示不提醒');
  assert.equal(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 28, periodLength: 5, remindDays: 7 }, now).ok, true);
  assert.equal(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 28, periodLength: 5, remindDays: 8 }, now).ok, false);
  assert.equal(Menstrual.validate({ lastStart: '2026-12-01', cycleLength: 28, periodLength: 5, remindDays: -2 }, now).ok, false);

  const normalized = Menstrual.normalize({ lastStart: '2026-12-01', cycleLength: 200, periodLength: 0, remindDays: 99 });
  assert.deepEqual(normalized, { lastStart: '2026-12-01', cycleLength: 45, periodLength: 2, remindDays: 7 });
  assert.deepEqual(Menstrual.normalize({ lastStart: '2026-12-01' }), { lastStart: '2026-12-01', cycleLength: 28, periodLength: 5, remindDays: 2 });
  assert.equal(Menstrual.normalize({ lastStart: 'bad' }), null);
  assert.equal(Menstrual.normalize(null), null);
});

test('生理期日历：经期推算、进行中、提醒窗口与跨年', () => {
  const m = { lastStart: '2026-12-01', cycleLength: 28, periodLength: 5, remindDays: 2 };

  assert.equal(Menstrual.dayState(m, '2026-11-30'), null, '开始日期之前不推算');
  assert.deepEqual(Menstrual.dayState(m, '2026-12-01'), { state: 'actual', cycleIndex: 0, dayInPeriod: 1, startDate: '2026-12-01' });
  assert.equal(Menstrual.dayState(m, '2026-12-05').dayInPeriod, 5);
  assert.equal(Menstrual.dayState(m, '2026-12-06'), null);
  assert.deepEqual(Menstrual.dayState(m, '2026-12-29'), { state: 'predicted', cycleIndex: 1, dayInPeriod: 1, startDate: '2026-12-29' });
  assert.equal(Menstrual.dayState(m, '2027-01-02').cycleIndex, 1);

  // 2026-12-28：距下一周期开始（12-29）还有 1 天，已进入提前 2 天提醒窗口
  const before = Menstrual.nextPeriod(m, new Date(2026, 11, 28));
  assert.equal(before.ongoing, false);
  assert.equal(before.startDate, '2026-12-29');
  assert.equal(before.daysUntilStart, 1);
  const reminder = Menstrual.nextReminder(m, new Date(2026, 11, 28));
  assert.equal(reminder.reminderDate, '2026-12-28', '目标提醒日已过时按今天提醒');
  assert.equal(reminder.inWindow, true);
  assert.equal(reminder.isReminderDay, true);

  // 2026-12-26：提前 2 天的目标日
  assert.equal(Menstrual.nextReminder(m, new Date(2026, 11, 26)).reminderDate, '2026-12-27');
  assert.equal(Menstrual.nextReminder(m, new Date(2026, 11, 26)).inWindow, false, '不在窗口内不提醒');

  // 2026-12-29：预计开始当天不算进行中，仍然提醒
  const startDay = Menstrual.nextPeriod(m, new Date(2026, 11, 29));
  assert.equal(startDay.ongoing, false);
  assert.equal(startDay.startDate, '2026-12-29');
  assert.equal(startDay.daysUntilStart, 0);
  assert.equal(Menstrual.nextReminder(m, new Date(2026, 11, 29)).inWindow, true);

  // 进行中：提醒顺延到下一个周期
  const ongoing = Menstrual.nextPeriod(m, new Date(2026, 11, 2));
  assert.equal(ongoing.ongoing, true);
  assert.equal(ongoing.dayInPeriod, 2);
  assert.equal(ongoing.startDate, '2026-12-01');
  const ongoingReminder = Menstrual.nextReminder(m, new Date(2026, 11, 2));
  assert.equal(ongoingReminder.startDate, '2026-12-29');
  assert.equal(ongoingReminder.reminderDate, '2026-12-27');
  assert.equal(ongoingReminder.inWindow, false);

  // 不提醒
  assert.equal(Menstrual.nextReminder(Object.assign({}, m, { remindDays: -1 }), new Date(2026, 11, 28)), null);

  // 跨年 + 月历状态
  const crossYear = { lastStart: '2026-12-20', cycleLength: 28, periodLength: 5, remindDays: 2 };
  assert.equal(Menstrual.nextPeriod(crossYear, new Date(2026, 11, 26)).startDate, '2027-01-17');
  const jan = Menstrual.monthDays(crossYear, 2027, 1);
  assert.equal(jan[17].state, 'predicted');
  assert.equal(jan[21].dayInPeriod, 5);
  assert.equal(jan[22], undefined);
  const dec = Menstrual.monthDays(crossYear, 2026, 12);
  assert.equal(dec[20].state, 'actual');
  assert.equal(dec[24].dayInPeriod, 5);
});

test('生理期日历：提醒列表只包含窗口内联系人并按天数排序', () => {
  const now = new Date(2026, 11, 28);
  const contacts = [
    { id: 'a', name: '林晓', menstrual: { lastStart: '2026-12-01', cycleLength: 28, periodLength: 5, remindDays: 2 } },
    { id: 'b', name: '苏然', menstrual: { lastStart: '2026-11-30', cycleLength: 28, periodLength: 5, remindDays: 2 } },
    { id: 'c', name: '周远', menstrual: { lastStart: '2026-12-01', cycleLength: 28, periodLength: 5, remindDays: 0 } },
    { id: 'd', name: '陈嘉', menstrual: null }
  ];
  const list = Menstrual.reminders(contacts, now);
  assert.deepEqual(list.map((item) => item.contact.id), ['b', 'a']);
  assert.equal(list[0].daysUntilStart, 0);
  assert.equal(list[1].daysUntilStart, 1);
});

test('存储：生理期日历的保存、校验、更新、清除、刷新保留与旧存档兼容', () => {
  const storage = new MemoryStorage();
  installStorage(storage);
  Store.load();

  const created = Store.saveContact({ name: '周期测试', gender: '女', positiveTags: [], negativeTags: [] });
  assert.equal(created.ok, true);
  assert.equal(created.contact.menstrual, null, '新联系人默认没有生理期日历');

  const id = created.contact.id;
  const saved = Store.saveMenstrual(id, { lastStart: '2026-12-20', cycleLength: 30, periodLength: 6, remindDays: 3 });
  assert.equal(saved.ok, true);
  assert.equal(saved.persisted, true);
  assert.deepEqual(saved.contact.menstrual, { lastStart: '2026-12-20', cycleLength: 30, periodLength: 6, remindDays: 3 });

  // 非法输入不覆盖已有记录
  const bad = Store.saveMenstrual(id, { lastStart: '2999-01-01', cycleLength: 30, periodLength: 6, remindDays: 3 });
  assert.equal(bad.ok, false);
  assert.equal(Store.findContact(id).menstrual.lastStart, '2026-12-20');
  assert.equal(Store.saveMenstrual('not-exist', { lastStart: '2026-12-20', cycleLength: 28, periodLength: 5, remindDays: 2 }).ok, false);

  // 编辑联系人资料不丢失生理期日历；重新加载后保留
  const edited = Store.saveContact({ id, name: '周期测试（已编辑）', gender: '女', positiveTags: [], negativeTags: [] });
  assert.equal(edited.ok, true);
  assert.equal(edited.contact.menstrual.cycleLength, 30);
  Store.load();
  const reloaded = Store.findContact(id);
  assert.equal(reloaded.menstrual.lastStart, '2026-12-20');
  assert.equal(reloaded.menstrual.remindDays, 3);

  // 清除后刷新保持为空
  const cleared = Store.clearMenstrual(id);
  assert.equal(cleared.ok, true);
  assert.equal(Store.clearMenstrual(id).ok, false);
  Store.load();
  assert.equal(Store.findContact(id).menstrual, null);

  // 旧存档缺少 menstrual 字段时正常载入并补 null
  storage.setItem(Store.STORAGE_KEY, JSON.stringify({
    version: 1,
    seeded: true,
    contacts: [{ id: 'old-contact', name: '旧存档联系人', positiveTags: [], negativeTags: [] }],
    activities: []
  }));
  Store.load();
  assert.equal(Store.findContact('old-contact').menstrual, null);
});

// ---------------------------------------------------------------------------
// 待办与到期提醒
// ---------------------------------------------------------------------------

test('待办：内容、日期、提前通知天数与备注校验', () => {
  const ok = Todos.validate({ title: '  给林晓寄生日礼物  ', date: '2026-12-30', remindDays: 2, notes: ' 买书 ' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { title: '给林晓寄生日礼物', date: '2026-12-30', remindDays: 2, notes: '买书', done: false });

  assert.match(Todos.validate({ title: ' ', date: '2026-12-30' }).error, /请填写待办事项/);
  assert.match(Todos.validate({ title: 'a'.repeat(41), date: '2026-12-30' }).error, /不能超过 40/);
  assert.match(Todos.validate({ title: '测试', date: '2026-02-30' }).error, /有效的日期/);
  assert.match(Todos.validate({ title: '测试', date: '2026-12-30', remindDays: 31 }).error, /提前通知天数/);
  assert.match(Todos.validate({ title: '测试', date: '2026-12-30', remindDays: -2 }).error, /提前通知天数/);
  assert.match(Todos.validate({ title: '测试', date: '2026-12-30', notes: 'x'.repeat(201) }).error, /备注不能超过/);
  assert.equal(Todos.validate({ title: '不提醒', date: '2026-12-30', remindDays: -1 }).ok, true);

  assert.deepEqual(Todos.normalize({ title: '  整理  桌面 ', date: '2026-12-30', remindDays: 99, notes: ' ok ' }), {
    title: '整理 桌面', date: '2026-12-30', remindDays: 30, notes: 'ok', done: false
  });
  assert.equal(Todos.normalize({ title: '', date: '2026-12-30' }), null);
  assert.equal(Todos.normalize({ title: '测试', date: 'bad' }), null);
});

test('待办：提醒窗口、已完成与过期不提醒、状态与排序', () => {
  const now = new Date(2026, 11, 28);
  const todo = Todos.nextReminder({ title: '甲', date: '2026-12-30', remindDays: 2, done: false }, now);
  assert.equal(todo.reminderDate, '2026-12-28');
  assert.equal(todo.daysUntil, 2);
  assert.equal(todo.inWindow, true);
  assert.equal(todo.isReminderDay, true);

  const later = Todos.nextReminder({ title: '甲', date: '2026-12-30', remindDays: 2, done: false }, new Date(2026, 11, 27));
  assert.equal(later.reminderDate, '2026-12-28');
  assert.equal(later.inWindow, false);

  const dueToday = Todos.nextReminder({ title: '乙', date: '2026-12-28', remindDays: 0, done: false }, now);
  assert.equal(dueToday.daysUntil, 0);
  assert.equal(dueToday.inWindow, true);
  assert.equal(dueToday.reminderDate, '2026-12-28');

  assert.equal(Todos.nextReminder({ title: '丙', date: '2026-12-30', remindDays: 2, done: true }, now), null, '已完成不提醒');
  assert.equal(Todos.nextReminder({ title: '丁', date: '2026-12-20', remindDays: 2, done: false }, now), null, '已过期不提醒');
  assert.equal(Todos.nextReminder({ title: '戊', date: '2026-12-30', remindDays: -1, done: false }, now), null, '不提醒');

  const list = Todos.reminders([
    { title: '乙', date: '2026-12-28', remindDays: 0, done: false },
    { title: '甲', date: '2026-12-30', remindDays: 2, done: false },
    { title: '丙', date: '2026-12-29', remindDays: 0, done: true },
    { title: '丁', date: '2027-01-05', remindDays: 1, done: false }
  ], now);
  assert.deepEqual(list.map((item) => item.todo.title), ['乙', '甲']);
  assert.deepEqual(list.map((item) => item.daysUntil), [0, 2]);

  assert.equal(Todos.status({ date: '2026-12-20', done: false }, now).label, '已逾期 8 天');
  assert.equal(Todos.status({ date: '2026-12-28', done: false }, now).label, '今天到期');
  assert.equal(Todos.status({ date: '2026-12-29', done: false }, now).label, '明天到期');
  assert.equal(Todos.status({ date: '2027-01-02', done: false }, now).label, '5 天后到期');
  assert.equal(Todos.status({ date: '2026-12-28', done: true }, now).label, '已完成');

  const sorted = Todos.sortForList([
    { title: '已办', date: '2026-12-20', done: true },
    { title: '晚', date: '2027-01-05', done: false },
    { title: '早', date: '2026-12-28', done: false }
  ]);
  assert.deepEqual(sorted.map((item) => item.title), ['早', '晚', '已办']);
});

test('存储：待办的保存、校验、完成切换、删除、刷新保留与旧存档兼容', () => {
  const storage = new MemoryStorage();
  installStorage(storage);
  const info = Store.load();
  assert.equal(info.demoTodos, 1, '首次打开包含一条示例待办');
  assert.equal(Store.getState().todos.length, 1);

  assert.equal(Store.saveTodo({ title: '  ', date: '2026-12-30' }).ok, false);
  assert.equal(Store.saveTodo({ title: '无效日期', date: '2026-02-30' }).ok, false);
  assert.equal(Store.saveTodo({ title: '测试', date: '2026-12-30', remindDays: 99 }).ok, false);

  const saved = Store.saveTodo({ title: '  寄生日礼物  ', date: '2026-12-30', remindDays: 2, notes: ' 买书 ' });
  assert.equal(saved.ok, true);
  assert.equal(saved.persisted, true);
  assert.equal(saved.todo.title, '寄生日礼物');
  assert.equal(saved.todo.done, false);
  const id = saved.todo.id;

  const edited = Store.saveTodo({ id, title: '寄生日礼物（改）', date: '2026-12-31', remindDays: 1, notes: ' 记得写卡片 ' });
  assert.equal(edited.ok, true);
  assert.equal(edited.todo.id, id);
  assert.equal(edited.todo.date, '2026-12-31');

  Store.load();
  let reloaded = Store.findTodo(id);
  assert.equal(reloaded.title, '寄生日礼物（改）');
  assert.equal(reloaded.remindDays, 1);

  const toggled = Store.toggleTodo(id);
  assert.equal(toggled.ok, true);
  assert.equal(toggled.todo.done, true);
  assert.equal(Todos.nextReminder(Store.findTodo(id), new Date(2026, 11, 28)), null, '完成后不再提醒');
  Store.load();
  assert.equal(Store.findTodo(id).done, true);

  const removed = Store.deleteTodo(id);
  assert.equal(removed.ok, true);
  assert.equal(Store.deleteTodo(id).ok, false);
  Store.load();
  assert.equal(Store.findTodo(id), null);

  // 旧存档缺少 todos 字段时补为空数组
  storage.setItem(Store.STORAGE_KEY, JSON.stringify({
    version: 1, seeded: true,
    contacts: [{ id: 'old-contact', name: '旧存档联系人', positiveTags: [], negativeTags: [] }],
    activities: []
  }));
  Store.load();
  assert.deepEqual(Store.getState().todos, []);
});

// ---------------------------------------------------------------------------
// 通讯录首字母索引
// ---------------------------------------------------------------------------

test('联系人首字母：英文、中文常见姓氏、多音姓氏与非字母归入 #', () => {
  assert.equal(Tags.nameInitial('林晓'), 'L');
  assert.equal(Tags.nameInitial('周远'), 'Z');
  assert.equal(Tags.nameInitial('陈嘉'), 'C');
  assert.equal(Tags.nameInitial('苏然'), 'S');
  assert.equal(Tags.nameInitial('王五'), 'W');
  assert.equal(Tags.nameInitial('张三'), 'Z');
  assert.equal(Tags.nameInitial('alice'), 'A');
  assert.equal(Tags.nameInitial('  Bob'), 'B');
  assert.equal(Tags.nameInitial('曾轶'), 'Z', '多音姓氏「曾」按姓氏读音归 Z');
  assert.equal(Tags.nameInitial('单田芳'), 'S');
  assert.equal(Tags.nameInitial('解晓'), 'X');
  assert.equal(Tags.nameInitial('1号'), '#');
  assert.equal(Tags.nameInitial('·某'), '#');
  assert.equal(Tags.nameInitial(''), '#');
  assert.equal(Tags.nameInitial(null), '#');
});

test('通讯录分组：按 A–Z 再到 # 排序，组内按姓名排序', () => {
  const contacts = [
    { id: '1', name: '周远' },
    { id: '2', name: '林晓' },
    { id: '3', name: '陈嘉' },
    { id: '4', name: '阿明' },
    { id: '5', name: '1号' },
    { id: '6', name: '白露' },
    { id: '7', name: '包小' },
    { id: '8', name: '苏然' }
  ];
  const groups = Tags.groupContactsByInitial(contacts);
  assert.deepEqual(groups.map((g) => g.letter), ['A', 'B', 'C', 'L', 'S', 'Z', '#']);
  assert.deepEqual(groups.map((g) => g.contacts.length), [1, 2, 1, 1, 1, 1, 1]);
  assert.deepEqual(groups[0].contacts.map((c) => c.name), ['阿明']);
  assert.deepEqual(groups[6].contacts.map((c) => c.name), ['1号']);
  assert.ok(groups[1].contacts.every((c) => Tags.nameInitial(c.name) === 'B'));
  assert.equal(Tags.INDEX_LETTERS.length, 27);
  assert.deepEqual(Tags.groupContactsByInitial([]), []);
});

test('存储：生理期日历仅限女性联系人保存，改为男性后记录保留但不参与提醒', () => {
  const storage = new MemoryStorage();
  installStorage(storage);
  Store.load();

  const male = Store.saveContact({ name: '男联系人', gender: '男', positiveTags: [], negativeTags: [] });
  assert.equal(male.ok, true);
  const rejected = Store.saveMenstrual(male.contact.id, { lastStart: '2026-12-20', cycleLength: 28, periodLength: 5, remindDays: 2 });
  assert.equal(rejected.ok, false);
  assert.match(rejected.error, /女性联系人/);
  assert.equal(Store.findContact(male.contact.id).menstrual, null);

  const unset = Store.saveContact({ name: '未设置性别', gender: '', positiveTags: [], negativeTags: [] });
  assert.equal(Store.saveMenstrual(unset.contact.id, { lastStart: '2026-12-20', cycleLength: 28, periodLength: 5, remindDays: 2 }).ok, false);

  const female = Store.saveContact({ name: '女联系人', gender: '女', positiveTags: [], negativeTags: [] });
  const femaleId = female.contact.id;
  assert.equal(Store.saveMenstrual(femaleId, { lastStart: '2026-12-20', cycleLength: 28, periodLength: 5, remindDays: 2 }).ok, true);

  // 联系人改为男性后记录仍在（由界面与提醒同步按性别隐藏），改回女性后恢复可见
  const changed = Store.saveContact({ id: femaleId, name: '女联系人', gender: '男', positiveTags: [], negativeTags: [] });
  assert.equal(changed.ok, true);
  assert.equal(changed.contact.menstrual.lastStart, '2026-12-20');
  Store.load();
  assert.equal(Store.findContact(femaleId).menstrual.cycleLength, 28);
});
