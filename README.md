# 人脉助手

> **一句话简介**：把联系人、重要日子与待办放在本机，找人快一步、提醒不漏掉、聚会安排更有依据。

[在线体验 Demo](https://w2587270956-aia.github.io/people-connection-helper/) · [下载 Android APK](https://github.com/w2587270956-aia/people-connection-helper/releases/latest/download/renmai-zhushou-v1.3.0.apk) · [产品说明页](https://w2587270956-aia.github.io/people-connection-helper/about.html) · [手机使用教程](./手机使用教程.md)

一款手机端优先、完全本地运行的人脉与日程提醒应用：零依赖静态网页 + 可离线安装的 Android 壳，不登录、不联网、不上传任何联系人资料。

---

## 效果展示

手机端 390px 界面截图；首页与生理期日历含演示提醒设置，用于展示实际提醒效果。

| | | |
| :---: | :---: | :---: |
| <img src="screenshots/01-home.png" width="220" alt="首页：搜索、标签筛选与提醒卡片"><br><sub>首页 · 提醒卡片与快捷入口</sub> | <img src="screenshots/02-contacts-index.png" width="220" alt="通讯录：按首字母分组与右侧索引"><br><sub>通讯录 · A–Z 首字母索引</sub> | <img src="screenshots/03-calendar.png" width="220" alt="纪念日日历月视图与即将到来列表"><br><sub>纪念日日历 · 月视图与即将到来</sub> |
| <img src="screenshots/04-todos.png" width="220" alt="待办列表与到期状态"><br><sub>待办 · 日期与提前提醒</sub> | <img src="screenshots/05-menstrual.png" width="220" alt="生理期日历与预计日期"><br><sub>生理期日历 · 预计日期与月历</sub> | <img src="screenshots/06-random.png" width="220" alt="随机翻牌结果"><br><sub>随机翻牌 · 按标签抽取</sub> |
| | <img src="screenshots/07-activity-analysis.png" width="220" alt="活动安排建议与判定依据"><br><sub>活动建议 · 四类建议与判定依据</sub> | |

---

## 适合谁

- 想把联系人资料、相处偏好与重要日子集中在一处，且不希望数据上云的个人用户。
- 经常组织聚会或协作活动，希望在安排前看清参与者的偏好、顾虑与需要沟通的地方。
- 需要生日、纪念日、生理期与待办的本地提醒，并希望 Android 手机在应用关闭时也能收到通知。

---

## 快速上手（2 分钟）

### 方式一：在线体验（无需安装）

直接打开 [在线 Demo](https://w2587270956-aia.github.io/people-connection-helper/)，浏览器即可试用全部网页功能；首次打开会自动载入带「示例」标记的演示数据，可随时删除。

### 方式二：Android 手机离线使用

下载 [renmai-zhushou-v1.3.0.apk](https://github.com/w2587270956-aia/people-connection-helper/releases/latest/download/renmai-zhushou-v1.3.0.apk)（或在仓库 `dist/` 中直接下载），传到 Android 7.0+ 手机安装即可；APK 内置全部页面资源，不申请联网权限，安装后无需电脑和网络。安装步骤与常见问题见 [`手机使用教程.md`](./手机使用教程.md)。

### 方式三：iPhone 原生应用（Xcode 构建 IPA）

仓库内置 iPhone / iPad 原生壳源码（`ios/`）。在 Mac 上用 Xcode 15+ 打开 `ios/RenmaiShouji.xcodeproj`，选择自己的 Apple Team 后连 iPhone 点 **Run** 即可安装为离线 App；需要分发时通过 **Product → Archive → Distribute App** 导出 `.ipa`。不想用 Mac 时，可在 iPhone Safari 打开在线 Demo 并「添加到主屏幕」获得独立图标与全屏体验。完整步骤见 [`手机使用教程.md`](./手机使用教程.md) 的 iPhone 章节与 [`ios/README.md`](./ios/README.md)。

### 方式四：本地运行网页版（零依赖）

只需要 Python 3（或任意静态文件服务器），无需 npm、构建工具或后端：

```bash
git clone https://github.com/w2587270956-aia/people-connection-helper.git
cd people-connection-helper
python -m http.server 4173
```

打开 `http://localhost:4173/` 即可使用。应用使用相对路径与哈希路由（`#/home`、`#/contacts`、`#/todos` 等），无需服务器重写规则。

### 方式五：Docker 一键预览（可选）

不想安装 Python 时，一行命令启动静态服务：

```powershell
# Windows PowerShell（在项目根目录执行）
docker run --rm -v "${PWD}:/usr/share/nginx/html:ro" -p 8080:80 nginx:alpine
```

```bash
# macOS / Linux（在项目根目录执行）
docker run --rm -v "$PWD:/usr/share/nginx/html:ro" -p 8080:80 nginx:alpine
```

打开 `http://localhost:8080/` 即可。按 `Ctrl + C` 停止容器。

> 首次打开内置 4 位示例联系人、2 个示例活动与 1 条示例待办，均带「示例」标记，可逐条删除；删除后刷新不会自动补回。

---

## 项目亮点

- **通讯录首字母索引**：按姓名拼音 / 英文首字母 A–Z 分组，右侧字母索引支持点击与滑动定位。
- **正负标签与全资料搜索**：分开记录擅长与在意，输入片段即时推荐标签，按 8 类资料搜索并说明命中原因。
- **三类本地提醒**：纪念日每年提醒、生理期按周期预计并提醒、待办按到期日提前提醒；Android 版支持应用关闭时的系统通知。
- **生理期日历（仅女性联系人）**：小按钮按需展开，记录上次开始日期与周期，月历区分已记录与预计经期；估算仅供参考。
- **随机翻牌**：按标签抽取一位联系人，3D 翻转展示摘要，同一标签不连续重复。
- **活动安排建议**：基于 21 个显式主题规则，输出「可以做什么」「需要留意或避免什么」「可能的冲突点」「需要人工确认」，每条附原始标签依据。
- **隐私优先**：无账号、无服务器、无外部 CDN、无统计；Android APK 不申请联网权限，所有数据留在本机。

---

## 功能说明

### 联系人管理与通讯录
- 新建、查看、编辑、删除联系人；字段包括姓名（必填）、性别（男 / 女 / 不设置）、公司、职位、联系方式与备注。
- 首页长按联系人 / 活动卡片约 0.55 秒弹出删除确认，滑动取消；删除联系人会同时从相关活动中移除。
- 底部导航「联系人」进入通讯录页：按姓名首字母 A–Z 分组（数字与符号归入 `#`），右侧提供 A–Z/# 索引；英文名取首字母，中文名按拼音首字母归类，常见多音姓氏（如 曾、单、解、仇等）按常见姓氏读音修正。

### 正负标签与搜索
- 每位联系人可添加多条正向（`+`）与负向（`−`）标签；同一联系人内同名标签跨正负去重，忽略大小写、全角半角与多余空白。
- 标签输入框按任意片段即时推荐已有标签，并可创建新标签。
- 首页搜索按姓名、备注、标签、公司、职位、联系方式、性别、纪念日匹配，并展示匹配原因；标签筛选条按「标签 + 正负方向 + 人数」筛选，可与关键词组合，条件同步到 URL。
- 输入法组合输入期间不会按拼音误过滤。

### 纪念日与日历
- 联系人详情可添加最多 12 个自定义纪念日（名称 ≤20 字，公历 1900–2100），按每年同月日提醒；2 月 29 日在平年按 2 月 28 日提醒；支持移除。
- 首页显示今日纪念日提醒卡片与 30 天内倒计时徽章；应用启动 / 刷新当天弹出 Toast 提醒。
- 纪念日日历（`#/calendar`）：周一开头的 42 格月视图、上 / 下月切换、回到今天、纪念日圆点、选中日面板与「即将到来的纪念日」列表。

### 生理期日历与生理期提醒
- **仅女性联系人可用**：只有性别为「女」的联系人详情中显示「生理期日历」小按钮（默认折叠，点一下展开）；男性或未设置性别的联系人不显示入口、不参与提醒。
- 记录上次月经开始日期、周期长度（21–45 天）、经期天数（2–10 天）与提前提醒（不提醒 / 当天 / 提前 1–7 天，默认提前 2 天）。
- 详情页显示预计日期摘要与 42 格月历（实心标记已记录经期、虚线标记预计经期、圆环标记今天），可前后切换月份。
- 进入提醒窗口后，首页出现「生理期可能要到了」卡片、联系人卡片显示生理期徽章，启动时弹出 Toast；Android 版在提醒日约 09:00 发送系统通知，点击通知打开对应联系人详情，并按周期自动排下一次。
- 估算仅供参考，不能替代医疗建议；记录超过 90 天未更新时会提示建议更新开始日期。

### 待办与到期提醒
- 底部「待办」页可新建、编辑、删除待办（删除前确认）；字段：待办事项（≤40 字）、日期、提前通知（不提醒 / 当天 / 提前 1、2、3、7 天）、备注（≤200 字）。
- 卡片支持点击圆圈切换完成 / 未完成，显示「今天到期 / 明天到期 / N 天后到期 / 已逾期 N 天」与提醒设置；未完成在前、已完成在后。
- 进入提醒窗口后首页显示「待办提醒」卡片，启动时弹出 Toast；Android 版在提醒日约 09:00 发送一次性系统通知，点击通知打开待办列表，完成后自动取消。
- 已过期的待办只保留记录，不再补发提醒。

### 随机翻牌
- 选定一个标签（按正负方向区分），3D 翻转约 0.72 秒后随机出现一位拥有该标签的联系人。
- 候选严格限定为拥有所选标签（方向一致）的联系人；同一标签候选超过 1 位时不会连续抽到同一个人；翻牌中忽略切换标签。

### 活动与组织建议
- 活动列表、新建 / 编辑 / 删除；填写名称、时间、地点、说明，可多选参与人并搜索。
- 根据参与者的正负标签与显式规则表，将建议分为「可以做什么」「需要留意或避免什么」「可能的冲突点」「需要人工确认」四类，并附带判定依据与免责声明。
- 所有建议都是组织参考，不是对任何人的事实判断；不确定或未覆盖的标签会进入人工确认，不强行归类。

### 产品说明页与示例数据
- `about.html` 以产品视角介绍理念、功能、判定规则、21 个主题、示例、边界与数据隐私。
- 首次打开内置 4 位示例联系人、2 个示例活动与 1 条示例待办，均带「示例」标记，可逐条删除，删除后刷新不会自动补回。

---

## 数据与隐私

- **存储位置**：浏览器 `localStorage`（键名 `renmai-shouji.v1`）；APK 使用应用沙盒内的 WebView 本地存储（来源 `https://appassets.androidplatform.net`），与浏览器网页版数据互不相通。
- **隔离范围**：数据只存在于当前设备、当前浏览器、当前来源（协议 + 域名 + 端口），不会跨设备同步。清除站点数据、卸载应用或清除应用数据会丢失记录；当前没有云同步与导出 / 导入备份功能。
- **旧存档兼容**：缺少 `gender` / `anniversaries` / `menstrual` / `todos` 字段的旧数据在读取时自动补全为默认值，不会丢弃原数据。
- **存储异常**：写入失败时保留内存修改并在界面提示「未能保存到本地存储」；存档损坏时先把原始内容备份到 `renmai-shouji.v1.backup.<时间戳>` 再载入示例数据。
- **外部请求**：网页版仅加载同源静态文件；APK 不申请联网权限，只加载内置资源；没有账号、统计、外部字体或第三方脚本。
- **原生提醒镜像（仅 APK）**：为在应用关闭时发送通知，原生侧在应用私有的 `SharedPreferences` 中保存一份最小提醒清单（联系人 ID、姓名、提醒类型、纪念日或生理期排期所需日期、待办标题与到期日、闹钟请求码及最近通知日期），不保存标签、备注或联系方式。

### 本地数据结构

```json
{
  "version": 1,
  "seeded": true,
  "contacts": [{
    "id": "c_...", "name": "林晓", "gender": "女", "company": "星图科技", "title": "产品经理",
    "contact": "138-0000-0001", "notes": "...", "positiveTags": [], "negativeTags": [],
    "anniversaries": [{ "id": "ann_...", "title": "生日", "date": "1992-05-20" }],
    "menstrual": { "lastStart": "2026-12-20", "cycleLength": 28, "periodLength": 5, "remindDays": 2 },
    "isDemo": true, "createdAt": "ISO", "updatedAt": "ISO"
  }],
  "activities": [{
    "id": "a_...", "name": "...", "datetime": "YYYY-MM-DDTHH:mm", "location": "...",
    "notes": "...", "participantIds": ["c_..."], "isDemo": true
  }],
  "todos": [{
    "id": "t_...", "title": "...", "date": "2026-12-30", "remindDays": 1,
    "notes": "...", "done": false, "isDemo": true
  }]
}
```

- `gender` 只存 `'男' | '女' | ''`。
- `menstrual` 为 `null` 或 `{lastStart, cycleLength, periodLength, remindDays}`，仅性别为「女」的联系人可保存；`remindDays: -1` 表示不提醒。
- `todos[].remindDays` 为 `-1`（不提醒）、`0`（当天）或提前天数。

---

## 提醒与系统通知

- **应用内提醒**：首页提醒卡片（今日纪念日、生理期提醒、待办提醒）、联系人卡片徽章、纪念日日历页、启动 / 刷新当天的 Toast。
- **Android 系统通知**：原生侧使用 `AlarmManager.setAndAllowWhileIdle` 在本地调度闹钟，提醒日约 09:00 发送通知（纪念日按年重复、生理期按周期续排、待办为一次性）；应用关闭时也能提醒。开机、时间 / 时区变化、应用覆盖更新后自动恢复调度。
- 通知分为「纪念日提醒」「生理期提醒」「待办提醒」三个通知渠道；点击通知分别打开纪念日日历、对应联系人详情、待办列表。
- **已知边界**：约 09:00 是不精确闹钟，系统省电 / Doze 或厂商后台限制可能让通知稍有延后；在系统设置里「强行停止」应用会取消闹钟，直到再次打开应用；网页版没有系统通知能力，只在打开应用时显示提醒；没有远程推送，也不会写入系统日历 App。

---

## 规则摘要

### 标签与搜索
- 标签整理顺序：`NFKC` 归一全角半角 → 去除零宽 / 控制字符 → 合并空白 → 去首尾空白；标签最长 20 个字符。搜索与标签匹配忽略英文大小写，展示字段保留用户原始标点与大小写。
- 搜索依次匹配：姓名、标签、备注、公司、职位、联系方式、性别、纪念日（名称、日期、中文月日、短横线格式等），原因去重后显示。

### 活动分析
- 规则表共 21 个主题，其中「环境氛围」「计划与变化」「作息时段」为 3 条相对偏好轴；其余主题独立判断。
- 不确定表述、规则未覆盖的标签、分类不一致等情况不参与自动判断，进入「需要人工确认」；同一联系人的标签之间不构成冲突。
- 同轴不同主题只做人工确认提示；同一主题内负向标签优先于正向标签。

### 纪念日
- 有效公历日期 1900–2100，按「月 + 日」每年提醒；2 月 29 日在平年按 2 月 28 日；原始年份在未来的日期不会提前提醒。
- 每位联系人最多 12 个，名称 ≤20 字且同一联系人内不可重名。

### 生理期日历
- 仅女性联系人（`gender === '女'`）可用；由上次月经开始日期与周期长度向后推算预计经期，只向后推算。
- 预计开始当天按「今天开始」处理；经期进行中（第 2 天至经期天数内）时，首页提醒与下一次系统通知顺延到下一个周期。
- 提醒日 = 预计开始日 − 提前天数；若已进入窗口但提醒日已过，按当天提醒。原生侧按周期长度与预计开始日推进后续提醒，避免日期漂移。

### 待办
- 提醒日 = 到期日 − 提前天数；已进入窗口但提醒日已过时按当天提醒；已完成、不提醒或已过期的待办不提醒。
- 待办系统通知为一次性，不重复排期；完成或删除后取消对应原生提醒。

### 通讯录首字母索引
- 取姓名第一个字符：英文取大写首字母；中文按 `Intl.Collator('zh-Hans-CN')` 与拼音边界比较归类；常见多音姓氏按常见姓氏读音修正；数字、符号等归入 `#`。
- 分组按 A–Z 再到 `#` 排序，组内按姓名排序；索引字母点击或按住滑动时滚动到对应分组，并短暂保持高亮。

### 随机翻牌
- 候选严格等于当前所选标签（含正负方向）下的联系人；使用 `crypto.getRandomValues`（降级 `Math.random`），每人概率相同；候选超过 1 位时排除上一次抽到的人。
- 结果仅作为破冰与联系建议，不会修改联系人或活动数据。

---

## 项目结构

```text
index.html                 应用入口、启动骨架屏
about.html                 产品视角的「项目说明与判定规则」页面
css/styles.css             全部界面样式与响应式适配
css/about.css              说明页专用样式
js/icons.js                内联 SVG 图标
js/tags.js                 标签规范化/推荐/去重、性别规范化、搜索、姓名首字母与通讯录分组
js/anniversaries.js        纪念日日期校验、每年提醒计算、今日/指定日期/即将到来列表
js/menstrual.js            生理期周期推算、提醒窗口、首页提醒列表与月历单日状态
js/todos.js                待办校验、规范化、到期提醒窗口、状态文案与列表排序
js/analysis.js             活动分析规则表、主题分类、建议与冲突分析
js/store.js                localStorage 读写、示例数据、存档校验与备份、联系人/活动/待办增删改
js/ui.js                   HTML 转义、头像、日期格式化、Toast、底部弹层与确认框
js/app.js                  哈希路由、页面渲染、事件委托与全部交互
tests/engine.test.js       Node 内置测试（39 项）
screenshots/               产品界面截图
android/                   Android WebView 壳（Java 源码、清单、资源、图标、构建脚本）
dist/renmai-zhushou-v1.3.0.apk   已构建并签名的 Android 安装包
手机使用教程.md            手机安装与使用教程
README.md                  本文件
LICENSE                    MIT 许可证
```

技术栈：零依赖原生 HTML / CSS / JavaScript（经典脚本，无 ES Module、无打包工具），数据使用 `localStorage`。Android 壳只使用系统 SDK 与 JDK 17 构建，不依赖 Gradle 或 Android Studio。

---

## 本地开发与测试

### 运行自动测试

需要 Node.js 18 及以上：

```bash
for f in js/*.js; do node --check "$f" || exit 1; done
node --test tests/engine.test.js
```

测试覆盖：标签规范化 / 推荐 / 去重 / 加删、搜索与原因、示例数据、活动分析规则、存储持久化 / 级联删除 / 损坏备份 / 写入失败恢复、纪念日日期与提醒、生理期日历校验与推算、待办校验 / 提醒 / 排序、性别规范化、姓名首字母与通讯录分组、仅女性联系人可保存生理期日历、旧存档补全。

### 重新构建 APK

需要以下环境（不需要 Node.js、Gradle 或 Android Studio）：

- Python 3（构建脚本用 Python 重写 ZIP 资产路径，避免 Windows 版 `aapt2` 把资产路径写成反斜杠）
- Windows PowerShell 5.1 及以上
- JDK 17
- Android SDK：`platforms;android-34` 与 `build-tools;34.0.0`

在项目根目录执行：

```powershell
$env:JAVA_HOME = "C:\path\to\jdk-17"
$env:ANDROID_SDK_ROOT = "C:\path\to\android-sdk"
powershell -ExecutionPolicy Bypass -File ".\android\build-apk.ps1"
```

升级版本时追加版本参数（并同步修改 `android/AndroidManifest.xml`、`android/build-apk.ps1` 默认值、`about.html` 页脚、`README.md` 与 `手机使用教程.md`）：

```powershell
powershell -ExecutionPolicy Bypass -File ".\android\build-apk.ps1" -VersionName "1.3.1" -VersionCode 10
```

构建脚本流程：复制网页资源到 `android/.build/assets/www/` → `aapt2` 编译与链接 → Python 重写 ZIP 资产路径 → `javac` 编译 Java 源码 → D8 生成 `classes.dex` → 加入 APK → `zipalign` → `apksigner` 签名并验证，输出到 `dist/renmai-zhushou-v<版本号>.apk`。

- 签名密钥默认位于 `android/keystore/renmai-local.keystore`（不存在时自动生成，默认密码 `renmai-local-signing`，可用环境变量 `RENMAI_KEYSTORE_PASS` 覆盖）。该目录已被 `.gitignore` 忽略，**不要提交密钥**；现有发布 APK 的升级需要保留同一密钥。
- 构建脚本会把 `README.md` 一并打包进 APK 的 `assets/www/`，修改 README 后请重新构建 APK 以保持一致。
- 更换应用图标：修改 `android/tools/make_icons.py` 后执行 `python android/tools/make_icons.py`。

### 开发约定

- 界面、文档与回复使用简体中文；产品页面与站内文案不出现开发过程或工具名称。
- 手机端优先：390px 与 320px 宽度下不能有横向内容溢出（横向滚动容器与装饰图形除外）。
- 删除联系人与活动前必须确认；示例数据带「示例」标记、可删除、删除后刷新不自动补回。
- 修改纪念日或生理期日期规则时，需同时检查 `js/anniversaries.js` / `js/menstrual.js` 与 `android/src/com/renmai/shouji/ReminderScheduler.java` 中对应的原生日期逻辑。
- `android/AndroidManifest.xml` 的版本号、`build-apk.ps1` 默认参数、`about.html`、`README.md`、`手机使用教程.md` 中的版本号需同步更新；发布后删除旧版 APK。

---

## 已知边界与未实现

- 无账号、云同步、跨设备同步、多端协作、导入 / 导出（CSV、vCard、JSON 备份）与回收站。
- 无远程推送、无服务器；通知完全由本机闹钟生成；无农历纪念日、按周 / 按月重复、写入系统日历。
- 生理期推算仅依据上次开始日期与周期长度，仅供参考，不能替代医疗建议。
- 活动分析基于本地规则表与参与者标签生成组织建议，不依赖外部服务，也不上传个人资料。
- 网页版没有 Service Worker / PWA 离线缓存；Android 请安装 APK 离线使用。
- 当前提供 Android APK（本地自签名）、iPhone / iPad 原生壳源码（`ios/`，需在 Mac 上自行编译签名）与网页版；不提供预编译 IPA，也无应用商店发布签名。
- 大数据量下的性能与 `localStorage` 容量边界未做压测。

---

## 许可

本项目以 [MIT License](./LICENSE) 开源。
