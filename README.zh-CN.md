# 云笺文档 GenRev

简体中文 | [English](README.md)

基于 React、TypeScript 和 Electron 的本地 AI 文档创作与审查工具，支持目录生成、章节创作、富文本编辑、参考资料、文档模板及自定义审查规则，无需登录、会员、支付服务或 Python 后台。

## Docker Compose 启动

安装并启动 Docker 后执行：

```sh
docker compose up -d --build
```

访问 http://localhost:8082。停止服务：`docker compose down`。

## 本地开发与 Electron

建议使用 Node.js 22。

```sh
npm ci
npm run dev
```

桌面开发：保持 Vite 运行，在另一个终端执行 `npm run electron:dev`。
桌面生产运行：

```sh
npm run build
npm run electron
```

安装包构建命令、输出路径和 macOS 双架构说明见 [RELEASE.md](RELEASE.md)。

## 自定义模型

点击左侧栏右下角齿轮打开“系统设置”，选择内置服务商和模型，并保存对应的 API Key。保存后自动获取官方模型列表，也可手动刷新；获取失败时保留内置列表，列表中没有的新模型可手填模型 ID。Ollama、LMStudio 和 OpenAILike 支持自定义接口地址。

各服务商配置与已保存的 API Key 独立保存在本地，原有自定义接口会迁移到 OpenAILike。模型调用直接使用对应服务商的协议，服务端需允许浏览器或 Electron 来源跨域。审查需要模型按提示输出 JSON 数组。模型调用会把文档内容、需求和参考资料发送到你指定的服务商。生成任务在应用内执行，请保持窗口打开；失败时已完成章节会保留，可选择“跳过原有”继续。

## 本地数据与导出

文档、章节、模板、参考资料、规则和审查结果自动保存在当前来源及浏览器用户配置的 IndexedDB 中。浏览器和 Electron 的数据各自独立，清理浏览器站点数据会清除本地文档。

参考资料和模板在本地解析 Word 97–2003 `.doc`、DOCX、Markdown 及文本文件；加密或损坏的 DOC 请先另存为 DOCX，不支持 PDF 导入。Word 导出按目录顺序保留九级章节标题、富文本、列表、表格及本地图像；图表使用编辑器生成的图像导出。PDF 导出保留排版并调用系统打印窗口，选择“另存为 PDF”。审查按章节执行，并对候选问题进行二次确认，仅展示已确认结果。

“系统设置”底部的地球图标可切换中文 / English，月亮或太阳图标可切换深色 / 浅色模式。语言与外观偏好保存在本地。

## 检查

```sh
npm run check
npm run build
npm test
```

使用 MIT 许可证，见 [LICENSE](LICENSE)。

同一工作区请使用一个窗口。重新启动后，中断的生成任务恢复为编辑状态，中断的审查标记为失败。
