(function (global) {
  'use strict';

  var STORAGE_KEY = 'renmai-shouji.v1';
  var SCHEMA_VERSION = 1;
  var MAX_ANNIVERSARIES = 12;
  var ANNIVERSARY_TITLE_MAX = 20;
  var Tags = global.RenmaiTags;

  var state = null;
  var storageAvailable = true;
  var storageError = '';
  var loadNotice = '';
  var pendingBackupRaw = null;
  var backupCompleted = false;

  function uid(prefix) {
    var randomPart;
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      randomPart = global.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    } else {
      randomPart = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    }
    return prefix + '_' + Date.now().toString(36) + '_' + randomPart;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function localDateTimeString(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
      'T' + pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  function futureDateTime(daysAhead, hour, minute) {
    var date = new Date();
    date.setDate(date.getDate() + daysAhead);
    date.setHours(hour, minute, 0, 0);
    return localDateTimeString(date);
  }

  function futureDateOnly(daysAhead) {
    var date = new Date();
    date.setDate(date.getDate() + daysAhead);
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  /**
   * 校验并规范化纪念日日期（公历 YYYY-MM-DD，1900–2100）。
   */
  function normalizeAnniversaryDate(value) {
    var raw = text(value).trim();
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!match) return '';
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return '';
    var date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
    return year + '-' + pad2(month) + '-' + pad2(day);
  }

  function cleanAnniversaries(list) {
    var ids = new Set();
    var titleKeys = new Set();
    var result = [];
    (Array.isArray(list) ? list : []).forEach(function (raw) {
      if (!raw || typeof raw !== 'object' || result.length >= MAX_ANNIVERSARIES) return;
      var title = plain(raw.title);
      if (!title || Tags.charLength(title) > ANNIVERSARY_TITLE_MAX) return;
      var date = normalizeAnniversaryDate(raw.date);
      if (!date) return;
      var titleKey = Tags.tagKey(title);
      if (titleKeys.has(titleKey)) return;
      titleKeys.add(titleKey);
      var id = plain(raw.id) || uid('ann');
      if (ids.has(id)) id = uid('ann');
      ids.add(id);
      result.push({ id: id, title: title, date: date });
    });
    return result;
  }

  function menstrualApi() {
    return global.RenmaiMenstrual || null;
  }

  function cleanMenstrual(raw) {
    var api = menstrualApi();
    if (!api || typeof api.normalize !== 'function') return null;
    return api.normalize(raw);
  }

  function todosApi() {
    return global.RenmaiTodos || null;
  }

  function cleanTodo(raw) {
    var api = todosApi();
    if (!api || typeof api.normalize !== 'function') return null;
    return api.normalize(raw);
  }

  function text(value) {
    return value == null ? '' : String(value);
  }

  function plain(value) {
    return Tags.normalizeDisplay(value);
  }

  function cleanTagList(list) {
    var seen = new Set();
    var result = [];
    (Array.isArray(list) ? list : []).forEach(function (raw) {
      var validation = Tags.validateTag(raw);
      if (!validation.ok || seen.has(validation.key)) return;
      seen.add(validation.key);
      result.push(validation.value);
    });
    return result;
  }

  function cleanTagPair(positiveTags, negativeTags) {
    var seen = new Set();
    function take(list) {
      var result = [];
      (Array.isArray(list) ? list : []).forEach(function (raw) {
        var validation = Tags.validateTag(raw);
        if (!validation.ok || seen.has(validation.key)) return;
        seen.add(validation.key);
        result.push(validation.value);
      });
      return result;
    }
    return { positiveTags: take(positiveTags), negativeTags: take(negativeTags) };
  }

  /**
   * 首次体验用的示例数据。每条记录都带 isDemo: true，可在应用内逐条删除。
   * 联系方式使用保留示例号码与 example.com 邮箱，不对应真实个人。
   */
  function createSeedState() {
    var now = nowIso();
    var contacts = [
      {
        id: 'demo-contact-lin',
        name: '林晓',
        gender: '女',
        company: '星图科技',
        title: '产品经理',
        contact: '138-0000-0001',
        notes: '大学同学，现在做产品规划。见面时喜欢先理清背景，再进入细节。',
        positiveTags: ['擅长沟通', '喜欢安静环境', '守时', '喜欢户外活动', '注重细节'],
        negativeTags: ['不喜欢电话沟通'],
        anniversaries: [
          { id: 'demo-ann-lin-birthday', title: '生日', date: '1992-05-20' },
          { id: 'demo-ann-lin-met', title: '认识纪念日', date: futureDateOnly(6) }
        ],
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'demo-contact-zhou',
        name: '周远',
        gender: '男',
        company: '自由职业',
        title: '品牌设计师',
        contact: '微信：zhouyuan_demo',
        notes: '前同事，现在独立接设计项目。点子多，喜欢边聊边调整方案。',
        positiveTags: ['擅长一对一沟通', '喜欢热闹氛围', '喜欢即兴安排', '擅长文字沟通'],
        negativeTags: ['无法接受安静场合', '不喜欢被严格流程束缚'],
        anniversaries: [
          { id: 'demo-ann-zhou-birthday', title: '生日', date: '1991-09-12' }
        ],
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'demo-contact-chen',
        name: '陈嘉',
        gender: '男',
        company: '远望教育',
        title: '课程顾问',
        contact: 'chenjia@example.com',
        notes: '行业活动上认识，擅长把复杂的内容讲得清楚。约见前最好确认好时间。',
        positiveTags: ['擅长公开表达', '擅长社交', '喜欢直接沟通', '喜欢小酌'],
        negativeTags: ['不擅长按计划执行', '偶尔需要独处'],
        anniversaries: [
          { id: 'demo-ann-chen-birthday', title: '生日', date: '1994-02-03' }
        ],
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'demo-contact-su',
        name: '苏然',
        gender: '女',
        company: '青禾文化',
        title: '内容编辑',
        contact: '微信：suran_demo',
        notes: '读书会认识的朋友，做事细致，喜欢先把安排说清楚。',
        positiveTags: ['擅长文字沟通', '喜欢户外活动', '注重细节', '擅长团队协作'],
        negativeTags: ['对当众发言感到紧张', '需要提前计划', '不能吃辣', '可能不喜欢大型聚会'],
        anniversaries: [],
        isDemo: true,
        createdAt: now,
        updatedAt: now
      }
    ];

    var activities = [
      {
        id: 'demo-activity-exchange',
        name: '春季线下交流会',
        datetime: futureDateTime(8, 14, 30),
        location: '滨江文化空间 · 2 层分享厅',
        notes: '小型主题分享加自由交流，预计 2 小时。先确定环境氛围，再排分享环节。',
        participantIds: ['demo-contact-lin', 'demo-contact-zhou', 'demo-contact-su'],
        isDemo: true,
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'demo-activity-dinner',
        name: '小范围产品脑暴晚餐',
        datetime: futureDateTime(12, 18, 30),
        location: '青禾小馆（可调整辣度）',
        notes: '围绕下季度内容选题做轻量脑暴，顺便聚餐。提前准备好议题和备选餐厅。',
        participantIds: ['demo-contact-lin', 'demo-contact-chen', 'demo-contact-su'],
        isDemo: true,
        createdAt: now,
        updatedAt: now
      }
    ];

    return {
      version: SCHEMA_VERSION,
      seeded: true,
      contacts: contacts,
      activities: activities,
      todos: [
        {
          id: 'demo-todo-greeting',
          title: '给本月想联系的人各发一句问候',
          date: futureDateOnly(3),
          remindDays: 1,
          notes: '可以先从最近一次见面或聊天的话题聊起。',
          done: false,
          isDemo: true,
          createdAt: now,
          updatedAt: now
        }
      ]
    };
  }

  function sanitizeContact(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = plain(raw.name);
    if (!name) return null;
    var pair = cleanTagPair(raw.positiveTags, raw.negativeTags);
    return {
      id: plain(raw.id) || uid('c'),
      name: name,
      company: plain(raw.company),
      title: plain(raw.title),
      gender: Tags.normalizeGender(raw.gender),
      contact: plain(raw.contact),
      notes: text(raw.notes).trim(),
      positiveTags: pair.positiveTags,
      negativeTags: pair.negativeTags,
      anniversaries: cleanAnniversaries(raw.anniversaries),
      menstrual: cleanMenstrual(raw.menstrual),
      isDemo: Boolean(raw.isDemo),
      createdAt: plain(raw.createdAt) || nowIso(),
      updatedAt: plain(raw.updatedAt) || plain(raw.createdAt) || nowIso()
    };
  }

  function sanitizeActivity(raw, contactIds) {
    if (!raw || typeof raw !== 'object') return null;
    var name = plain(raw.name);
    if (!name) return null;
    var participantIds = [];
    var seen = new Set();
    (Array.isArray(raw.participantIds) ? raw.participantIds : []).forEach(function (id) {
      var clean = plain(id);
      if (!clean || seen.has(clean) || !contactIds.has(clean)) return;
      seen.add(clean);
      participantIds.push(clean);
    });
    return {
      id: plain(raw.id) || uid('a'),
      name: name,
      datetime: plain(raw.datetime),
      location: plain(raw.location),
      notes: text(raw.notes).trim(),
      participantIds: participantIds,
      isDemo: Boolean(raw.isDemo),
      createdAt: plain(raw.createdAt) || nowIso(),
      updatedAt: plain(raw.updatedAt) || plain(raw.createdAt) || nowIso()
    };
  }

  function sanitizeTodo(raw) {
    var clean = cleanTodo(raw);
    if (!clean) return null;
    return {
      id: plain(raw.id) || uid('t'),
      title: clean.title,
      date: clean.date,
      remindDays: clean.remindDays,
      notes: clean.notes,
      done: clean.done,
      isDemo: Boolean(raw.isDemo),
      createdAt: plain(raw.createdAt) || nowIso(),
      updatedAt: plain(raw.updatedAt) || plain(raw.createdAt) || nowIso()
    };
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('数据格式不正确');
    if (!Array.isArray(raw.contacts) || !Array.isArray(raw.activities)) {
      throw new Error('缺少联系人列表或活动列表');
    }

    var contacts = [];
    var contactIds = new Set();
    raw.contacts.forEach(function (item) {
      var clean = sanitizeContact(item);
      if (!clean) return;
      if (contactIds.has(clean.id)) clean.id = uid('c');
      contactIds.add(clean.id);
      contacts.push(clean);
    });

    var activityIds = new Set();
    var activities = [];
    raw.activities.forEach(function (item) {
      var clean = sanitizeActivity(item, contactIds);
      if (!clean) return;
      if (activityIds.has(clean.id)) clean.id = uid('a');
      activityIds.add(clean.id);
      activities.push(clean);
    });

    var todoIds = new Set();
    var todos = [];
    (Array.isArray(raw.todos) ? raw.todos : []).forEach(function (item) {
      var clean = sanitizeTodo(item);
      if (!clean) return;
      if (todoIds.has(clean.id)) clean.id = uid('t');
      todoIds.add(clean.id);
      todos.push(clean);
    });

    return {
      version: SCHEMA_VERSION,
      seeded: raw.seeded !== false,
      contacts: contacts,
      activities: activities,
      todos: todos
    };
  }

  function storage() {
    try {
      return global.localStorage || null;
    } catch (err) {
      return null;
    }
  }

  function emitStorageChange() {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('renmai:storagechange'));
      }
    } catch (err) {
      // 事件仅用于界面刷新，不支持时静默忽略。
    }
  }

  function persist() {
    var store = storage();
    if (!store) {
      storageAvailable = false;
      storageError = '当前浏览器不允许访问本地存储，更改仅在本次打开期间有效。';
      emitStorageChange();
      return { ok: false, error: storageError };
    }
    try {
      if (pendingBackupRaw != null) {
        try {
          store.setItem(STORAGE_KEY + '.backup.' + Date.now(), pendingBackupRaw);
          backupCompleted = true;
        } catch (backupError) {
          // 备份失败不阻止用户继续保存新数据。
        }
        pendingBackupRaw = null;
      }
      store.setItem(STORAGE_KEY, JSON.stringify(state));
      if (backupCompleted) {
        loadNotice = '';
        backupCompleted = false;
      }
      storageAvailable = true;
      storageError = '';
      emitStorageChange();
      return { ok: true, error: '' };
    } catch (err) {
      storageAvailable = false;
      storageError = '保存到本地存储失败（可能空间不足或浏览器禁用了存储），更改仅在本次打开期间有效。';
      emitStorageChange();
      return { ok: false, error: storageError };
    }
  }

  /**
   * 读取本地数据。首次打开（没有存档）时写入示例数据；
   * 已有存档时不会重复写入示例，也不会覆盖用户删除示例后的状态。
   */
  function load() {
    storageError = '';
    loadNotice = '';
    pendingBackupRaw = null;
    backupCompleted = false;
    var store = storage();

    if (!store) {
      storageAvailable = false;
      storageError = '当前浏览器不允许访问本地存储，更改仅在本次打开期间有效。';
      state = createSeedState();
      return getInfo();
    }

    var raw;
    try {
      raw = store.getItem(STORAGE_KEY);
      storageAvailable = true;
    } catch (err) {
      storageAvailable = false;
      storageError = '读取本地存储失败，已临时载入示例数据，更改可能无法保留。';
      state = createSeedState();
      return getInfo();
    }

    if (raw == null) {
      state = createSeedState();
      persist();
      return getInfo();
    }

    try {
      state = sanitizeState(JSON.parse(raw));
    } catch (err) {
      pendingBackupRaw = raw;
      loadNotice = '检测到本地存档格式异常，已临时载入示例数据。原始内容会在下次保存前备份到独立键名，不会被直接丢弃。';
      state = createSeedState();
    }
    return getInfo();
  }

  function getState() {
    if (!state) load();
    return state;
  }

  function getInfo() {
    return {
      storageKey: STORAGE_KEY,
      version: SCHEMA_VERSION,
      storageAvailable: storageAvailable,
      storageError: storageError,
      loadNotice: loadNotice,
      seeded: state ? state.seeded : false,
      demoContacts: state ? state.contacts.filter(function (c) { return c.isDemo; }).length : 0,
      demoActivities: state ? state.activities.filter(function (a) { return a.isDemo; }).length : 0,
      demoTodos: state && Array.isArray(state.todos) ? state.todos.filter(function (t) { return t.isDemo; }).length : 0
    };
  }

  function findContact(id) {
    return getState().contacts.find(function (contact) { return contact.id === id; }) || null;
  }

  function findActivity(id) {
    return getState().activities.find(function (activity) { return activity.id === id; }) || null;
  }

  function saveContact(input) {
    var data = getState();
    var now = nowIso();
    var existingIndex = data.contacts.findIndex(function (contact) { return contact.id === input.id; });
    var existing = existingIndex >= 0 ? data.contacts[existingIndex] : null;
    var pair = cleanTagPair(input.positiveTags, input.negativeTags);
    var name = plain(input.name);
    if (!name) {
      return { ok: false, error: '请填写联系人姓名。', persisted: false };
    }

    var gender = input.gender === undefined
      ? (existing ? (existing.gender || '') : '')
      : Tags.normalizeGender(input.gender);
    var anniversaries = input.anniversaries === undefined
      ? (existing ? cleanAnniversaries(existing.anniversaries) : [])
      : cleanAnniversaries(input.anniversaries);
    var menstrual = input.menstrual === undefined
      ? (existing ? cleanMenstrual(existing.menstrual) : null)
      : cleanMenstrual(input.menstrual);
    var clean = {
      id: existing ? existing.id : (plain(input.id) || uid('c')),
      name: name,
      company: plain(input.company),
      title: plain(input.title),
      gender: gender,
      contact: plain(input.contact),
      notes: text(input.notes).trim(),
      positiveTags: pair.positiveTags,
      negativeTags: pair.negativeTags,
      anniversaries: anniversaries,
      menstrual: menstrual,
      isDemo: existing ? existing.isDemo : Boolean(input.isDemo),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    if (existing) data.contacts[existingIndex] = clean;
    else data.contacts.unshift(clean);

    var result = persist();
    return { ok: true, contact: clean, persisted: result.ok, error: result.error };
  }

  function deleteContact(id) {
    var data = getState();
    var index = data.contacts.findIndex(function (contact) { return contact.id === id; });
    if (index < 0) return { ok: false, error: '联系人不存在或已被删除。', persisted: false };

    data.contacts.splice(index, 1);
    var affected = 0;
    var now = nowIso();
    data.activities.forEach(function (activity) {
      if (activity.participantIds.indexOf(id) === -1) return;
      activity.participantIds = activity.participantIds.filter(function (pid) { return pid !== id; });
      activity.updatedAt = now;
      affected += 1;
    });
    var result = persist();
    return { ok: true, affectedActivities: affected, persisted: result.ok, error: result.error };
  }

  function saveActivity(input) {
    var data = getState();
    var name = plain(input.name);
    if (!name) {
      return { ok: false, error: '请填写活动名称。', persisted: false };
    }
    var now = nowIso();
    var existingIndex = data.activities.findIndex(function (activity) { return activity.id === input.id; });
    var existing = existingIndex >= 0 ? data.activities[existingIndex] : null;
    var contactIds = new Set(data.contacts.map(function (contact) { return contact.id; }));
    var participantIds = [];
    var seen = new Set();
    (Array.isArray(input.participantIds) ? input.participantIds : []).forEach(function (id) {
      if (seen.has(id) || !contactIds.has(id)) return;
      seen.add(id);
      participantIds.push(id);
    });

    var clean = {
      id: existing ? existing.id : (plain(input.id) || uid('a')),
      name: name,
      datetime: plain(input.datetime),
      location: plain(input.location),
      notes: text(input.notes).trim(),
      participantIds: participantIds,
      isDemo: existing ? existing.isDemo : Boolean(input.isDemo),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    if (existing) data.activities[existingIndex] = clean;
    else data.activities.unshift(clean);

    var result = persist();
    return { ok: true, activity: clean, persisted: result.ok, error: result.error };
  }

  function addAnniversary(contactId, input) {
    var data = getState();
    var index = data.contacts.findIndex(function (contact) { return contact.id === contactId; });
    if (index < 0) return { ok: false, error: '联系人不存在或已被删除。', persisted: false };
    var contact = data.contacts[index];
    var title = plain(input && input.title);
    if (!title) return { ok: false, error: '请填写纪念日名称，例如生日、认识纪念日。', persisted: false };
    if (Tags.charLength(title) > ANNIVERSARY_TITLE_MAX) {
      return { ok: false, error: '纪念日名称不能超过 ' + ANNIVERSARY_TITLE_MAX + ' 个字。', persisted: false };
    }
    var date = normalizeAnniversaryDate(input && input.date);
    if (!date) return { ok: false, error: '请选择有效的纪念日日期。', persisted: false };

    var list = contact.anniversaries || [];
    if (list.length >= MAX_ANNIVERSARIES) {
      return { ok: false, error: '每位联系人最多记录 ' + MAX_ANNIVERSARIES + ' 个纪念日。', persisted: false };
    }
    var titleKey = Tags.tagKey(title);
    if (list.some(function (item) { return Tags.tagKey(item.title) === titleKey; })) {
      return { ok: false, error: '已经记录过名为「' + title + '」的纪念日。', persisted: false };
    }

    var anniversary = { id: uid('ann'), title: title, date: date };
    contact.anniversaries = list.concat(anniversary);
    contact.updatedAt = nowIso();
    var result = persist();
    return { ok: true, anniversary: anniversary, contact: contact, persisted: result.ok, error: result.error };
  }

  function removeAnniversary(contactId, anniversaryId) {
    var data = getState();
    var index = data.contacts.findIndex(function (contact) { return contact.id === contactId; });
    if (index < 0) return { ok: false, error: '联系人不存在或已被删除。', persisted: false };
    var contact = data.contacts[index];
    var list = contact.anniversaries || [];
    var next = list.filter(function (item) { return item.id !== anniversaryId; });
    if (next.length === list.length) {
      return { ok: false, error: '纪念日不存在或已被移除。', persisted: false };
    }
    contact.anniversaries = next;
    contact.updatedAt = nowIso();
    var result = persist();
    return { ok: true, contact: contact, persisted: result.ok, error: result.error };
  }

  function saveMenstrual(contactId, input) {
    var data = getState();
    var index = data.contacts.findIndex(function (contact) { return contact.id === contactId; });
    if (index < 0) return { ok: false, error: '联系人不存在或已被删除。', persisted: false };
    var api = menstrualApi();
    if (!api || typeof api.validate !== 'function') {
      return { ok: false, error: '当前环境无法保存生理期日历。', persisted: false };
    }
    var validation = api.validate(input);
    if (!validation.ok) return { ok: false, error: validation.error, persisted: false };
    var contact = data.contacts[index];
    if (contact.gender !== '女') {
      return { ok: false, error: '生理期日历仅适用于女性联系人。', persisted: false };
    }
    contact.menstrual = validation.value;
    contact.updatedAt = nowIso();
    var result = persist();
    return { ok: true, menstrual: contact.menstrual, contact: contact, persisted: result.ok, error: result.error };
  }

  function clearMenstrual(contactId) {
    var data = getState();
    var index = data.contacts.findIndex(function (contact) { return contact.id === contactId; });
    if (index < 0) return { ok: false, error: '联系人不存在或已被删除。', persisted: false };
    var contact = data.contacts[index];
    if (!contact.menstrual) {
      return { ok: false, error: '还没有生理期日历记录。', persisted: false };
    }
    contact.menstrual = null;
    contact.updatedAt = nowIso();
    var result = persist();
    return { ok: true, contact: contact, persisted: result.ok, error: result.error };
  }

  function deleteActivity(id) {
    var data = getState();
    var index = data.activities.findIndex(function (activity) { return activity.id === id; });
    if (index < 0) return { ok: false, error: '活动不存在或已被删除。', persisted: false };
    data.activities.splice(index, 1);
    var result = persist();
    return { ok: true, persisted: result.ok, error: result.error };
  }

  function findTodo(id) {
    var data = getState();
    return (data.todos || []).find(function (todo) { return todo.id === id; }) || null;
  }

  function saveTodo(input) {
    var data = getState();
    if (!Array.isArray(data.todos)) data.todos = [];
    var api = todosApi();
    if (!api || typeof api.validate !== 'function') {
      return { ok: false, error: '当前环境无法保存待办。', persisted: false };
    }
    var existingIndex = data.todos.findIndex(function (todo) { return todo.id === input.id; });
    var existing = existingIndex >= 0 ? data.todos[existingIndex] : null;
    var validation = api.validate({
      title: input.title,
      date: input.date,
      remindDays: input.remindDays,
      notes: input.notes,
      done: input.done === undefined ? (existing ? existing.done : false) : input.done
    });
    if (!validation.ok) return { ok: false, error: validation.error, persisted: false };
    var now = nowIso();
    var clean = {
      id: existing ? existing.id : (plain(input.id) || uid('t')),
      title: validation.value.title,
      date: validation.value.date,
      remindDays: validation.value.remindDays,
      notes: validation.value.notes,
      done: validation.value.done,
      isDemo: existing ? existing.isDemo : Boolean(input.isDemo),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };
    if (existing) data.todos[existingIndex] = clean;
    else data.todos.unshift(clean);
    var result = persist();
    return { ok: true, todo: clean, persisted: result.ok, error: result.error };
  }

  function toggleTodo(id) {
    var data = getState();
    if (!Array.isArray(data.todos)) data.todos = [];
    var todo = data.todos.find(function (item) { return item.id === id; });
    if (!todo) return { ok: false, error: '待办不存在或已被删除。', persisted: false };
    todo.done = !todo.done;
    todo.updatedAt = nowIso();
    var result = persist();
    return { ok: true, todo: todo, persisted: result.ok, error: result.error };
  }

  function deleteTodo(id) {
    var data = getState();
    if (!Array.isArray(data.todos)) data.todos = [];
    var index = data.todos.findIndex(function (todo) { return todo.id === id; });
    if (index < 0) return { ok: false, error: '待办不存在或已被删除。', persisted: false };
    data.todos.splice(index, 1);
    var result = persist();
    return { ok: true, persisted: result.ok, error: result.error };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    MAX_ANNIVERSARIES: MAX_ANNIVERSARIES,
    ANNIVERSARY_TITLE_MAX: ANNIVERSARY_TITLE_MAX,
    load: load,
    getState: getState,
    getInfo: getInfo,
    persist: persist,
    findContact: findContact,
    findActivity: findActivity,
    findTodo: findTodo,
    saveContact: saveContact,
    deleteContact: deleteContact,
    addAnniversary: addAnniversary,
    removeAnniversary: removeAnniversary,
    saveMenstrual: saveMenstrual,
    clearMenstrual: clearMenstrual,
    saveActivity: saveActivity,
    deleteActivity: deleteActivity,
    saveTodo: saveTodo,
    toggleTodo: toggleTodo,
    deleteTodo: deleteTodo,
    uid: uid,
    createSeedState: createSeedState
  };

  global.RenmaiStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
