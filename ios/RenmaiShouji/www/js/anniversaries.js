(function (global) {
  'use strict';

  var MIN_YEAR = 1900;
  var MAX_YEAR = 2100;
  var DAY_MS = 86400000;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  /**
   * 解析 YYYY-MM-DD 并校验真实存在的公历日期。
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

  function normalizeDate(value) {
    var parsed = parseDate(value);
    return parsed ? parsed.stamp : '';
  }

  function dateStamp(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function todayStamp(now) {
    return dateStamp(now || new Date());
  }

  function formatMonthDay(value) {
    var parsed = parseDate(value);
    return parsed ? parsed.month + '月' + parsed.day + '日' : '';
  }

  function formatFullDate(value) {
    var parsed = parseDate(value);
    return parsed ? parsed.year + '年' + parsed.month + '月' + parsed.day + '日' : '';
  }

  function formatYearMonth(year, month) {
    return year + '年' + month + '月';
  }

  function daysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  /**
   * 返回某个纪念日在指定年份的提醒日期（本地时间零点）。
   * 2 月 29 日在平年按 2 月 28 日提醒；纪念日原始年份之前不提醒。
   */
  function occurrenceInYear(value, year) {
    var parsed = parseDate(value);
    if (!parsed || year < parsed.year) return null;
    var day = parsed.day;
    if (parsed.month === 2 && parsed.day === 29 && daysInMonth(year, 2) === 28) day = 28;
    return new Date(year, parsed.month - 1, day);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function daysBetween(fromDate, toDate) {
    var a = Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    var b = Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
    return Math.round((b - a) / DAY_MS);
  }

  /**
   * 下一次提醒日期。若原始日期在未来，则不会提前到原始年份之前提醒。
   */
  function nextOccurrence(value, fromDate) {
    var parsed = parseDate(value);
    if (!parsed) return null;
    var base = startOfDay(fromDate || new Date());
    var year = Math.max(base.getFullYear(), parsed.year);
    var occurrence = occurrenceInYear(value, year);
    if (!occurrence) return null;
    if (occurrence.getTime() < base.getTime()) {
      year += 1;
      occurrence = occurrenceInYear(value, year);
    }
    if (!occurrence) return null;
    var days = daysBetween(base, occurrence);
    return {
      date: occurrence,
      year: occurrence.getFullYear(),
      month: occurrence.getMonth() + 1,
      day: occurrence.getDate(),
      stamp: dateStamp(occurrence),
      days: days,
      isToday: days === 0
    };
  }

  function matchesDate(value, year, month, day) {
    var parsed = parseDate(value);
    if (!parsed || year < parsed.year) return false;
    if (parsed.month !== month) return false;
    var observedDay = parsed.day;
    if (parsed.month === 2 && parsed.day === 29 && daysInMonth(year, 2) === 28) observedDay = 28;
    return observedDay === day;
  }

  function sortEntries(a, b) {
    if (a.days !== b.days) return a.days - b.days;
    var byName = String(a.contact.name).localeCompare(String(b.contact.name), 'zh-Hans-CN');
    if (byName !== 0) return byName;
    var byTitle = String(a.anniversary.title).localeCompare(String(b.anniversary.title), 'zh-Hans-CN');
    if (byTitle !== 0) return byTitle;
    return String(a.anniversary.date).localeCompare(String(b.anniversary.date));
  }

  /**
   * 所有联系人中在指定日期（默认今天）提醒的纪念日。
   */
  function entriesOnDate(contacts, year, month, day) {
    var entries = [];
    (contacts || []).forEach(function (contact) {
      (contact.anniversaries || []).forEach(function (anniversary) {
        if (!anniversary || !matchesDate(anniversary.date, year, month, day)) return;
        entries.push({
          contact: contact,
          anniversary: anniversary,
          days: 0,
          isToday: true,
          date: year + '-' + pad2(month) + '-' + pad2(day)
        });
      });
    });
    entries.sort(function (a, b) {
      var byName = String(a.contact.name).localeCompare(String(b.contact.name), 'zh-Hans-CN');
      if (byName !== 0) return byName;
      return String(a.anniversary.title).localeCompare(String(b.anniversary.title), 'zh-Hans-CN');
    });
    return entries;
  }

  function todayEntries(contacts, now) {
    var base = now || new Date();
    return entriesOnDate(contacts, base.getFullYear(), base.getMonth() + 1, base.getDate());
  }

  /**
   * 全部即将到来的纪念日，按距离今天的天数升序。
   */
  function upcoming(contacts, fromDate) {
    var entries = [];
    (contacts || []).forEach(function (contact) {
      (contact.anniversaries || []).forEach(function (anniversary) {
        var next = nextOccurrence(anniversary.date, fromDate);
        if (!next) return;
        entries.push({
          contact: contact,
          anniversary: anniversary,
          next: next,
          days: next.days,
          isToday: next.isToday
        });
      });
    });
    entries.sort(sortEntries);
    return entries;
  }

  /**
   * 单个联系人的纪念日，附带下一次提醒信息。
   */
  function forContact(contact, fromDate) {
    return (contact && contact.anniversaries ? contact.anniversaries : []).map(function (anniversary) {
      return { contact: contact, anniversary: anniversary, next: nextOccurrence(anniversary.date, fromDate) };
    }).sort(function (a, b) {
      var da = a.next ? a.next.days : 999999;
      var db = b.next ? b.next.days : 999999;
      if (da !== db) return da - db;
      return String(a.anniversary.title).localeCompare(String(b.anniversary.title), 'zh-Hans-CN');
    });
  }

  function countdownLabel(days) {
    if (days === 0) return '今天';
    if (days === 1) return '明天';
    return days + ' 天后';
  }

  function relativeLabel(days) {
    if (days === 0) return '就是今天';
    if (days === 1) return '还有 1 天';
    return '还有 ' + days + ' 天';
  }

  var api = {
    MIN_YEAR: MIN_YEAR,
    MAX_YEAR: MAX_YEAR,
    parseDate: parseDate,
    normalizeDate: normalizeDate,
    dateStamp: dateStamp,
    todayStamp: todayStamp,
    formatMonthDay: formatMonthDay,
    formatFullDate: formatFullDate,
    formatYearMonth: formatYearMonth,
    daysInMonth: daysInMonth,
    occurrenceInYear: occurrenceInYear,
    nextOccurrence: nextOccurrence,
    matchesDate: matchesDate,
    entriesOnDate: entriesOnDate,
    todayEntries: todayEntries,
    upcoming: upcoming,
    forContact: forContact,
    countdownLabel: countdownLabel,
    relativeLabel: relativeLabel
  };

  global.RenmaiAnniversaries = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
