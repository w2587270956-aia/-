(function (global) {
  'use strict';

  var DAY_MS = 86400000;
  var MIN_YEAR = 1900;
  var MAX_YEAR = 2100;
  var TITLE_MAX = 40;
  var NOTES_MAX = 200;
  var MIN_REMIND = -1;
  var MAX_REMIND = 30;
  var DEFAULT_REMIND = 0;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function parseDate(value) {
    var raw = String(value == null ? '' : value).trim();
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1 || day > 31) return null;
    var date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return { year: year, month: month, day: day, stamp: year + '-' + pad2(month) + '-' + pad2(day) };
  }

  function dateStamp(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function todayStamp(now) {
    return dateStamp(now || new Date());
  }

  function formatMonthDay(stamp) {
    var parsed = parseDate(stamp);
    return parsed ? parsed.month + '月' + parsed.day + '日' : '';
  }

  function formatFullDate(stamp) {
    var parsed = parseDate(stamp);
    return parsed ? parsed.year + '年' + parsed.month + '月' + parsed.day + '日' : '';
  }

  function addDays(stamp, days) {
    var parsed = parseDate(stamp);
    if (!parsed) return '';
    var date = new Date(parsed.year, parsed.month - 1, parsed.day + days);
    return dateStamp(date);
  }

  function daysBetween(fromStamp, toStamp) {
    var from = parseDate(fromStamp);
    var to = parseDate(toStamp);
    if (!from || !to) return NaN;
    var a = Date.UTC(from.year, from.month - 1, from.day);
    var b = Date.UTC(to.year, to.month - 1, to.day);
    return Math.round((b - a) / DAY_MS);
  }

  function cleanText(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function cleanRemind(value, fallback) {
    if (value == null || value === '') return fallback;
    var number = Number(value);
    if (!isFinite(number)) return fallback;
    number = Math.round(number);
    if (number < MIN_REMIND) return MIN_REMIND;
    if (number > MAX_REMIND) return MAX_REMIND;
    return number;
  }

  /**
   * 读取存档时的容错规范化：标题或日期无效返回 null，其余字段落到默认值/边界。
   */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var title = cleanText(raw.title);
    if (!title) return null;
    if (title.length > TITLE_MAX) title = title.slice(0, TITLE_MAX);
    var parsed = parseDate(raw.date);
    if (!parsed) return null;
    var notes = String(raw.notes == null ? '' : raw.notes).trim();
    if (notes.length > NOTES_MAX) notes = notes.slice(0, NOTES_MAX);
    return {
      title: title,
      date: parsed.stamp,
      remindDays: cleanRemind(raw.remindDays, DEFAULT_REMIND),
      notes: notes,
      done: Boolean(raw.done)
    };
  }

  /**
   * 保存前的严格校验。
   */
  function validate(input) {
    if (!input || typeof input !== 'object') return { ok: false, error: '请填写待办事项。' };
    var title = cleanText(input.title);
    if (!title) return { ok: false, error: '请填写待办事项。' };
    if (title.length > TITLE_MAX) return { ok: false, error: '待办事项不能超过 ' + TITLE_MAX + ' 个字。' };
    var parsed = parseDate(input.date);
    if (!parsed) return { ok: false, error: '请选择有效的日期。' };
    var remind = input.remindDays == null || input.remindDays === '' ? DEFAULT_REMIND : Number(input.remindDays);
    if (!isFinite(remind) || Math.round(remind) !== remind || remind < MIN_REMIND || remind > MAX_REMIND) {
      return { ok: false, error: '提前通知天数请选择 0–' + MAX_REMIND + ' 天，或不提醒。' };
    }
    var notes = String(input.notes == null ? '' : input.notes).trim();
    if (notes.length > NOTES_MAX) return { ok: false, error: '备注不能超过 ' + NOTES_MAX + ' 个字。' };
    return {
      ok: true,
      value: {
        title: title,
        date: parsed.stamp,
        remindDays: remind,
        notes: notes,
        done: Boolean(input.done)
      }
    };
  }

  /**
   * 下一次提醒信息：已完成、不提醒、日期已过期时返回 null。
   * reminderDate 为应提醒的日期（已进入提醒窗口时按今天提醒）。
   */
  function nextReminder(todo, now) {
    if (!todo || todo.done) return null;
    var remind = todo.remindDays == null ? DEFAULT_REMIND : Number(todo.remindDays);
    if (!isFinite(remind) || remind < 0) return null;
    remind = Math.min(MAX_REMIND, Math.round(remind));
    var parsed = parseDate(todo.date);
    if (!parsed) return null;
    var today = todayStamp(now);
    var daysUntil = daysBetween(today, parsed.stamp);
    if (isNaN(daysUntil) || daysUntil < 0) return null;
    var target = addDays(parsed.stamp, -remind);
    var reminderDate = target < today ? today : target;
    return {
      date: parsed.stamp,
      reminderDate: reminderDate,
      daysUntil: daysUntil,
      inWindow: daysUntil <= remind,
      isReminderDay: reminderDate === today
    };
  }

  /**
   * 处于提醒窗口内的未完成待办（按距离到期天数升序）。
   */
  function reminders(todos, now) {
    var list = [];
    (todos || []).forEach(function (todo) {
      var reminder = nextReminder(todo, now);
      if (!reminder || !reminder.inWindow) return;
      list.push({ todo: todo, reminder: reminder, daysUntil: reminder.daysUntil });
    });
    list.sort(function (a, b) {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return String(a.todo.title).localeCompare(String(b.todo.title), 'zh-Hans-CN');
    });
    return list;
  }

  function status(todo, now) {
    if (!todo) return null;
    if (todo.done) return { done: true, daysUntil: null, overdue: false, isToday: false, label: '已完成' };
    var today = todayStamp(now);
    var days = daysBetween(today, todo.date);
    if (isNaN(days)) return { done: false, daysUntil: null, overdue: false, isToday: false, label: '' };
    if (days < 0) {
      return { done: false, daysUntil: days, overdue: true, isToday: false, label: '已逾期 ' + Math.abs(days) + ' 天' };
    }
    if (days === 0) return { done: false, daysUntil: 0, overdue: false, isToday: true, label: '今天到期' };
    if (days === 1) return { done: false, daysUntil: 1, overdue: false, isToday: false, label: '明天到期' };
    return { done: false, daysUntil: days, overdue: false, isToday: false, label: days + ' 天后到期' };
  }

  /**
   * 待办列表顺序：未完成在前（按日期升序，同日新建在前），已完成在后（最近更新在前）。
   */
  function sortForList(todos) {
    var pending = [];
    var done = [];
    (todos || []).forEach(function (todo) {
      if (todo.done) done.push(todo);
      else pending.push(todo);
    });
    pending.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    done.sort(function (a, b) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
    return pending.concat(done);
  }

  var api = {
    MIN_YEAR: MIN_YEAR,
    MAX_YEAR: MAX_YEAR,
    TITLE_MAX: TITLE_MAX,
    NOTES_MAX: NOTES_MAX,
    MIN_REMIND: MIN_REMIND,
    MAX_REMIND: MAX_REMIND,
    DEFAULT_REMIND: DEFAULT_REMIND,
    parseDate: parseDate,
    todayStamp: todayStamp,
    formatMonthDay: formatMonthDay,
    formatFullDate: formatFullDate,
    addDays: addDays,
    daysBetween: daysBetween,
    normalize: normalize,
    validate: validate,
    nextReminder: nextReminder,
    reminders: reminders,
    status: status,
    sortForList: sortForList
  };

  global.RenmaiTodos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
