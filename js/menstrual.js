(function (global) {
  'use strict';

  var DAY_MS = 86400000;
  var MIN_YEAR = 1900;
  var MAX_YEAR = 2100;
  var MIN_CYCLE = 21;
  var MAX_CYCLE = 45;
  var MIN_PERIOD = 2;
  var MAX_PERIOD = 10;
  var MIN_REMIND = -1;
  var MAX_REMIND = 7;
  var DEFAULT_CYCLE = 28;
  var DEFAULT_PERIOD = 5;
  var DEFAULT_REMIND = 2;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  /**
   * 解析 YYYY-MM-DD 并校验真实存在的公历日期（1900–2100）。
   */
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

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function toInt(value, fallback) {
    var number = Number(value);
    if (!isFinite(number)) return fallback;
    return Math.round(number);
  }

  /**
   * 读取存档时容错规范化：非法日期返回 null，其余字段缺省或越界时落到默认值/边界。
   */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var parsed = parseDate(raw.lastStart);
    if (!parsed) return null;
    var cycle = clamp(toInt(raw.cycleLength, DEFAULT_CYCLE), MIN_CYCLE, MAX_CYCLE);
    var period = clamp(toInt(raw.periodLength, DEFAULT_PERIOD), MIN_PERIOD, MAX_PERIOD);
    if (period >= cycle) period = Math.max(MIN_PERIOD, cycle - 1);
    var remind = raw.remindDays == null ? DEFAULT_REMIND : clamp(toInt(raw.remindDays, DEFAULT_REMIND), MIN_REMIND, MAX_REMIND);
    return {
      lastStart: parsed.stamp,
      cycleLength: cycle,
      periodLength: period,
      remindDays: remind
    };
  }

  /**
   * 保存前的严格校验；成功后返回规范化对象。
   */
  function validate(input, now) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: '请选择上次月经开始日期。' };
    }
    var parsed = parseDate(input.lastStart);
    if (!parsed) return { ok: false, error: '请选择有效的上次月经开始日期。' };
    if (parsed.stamp > todayStamp(now)) {
      return { ok: false, error: '上次月经开始日期不能晚于今天。' };
    }
    var cycle = Number(input.cycleLength == null ? DEFAULT_CYCLE : input.cycleLength);
    if (!isFinite(cycle) || Math.round(cycle) !== cycle || cycle < MIN_CYCLE || cycle > MAX_CYCLE) {
      return { ok: false, error: '周期长度请填写 ' + MIN_CYCLE + '–' + MAX_CYCLE + ' 之间的整数天数。' };
    }
    var period = Number(input.periodLength == null ? DEFAULT_PERIOD : input.periodLength);
    if (!isFinite(period) || Math.round(period) !== period || period < MIN_PERIOD || period > MAX_PERIOD) {
      return { ok: false, error: '经期天数请填写 ' + MIN_PERIOD + '–' + MAX_PERIOD + ' 之间的整数天数。' };
    }
    if (period >= cycle) {
      return { ok: false, error: '经期天数应小于周期长度。' };
    }
    var remind = Number(input.remindDays == null ? DEFAULT_REMIND : input.remindDays);
    if (!isFinite(remind) || Math.round(remind) !== remind || remind < MIN_REMIND || remind > MAX_REMIND) {
      return { ok: false, error: '提前提醒天数请选择 0–7 天，或不提醒。' };
    }
    return {
      ok: true,
      value: {
        lastStart: parsed.stamp,
        cycleLength: cycle,
        periodLength: period,
        remindDays: remind
      }
    };
  }

  function cycleStart(menstrual, index) {
    return addDays(menstrual.lastStart, menstrual.cycleLength * index);
  }

  /**
   * 指定日期的经期状态（仅从上次开始日期起向后推算）。
   * 返回 { state: 'actual' | 'predicted', cycleIndex, dayInPeriod, startDate } 或 null。
   */
  function dayState(menstrual, stamp) {
    if (!menstrual || !parseDate(stamp)) return null;
    var diff = daysBetween(menstrual.lastStart, stamp);
    if (isNaN(diff) || diff < 0) return null;
    var index = Math.floor(diff / menstrual.cycleLength);
    var offset = diff - index * menstrual.cycleLength;
    if (offset >= menstrual.periodLength) return null;
    return {
      state: index === 0 ? 'actual' : 'predicted',
      cycleIndex: index,
      dayInPeriod: offset + 1,
      startDate: cycleStart(menstrual, index)
    };
  }

  /**
   * 下一次（或正在进行的）预计经期。
   * today 正好是预计开始日时 ongoing 为 false、daysUntilStart 为 0。
   */
  function nextPeriod(menstrual, now) {
    if (!menstrual) return null;
    var today = todayStamp(now);
    var diff = daysBetween(menstrual.lastStart, today);
    if (isNaN(diff)) return null;
    if (diff < 0) {
      var first = cycleStart(menstrual, 0);
      return {
        ongoing: false,
        startDate: first,
        endDate: addDays(first, menstrual.periodLength - 1),
        dayInPeriod: 0,
        daysUntilStart: daysBetween(today, first)
      };
    }
    var index = Math.floor(diff / menstrual.cycleLength);
    var offset = diff - index * menstrual.cycleLength;
    var start = cycleStart(menstrual, index);
    if (offset > 0 && offset < menstrual.periodLength) {
      return {
        ongoing: true,
        startDate: start,
        endDate: addDays(start, menstrual.periodLength - 1),
        dayInPeriod: offset + 1,
        daysUntilStart: 0
      };
    }
    if (offset === 0) {
      return {
        ongoing: false,
        startDate: start,
        endDate: addDays(start, menstrual.periodLength - 1),
        dayInPeriod: 0,
        daysUntilStart: 0
      };
    }
    var nextStart = cycleStart(menstrual, index + 1);
    return {
      ongoing: false,
      startDate: nextStart,
      endDate: addDays(nextStart, menstrual.periodLength - 1),
      dayInPeriod: 0,
      daysUntilStart: daysBetween(today, nextStart)
    };
  }

  /**
   * 下一次提醒信息。正在经期时提示窗口顺延到下一个周期。
   * reminderDate 为应当提醒的日期（若已进入提醒窗口但目标日已过，则为今天）。
   */
  function nextReminder(menstrual, now) {
    if (!menstrual || menstrual.remindDays < 0) return null;
    var today = todayStamp(now);
    var next = nextPeriod(menstrual, now);
    if (!next) return null;
    var startDate = next.ongoing ? addDays(next.startDate, menstrual.cycleLength) : next.startDate;
    var target = addDays(startDate, -menstrual.remindDays);
    var reminderDate = target < today ? today : target;
    var daysUntilStart = daysBetween(today, startDate);
    return {
      startDate: startDate,
      endDate: addDays(startDate, menstrual.periodLength - 1),
      reminderDate: reminderDate,
      daysUntilStart: daysUntilStart,
      inWindow: daysUntilStart <= menstrual.remindDays,
      isReminderDay: reminderDate === today
    };
  }

  /**
   * 处于提醒窗口内的联系人列表（按距离经期开始的天数升序）。
   */
  function reminders(contacts, now) {
    var list = [];
    (contacts || []).forEach(function (contact) {
      var menstrual = normalize(contact && contact.menstrual);
      if (!menstrual || menstrual.remindDays < 0) return;
      var reminder = nextReminder(menstrual, now);
      if (!reminder || !reminder.inWindow || reminder.daysUntilStart < 0) return;
      list.push({
        contact: contact,
        menstrual: menstrual,
        reminder: reminder,
        daysUntilStart: reminder.daysUntilStart
      });
    });
    list.sort(function (a, b) {
      if (a.daysUntilStart !== b.daysUntilStart) return a.daysUntilStart - b.daysUntilStart;
      return String(a.contact.name).localeCompare(String(b.contact.name), 'zh-Hans-CN');
    });
    return list;
  }

  /**
   * 某个月每天的经期状态，键为日期数字；用于月历高亮。
   */
  function monthDays(menstrual, year, month) {
    var result = {};
    if (!menstrual || month < 1 || month > 12) return result;
    var total = new Date(year, month, 0).getDate();
    for (var day = 1; day <= total; day += 1) {
      var info = dayState(menstrual, year + '-' + pad2(month) + '-' + pad2(day));
      if (info) result[day] = info;
    }
    return result;
  }

  function countdownLabel(days) {
    if (days <= 0) return '今天';
    if (days === 1) return '明天';
    return days + ' 天后';
  }

  var api = {
    MIN_YEAR: MIN_YEAR,
    MAX_YEAR: MAX_YEAR,
    MIN_CYCLE: MIN_CYCLE,
    MAX_CYCLE: MAX_CYCLE,
    MIN_PERIOD: MIN_PERIOD,
    MAX_PERIOD: MAX_PERIOD,
    MIN_REMIND: MIN_REMIND,
    MAX_REMIND: MAX_REMIND,
    DEFAULT_CYCLE: DEFAULT_CYCLE,
    DEFAULT_PERIOD: DEFAULT_PERIOD,
    DEFAULT_REMIND: DEFAULT_REMIND,
    parseDate: parseDate,
    todayStamp: todayStamp,
    formatMonthDay: formatMonthDay,
    formatFullDate: formatFullDate,
    addDays: addDays,
    daysBetween: daysBetween,
    normalize: normalize,
    validate: validate,
    dayState: dayState,
    nextPeriod: nextPeriod,
    nextReminder: nextReminder,
    reminders: reminders,
    monthDays: monthDays,
    countdownLabel: countdownLabel
  };

  global.RenmaiMenstrual = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
