(function () {
  'use strict';

  var Store = window.RenmaiStore;
  var Tags = window.RenmaiTags;
  var Anniversaries = window.RenmaiAnniversaries;
  var Menstrual = window.RenmaiMenstrual;
  var Todos = window.RenmaiTodos;
  var Analysis = window.RenmaiAnalysis;
  var UI = window.RenmaiUI;
  var Icons = window.RenmaiIcons;

  var appRoot = null;
  var storeInfo = {};
  var currentRoute = { name: 'boot' };

  var ui = {
    homeQuery: '',
    tagFilter: null,
    contactDraft: null,
    contactErrors: {},
    activityDraft: null,
    activityErrors: {},
    tagQueries: { pos: '', neg: '' },
    participantSearch: '',
    composing: { home: false, participant: false },
    random: null,
    calendar: null,
    menstrualCalendar: null,
    menstrualOpen: false,
    menstrualOpenId: '',
    todoDraft: null,
    todoErrors: {}
  };

  function icon(name, className) {
    return Icons.get(name, className);
  }

  function esc(value) {
    return UI.esc(value);
  }

  function multiline(value) {
    return esc(value).replace(/\r?\n/g, '<br>');
  }

  function polarityLabel(polarity) {
    return polarity === 'neg' ? '负向' : '正向';
  }

  function polaritySign(polarity) {
    return polarity === 'neg' ? '−' : '+';
  }

  function demoBadge(item) {
    return item && item.isDemo ? '<span class="badge badge--demo">示例</span>' : '';
  }

  // ---------- Android 系统通知桥接（仅 APK 内可用，网页版自动降级） ----------

  function getNativeBridge() {
    var bridge = window.RenmaiNative;
    if (!bridge || typeof bridge.syncAnniversaries !== 'function') return null;
    return bridge;
  }

  function syncNativeAnniversaries() {
    var bridge = getNativeBridge();
    if (!bridge) return;
    try {
      var contacts = Store.getState().contacts || [];
      var payload = [];
      var now = new Date();
      contacts.forEach(function (contact) {
        (contact.anniversaries || []).forEach(function (anniversary) {
          payload.push({
            key: contact.id + ':' + anniversary.id,
            contactId: contact.id,
            contactName: contact.name,
            title: anniversary.title,
            date: anniversary.date
          });
        });
        var menstrual = contact.gender === '女' && contact.menstrual ? Menstrual.normalize(contact.menstrual) : null;
        if (menstrual && menstrual.remindDays >= 0) {
          var reminder = Menstrual.nextReminder(menstrual, now);
          if (reminder) {
            payload.push({
              key: contact.id + ':period',
              kind: 'period',
              contactId: contact.id,
              contactName: contact.name,
              title: '生理期',
              date: reminder.reminderDate,
              startDate: reminder.startDate,
              cycle: menstrual.cycleLength,
              remindDays: menstrual.remindDays
            });
          }
        }
      });
      (Store.getState().todos || []).forEach(function (todo) {
        var todoReminder = Todos.nextReminder(todo, now);
        if (!todoReminder) return;
        payload.push({
          key: 'todo:' + todo.id,
          kind: 'todo',
          contactId: '',
          contactName: '',
          title: todo.title,
          date: todoReminder.reminderDate,
          startDate: todo.date,
          cycle: 0,
          remindDays: todo.remindDays
        });
      });
      bridge.syncAnniversaries(JSON.stringify(payload));
    } catch (err) {
      if (window.console && window.console.warn) window.console.warn('同步系统纪念日提醒失败', err);
    }
  }

  function readNativeReminderStatus() {
    var bridge = getNativeBridge();
    if (!bridge || typeof bridge.getReminderStatus !== 'function') return { native: false };
    try {
      var parsed = JSON.parse(bridge.getReminderStatus());
      if (!parsed || typeof parsed !== 'object') return { native: true, permission: 'denied', scheduled: 0, hour: 9 };
      parsed.native = true;
      return parsed;
    } catch (err) {
      return { native: true, permission: 'denied', scheduled: 0, hour: 9 };
    }
  }

  function nativeReminderCardHtml() {
    var status = readNativeReminderStatus();
    if (!status.native) {
      return '<div class="native-reminder-card native-reminder-card--web" role="note">' +
        '<span class="native-reminder-icon" aria-hidden="true">' + icon('bell') + '</span>' +
        '<div class="native-reminder-body">' +
          '<strong>打开应用时提醒</strong>' +
          '<p>当前是网页版，纪念日、生理期与待办提醒会在首页、日历、待办列表与打开应用时显示。安装 Android 安装包后，即使应用没有打开，也能按时收到手机通知。</p>' +
        '</div>' +
      '</div>';
    }
    var hourText = String(status.hour || 9).padStart(2, '0') + ':00';
    if (status.permission === 'granted') {
      return '<div class="native-reminder-card native-reminder-card--on" role="note">' +
        '<span class="native-reminder-icon" aria-hidden="true">' + icon('check') + '</span>' +
        '<div class="native-reminder-body">' +
          '<strong>系统通知已开启</strong>' +
          '<p>纪念日当天、生理期到来前与待办提醒日约 ' + hourText + ' 会发送手机通知；应用没有打开或手机重启后，仍会按计划提醒。已同步 ' + Number(status.scheduled || 0) + ' 条提醒。</p>' +
          '<button type="button" class="btn btn-secondary btn-sm native-reminder-btn" data-action="native-test-notification">' + icon('bell') + '<span>发送测试通知</span></button>' +
        '</div>' +
      '</div>';
    }
    return '<div class="native-reminder-card native-reminder-card--off" role="note">' +
      '<span class="native-reminder-icon" aria-hidden="true">' + icon('alert') + '</span>' +
      '<div class="native-reminder-body">' +
        '<strong>开启系统通知，应用关闭也能提醒</strong>' +
        '<p>允许通知后，即使应用没有打开，也会在纪念日当天、生理期到来前和待办提醒日约 ' + hourText + ' 收到手机通知。系统省电策略可能让通知稍有延后。</p>' +
        '<div class="native-reminder-actions">' +
          '<button type="button" class="btn btn-primary btn-sm native-reminder-btn" data-action="native-request-permission">' + icon('bell') + '<span>开启系统通知</span></button>' +
          '<button type="button" class="btn btn-secondary btn-sm native-reminder-btn" data-action="native-open-settings">系统设置</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function refreshNativeReminderCard() {
    if (!currentRoute || currentRoute.name !== 'calendar') return;
    var slot = document.getElementById('native-reminder-slot');
    if (slot) slot.innerHTML = nativeReminderCardHtml();
  }

  function genderBadgeHtml(contact, small) {
    if (!contact || !contact.gender) return '';
    var tone = contact.gender === '女' ? 'female' : 'male';
    return '<span class="gender-badge gender-badge--' + tone + (small ? ' gender-badge--sm' : '') + '">' + esc(contact.gender) + '</span>';
  }

  function upcomingAnniversaryBadgeHtml(contact) {
    var next = Anniversaries.upcoming([contact])[0];
    if (!next || next.days > 30) return '';
    return '<span class="anniv-badge' + (next.days === 0 ? ' anniv-badge--today' : '') + '">' +
      icon('gift') + '<span>' + esc(next.anniversary.title) + ' · ' + Anniversaries.countdownLabel(next.days) + '</span></span>';
  }

  function periodReminderLine(reminder) {
    if (reminder.daysUntilStart <= 0) return '预计今天开始，记得多关心一下';
    return '预计 ' + Menstrual.formatMonthDay(reminder.startDate) + ' 开始 · 还有 ' + reminder.daysUntilStart + ' 天';
  }

  function periodBadgeHtml(contact) {
    if (!contact || contact.gender !== '女' || !contact.menstrual) return '';
    var entry = Menstrual.reminders([contact])[0];
    if (!entry) return '';
    var label = entry.daysUntilStart === 0 ? '今天可能开始' : '预计 ' + Menstrual.countdownLabel(entry.daysUntilStart);
    return '<span class="period-badge">' + icon('droplet') + '<span>生理期 · ' + esc(label) + '</span></span>';
  }

  function homePeriodRemindersHtml(contacts) {
    var entries = Menstrual.reminders((contacts || []).filter(function (contact) { return contact && contact.gender === '女'; }));
    if (!entries.length) return '';
    return '<section class="period-reminders" aria-label="生理期提醒">' +
      '<div class="period-reminders-head">' +
        '<span class="period-reminders-icon" aria-hidden="true">' + icon('droplet') + '</span>' +
        '<div><p class="eyebrow">贴心提醒</p><h2 class="period-reminders-title">生理期可能要到了</h2></div>' +
      '</div>' +
      '<ul class="today-reminder-list">' +
        entries.map(function (entry) {
          var pill = entry.daysUntilStart === 0 ? '今天' : Menstrual.countdownLabel(entry.daysUntilStart);
          return '<li><a class="today-reminder-item" href="#/contacts/' + encodeURIComponent(entry.contact.id) + '">' +
            UI.avatar(entry.contact.name, entry.contact.id, 'avatar--sm') +
            '<span class="today-reminder-text"><strong>' + esc(entry.contact.name) + '</strong><span>' + esc(periodReminderLine(entry.reminder)) + '</span></span>' +
            '<span class="today-pill period-pill">' + esc(pill) + '</span>' +
          '</a></li>';
        }).join('') +
      '</ul>' +
    '</section>';
  }

  function todayRemindersHtml(contacts) {
    var entries = Anniversaries.todayEntries(contacts);
    if (!entries.length) return '';
    var now = new Date();
    return '<section class="today-reminders" aria-label="今日纪念日提醒">' +
      '<div class="today-reminders-head">' +
        '<span class="today-reminders-icon" aria-hidden="true">' + icon('gift') + '</span>' +
        '<div><p class="eyebrow">今天 · ' + (now.getMonth() + 1) + '月' + now.getDate() + '日</p><h2 class="today-reminders-title">今天有 ' + entries.length + ' 个纪念日</h2></div>' +
        '<a class="today-reminders-more" href="#/calendar">打开日历' + icon('chevronRight') + '</a>' +
      '</div>' +
      '<ul class="today-reminder-list">' +
        entries.map(function (entry) {
          return '<li><a class="today-reminder-item" href="#/contacts/' + encodeURIComponent(entry.contact.id) + '">' +
            UI.avatar(entry.contact.name, entry.contact.id, 'avatar--sm') +
            '<span class="today-reminder-text"><strong>' + esc(entry.contact.name) + '</strong><span>' + esc(entry.anniversary.title) + ' · 每年 ' + esc(Anniversaries.formatMonthDay(entry.anniversary.date)) + '</span></span>' +
            '<span class="today-pill">今天</span>' +
          '</a></li>';
        }).join('') +
      '</ul>' +
    '</section>';
  }

  function homeTodoRemindersHtml(todos) {
    var entries = Todos.reminders(todos || []);
    if (!entries.length) return '';
    return '<section class="todo-reminders" aria-label="待办提醒">' +
      '<div class="todo-reminders-head">' +
        '<span class="todo-reminders-icon" aria-hidden="true">' + icon('todo') + '</span>' +
        '<div><p class="eyebrow">待办提醒</p><h2 class="todo-reminders-title">' + (entries.length === 1 ? '有 1 条待办快到期了' : '有 ' + entries.length + ' 条待办快到期了') + '</h2></div>' +
        '<a class="today-reminders-more" href="#/todos">查看待办' + icon('chevronRight') + '</a>' +
      '</div>' +
      '<ul class="today-reminder-list">' +
        entries.map(function (entry) {
          var todo = entry.todo;
          var status = Todos.status(todo);
          return '<li><a class="today-reminder-item" href="#/todos">' +
            '<span class="todo-reminders-mark" aria-hidden="true">' + icon('check') + '</span>' +
            '<span class="today-reminder-text"><strong>' + esc(todo.title) + '</strong><span>' + esc(Todos.formatMonthDay(todo.date)) + ' · ' + esc(status.label) + (todo.remindDays >= 0 ? ' · ' + esc(todoReminderLabel(todo.remindDays)) : '') + '</span></span>' +
            '<span class="today-pill todo-pill">' + esc(status.isToday ? '今天' : (status.daysUntil === 1 ? '明天' : status.daysUntil + ' 天后')) + '</span>' +
          '</a></li>';
        }).join('') +
      '</ul>' +
    '</section>';
  }

  function homeToolsHtml(contacts) {
    if (!contacts.length) return '';
    var allTags = Tags.collectTags(contacts);
    var upcoming = Anniversaries.upcoming(contacts);
    var todayCount = upcoming.filter(function (entry) { return entry.days === 0; }).length;
    var calendarSub;
    if (todayCount > 0) {
      calendarSub = '今天有 ' + todayCount + ' 个纪念日';
    } else if (upcoming.length) {
      var first = upcoming[0];
      calendarSub = first.contact.name + ' · ' + Anniversaries.countdownLabel(first.days) + '有纪念日';
    } else {
      calendarSub = '记录生日与重要日子';
    }
    var randomSub = allTags.length
      ? '选一个标签，随机翻一位'
      : '先给联系人添加标签';
    return '<section class="home-tools" aria-label="快捷工具">' +
      '<a class="home-tool home-tool--random" href="#/random">' +
        '<span class="home-tool-icon" aria-hidden="true">' + icon('shuffle') + '</span>' +
        '<span class="home-tool-text"><strong>随机翻牌</strong><span>' + esc(randomSub) + '</span></span>' +
        '<span class="home-tool-arrow" aria-hidden="true">' + icon('chevronRight') + '</span>' +
      '</a>' +
      '<a class="home-tool home-tool--calendar" href="#/calendar">' +
        '<span class="home-tool-icon" aria-hidden="true">' + icon('gift') + '</span>' +
        '<span class="home-tool-text"><strong>纪念日日历</strong><span>' + esc(calendarSub) + '</span></span>' +
        '<span class="home-tool-arrow" aria-hidden="true">' + icon('chevronRight') + '</span>' +
      '</a>' +
    '</section>';
  }

  // ---------- 存储提示 ----------

  function refreshStoreInfo() {
    storeInfo = Store.getInfo();
  }

  function storageBannerHtml() {
    var messages = [];
    if (storeInfo.loadNotice) messages.push(storeInfo.loadNotice);
    if (storeInfo.storageError) messages.push(storeInfo.storageError);
    if (!messages.length) return '';
    return '<div class="storage-banner" role="alert">' +
      '<span class="storage-banner-icon">' + icon('alert') + '</span>' +
      '<div class="storage-banner-text"><strong>本地存储提示</strong>' +
      messages.map(function (message) { return '<p>' + esc(message) + '</p>'; }).join('') +
      '</div></div>';
  }

  function syncStorageBanner() {
    var slot = document.getElementById('storage-banner-slot');
    if (slot) slot.innerHTML = storageBannerHtml();
  }

  // ---------- 路由 ----------

  function safeDecode(value) {
    try { return decodeURIComponent(value); } catch (err) { return value; }
  }

  function parseRoute() {
    var raw = location.hash || '';
    var body = raw.replace(/^#/, '');
    var queryIndex = body.indexOf('?');
    var pathPart = queryIndex >= 0 ? body.slice(0, queryIndex) : body;
    var queryStr = queryIndex >= 0 ? body.slice(queryIndex + 1) : '';
    var query = new URLSearchParams(queryStr);
    var segments = pathPart.split('/').filter(Boolean).map(safeDecode);

    if (!segments.length || (segments.length === 1 && segments[0] === 'home')) {
      return { name: 'home', query: query };
    }
    if (segments.length === 1 && segments[0] === 'calendar') return { name: 'calendar' };
    if (segments.length === 1 && segments[0] === 'random') return { name: 'random' };
    if (segments[0] === 'todos') {
      if (segments.length === 1) return { name: 'todos' };
      if (segments.length === 2 && segments[1] === 'new') return { name: 'todo-new' };
      if (segments.length === 3 && segments[2] === 'edit') return { name: 'todo-edit', id: segments[1] };
    }
    if (segments[0] === 'contacts') {
      if (segments.length === 1) return { name: 'contacts' };
      if (segments.length === 2 && segments[1] === 'new') return { name: 'contact-new' };
      if (segments.length === 2) return { name: 'contact-detail', id: segments[1] };
      if (segments.length === 3 && segments[2] === 'edit') return { name: 'contact-edit', id: segments[1] };
    }
    if (segments[0] === 'activities') {
      if (segments.length === 1) return { name: 'activities' };
      if (segments.length === 2 && segments[1] === 'new') return { name: 'activity-new' };
      if (segments.length === 2) return { name: 'activity-detail', id: segments[1] };
      if (segments.length === 3 && segments[2] === 'edit') return { name: 'activity-edit', id: segments[1] };
    }
    return { name: 'not-found' };
  }

  function navigate(path, options) {
    options = options || {};
    var clean = String(path || '/home');
    if (clean.charAt(0) !== '/') clean = '/' + clean;
    if (clean.charAt(0) === '#') clean = clean.slice(1);
    var hash = '#' + clean;
    if (location.hash === hash) {
      renderRoute();
      return;
    }
    if (options.replace) {
      history.replaceState(null, '', hash);
      renderRoute();
    } else {
      location.hash = hash;
    }
  }

  function closeDialogSilently() {
    if (UI.hasOpenDialog()) UI.closeTopDialog();
  }

  function resetTransientUi() {
    ui.tagQueries = { pos: '', neg: '' };
    ui.participantSearch = '';
    ui.contactErrors = {};
    ui.activityErrors = {};
    ui.contactDraft = null;
    ui.activityDraft = null;
    ui.composing = { home: false, participant: false };
    if (ui.random) ui.random.token += 1;
    ui.random = null;
    ui.calendar = null;
    ui.menstrualCalendar = null;
    ui.todoDraft = null;
    ui.todoErrors = {};
    closeDialogSilently();
  }

  function cloneContactDraft(contact) {
    return {
      mode: 'edit',
      id: contact.id,
      name: contact.name,
      company: contact.company,
      title: contact.title,
      gender: contact.gender || '',
      contact: contact.contact,
      notes: contact.notes,
      positiveTags: (contact.positiveTags || []).slice(),
      negativeTags: (contact.negativeTags || []).slice()
    };
  }

  function cloneActivityDraft(activity) {
    return {
      mode: 'edit',
      id: activity.id,
      name: activity.name,
      datetime: activity.datetime || '',
      location: activity.location || '',
      notes: activity.notes || '',
      participantIds: (activity.participantIds || []).slice()
    };
  }

  function prepareRouteUi(route) {
    resetTransientUi();
    if (route.name !== 'contact-detail' || ui.menstrualOpenId !== route.id) {
      ui.menstrualOpen = false;
      ui.menstrualOpenId = '';
    }
    if (route.name === 'home') {
      ui.homeQuery = String(route.query.get('q') || '').slice(0, 60);
      var tag = String(route.query.get('tag') || '').trim();
      var polarity = route.query.get('polarity');
      if (tag && (polarity === 'pos' || polarity === 'neg')) {
        ui.tagFilter = { key: Tags.tagKey(tag), label: Tags.normalizeTag(tag), polarity: polarity };
      } else {
        ui.tagFilter = null;
      }
      return;
    }
    ui.homeQuery = '';
    ui.tagFilter = null;
    if (route.name === 'contact-new') {
      ui.contactDraft = {
        mode: 'new', id: '', name: '', company: '', title: '', gender: '', contact: '', notes: '',
        positiveTags: [], negativeTags: []
      };
    } else if (route.name === 'contact-edit') {
      var contact = Store.findContact(route.id);
      ui.contactDraft = contact ? cloneContactDraft(contact) : null;
    } else if (route.name === 'calendar') {
      var today = new Date();
      ui.calendar = {
        year: today.getFullYear(),
        month: today.getMonth() + 1,
        selectedDate: Anniversaries.todayStamp(today)
      };
    } else if (route.name === 'random') {
      ui.random = {
        selectedKey: '',
        selectedLabel: '',
        selectedPolarity: '',
        result: null,
        busy: false,
        token: 0,
        lastPicks: {}
      };
    } else if (route.name === 'activity-new') {
      ui.activityDraft = {
        mode: 'new', id: '', name: '', datetime: '', location: '', notes: '', participantIds: []
      };
    } else if (route.name === 'activity-edit') {
      var activity = Store.findActivity(route.id);
      ui.activityDraft = activity ? cloneActivityDraft(activity) : null;
    } else if (route.name === 'todo-new') {
      ui.todoDraft = {
        mode: 'new', id: '', title: '', date: Todos.todayStamp(new Date()), remindDays: 0, notes: '', done: false
      };
    } else if (route.name === 'todo-edit') {
      var todo = Store.findTodo(route.id);
      ui.todoDraft = todo ? {
        mode: 'edit', id: todo.id, title: todo.title, date: todo.date, remindDays: todo.remindDays, notes: todo.notes, done: todo.done
      } : null;
    }
  }

  var PAGE_TITLES = {
    'home': '联系人',
    'contacts': '联系人',
    'calendar': '纪念日日历',
    'random': '随机翻牌',
    'contact-new': '新建联系人',
    'contact-detail': '联系人详情',
    'contact-edit': '编辑联系人',
    'activities': '活动',
    'activity-new': '新建活动',
    'activity-detail': '活动详情',
    'activity-edit': '编辑活动',
    'todos': '待办',
    'todo-new': '新建待办',
    'todo-edit': '编辑待办',
    'not-found': '页面不存在'
  };

  function renderRoute() {
    if (!appRoot) return;
    closeDialogSilently();
    var route = parseRoute();
    currentRoute = route;
    prepareRouteUi(route);
    refreshStoreInfo();

    var html = '';
    try {
      switch (route.name) {
        case 'home':
          html = renderHome(route);
          break;
        case 'contacts':
          html = renderContacts(route);
          break;
        case 'calendar':
          html = renderCalendar(route);
          break;
        case 'random':
          html = renderRandom(route);
          break;
        case 'contact-new':
        case 'contact-edit':
          html = renderContactForm(route);
          break;
        case 'contact-detail':
          html = renderContactDetail(route);
          break;
        case 'activities':
          html = renderActivities(route);
          break;
        case 'activity-new':
        case 'activity-edit':
          html = renderActivityForm(route);
          break;
        case 'activity-detail':
          html = renderActivityDetail(route);
          break;
        case 'todos':
          html = renderTodos(route);
          break;
        case 'todo-new':
        case 'todo-edit':
          html = renderTodoForm(route);
          break;
        default:
          html = renderNotFound({
            topTitle: '页面不存在',
            eyebrow: '走错页面了',
            icon: 'help',
            title: '这个页面不存在',
            message: '链接可能已失效，或内容已经被移动。可以回到首页继续整理联系人。',
            backHref: '#/home',
            backLabel: '返回首页',
            primary: { label: '返回首页', href: '#/home' },
            secondary: { label: '查看活动', href: '#/activities' }
          });
      }
    } catch (err) {
      if (window.console && console.error) console.error(err);
      html = renderFatalError();
    }

    var title = PAGE_TITLES[route.name] || '';
    document.title = title ? title + '｜人脉助手' : '人脉助手｜联系人、标签、纪念日与活动建议';
    window.scrollTo(0, 0);
    appRoot.innerHTML = html;

    ['pos', 'neg'].forEach(function (field) {
      if (ui.tagQueries[field]) updateTagSuggestions(field);
    });

    var view = appRoot.querySelector('.view');
    if (view) {
      try { view.focus({ preventScroll: true }); } catch (err) { view.focus(); }
    }
  }

  // ---------- 通用组件 ----------

  function brandTopbar() {
    return '<header class="topbar topbar--brand">' +
      '<a class="brand" href="#/home" aria-label="人脉助手，返回首页">' +
        '<span class="brand-mark" aria-hidden="true">' +
          '<svg viewBox="0 0 32 32" fill="none"><circle cx="12.5" cy="16" r="6.4" stroke="currentColor" stroke-width="2"/><circle cx="19.5" cy="16" r="6.4" stroke="currentColor" stroke-width="2" opacity=".58"/><circle cx="16" cy="16" r="1.6" fill="currentColor"/></svg>' +
        '</span>' +
        '<span class="brand-text"><span class="brand-name">人脉助手</span><span class="brand-kicker">RELATIONSHIP NOTES</span></span>' +
      '</a>' +
      '<a class="topbar-info" href="about.html" aria-label="项目说明与判定规则">' + icon('info') + '<span>说明</span></a>' +
    '</header>';
  }

  function subTopbar(options) {
    return '<header class="topbar topbar--sub">' +
      '<a class="icon-btn topbar-back" href="' + options.backHref + '" aria-label="' + esc(options.backLabel || '返回') + '">' + icon('arrowLeft') + '</a>' +
      '<span class="topbar-title">' + esc(options.title || '') + '</span>' +
      '<div class="topbar-right">' + (options.rightHtml || '<span class="topbar-spacer" aria-hidden="true"></span>') + '</div>' +
    '</header>';
  }

  function editLink(href, label) {
    return '<a class="topbar-edit" href="' + href + '">' + icon('edit') + '<span>' + esc(label || '编辑') + '</span></a>';
  }

  function bottomNav(route) {
    var tab = '';
    if (route.name === 'home' || route.name === 'calendar' || route.name === 'random') tab = 'home';
    if (route.name === 'todos') tab = 'todos';
    if (route.name === 'contacts' || route.name === 'contact-detail') tab = 'contacts';
    if (route.name === 'activities' || route.name === 'activity-detail') tab = 'activities';
    if (!tab) return '';
    return '<nav class="bottom-nav" aria-label="底部导航">' +
      '<a class="nav-item' + (tab === 'home' ? ' is-active' : '') + '" href="#/home"' + (tab === 'home' ? ' aria-current="page"' : '') + '>' + icon('home') + '<span>首页</span></a>' +
      '<a class="nav-item' + (tab === 'todos' ? ' is-active' : '') + '" href="#/todos"' + (tab === 'todos' ? ' aria-current="page"' : '') + '>' + icon('todo') + '<span>待办</span></a>' +
      '<button type="button" class="nav-fab" data-action="open-create-sheet" aria-label="新建联系人、活动或待办"><span class="nav-fab-circle">' + icon('plus') + '</span><span class="nav-fab-text">新建</span></button>' +
      '<a class="nav-item' + (tab === 'contacts' ? ' is-active' : '') + '" href="#/contacts"' + (tab === 'contacts' ? ' aria-current="page"' : '') + '>' + icon('users') + '<span>联系人</span></a>' +
      '<a class="nav-item' + (tab === 'activities' ? ' is-active' : '') + '" href="#/activities"' + (tab === 'activities' ? ' aria-current="page"' : '') + '>' + icon('calendar') + '<span>活动</span></a>' +
    '</nav>';
  }

  function demoNoticeHtml(count, noun, hint) {
    if (!count) return '';
    return '<div class="demo-notice">' + icon('sparkles') +
      '<p>当前有 ' + count + ' 条带「示例」标记的' + noun + '，用于首次体验；' +
      (hint || '长按卡片或在详情页底部即可删除') + '</p></div>';
  }

  function emptyStateHtml(options) {
    return '<div class="empty-state">' +
      '<div class="empty-icon">' + icon(options.icon || 'sparkles') + '</div>' +
      '<h3 class="empty-title">' + esc(options.title) + '</h3>' +
      '<p class="empty-text">' + esc(options.text) + '</p>' +
      (options.actions ? '<div class="empty-actions">' + options.actions + '</div>' : '') +
    '</div>';
  }

  function renderFatalError() {
    return '<div class="view view--state" tabindex="-1">' +
      '<div class="state-page">' +
        '<div class="state-illustration state-illustration--warn">' + icon('alert') + '</div>' +
        '<p class="eyebrow">出了点问题</p>' +
        '<h1 class="display-title">页面暂时没能打开</h1>' +
        '<p class="state-text">你的联系人数据没有被删除。可以重新加载页面再试一次；如果仍然失败，请检查浏览器是否禁用了本地存储或脚本。</p>' +
        '<div class="state-actions"><button type="button" class="btn btn-primary" data-action="reload-app">重新加载</button></div>' +
      '</div>' +
    '</div>';
  }

  // ---------- 首页 ----------

  function filterOptionsFromTags(allTags) {
    var options = [];
    allTags.forEach(function (tag) {
      if (tag.posCount > 0) options.push({ key: tag.key, label: tag.label, polarity: 'pos', count: tag.posCount });
      if (tag.negCount > 0) options.push({ key: tag.key, label: tag.label, polarity: 'neg', count: tag.negCount });
    });
    options.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      var byLabel = a.label.localeCompare(b.label, 'zh-Hans-CN');
      if (byLabel !== 0) return byLabel;
      return a.polarity === 'pos' ? -1 : 1;
    });
    return options;
  }

  function renderTagFilter(allTags) {
    var options = filterOptionsFromTags(allTags);
    if (!options.length) {
      return '<p class="filter-empty">给联系人添加正向或负向标签后，这里会出现可以点击筛选的标签。</p>';
    }
    return '<div class="chip-scroller" role="group" aria-label="点击标签筛选联系人">' +
      options.map(function (option) {
        var active = ui.tagFilter && ui.tagFilter.key === option.key && ui.tagFilter.polarity === option.polarity;
        return '<button type="button" class="filter-chip tag-chip--' + option.polarity + (active ? ' is-active' : '') + '"' +
          ' data-action="filter-tag" data-key="' + esc(option.key) + '" data-label="' + esc(option.label) + '" data-polarity="' + option.polarity + '"' +
          ' aria-pressed="' + (active ? 'true' : 'false') + '" aria-label="' + esc(polarityLabel(option.polarity) + '标签 ' + option.label + '，' + option.count + ' 人') + '">' +
          '<span class="tag-sign" aria-hidden="true">' + polaritySign(option.polarity) + '</span>' +
          '<span class="filter-chip-label">' + esc(option.label) + '</span>' +
          '<span class="filter-chip-count">' + option.count + '</span>' +
        '</button>';
      }).join('') +
    '</div>';
  }

  function cardTagButton(tag, polarity) {
    return '<button type="button" class="tag-chip tag-chip--' + polarity + ' tag-chip--button" data-action="filter-tag"' +
      ' data-key="' + esc(Tags.tagKey(tag)) + '" data-label="' + esc(tag) + '" data-polarity="' + polarity + '"' +
      ' aria-label="筛选' + polarityLabel(polarity) + '标签 ' + esc(tag) + '">' +
      '<span class="tag-sign" aria-hidden="true">' + polaritySign(polarity) + '</span><span>' + esc(tag) + '</span></button>';
  }

  function contactCardTagsHtml(contact) {
    var pos = contact.positiveTags || [];
    var neg = contact.negativeTags || [];
    if (!pos.length && !neg.length) {
      return '<div class="card-tags"><span class="card-tags-empty">还没有标签</span></div>';
    }
    var html = '<div class="card-tags">';
    pos.slice(0, 2).forEach(function (tag) { html += cardTagButton(tag, 'pos'); });
    if (pos.length > 2) html += '<span class="tag-more" title="' + esc('其余 ' + (pos.length - 2) + ' 个正向标签') + '">+' + (pos.length - 2) + '</span>';
    neg.slice(0, 2).forEach(function (tag) { html += cardTagButton(tag, 'neg'); });
    if (neg.length > 2) html += '<span class="tag-more tag-more--neg" title="' + esc('其余 ' + (neg.length - 2) + ' 个负向标签') + '">+' + (neg.length - 2) + '</span>';
    return html + '</div>';
  }

  function reasonChipHtml(reason) {
    var prefix = '';
    var iconName = '';
    if (reason.kind === 'tag' || reason.kind === 'tag-filter') {
      prefix = polaritySign(reason.polarity) + ' ';
    } else if (reason.kind === 'name') {
      iconName = 'user';
    } else if (reason.kind === 'notes') {
      iconName = 'note';
    } else if (reason.kind === 'company') {
      iconName = 'building';
    } else if (reason.kind === 'title') {
      iconName = 'briefcase';
    } else if (reason.kind === 'contact') {
      iconName = 'phone';
    } else if (reason.kind === 'gender') {
      iconName = 'user';
    } else if (reason.kind === 'anniversary') {
      iconName = 'gift';
    }
    return '<span class="reason-chip reason-chip--' + reason.kind + '">' +
      (iconName ? icon(iconName) : '') + '<span>' + prefix + esc(reason.text) + '</span></span>';
  }

  function contactCardHtml(result, showReasons) {
    var c = result.contact;
    var role = [c.title, c.company].filter(Boolean).join(' · ') || '未填写公司与职位';
    var reasonsHtml = '';
    if (showReasons && result.reasons.length) {
      reasonsHtml = '<div class="match-reasons" aria-label="匹配原因"><span class="reasons-caption">匹配原因</span>' +
        result.reasons.map(reasonChipHtml).join('') + '</div>';
    }
    return '<article class="contact-card" data-press-kind="contact" data-press-id="' + esc(c.id) + '">' +
      '<div class="contact-top">' +
        UI.avatar(c.name, c.id, 'avatar--md') +
        '<div class="contact-main">' +
          '<div class="contact-name-row"><a class="contact-name stretched-link" draggable="false" href="#/contacts/' + encodeURIComponent(c.id) + '">' + esc(c.name) + '</a>' + genderBadgeHtml(c, true) + demoBadge(c) + '</div>' +
          '<p class="contact-role">' + esc(role) + '</p>' +
          (upcomingAnniversaryBadgeHtml(c) ? '<div class="contact-anniv-row">' + upcomingAnniversaryBadgeHtml(c) + '</div>' : '') +
          (periodBadgeHtml(c) ? '<div class="contact-anniv-row">' + periodBadgeHtml(c) + '</div>' : '') +
          (c.notes ? '<p class="contact-note">' + esc(c.notes) + '</p>' : '') +
        '</div>' +
        '<span class="contact-chevron" aria-hidden="true">' + icon('chevronRight') + '</span>' +
      '</div>' +
      contactCardTagsHtml(c) +
      reasonsHtml +
    '</article>';
  }

  function getHomeData() {
    var state = Store.getState();
    var results = Tags.searchContacts(state.contacts, { query: ui.homeQuery, tagFilter: ui.tagFilter });
    var hasQuery = Boolean(Tags.normalizeTag(ui.homeQuery));
    return {
      contacts: state.contacts,
      results: results,
      hasQuery: hasQuery,
      hasTagFilter: Boolean(ui.tagFilter),
      hasFilter: hasQuery || Boolean(ui.tagFilter),
      demoCount: state.contacts.filter(function (c) { return c.isDemo; }).length
    };
  }

  function homeResultsHtml(data) {
    var queryText = ui.homeQuery.trim();
    var html = '';

    if (data.hasFilter) {
      html += '<div class="active-filters" aria-label="当前筛选条件">';
      if (data.hasQuery) {
        html += '<span class="active-chip">' + icon('search') + '<span class="active-chip-text">搜索“' + esc(queryText) + '”</span>' +
          '<button type="button" class="active-chip-x" data-action="clear-search" aria-label="清除搜索关键词">' + icon('close') + '</button></span>';
      }
      if (ui.tagFilter) {
        html += '<span class="active-chip active-chip--' + ui.tagFilter.polarity + '"><span class="tag-sign" aria-hidden="true">' + polaritySign(ui.tagFilter.polarity) + '</span>' +
          '<span class="active-chip-text">标签“' + esc(ui.tagFilter.label) + '”</span>' +
          '<button type="button" class="active-chip-x" data-action="clear-tag-filter" aria-label="清除标签筛选">' + icon('close') + '</button></span>';
      }
      html += '</div>';
    }

    html += '<div class="list-head">' +
      '<div class="list-head-text"><h2 class="list-title">' + (data.hasFilter ? '筛选结果' : '全部联系人') + '</h2>' +
      '<p class="list-sub">' + (data.hasFilter
        ? (data.results.length ? '找到 ' + data.results.length + ' 位联系人 · 长按卡片可删除' : '没有符合条件的联系人')
        : (data.contacts.length ? '共 ' + data.contacts.length + ' 位联系人 · 长按卡片可删除' : '还没有记录')) + '</p></div>' +
      (data.hasFilter
        ? '<button type="button" class="text-btn" data-action="reset-filters">' + icon('close') + '<span>清除筛选</span></button>'
        : '<a class="btn btn-soft btn-sm" href="#/contacts/new">' + icon('plus') + '<span>新建</span></a>') +
    '</div>';

    if (!data.hasFilter && data.demoCount > 0) {
      html += demoNoticeHtml(data.demoCount, '联系人');
    }

    if (!data.contacts.length) {
      html += emptyStateHtml({
        icon: 'users',
        title: '还没有联系人',
        text: '添加第一位联系人，记下对方的擅长与偏好。之后创建活动时，就能获得具体的安排建议与冲突提醒。',
        actions: '<a class="btn btn-primary" href="#/contacts/new">' + icon('plus') + '<span>新建联系人</span></a>'
      });
      return html;
    }

    if (!data.results.length) {
      var detail = '';
      if (data.hasQuery && data.hasTagFilter) {
        detail = '没有同时匹配“' + queryText + '”和标签“' + ui.tagFilter.label + '”的联系人。可以换个关键词，或清除其中一个条件。';
      } else if (data.hasQuery) {
        detail = '没有找到与“' + queryText + '”匹配的姓名、备注、标签、纪念日或其他资料。试试更短的关键词，或检查有没有错别字。';
      } else {
        detail = '还没有联系人带有「' + ui.tagFilter.label + '」这个' + polarityLabel(ui.tagFilter.polarity) + '标签。';
      }
      var actions = '';
      if (data.hasQuery) actions += '<button type="button" class="btn btn-primary" data-action="clear-search">清空搜索</button>';
      if (data.hasTagFilter) actions += '<button type="button" class="btn ' + (data.hasQuery ? 'btn-secondary' : 'btn-primary') + '" data-action="clear-tag-filter">清除标签筛选</button>';
      if (data.hasQuery && data.hasTagFilter) actions += '<button type="button" class="btn btn-secondary" data-action="reset-filters">恢复全部联系人</button>';
      html += emptyStateHtml({
        icon: 'search',
        title: '没有找到匹配的联系人',
        text: detail,
        actions: actions
      });
      return html;
    }

    html += '<div class="contact-list">' + data.results.map(function (result) {
      return contactCardHtml(result, data.hasFilter);
    }).join('') + '</div>';
    return html;
  }

  function renderHome(route) {
    var data = getHomeData();
    var allTags = Tags.collectTags(data.contacts);
    var statLine;
    if (data.contacts.length) {
      statLine = '已记录 <strong>' + data.contacts.length + '</strong> 位联系人 · <strong>' + allTags.length + '</strong> 个可用标签';
    } else {
      statLine = '从第一位联系人开始，把值得维护的关系放在手边。';
    }

    return '<div class="view view--home" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      brandTopbar() +
      '<section class="home-hero" aria-labelledby="home-title">' +
        '<div class="hero-orbit" aria-hidden="true"><span></span><span></span><span></span></div>' +
        '<p class="eyebrow">' + esc(UI.greeting()) + ' · 你的联系人</p>' +
        '<h1 class="display-title" id="home-title">今天，想和谁<br>好好聊聊？</h1>' +
        '<p class="hero-sub">' + statLine + '</p>' +
      '</section>' +
      '<section class="search-panel" aria-label="搜索联系人">' +
        '<div class="search-box" role="search">' +
          '<span class="search-icon" aria-hidden="true">' + icon('search') + '</span>' +
          '<input id="home-search" class="search-input" type="search" inputmode="search" enterkeyhint="search" placeholder="搜索姓名、备注、标签、纪念日" aria-label="搜索姓名、备注、标签、纪念日等资料" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" value="' + esc(ui.homeQuery) + '">' +
          '<button type="button" id="home-search-clear" class="search-clear' + (ui.homeQuery ? '' : ' is-hidden') + '" data-action="clear-search" aria-label="清空搜索">' + icon('close') + '</button>' +
        '</div>' +
      '</section>' +
      '<section class="filter-section" aria-labelledby="filter-title">' +
        '<div class="filter-head"><span class="filter-title" id="filter-title">' + icon('filter') + '标签筛选</span><span class="filter-hint">点标签直接找人</span></div>' +
        '<div id="tag-filter">' + renderTagFilter(allTags) + '</div>' +
      '</section>' +
      '<div id="home-today">' + todayRemindersHtml(data.contacts) + '</div>' +
      '<div id="home-period">' + homePeriodRemindersHtml(data.contacts) + '</div>' +
      '<div id="home-todo">' + homeTodoRemindersHtml(Store.getState().todos || []) + '</div>' +
      '<div id="home-tools">' + homeToolsHtml(data.contacts) + '</div>' +
      '<div id="home-results" class="home-results">' + homeResultsHtml(data) + '</div>' +
      '<footer class="page-footer"><a href="about.html">项目说明与判定规则</a><span>数据仅保存在本机</span></footer>' +
    '</div>' + bottomNav(route);
  }

  function renderContacts(route) {
    var contacts = Store.getState().contacts;
    var groups = Tags.groupContactsByInitial(contacts);
    var present = {};
    groups.forEach(function (group) { present[group.letter] = group.contacts.length; });
    var indexHtml = '<div class="contacts-index" role="group" aria-label="按姓名首字母快速定位">' +
      Tags.INDEX_LETTERS.split('').map(function (letter) {
        var count = present[letter] || 0;
        return '<button type="button" class="contacts-index-item' + (count ? '' : ' is-empty') + '" data-action="contacts-jump" data-letter="' + letter + '"' + (count ? '' : ' disabled') + ' aria-label="定位到 ' + letter + (count ? '，' + count + ' 位联系人' : '，暂无联系人') + '">' + letter + '</button>';
      }).join('') + '</div>';
    var listHtml;
    if (!contacts.length) {
      listHtml = emptyStateHtml({
        icon: 'users',
        title: '还没有联系人',
        text: '添加第一位联系人，记下对方的擅长与偏好。之后在通讯录里就能按首字母快速找到。',
        actions: '<a class="btn btn-primary" href="#/contacts/new">' + icon('plus') + '<span>新建联系人</span></a>'
      });
    } else {
      listHtml = '<div class="contact-directory">' + groups.map(function (group) {
        return '<section class="contact-group" id="contact-group-' + group.letter + '" aria-label="首字母 ' + group.letter + '">' +
          '<h2 class="contact-group-title">' + group.letter + '<span>' + group.contacts.length + ' 人</span></h2>' +
          '<div class="contact-directory-list">' +
            group.contacts.map(function (c) {
              var role = [c.title, c.company].filter(Boolean).join(' · ');
              return '<a class="contact-directory-item" href="#/contacts/' + encodeURIComponent(c.id) + '">' +
                UI.avatar(c.name, c.id, 'avatar--md') +
                '<span class="contact-directory-main">' +
                  '<span class="contact-directory-name">' + esc(c.name) + genderBadgeHtml(c, true) + demoBadge(c) + '</span>' +
                  (role ? '<span class="contact-directory-role">' + esc(role) + '</span>' : '') +
                '</span>' +
                '<span class="contact-directory-chevron" aria-hidden="true">' + icon('chevronRight') + '</span>' +
              '</a>';
            }).join('') +
          '</div>' +
        '</section>';
      }).join('') + '</div>';
    }
    return '<div class="view view--contacts" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      brandTopbar() +
      '<section class="contacts-hero" aria-labelledby="contacts-title">' +
        '<p class="eyebrow">通讯录</p>' +
        '<h1 class="contacts-title" id="contacts-title">联系人</h1>' +
        '<p class="contacts-sub">' + (contacts.length ? '共 ' + contacts.length + ' 位联系人 · 按姓名首字母分组，点右侧字母可快速定位' : '还没有记录') + '</p>' +
      '</section>' +
      '<div class="list-head list-head--todos">' +
        '<div class="list-head-text"><h2 class="list-title">按首字母</h2><p class="list-sub">' + (contacts.length ? 'A–Z 分组 · 右侧字母可点击或滑动' : '还没有记录') + '</p></div>' +
        (contacts.length ? '<a class="btn btn-soft btn-sm" href="#/contacts/new">' + icon('plus') + '<span>新建</span></a>' : '') +
      '</div>' +
      listHtml +
      '<footer class="page-footer"><a href="about.html">项目说明与判定规则</a><span>数据仅保存在本机</span></footer>' +
    '</div>' + (contacts.length ? indexHtml : '') + bottomNav(route);
  }

  function updateHomeUrl() {
    var params = new URLSearchParams();
    if (Tags.normalizeTag(ui.homeQuery)) params.set('q', ui.homeQuery.trim());
    if (ui.tagFilter) {
      params.set('tag', ui.tagFilter.label);
      params.set('polarity', ui.tagFilter.polarity);
    }
    var qs = params.toString();
    var hash = '#/home' + (qs ? '?' + qs : '');
    if (location.hash !== hash) {
      try { history.replaceState(null, '', hash); } catch (err) { /* 忽略无法写入历史记录的受限环境 */ }
    }
  }

  function updateHomeClearButton() {
    var button = document.getElementById('home-search-clear');
    if (button) button.classList.toggle('is-hidden', !ui.homeQuery);
  }

  function syncHomeFromInputs() {
    updateHomeUrl();
    updateHomeClearButton();
    renderHomeResults();
  }

  function renderHomeResults() {
    var container = document.getElementById('home-results');
    if (!container) return;
    var data = getHomeData();
    container.innerHTML = homeResultsHtml(data);
    var announcer = document.getElementById('sr-announcer');
    if (announcer) {
      announcer.textContent = data.hasFilter
        ? (data.results.length ? '找到 ' + data.results.length + ' 位联系人' : '没有找到匹配的联系人')
        : '共 ' + data.contacts.length + ' 位联系人';
    }
  }

  function applyHomeTagFilter(key, label, polarity, focusAfter) {
    if (ui.tagFilter && ui.tagFilter.key === key && ui.tagFilter.polarity === polarity) {
      ui.tagFilter = null;
    } else {
      ui.tagFilter = { key: key, label: label, polarity: polarity };
    }
    updateHomeUrl();
    var filterRoot = document.getElementById('tag-filter');
    if (filterRoot) {
      var allTags = Tags.collectTags(Store.getState().contacts);
      filterRoot.innerHTML = renderTagFilter(allTags);
    }
    renderHomeResults();
    if (filterRoot) {
      var chips = Array.prototype.slice.call(filterRoot.querySelectorAll('.filter-chip'));
      var selected = chips.find(function (chip) {
        return chip.getAttribute('data-key') === key && chip.getAttribute('data-polarity') === polarity;
      });
      if (selected) {
        try { selected.focus({ preventScroll: true }); } catch (err) { selected.focus(); }
        if (focusAfter) {
          try { selected.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (err) { /* 忽略 */ }
        }
      }
    }
  }

  function clearHomeSearch(focus) {
    ui.homeQuery = '';
    var input = document.getElementById('home-search');
    if (input) input.value = '';
    syncHomeFromInputs();
    if (focus && input) {
      try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
    }
  }

  function clearHomeTagFilter() {
    ui.tagFilter = null;
    updateHomeUrl();
    var filterRoot = document.getElementById('tag-filter');
    if (filterRoot) filterRoot.innerHTML = renderTagFilter(Tags.collectTags(Store.getState().contacts));
    renderHomeResults();
  }

  function resetHomeFilters() {
    ui.homeQuery = '';
    ui.tagFilter = null;
    var input = document.getElementById('home-search');
    if (input) input.value = '';
    updateHomeUrl();
    updateHomeClearButton();
    var filterRoot = document.getElementById('tag-filter');
    if (filterRoot) filterRoot.innerHTML = renderTagFilter(Tags.collectTags(Store.getState().contacts));
    renderHomeResults();
    if (input) {
      try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
    }
  }

  // ---------- 标签面板（详情页与表单共用） ----------

  function getTagContext() {
    if (currentRoute.name === 'contact-detail') {
      var contact = Store.findContact(currentRoute.id);
      return contact ? { contact: contact, containerId: 'detail-tags', context: 'detail' } : null;
    }
    if (currentRoute.name === 'contact-new' || currentRoute.name === 'contact-edit') {
      return ui.contactDraft ? { contact: ui.contactDraft, containerId: 'form-tags', context: 'form' } : null;
    }
    return null;
  }

  function tagChipStaticHtml(tag, polarity, small) {
    return '<span class="tag-chip tag-chip--' + polarity + ' tag-chip--static' + (small ? ' tag-chip--sm' : '') + '">' +
      '<span class="tag-sign" aria-hidden="true">' + polaritySign(polarity) + '</span><span>' + esc(tag) + '</span></span>';
  }

  function tagPanelHtml(field, tags, context) {
    var isPos = field === 'pos';
    var label = isPos ? '正向' : '负向';
    var tagsHtml;
    if (tags.length) {
      tagsHtml = '<div class="tag-list">' + tags.map(function (tag) {
        return '<span class="tag-chip tag-chip--' + field + '">' +
          '<span class="tag-chip-text"><span class="tag-sign" aria-hidden="true">' + polaritySign(field) + '</span><span>' + esc(tag) + '</span></span>' +
          '<button type="button" class="tag-remove" data-action="remove-tag" data-field="' + field + '" data-label="' + esc(tag) + '" aria-label="移除' + label + '标签 ' + esc(tag) + '">' + icon('close') + '</button>' +
        '</span>';
      }).join('') + '</div>';
    } else {
      tagsHtml = '<p class="tag-empty">' + (isPos ? '还没有正向标签。可以记录对方擅长或喜欢的事。' : '还没有负向标签。可以记录对方不喜欢或需要避免的事。') + '</p>';
    }

    return '<section class="tag-panel tag-panel--' + field + '" id="tag-panel-' + field + '" tabindex="-1" aria-label="' + label + '标签">' +
      '<div class="tag-panel-head">' +
        '<div class="tag-panel-heading"><h3 class="tag-panel-title">' + label + '标签<span class="tag-count">' + tags.length + '</span></h3>' +
        '<p class="tag-panel-desc">' + (isPos ? '擅长、偏好与能发挥的优势' : '限制、顾虑与需要留意的边界') + '</p></div>' +
        '<span class="tag-panel-mark" aria-hidden="true">' + (isPos ? icon('plus') : icon('minus')) + '</span>' +
      '</div>' +
      tagsHtml +
      '<div class="tag-editor">' +
        '<div class="tag-input-wrap">' +
          '<span class="tag-input-icon" aria-hidden="true">' + icon('tag') + '</span>' +
          '<input id="tag-input-' + field + '" class="tag-input" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="tag-suggest-' + field + '" aria-label="添加' + label + '标签" data-tag-input="' + field + '" placeholder="' + (isPos ? '输入以搜索或新建正向标签' : '输入以搜索或新建负向标签') + '" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="20" enterkeyhint="done" value="' + esc(ui.tagQueries[field] || '') + '">' +
        '</div>' +
        '<div id="tag-suggest-' + field + '" class="tag-suggest" role="listbox" aria-label="' + label + '标签建议"></div>' +
      '</div>' +
    '</section>';
  }

  function buildTagPanelsHtml(contact, context) {
    return tagPanelHtml('pos', contact.positiveTags || [], context) + tagPanelHtml('neg', contact.negativeTags || [], context);
  }

  function buildTagSuggestionHtml(field, contact, query) {
    var exclude = (contact.positiveTags || []).concat(contact.negativeTags || []).map(Tags.tagKey);
    var result = Tags.suggestTags(Store.getState().contacts, query, { excludeKeys: exclude });
    if (!result.query) return '';

    var html = '';

    if (result.duplicate) {
      var ownPolarity = (contact.positiveTags || []).some(function (tag) { return Tags.tagKey(tag) === result.duplicate.key; }) ? 'pos' : 'neg';
      html += '<div class="suggest-note suggest-note--warn">' + icon('info') +
        '<span>「' + esc(result.duplicate.label) + '」已在该联系人的' + polarityLabel(ownPolarity) + '标签中，无需重复添加。</span></div>';
    }

    result.suggestions.forEach(function (tag) {
      var meta;
      if (tag.posCount > 0 && tag.negCount > 0) {
        meta = '已有标签 · ' + tag.count + ' 人使用（正向 ' + tag.posCount + ' / 负向 ' + tag.negCount + '）';
      } else if (tag.posCount > 0) {
        meta = '已有标签 · 目前仅用于正向（' + tag.posCount + ' 人）';
      } else {
        meta = '已有标签 · 目前仅用于负向（' + tag.negCount + ' 人）';
      }
      html += '<button type="button" class="suggest-item" role="option" data-action="pick-tag-suggestion" data-field="' + field + '" data-label="' + esc(tag.label) + '">' +
        '<span class="suggest-main"><span class="suggest-label">' + UI.highlight(tag.label, result.query) + '</span>' +
        '<span class="suggest-meta">' + esc(meta) + '</span></span>' +
        '<span class="suggest-add">' + icon('plus') + '<span>添加</span></span>' +
      '</button>';
    });

    if (result.createError) {
      html += '<div class="suggest-note suggest-note--error">' + icon('alert') + '<span>' + esc(result.createError) + '</span></div>';
    }

    if (result.canCreate) {
      html += '<button type="button" class="suggest-item suggest-item--create" role="option" data-action="create-tag" data-field="' + field + '" data-label="' + esc(result.createLabel) + '">' +
        '<span class="suggest-main"><span class="suggest-label">创建新标签「<mark>' + esc(result.createLabel) + '</mark>」</span>' +
        '<span class="suggest-meta">没有完全同名的已有标签，将作为新标签使用</span></span>' +
        '<span class="suggest-add">' + icon('plus') + '<span>创建</span></span>' +
      '</button>';
    }

    if (!html) {
      html = '<div class="suggest-note">' + icon('info') + '<span>没有匹配的已有标签；继续输入后按回车即可创建。</span></div>';
    }
    return html;
  }

  function updateTagSuggestions(field) {
    var input = appRoot.querySelector('[data-tag-input="' + field + '"]');
    var panel = document.getElementById('tag-suggest-' + field);
    if (!input || !panel) return;
    var tagContext = getTagContext();
    var html = tagContext ? buildTagSuggestionHtml(field, tagContext.contact, ui.tagQueries[field] || '') : '';
    panel.innerHTML = html;
    panel.classList.toggle('is-open', Boolean(html));
    input.setAttribute('aria-expanded', html ? 'true' : 'false');
  }

  function refreshTagPanels(focusField) {
    var tagContext = getTagContext();
    if (!tagContext) return;
    var container = document.getElementById(tagContext.containerId);
    if (!container) return;
    container.innerHTML = buildTagPanelsHtml(tagContext.contact, tagContext.context);
    updateTagSuggestions('pos');
    updateTagSuggestions('neg');
    if (focusField) {
      var input = container.querySelector('[data-tag-input="' + focusField + '"]');
      if (input) {
        try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
      }
    }
  }

  function focusTagPanel(field) {
    var panel = document.getElementById('tag-panel-' + field);
    if (panel) {
      try { panel.focus({ preventScroll: true }); } catch (err) { panel.focus(); }
    }
  }

  function addTagFlow(field, rawLabel) {
    var tagContext = getTagContext();
    if (!tagContext) return;
    var validation = Tags.validateTag(rawLabel);
    if (!validation.ok) {
      UI.toast(validation.error, 'error');
      return;
    }
    var result = Tags.addTag(tagContext.contact, field, validation.value, Store.getState().contacts);
    if (!result.ok) {
      UI.toast(result.error, 'error');
      return;
    }
    ui.tagQueries[field] = '';

    if (tagContext.context === 'detail') {
      var saved = Store.saveContact(result.contact);
      refreshStoreInfo();
      refreshTagPanels(field);
      if (saved.ok) {
        if (saved.persisted) UI.toast('已添加' + polarityLabel(field) + '标签「' + result.label + '」', 'success');
        else UI.toast('标签已添加，但未能保存到本地存储，刷新后可能丢失。', 'error');
      } else {
        UI.toast(saved.error || '保存失败，请重试。', 'error');
      }
    } else {
      ui.contactDraft = result.contact;
      refreshTagPanels(field);
    }
  }

  function removeTagFlow(field, rawLabel) {
    var tagContext = getTagContext();
    if (!tagContext) return;
    var next = Tags.removeTag(tagContext.contact, field, rawLabel);
    ui.tagQueries[field] = '';

    if (tagContext.context === 'detail') {
      var saved = Store.saveContact(next);
      refreshStoreInfo();
      refreshTagPanels(null);
      focusTagPanel(field);
      if (saved.ok) {
        if (saved.persisted) UI.toast('已移除' + polarityLabel(field) + '标签「' + rawLabel + '」', 'success');
        else UI.toast('标签已移除，但未能保存到本地存储，刷新后可能恢复。', 'error');
      } else {
        UI.toast(saved.error || '保存失败，请重试。', 'error');
      }
    } else {
      ui.contactDraft = next;
      refreshTagPanels(null);
      focusTagPanel(field);
    }
  }

  // ---------- 联系人详情 ----------

  function infoRowHtml(iconName, label, value) {
    return '<div class="info-row"><dt>' + icon(iconName) + '<span>' + esc(label) + '</span></dt><dd>' + esc(value) + '</dd></div>';
  }

  function anniversaryListHtml(contact) {
    var items = Anniversaries.forContact(contact);
    if (!items.length) {
      return '<div class="anniversary-empty">' +
        '<span class="anniversary-empty-icon" aria-hidden="true">' + icon('gift') + '</span>' +
        '<p>还没有记录纪念日。可以添加生日、认识纪念日等值得记住的日子。</p>' +
      '</div>';
    }
    return '<ul class="anniversary-list">' + items.map(function (item) {
      var anniversary = item.anniversary;
      var parsed = Anniversaries.parseDate(anniversary.date);
      var next = item.next;
      var isToday = Boolean(next && next.days === 0);
      var countdownText = isToday ? '就是今天，记得问候' : (next ? Anniversaries.countdownLabel(next.days) : '');
      return '<li class="anniversary-item' + (isToday ? ' is-today' : '') + '">' +
        '<span class="anniversary-date-tile" aria-hidden="true"><span>' + parsed.month + '月</span><strong>' + String(parsed.day).padStart(2, '0') + '</strong></span>' +
        '<div class="anniversary-info">' +
          '<div class="anniversary-title-row"><strong>' + esc(anniversary.title) + '</strong>' + (isToday ? '<span class="today-pill">今天</span>' : '') + '</div>' +
          '<p class="anniversary-meta">每年 ' + parsed.month + '月' + parsed.day + '日' + (countdownText ? ' · ' + countdownText : '') + '</p>' +
        '</div>' +
        '<button type="button" class="anniversary-remove" data-action="remove-anniversary" data-id="' + esc(anniversary.id) + '" aria-label="移除纪念日 ' + esc(anniversary.title) + '">' + icon('close') + '</button>' +
      '</li>';
    }).join('') + '</ul>';
  }

  // ---------- 生理期日历（联系人详情） ----------

  var MENSTRUAL_WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

  function menstrualStatus(menstrual, now) {
    var next = Menstrual.nextPeriod(menstrual, now);
    var reminder = Menstrual.nextReminder(menstrual, now);
    var stale = Menstrual.daysBetween(menstrual.lastStart, Menstrual.todayStamp(now)) > 90;
    var statusText;
    if (next.ongoing) statusText = '预计经期进行中 · 第 ' + next.dayInPeriod + ' 天';
    else if (next.daysUntilStart === 0) statusText = '预计今天开始';
    else statusText = '预计 ' + Menstrual.formatMonthDay(next.startDate) + ' 开始 · ' + Menstrual.countdownLabel(next.daysUntilStart);
    return { next: next, reminder: reminder, statusText: statusText, stale: stale };
  }

  function menstrualCalendarMonth(menstrual, now) {
    if (ui.menstrualCalendar) return ui.menstrualCalendar;
    var next = Menstrual.nextPeriod(menstrual, now);
    var parsed = next ? Menstrual.parseDate(next.startDate) : null;
    if (!parsed) parsed = { year: now.getFullYear(), month: now.getMonth() + 1 };
    ui.menstrualCalendar = { year: parsed.year, month: parsed.month };
    return ui.menstrualCalendar;
  }

  function menstrualCalendarHtml(menstrual, now) {
    var cal = menstrualCalendarMonth(menstrual, now);
    var todayStamp = Menstrual.todayStamp(now);
    var first = new Date(cal.year, cal.month - 1, 1);
    var offset = (first.getDay() + 6) % 7;
    var gridStart = new Date(cal.year, cal.month - 1, 1 - offset);
    var cells = '';
    for (var i = 0; i < 42; i += 1) {
      var cell = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      var stamp = Anniversaries.dateStamp(cell);
      var info = Menstrual.dayState(menstrual, stamp);
      var classes = ['menstrual-cell'];
      if (cell.getMonth() + 1 !== cal.month) classes.push('is-outside');
      if (stamp === todayStamp) classes.push('is-today');
      if (info) classes.push(info.state === 'actual' ? 'is-actual' : 'is-predicted');
      var day = cell.getDate();
      var cellLabel = (cell.getMonth() + 1) + '月' + day + '日' + (stamp === todayStamp ? '，今天' : '') +
        (info ? (info.state === 'actual' ? '，已记录经期第 ' + info.dayInPeriod + ' 天' : '，预计经期第 ' + info.dayInPeriod + ' 天') : '');
      cells += '<span class="' + classes.join(' ') + '" aria-label="' + esc(cellLabel) + '">' + day + '</span>';
    }
    return '<div class="menstrual-calendar">' +
      '<div class="menstrual-calendar-head">' +
        '<button type="button" class="calendar-nav" data-action="menstrual-prev-month" aria-label="上个月">' + icon('chevronLeft') + '</button>' +
        '<div class="calendar-month-label"><strong>' + Anniversaries.formatYearMonth(cal.year, cal.month) + '</strong><span>经期日历</span></div>' +
        '<button type="button" class="calendar-nav" data-action="menstrual-next-month" aria-label="下个月">' + icon('chevronRight') + '</button>' +
      '</div>' +
      '<div class="calendar-weekdays" aria-hidden="true">' + MENSTRUAL_WEEKDAYS.map(function (day) { return '<span>' + day + '</span>'; }).join('') + '</div>' +
      '<div class="menstrual-grid" role="group" aria-label="生理期日历 ' + cal.year + '年' + cal.month + '月">' + cells + '</div>' +
      '<div class="menstrual-legend">' +
        '<span class="menstrual-legend-item"><span class="menstrual-legend-swatch is-actual"></span>已记录经期</span>' +
        '<span class="menstrual-legend-item"><span class="menstrual-legend-swatch is-predicted"></span>预计经期</span>' +
        '<span class="menstrual-legend-item"><span class="menstrual-legend-swatch is-today"></span>今天</span>' +
      '</div>' +
    '</div>';
  }

  function menstrualFormHtml(contact, menstrual, now) {
    var today = Menstrual.todayStamp(now);
    var lastStart = menstrual ? menstrual.lastStart : '';
    var cycle = menstrual ? menstrual.cycleLength : Menstrual.DEFAULT_CYCLE;
    var period = menstrual ? menstrual.periodLength : Menstrual.DEFAULT_PERIOD;
    var remind = menstrual ? menstrual.remindDays : Menstrual.DEFAULT_REMIND;
    var remindOptions = [
      { value: -1, label: '不提醒' },
      { value: 0, label: '当天提醒' },
      { value: 1, label: '提前 1 天' },
      { value: 2, label: '提前 2 天' },
      { value: 3, label: '提前 3 天' },
      { value: 5, label: '提前 5 天' },
      { value: 7, label: '提前 7 天' }
    ].map(function (option) {
      return '<option value="' + option.value + '"' + (option.value === remind ? ' selected' : '') + '>' + option.label + '</option>';
    }).join('');
    return '<form id="menstrual-form" class="menstrual-form" data-contact-id="' + esc(contact.id) + '" novalidate>' +
      '<div class="menstrual-form-grid">' +
        '<div class="menstrual-field menstrual-field--full">' +
          '<label class="field-label" for="menstrual-start">上次月经开始日期</label>' +
          '<input id="menstrual-start" name="menstrual-start" class="input" type="date" min="1900-01-01" max="' + today + '" value="' + esc(lastStart) + '">' +
        '</div>' +
        '<div class="menstrual-field">' +
          '<label class="field-label" for="menstrual-cycle">周期长度（天）</label>' +
          '<input id="menstrual-cycle" name="menstrual-cycle" class="input" type="number" inputmode="numeric" min="' + Menstrual.MIN_CYCLE + '" max="' + Menstrual.MAX_CYCLE + '" step="1" value="' + cycle + '">' +
        '</div>' +
        '<div class="menstrual-field">' +
          '<label class="field-label" for="menstrual-period">经期天数（天）</label>' +
          '<input id="menstrual-period" name="menstrual-period" class="input" type="number" inputmode="numeric" min="' + Menstrual.MIN_PERIOD + '" max="' + Menstrual.MAX_PERIOD + '" step="1" value="' + period + '">' +
        '</div>' +
        '<div class="menstrual-field menstrual-field--full">' +
          '<label class="field-label" for="menstrual-remind">提前提醒</label>' +
          '<select id="menstrual-remind" name="menstrual-remind" class="input">' + remindOptions + '</select>' +
        '</div>' +
      '</div>' +
      '<div class="menstrual-form-foot">' +
        '<p class="field-hint">按上次开始日期与周期长度估算，仅供日常提醒参考，不能替代医疗建议。</p>' +
        '<div class="menstrual-actions">' +
          (menstrual ? '<button type="button" class="btn btn-danger-ghost btn-sm" data-action="menstrual-clear">' + icon('trash') + '<span>清除记录</span></button>' : '') +
          '<button type="submit" class="btn btn-primary btn-sm menstrual-save">' + icon('check') + '<span>' + (menstrual ? '保存更新' : '开始记录') + '</span></button>' +
        '</div>' +
      '</div>' +
      '<p class="field-error menstrual-error" id="menstrual-error" role="alert"></p>' +
    '</form>';
  }

  function menstrualSectionHtml(contact, now) {
    var current = contact.menstrual ? Menstrual.normalize(contact.menstrual) : null;
    var inner = '';
    if (current) {
      var status = menstrualStatus(current, now);
      var remindLabel = current.remindDays <= 0 ? '当天' : '提前 ' + current.remindDays + ' 天';
      var reminderText;
      if (current.remindDays < 0) reminderText = '未开启提醒';
      else if (status.next.ongoing) reminderText = '本次经期结束后，会在下个周期' + (current.remindDays === 0 ? '当天提醒' : '提前 ' + current.remindDays + ' 天提醒');
      else if (status.reminder && status.reminder.inWindow) reminderText = '已进入提醒时间（' + remindLabel + '）';
      else if (status.reminder) reminderText = '下次提醒：' + Menstrual.formatMonthDay(status.reminder.reminderDate) + '（' + remindLabel + '）';
      else reminderText = '';
      inner += '<div class="menstrual-summary' + (status.next.ongoing ? ' is-ongoing' : '') + '">' +
        '<span class="menstrual-summary-icon" aria-hidden="true">' + icon('droplet') + '</span>' +
        '<div class="menstrual-summary-body">' +
          '<strong>' + esc(status.statusText) + '</strong>' +
          '<p>上次开始 ' + esc(Menstrual.formatMonthDay(current.lastStart)) + ' · 周期 ' + current.cycleLength + ' 天 · 经期 ' + current.periodLength + ' 天</p>' +
          (reminderText ? '<p>' + esc(reminderText) + '</p>' : '') +
          (status.stale ? '<p class="menstrual-stale">距上次记录已超过 90 天，建议更新开始日期，估算会更准。</p>' : '') +
        '</div>' +
      '</div>';
      inner += menstrualCalendarHtml(current, now);
    } else {
      inner += '<div class="menstrual-empty">' +
        '<span class="anniversary-empty-icon" aria-hidden="true">' + icon('droplet') + '</span>' +
        '<p>记录上次月经开始日期和周期长度，就能看到预计日期，并在生理期到来前收到提醒。</p>' +
      '</div>';
    }
    inner += menstrualFormHtml(contact, current, now);
    return '<section class="menstrual-section" aria-labelledby="menstrual-heading">' +
      '<div class="section-heading">' +
        '<div><p class="eyebrow">周期记录</p><h2 class="section-title" id="menstrual-heading">生理期日历</h2></div>' +
        '<p class="section-note">用于估算下次生理期，并提前提醒你。</p>' +
      '</div>' +
      '<div class="menstrual-panel" id="menstrual-panel">' + inner + '</div>' +
    '</section>';
  }

  function menstrualEntryHtml(contact, now) {
    if (!contact || contact.gender !== '女') return '';
    var open = Boolean(ui.menstrualOpen && ui.menstrualOpenId === contact.id);
    var current = contact.menstrual ? Menstrual.normalize(contact.menstrual) : null;
    var hint = '';
    if (current) {
      var status = menstrualStatus(current, now);
      if (status.next.ongoing) hint = '经期中';
      else if (status.next.daysUntilStart === 0) hint = '预计今天开始';
      else hint = '预计 ' + Menstrual.countdownLabel(status.next.daysUntilStart);
    }
    return '<div class="menstrual-entry" id="menstrual-entry">' +
      '<button type="button" class="menstrual-toggle" data-action="toggle-menstrual" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="menstrual-panel-wrap">' +
        '<span class="menstrual-toggle-icon" aria-hidden="true">' + icon('droplet') + '</span>' +
        '<span class="menstrual-toggle-label">生理期日历</span>' +
        (hint ? '<span class="menstrual-toggle-hint">' + esc(hint) + '</span>' : '') +
        '<span class="menstrual-toggle-chevron" aria-hidden="true">' + icon('chevronDown') + '</span>' +
      '</button>' +
      '<div id="menstrual-panel-wrap">' + (open ? menstrualSectionHtml(contact, now) : '') + '</div>' +
    '</div>';
  }

  function renderContactDetail(route) {
    var c = Store.findContact(route.id);
    if (!c) {
      return renderNotFound({
        topTitle: '联系人不存在',
        eyebrow: '没有找到这位联系人',
        icon: 'user',
        title: '这位联系人可能已被删除',
        message: '链接可能已失效，或者联系人已经被删除并从活动中移除。可以回到首页查看现有联系人。',
        backHref: '#/home',
        backLabel: '返回首页',
        primary: { label: '返回首页', href: '#/home' },
        secondary: { label: '查看活动', href: '#/activities' }
      });
    }

    var role = [c.title, c.company].filter(Boolean).join(' · ');
    var rows = '';
    if (c.contact) rows += infoRowHtml('phone', '联系方式', c.contact);
    if (c.company) rows += infoRowHtml('building', '公司', c.company);
    if (c.title) rows += infoRowHtml('briefcase', '职位', c.title);
    var editHref = '#/contacts/' + encodeURIComponent(c.id) + '/edit';

    return '<div class="view view--detail" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: '#/home', backLabel: '返回首页', title: '联系人详情', rightHtml: editLink(editHref, '编辑') }) +
      '<section class="profile-card" aria-labelledby="contact-name">' +
        '<div class="profile-head">' +
          UI.avatar(c.name, c.id, 'avatar--xl') +
          '<div class="profile-heading">' +
            '<div class="profile-name-row"><h1 class="detail-title" id="contact-name">' + esc(c.name) + '</h1>' + genderBadgeHtml(c) + demoBadge(c) + '</div>' +
            '<p class="profile-role">' + esc(role || '还未填写公司与职位') + '</p>' +
          '</div>' +
        '</div>' +
        (c.notes ? '<div class="profile-notes"><span class="info-label">' + icon('note') + '备注</span><p>' + multiline(c.notes) + '</p></div>' : '') +
        (rows ? '<dl class="info-list">' + rows + '</dl>' : '<p class="profile-empty-hint">可通过右上角“编辑”补充性别、公司、职位与联系方式。</p>') +
      '</section>' +
      '<section class="anniversary-section" aria-labelledby="anniversaries-heading">' +
        '<div class="section-heading">' +
          '<div><p class="eyebrow">重要日子</p><h2 class="section-title" id="anniversaries-heading">纪念日</h2></div>' +
          '<p class="section-note">到那一天，首页和日历都会提醒你。</p>' +
        '</div>' +
        '<div class="anniversary-panel">' +
          '<div id="anniversary-list">' + anniversaryListHtml(c) + '</div>' +
          '<form id="anniversary-form" class="anniversary-form" data-contact-id="' + esc(c.id) + '" novalidate>' +
            '<div class="anniversary-form-grid">' +
              '<div class="anniversary-field">' +
                '<label class="field-label" for="anniversary-title">纪念日名称</label>' +
                '<input id="anniversary-title" name="anniversary-title" class="input" type="text" maxlength="20" placeholder="如：生日、纪念日" autocomplete="off" enterkeyhint="next">' +
              '</div>' +
              '<div class="anniversary-field">' +
                '<label class="field-label" for="anniversary-date">日期</label>' +
                '<input id="anniversary-date" name="anniversary-date" class="input" type="date" min="1900-01-01" max="2100-12-31">' +
              '</div>' +
            '</div>' +
            '<div class="anniversary-form-foot">' +
              '<p class="field-hint">按公历每年提醒；2 月 29 日在平年按 2 月 28 日提醒。</p>' +
              '<button type="submit" class="btn btn-primary btn-sm anniversary-add">' + icon('plus') + '<span>添加纪念日</span></button>' +
            '</div>' +
            '<p class="field-error anniversary-error" id="anniversary-error" role="alert"></p>' +
          '</form>' +
        '</div>' +
      '</section>' +
      menstrualEntryHtml(c, new Date()) +
      '<section class="tags-section" aria-labelledby="tags-heading">' +
        '<div class="section-heading">' +
          '<div><p class="eyebrow">正负标签</p><h2 class="section-title" id="tags-heading">相处说明书</h2></div>' +
          '<p class="section-note">标签用于搜索与活动建议，不代表固定性格。</p>' +
        '</div>' +
        '<div id="detail-tags" data-tag-context="detail">' + buildTagPanelsHtml(c, 'detail') + '</div>' +
      '</section>' +
      '<section class="danger-zone" aria-label="删除联系人">' +
        '<button type="button" class="btn btn-danger-ghost btn-block" data-action="delete-contact" data-id="' + esc(c.id) + '">' + icon('trash') + '<span>删除联系人</span></button>' +
        '<p>删除后资料与标签无法恢复，并会从所有相关活动中移除该参与人。</p>' +
      '</section>' +
    '</div>' + bottomNav(route);
  }

  // ---------- 表单字段 ----------

  function formFieldHtml(options) {
    var prefix = options.prefix;
    var key = options.key;
    var id = prefix + '-' + key;
    var value = options.value == null ? '' : String(options.value);
    var attrs = 'id="' + id + '" name="' + key + '" data-' + prefix + '-field="' + key + '" class="input' + (options.textarea ? ' textarea' : '') + '"' +
      ' placeholder="' + esc(options.placeholder || '') + '"' +
      (options.maxlength ? ' maxlength="' + options.maxlength + '"' : '') +
      (options.required ? ' aria-required="true"' : '') +
      ' aria-describedby="' + id + '-error"' +
      (options.autocomplete ? ' autocomplete="' + options.autocomplete + '"' : '') +
      (options.enterkeyhint ? ' enterkeyhint="' + options.enterkeyhint + '"' : '');

    var control;
    if (options.textarea) {
      control = '<textarea ' + attrs + ' rows="' + (options.rows || 3) + '">' + esc(value) + '</textarea>';
    } else {
      control = '<input ' + attrs + ' type="' + (options.type || 'text') + '" value="' + esc(value) + '">';
    }

    var labelRow = '<div class="field-label-row">' +
      '<label class="field-label" for="' + id + '">' + esc(options.label) + (options.required ? '<span class="req" aria-hidden="true">*</span>' : '') + '</label>' +
      (options.optional ? '<span class="optional">选填</span>' : '') +
      (options.counterMax ? '<span class="char-count" data-count-for="' + key + '">' + value.length + ' / ' + options.counterMax + '</span>' : '') +
    '</div>';

    return '<div class="field" data-field-wrap="' + key + '">' +
      labelRow + control +
      (options.hint ? '<p class="field-hint">' + esc(options.hint) + '</p>' : '') +
      '<p class="field-error" id="' + id + '-error" data-error-for="' + key + '" role="alert"></p>' +
    '</div>';
  }

  function currentErrorStore() {
    if (currentRoute.name === 'todo-new' || currentRoute.name === 'todo-edit') return ui.todoErrors;
    return currentRoute.name === 'activity-new' || currentRoute.name === 'activity-edit' ? ui.activityErrors : ui.contactErrors;
  }

  function applyFormErrors(form, errors) {
    var firstInvalid = null;
    Array.prototype.slice.call(form.querySelectorAll('[data-field-wrap]')).forEach(function (wrap) {
      var key = wrap.getAttribute('data-field-wrap');
      var error = errors[key] || '';
      var input = wrap.querySelector('input, textarea');
      var errorEl = wrap.querySelector('[data-error-for="' + key + '"]');
      wrap.classList.toggle('has-error', Boolean(error));
      if (errorEl) {
        errorEl.innerHTML = error ? icon('alert') + '<span>' + esc(error) + '</span>' : '';
      }
      if (input) {
        if (error) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
        if (error && !firstInvalid) firstInvalid = input;
      }
    });
    if (firstInvalid) {
      try { firstInvalid.focus({ preventScroll: true }); } catch (err) { firstInvalid.focus(); }
      try { firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { /* 忽略 */ }
    }
  }

  function clearFieldError(form, key) {
    var errorStore = currentErrorStore();
    if (errorStore[key]) {
      delete errorStore[key];
      var wrap = form.querySelector('[data-field-wrap="' + key + '"]');
      if (!wrap) return;
      wrap.classList.remove('has-error');
      var input = wrap.querySelector('input, textarea');
      var errorEl = wrap.querySelector('[data-error-for="' + key + '"]');
      if (input) input.removeAttribute('aria-invalid');
      if (errorEl) errorEl.innerHTML = '';
    }
  }

  function updateCounter(form, field, value, max) {
    var counter = form.querySelector('[data-count-for="' + field + '"]');
    if (counter) counter.textContent = String(value || '').length + ' / ' + max;
  }

  // ---------- 联系人表单 ----------

  function validateContact(values) {
    var errors = {};
    var name = Tags.normalizeDisplay(values.name);
    if (!name) errors.name = '请填写联系人姓名。';
    else if (name.length > 30) errors.name = '姓名不能超过 30 个字。';
    if (String(values.company || '').trim().length > 40) errors.company = '公司名称不能超过 40 个字。';
    if (String(values.title || '').trim().length > 30) errors.title = '职位不能超过 30 个字。';
    if (String(values.contact || '').trim().length > 60) errors.contact = '联系方式不能超过 60 个字。';
    if (String(values.notes || '').trim().length > 300) errors.notes = '备注不能超过 300 个字。';
    return errors;
  }

  function genderSegmentedHtml(value) {
    var current = Tags.normalizeGender(value);
    var options = [
      { value: '', label: '不设置' },
      { value: '男', label: '男' },
      { value: '女', label: '女' }
    ];
    return '<div class="field field--gender">' +
      '<div class="field-label-row"><span class="field-label" id="contact-gender-label">性别</span><span class="optional">选填</span></div>' +
      '<div class="segmented" id="contact-gender" role="radiogroup" aria-labelledby="contact-gender-label">' +
        options.map(function (option) {
          var checked = current === option.value;
          return '<button type="button" class="segmented-btn' + (checked ? ' is-active' : '') + '" role="radio" aria-checked="' + (checked ? 'true' : 'false') + '" data-action="set-gender" data-value="' + esc(option.value) + '">' + esc(option.label) + '</button>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  function renderContactForm() {
    var draft = ui.contactDraft;
    if (!draft) {
      return renderNotFound({
        topTitle: '联系人不存在',
        eyebrow: '无法编辑',
        icon: 'user',
        title: '找不到要编辑的联系人',
        message: '这位联系人可能已被删除，或链接有误。可以返回首页重新选择。',
        backHref: '#/home',
        backLabel: '返回首页',
        primary: { label: '返回首页', href: '#/home' },
        secondary: { label: '查看活动', href: '#/activities' }
      });
    }
    var isEdit = draft.mode === 'edit';
    var cancelHref = isEdit ? '#/contacts/' + encodeURIComponent(draft.id) : '#/home';

    return '<div class="view view--form" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: cancelHref, backLabel: isEdit ? '返回联系人详情' : '返回首页', title: isEdit ? '编辑联系人' : '新建联系人' }) +
      '<form id="contact-form" class="form" novalidate>' +
        '<header class="form-intro">' +
          '<p class="eyebrow">' + (isEdit ? '更新资料' : '新的联系人') + '</p>' +
          '<h1 class="form-title">' + (isEdit ? '编辑联系人资料' : '记下这位重要的人') + '</h1>' +
          '<p class="form-sub">姓名必填，其余信息按需要补充。标签可以现在添加，也可以保存后再慢慢整理。</p>' +
        '</header>' +
        '<section class="form-card" aria-label="基本信息">' +
          formFieldHtml({ prefix: 'contact', key: 'name', label: '姓名', required: true, value: draft.name, placeholder: '例如：林晓', maxlength: 30, autocomplete: 'off', enterkeyhint: 'next' }) +
          genderSegmentedHtml(draft.gender) +
          '<div class="field-grid">' +
            formFieldHtml({ prefix: 'contact', key: 'company', label: '公司', optional: true, value: draft.company, placeholder: '例如：星图科技', maxlength: 40, autocomplete: 'organization' }) +
            formFieldHtml({ prefix: 'contact', key: 'title', label: '职位', optional: true, value: draft.title, placeholder: '例如：产品经理', maxlength: 30, autocomplete: 'organization-title' }) +
          '</div>' +
          formFieldHtml({ prefix: 'contact', key: 'contact', label: '联系方式', optional: true, value: draft.contact, placeholder: '手机、微信或邮箱', maxlength: 60, autocomplete: 'off', hint: '仅保存在当前设备，不会上传到外部服务。' }) +
          formFieldHtml({ prefix: 'contact', key: 'notes', label: '备注', optional: true, value: draft.notes, placeholder: '例如：怎么认识的、对方关心什么、相处时值得记住的小事…', maxlength: 300, textarea: true, rows: 4, counterMax: 300 }) +
        '</section>' +
        '<section class="form-section" aria-labelledby="form-tags-title">' +
          '<div class="form-section-head">' +
            '<h2 class="form-section-title" id="form-tags-title">正负标签</h2>' +
            '<p class="form-section-desc">正向记录擅长与偏好，负向记录限制与需要留意的事。输入任意文字会即时推荐已有标签，没有匹配时可以创建新标签。</p>' +
          '</div>' +
          '<div id="form-tags" data-tag-context="form">' + buildTagPanelsHtml(draft, 'form') + '</div>' +
        '</section>' +
        '<div class="form-actions">' +
          '<a class="btn btn-secondary" href="' + cancelHref + '">取消</a>' +
          '<button type="submit" class="btn btn-primary">' + (isEdit ? '保存修改' : '保存联系人') + '</button>' +
        '</div>' +
      '</form>' +
    '</div>';
  }

  function submitContactForm(event) {
    event.preventDefault();
    var form = event.target;
    var draft = ui.contactDraft;
    if (!draft) return;
    var fd = new FormData(form);
    var values = {
      name: String(fd.get('name') || ''),
      company: String(fd.get('company') || ''),
      title: String(fd.get('title') || ''),
      contact: String(fd.get('contact') || ''),
      notes: String(fd.get('notes') || '')
    };
    var errors = validateContact(values);
    ui.contactErrors = errors;
    applyFormErrors(form, errors);
    if (Object.keys(errors).length) {
      UI.toast('请先修正表单中标出的问题。', 'error');
      return;
    }

    var saved = Store.saveContact({
      id: draft.id,
      name: Tags.normalizeDisplay(values.name),
      company: Tags.normalizeDisplay(values.company),
      title: Tags.normalizeDisplay(values.title),
      gender: draft.gender || '',
      contact: values.contact.trim(),
      notes: values.notes.trim(),
      positiveTags: draft.positiveTags,
      negativeTags: draft.negativeTags
    });
    if (!saved.ok) {
      UI.toast(saved.error || '保存失败，请重试。', 'error');
      return;
    }
    refreshStoreInfo();
    syncNativeAnniversaries();
    var wasEdit = draft.mode === 'edit';
    navigate('/contacts/' + encodeURIComponent(saved.contact.id), { replace: true });
    if (saved.persisted) {
      UI.toast(wasEdit ? '联系人修改已保存' : '已保存联系人「' + saved.contact.name + '」', 'success');
    } else {
      UI.toast('联系人已写入当前页面，但未能保存到本地存储，刷新后可能丢失。', 'error');
    }
  }

  // ---------- 纪念日日历 ----------

  var WEEKDAY_CHARS = '日一二三四五六';

  function calendarDateInfo(stamp) {
    var parsed = Anniversaries.parseDate(stamp);
    if (!parsed) return null;
    var date = new Date(parsed.year, parsed.month - 1, parsed.day);
    return { parsed: parsed, date: date, weekday: '周' + WEEKDAY_CHARS.charAt(date.getDay()) };
  }

  function calendarEntryLinkHtml(entry) {
    var contact = entry.contact;
    var anniversary = entry.anniversary;
    return '<li><a class="calendar-entry-link" href="#/contacts/' + encodeURIComponent(contact.id) + '">' +
      UI.avatar(contact.name, contact.id, 'avatar--sm') +
      '<span class="calendar-entry-main"><strong>' + esc(contact.name) + genderBadgeHtml(contact, true) + '</strong>' +
      '<span>' + esc(anniversary.title) + ' · 每年 ' + esc(Anniversaries.formatMonthDay(anniversary.date)) + '</span></span>' +
      '<span class="calendar-entry-arrow" aria-hidden="true">' + icon('chevronRight') + '</span>' +
    '</a></li>';
  }

  function calendarTodayHtml(contacts) {
    var now = new Date();
    var entries = Anniversaries.todayEntries(contacts, now);
    return '<section class="calendar-today' + (entries.length ? ' has-reminders' : '') + '" aria-label="今日纪念日提醒">' +
      '<div class="calendar-today-head">' +
        '<span class="calendar-today-icon" aria-hidden="true">' + icon('gift') + '</span>' +
        '<div><p class="eyebrow">今天 · ' + (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + '周' + WEEKDAY_CHARS.charAt(now.getDay()) + '</p>' +
        '<h2>' + (entries.length ? '今天有 ' + entries.length + ' 个纪念日' : '今天没有纪念日') + '</h2></div>' +
      '</div>' +
      (entries.length
        ? '<ul class="calendar-entry-list">' + entries.map(calendarEntryLinkHtml).join('') + '</ul>'
        : '<p class="calendar-today-empty">这一天没有需要提醒的纪念日。可以在联系人详情里添加生日或重要日子。</p>') +
    '</section>';
  }

  function calendarCellClass(cell, cal, todayStamp) {
    var parsed = Anniversaries.parseDate(Anniversaries.dateStamp(cell));
    var classes = ['calendar-cell'];
    if (parsed.month !== cal.month) classes.push('is-outside');
    if (Anniversaries.dateStamp(cell) === todayStamp) classes.push('is-today');
    if (Anniversaries.dateStamp(cell) === cal.selectedDate) classes.push('is-selected');
    return { cls: classes.join(' '), parsed: parsed };
  }

  function renderCalendar(route) {
    var contacts = Store.getState().contacts;
    var cal = ui.calendar;
    var now = new Date();
    var todayStamp = Anniversaries.todayStamp(now);

    var first = new Date(cal.year, cal.month - 1, 1);
    var offset = (first.getDay() + 6) % 7;
    var gridStart = new Date(cal.year, cal.month - 1, 1 - offset);
    var monthEntryCount = 0;
    for (var day = 1; day <= Anniversaries.daysInMonth(cal.year, cal.month); day += 1) {
      monthEntryCount += Anniversaries.entriesOnDate(contacts, cal.year, cal.month, day).length;
    }

    var cellsHtml = '';
    for (var i = 0; i < 42; i += 1) {
      var cell = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      var info = calendarCellClass(cell, cal, todayStamp);
      var cellEntries = Anniversaries.entriesOnDate(contacts, info.parsed.year, info.parsed.month, info.parsed.day);
      var cellStamp = Anniversaries.dateStamp(cell);
      var isSelected = cellStamp === cal.selectedDate;
      var isToday = cellStamp === todayStamp;
      var dots = '';
      for (var d = 0; d < Math.min(cellEntries.length, 3); d += 1) dots += '<span class="calendar-dot"></span>';
      var cellLabel = info.parsed.month + '月' + info.parsed.day + '日' + (isToday ? '，今天' : '') + (cellEntries.length ? '，' + cellEntries.length + ' 个纪念日' : '，没有纪念日');
      cellsHtml += '<button type="button" class="' + info.cls + (cellEntries.length ? ' has-anniversary' : '') + '" data-action="calendar-select-day" data-date="' + cellStamp + '" aria-pressed="' + (isSelected ? 'true' : 'false') + '" aria-label="' + esc(cellLabel) + '">' +
        '<span class="calendar-day-num">' + info.parsed.day + '</span>' +
        '<span class="calendar-dots" aria-hidden="true">' + dots + '</span>' +
      '</button>';
    }

    var selectedInfo = calendarDateInfo(cal.selectedDate);
    var selectedEntries = Anniversaries.entriesOnDate(contacts, selectedInfo.parsed.year, selectedInfo.parsed.month, selectedInfo.parsed.day);
    var selectedIsToday = cal.selectedDate === todayStamp;
    var selectedDateText = (selectedInfo.parsed.year !== now.getFullYear() ? selectedInfo.parsed.year + '年' : '') +
      selectedInfo.parsed.month + '月' + selectedInfo.parsed.day + '日';

    var upcoming = Anniversaries.upcoming(contacts).slice(0, 8);
    var upcomingHtml;
    if (!upcoming.length) {
      upcomingHtml = '<div class="calendar-empty">' +
        '<span class="calendar-empty-icon" aria-hidden="true">' + icon('gift') + '</span>' +
        '<h3>还没有记录纪念日</h3>' +
        '<p>打开任意联系人的详情页，在「纪念日」里添加生日或值得记住的日子。</p>' +
        '<a class="btn btn-soft btn-sm" href="#/home">' + icon('users') + '<span>去联系人列表</span></a>' +
      '</div>';
    } else {
      upcomingHtml = '<div class="calendar-upcoming-list">' + upcoming.map(function (entry) {
        return '<a class="calendar-upcoming-item' + (entry.isToday ? ' is-today' : '') + '" href="#/contacts/' + encodeURIComponent(entry.contact.id) + '">' +
          '<span class="calendar-upcoming-date" aria-hidden="true"><span>' + entry.next.month + '月</span><strong>' + String(entry.next.day).padStart(2, '0') + '</strong></span>' +
          '<span class="calendar-upcoming-main"><strong>' + esc(entry.contact.name) + ' · ' + esc(entry.anniversary.title) + '</strong>' +
          '<span>' + entry.next.year + '年' + entry.next.month + '月' + entry.next.day + '日 · ' + Anniversaries.countdownLabel(entry.days) + '</span></span>' +
          '<span class="calendar-upcoming-arrow" aria-hidden="true">' + icon('chevronRight') + '</span>' +
        '</a>';
      }).join('') + '</div>';
    }

    var isCurrentMonth = cal.year === now.getFullYear() && cal.month === now.getMonth() + 1;
    var dayPanelHtml = '<div class="calendar-day-head">' +
        '<div><p class="eyebrow">' + (selectedIsToday ? '今天' : '已选日期') + '</p>' +
        '<h2>' + selectedDateText + ' <span>' + selectedInfo.weekday + '</span></h2></div>' +
        (selectedEntries.length ? '<span class="calendar-count-pill">' + selectedEntries.length + ' 个纪念日</span>' : '') +
      '</div>' +
      (selectedEntries.length
        ? '<ul class="calendar-entry-list">' + selectedEntries.map(calendarEntryLinkHtml).join('') + '</ul>'
        : '<p class="calendar-day-empty">这一天没有纪念日。可以点日历里有标记的日期查看，或到联系人详情里添加新的纪念日。</p>');

    return '<div class="view view--calendar" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: '#/home', backLabel: '返回首页', title: '纪念日日历' }) +
      '<section class="calendar-intro" aria-labelledby="calendar-title">' +
        '<p class="eyebrow">重要日子</p>' +
        '<h1 class="display-title" id="calendar-title">记得每一个<br>值得问候的日子。</h1>' +
        '<p class="page-sub">把生日、认识纪念日写进联系人档案；到那一天，首页和日历都会提醒你。</p>' +
      '</section>' +
      calendarTodayHtml(contacts) +
      '<div id="native-reminder-slot">' + nativeReminderCardHtml() + '</div>' +
      '<section class="calendar-card" aria-label="纪念日日历">' +
        '<div class="calendar-head">' +
          '<button type="button" class="calendar-nav" data-action="calendar-prev" aria-label="上个月">' + icon('chevronLeft') + '</button>' +
          '<div class="calendar-month-label"><strong>' + Anniversaries.formatYearMonth(cal.year, cal.month) + '</strong><span>' + (monthEntryCount ? '本月 ' + monthEntryCount + ' 个纪念日' : '本月暂无纪念日') + '</span></div>' +
          '<button type="button" class="calendar-nav" data-action="calendar-next" aria-label="下个月">' + icon('chevronRight') + '</button>' +
        '</div>' +
        '<div class="calendar-weekdays" aria-hidden="true">' + ['一', '二', '三', '四', '五', '六', '日'].map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
        '<div class="calendar-grid" role="group" aria-label="' + cal.year + '年' + cal.month + '月">' + cellsHtml + '</div>' +
        '<div class="calendar-foot">' +
          '<span class="calendar-legend"><span class="calendar-legend-dot" aria-hidden="true"></span>有纪念日</span>' +
          (!isCurrentMonth ? '<button type="button" class="text-btn calendar-today-btn" data-action="calendar-today">回到今天</button>' : '<span class="calendar-legend-today"><span class="calendar-legend-ring" aria-hidden="true"></span>今天 · ' + (now.getMonth() + 1) + '月' + now.getDate() + '日</span>') +
        '</div>' +
      '</section>' +
      '<section class="calendar-day-panel" id="calendar-day-panel" aria-live="polite">' + dayPanelHtml + '</section>' +
      '<section class="calendar-upcoming" aria-labelledby="calendar-upcoming-title">' +
        '<div class="section-heading">' +
          '<div><p class="eyebrow">接下来</p><h2 class="section-title" id="calendar-upcoming-title">即将到来的纪念日</h2></div>' +
          '<p class="section-note">按距离今天的天数排序</p>' +
        '</div>' +
        upcomingHtml +
      '</section>' +
      '<footer class="page-footer"><a href="about.html">项目说明与判定规则</a><span>纪念日只保存在本机</span></footer>' +
    '</div>' + bottomNav(route);
  }

  function rerenderCalendar() {
    if (currentRoute.name !== 'calendar' || !ui.calendar) return;
    var scrollY = window.scrollY || window.pageYOffset || 0;
    refreshStoreInfo();
    appRoot.innerHTML = renderCalendar(currentRoute);
    try { window.scrollTo(0, scrollY); } catch (err) { /* 忽略 */ }
  }

  function calendarShiftMonth(delta) {
    if (!ui.calendar || currentRoute.name !== 'calendar') return;
    var year = ui.calendar.year;
    var month = ui.calendar.month + delta;
    if (month < 1) { month = 12; year -= 1; }
    else if (month > 12) { month = 1; year += 1; }
    if (year < Anniversaries.MIN_YEAR) { year = Anniversaries.MIN_YEAR; month = 1; }
    if (year > Anniversaries.MAX_YEAR) { year = Anniversaries.MAX_YEAR; month = 12; }
    ui.calendar.year = year;
    ui.calendar.month = month;
    var now = new Date();
    ui.calendar.selectedDate = (year === now.getFullYear() && month === now.getMonth() + 1)
      ? Anniversaries.todayStamp(now)
      : year + '-' + String(month).padStart(2, '0') + '-01';
    rerenderCalendar();
  }

  function calendarSelectDay(stamp) {
    if (!ui.calendar || currentRoute.name !== 'calendar') return;
    var parsed = Anniversaries.parseDate(stamp);
    if (!parsed) return;
    ui.calendar.selectedDate = parsed.stamp;
    ui.calendar.year = parsed.year;
    ui.calendar.month = parsed.month;
    rerenderCalendar();
    var panel = document.getElementById('calendar-day-panel');
    if (panel) {
      try { panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err) { /* 忽略 */ }
    }
  }

  function calendarGoToday() {
    if (!ui.calendar || currentRoute.name !== 'calendar') return;
    var now = new Date();
    ui.calendar.year = now.getFullYear();
    ui.calendar.month = now.getMonth() + 1;
    ui.calendar.selectedDate = Anniversaries.todayStamp(now);
    rerenderCalendar();
  }

  // ---------- 随机翻牌 ----------

  function getRandomTagOptions() {
    var contacts = Store.getState().contacts;
    return filterOptionsFromTags(Tags.collectTags(contacts));
  }

  function randomSelection() {
    if (!ui.random) return null;
    var options = getRandomTagOptions();
    var selected = options.find(function (option) {
      return option.key === ui.random.selectedKey && option.polarity === ui.random.selectedPolarity;
    }) || null;
    if (!selected && options.length) {
      selected = options[0];
      ui.random.selectedKey = selected.key;
      ui.random.selectedLabel = selected.label;
      ui.random.selectedPolarity = selected.polarity;
    }
    if (!selected) {
      ui.random.selectedKey = '';
      ui.random.selectedLabel = '';
      ui.random.selectedPolarity = '';
    }
    return selected;
  }

  function randomCandidates(option) {
    if (!option) return [];
    var field = option.polarity === 'neg' ? 'negativeTags' : 'positiveTags';
    return Store.getState().contacts.filter(function (contact) {
      return (contact[field] || []).some(function (tag) {
        return Tags.tagKey(tag) === option.key;
      });
    });
  }

  function randomIndex(count) {
    if (count <= 1) return 0;
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      var values = new Uint32Array(1);
      window.crypto.getRandomValues(values);
      return values[0] % count;
    }
    return Math.floor(Math.random() * count);
  }

  function pickRandomCandidate(candidates, pickKey) {
    var lastId = ui.random.lastPicks[pickKey] || '';
    var pool = candidates;
    if (candidates.length > 1) {
      var filtered = candidates.filter(function (contact) { return contact.id !== lastId; });
      if (filtered.length) pool = filtered;
    }
    var chosen = pool[randomIndex(pool.length)];
    ui.random.lastPicks[pickKey] = chosen.id;
    return chosen;
  }

  function randomResultHtml(contact, option) {
    var role = [contact.title, contact.company].filter(Boolean).join(' · ') || '还未填写公司与职位';
    var note = contact.notes || '';
    if (note.length > 54) note = note.slice(0, 54) + '…';
    return '<div class="random-result">' +
      '<span class="random-result-kicker">' + icon('sparkles') + '<span>翻到了</span></span>' +
      UI.avatar(contact.name, contact.id, 'avatar--xl') +
      '<div class="random-result-name"><h2>' + esc(contact.name) + '</h2>' + genderBadgeHtml(contact, true) + demoBadge(contact) + '</div>' +
      '<p class="random-result-role">' + esc(role) + '</p>' +
      '<div class="random-result-tag"><span class="tag-chip tag-chip--' + option.polarity + ' tag-chip--static tag-chip--sm"><span class="tag-sign" aria-hidden="true">' + polaritySign(option.polarity) + '</span><span>' + esc(option.label) + '</span></span></div>' +
      (note ? '<p class="random-result-note">' + esc(note) + '</p>' : '') +
      '<div class="random-result-actions">' +
        '<a class="btn btn-primary btn-sm" tabindex="-1" href="#/contacts/' + encodeURIComponent(contact.id) + '">查看完整资料' + icon('arrowRight') + '</a>' +
        '<button type="button" class="btn btn-secondary btn-sm" tabindex="-1" data-action="draw-random">再翻一张</button>' +
      '</div>' +
    '</div>';
  }

  function randomBackInnerHtml(option, candidateCount) {
    return '<span class="random-back-pattern" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="random-back-kicker">' + icon('shuffle') + '<span>随机翻牌</span></span>' +
      '<span class="random-back-mark" aria-hidden="true">' +
        '<svg viewBox="0 0 64 64" fill="none"><circle cx="26" cy="32" r="12.5" stroke="currentColor" stroke-width="3.2"/><circle cx="38" cy="32" r="12.5" stroke="currentColor" stroke-width="3.2" opacity=".6"/><circle cx="32" cy="32" r="3.2" fill="currentColor"/></svg>' +
      '</span>' +
      '<strong class="random-back-title">' + (option ? '轻触卡片，翻开一位' : '先在上方选一个标签') + '</strong>' +
      '<span class="random-back-sub">' + (option ? polaritySign(option.polarity) + ' ' + esc(option.label) + ' · ' + candidateCount + ' 位联系人' : '选定标签后即可翻牌') + '</span>' +
      '<span class="random-back-tip">点击任意位置翻牌</span>';
  }

  function flipStageHtml(result, option, candidateCount) {
    return '<div class="flip-stage" id="flip-stage">' +
      '<div class="flip-card" id="flip-card">' +
        '<div class="flip-inner">' +
          '<div class="flip-face flip-back">' +
            '<button type="button" class="flip-cover" data-action="draw-random" aria-label="' + (option ? '翻牌，从标签 ' + esc(option.label) + ' 中随机选一位联系人' : '翻牌') + '">' +
              randomBackInnerHtml(option, candidateCount) +
            '</button>' +
          '</div>' +
          '<div class="flip-face flip-front">' +
            '<div class="flip-front-inner">' + (result && option ? randomResultHtml(result, option) : '') + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="flip-deck-shadow" aria-hidden="true"></div>' +
    '</div>';
  }

  function randomAppBodyHtml() {
    var options = getRandomTagOptions();
    if (!options.length) {
      return emptyStateHtml({
        icon: 'shuffle',
        title: '还没有可以翻牌的标签',
        text: '随机翻牌需要先有标签。回到首页给联系人添加正向或负向标签后，再回来选一个标签翻牌。',
        actions: '<a class="btn btn-primary" href="#/home">' + icon('users') + '<span>回到首页添加标签</span></a>'
      });
    }
    var selected = randomSelection();
    var candidates = randomCandidates(selected);

    var chips = options.map(function (option) {
      var active = selected && option.key === selected.key && option.polarity === selected.polarity;
      return '<button type="button" class="random-tag-chip random-tag-chip--' + option.polarity + (active ? ' is-active' : '') + '"' +
        ' data-action="select-random-tag" data-key="' + esc(option.key) + '" data-label="' + esc(option.label) + '" data-polarity="' + option.polarity + '"' +
        ' aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="tag-sign" aria-hidden="true">' + polaritySign(option.polarity) + '</span>' +
        '<span>' + esc(option.label) + '</span>' +
        '<span class="random-tag-count">' + option.count + '</span>' +
      '</button>';
    }).join('');

    return '<section class="random-picker" aria-labelledby="random-tags-title">' +
        '<div class="random-picker-head">' +
          '<h2 id="random-tags-title">选一个标签</h2>' +
          '<span class="random-picked">已选：<strong>' + polaritySign(selected.polarity) + ' ' + esc(selected.label) + '</strong> · ' + candidates.length + ' 位</span>' +
        '</div>' +
        '<div class="random-tag-list" role="group" aria-label="选择要翻牌的标签">' + chips + '</div>' +
      '</section>' +
      '<section class="random-stage-section" aria-label="翻牌区">' +
        flipStageHtml(null, selected, candidates.length) +
        '<p class="random-hint">' + (candidates.length > 1
          ? '每次从拥有该标签的联系人中随机抽取；同一个标签下不会连续抽到同一个人。'
          : '这个标签下目前只有 1 位联系人，结果没有悬念，也可以翻开看看。') + '</p>' +
        '<button type="button" class="btn btn-primary btn-block random-action" id="random-action" data-action="draw-random">' + icon('shuffle') + '<span id="random-action-label">翻一张</span></button>' +
        '<p class="random-live sr-only" id="random-live" role="status" aria-live="polite"></p>' +
      '</section>';
  }

  function renderRandom(route) {
    return '<div class="view view--random" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: '#/home', backLabel: '返回首页', title: '随机翻牌' }) +
      '<section class="random-intro" aria-labelledby="random-title">' +
        '<p class="eyebrow">不知道找谁聊聊？</p>' +
        '<h1 class="display-title" id="random-title">把选择，<br>交给一点随机。</h1>' +
        '<p class="page-sub">先选一个标签，再翻开属于你的那张牌。翻到谁，就去找谁聊两句。</p>' +
      '</section>' +
      '<div id="random-app">' + randomAppBodyHtml() + '</div>' +
      '<footer class="page-footer"><a href="about.html">项目说明与判定规则</a><span>随机结果仅供破冰参考</span></footer>' +
    '</div>' + bottomNav(route);
  }

  function refreshRandomApp() {
    if (currentRoute.name !== 'random' || !ui.random) return;
    var container = document.getElementById('random-app');
    if (container) container.innerHTML = randomAppBodyHtml();
  }

  function selectRandomTag(key, label, polarity) {
    if (!ui.random || currentRoute.name !== 'random' || ui.random.busy) return;
    if (ui.random.selectedKey === key && ui.random.selectedPolarity === polarity) return;
    ui.random.token += 1;
    ui.random.selectedKey = key;
    ui.random.selectedLabel = label;
    ui.random.selectedPolarity = polarity;
    ui.random.result = null;
    refreshRandomApp();
    var active = document.querySelector('.random-tag-chip.is-active');
    if (active) {
      try { active.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
      try { active.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (err) { /* 忽略 */ }
    }
  }

  function setRandomFaceInteractivity(card, flipped) {
    if (!card) return;
    var cover = card.querySelector('.flip-cover');
    var frontControls = card.querySelectorAll('.flip-front a, .flip-front button');
    if (flipped) {
      if (cover) cover.tabIndex = -1;
      Array.prototype.forEach.call(frontControls, function (el) { el.removeAttribute('tabindex'); });
    } else {
      if (cover) cover.removeAttribute('tabindex');
      Array.prototype.forEach.call(frontControls, function (el) { el.setAttribute('tabindex', '-1'); });
    }
  }

  function setRandomActionBusy(busy, label) {
    var button = document.getElementById('random-action');
    var text = document.getElementById('random-action-label');
    if (button) button.disabled = busy;
    if (text) text.textContent = label;
  }

  function drawRandomContact() {
    if (!ui.random || currentRoute.name !== 'random' || ui.random.busy) return;
    var option = randomSelection();
    if (!option) return;
    var candidates = randomCandidates(option);
    if (!candidates.length) {
      UI.toast('这个标签下暂时没有联系人。', 'error');
      return;
    }

    var token = ui.random.token;
    ui.random.busy = true;
    setRandomActionBusy(true, '翻牌中…');

    var oldCard = document.getElementById('flip-card');
    var wasFlipped = Boolean(oldCard && oldCard.classList.contains('is-flipped'));
    if (wasFlipped) {
      oldCard.classList.remove('is-flipped');
      setRandomFaceInteractivity(oldCard, false);
    }
    var backDelay = wasFlipped ? 360 : 0;

    window.setTimeout(function () {
      if (!ui.random || ui.random.token !== token || currentRoute.name !== 'random') return;
      var stage = document.getElementById('flip-stage');
      if (!stage) return;
      var optionNow = randomSelection();
      if (!optionNow) { ui.random.busy = false; return; }
      var pick = pickRandomCandidate(candidates, optionNow.key + '|' + optionNow.polarity);
      ui.random.result = pick;
      stage.innerHTML = flipStageHtml(pick, optionNow, candidates.length);
      var card = document.getElementById('flip-card');
      if (!card) return;
      card.classList.add('is-shuffling');

      window.setTimeout(function () {
        if (!ui.random || ui.random.token !== token || currentRoute.name !== 'random') return;
        var liveCard = document.getElementById('flip-card');
        if (!liveCard) return;
        liveCard.classList.remove('is-shuffling');
        void liveCard.offsetWidth;
        liveCard.classList.add('is-flipped');
        setRandomFaceInteractivity(liveCard, true);

        window.setTimeout(function () {
          if (!ui.random || ui.random.token !== token || currentRoute.name !== 'random') return;
          ui.random.busy = false;
          setRandomActionBusy(false, '再翻一张');
          var live = document.getElementById('random-live');
          if (live) live.textContent = '翻到了 ' + pick.name + '，拥有标签 ' + optionNow.label;
        }, 720);
      }, 320);
    }, backDelay);
  }

  function rerenderListAfterDelete(savedScrollY) {
    refreshStoreInfo();
    renderRoute();
    if (typeof savedScrollY === 'number') {
      try { window.scrollTo(0, savedScrollY); } catch (err) { /* 忽略 */ }
    }
  }

  function handleAddAnniversary(event) {
    event.preventDefault();
    if (currentRoute.name !== 'contact-detail') return;
    var form = event.target;
    var contactId = form.getAttribute('data-contact-id') || currentRoute.id;
    var titleInput = document.getElementById('anniversary-title');
    var dateInput = document.getElementById('anniversary-date');
    var errorEl = document.getElementById('anniversary-error');
    var title = titleInput ? titleInput.value : '';
    var date = dateInput ? dateInput.value : '';
    if (errorEl) errorEl.textContent = '';
    var result = Store.addAnniversary(contactId, { title: title, date: date });
    if (!result.ok) {
      if (errorEl) errorEl.innerHTML = icon('alert') + '<span>' + esc(result.error || '添加失败，请检查输入。') + '</span>';
      if (!title.trim() && titleInput) {
        try { titleInput.focus(); } catch (err) { /* 忽略 */ }
      } else if (!date && dateInput) {
        try { dateInput.focus(); } catch (err) { /* 忽略 */ }
      }
      return;
    }
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    rerenderListAfterDelete(savedScrollY);
    syncNativeAnniversaries();
    if (result.persisted) UI.toast('已添加纪念日「' + result.anniversary.title + '」，到那天会提醒你', 'success');
    else UI.toast('纪念日已添加，但未能保存到本地存储，刷新后可能丢失。', 'error');
  }

  function handleRemoveAnniversary(anniversaryId) {
    if (currentRoute.name !== 'contact-detail') return;
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    var contact = Store.findContact(currentRoute.id);
    if (!contact) return;
    var target = (contact.anniversaries || []).find(function (item) { return item.id === anniversaryId; });
    var result = Store.removeAnniversary(currentRoute.id, anniversaryId);
    if (!result.ok) {
      UI.toast(result.error || '移除失败，请重试。', 'error');
      return;
    }
    rerenderListAfterDelete(savedScrollY);
    syncNativeAnniversaries();
    if (result.persisted) UI.toast('已移除纪念日「' + (target ? target.title : '') + '」', 'success');
    else UI.toast('纪念日已移除，但未能保存到本地存储，刷新后可能恢复。', 'error');
  }

  function handleSaveMenstrual(event) {
    event.preventDefault();
    if (currentRoute.name !== 'contact-detail') return;
    var form = event.target;
    var contactId = form.getAttribute('data-contact-id') || currentRoute.id;
    var errorEl = document.getElementById('menstrual-error');
    var startInput = document.getElementById('menstrual-start');
    var cycleInput = document.getElementById('menstrual-cycle');
    var periodInput = document.getElementById('menstrual-period');
    var remindInput = document.getElementById('menstrual-remind');
    if (errorEl) errorEl.textContent = '';
    var result = Store.saveMenstrual(contactId, {
      lastStart: startInput ? startInput.value : '',
      cycleLength: cycleInput ? cycleInput.value : '',
      periodLength: periodInput ? periodInput.value : '',
      remindDays: remindInput ? remindInput.value : ''
    });
    if (!result.ok) {
      if (errorEl) errorEl.innerHTML = icon('alert') + '<span>' + esc(result.error || '保存失败，请检查输入。') + '</span>';
      if (startInput && !startInput.value) {
        try { startInput.focus(); } catch (err) { /* 忽略 */ }
      }
      return;
    }
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    ui.menstrualOpen = true;
    ui.menstrualOpenId = currentRoute.id;
    rerenderListAfterDelete(savedScrollY);
    syncNativeAnniversaries();
    if (result.persisted) UI.toast('生理期日历已保存，会按设置提前提醒你', 'success');
    else UI.toast('生理期日历已保存，但未能写入本地存储，刷新后可能丢失。', 'error');
  }

  function handleClearMenstrual() {
    if (currentRoute.name !== 'contact-detail') return;
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    var result = Store.clearMenstrual(currentRoute.id);
    if (!result.ok) {
      UI.toast(result.error || '清除失败，请重试。', 'error');
      return;
    }
    ui.menstrualOpen = true;
    ui.menstrualOpenId = currentRoute.id;
    rerenderListAfterDelete(savedScrollY);
    syncNativeAnniversaries();
    if (result.persisted) UI.toast('已清除生理期日历记录', 'success');
    else UI.toast('记录已清除，但未能写入本地存储，刷新后可能恢复。', 'error');
  }

  function menstrualShiftMonth(delta) {
    if (currentRoute.name !== 'contact-detail') return;
    var contact = Store.findContact(currentRoute.id);
    if (!contact || !contact.menstrual) return;
    var now = new Date();
    var cal = menstrualCalendarMonth(Menstrual.normalize(contact.menstrual), now);
    var year = cal.year;
    var month = cal.month + delta;
    if (month < 1) { month = 12; year -= 1; }
    if (month > 12) { month = 1; year += 1; }
    if (year < Anniversaries.MIN_YEAR) { year = Anniversaries.MIN_YEAR; month = 1; }
    if (year > Anniversaries.MAX_YEAR) { year = Anniversaries.MAX_YEAR; month = 12; }
    ui.menstrualCalendar = { year: year, month: month };
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    // 不经过 renderRoute，避免 prepareRouteUi 把刚切换的月份重置掉。
    appRoot.innerHTML = renderContactDetail(currentRoute);
    try { window.scrollTo(0, savedScrollY); } catch (err) { /* 忽略 */ }
  }

  function notifyTodayAnniversaries() {
    var contacts = Store.getState().contacts;
    var entries = Anniversaries.todayEntries(contacts);
    var periodEntries = Menstrual.reminders((contacts || []).filter(function (contact) { return contact && contact.gender === '女'; }));
    var todoEntries = Todos.reminders(Store.getState().todos || []);
    var parts = [];
    if (entries.length === 1) {
      var first = entries[0];
      parts.push('今天是 ' + first.contact.name + ' 的' + first.anniversary.title + '，记得问候。');
    } else if (entries.length > 1) {
      parts.push('今天有 ' + entries.length + ' 个纪念日：' + entries.slice(0, 2).map(function (entry) { return entry.contact.name + '的' + entry.anniversary.title; }).join('、') + (entries.length > 2 ? ' 等' : '') + '。');
    }
    if (periodEntries.length === 1) {
      var periodEntry = periodEntries[0];
      parts.push(periodEntry.contact.name + '的生理期可能快到了（' + (periodEntry.daysUntilStart === 0 ? '预计今天开始' : '预计还有 ' + periodEntry.daysUntilStart + ' 天') + '），记得提前准备。');
    } else if (periodEntries.length > 1) {
      parts.push(periodEntries.length + ' 位联系人的生理期可能快到了，记得提前准备。');
    }
    if (todoEntries.length === 1) {
      var todoEntry = todoEntries[0];
      parts.push('待办「' + todoEntry.todo.title + '」' + (todoEntry.daysUntil === 0 ? '今天到期' : '还有 ' + todoEntry.daysUntil + ' 天到期') + '，记得处理。');
    } else if (todoEntries.length > 1) {
      parts.push('有 ' + todoEntries.length + ' 条待办快到期了，记得查看。');
    }
    if (!parts.length) return;
    UI.toast(parts.join(' '), 'info');
  }

  // ---------- 活动列表 ----------

  function sortActivitiesForList(activities) {
    var now = Date.now();
    var future = [];
    var undated = [];
    var past = [];
    activities.forEach(function (activity) {
      var parsed = UI.parseDateTime(activity.datetime);
      if (!parsed) {
        undated.push({ activity: activity, time: 0 });
      } else if (parsed.date.getTime() >= now) {
        future.push({ activity: activity, time: parsed.date.getTime() });
      } else {
        past.push({ activity: activity, time: parsed.date.getTime() });
      }
    });
    future.sort(function (a, b) { return a.time - b.time; });
    undated.sort(function (a, b) { return String(b.activity.createdAt).localeCompare(String(a.activity.createdAt)); });
    past.sort(function (a, b) { return b.time - a.time; });
    return future.concat(undated, past).map(function (item) { return item.activity; });
  }

  function activityCardHtml(activity, contacts) {
    var analysis = Analysis.analyzeActivity(activity, contacts);
    var contactMap = new Map(contacts.map(function (c) { return [c.id, c]; }));
    var participants = activity.participantIds.map(function (id) { return contactMap.get(id); }).filter(Boolean);
    var parsed = UI.parseDateTime(activity.datetime);
    var dateBox = parsed
      ? '<div class="date-box"><span class="date-day">' + String(parsed.day).padStart(2, '0') + '</span><span class="date-month">' + parsed.month + '月</span></div>'
      : '<div class="date-box date-box--empty">' + icon('calendar') + '<span>待定</span></div>';
    var timeText = UI.formatDateTime(activity.datetime) || '时间待定';
    var past = UI.isPast(activity.datetime);

    var statusBadge;
    if (!analysis.hasParticipants) {
      statusBadge = '<span class="status-badge status-badge--muted">尚未添加参与人</span>';
    } else if (analysis.conflicts.length) {
      statusBadge = '<span class="status-badge status-badge--warn">' + icon('alert') + '<span>可能冲突 ' + analysis.conflicts.length + ' 项</span></span>';
    } else {
      statusBadge = '<span class="status-badge status-badge--ok">' + icon('check') + '<span>未发现明确冲突</span></span>';
    }

    var stack = '';
    if (participants.length) {
      stack = '<div class="avatar-stack" aria-hidden="true">' +
        participants.slice(0, 3).map(function (p) { return UI.avatar(p.name, p.id, 'avatar--xs'); }).join('') +
        (participants.length > 3 ? '<span class="avatar avatar--xs avatar--more">+' + (participants.length - 3) + '</span>' : '') +
      '</div>';
    }

    return '<article class="activity-card" data-press-kind="activity" data-press-id="' + esc(activity.id) + '">' +
      '<div class="activity-card-top">' +
        dateBox +
        '<div class="activity-main">' +
          '<div class="activity-title-row"><a class="activity-name stretched-link" draggable="false" href="#/activities/' + encodeURIComponent(activity.id) + '">' + esc(activity.name) + '</a>' + demoBadge(activity) + (past ? '<span class="badge badge--past">已结束</span>' : '') + '</div>' +
          '<p class="activity-time">' + icon('clock') + '<span>' + esc(timeText) + '</span></p>' +
          (activity.location ? '<p class="activity-location">' + icon('mapPin') + '<span>' + esc(activity.location) + '</span></p>' : '') +
        '</div>' +
        '<span class="contact-chevron" aria-hidden="true">' + icon('chevronRight') + '</span>' +
      '</div>' +
      '<div class="activity-card-bottom">' +
        '<div class="activity-participants">' + stack + '<span>' + (participants.length ? participants.length + ' 位参与人' : '尚未添加参与人') + '</span></div>' +
        statusBadge +
      '</div>' +
    '</article>';
  }

  function renderActivities(route) {
    var state = Store.getState();
    var activities = sortActivitiesForList(state.activities);
    var demoCount = state.activities.filter(function (a) { return a.isDemo; }).length;
    var listHtml;

    if (!activities.length) {
      listHtml = emptyStateHtml({
        icon: 'calendar',
        title: '还没有活动',
        text: '创建一个活动，添加参与者，系统会根据大家的正负标签整理可以做什么、需要留意什么，以及可能存在的冲突点。',
        actions: '<a class="btn btn-primary" href="#/activities/new">' + icon('plus') + '<span>新建活动</span></a>'
      });
    } else {
      listHtml = (demoCount > 0 ? demoNoticeHtml(demoCount, '活动') : '') +
        '<div class="activity-list">' + activities.map(function (activity) { return activityCardHtml(activity, state.contacts); }).join('') + '</div>';
    }

    return '<div class="view view--activities" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      brandTopbar() +
      '<section class="page-intro" aria-labelledby="activities-title">' +
        '<div class="hero-orbit hero-orbit--left" aria-hidden="true"><span></span><span></span><span></span></div>' +
        '<p class="eyebrow">活动与安排</p>' +
        '<h1 class="display-title" id="activities-title">把合适的人，<br>放在合适的场合。</h1>' +
        '<p class="page-sub">选好参与人，提前看见大家的偏好、限制和可能需要沟通的地方。</p>' +
      '</section>' +
      '<div class="list-head list-head--activities">' +
        '<div class="list-head-text"><h2 class="list-title">我的活动</h2><p class="list-sub">' + (activities.length ? '共 ' + activities.length + ' 个活动 · 长按卡片可删除' : '还没有记录') + '</p></div>' +
        (activities.length ? '<a class="btn btn-soft btn-sm" href="#/activities/new">' + icon('plus') + '<span>新建</span></a>' : '') +
      '</div>' +
      listHtml +
      '<footer class="page-footer"><a href="about.html">项目说明与判定规则</a><span>分析仅供组织参考</span></footer>' +
    '</div>' + bottomNav(route);
  }

  // ---------- 活动表单 ----------

  function renderSelectedParticipants(draft) {
    if (!draft.participantIds.length) {
      return '<p class="selected-empty">' + icon('users') + '<span>还没有选择参与人</span></p>';
    }
    return draft.participantIds.map(function (id) {
      var c = Store.findContact(id);
      if (!c) return '';
      return '<button type="button" class="selected-person" data-action="remove-participant" data-id="' + esc(c.id) + '" aria-label="移除参与人 ' + esc(c.name) + '">' +
        UI.avatar(c.name, c.id, 'avatar--xxs') + '<span>' + esc(c.name) + '</span><span class="selected-x" aria-hidden="true">' + icon('close') + '</span></button>';
    }).join('');
  }

  function participantOptionHtml(c, draft) {
    var selected = draft.participantIds.indexOf(c.id) !== -1;
    var role = [c.title, c.company].filter(Boolean).join(' · ');
    var pos = c.positiveTags || [];
    var neg = c.negativeTags || [];
    var miniTags = '';
    pos.slice(0, 2).forEach(function (tag) {
      miniTags += '<span class="mini-tag mini-tag--pos"><span aria-hidden="true">+</span> ' + esc(tag) + '</span>';
    });
    if (pos.length > 2) miniTags += '<span class="mini-tag mini-tag--more">+' + (pos.length - 2) + '</span>';
    neg.slice(0, 1).forEach(function (tag) {
      miniTags += '<span class="mini-tag mini-tag--neg"><span aria-hidden="true">−</span> ' + esc(tag) + '</span>';
    });
    if (neg.length > 1) miniTags += '<span class="mini-tag mini-tag--more mini-tag--more-neg">+' + (neg.length - 1) + '</span>';
    if (!miniTags) miniTags = '<span class="mini-tag mini-tag--none">暂无标签</span>';

    return '<button type="button" class="participant-option' + (selected ? ' is-selected' : '') + '" role="checkbox" aria-checked="' + (selected ? 'true' : 'false') + '" data-action="toggle-participant" data-id="' + esc(c.id) + '">' +
      UI.avatar(c.name, c.id, 'avatar--sm') +
      '<span class="participant-option-main">' +
        '<span class="participant-option-name">' + esc(c.name) + (c.isDemo ? '<span class="mini-demo">示例</span>' : '') + '</span>' +
        (role ? '<span class="participant-option-role">' + esc(role) + '</span>' : '') +
        '<span class="mini-tags">' + miniTags + '</span>' +
      '</span>' +
      '<span class="checkbox' + (selected ? ' is-checked' : '') + '" aria-hidden="true">' + (selected ? icon('check') : '') + '</span>' +
    '</button>';
  }

  function renderParticipantList(state) {
    var contacts = state.contacts;
    if (!contacts.length) {
      return '<div class="inline-empty">' + icon('users') +
        '<div><strong>还没有联系人可供选择</strong><p>先创建联系人，才能把他们加入活动。</p>' +
        '<a class="btn btn-secondary btn-sm" href="#/contacts/new">去新建联系人</a></div></div>';
    }
    var query = Tags.normalizeTag(ui.participantSearch);
    var filtered = query
      ? Tags.searchContacts(contacts, { query: ui.participantSearch }).map(function (result) { return result.contact; })
      : contacts;
    if (!filtered.length) {
      return '<div class="inline-empty inline-empty--search">' + icon('search') +
        '<div><strong>没有匹配的联系人</strong><p>换个姓名、公司或标签关键词试试。</p>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-action="clear-participant-search">清空搜索</button></div></div>';
    }
    return filtered.map(function (c) { return participantOptionHtml(c, ui.activityDraft); }).join('');
  }

  function renderActivityForm() {
    var draft = ui.activityDraft;
    if (!draft) {
      return renderNotFound({
        topTitle: '活动不存在',
        eyebrow: '无法编辑',
        icon: 'calendar',
        title: '找不到要编辑的活动',
        message: '这个活动可能已被删除，或链接有误。可以返回活动列表重新选择。',
        backHref: '#/activities',
        backLabel: '返回活动列表',
        primary: { label: '返回活动列表', href: '#/activities' },
        secondary: { label: '返回首页', href: '#/home' }
      });
    }
    var isEdit = draft.mode === 'edit';
    var cancelHref = isEdit ? '#/activities/' + encodeURIComponent(draft.id) : '#/activities';
    var state = Store.getState();

    return '<div class="view view--form" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: cancelHref, backLabel: isEdit ? '返回活动详情' : '返回活动列表', title: isEdit ? '编辑活动' : '新建活动' }) +
      '<form id="activity-form" class="form" novalidate>' +
        '<header class="form-intro">' +
          '<p class="eyebrow">' + (isEdit ? '调整安排' : '新的活动') + '</p>' +
          '<h1 class="form-title">' + (isEdit ? '编辑活动信息' : '把合适的人约到一起') + '</h1>' +
          '<p class="form-sub">填写活动信息并选择参与人。时间、地点和参与人都可以稍后再补，保存后随时能回来修改。</p>' +
        '</header>' +
        '<section class="form-card" aria-label="活动信息">' +
          formFieldHtml({ prefix: 'activity', key: 'name', label: '活动名称', required: true, value: draft.name, placeholder: '例如：春季线下交流会', maxlength: 40, autocomplete: 'off', enterkeyhint: 'next' }) +
          formFieldHtml({ prefix: 'activity', key: 'datetime', label: '时间', optional: true, type: 'datetime-local', value: draft.datetime, enterkeyhint: 'next' }) +
          formFieldHtml({ prefix: 'activity', key: 'location', label: '地点', optional: true, value: draft.location, placeholder: '例如：滨江文化空间 2 层', maxlength: 60, autocomplete: 'off' }) +
          formFieldHtml({ prefix: 'activity', key: 'notes', label: '说明', optional: true, value: draft.notes, placeholder: '例如：活动目的、流程设想、需要提前准备的事项…', maxlength: 300, textarea: true, rows: 3, counterMax: 300 }) +
        '</section>' +
        '<section class="form-card participant-picker" aria-labelledby="participants-heading">' +
          '<div class="picker-head">' +
            '<div class="picker-title-row"><h2 class="form-section-title" id="participants-heading">参与人</h2><span class="count-pill" id="participant-count">' + draft.participantIds.length + '</span></div>' +
            '<p class="form-section-desc">可多选，点选即可加入或移除；不选也能先保存，之后再补充。</p>' +
          '</div>' +
          '<div id="selected-participants" class="selected-participants">' + renderSelectedParticipants(draft) + '</div>' +
          '<div class="search-box search-box--compact">' +
            '<span class="search-icon" aria-hidden="true">' + icon('search') + '</span>' +
            '<input id="participant-search" type="search" class="search-input" placeholder="搜索姓名、公司或标签" aria-label="搜索参与人" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" value="' + esc(ui.participantSearch) + '">' +
            '<button type="button" id="participant-search-clear" class="search-clear' + (ui.participantSearch ? '' : ' is-hidden') + '" data-action="clear-participant-search" aria-label="清空参与人搜索">' + icon('close') + '</button>' +
          '</div>' +
          '<div id="participant-list" class="participant-list" role="group" aria-label="可选联系人">' + renderParticipantList(state) + '</div>' +
        '</section>' +
        '<div class="form-actions">' +
          '<a class="btn btn-secondary" href="' + cancelHref + '">取消</a>' +
          '<button type="submit" class="btn btn-primary">' + (isEdit ? '保存修改' : '保存活动') + '</button>' +
        '</div>' +
      '</form>' +
    '</div>';
  }

  function validateActivity(values) {
    var errors = {};
    var name = Tags.normalizeDisplay(values.name);
    if (!name) errors.name = '请填写活动名称。';
    else if (name.length > 40) errors.name = '活动名称不能超过 40 个字。';
    if (String(values.datetime || '').trim() && !UI.parseDateTime(values.datetime)) {
      errors.datetime = '时间格式不正确，请重新选择日期和时间。';
    }
    if (String(values.location || '').trim().length > 60) errors.location = '地点不能超过 60 个字。';
    if (String(values.notes || '').trim().length > 300) errors.notes = '说明不能超过 300 个字。';
    return errors;
  }

  function submitActivityForm(event) {
    event.preventDefault();
    var form = event.target;
    var draft = ui.activityDraft;
    if (!draft) return;
    var fd = new FormData(form);
    var values = {
      name: String(fd.get('name') || ''),
      datetime: String(fd.get('datetime') || ''),
      location: String(fd.get('location') || ''),
      notes: String(fd.get('notes') || '')
    };
    var errors = validateActivity(values);
    ui.activityErrors = errors;
    applyFormErrors(form, errors);
    if (Object.keys(errors).length) {
      UI.toast('请先修正表单中标出的问题。', 'error');
      return;
    }

    var saved = Store.saveActivity({
      id: draft.id,
      name: Tags.normalizeDisplay(values.name),
      datetime: values.datetime.trim(),
      location: Tags.normalizeDisplay(values.location),
      notes: values.notes.trim(),
      participantIds: draft.participantIds
    });
    if (!saved.ok) {
      UI.toast(saved.error || '保存失败，请重试。', 'error');
      return;
    }
    refreshStoreInfo();
    var wasEdit = draft.mode === 'edit';
    navigate('/activities/' + encodeURIComponent(saved.activity.id), { replace: true });
    if (saved.persisted) {
      UI.toast(wasEdit ? '活动修改已保存' : '已创建活动「' + saved.activity.name + '」', 'success');
    } else {
      UI.toast('活动已写入当前页面，但未能保存到本地存储，刷新后可能丢失。', 'error');
    }
  }

  function syncParticipantSearchUi() {
    var input = document.getElementById('participant-search');
    var clear = document.getElementById('participant-search-clear');
    if (clear) clear.classList.toggle('is-hidden', !ui.participantSearch);
    var list = document.getElementById('participant-list');
    if (list) list.innerHTML = renderParticipantList(Store.getState());
    if (input) {
      var announcer = document.getElementById('sr-announcer');
      if (announcer) {
        var count = list ? list.querySelectorAll('.participant-option').length : 0;
        announcer.textContent = ui.participantSearch.trim()
          ? (count ? '找到 ' + count + ' 位可选联系人' : '没有匹配的联系人')
          : '';
      }
    }
  }

  function renderParticipantRegions(focusId) {
    var draft = ui.activityDraft;
    if (!draft) return;
    var count = document.getElementById('participant-count');
    if (count) count.textContent = String(draft.participantIds.length);
    var selected = document.getElementById('selected-participants');
    if (selected) selected.innerHTML = renderSelectedParticipants(draft);
    var list = document.getElementById('participant-list');
    if (list) list.innerHTML = renderParticipantList(Store.getState());
    if (focusId) {
      var options = Array.prototype.slice.call(document.querySelectorAll('#participant-list .participant-option'));
      var target = options.find(function (option) { return option.getAttribute('data-id') === focusId; });
      if (target) {
        try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
      } else {
        var search = document.getElementById('participant-search');
        if (search) {
          try { search.focus({ preventScroll: true }); } catch (err) { search.focus(); }
        }
      }
    }
  }

  function toggleParticipant(id, focusAfter) {
    var draft = ui.activityDraft;
    if (!draft) return;
    var index = draft.participantIds.indexOf(id);
    if (index >= 0) draft.participantIds.splice(index, 1);
    else draft.participantIds.push(id);
    renderParticipantRegions(focusAfter ? id : null);
  }

  function clearParticipantSearch(focus) {
    ui.participantSearch = '';
    var input = document.getElementById('participant-search');
    if (input) input.value = '';
    syncParticipantSearchUi();
    if (focus && input) {
      try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
    }
  }

  // ---------- 活动详情与分析 ----------

  function evidenceChipHtml(item) {
    return '<span class="evidence evidence--' + item.polarity + '">' +
      '<strong>' + esc(item.name) + '</strong><span class="evidence-dot" aria-hidden="true">·</span>' +
      '<span>' + polarityLabel(item.polarity) + '「' + esc(item.tag) + '」</span></span>';
  }

  function analysisCardHtml(options) {
    return '<article class="analysis-card analysis-card--' + options.tone + '" aria-labelledby="' + options.id + '">' +
      '<header class="analysis-card-head">' +
        '<span class="analysis-icon" aria-hidden="true">' + icon(options.iconName) + '</span>' +
        '<div class="analysis-heading"><h3 id="' + options.id + '">' + options.title + '</h3><p>' + options.subtitle + '</p></div>' +
        '<span class="analysis-count" aria-label="' + options.count + ' 条">' + options.count + '</span>' +
      '</header>' +
      '<div class="analysis-card-body">' + options.body + '</div>' +
    '</article>';
  }

  function calmStateHtml(iconName, title, text, tone) {
    return '<div class="calm-state' + (tone ? ' calm-state--' + tone : '') + '">' +
      '<span class="calm-icon" aria-hidden="true">' + icon(iconName) + '</span>' +
      '<div><strong>' + esc(title) + '</strong><p>' + esc(text) + '</p></div></div>';
  }

  function canDoBodyHtml(analysis) {
    if (!analysis.hasParticipants) {
      return '<p class="analysis-empty">先添加参与人，这里会根据他们的正向标签给出可以安排的环节与分工建议。</p>';
    }
    if (!analysis.canDo.length) {
      return '<p class="analysis-empty">' + (analysis.stats.positiveTags
        ? '参与者的正向标签暂未匹配到明确建议，可以查看下方“需要人工确认”。'
        : '参与者还没有记录正向标签，暂时无法给出“可以做什么”的建议。') + '</p>';
    }
    return '<ul class="suggestion-list">' + analysis.canDo.map(function (item) {
      return '<li class="suggestion-item">' +
        '<p class="suggestion-text">' + esc(item.text) + '</p>' +
        '<div class="evidence-list">' + item.evidence.map(evidenceChipHtml).join('') + '</div>' +
      '</li>';
    }).join('') + '</ul>';
  }

  function cautionBodyHtml(analysis) {
    if (!analysis.hasParticipants) {
      return '<p class="analysis-empty">添加参与人后，这里会根据负向标签列出需要留意或避免的安排。</p>';
    }
    if (!analysis.cautions.length) {
      return '<p class="analysis-empty">' + (analysis.stats.negativeTags
        ? '参与者的负向标签暂未匹配到明确注意事项，可以查看下方“需要人工确认”。'
        : '参与者还没有记录负向标签，暂时没有需要特别留意的限制。') + '</p>';
    }
    return '<ul class="suggestion-list">' + analysis.cautions.map(function (item) {
      return '<li class="suggestion-item">' +
        '<p class="suggestion-text">' + esc(item.text) + '</p>' +
        '<div class="evidence-list">' + item.evidence.map(evidenceChipHtml).join('') + '</div>' +
      '</li>';
    }).join('') + '</ul>';
  }

  function conflictItemHtml(conflict) {
    var sidesHtml = conflict.sides.map(function (side) {
      return '<div class="conflict-side conflict-side--' + side.polarity + '">' +
        '<div class="conflict-side-head">' + UI.avatar(side.name, side.contactId, 'avatar--xs') +
          '<strong>' + esc(side.name) + '</strong>' +
          '<span class="polarity-label polarity-label--' + side.polarity + '">' + polarityLabel(side.polarity) + '</span>' +
        '</div>' +
        '<div class="conflict-side-tags">' + side.tags.map(function (tag) { return tagChipStaticHtml(tag, side.polarity, false); }).join('') + '</div>' +
      '</div>';
    }).join('<div class="conflict-link" aria-hidden="true">' + icon('swap') + '</div>');

    return '<div class="conflict-item">' +
      '<div class="conflict-title-row"><span class="status-badge status-badge--warn">' + icon('alert') + '<span>需人工确认</span></span><h4 class="conflict-title">' + esc(conflict.title) + '</h4></div>' +
      '<div class="conflict-pair">' + sidesHtml + '</div>' +
      '<p class="conflict-basis"><strong>判定依据：</strong>' + esc(conflict.basis) + '</p>' +
      '<p class="conflict-disclaimer">' + esc(conflict.disclaimer) + '</p>' +
    '</div>';
  }

  function conflictBodyHtml(analysis) {
    if (!analysis.hasParticipants) {
      return '<p class="analysis-empty">活动还没有参与人，暂时无法分析冲突。至少需要两位参与者，才可能发现人与人之间的标签分歧。</p>';
    }
    if (!analysis.conflicts.length) {
      return calmStateHtml('check', '未发现明确冲突', '参与者的标签中，没有同一主题下方向相反的正负标签。仍建议结合现场情况沟通确认。', 'ok');
    }
    return '<div class="conflict-list">' + analysis.conflicts.map(conflictItemHtml).join('') + '</div>';
  }

  function manualItemHtml(item) {
    if (item.type === 'related') {
      return '<div class="manual-item">' +
        '<div class="manual-head"><span class="manual-badge">' + esc(item.label) + '</span></div>' +
        '<h4 class="manual-title">' + esc(item.title) + '</h4>' +
        '<div class="evidence-list">' + item.evidence.map(function (evidence) {
          return '<span class="evidence evidence--' + evidence.polarity + '">' +
            '<strong>' + esc(evidence.name) + '</strong><span class="evidence-dot" aria-hidden="true">·</span>' +
            '<span>' + polarityLabel(evidence.polarity) + '「' + esc(evidence.tag) + '」</span>' +
            '<span class="evidence-topic">' + esc(evidence.topicLabel) + '</span></span>';
        }).join('') + '</div>' +
        '<p class="manual-reason">' + esc(item.reason) + '</p>' +
      '</div>';
    }
    return '<div class="manual-item">' +
      '<div class="manual-head">' +
        '<span class="manual-badge">' + esc(item.label) + '</span>' +
        '<span class="manual-person">' + UI.avatar(item.name, item.contactId, 'avatar--xxs') + '<strong>' + esc(item.name) + '</strong></span>' +
        tagChipStaticHtml(item.tag, item.polarity, true) +
      '</div>' +
      '<p class="manual-reason">' + esc(item.reason) + '</p>' +
    '</div>';
  }

  function manualBodyHtml(analysis) {
    if (!analysis.hasParticipants) {
      return '<p class="analysis-empty">添加参与人后，这里会列出含不确定表述、未匹配规则，或仅相关但不能判定为冲突的标签，交给人工确认。</p>';
    }
    if (!analysis.manual.length) {
      return calmStateHtml('shield', '没有需要额外人工确认的标签', '当前参与者的标签都已按明确规则处理。分析仍只是组织建议，请结合实际了解做决定。', 'neutral');
    }
    return '<div class="manual-list">' + analysis.manual.map(manualItemHtml).join('') + '</div>';
  }

  function participantDetailCardHtml(c) {
    var role = [c.title, c.company].filter(Boolean).join(' · ');
    var pos = c.positiveTags || [];
    var neg = c.negativeTags || [];
    return '<article class="participant-detail-card">' +
      '<a class="participant-detail-head stretched-link" href="#/contacts/' + encodeURIComponent(c.id) + '" aria-label="查看联系人 ' + esc(c.name) + '">' +
        UI.avatar(c.name, c.id, 'avatar--md') +
        '<span class="participant-detail-main"><span class="participant-detail-name"><strong>' + esc(c.name) + '</strong>' + demoBadge(c) + '</span>' +
        '<span class="participant-detail-role">' + esc(role || '未填写公司与职位') + '</span></span>' +
        '<span class="contact-chevron" aria-hidden="true">' + icon('chevronRight') + '</span>' +
      '</a>' +
      '<div class="participant-tag-groups">' +
        '<div class="tag-group"><span class="tag-group-title tag-group-title--pos">' + icon('plus') + '正向</span><div class="tag-group-chips">' +
          (pos.length ? pos.map(function (tag) { return tagChipStaticHtml(tag, 'pos', true); }).join('') : '<span class="tag-group-empty">暂无正向标签</span>') +
        '</div></div>' +
        '<div class="tag-group"><span class="tag-group-title tag-group-title--neg">' + icon('minus') + '负向</span><div class="tag-group-chips">' +
          (neg.length ? neg.map(function (tag) { return tagChipStaticHtml(tag, 'neg', true); }).join('') : '<span class="tag-group-empty">暂无负向标签</span>') +
        '</div></div>' +
      '</div>' +
    '</article>';
  }

  function renderActivityDetail(route) {
    var activity = Store.findActivity(route.id);
    if (!activity) {
      return renderNotFound({
        topTitle: '活动不存在',
        eyebrow: '没有找到这个活动',
        icon: 'calendar',
        title: '这个活动可能已被删除',
        message: '链接可能已失效，或者活动已经被删除。可以回到活动列表查看现有安排。',
        backHref: '#/activities',
        backLabel: '返回活动列表',
        primary: { label: '返回活动列表', href: '#/activities' },
        secondary: { label: '返回首页', href: '#/home' }
      });
    }

    var state = Store.getState();
    var contactMap = new Map(state.contacts.map(function (c) { return [c.id, c]; }));
    var participants = activity.participantIds.map(function (id) { return contactMap.get(id); }).filter(Boolean);
    var analysis = Analysis.analyzeActivity(activity, state.contacts);
    var editHref = '#/activities/' + encodeURIComponent(activity.id) + '/edit';
    var past = UI.isPast(activity.datetime);
    var timeText = UI.formatDateTime(activity.datetime);

    var participantsHtml;
    if (!participants.length) {
      participantsHtml = '<div class="participants-empty">' +
        '<span class="empty-icon empty-icon--sm" aria-hidden="true">' + icon('users') + '</span>' +
        '<h3 class="empty-title">还没有参与人</h3>' +
        '<p class="empty-text">添加参与人后，这里会展示每个人的正负标签，并生成活动建议与冲突提醒。</p>' +
        '<a class="btn btn-primary btn-sm" href="' + editHref + '">' + icon('plus') + '<span>添加参与人</span></a>' +
      '</div>';
    } else {
      participantsHtml = '<div class="participant-detail-list">' + participants.map(participantDetailCardHtml).join('') + '</div>';
    }

    var rulesList = '<ol class="rules-list">' +
      '<li>先按标签文字匹配规则表，不直接假定标签分类一定正确；若文字方向与所在正/负标签明显不一致，会提示人工确认分类。</li>' +
      '<li>含“可能、偶尔、有时、看情况、不确定”等不确定表述的标签，以及同时命中多个主题或没有匹配规则的标签，不参与自动建议与冲突判断。</li>' +
      '<li>冲突只在两位不同联系人的标签指向同一主题、且一条为正向标签、另一条为负向标签时提示；同一个人自己的标签之间不计为冲突。</li>' +
      '<li>同一组相对偏好（如安静与热闹、按计划与即兴）但并非“同一主题一正一负”的差异，只列为“需要人工确认”，不强行判定冲突。</li>' +
      '<li>分析完全在浏览器本地完成，不调用任何外部服务，也不会把联系人信息发送出去。</li>' +
    '</ol>';

    var canDo = analysisCardHtml({
      tone: 'do', iconName: 'sparkles', id: 'analysis-do', title: '可以做什么',
      subtitle: '由参与者的正向标签推导出的安排建议', count: analysis.canDo.length, body: canDoBodyHtml(analysis)
    });
    var caution = analysisCardHtml({
      tone: 'care', iconName: 'shield', id: 'analysis-care', title: '需要留意或避免什么',
      subtitle: '由参与者的负向标签推导出的注意事项', count: analysis.cautions.length, body: cautionBodyHtml(analysis)
    });
    var conflict = analysisCardHtml({
      tone: 'conflict', iconName: 'conflict', id: 'analysis-conflict', title: '可能的冲突点',
      subtitle: '同一主题下出现方向相反的正负标签时提示', count: analysis.conflicts.length, body: conflictBodyHtml(analysis)
    });
    var manual = analysisCardHtml({
      tone: 'manual', iconName: 'help', id: 'analysis-manual', title: '需要人工确认',
      subtitle: '不确定、未匹配规则或仅相关但不足以判定冲突的标签', count: analysis.manual.length, body: manualBodyHtml(analysis)
    });

    return '<div class="view view--detail" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: '#/activities', backLabel: '返回活动列表', title: '活动详情', rightHtml: editLink(editHref, '编辑') }) +
      '<section class="activity-hero" aria-labelledby="activity-title">' +
        '<div class="activity-hero-badges">' + demoBadge(activity) + (past ? '<span class="badge badge--past">已结束</span>' : '') + '</div>' +
        '<h1 class="detail-title" id="activity-title">' + esc(activity.name) + '</h1>' +
        '<div class="activity-info-list">' +
          '<div class="activity-info-row' + (timeText ? '' : ' is-muted') + '">' + icon('calendar') + '<span>' + esc(timeText || '时间待定') + '</span></div>' +
          '<div class="activity-info-row' + (activity.location ? '' : ' is-muted') + '">' + icon('mapPin') + '<span>' + esc(activity.location || '地点待定') + '</span></div>' +
        '</div>' +
        (activity.notes ? '<div class="activity-notes"><span class="info-label">' + icon('note') + '活动说明</span><p>' + multiline(activity.notes) + '</p></div>' : '') +
      '</section>' +
      '<section class="detail-section" aria-labelledby="participants-title">' +
        '<div class="section-row">' +
          '<div><p class="eyebrow">谁在场</p><h2 class="section-title" id="participants-title">参与人 <span class="count-pill">' + participants.length + '</span></h2></div>' +
          '<a class="text-btn text-btn--link" href="' + editHref + '">' + icon('edit') + '<span>编辑参与人</span></a>' +
        '</div>' +
        participantsHtml +
      '</section>' +
      '<section class="analysis-section" aria-labelledby="analysis-title">' +
        '<div class="analysis-intro">' +
          '<p class="eyebrow">活动建议</p>' +
          '<h2 class="section-title section-title--lg" id="analysis-title">先看见，再安排</h2>' +
          '<div class="analysis-disclaimer">' + icon('info') + '<p>以下内容只根据参与者的标签文字和明确规则推导，是活动组织建议，不是对任何人的事实判断，也不替你做决定。请结合实际情况与当事人确认。</p></div>' +
        '</div>' +
        canDo + caution + conflict + manual +
        '<p class="analysis-footnote">' + icon('info') + '<span>标签是对相处方式的记录，不是固定性格标签。是否调整活动安排，由你决定。</span></p>' +
        '<details class="rules-details">' +
          '<summary>' + icon('info') + '<span>判定规则与依据说明</span>' + icon('chevronDown', 'rules-chevron') + '</summary>' +
          '<div class="rules-body">' + rulesList +
            '<p class="rules-topics"><strong>当前规则覆盖的主题：</strong>' + Analysis.RULES.map(function (rule) { return esc(rule.label); }).join('、') + '。</p>' +
          '</div>' +
        '</details>' +
      '</section>' +
      '<section class="danger-zone" aria-label="删除活动">' +
        '<button type="button" class="btn btn-danger-ghost btn-block" data-action="delete-activity" data-id="' + esc(activity.id) + '">' + icon('trash') + '<span>删除活动</span></button>' +
        '<p>删除后活动与全部分析结果无法恢复，联系人资料不受影响。</p>' +
      '</section>' +
    '</div>' + bottomNav(route);
  }

  // ---------- 待办 ----------

  function todoReminderLabel(remindDays) {
    if (remindDays < 0) return '不提醒';
    if (remindDays === 0) return '当天提醒';
    return '提前 ' + remindDays + ' 天提醒';
  }

  function todoCardHtml(todo, now) {
    var status = Todos.status(todo, now);
    return '<article class="todo-card' + (todo.done ? ' is-done' : '') + (status.overdue ? ' is-overdue' : '') + '">' +
      '<button type="button" class="todo-check' + (todo.done ? ' is-checked' : '') + '" data-action="toggle-todo" data-id="' + esc(todo.id) + '" aria-pressed="' + (todo.done ? 'true' : 'false') + '" aria-label="' + (todo.done ? '恢复为未完成：' : '标记为已完成：') + esc(todo.title) + '">' + icon('check') + '</button>' +
      '<div class="todo-main">' +
        '<div class="todo-title-row"><strong class="todo-title">' + esc(todo.title) + '</strong>' + demoBadge(todo) + '</div>' +
        '<p class="todo-meta">' +
          '<span class="todo-date">' + icon('calendar') + '<span>' + esc(Todos.formatMonthDay(todo.date)) + '</span></span>' +
          (todo.done ? '<span class="today-pill todo-done-pill">已完成</span>' : '<span class="todo-status' + (status.overdue ? ' is-overdue' : '') + '">' + esc(status.label) + '</span>') +
          (todo.done ? '' : '<span class="todo-remind-text">' + esc(todoReminderLabel(todo.remindDays)) + '</span>') +
        '</p>' +
        (todo.notes ? '<p class="todo-notes">' + esc(todo.notes) + '</p>' : '') +
      '</div>' +
      '<div class="todo-actions">' +
        '<a class="todo-icon-btn" href="#/todos/' + encodeURIComponent(todo.id) + '/edit" aria-label="编辑待办 ' + esc(todo.title) + '">' + icon('edit') + '</a>' +
        '<button type="button" class="todo-icon-btn todo-delete" data-action="delete-todo" data-id="' + esc(todo.id) + '" aria-label="删除待办 ' + esc(todo.title) + '">' + icon('trash') + '</button>' +
      '</div>' +
    '</article>';
  }

  function renderTodos(route) {
    var todos = Store.getState().todos || [];
    var sorted = Todos.sortForList(todos);
    var now = new Date();
    var pendingCount = todos.filter(function (todo) { return !todo.done; }).length;
    var doneCount = todos.length - pendingCount;
    var demoCount = todos.filter(function (todo) { return todo.isDemo; }).length;
    var listHtml;
    if (!todos.length) {
      listHtml = emptyStateHtml({
        icon: 'todo',
        title: '还没有待办',
        text: '把要做的事情记下来，选好日期和提前通知天数，到时间会在应用里和手机上提醒你。',
        actions: '<a class="btn btn-primary" href="#/todos/new">' + icon('plus') + '<span>新建待办</span></a>'
      });
    } else {
      listHtml = (demoCount > 0 ? demoNoticeHtml(demoCount, '待办', '点卡片右侧的删除按钮即可删除') : '') +
        '<div class="todo-list">' + sorted.map(function (todo) { return todoCardHtml(todo, now); }).join('') + '</div>';
    }
    return '<div class="view view--todos" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      brandTopbar() +
      '<section class="page-intro" aria-labelledby="todos-title">' +
        '<div class="hero-orbit hero-orbit--left" aria-hidden="true"><span></span><span></span><span></span></div>' +
        '<p class="eyebrow">待办与提醒</p>' +
        '<h1 class="display-title" id="todos-title">记下要做的事，<br>到时间提醒你。</h1>' +
        '<p class="page-sub">给待办选好日期和提前通知天数；应用内会提示，Android 版还能在应用关闭时发系统通知。</p>' +
      '</section>' +
      '<div class="list-head list-head--todos">' +
        '<div class="list-head-text"><h2 class="list-title">我的待办</h2><p class="list-sub">' + (todos.length ? '未完成 ' + pendingCount + ' 条' + (doneCount ? ' · 已完成 ' + doneCount + ' 条' : '') : '还没有记录') + '</p></div>' +
        (todos.length ? '<a class="btn btn-soft btn-sm" href="#/todos/new">' + icon('plus') + '<span>新建</span></a>' : '') +
      '</div>' +
      listHtml +
      '<footer class="page-footer"><a href="about.html">项目说明与判定规则</a><span>数据仅保存在本机</span></footer>' +
    '</div>' + bottomNav(route);
  }

  function todoRemindOptionsHtml(current) {
    var options = [
      { value: -1, label: '不提醒' },
      { value: 0, label: '当天提醒' },
      { value: 1, label: '提前 1 天' },
      { value: 2, label: '提前 2 天' },
      { value: 3, label: '提前 3 天' },
      { value: 7, label: '提前 7 天' }
    ];
    return options.map(function (option) {
      return '<option value="' + option.value + '"' + (option.value === current ? ' selected' : '') + '>' + option.label + '</option>';
    }).join('');
  }

  function renderTodoForm() {
    var draft = ui.todoDraft;
    if (!draft) {
      return renderNotFound({
        topTitle: '待办不存在',
        eyebrow: '无法编辑',
        icon: 'todo',
        title: '找不到这条待办',
        message: '这条待办可能已被删除，或链接有误。可以返回待办列表重新选择。',
        backHref: '#/todos',
        backLabel: '返回待办列表',
        primary: { label: '返回待办列表', href: '#/todos' },
        secondary: { label: '返回首页', href: '#/home' }
      });
    }
    var isEdit = draft.mode === 'edit';
    return '<div class="view view--form" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: '#/todos', backLabel: '返回待办列表', title: isEdit ? '编辑待办' : '新建待办' }) +
      '<form id="todo-form" class="form" novalidate>' +
        '<header class="form-intro">' +
          '<p class="eyebrow">' + (isEdit ? '调整待办' : '新的待办') + '</p>' +
          '<h1 class="form-title">' + (isEdit ? '编辑待办内容' : '记下一件要做的事') + '</h1>' +
          '<p class="form-sub">填写待办事项、日期和提前通知天数。保存后会出现在待办列表，并在提醒时间通过应用内和手机通知提醒你。</p>' +
        '</header>' +
        '<section class="form-card" aria-label="待办信息">' +
          formFieldHtml({ prefix: 'todo', key: 'title', label: '待办事项', required: true, value: draft.title, placeholder: '例如：给林晓寄生日礼物', maxlength: 40, autocomplete: 'off', enterkeyhint: 'next' }) +
          formFieldHtml({ prefix: 'todo', key: 'date', label: '日期', required: true, type: 'date', value: draft.date, hint: '到期当天会显示「今天到期」；已过期的待办只保留记录，不再补发提醒。' }) +
          '<div class="field" data-field-wrap="remindDays">' +
            '<div class="field-label-row"><label class="field-label" for="todo-remindDays">提前通知</label><span class="optional">可选</span></div>' +
            '<select id="todo-remindDays" name="remindDays" data-todo-field="remindDays" class="input todo-remind-select">' + todoRemindOptionsHtml(draft.remindDays) + '</select>' +
            '<p class="field-hint">提醒日当天约 09:00 由 Android 系统通知提醒（应用关闭也能收到）；网页版只会在打开应用时提示。</p>' +
            '<p class="field-error" id="todo-remindDays-error" data-error-for="remindDays" role="alert"></p>' +
          '</div>' +
          formFieldHtml({ prefix: 'todo', key: 'notes', label: '备注', optional: true, value: draft.notes, placeholder: '补充一点背景或要准备的东西…', maxlength: 200, textarea: true, rows: 3, counterMax: 200 }) +
        '</section>' +
        '<div class="form-actions">' +
          '<a class="btn btn-secondary" href="#/todos">取消</a>' +
          '<button type="submit" class="btn btn-primary">' + (isEdit ? '保存修改' : '保存待办') + '</button>' +
        '</div>' +
      '</form>' +
    '</div>';
  }

  function validateTodo(values) {
    var errors = {};
    var title = Tags.normalizeDisplay(values.title);
    if (!title) errors.title = '请填写待办事项。';
    else if (title.length > Todos.TITLE_MAX) errors.title = '待办事项不能超过 ' + Todos.TITLE_MAX + ' 个字。';
    if (!Todos.parseDate(values.date)) errors.date = '请选择有效的日期。';
    if (String(values.notes || '').trim().length > Todos.NOTES_MAX) errors.notes = '备注不能超过 ' + Todos.NOTES_MAX + ' 个字。';
    return errors;
  }

  function submitTodoForm(event) {
    event.preventDefault();
    var form = event.target;
    var draft = ui.todoDraft;
    if (!draft) return;
    var fd = new FormData(form);
    var values = {
      title: String(fd.get('title') || ''),
      date: String(fd.get('date') || ''),
      remindDays: String(fd.get('remindDays') == null ? '0' : fd.get('remindDays')),
      notes: String(fd.get('notes') || '')
    };
    var errors = validateTodo(values);
    ui.todoErrors = errors;
    applyFormErrors(form, errors);
    if (Object.keys(errors).length) {
      UI.toast('请先修正表单中标出的问题。', 'error');
      return;
    }
    var saved = Store.saveTodo({
      id: draft.id,
      title: Tags.normalizeDisplay(values.title),
      date: values.date,
      remindDays: Number(values.remindDays),
      notes: values.notes.trim(),
      done: draft.done
    });
    if (!saved.ok) {
      UI.toast(saved.error || '保存失败，请重试。', 'error');
      return;
    }
    refreshStoreInfo();
    syncNativeAnniversaries();
    var wasEdit = draft.mode === 'edit';
    navigate('/todos', { replace: true });
    if (saved.persisted) UI.toast(wasEdit ? '待办修改已保存' : '已添加待办「' + saved.todo.title + '」', 'success');
    else UI.toast('待办已写入当前页面，但未能保存到本地存储，刷新后可能丢失。', 'error');
  }

  function handleToggleTodo(id) {
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    var result = Store.toggleTodo(id);
    if (!result.ok) {
      UI.toast(result.error || '操作失败，请重试。', 'error');
      return;
    }
    rerenderListAfterDelete(savedScrollY);
    syncNativeAnniversaries();
    if (result.persisted) UI.toast(result.todo.done ? '已完成待办' : '已恢复为未完成', 'success');
    else UI.toast('修改未能保存到本地存储，刷新后可能恢复。', 'error');
  }

  function handleDeleteTodo(id) {
    var todo = Store.findTodo(id);
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    if (!todo) {
      UI.toast('待办不存在或已被删除。', 'error');
      rerenderListAfterDelete(savedScrollY);
      return;
    }
    UI.confirm({
      title: '删除这条待办？',
      message: '将删除待办「' + todo.title + '」及其提醒。此操作无法撤销。',
      confirmText: '删除待办',
      cancelText: '取消',
      tone: 'danger',
      icon: 'trash'
    }).then(function (confirmed) {
      if (!confirmed) return;
      var result = Store.deleteTodo(id);
      if (!result.ok) {
        UI.toast(result.error || '删除失败，请重试。', 'error');
        return;
      }
      refreshStoreInfo();
      rerenderListAfterDelete(savedScrollY);
      syncNativeAnniversaries();
      if (result.persisted) UI.toast('已删除待办「' + todo.title + '」', 'success');
      else UI.toast('待办已删除，但未能保存到本地存储，刷新后可能恢复。', 'error');
    });
  }

  function toggleMenstrual() {
    if (currentRoute.name !== 'contact-detail') return;
    var contact = Store.findContact(currentRoute.id);
    if (!contact || contact.gender !== '女') return;
    var open = Boolean(ui.menstrualOpen && ui.menstrualOpenId === contact.id);
    if (open) {
      ui.menstrualOpen = false;
    } else {
      ui.menstrualOpen = true;
      ui.menstrualOpenId = contact.id;
    }
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    appRoot.innerHTML = renderContactDetail(currentRoute);
    try { window.scrollTo(0, savedScrollY); } catch (err) { /* 忽略 */ }
  }

  // ---------- 通讯录：首字母索引 ----------

  var contactsIndexDragging = false;
  var contactsIndexScrollRaf = 0;
  var contactsIndexJumpUntil = 0;

  function contactsJumpTo(letter) {
    if (currentRoute.name !== 'contacts' || !letter) return;
    var target = document.getElementById('contact-group-' + letter);
    if (!target) return;
    contactsIndexJumpUntil = Date.now() + 900;
    var y = target.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - 76;
    y = Math.max(0, y);
    try { window.scrollTo({ top: y, behavior: 'smooth' }); } catch (err) { window.scrollTo(0, y); }
    Array.prototype.slice.call(document.querySelectorAll('.contacts-index-item')).forEach(function (item) {
      item.classList.toggle('is-active', item.getAttribute('data-letter') === letter);
    });
    var announcer = document.getElementById('sr-announcer');
    if (announcer) announcer.textContent = '已定位到首字母 ' + letter;
  }

  function contactsIndexLetterAt(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !el.closest) return '';
    var btn = el.closest('.contacts-index-item');
    if (!btn || btn.disabled) return '';
    return btn.getAttribute('data-letter') || '';
  }

  function onContactsIndexPointerDown(event) {
    if (currentRoute.name !== 'contacts') return;
    var target = event.target;
    var btn = target && target.closest ? target.closest('.contacts-index-item') : null;
    if (!btn || btn.disabled) return;
    contactsIndexDragging = true;
    if (event.cancelable) event.preventDefault();
    contactsJumpTo(btn.getAttribute('data-letter'));
  }

  function onContactsIndexPointerMove(event) {
    if (!contactsIndexDragging) return;
    if (event.cancelable) event.preventDefault();
    var letter = contactsIndexLetterAt(event.clientX, event.clientY);
    if (letter) contactsJumpTo(letter);
  }

  function onContactsIndexPointerUp() {
    contactsIndexDragging = false;
  }

  function syncContactsIndexActive() {
    if (currentRoute.name !== 'contacts') return;
    var groups = Array.prototype.slice.call(document.querySelectorAll('.contact-group'));
    if (!groups.length) return;
    var current = groups[0].id.replace('contact-group-', '');
    for (var i = 0; i < groups.length; i += 1) {
      if (groups[i].getBoundingClientRect().top <= 120) current = groups[i].id.replace('contact-group-', '');
    }
    Array.prototype.slice.call(document.querySelectorAll('.contacts-index-item')).forEach(function (item) {
      item.classList.toggle('is-active', item.getAttribute('data-letter') === current);
    });
  }

  function onContactsIndexScroll() {
    if (currentRoute.name !== 'contacts') return;
    if (Date.now() < contactsIndexJumpUntil) return;
    if (contactsIndexScrollRaf) return;
    if (typeof window.requestAnimationFrame === 'function') {
      contactsIndexScrollRaf = window.requestAnimationFrame(function () {
        contactsIndexScrollRaf = 0;
        syncContactsIndexActive();
      });
    } else {
      syncContactsIndexActive();
    }
  }

  // ---------- 未找到 / 弹层 ----------

  function renderNotFound(options) {
    return '<div class="view view--state" tabindex="-1">' +
      '<div id="storage-banner-slot">' + storageBannerHtml() + '</div>' +
      subTopbar({ backHref: options.backHref, backLabel: options.backLabel || '返回', title: options.topTitle || '未找到内容' }) +
      '<div class="state-page">' +
        '<div class="state-illustration" aria-hidden="true">' + icon(options.icon || 'help') + '</div>' +
        '<p class="eyebrow">' + esc(options.eyebrow || '没有找到内容') + '</p>' +
        '<h1 class="display-title">' + esc(options.title) + '</h1>' +
        '<p class="state-text">' + esc(options.message) + '</p>' +
        '<div class="state-actions">' +
          '<a class="btn btn-primary" href="' + options.primary.href + '">' + esc(options.primary.label) + '</a>' +
          (options.secondary ? '<a class="btn btn-secondary" href="' + options.secondary.href + '">' + esc(options.secondary.label) + '</a>' : '') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function openCreateSheet() {
    var html = '<div class="dialog-head sheet-head">' +
        '<div><p class="eyebrow">快速开始</p><h2 class="sheet-title" id="create-title">新建</h2></div>' +
        '<button type="button" class="icon-btn dialog-close" data-dialog-close="cancel" aria-label="关闭">' + icon('close') + '</button>' +
      '</div>' +
      '<div class="create-options">' +
        '<button type="button" class="create-option" data-create="contact" data-autofocus>' +
          '<span class="create-icon create-icon--contact" aria-hidden="true">' + icon('user') + '</span>' +
          '<span class="create-text"><strong>新建联系人</strong><span>记录资料、正向与负向标签</span></span>' +
          '<span class="create-chevron" aria-hidden="true">' + icon('chevronRight') + '</span>' +
        '</button>' +
        '<button type="button" class="create-option" data-create="activity">' +
          '<span class="create-icon create-icon--activity" aria-hidden="true">' + icon('calendar') + '</span>' +
          '<span class="create-text"><strong>新建活动</strong><span>选择参与人，生成安排建议与冲突提示</span></span>' +
          '<span class="create-chevron" aria-hidden="true">' + icon('chevronRight') + '</span>' +
        '</button>' +
        '<button type="button" class="create-option" data-create="todo">' +
          '<span class="create-icon create-icon--todo" aria-hidden="true">' + icon('todo') + '</span>' +
          '<span class="create-text"><strong>新建待办</strong><span>记下一件要做的事，到日期前提醒你</span></span>' +
          '<span class="create-chevron" aria-hidden="true">' + icon('chevronRight') + '</span>' +
        '</button>' +
      '</div>' +
      '<button type="button" class="btn btn-secondary btn-block sheet-cancel" data-dialog-close="cancel">取消</button>';

    UI.openDialog({
      html: html,
      labelledBy: 'create-title',
      onMount: function (sheet, close) {
        Array.prototype.slice.call(sheet.querySelectorAll('[data-create]')).forEach(function (button) {
          button.addEventListener('click', function () {
            var type = button.getAttribute('data-create');
            close('pick');
            navigate(type === 'contact' ? '/contacts/new' : (type === 'todo' ? '/todos/new' : '/activities/new'));
          });
        });
      }
    });
  }

  function handleDeleteContact(id) {
    var contact = Store.findContact(id);
    var sourceRoute = currentRoute ? currentRoute.name : '';
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    if (!contact) {
      UI.toast('联系人不存在或已被删除。', 'error');
      if (sourceRoute === 'contact-detail') navigate('/home', { replace: true });
      else if (sourceRoute === 'home') rerenderListAfterDelete(savedScrollY);
      return;
    }
    UI.confirm({
      title: '删除这位联系人？',
      message: '将删除「' + contact.name + '」的资料和全部正负标签，并从所有相关活动中移除该参与人。此操作无法撤销。',
      confirmText: '删除联系人',
      cancelText: '取消',
      tone: 'danger',
      icon: 'trash'
    }).then(function (confirmed) {
      if (!confirmed) return;
      var current = Store.findContact(id);
      if (!current) {
        UI.toast('联系人不存在或已被删除。', 'error');
        return;
      }
      var result = Store.deleteContact(id);
      if (!result.ok) {
        UI.toast(result.error || '删除失败，请重试。', 'error');
        return;
      }
      refreshStoreInfo();
      syncNativeAnniversaries();
      if (sourceRoute === 'contact-detail') navigate('/home', { replace: true });
      else rerenderListAfterDelete(savedScrollY);
      if (result.persisted) {
        UI.toast('已删除联系人「' + current.name + '」' +
          (result.affectedActivities ? '，并从 ' + result.affectedActivities + ' 个活动中移除' : ''), 'success');
      } else {
        UI.toast('联系人已删除，但未能保存到本地存储，刷新后可能恢复。', 'error');
      }
    });
  }

  function handleDeleteActivity(id) {
    var activity = Store.findActivity(id);
    var sourceRoute = currentRoute ? currentRoute.name : '';
    var savedScrollY = window.scrollY || window.pageYOffset || 0;
    if (!activity) {
      UI.toast('活动不存在或已被删除。', 'error');
      if (sourceRoute === 'activity-detail') navigate('/activities', { replace: true });
      else if (sourceRoute === 'activities') rerenderListAfterDelete(savedScrollY);
      return;
    }
    UI.confirm({
      title: '删除这个活动？',
      message: '将删除活动「' + activity.name + '」及其全部分析结果，联系人资料不会受到影响。此操作无法撤销。',
      confirmText: '删除活动',
      cancelText: '取消',
      tone: 'danger',
      icon: 'trash'
    }).then(function (confirmed) {
      if (!confirmed) return;
      var current = Store.findActivity(id);
      if (!current) {
        UI.toast('活动不存在或已被删除。', 'error');
        return;
      }
      var result = Store.deleteActivity(id);
      if (!result.ok) {
        UI.toast(result.error || '删除失败，请重试。', 'error');
        return;
      }
      refreshStoreInfo();
      if (sourceRoute === 'activity-detail') navigate('/activities', { replace: true });
      else rerenderListAfterDelete(savedScrollY);
      if (result.persisted) UI.toast('已删除活动「' + current.name + '」', 'success');
      else UI.toast('活动已删除，但未能保存到本地存储，刷新后可能恢复。', 'error');
    });
  }

  // ---------- 列表卡片长按删除 ----------

  var LONG_PRESS_MS = 550;
  var longPress = {
    timer: null,
    card: null,
    kind: '',
    id: '',
    startX: 0,
    startY: 0,
    suppressClickUntil: 0
  };

  function cancelLongPress() {
    if (longPress.timer) {
      clearTimeout(longPress.timer);
      longPress.timer = null;
    }
    if (longPress.card) {
      longPress.card.classList.remove('is-pressing');
    }
    longPress.card = null;
  }

  function onLongPressPointerDown(event) {
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (Date.now() < longPress.suppressClickUntil) return;
    if (UI.hasOpenDialog()) return;

    var target = event.target;
    if (!target || !target.closest) return;
    // 标签筛选按钮等独立控件不触发长按删除；卡片标题链接和卡片空白区域可以。
    if (target.closest('button, input, textarea, select')) return;
    var card = target.closest('.contact-card[data-press-id], .activity-card[data-press-id]');
    if (!card || !appRoot.contains(card)) return;

    cancelLongPress();
    longPress.card = card;
    longPress.kind = card.getAttribute('data-press-kind') || '';
    longPress.id = card.getAttribute('data-press-id') || '';
    longPress.startX = event.clientX;
    longPress.startY = event.clientY;
    card.classList.add('is-pressing');

    longPress.timer = setTimeout(function () {
      var kind = longPress.kind;
      var id = longPress.id;
      var pressedCard = longPress.card;
      longPress.timer = null;
      longPress.card = null;
      longPress.kind = '';
      longPress.id = '';
      if (pressedCard) pressedCard.classList.remove('is-pressing');
      if (!kind || !id) return;
      if (!pressedCard || !document.documentElement.contains(pressedCard)) return;
      if (UI.hasOpenDialog()) return;

      // 阻止长按结束后的合成 click 再次打开详情，也避免弹层刚出现就被误关。
      longPress.suppressClickUntil = Date.now() + 800;
      if (kind === 'contact') handleDeleteContact(id);
      else if (kind === 'activity') handleDeleteActivity(id);
    }, LONG_PRESS_MS);
  }

  function onLongPressPointerMove(event) {
    if (!longPress.timer || !longPress.card) return;
    var dx = event.clientX - longPress.startX;
    var dy = event.clientY - longPress.startY;
    if (dx * dx + dy * dy > 100) cancelLongPress();
  }

  function onLongPressPointerEnd() {
    if (longPress.timer) cancelLongPress();
  }

  // 触屏长按卡片时，浏览器/WebView 可能因原生“长按链接/文字”接管触摸而派发 pointercancel；
  // 此时手指仍在卡片上，不能取消计时器，否则长按删除永远等不到 550ms。
  // 真正的滚动或移动取消由上面的 pointermove 与 scroll 监听负责。
  function onLongPressPointerCancel() {
  }

  function onLongPressClickCapture(event) {
    if (Date.now() >= longPress.suppressClickUntil) return;
    var target = event.target;
    if (target && target.closest && target.closest('.contact-card, .activity-card')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function onLongPressContextMenu(event) {
    var target = event.target;
    if (target && target.closest && target.closest('.contact-card, .activity-card')) {
      event.preventDefault();
    }
  }

  // ---------- 事件处理 ----------

  function handleTagInputKeydown(event) {
    var target = event.target;
    if (event.isComposing || event.keyCode === 229) return;

    if (target.matches('[data-tag-input]')) {
      var field = target.getAttribute('data-tag-input');
      var panel = document.getElementById('tag-suggest-' + field);
      if (event.key === 'Enter') {
        event.preventDefault();
        var raw = ui.tagQueries[field] || target.value || '';
        if (!Tags.normalizeTag(raw)) {
          UI.toast('请输入标签内容。', 'error');
          return;
        }
        addTagFlow(field, raw);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        ui.tagQueries[field] = '';
        target.value = '';
        updateTagSuggestions(field);
        return;
      }
      if (event.key === 'ArrowDown' && panel) {
        var firstItem = panel.querySelector('.suggest-item');
        if (firstItem) {
          event.preventDefault();
          firstItem.focus();
        }
      }
      return;
    }

    if (target.classList && target.classList.contains('suggest-item')) {
      var suggestionsPanel = target.closest('.tag-suggest');
      if (!suggestionsPanel) return;
      var items = Array.prototype.slice.call(suggestionsPanel.querySelectorAll('.suggest-item'));
      var index = items.indexOf(target);
      var inputId = suggestionsPanel.id.replace('tag-suggest-', 'tag-input-');
      var input = document.getElementById(inputId);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        items[(index + 1) % items.length].focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (index <= 0 && input) input.focus();
        else items[index - 1].focus();
      } else if (event.key === 'Escape' && input) {
        event.preventDefault();
        input.focus();
      }
    }
  }

  function onClick(event) {
    var trigger = event.target.closest ? event.target.closest('[data-action]') : null;
    if (!trigger || !appRoot.contains(trigger)) return;
    var action = trigger.getAttribute('data-action');

    if (action === 'open-create-sheet') {
      openCreateSheet();
    } else if (action === 'filter-tag') {
      if (currentRoute.name !== 'home') return;
      applyHomeTagFilter(trigger.getAttribute('data-key'), trigger.getAttribute('data-label'), trigger.getAttribute('data-polarity'), true);
    } else if (action === 'clear-search') {
      if (currentRoute.name === 'home') clearHomeSearch(true);
    } else if (action === 'clear-tag-filter') {
      if (currentRoute.name === 'home') clearHomeTagFilter();
    } else if (action === 'reset-filters') {
      if (currentRoute.name === 'home') resetHomeFilters();
    } else if (action === 'pick-tag-suggestion' || action === 'create-tag') {
      addTagFlow(trigger.getAttribute('data-field'), trigger.getAttribute('data-label'));
    } else if (action === 'remove-tag') {
      removeTagFlow(trigger.getAttribute('data-field'), trigger.getAttribute('data-label'));
    } else if (action === 'set-gender') {
      if (currentRoute.name !== 'contact-new' && currentRoute.name !== 'contact-edit') return;
      if (!ui.contactDraft) return;
      var genderValue = Tags.normalizeGender(trigger.getAttribute('data-value'));
      ui.contactDraft.gender = genderValue;
      var group = document.getElementById('contact-gender');
      if (group) {
        Array.prototype.slice.call(group.querySelectorAll('[data-action="set-gender"]')).forEach(function (button) {
          var active = Tags.normalizeGender(button.getAttribute('data-value')) === genderValue;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-checked', active ? 'true' : 'false');
        });
      }
      UI.clearToast();
    } else if (action === 'remove-anniversary') {
      handleRemoveAnniversary(trigger.getAttribute('data-id'));
    } else if (action === 'menstrual-clear') {
      handleClearMenstrual();
    } else if (action === 'toggle-menstrual') {
      toggleMenstrual();
    } else if (action === 'toggle-todo') {
      handleToggleTodo(trigger.getAttribute('data-id'));
    } else if (action === 'delete-todo') {
      handleDeleteTodo(trigger.getAttribute('data-id'));
    } else if (action === 'contacts-jump') {
      if (event.detail === 0) contactsJumpTo(trigger.getAttribute('data-letter'));
    } else if (action === 'menstrual-prev-month') {
      menstrualShiftMonth(-1);
    } else if (action === 'menstrual-next-month') {
      menstrualShiftMonth(1);
    } else if (action === 'calendar-prev') {
      calendarShiftMonth(-1);
    } else if (action === 'calendar-next') {
      calendarShiftMonth(1);
    } else if (action === 'calendar-today') {
      calendarGoToday();
    } else if (action === 'calendar-select-day') {
      calendarSelectDay(trigger.getAttribute('data-date'));
    } else if (action === 'select-random-tag') {
      selectRandomTag(trigger.getAttribute('data-key'), trigger.getAttribute('data-label'), trigger.getAttribute('data-polarity'));
    } else if (action === 'draw-random') {
      drawRandomContact();
    } else if (action === 'native-request-permission') {
      var nativeBridge = getNativeBridge();
      if (nativeBridge && typeof nativeBridge.requestNotificationPermission === 'function') {
        try { nativeBridge.requestNotificationPermission(); } catch (err) { /* 忽略 */ }
        window.setTimeout(refreshNativeReminderCard, 700);
        window.setTimeout(refreshNativeReminderCard, 1800);
      }
    } else if (action === 'native-open-settings') {
      var settingsBridge = getNativeBridge();
      if (settingsBridge && typeof settingsBridge.openNotificationSettings === 'function') {
        try { settingsBridge.openNotificationSettings(); } catch (err) { /* 忽略 */ }
        window.setTimeout(refreshNativeReminderCard, 1200);
      }
    } else if (action === 'native-test-notification') {
      var testBridge = getNativeBridge();
      if (testBridge && typeof testBridge.sendTestNotification === 'function') {
        try { testBridge.sendTestNotification(); } catch (err) { /* 忽略 */ }
        window.setTimeout(refreshNativeReminderCard, 600);
      }
    } else if (action === 'delete-contact') {
      handleDeleteContact(trigger.getAttribute('data-id'));
    } else if (action === 'delete-activity') {
      handleDeleteActivity(trigger.getAttribute('data-id'));
    } else if (action === 'toggle-participant') {
      toggleParticipant(trigger.getAttribute('data-id'), true);
    } else if (action === 'remove-participant') {
      toggleParticipant(trigger.getAttribute('data-id'), true);
    } else if (action === 'clear-participant-search') {
      clearParticipantSearch(true);
    } else if (action === 'reload-app') {
      location.reload();
    }
  }

  function onInput(event) {
    var target = event.target;
    if (!target) return;

    if (target.id === 'home-search') {
      if (ui.composing.home) return;
      ui.homeQuery = target.value;
      syncHomeFromInputs();
      return;
    }

    if (target.id === 'participant-search') {
      if (ui.composing.participant) return;
      ui.participantSearch = target.value;
      syncParticipantSearchUi();
      return;
    }

    if (target.matches && target.matches('[data-tag-input]')) {
      var field = target.getAttribute('data-tag-input');
      ui.tagQueries[field] = target.value;
      UI.clearToast();
      updateTagSuggestions(field);
      return;
    }

    if (target.matches && target.matches('[data-contact-field]')) {
      if (!ui.contactDraft) return;
      var contactField = target.getAttribute('data-contact-field');
      ui.contactDraft[contactField] = target.value;
      clearFieldError(target.closest('form'), contactField);
      UI.clearToast();
      if (contactField === 'notes') updateCounter(target.closest('form'), 'notes', target.value, 300);
      return;
    }

    if (target.matches && target.matches('[data-activity-field]')) {
      if (!ui.activityDraft) return;
      var activityField = target.getAttribute('data-activity-field');
      ui.activityDraft[activityField] = target.value;
      clearFieldError(target.closest('form'), activityField);
      UI.clearToast();
      if (activityField === 'notes') updateCounter(target.closest('form'), 'notes', target.value, 300);
      return;
    }

    if (target.matches && target.matches('[data-todo-field]')) {
      if (!ui.todoDraft) return;
      var todoField = target.getAttribute('data-todo-field');
      ui.todoDraft[todoField] = target.value;
      clearFieldError(target.closest('form'), todoField);
      UI.clearToast();
      if (todoField === 'notes') updateCounter(target.closest('form'), 'notes', target.value, 200);
    }
  }

  function onCompositionStart(event) {
    if (event.target.id === 'home-search') ui.composing.home = true;
    if (event.target.id === 'participant-search') ui.composing.participant = true;
  }

  function onCompositionEnd(event) {
    if (event.target.id === 'home-search') {
      ui.composing.home = false;
      ui.homeQuery = event.target.value;
      syncHomeFromInputs();
    } else if (event.target.id === 'participant-search') {
      ui.composing.participant = false;
      ui.participantSearch = event.target.value;
      syncParticipantSearchUi();
    } else if (event.target.matches && event.target.matches('[data-tag-input]')) {
      // 某些移动端浏览器在输入法确认时只触发 compositionend，不保证再补一次 input。
      var tagField = event.target.getAttribute('data-tag-input');
      ui.tagQueries[tagField] = event.target.value;
      updateTagSuggestions(tagField);
    }
  }

  function onKeydown(event) {
    var target = event.target;
    if (!target) return;

    if (target.id === 'home-search') {
      if (event.key === 'Escape' && target.value) {
        event.preventDefault();
        clearHomeSearch(true);
      }
      return;
    }

    if (target.id === 'participant-search') {
      if (event.key === 'Enter') {
        event.preventDefault();
      } else if (event.key === 'Escape' && target.value) {
        event.preventDefault();
        clearParticipantSearch(true);
      }
      return;
    }

    if ((target.matches && (target.matches('[data-tag-input]') || target.classList.contains('suggest-item'))) && !event.isComposing) {
      handleTagInputKeydown(event);
    }
  }

  function onSubmit(event) {
    if (event.target.id === 'contact-form') submitContactForm(event);
    else if (event.target.id === 'activity-form') submitActivityForm(event);
    else if (event.target.id === 'anniversary-form') handleAddAnniversary(event);
    else if (event.target.id === 'menstrual-form') handleSaveMenstrual(event);
    else if (event.target.id === 'todo-form') submitTodoForm(event);
  }

  function bindEvents() {
    appRoot.addEventListener('click', onLongPressClickCapture, true);
    appRoot.addEventListener('click', onClick);
    appRoot.addEventListener('pointerdown', onLongPressPointerDown);
    appRoot.addEventListener('pointermove', onLongPressPointerMove);
    appRoot.addEventListener('pointerup', onLongPressPointerEnd);
    appRoot.addEventListener('pointercancel', onLongPressPointerCancel);
    appRoot.addEventListener('contextmenu', onLongPressContextMenu);
    appRoot.addEventListener('pointerdown', onContactsIndexPointerDown);
    appRoot.addEventListener('pointermove', onContactsIndexPointerMove);
    window.addEventListener('pointerup', onContactsIndexPointerUp);
    window.addEventListener('pointercancel', onContactsIndexPointerUp);
    window.addEventListener('scroll', onContactsIndexScroll, { passive: true });
    appRoot.addEventListener('dragstart', function (event) {
      var target = event.target;
      if (target && target.closest && target.closest('.contact-card, .activity-card')) {
        event.preventDefault();
      }
    });
    window.addEventListener('scroll', function () {
      if (longPress.timer) cancelLongPress();
    }, true);
    appRoot.addEventListener('input', onInput);
    appRoot.addEventListener('change', function (event) {
      var target = event.target;
      if (target.matches && (target.matches('[data-activity-field]') || target.matches('[data-contact-field]') || target.matches('[data-todo-field]'))) {
        onInput(event);
      }
    });
    appRoot.addEventListener('submit', onSubmit);
    appRoot.addEventListener('keydown', onKeydown);
    appRoot.addEventListener('compositionstart', onCompositionStart);
    appRoot.addEventListener('compositionend', onCompositionEnd);
    window.addEventListener('hashchange', renderRoute);
    window.addEventListener('renmai:storagechange', function () {
      refreshStoreInfo();
      syncStorageBanner();
    });
    window.addEventListener('renmai:nativechange', function () {
      syncNativeAnniversaries();
      refreshNativeReminderCard();
    });
  }

  function boot() {
    appRoot = document.getElementById('app');
    if (!appRoot) return;
    bindEvents();
    try {
      Store.load();
      refreshStoreInfo();
      syncNativeAnniversaries();
    } catch (err) {
      if (window.console && console.error) console.error(err);
      appRoot.innerHTML = renderFatalError();
      return;
    }

    // 本地读取是同步的；保留一个很短的启动加载态，避免首屏闪烁。
    window.setTimeout(function () {
      if (!location.hash || location.hash === '#') {
        try { history.replaceState(null, '', '#/home'); } catch (err) { location.hash = '#/home'; }
      }
      renderRoute();
      // 当天有纪念日时，启动后给出一次提醒。
      window.setTimeout(notifyTodayAnniversaries, 520);
    }, 160);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
