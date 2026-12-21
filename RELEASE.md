# LynxCodeDocs 安装包构建 / Desktop packaging

所有构建输出和临时打包文件都在当前项目的 `.release/`，该目录不提交 Git。源码、依赖、开发数据和原始仓库历史不会装入安装包。

需要 Node.js 22。首次执行 `npm ci`。

当前发布版本为 0.1.0，发行文件包括 Windows x64 EXE，以及 macOS arm64（Apple Silicon）和 x64（Intel）DMG。请按操作系统和处理器架构选择安装包。Release 仅保留这三个安装包及平台自动生成的 Source code (zip)、Source code (tar.gz)，共五个文件；安装包 SHA-256 校验值见发布说明，本地构建仍生成校验清单。

源码：[GitHub](https://github.com/yunji-hub/LynxCodeDocs) / [Gitee](https://gitee.com/zhangshangyunji/lynxcodedocs)。
发行版：[GitHub v0.1.0](https://github.com/yunji-hub/LynxCodeDocs/releases/tag/v0.1.0) / [Gitee v0.1.0](https://gitee.com/zhangshangyunji/lynxcodedocs/releases/tag/v0.1.0)。

## Windows x64

在 Windows 运行 `npm run package:win`。
输出：`.release/win-x64/LynxCodeDocs-windows-x64-setup-0.1.0.exe`。
相同版本、平台和架构再次打包会覆盖同名安装包；版本号取自 `package.json`。`SHA256SUMS.txt` 用于校验生成文件。构建还会产生暂存目录和未安装的应用目录，测试完成后可清理；请保留最新安装包及其校验文件。

NSIS 支持选择安装路径，不需要管理员权限；卸载保留本地文档。当前 Windows 发行包未签名。

## macOS arm64 / x64

在 Mac 分别运行 `npm run package:mac:arm64`、`npm run package:mac:x64`。
也可直接运行 `node scripts/build-mac-arm64.mjs`、`node scripts/build-mac-x64.mjs`。两个架构请依次构建，不要同时运行。
输出：`.release/LynxCodeDocs-mac-arm64-0.1.0.dmg` 和 `.release/LynxCodeDocs-mac-x64-0.1.0.dmg`。同名覆盖，版本取自 `package.json`；校验值写入 `.release/SHA256SUMS.txt`。
本地未签名测试：命令后追加 `-- --test-package`。此类文件不是 Apple 公证发行包。
正式发行需在 Mac 钥匙串中安装 Developer ID Application 证书，并设置 `CSC_NAME`。公证使用已有 `APPLE_KEYCHAIN_PROFILE`，或 `APPLE_ID`、`APPLE_APP_SPECIFIC_PASSWORD`、`APPLE_TEAM_ID`，也支持 Apple API Key。不要把证书或密码提交到仓库。

新终端最简步骤（项目路径、证书名称及公证配置名使用自己的）：

```sh
cd /你的路径/LynxCodeDocs
git pull --ff-only
npm ci
security find-identity -v -p codesigning
export CSC_NAME='证书名称 (TEAM_ID)'
export APPLE_KEYCHAIN_PROFILE='已有公证配置名称'
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_CUSTOM_DIR=33.4.11 node scripts/build-mac-x64.mjs
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_CUSTOM_DIR=33.4.11 node scripts/build-mac-arm64.mjs
```

`CSC_NAME` 不包含 `Developer ID Application:` 前缀。脚本校验 Electron 下载文件及应用架构，正式包完成签名、公证和票据验证后才输出 `Package verified`。当前 Windows 环境不能实际构建或验证 Mac 安装包。

For macOS, run `npm ci`, configure your installed Developer ID certificate through `CSC_NAME` and your notarization credentials (such as `APPLE_KEYCHAIN_PROFILE`), then run `node scripts/build-mac-x64.mjs` followed by `node scripts/build-mac-arm64.mjs`. DMGs and SHA256 checksums are written directly to `.release/`. Use `--test-package` only for local test builds; these are not notarized distribution packages.

GitHub Actions 提供手动工作流，分别在原生 Windows、Apple Silicon Mac 和 Intel Mac 上构建、运行打包后加载测试，并上传安装包及 SHA256。默认未签名，仅用于测试；不自动发布 Release。

Windows 构建完成且尚未清理 `win-unpacked` 时，可运行 `npm run test:packaged:win` 检查打包后应用加载；该检查不安装 EXE。清理后需重新打包才能执行。Windows 安装包由维护者手动安装测试。Mac 必须在对应架构上执行加载及安装验证；跨架构构建成功不能代替真机测试。

浏览器和桌面应用的本地数据独立。安装包测试使用临时数据目录，不读取现有文档或 API Key。

## 源码提交

GitHub 的 `main` 分支使用英文提交信息，Gitee 的 `main` 分支使用中文提交信息，两边源码内容保持一致。本地分别使用 `main` 和 `gitee-main` 分支；请分别推送对应分支和版本标签，避免将另一平台的提交历史或标签误推过去。`.release/`、依赖、构建缓存和本地配置不提交源码仓库。

## 许可文件

项目采用 Apache-2.0，品牌使用见 `TRADEMARKS.md`。桌面安装包包含 `LICENSE`、`NOTICE` 和 `TRADEMARKS.md`；内置字体的 OFL 声明随静态资源一起分发。更新许可后必须重新构建安装包，才能使发行附件中的许可与当前源码一致。
