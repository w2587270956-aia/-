(function (global) {
  'use strict';

  var PATHS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    arrowLeft: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    chevronRight: '<path d="m9 5 7 7-7 7"/>',
    chevronDown: '<path d="m5 9 7 7 7-7"/>',
    edit: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="m13.5 6.5 3 3"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7m-8 0 .8 12.5h8.4L17 7"/><path d="M10 11v5m4-5v5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4m8-4v4M3.5 10h17"/>',
    mapPin: '<path d="M12 21s7-5.7 7-11.5a7 7 0 1 0-14 0C5 15.3 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20c.4-3.3 2.8-5.4 6.2-5.4s5.8 2.1 6.2 5.4"/><path d="M16 5.2a3 3 0 0 1 0 5.6M17.8 14.9c2 .6 3.2 2.3 3.5 5.1"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c.6-4 3.4-6.2 7.5-6.2s6.9 2.2 7.5 6.2"/>',
    note: '<path d="M6 3.5h9l4 4V20a.5.5 0 0 1-.5.5h-12A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5Z"/><path d="M14.5 3.5V8H19M9 12h6m-6 4h4.5"/>',
    phone: '<path d="M6.6 3.5h3l1.4 4-2 1.5a13 13 0 0 0 6 6l1.5-2 4 1.4v3c0 1.2-.9 2.1-2.1 2.1C10 19.5 4.5 14 4.5 5.6c0-1.2.9-2.1 2.1-2.1Z"/>',
    building: '<path d="M4 21V6.5L12 3l8 3.5V21M2.5 21h19"/><path d="M8 10h1.5M8 14h1.5M14.5 10H16m-1.5 4H16M10.5 21v-4h3v4"/>',
    briefcase: '<rect x="3" y="7.5" width="18" height="12.5" rx="2.5"/><path d="M9 7.5V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8v1.7M3 12.5h18M12 12.5v2.2"/>',
    sparkles: '<path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z"/><path d="m18.8 15 .7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z"/>',
    alert: '<path d="M12 3.8 21 19.5H3L12 3.8Z"/><path d="M12 9.5v4.7m0 3v.2"/>',
    shield: '<path d="M12 3 4.8 5.8v5.8c0 4.4 3 7.7 7.2 9.4 4.2-1.7 7.2-5 7.2-9.4V5.8L12 3Z"/><path d="M12 8v4.2m0 2.8v.2"/>',
    conflict: '<path d="M7 4 3.5 7.5M3.5 7.5 7 11M3.5 7.5h7.2c2.2 0 3.7 1.2 4.6 3.2"/><path d="m17 13 3.5 3.5M20.5 16.5 17 20M20.5 16.5h-7.2c-2.2 0-3.7-1.2-4.6-3.2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 4 2c-.9.6-1.6 1.1-1.6 2.3"/><circle cx="12" cy="17.2" r=".7" fill="currentColor" stroke="none"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".8" fill="currentColor" stroke="none"/>',
    arrowRight: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    external: '<path d="M14 4h6v6m0-6-9 9"/><path d="M19 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5H10"/>',
    swap: '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4 4-4-4 4-4"/>',
    tag: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.4 1.4 0 0 1-2 0l-8.3-8.3Z"/><circle cx="8" cy="8" r="1.3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.4 2"/>',
    home: '<path d="m3.5 10.8 8.5-7 8.5 7"/><path d="M5.5 9.5V20h13V9.5M9.7 20v-5.8h4.6V20"/>',
    filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
    chevronLeft: '<path d="m15 5-7 7 7 7"/>',
    gift: '<rect x="4" y="9" width="16" height="11" rx="2.2"/><path d="M12 9v11M3.5 9.5h17v3.5h-17zM12 9C10.6 5.9 6.4 5.9 6.4 8.2 6.4 9.5 8.8 9.2 12 9Zm0 0c1.4-3.1 5.6-3.1 5.6-.8 0 1.3-2.4 1-5.6.8Z"/>',
    shuffle: '<path d="M3.5 7h3c4.4 0 5.8 10 10.2 10h3.8"/><path d="m17.6 14 3 3-3 3"/><path d="M3.5 17h3c1.5 0 2.7-1.1 3.8-2.7M13.7 9.7C14.8 8.1 15.8 7 17 7h3.5"/><path d="m17.6 4 3 3-3 3"/>',
    bell: '<path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2.5H4.5L6 16.5Z"/><path d="M10 19.5a2 2 0 0 0 4 0"/>',
    droplet: '<path d="M12 3.5c3.4 4.3 6 7.3 6 10.6a6 6 0 0 1-12 0c0-3.3 2.6-6.3 6-10.6Z"/>',
    todo: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="m8.3 12.2 2.5 2.5 4.9-5.2"/>',
    sparkle: '<path d="m12 4 1.5 4.2L17.8 9.7l-4.3 1.5L12 15.5l-1.5-4.3L6.2 9.7l4.3-1.5L12 4Z"/>'
  };

  function get(name, className) {
    var body = PATHS[name] || PATHS.info;
    var cls = 'icon' + (className ? ' ' + className : '');
    return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  global.RenmaiIcons = { get: get, names: Object.keys(PATHS) };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.RenmaiIcons;
})(typeof window !== 'undefined' ? window : globalThis);
