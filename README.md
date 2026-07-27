# Easy-Job-Tutor Chrome 插件 MVP

这是 Easy-Job-Tutor 的 Chrome Manifest V3 本机侧载实现，使用 Chrome 116+ 的 Side Panel API。它是独立于 [Easy-Job-Tutor Skill](https://github.com/yicLionel/Easy-Job-Tutor) 的浏览器产品仓库。

## 本机运行

```bash
npm install
npm test
npm run build
npm run verify:dist
```

然后在 Chrome 中打开 `chrome://extensions`，开启开发者模式，点击“加载已解压的扩展程序”，选择当前仓库的 `dist/`。

插件图标会打开侧边栏。当前 MVP 支持猎聘、BOSS 直聘、文本型 PDF、DOCX、本地设置和结构化模型调用；扫描版 PDF、云端账户、OCR、PDF 导出和 Chrome Web Store 发布暂不在范围内。

## 目录职责

- `src/sidepanel/`：侧边栏 UI 与流程交互。
- `src/adapters/`：招聘网站适配器与通用正文提取。
- `src/parsers/`：本地 PDF/DOCX 解析。
- `src/core/`：事实状态、评分、Schema、模型客户端和改写闸门。
- `src/storage/`：Chrome 本地存储适配。
- `src/background.js`：Manifest V3 Service Worker。
- `src/content.js`：职位页面内容脚本。
- `tests/`：不依赖 Chrome 的领域模块测试。

## 数据边界

原始简历文件只在浏览器本地解析，确认后的文本才会按用户配置发送给模型服务。API Key 保存在 Chrome 本地存储中，不进入项目服务器、日志或诊断历史。

## 当前验证

2026-07-27：`npm test` 通过 6 项领域测试，`npm run build` 成功生成 Manifest V3 侧载包，`npm run verify:dist` 确认 manifest、侧边栏资源和 PDF.js Worker 完整。扩展已在本机 Chrome 通过“加载已解压的扩展程序”完成侧载。

## 来源与版本边界

产品流程、真实性闸门与评分原则来自 Easy-Job-Tutor Skill，首个扩展 MVP 对应的来源提交为 [`4ad89a6`](https://github.com/yicLionel/Easy-Job-Tutor/commit/4ad89a6ddf82dec6b8f1f41849179553c7951417)。两个仓库独立发布版本；本仓库不通过 Git 子模块依赖 Skill 仓库。

完整产品设计见 [docs/PRD.md](docs/PRD.md)。
