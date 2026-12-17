# LynxCodeDocs 安装包构建 / Desktop packaging

所有构建输出和临时打包文件都在当前项目的 `.release/`，该目录不提交 Git。源码、依赖、开发数据和原始仓库历史不会装入安装包。

需要 Node.js 22。首次执行 `npm ci`。

当前发布版本为 0.1.0，GitHub 和 Gitee 发行版仅提供 Windows x64 EXE；macOS 两个架构待 Windows 安装测试完成后再构建发布。

源码：[GitHub](https://github.com/yunji-hub/LynxCodeDocs) / [Gitee](https://gitee.com/zhangshangyunji/lynxcodedocs)。
发行版：[GitHub v0.1.0](https://github.com/yunji-hub/LynxCodeDocs/releases/tag/v0.1.0) / [Gitee v0.1.0](https://gitee.com/zhangshangyunji/lynxcodedocs/releases/tag/v0.1.0)。

## Windows x64

在 Windows 运行 `npm run package:win`。
输出：`.release/win-x64/LynxCodeDocs-windows-x64-setup-0.1.0.exe`。
相同版本、平台和架构再次打包会覆盖同名安装包；版本号取自 `package.json`。`SHA256SUMS.txt` 用于校验生成文件。构建还会产生暂存目录和未安装的应用目录，测试完成后可清理；请保留最新安装包及其校验文件。

NSIS 支持选择安装路径，不需要管理员权限；卸载保留本地文档。当前 Windows 发行包未签名。

## macOS arm64 / x64

在 Mac 分别运行 `npm run package:mac:arm64`、`npm run package:mac:x64`。
输出分别位于 `.release/mac-arm64/` 和 `.release/mac-x64/`，格式 DMG。
本地未签名测试：命令后追加 `-- --test-package`。此类文件不是 Apple 公证发行包。
正式发行需设置 electron-builder 标准的 CSC_LINK、CSC_KEY_PASSWORD 签名证书，以及 APPLE_ID、APPLE_APP_SPECIFIC_PASSWORD、APPLE_TEAM_ID 或 Apple API Key 公证配置。不要把证书或密码提交到仓库。

GitHub Actions 提供手动工作流，分别在原生 Windows、Apple Silicon Mac 和 Intel Mac 上构建、运行打包后加载测试，并上传安装包及 SHA256。默认未签名，仅用于测试；不自动发布 Release。

Windows 构建完成且尚未清理 `win-unpacked` 时，可运行 `npm run test:packaged:win` 检查打包后应用加载；该检查不安装 EXE。清理后需重新打包才能执行。Windows 安装包由维护者手动安装测试。Mac 必须在对应架构上执行加载及安装验证；跨架构构建成功不能代替真机测试。

浏览器和桌面应用的本地数据独立。安装包测试使用临时数据目录，不读取现有文档或 API Key。

## 源码提交

GitHub 的 `main` 分支使用英文提交信息，Gitee 的 `main` 分支使用中文提交信息，两边源码内容保持一致。本地分别使用 `main` 和 `gitee-main` 分支；请分别推送对应分支和版本标签，避免将另一平台的提交历史或标签误推过去。`.release/`、依赖、构建缓存和本地配置不提交源码仓库。

## 许可文件

项目采用 Apache-2.0，品牌使用见 `TRADEMARKS.md`。桌面安装包包含 `LICENSE`、`NOTICE`、`TRADEMARKS.md` 和 `licenses/` 中保留的原有许可；内置字体的 OFL 声明随静态资源一起分发。更新许可后必须重新构建安装包，才能使发行附件中的许可与当前源码一致。
