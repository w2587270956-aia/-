# 人脉助手 · iOS 源码工程

本目录是「人脉助手」的 iPhone / iPad 原生壳源码（Swift + WKWebView），复用仓库根目录的网页资源，离线内置运行，所有数据保存在 iOS App 沙盒中。

> **说明**：Windows / Linux 无法编译或签名 iOS 应用，也**不能生成 `.ipa` 文件**。请在 Mac 上使用 Xcode 打开本工程并自行签名导出。

## 环境要求

- Mac + Xcode 15 及以上
- Apple Developer 账号（免费账号可真机调试 7 天；长期使用或分发需要付费账号）
- 目标系统：iOS 15.0 及以上

## 构建与导出 IPA

1. 在 Mac 上克隆 / 更新仓库后，用 Xcode 打开 `ios/RenmaiShouji.xcodeproj`。
2. 选中 `RenmaiShouji` Target → **Signing & Capabilities** → 勾选 **Automatically manage signing**，在 **Team** 中选择你的 Apple 账号；如 Bundle Identifier `com.renmai.shouji.ios` 已被占用，改为你自己的唯一标识。
3. 选择 iPhone 模拟器或已连接的真机，点 **Run** 即可预览。
4. 导出安装包：菜单 **Product → Archive** → 完成后点 **Distribute App** → 选择 **Ad Hoc / Development / App Store Connect** → 按向导导出 `.ipa`。
   - 仅自己或指定设备安装：选 **Ad Hoc** 或 **Development**，需要包含设备 UDID 的 Provisioning Profile。
   - 上架 App Store：选 **App Store Connect**，并自行准备应用截图、隐私政策与审核信息。

## 同步网页改动

网页代码在仓库根目录（`index.html`、`about.html`、`css/`、`js/`）。修改网页后，在仓库根目录执行：

```bash
python ios/tools/sync_www.py
```

然后把 `ios/RenmaiShouji/www/` 一并提交，再在 Xcode 中重新 Archive。

图标由 `ios/tools/make_ios_icon.py` 生成（1024×1024 不透明 PNG，与 Android 版本同一视觉）：

```bash
python ios/tools/make_ios_icon.py
```

## 实现说明

- `LocalAssetSchemeHandler.swift`：通过 `appassets://local/...` 自定义 scheme 提供内置网页资源，避免 `file://` 下 `localStorage` 不稳定，并保证稳定的本地存储来源与离线运行。
- `WebViewController.swift`：全屏 WKWebView，支持返回手势、安全区由网页 CSS `safe-area-inset-*` 适配、回到前台时派发 `renmai:nativechange` 事件。
- **不注入 Android 的 `RenmaiNative` 桥**：iOS 壳不提供系统通知，网页会自动降级为「打开应用时提醒」说明卡，功能与行为保持一致、不伪装能力。
- 与 Android 版、网页版的数据**互不相通**，各端独立保存在本机。

## 上架前需自行确认

- 隐私政策、App Store 审核信息与年龄分级；涉及「生理期日历」等个人敏感数据时，按 Apple 要求如实说明用途与本地存储方式。
- 应用截图、描述与关键词；如需后台提醒，需另行接入 APNs / 本地通知权限与相应能力配置（当前版本未实现）。
