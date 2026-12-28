(function (global) {
  'use strict';

  var Icons = global.RenmaiIcons;

  var ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ESCAPE_MAP[ch];
    });
  }

  function highlight(text, query) {
    var source = String(text == null ? '' : text);
    var q = String(query || '').trim();
    if (!q) return esc(source);
    var lowerSource = source.toLowerCase();
    var lowerQuery = q.toLowerCase();
    var index = lowerSource.indexOf(lowerQuery);
    if (index === -1) return esc(source);
    return esc(source.slice(0, index)) + '<mark>' + esc(source.slice(index, index + q.length)) + '</mark>' +
      esc(source.slice(index + q.length));
  }

  function hashString(value) {
    var hash = 0;
    var str = String(value || '');
    for (var i = 0; i < str.length; i += 1) {
      hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }

  function initials(name) {
    var chars = Array.from(String(name || '').trim());
    if (!chars.length) return '?';
    var first = chars[0];
    if (/[A-Za-z]/.test(first)) {
      var letters = chars.filter(function (ch) { return /[A-Za-z0-9]/.test(ch); }).slice(0, 2).join('');
      return letters.toUpperCase() || first.toUpperCase();
    }
    return first;
  }

  function avatar(name, seed, sizeClass) {
    var tone = hashString(seed || name) % 6;
    var cls = 'avatar avatar--tone-' + tone + (sizeClass ? ' ' + sizeClass : '');
    return '<span class="' + cls + '" aria-hidden="true">' + esc(initials(name)) + '</span>';
  }

  function parseDateTime(value) {
    var raw = String(value || '').trim();
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(raw);
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var hour = Number(match[4]);
    var minute = Number(match[5]);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
    var date = new Date(year, month - 1, day, hour, minute, 0, 0);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return { date: date, year: year, month: month, day: day, hour: hour, minute: minute };
  }

  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function formatDateTime(value, options) {
    options = options || {};
    var parsed = parseDateTime(value);
    if (!parsed) return '';
    var time = String(parsed.hour).padStart(2, '0') + ':' + String(parsed.minute).padStart(2, '0');
    if (options.short) {
      return parsed.year + '年' + parsed.month + '月' + parsed.day + '日 ' + time;
    }
    return parsed.year + '年' + parsed.month + '月' + parsed.day + '日 ' + WEEKDAYS[parsed.date.getDay()] + ' ' + time;
  }

  function isPast(value) {
    var parsed = parseDateTime(value);
    if (!parsed) return false;
    return parsed.date.getTime() < Date.now();
  }

  function nowDateTimeValue() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
      'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function greeting() {
    var hour = new Date().getHours();
    if (hour < 6) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 13) return '中午好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }

  // ---------- Toast ----------
  var toastTimer = null;

  function toast(message, type) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var tone = type === 'error' ? 'error' : (type === 'info' ? 'info' : 'success');
    var icon = tone === 'error' ? 'alert' : (tone === 'info' ? 'info' : 'check');
    root.innerHTML =
      '<div class="toast toast--' + tone + '" role="' + (tone === 'error' ? 'alert' : 'status') + '">' +
        '<span class="toast-icon">' + Icons.get(icon) + '</span>' +
        '<span class="toast-text">' + esc(message) + '</span>' +
      '</div>';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      root.innerHTML = '';
      toastTimer = null;
    }, tone === 'error' ? 4200 : 2600);
  }

  function clearToast() {
    var root = document.getElementById('toast-root');
    if (root) root.innerHTML = '';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = null;
  }

  // ---------- Dialog / bottom sheet ----------
  var activeDialog = null;

  function focusableIn(container) {
    return Array.prototype.slice.call(container.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(function (el) {
      return el.offsetParent !== null || el === document.activeElement;
    });
  }

  function closeDialog(result) {
    if (!activeDialog) return;
    var current = activeDialog;
    activeDialog = null;
    document.removeEventListener('keydown', current.onKeydown, true);
    current.root.innerHTML = '';
    current.root.classList.remove('is-open');
    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
    if (current.previousFocus && typeof current.previousFocus.focus === 'function' && document.contains(current.previousFocus)) {
      try { current.previousFocus.focus({ preventScroll: true }); } catch (err) { current.previousFocus.focus(); }
    }
    if (typeof current.onClose === 'function') current.onClose(result);
  }

  /**
   * 打开底部弹层 / 确认对话框。container 是弹层主体 HTML。
   * 支持 [data-dialog-close] 关闭；返回 { root, close, sheet }。
   */
  function openDialog(options) {
    options = options || {};
    var root = document.getElementById('overlay-root');
    if (!root) return null;
    if (activeDialog) closeDialog();
    clearToast();

    var previousFocus = document.activeElement;
    root.innerHTML =
      '<div class="overlay" data-overlay>' +
        '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="' + esc(options.labelledBy || 'sheet-title') + '" tabindex="-1">' +
          '<div class="sheet-grip" aria-hidden="true"></div>' +
          options.html +
        '</div>' +
      '</div>';
    root.classList.add('is-open');
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');

    var overlay = root.querySelector('[data-overlay]');
    var sheet = root.querySelector('.sheet');

    function onKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog('dismiss');
        return;
      }
      if (event.key !== 'Tab') return;
      var items = focusableIn(sheet);
      if (!items.length) {
        event.preventDefault();
        sheet.focus();
        return;
      }
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    activeDialog = {
      root: root,
      sheet: sheet,
      previousFocus: previousFocus,
      onKeydown: onKeydown,
      onClose: options.onClose
    };

    // 只有按下动作也发生在遮罩上时才关闭弹层，避免长按卡片后手指抬起产生的合成点击误关弹层。
    var overlayPointerDown = false;
    overlay.addEventListener('pointerdown', function (event) {
      overlayPointerDown = event.target === overlay;
    });
    overlay.addEventListener('click', function (event) {
      if (event.target !== overlay) return;
      if (!overlayPointerDown) {
        overlayPointerDown = false;
        return;
      }
      overlayPointerDown = false;
      closeDialog('dismiss');
    });
    root.querySelectorAll('[data-dialog-close]').forEach(function (button) {
      button.addEventListener('click', function () {
        closeDialog(button.getAttribute('data-dialog-close') || 'close');
      });
    });
    document.addEventListener('keydown', onKeydown, true);

    var initial = sheet.querySelector('[data-autofocus]') || sheet;
    setTimeout(function () {
      if (!activeDialog || activeDialog.sheet !== sheet) return;
      try { initial.focus({ preventScroll: true }); } catch (err) { initial.focus(); }
    }, 40);

    if (typeof options.onMount === 'function') options.onMount(sheet, closeDialog);

    return {
      root: root,
      sheet: sheet,
      close: function (result) { closeDialog(result); }
    };
  }

  function confirmDialog(options) {
    options = options || {};
    return new Promise(function (resolve) {
      var tone = options.tone === 'danger' ? 'danger' : 'primary';
      var icon = options.icon || (tone === 'danger' ? 'trash' : 'help');
      var html =
        '<div class="dialog-head">' +
          '<button type="button" class="icon-btn dialog-close" data-dialog-close="cancel" aria-label="关闭">' + Icons.get('close') + '</button>' +
        '</div>' +
        '<div class="dialog-body">' +
          '<div class="dialog-icon dialog-icon--' + tone + '">' + Icons.get(icon) + '</div>' +
          '<h2 class="dialog-title" id="confirm-title">' + esc(options.title || '请确认') + '</h2>' +
          '<p class="dialog-message">' + esc(options.message || '') + '</p>' +
        '</div>' +
        '<div class="dialog-actions">' +
          '<button type="button" class="btn btn-secondary" data-dialog-close="cancel" data-autofocus>' + esc(options.cancelText || '取消') + '</button>' +
          '<button type="button" class="btn ' + (tone === 'danger' ? 'btn-danger' : 'btn-primary') + '" data-confirm-ok>' + esc(options.confirmText || '确认') + '</button>' +
        '</div>';

      openDialog({
        html: html,
        labelledBy: 'confirm-title',
        onClose: function (result) { resolve(result === 'confirm'); },
        onMount: function (sheet, close) {
          sheet.querySelector('[data-confirm-ok]').addEventListener('click', function () {
            close('confirm');
          });
        }
      });
    });
  }

  function closeTopDialog() {
    if (activeDialog) closeDialog('dismiss');
  }

  function hasOpenDialog() {
    return Boolean(activeDialog);
  }

  var UI = {
    esc: esc,
    highlight: highlight,
    initials: initials,
    avatar: avatar,
    hashString: hashString,
    parseDateTime: parseDateTime,
    formatDateTime: formatDateTime,
    isPast: isPast,
    nowDateTimeValue: nowDateTimeValue,
    greeting: greeting,
    toast: toast,
    clearToast: clearToast,
    openDialog: openDialog,
    closeTopDialog: closeTopDialog,
    hasOpenDialog: hasOpenDialog,
    confirm: confirmDialog
  };

  global.RenmaiUI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
