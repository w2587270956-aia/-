(function (global) {
  'use strict';

  var Tags = global.RenmaiTags;
  if (!Tags && typeof require === 'function') {
    Tags = require('./tags.js');
  }

  /**
   * 含不确定表述的标签不参与自动推导与冲突判断。
   * 这是有意保守的设计：宁可交给人工确认，也不把猜测当成结论。
   */
  var UNCERTAIN_PATTERN = /可能|也许|大概|或许|好像|似乎|不太确定|不确定|说不准|看情况|视情况|偶尔|有时|有时候|分情况|待确认|因人而异|maybe|perhaps|possibly|probably|sometimes|occasionally|unsure|not sure|it depends|might/i;

  /**
   * 相对偏好轴：同一轴上的不同主题可以提示“需要人工确认”，
   * 但只有“同一主题、一正一负”才会被列为明确冲突。
   */
  var AXES = {
    atmosphere: { label: '环境氛围', poles: { quiet: '安静', lively: '热闹' } },
    planning: { label: '计划与变化', poles: { structured: '按计划与规则', flexible: '灵活即兴' } },
    timeOfDay: { label: '作息时段', poles: { morning: '上午', night: '夜间' } }
  };

  /**
   * 显式规则表。
   * - pos / neg 匹配标签文字本身所表达的方向，而不是直接信任标签所在分类。
   * - 同一主题内，neg 模式优先于 pos 模式（例如“不喜欢安静”只按负向处理）。
   * - fallback 主题仅在没有任何具体主题命中时启用，避免“擅长沟通”抢占具体沟通场景。
   */
  var RULES = [
    {
      id: 'quiet',
      label: '安静环境',
      axis: 'atmosphere',
      pole: 'quiet',
      pos: [
        /(喜欢|偏爱|享受|需要|适合|习惯|更愿意|倾向于|偏好).{0,6}(安静|清静|低干扰|静谧)/,
        /^(安静|喜静|爱安静|安静环境|安静场合|喜欢清静)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不能接受|不适应|不习惯|不需要|避免|无法在|不能在|难以在|很难在).{0,8}(安静|清静|静谧)/,
        /(安静|清静|静谧).{0,6}(让我|使人|令人)?(紧张|焦虑|压抑|不自在|不舒服|害怕|心慌)/,
        /太安静.{0,4}(不舒服|不自在|尴尬|压抑|冷清)/
      ],
      canDo: '可安排安静、低干扰的时段或空间，便于专注交流。',
      caution: '避免长时间处于安静或过于冷清的环境，可准备背景音乐或轻松话题。',
      conflictTitle: '活动环境偏好可能不一致'
    },
    {
      id: 'lively',
      label: '热闹氛围',
      axis: 'atmosphere',
      pole: 'lively',
      pos: [
        /(喜欢|偏爱|享受|需要|适合|习惯|更愿意|倾向于|偏好).{0,6}(热闹|闹腾|人气旺|喜庆)/,
        /^(爱热闹|喜热闹|热闹型)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不能接受|不适应|不习惯|不需要|避免|远离).{0,8}(热闹|闹腾|吵闹|喧嚣|嘈杂|喧闹)/,
        /(热闹|吵闹|喧嚣|嘈杂|闹腾).{0,6}(让我|使人|令人)?(累|疲惫|头晕|头疼|不舒服|不自在|焦虑|紧张|消耗)/,
        /^怕吵$/
      ],
      canDo: '可安排互动性强的环节，如集体用餐、破冰游戏或小组活动。',
      caution: '控制人数、音量与时长，避免强制参与热闹的集体环节。',
      conflictTitle: '热闹氛围的接受度可能不一致'
    },
    {
      id: 'one_on_one',
      label: '一对一沟通',
      pos: [
        /(擅长|喜欢|偏爱|享受|适合|习惯|更愿意|倾向于|偏好).{0,6}(一对一|1对1|单独交流|单独聊聊|单独聊天|单独沟通|单独见面|深度交流|深度沟通|面谈)/i
      ],
      neg: [
        /(不擅长|不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不能接受|不习惯|不适应|避免|回避).{0,8}(一对一|1对1|单独交流|单独相处|单独见面|单独聊天|单独沟通|深度交流|深度沟通|面谈)/i,
        /(一对一|单独相处|单独见面).{0,6}(尴尬|紧张|不自在|有压力|累|不舒服)/
      ],
      canDo: '适合安排一对一交流或小范围深度沟通。',
      caution: '尽量采用多人或书面沟通，避免长时间单独相处带来的压力。',
      conflictTitle: '一对一交流的安排可能不合适'
    },
    {
      id: 'public_speaking',
      label: '当众表达',
      pos: [
        /(擅长|喜欢|偏爱|享受|适合|习惯|愿意|更愿意|不怵|不怕).{0,6}(公开表达|公开演讲|演讲|主持|路演|当众发言|当众表达|上台|宣讲|做分享|公开分享)/,
        /^(擅长公开表达|喜欢演讲|擅长演讲|擅长主持)$/
      ],
      neg: [
        /(不擅长|不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|避免|回避|不敢|怕|不习惯|不适应).{0,8}(公开表达|公开演讲|演讲|主持|路演|当众发言|当众表达|上台|宣讲|被注视|成为焦点|公开发言)/,
        /(当众|公开|上台|站在人前).{0,8}(紧张|焦虑|害怕|发抖|不自在|有压力|尴尬|怯场)/,
        /^怯场$/
      ],
      canDo: '可邀请其承担主持、分享、汇报或对外表达的角色。',
      caution: '避免临时点名或强制上台，可提前提供书面提纲、小范围表达的机会。',
      conflictTitle: '当众表达的参与方式可能不一致'
    },
    {
      id: 'phone',
      label: '电话沟通',
      pos: [
        /(擅长|喜欢|偏爱|享受|适合|习惯|更愿意|倾向于|偏好|不介意).{0,6}(电话|通话|语音沟通|打电话)/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|不擅长|不习惯|不适应|避免|回避|不方便|无法|不能|不愿意|不想).{0,8}(电话|通话|语音沟通|打电话)/,
        /(电话|通话).{0,6}(焦虑|紧张|不自在|有压力|不方便)/
      ],
      canDo: '需要快速确认的事项，可优先考虑电话或语音沟通。',
      caution: '涉及电话或语音的环节尽量提前说明，优先用文字沟通并给对方准备时间。',
      conflictTitle: '电话沟通的安排可能不合适'
    },
    {
      id: 'written',
      label: '文字沟通',
      pos: [
        /(擅长|喜欢|偏爱|享受|适合|习惯|更愿意|倾向于|偏好).{0,6}(文字沟通|文字交流|文字表达|书面沟通|书面表达|写邮件|发邮件|发消息|用微信|微信沟通|打字|邮件沟通)/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|不擅长|不习惯|不适应|避免|回避|不愿意|不想|很少).{0,8}(文字沟通|文字交流|文字表达|书面沟通|书面表达|写邮件|发邮件|发消息|用微信|微信沟通|打字|邮件沟通|回消息|回信息)/,
        /(文字|书面|邮件|消息).{0,6}(焦虑|压力|不自在|说不清)/
      ],
      canDo: '适合承担会议纪要、方案撰写或需要清晰文字记录的环节。',
      caution: '重要事项尽量提供文字材料，避免只靠口头或即时消息催促。',
      conflictTitle: '文字沟通的预期可能不一致'
    },
    {
      id: 'direct',
      label: '直接沟通',
      pos: [
        /(喜欢|偏爱|习惯|擅长|更愿意|倾向于|偏好|希望|接受|欢迎|不排斥).{0,6}(直接沟通|直接表达|有话直说|直来直去|直接指出|直接反馈|坦诚沟通|坦率沟通|直接说|当面沟通)/,
        /(说话|表达|沟通).{0,2}(直接|坦率|直率|直白)/,
        /^(直接沟通|直来直去)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不能接受|不习惯|不适应|避免|回避).{0,8}(直接沟通|直接表达|直来直去|太直接|过于直接|直接指出|直接反馈|直接批评|当面批评|被批评|批评|直白|尖锐|强硬)/,
        /(直接|尖锐|强硬|直白).{0,6}(让我|使人|令人)?(不舒服|有压力|紧张|受伤|反感|难堪)/,
        /(需要|希望|更愿意|更习惯).{0,6}(委婉|含蓄|私下沟通|私下反馈|温和表达)/,
        /^怕冲突$/
      ],
      canDo: '沟通时可开门见山、清楚说明目标与分工，提升效率。',
      caution: '反馈尽量私下、具体、对事不对人，避免当众直接批评或高压表达。',
      conflictTitle: '沟通的直接程度可能不一致'
    },
    {
      id: 'small_talk',
      label: '寒暄闲聊',
      pos: [
        /(擅长|喜欢|偏爱|享受|愿意|不排斥|善于|习惯).{0,6}(寒暄|闲聊|客套|破冰|small talk)/i,
        /(寒暄|闲聊|破冰).{0,4}(让我|使人)?(放松|自在|拉近距离|快速熟悉)/
      ],
      neg: [
        /(不擅长|不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|避免|回避|不习惯|不适应).{0,8}(寒暄|闲聊|客套|破冰|small talk)/i,
        /(寒暄|闲聊|客套).{0,6}(尴尬|紧张|不自在|消耗|没话找话|有压力)/
      ],
      canDo: '可请其协助破冰、介绍彼此，帮助现场气氛自然起来。',
      caution: '减少强制寒暄和没话找话的环节，可用具体议题帮助大家进入交流。',
      conflictTitle: '寒暄闲聊的安排可能不太合适'
    },
    {
      id: 'social',
      label: '社交与陌生人',
      pos: [
        /(擅长|喜欢|偏爱|享受|愿意|适合|习惯|不排斥).{0,6}(社交|认识新朋友|结交新朋友|结识新朋友|陌生人|生人|大型聚会|大型活动|集体活动|人多的场合|人多的活动|应酬)/,
        /^(社牛|社交达人|喜欢交朋友)$/
      ],
      neg: [
        /(不擅长|不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不适应|不习惯|避免|回避|社恐).{0,8}(社交|认识新朋友|结交新朋友|结识新朋友|陌生人|生人|大型聚会|大型活动|集体活动|人多的场合|人多的活动|人多的地方|应酬)/,
        /(社交|陌生人|生人|大型聚会|大型活动|集体活动|人多的场合|人多的地方).{0,6}(紧张|焦虑|不自在|消耗|有压力|累|不舒服|害怕)/,
        /^(社恐|社交恐惧|有点社恐|轻微社恐)$/
      ],
      canDo: '可邀请其协助接待、结识新朋友或带动跨圈层交流。',
      caution: '避免强制参加大型社交或陌生人破冰，可安排熟悉的人陪同、小范围先交流。',
      conflictTitle: '社交强度的偏好可能不一致'
    },
    {
      id: 'morning',
      label: '上午时段',
      axis: 'timeOfDay',
      pole: 'morning',
      pos: [
        /(喜欢|偏爱|习惯|擅长|适合|更愿意|倾向于|偏好).{0,6}(早起|早上|上午|清晨|早晨)/,
        /(早上|上午|清晨|早晨).{0,6}(效率高|状态好|精神好|头脑清醒|精力充沛|注意力集中)/,
        /^(早起型|晨型人|习惯早起|喜欢早起|喜欢上午|上午效率高)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|抗拒|排斥|受不了|不习惯|不适应|避免|无法|不能|起不来|不擅长).{0,8}(早起|早上|上午|清晨|早晨)/,
        /(早上|上午|清晨|早晨).{0,6}(状态差|没精神|效率低|起不来|犯困|不清醒|不在状态|不适合|打不起精神)/,
        /^起不来$/
      ],
      canDo: '需要清醒专注的环节可优先安排在上午，并尊重其早睡早起的节奏。',
      caution: '重要环节尽量避开清晨或上午，或提前确认对方方便的时间。',
      conflictTitle: '上午时段的安排可能不合适'
    },
    {
      id: 'night',
      label: '夜间时段',
      axis: 'timeOfDay',
      pole: 'night',
      pos: [
        /(喜欢|偏爱|习惯|擅长|适合|更愿意|倾向于|偏好).{0,6}(熬夜|晚上|夜间|深夜|夜里|夜晚)/,
        /(晚上|夜间|深夜|夜里|夜晚).{0,6}(效率高|状态好|精神好|头脑清醒|有灵感|专注)/,
        /^(夜猫子|夜型人|喜欢熬夜|喜欢晚上)$/
      ],
      neg: [
        /(从不|不|不能|无法|避免|拒绝|不想).{0,2}熬夜/,
        /(不喜欢|不爱|讨厌|反感|害怕|抗拒|排斥|受不了|不习惯|不适应|避免|无法|不能|不想).{0,8}(晚上|夜间|深夜|夜里|夜晚)/,
        /(晚上|夜间|深夜|夜里|夜晚).{0,6}(状态差|没精神|效率低|犯困|不适合|打不起精神)/,
        /(需要|必须|坚持).{0,4}早睡/,
        /^(不熬夜|不能熬夜|需要早睡|习惯早睡)$/
      ],
      canDo: '需要创意或深度讨论的环节可考虑安排在晚间，并提前确认结束时间。',
      caution: '避免安排过晚或熬夜的环节，重要事项尽量放在白天并按时结束。',
      conflictTitle: '夜间时段的安排可能不合适'
    },
    {
      id: 'spontaneity',
      label: '即兴与临时变化',
      axis: 'planning',
      pole: 'flexible',
      pos: [
        /(喜欢|偏爱|享受|擅长|适应|习惯|不介意|愿意|接受|更愿意|倾向于).{0,6}(即兴|临时安排|临时变化|临时调整|随机应变|说走就走|变化|灵活)/,
        /^(随性|灵活|适应变化|喜欢变化|即兴型)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不能接受|不习惯|不适应|避免|需要|必须|希望|更愿意|倾向于).{0,8}(临时变化|临时安排|临时改动|突发安排|临时通知|临时改|提前计划|提前安排|提前知道|计划外|变来变去)/,
        /(即兴|临时变化|临时安排|计划外|突发情况|临时改).{0,6}(焦虑|紧张|不安|不舒服|有压力|措手不及|不适应|累)/,
        /^(需要提前计划|需要提前安排|提前计划|计划型|按计划行事)$/
      ],
      canDo: '可保留一定的即兴空间和备选方案，适合灵活调整的小范围活动。',
      caution: '尽量提前给出时间、地点和流程，变更时尽早通知并说明原因。',
      conflictTitle: '对临时变化的接受度可能不同'
    },
    {
      id: 'structure',
      label: '规则与流程',
      axis: 'planning',
      pole: 'structured',
      pos: [
        /(喜欢|偏爱|习惯|擅长|适应|重视|倾向于|更愿意|偏好|享受|愿意).{0,6}(按流程|流程|规则|提前计划|提前安排|提前规划|做计划|列计划|定计划|计划性|有条理|确定性|按部就班)/,
        /(重视|看重|注重).{0,4}(计划|规划|规则|流程|秩序|条理)/,
        /^(计划性强|守规则|有条理|重流程|按部就班|流程控)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不能接受|不习惯|不适应|避免|不愿意|不想).{0,8}(被?规则|流程|条条框框|计划|约束|束缚|按部就班)/,
        /(规则|流程|条条框框|计划|约束|束缚).{0,6}(束缚|限制|压抑|死板|繁琐|让人累|不自在|不舒服|反感)/,
        /^讨厌规则$/,
        /^不喜欢被管束$/
      ],
      canDo: '提前给出清晰流程、分工和时间表，帮助活动有序推进。',
      caution: '减少不必要的条条框框，只保留关键规则，并允许参与者提出调整建议。',
      conflictTitle: '对规则流程的期待可能不同'
    },
    {
      id: 'punctuality',
      label: '守时与执行计划',
      pos: [
        /(守时|准时|重视时间|时间观念强|按计划执行|执行力强|说到做到|(?:从不|很少|极少|不会|不)迟到)/
      ],
      neg: [
        /(不守时|不准时|经常迟到|常常迟到|容易迟到|习惯性迟到|总是迟到|老是迟到|总迟到|老迟到|爱迟到|频繁迟到|不擅长按计划执行|难以按计划执行|无法按计划执行|不按计划执行|计划执行差|时间观念弱|时间观念差|没有时间观念|缺乏时间观念|执行力弱|执行力差|爱拖延|经常拖延|习惯性拖延|容易拖延|总是拖延|拖延严重|有拖延习惯)/,
        /^迟到$/
      ],
      canDo: '可请其协助把控时间节点、提醒进度，或负责需要按计划推进的环节。',
      caution: '时间节点尽量明确并留出缓冲，提前提醒关键安排，避免依赖临时赶工。',
      conflictTitle: '时间安排与执行节奏可能需要协调'
    },
    {
      id: 'detail',
      label: '细节与准确性',
      pos: [
        /(注重|重视|关注|擅长|喜欢|偏爱|留心|在意|善于).{0,6}(细节|校对|核查|检查|准确性|精确)/,
        /(细心|细致|一丝不苟|严谨|细节控|细节导向)/
      ],
      neg: [
        /(不注重|不重视|不注意|不关注|不擅长|不喜欢|不爱|讨厌|反感|害怕|忽略|忽视|容易忽略|容易忽视).{0,6}(细节|校对|核查|检查|准确性|精确)/,
        /(粗心|马虎|粗枝大叶|不拘细节|不善细节|容易出错|丢三落四)/
      ],
      canDo: '可请其协助校对材料、核对名单或负责需要准确性的细节。',
      caution: '关键细节尽量书面确认，并预留检查时间，避免因小疏漏影响整体安排。',
      conflictTitle: '对细节与准确性的期待可能不同'
    },
    {
      id: 'decision',
      label: '快速决策',
      pos: [
        /(果断|擅长|喜欢|偏爱|习惯|倾向|更愿意|愿意|善于).{0,6}(快速决策|快速决定|当场决定|当场拍板|迅速决定|马上决定|做决定|拍板)/,
        /^(果断|决策果断|行动派|喜欢拍板)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|不擅长|不习惯|不适应|避免|需要|希望|倾向于|更愿意).{0,8}(仓促决定|仓促做决定|当场决定|当场拍板|马上决定|快速决定|立刻决定|立刻拍板|时间考虑|考虑清楚|想清楚)/,
        /(决策|做决定|决定).{0,6}(犹豫|纠结|缓慢|需要时间|有压力|焦虑)/,
        /^(犹豫不决|选择困难|需要时间考虑|不喜欢仓促决定)$/
      ],
      canDo: '需要推进节奏时，可请其协助梳理选项、推动形成结论。',
      caution: '重要决定尽量提前给背景材料并预留考虑时间，避免现场仓促拍板。',
      conflictTitle: '决策节奏可能不一致'
    },
    {
      id: 'teamwork',
      label: '团队协作',
      pos: [
        /(擅长|喜欢|偏爱|享受|愿意|重视|善于|习惯).{0,6}(团队协作|团队合作|团队配合|合作|协作|集体讨论|头脑风暴)/,
        /^(合群|团队型|擅长合作)$/
      ],
      neg: [
        /(不擅长|不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|无法接受|不习惯|不适应|避免|回避|更喜欢|更愿意|更习惯|倾向于|偏好).{0,8}(团队协作|团队合作|团队配合|团队|合作|协作|集体讨论|头脑风暴|独立工作|独自工作|一个人工作)/,
        /^(独行侠|独立型)$/
      ],
      canDo: '适合安排需要共同讨论、分工协作的环节，如小组任务或头脑风暴。',
      caution: '尊重独立工作的空间，可把任务拆清后让其在合适的时间单独完成。',
      conflictTitle: '协作方式的偏好可能不同'
    },
    {
      id: 'outdoor',
      label: '户外与运动',
      pos: [
        /(喜欢|热爱|偏爱|享受|习惯|擅长|适合|不排斥|愿意|更愿意|倾向于|偏好).{0,6}(户外|运动|徒步|爬山|露营|骑行|跑步|健身|球类|体力活动)/,
        /^(户外达人|运动达人|爱运动|户外|运动)$/
      ],
      neg: [
        /(不喜欢|不爱|讨厌|反感|害怕|恐惧|抗拒|排斥|受不了|不适合|不能|无法|不方便|不擅长|避免|拒绝|不习惯|不适应).{0,8}(户外|运动|徒步|爬山|露营|骑行|跑步|健身|球类|剧烈运动|体力活动|日晒|晒太阳)/,
        /(户外|运动|徒步|爬山|剧烈运动|日晒|晒太阳).{0,6}(累|辛苦|过敏|不适|不方便|有负担|受伤|头晕|中暑)/,
        /^(不能剧烈运动|不适合户外|不喜欢户外|不爱运动)$/
      ],
      canDo: '可安排户外散步、轻度运动或轻松的自然场景交流。',
      caution: '优先选择室内、低体力消耗的活动，避免长时间户外或高强度运动。',
      conflictTitle: '户外与体力活动的安排可能不合适'
    },
    {
      id: 'alcohol',
      label: '饮酒安排',
      pos: [
        /(喜欢|偏爱|享受|习惯|接受|不介意|愿意|擅长).{0,6}(小酌|喝酒|饮酒|酒水|微醺|喝两杯|喝一点酒)/,
        /^(能喝|酒量好|无酒不欢|喜欢小酌)$/
      ],
      neg: [
        /(不喝|不饮酒|戒酒|滴酒不沾|酒精过敏|对酒精过敏|不能喝|不能饮酒|不能碰酒|不能沾酒|忌酒|反感饮酒|讨厌喝酒|不喜欢喝酒|不喜欢饮酒|不碰酒|不沾酒|拒绝劝酒)/,
        /(酒|酒精|劝酒).{0,4}(过敏|不适|反感|讨厌|不舒服)/,
        /^(不喝酒|不饮酒|戒酒|酒精过敏|滴酒不沾|拒绝劝酒)$/
      ],
      canDo: '如安排聚餐，可提供小酌选项，但始终保留无酒精饮品。',
      caution: '不安排劝酒或酒精相关环节，并准备充足的无酒精饮品。',
      conflictTitle: '饮酒安排可能不一致'
    },
    {
      id: 'spicy',
      label: '吃辣与口味',
      pos: [
        /(喜欢|偏爱|擅长|习惯|享受|爱吃|能吃|无辣不欢).{0,6}(吃辣|辣|辛辣|川菜|湘菜|火锅)/,
        /^(无辣不欢|能吃辣|辣不怕|喜欢火锅)$/
      ],
      neg: [
        /(不能吃|不吃|忌|怕|受不了|无法吃|避免|拒绝|不碰).{0,4}(辣|辛辣|川菜|湘菜|火锅)/,
        /(吃辣|辛辣|辣).{0,4}(过敏|不舒服|上火|胃疼|肠胃不适)/,
        /^(不能吃辣|不吃辣|忌辣|怕辣|吃不了辣)$/
      ],
      canDo: '选择餐厅时可保留辣味选项，或安排能兼顾不同口味的地方。',
      caution: '优先选择口味清淡、可调整辣度的餐厅，点餐时单独确认忌口。',
      conflictTitle: '用餐辣度偏好可能不一致'
    },
    {
      id: 'general_communication',
      label: '沟通交流',
      fallback: true,
      pos: [
        /(擅长|喜欢|偏爱|习惯|愿意|善于|享受|适合).{0,6}(沟通|交流|协调|倾听)/
      ],
      neg: [
        /(不擅长|不喜欢|不爱|讨厌|反感|害怕|抗拒|排斥|避免|回避|不习惯|不适应).{0,8}(沟通|交流|协调|倾听)/,
        /^(不爱沟通|不喜欢沟通)$/
      ],
      canDo: '可邀请其承担联络、协调或需要耐心倾听的环节。',
      caution: '涉及大量沟通的环节，建议提前说明目的、方式和边界，减少临时打扰。',
      conflictTitle: '沟通方式的偏好可能不同'
    }
  ];

  var RULE_BY_ID = {};
  RULES.forEach(function (rule) {
    rule.conflictTitle = rule.conflictTitle || (rule.label + '相关偏好可能不一致');
    RULE_BY_ID[rule.id] = rule;
  });

  function canonicalForMatch(raw) {
    return Tags.normalizeText(raw)
      .replace(/不太|不是很|不怎么|并不|不是太|不大/g, '不');
  }

  function firstMatch(patterns, text) {
    for (var i = 0; i < patterns.length; i += 1) {
      if (patterns[i].test(text)) return patterns[i];
    }
    return null;
  }

  function matchRule(rule, text) {
    var neg = firstMatch(rule.neg, text);
    if (neg) return { polarity: 'neg', pattern: neg };
    var pos = firstMatch(rule.pos, text);
    if (pos) return { polarity: 'pos', pattern: pos };
    return null;
  }

  /**
   * 判断一条标签文字在语义上指向哪个主题、哪个方向。
   * 结果不会读取标签所在的正/负分类，因此可与分类交叉校验。
   */
  function classifyTag(rawTag) {
    var normalized = Tags.normalizeTag(rawTag);
    if (!normalized) {
      return { status: 'unmatched', reason: 'empty', matches: [] };
    }
    if (UNCERTAIN_PATTERN.test(normalized)) {
      return { status: 'uncertain', reason: 'uncertain', matches: [] };
    }

    var text = canonicalForMatch(normalized);
    var concrete = [];
    var fallback = [];

    RULES.forEach(function (rule) {
      var found = matchRule(rule, text);
      if (!found) return;
      var match = { rule: rule, polarity: found.polarity, pattern: String(found.pattern) };
      if (rule.fallback) fallback.push(match);
      else concrete.push(match);
    });

    var matches = concrete.length ? concrete : fallback;
    if (matches.length === 1) {
      return {
        status: 'mapped',
        reason: 'matched',
        rule: matches[0].rule,
        topic: matches[0].rule.id,
        topicLabel: matches[0].rule.label,
        polarity: matches[0].polarity,
        matches: matches
      };
    }
    if (matches.length > 1) {
      return { status: 'ambiguous', reason: 'multiple_topics', matches: matches };
    }
    return { status: 'unmatched', reason: 'no_rule', matches: [] };
  }

  function polarityLabel(polarity) {
    return polarity === 'neg' ? '负向' : '正向';
  }

  function directionFor(rule, polarity) {
    if (!rule.axis) return null;
    var axis = AXES[rule.axis];
    if (!axis) return null;
    var pole = rule.pole;
    if (polarity === 'neg') {
      var keys = Object.keys(axis.poles);
      pole = keys.filter(function (key) { return key !== rule.pole; })[0] || rule.pole;
    }
    return pole;
  }

  function uniqueContacts(participantIds, contactMap) {
    var seen = new Set();
    var list = [];
    (participantIds || []).forEach(function (id) {
      if (seen.has(id) || !contactMap.has(id)) return;
      seen.add(id);
      list.push(contactMap.get(id));
    });
    return list;
  }

  /**
   * 活动分析入口。
   * @param {Object} activity { participantIds: [] }
   * @param {Array} contacts 全部联系人
   */
  function analyzeActivity(activity, contacts) {
    var contactMap = new Map();
    (contacts || []).forEach(function (contact) {
      if (contact && contact.id) contactMap.set(contact.id, contact);
    });
    var participants = uniqueContacts(activity && activity.participantIds, contactMap);

    var result = {
      hasParticipants: participants.length > 0,
      participantCount: participants.length,
      canDo: [],
      cautions: [],
      conflicts: [],
      manual: [],
      stats: {
        positiveTags: 0,
        negativeTags: 0,
        mapped: 0,
        conflicts: 0,
        manual: 0
      }
    };

    if (!participants.length) return result;

    var entries = []; // { contact, polarity, tag, classification, rule, direction }
    var manualList = [];

    participants.forEach(function (contact) {
      [['pos', contact.positiveTags || []], ['neg', contact.negativeTags || []]].forEach(function (group) {
        var polarity = group[0];
        group[1].forEach(function (tag, index) {
          if (polarity === 'pos') result.stats.positiveTags += 1;
          else result.stats.negativeTags += 1;

          var classification = classifyTag(tag);
          var entry = {
            contact: contact,
            polarity: polarity,
            tag: tag,
            index: index,
            classification: classification,
            rule: null,
            direction: null
          };

          if (classification.status === 'mapped' && classification.polarity === polarity) {
            entry.rule = classification.rule;
            entry.direction = directionFor(classification.rule, polarity);
            entries.push(entry);
            result.stats.mapped += 1;
            return;
          }

          if (classification.status === 'mapped' && classification.polarity !== polarity) {
            manualList.push({
              id: 'mismatch|' + contact.id + '|' + polarity + '|' + index,
              type: 'mismatch',
              label: '标签分类可能不一致',
              contactId: contact.id,
              name: contact.name,
              tag: tag,
              polarity: polarity,
              reason: '标签文字更像是' + polarityLabel(classification.polarity) + '表达（主题「' +
                classification.topicLabel + '」），却放在' + polarityLabel(polarity) +
                '标签中，标签分类可能不一致。未纳入自动分析，请确认分类。'
            });
            return;
          }

          if (classification.status === 'uncertain') {
            manualList.push({
              id: 'uncertain|' + contact.id + '|' + polarity + '|' + index,
              type: 'uncertain',
              label: '不确定表述',
              contactId: contact.id,
              name: contact.name,
              tag: tag,
              polarity: polarity,
              reason: '标签含不确定表述，未纳入自动建议与冲突判断，请结合实际情况确认。'
            });
            return;
          }

          if (classification.status === 'ambiguous') {
            var topics = classification.matches.map(function (match) {
              return '「' + match.rule.label + '」(' + polarityLabel(match.polarity) + ')';
            }).join('、');
            manualList.push({
              id: 'ambiguous|' + contact.id + '|' + polarity + '|' + index,
              type: 'ambiguous',
              label: '标签含义不唯一',
              contactId: contact.id,
              name: contact.name,
              tag: tag,
              polarity: polarity,
              reason: '同一标签同时涉及多个主题：' + topics + '。为避免误判，未纳入自动分析。'
            });
            return;
          }

          manualList.push({
            id: 'unmatched|' + contact.id + '|' + polarity + '|' + index,
            type: 'unmatched',
            label: '未匹配明确规则',
            contactId: contact.id,
            name: contact.name,
            tag: tag,
            polarity: polarity,
            reason: '没有匹配到明确规则，仅保留标签原文，不参与自动建议与冲突判断。'
          });
        });
      });
    });

    // 1) 可以做什么 / 2) 需要留意或避免什么：按规则表顺序汇总，同一主题合并依据。
    RULES.forEach(function (rule) {
      var posEvidence = [];
      var negEvidence = [];
      entries.forEach(function (entry) {
        if (entry.rule.id !== rule.id) return;
        var item = {
          contactId: entry.contact.id,
          name: entry.contact.name,
          tag: entry.tag,
          polarity: entry.polarity
        };
        if (entry.polarity === 'pos') posEvidence.push(item);
        else negEvidence.push(item);
      });
      if (posEvidence.length) {
        result.canDo.push({
          topicId: rule.id,
          topicLabel: rule.label,
          text: rule.canDo,
          evidence: posEvidence
        });
      }
      if (negEvidence.length) {
        result.cautions.push({
          topicId: rule.id,
          topicLabel: rule.label,
          text: rule.caution,
          evidence: negEvidence
        });
      }
    });

    // 3) 可能的冲突点：同一主题、不同联系人、一正一负。
    var hardPairsByAxis = {};
    RULES.forEach(function (rule) {
      var posByContact = new Map();
      var negByContact = new Map();
      entries.forEach(function (entry) {
        if (entry.rule.id !== rule.id) return;
        var bucket = entry.polarity === 'pos' ? posByContact : negByContact;
        if (!bucket.has(entry.contact.id)) bucket.set(entry.contact.id, []);
        bucket.get(entry.contact.id).push(entry);
      });

      posByContact.forEach(function (posEntries, posContactId) {
        negByContact.forEach(function (negEntries, negContactId) {
          if (posContactId === negContactId) return;
          var posPerson = posEntries[0].contact;
          var negPerson = negEntries[0].contact;
          if (rule.axis) {
            hardPairsByAxis[rule.axis + '|' + [posContactId, negContactId].sort().join('|')] = true;
          }

          result.conflicts.push({
            id: 'conflict|' + rule.id + '|' + posContactId + '|' + negContactId,
            topicId: rule.id,
            topicLabel: rule.label,
            title: rule.conflictTitle,
            sides: [
              {
                contactId: posContactId,
                name: posPerson.name,
                polarity: 'pos',
                tags: posEntries.map(function (entry) { return entry.tag; })
              },
              {
                contactId: negContactId,
                name: negPerson.name,
                polarity: 'neg',
                tags: negEntries.map(function (entry) { return entry.tag; })
              }
            ],
            basis: '「' + posPerson.name + '」的' + posEntries.map(function (e) { return '正向标签「' + e.tag + '」'; }).join('、') +
              ' 与「' + negPerson.name + '」的' + negEntries.map(function (e) { return '负向标签「' + e.tag + '」'; }).join('、') +
              ' 都指向同一主题「' + rule.label + '」，但方向相反（正向 / 负向）。',
            disclaimer: '这是根据标签文字给出的组织提醒，不是对任何人的确定判断，也不代表冲突一定会发生。'
          });
        });
      });
    });

    // 4) 同一相对偏好轴、但不是“同一主题一正一负”的情况，仅提示人工确认。
    var relatedList = [];
    var axisIds = Object.keys(AXES);
    axisIds.forEach(function (axisId) {
      var axis = AXES[axisId];
      var axisEntries = entries.filter(function (entry) {
        return entry.rule.axis === axisId && entry.direction;
      });
      if (axisEntries.length < 2) return;

      var byPerson = new Map();
      axisEntries.forEach(function (entry) {
        if (!byPerson.has(entry.contact.id)) byPerson.set(entry.contact.id, []);
        byPerson.get(entry.contact.id).push(entry);
      });
      var personIds = Array.from(byPerson.keys());

      for (var i = 0; i < personIds.length; i += 1) {
        for (var j = i + 1; j < personIds.length; j += 1) {
          var aId = personIds[i];
          var bId = personIds[j];
          var pairKey = axisId + '|' + [aId, bId].sort().join('|');
          if (hardPairsByAxis[pairKey]) continue;

          var aEntries = byPerson.get(aId);
          var bEntries = byPerson.get(bId);
          var differing = null;
          for (var x = 0; x < aEntries.length && !differing; x += 1) {
            for (var y = 0; y < bEntries.length; y += 1) {
              if (aEntries[x].direction !== bEntries[y].direction) {
                differing = [aEntries[x], bEntries[y]];
                break;
              }
            }
          }
          if (!differing) continue;

          var first = differing[0];
          var second = differing[1];
          var firstPole = axis.poles[first.direction] || first.direction;
          var secondPole = axis.poles[second.direction] || second.direction;
          relatedList.push({
            id: 'related|' + axisId + '|' + aId + '|' + bId,
            type: 'related',
            label: '相关但未构成明确对立',
            axisId: axisId,
            title: '「' + axis.label + '」相关偏好可能不同，建议人工确认',
            reason: '两人都提到了「' + axis.label + '」相关的偏好（分别偏向「' + firstPole + '」与「' +
              secondPole + '」），但不是同一主题下的一正一负标签，因此不计入明确冲突，请结合实际情况确认。',
            evidence: [first, second].map(function (entry) {
              return {
                contactId: entry.contact.id,
                name: entry.contact.name,
                tag: entry.tag,
                polarity: entry.polarity,
                topicLabel: entry.rule.label
              };
            })
          });
        }
      }
    });

    result.manual = manualList.concat(relatedList);
    result.stats.manual = result.manual.length;
    result.stats.conflicts = result.conflicts.length;
    return result;
  }

  var api = {
    AXES: AXES,
    RULES: RULES,
    UNCERTAIN_PATTERN: UNCERTAIN_PATTERN,
    classifyTag: classifyTag,
    analyzeActivity: analyzeActivity,
    directionFor: directionFor
  };

  global.RenmaiAnalysis = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
