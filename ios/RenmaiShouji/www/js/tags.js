(function (global) {
  'use strict';

  var TAG_MAX_LENGTH = 20;
  var CONTROL_CHARS = /[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g;

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .normalize('NFKC')
      .replace(CONTROL_CHARS, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * 用于姓名、公司、职位、活动名称等展示字段：整理空白，但保留用户输入的全角标点与大小写。
   */
  function normalizeDisplay(value) {
    return String(value == null ? '' : value)
      .replace(CONTROL_CHARS, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fold(value) {
    return normalizeText(value).toLowerCase();
  }

  /**
   * 性别只接受 男 / 女；其余内容（含旧数据缺失或非法值）一律视为未设置。
   */
  function normalizeGender(value) {
    var cleaned = normalizeDisplay(value);
    if (cleaned === '男' || cleaned.toLowerCase() === 'male') return '男';
    if (cleaned === '女' || cleaned.toLowerCase() === 'female') return '女';
    return '';
  }

  function charLength(value) {
    return Array.from(String(value || '')).length;
  }

  /**
   * 把用户输入整理成可保存的标签文本（保留大小写与原始写法，仅整理空白）。
   */
  function normalizeTag(value) {
    return normalizeText(value);
  }

  function tagKey(value) {
    return fold(value);
  }

  function validateTag(value) {
    var normalized = normalizeTag(value);
    if (!normalized) {
      return { ok: false, value: '', key: '', error: '请输入标签内容。' };
    }
    if (charLength(normalized) > TAG_MAX_LENGTH) {
      return {
        ok: false,
        value: normalized,
        key: tagKey(normalized),
        error: '标签不能超过 ' + TAG_MAX_LENGTH + ' 个字。'
      };
    }
    return { ok: true, value: normalized, key: tagKey(normalized), error: '' };
  }

  function contactField(contact, polarity) {
    return polarity === 'neg' ? 'negativeTags' : 'positiveTags';
  }

  function polarityLabel(polarity) {
    return polarity === 'neg' ? '负向' : '正向';
  }

  /**
   * 汇总所有联系人正在使用的标签。
   * 英文忽略大小写、全角半角统一；同一标签的不同大小写写法归为同一个 key。
   */
  function collectTags(contacts) {
    var map = new Map();
    var order = 0;

    (contacts || []).forEach(function (contact) {
      ['pos', 'neg'].forEach(function (polarity) {
        var field = contactField(contact, polarity);
        var seenInContact = new Set();
        (contact[field] || []).forEach(function (raw) {
          var key = tagKey(raw);
          if (!key || seenInContact.has(key)) return;
          seenInContact.add(key);

          var entry = map.get(key);
          if (!entry) {
            entry = {
              key: key,
              variants: new Map(),
              firstOrder: order++,
              count: 0,
              posCount: 0,
              negCount: 0,
              contactIds: []
            };
            map.set(key, entry);
          }
          var label = normalizeTag(raw);
          entry.variants.set(label, (entry.variants.get(label) || 0) + 1);
          entry.count += 1;
          if (polarity === 'pos') entry.posCount += 1;
          else entry.negCount += 1;
          entry.contactIds.push(contact.id);
        });
      });
    });

    var tags = [];
    map.forEach(function (entry) {
      var label = '';
      var bestCount = -1;
      entry.variants.forEach(function (count, variant) {
        if (count > bestCount) {
          label = variant;
          bestCount = count;
        }
      });
      tags.push({
        key: entry.key,
        label: label,
        count: entry.count,
        posCount: entry.posCount,
        negCount: entry.negCount,
        contactIds: entry.contactIds
      });
    });

    tags.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label, 'zh-Hans-CN');
    });
    return tags;
  }

  function canonicalLabel(contacts, key, fallback) {
    var tags = collectTags(contacts);
    for (var i = 0; i < tags.length; i += 1) {
      if (tags[i].key === key) return tags[i].label;
    }
    return fallback;
  }

  /**
   * 根据当前输入返回已有标签建议与创建新标签的许可。
   * - 只要输入包含关系成立就推荐（不要求从第一个字开始）。
   * - 排除当前联系人已经拥有的标签，避免重复。
   * - 仅在全局没有同名标签时允许创建。
   */
  function suggestTags(contacts, query, options) {
    options = options || {};
    var excludeKeys = new Set((options.excludeKeys || []).map(tagKey));
    var cleaned = normalizeTag(query);
    var queryKey = cleaned.toLowerCase();
    var tags = collectTags(contacts);

    if (!cleaned) {
      return {
        query: '',
        suggestions: [],
        canCreate: false,
        createError: '',
        createLabel: '',
        exactExisting: null,
        duplicate: null
      };
    }

    var exactExisting = null;
    var suggestions = [];
    tags.forEach(function (tag) {
      var isExact = tag.key === queryKey;
      if (isExact) exactExisting = tag;
      if (excludeKeys.has(tag.key)) return;
      if (tag.key.indexOf(queryKey) !== -1) suggestions.push(tag);
    });

    suggestions.sort(function (a, b) {
      var aStarts = a.key.indexOf(queryKey) === 0 ? 0 : 1;
      var bStarts = b.key.indexOf(queryKey) === 0 ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      // 同样以输入片段开头时，更简短凝练的标签优先，避免被长句淹没。
      if (a.key.length !== b.key.length) return a.key.length - b.key.length;
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label, 'zh-Hans-CN');
    });

    var duplicate = exactExisting && excludeKeys.has(exactExisting.key) ? exactExisting : null;
    var validation = validateTag(cleaned);
    var canCreate = !exactExisting && validation.ok;

    return {
      query: cleaned,
      suggestions: suggestions,
      canCreate: canCreate,
      createError: !exactExisting && validation.error ? validation.error : '',
      createLabel: validation.value || cleaned,
      exactExisting: exactExisting,
      duplicate: duplicate
    };
  }

  function hasTag(contact, polarity, rawLabel) {
    var field = contactField(contact, polarity);
    var key = tagKey(rawLabel);
    return (contact[field] || []).some(function (tag) {
      return tagKey(tag) === key;
    });
  }

  function hasTagEitherPolarity(contact, rawLabel) {
    var key = tagKey(rawLabel);
    return ['pos', 'neg'].some(function (polarity) {
      var field = contactField(contact, polarity);
      return (contact[field] || []).some(function (tag) {
        return tagKey(tag) === key;
      });
    });
  }

  /**
   * 返回添加标签后的联系人副本；不会修改传入对象。
   * 同一联系人内，同名标签（忽略大小写与空白）无论正向还是负向都不允许重复。
   */
  function addTag(contact, polarity, rawLabel, allContacts) {
    var validation = validateTag(rawLabel);
    if (!validation.ok) {
      return { ok: false, error: validation.error, contact: contact };
    }
    if (hasTag(contact, polarity, validation.value)) {
      return {
        ok: false,
        error: '「' + validation.value + '」已在该联系人的' + polarityLabel(polarity) + '标签中，无需重复添加。',
        contact: contact
      };
    }
    if (hasTagEitherPolarity(contact, validation.value)) {
      var other = polarity === 'pos' ? 'neg' : 'pos';
      return {
        ok: false,
        error: '「' + validation.value + '」已在该联系人的' + polarityLabel(other) + '标签中，同一联系人不能重复添加同一标签。',
        contact: contact
      };
    }

    var label = canonicalLabel(allContacts || [], validation.key, validation.value);
    var field = contactField(contact, polarity);
    var next = Object.assign({}, contact);
    next[field] = (contact[field] || []).concat(label);
    return { ok: true, label: label, contact: next, error: '' };
  }

  function removeTag(contact, polarity, rawLabel) {
    var key = tagKey(rawLabel);
    var field = contactField(contact, polarity);
    var next = Object.assign({}, contact);
    next[field] = (contact[field] || []).filter(function (tag) {
      return tagKey(tag) !== key;
    });
    return next;
  }

  function matchTags(contact, query) {
    var q = fold(query);
    if (!q) return [];
    var matches = [];
    [['pos', contact.positiveTags], ['neg', contact.negativeTags]].forEach(function (group) {
      (group[1] || []).forEach(function (tag) {
        if (fold(tag).indexOf(q) !== -1) {
          matches.push({ label: tag, polarity: group[0] });
        }
      });
    });
    return matches;
  }

  /**
   * 首页联系人筛选。query 与 tagFilter 同时存在时必须同时满足。
   * tagFilter 结构：{ key, label, polarity: 'pos' | 'neg' }
   */
  function searchContacts(contacts, options) {
    options = options || {};
    var query = normalizeTag(options.query || '');
    var q = query.toLowerCase();
    var tagFilter = options.tagFilter || null;
    var results = [];

    (contacts || []).forEach(function (contact) {
      var reasons = [];
      var seen = new Set();

      function addReason(text, kind, polarity) {
        var group = kind === 'tag' || kind === 'tag-filter' ? 'tag' : kind;
        var id = group + '|' + (polarity || '') + '|' + text;
        if (seen.has(id)) return;
        seen.add(id);
        reasons.push({ text: text, kind: kind, polarity: polarity || null });
      }

      if (tagFilter && tagFilter.key) {
        var field = contactField(contact, tagFilter.polarity);
        var owns = (contact[field] || []).some(function (tag) {
          return tagKey(tag) === tagFilter.key;
        });
        if (!owns) return;
        addReason('标签：' + tagFilter.label, 'tag-filter', tagFilter.polarity);
      }

      if (q) {
        var matched = false;
        if (fold(contact.name).indexOf(q) !== -1) {
          matched = true;
          addReason('姓名：' + contact.name, 'name');
        }
        matchTags(contact, query).forEach(function (tag) {
          matched = true;
          addReason('标签：' + tag.label, 'tag', tag.polarity);
        });
        if (fold(contact.notes).indexOf(q) !== -1) {
          matched = true;
          addReason('备注中包含关键词', 'notes');
        }
        if (fold(contact.company).indexOf(q) !== -1) {
          matched = true;
          addReason('公司：' + contact.company, 'company');
        }
        if (fold(contact.title).indexOf(q) !== -1) {
          matched = true;
          addReason('职位：' + contact.title, 'title');
        }
        if (fold(contact.contact).indexOf(q) !== -1) {
          matched = true;
          addReason('联系方式中包含关键词', 'contact');
        }
        var gender = normalizeGender(contact.gender);
        if (gender && fold(gender).indexOf(q) !== -1) {
          matched = true;
          addReason('性别：' + gender, 'gender');
        }
        (contact.anniversaries || []).forEach(function (anniversary) {
          if (!anniversary) return;
          var dateText = String(anniversary.date || '');
          var dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);
          var monthDay = dateMatch ? (Number(dateMatch[2]) + '月' + Number(dateMatch[3]) + '日') : '';
          var candidates = [
            anniversary.title,
            dateText,
            monthDay,
            dateMatch ? (dateMatch[2] + '-' + dateMatch[3]) : '',
            dateMatch ? (Number(dateMatch[2]) + '/' + Number(dateMatch[3])) : '',
            dateMatch ? (dateMatch[1] + '年' + Number(dateMatch[2]) + '月' + Number(dateMatch[3]) + '日') : ''
          ];
          var hit = candidates.some(function (value) {
            return value && fold(value).indexOf(q) !== -1;
          });
          if (!hit) return;
          matched = true;
          addReason('纪念日：' + (anniversary.title || '纪念日') + (monthDay ? ' · ' + monthDay : ''), 'anniversary');
        });
        if (!matched) return;
      }

      if (!tagFilter && !q) {
        reasons.push({ text: '全部联系人', kind: 'all', polarity: null });
      }

      results.push({ contact: contact, reasons: reasons });
    });

    return results;
  }

  var INDEX_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#';
  var PINYIN_LETTERS = 'ABCDEFGHJKLMNOPQRSTWXYZ';
  var PINYIN_BOUNDARIES = '阿八嚓哒妸发旮哈讥咔垃妈拿噢啪期然撒塌挖昔压匝';
  var SURNAME_INITIALS = {
    '曾': 'Z', '单': 'S', '解': 'X', '仇': 'Q', '区': 'O', '查': 'Z', '覃': 'Q', '翟': 'Z',
    '尉': 'Y', '乐': 'Y', '朴': 'P', '缪': 'M', '秘': 'B', '冼': 'X', '郇': 'X', '乜': 'N',
    '瞿': 'Q', '盖': 'G', '员': 'Y', '种': 'C'
  };

  function comparePinyin(a, b) {
    if (typeof Intl !== 'undefined' && Intl.Collator) {
      if (!comparePinyin.collator) comparePinyin.collator = new Intl.Collator('zh-Hans-CN');
      return comparePinyin.collator.compare(a, b);
    }
    return String(a).localeCompare(String(b), 'zh-Hans-CN');
  }

  /**
   * 取姓名首字母：常见多音姓氏优先按姓氏读音，英文取首字母，中文按拼音边界比较，其余归入 #。
   */
  function nameInitial(name) {
    var text = normalizeDisplay(name);
    if (!text) return '#';
    var first = text.charAt(0);
    if (SURNAME_INITIALS[first]) return SURNAME_INITIALS[first];
    if (/[A-Za-z]/.test(first)) return first.toUpperCase();
    if (!/[\u3400-\u9fff]/.test(first)) return '#';
    for (var i = PINYIN_LETTERS.length - 1; i >= 0; i -= 1) {
      if (comparePinyin(first, PINYIN_BOUNDARIES.charAt(i)) >= 0) return PINYIN_LETTERS.charAt(i);
    }
    return 'A';
  }

  /**
   * 按首字母分组（A–Z 然后 #），组内按姓名与 id 排序。
   */
  function groupContactsByInitial(contacts) {
    var map = {};
    (contacts || []).forEach(function (contact) {
      if (!contact) return;
      var letter = nameInitial(contact.name);
      if (!map[letter]) map[letter] = [];
      map[letter].push(contact);
    });
    var groups = [];
    INDEX_LETTERS.split('').forEach(function (letter) {
      if (!map[letter]) return;
      map[letter].sort(function (a, b) {
        var byName = String(a.name).localeCompare(String(b.name), 'zh-Hans-CN');
        if (byName !== 0) return byName;
        return String(a.id).localeCompare(String(b.id));
      });
      groups.push({ letter: letter, contacts: map[letter] });
    });
    return groups;
  }

  var api = {
    TAG_MAX_LENGTH: TAG_MAX_LENGTH,
    INDEX_LETTERS: INDEX_LETTERS,
    normalizeText: normalizeText,
    normalizeDisplay: normalizeDisplay,
    normalizeGender: normalizeGender,
    normalizeTag: normalizeTag,
    fold: fold,
    tagKey: tagKey,
    charLength: charLength,
    nameInitial: nameInitial,
    groupContactsByInitial: groupContactsByInitial,
    validateTag: validateTag,
    collectTags: collectTags,
    suggestTags: suggestTags,
    addTag: addTag,
    removeTag: removeTag,
    hasTag: hasTag,
    hasTagEitherPolarity: hasTagEitherPolarity,
    searchContacts: searchContacts,
    matchTags: matchTags,
    contactField: contactField,
    polarityLabel: polarityLabel
  };

  global.RenmaiTags = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
