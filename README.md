# 整数云 AI 视频

整数云桌面端的视频创作插件。可通过主会话或右侧工作台编写剧本、管理资产、制作分镜和生成视频，支持导出素材和本地合成 MP4。

[整数云官网](https://zhengshuyun.com/) · [开发说明](docs/development.md) · [更新日志](CHANGELOG.md)

## 安装与使用

1. 插件上架后，在整数云桌面端的扩展市场搜索「整数云 AI 视频」，安装并启用。也可以进入「设置 → 插件管理 → 添加插件 → 安装第三方插件」，填写通用 `.tgz` 安装包的绝对路径或下载链接。
2. 在账号设置中选择 [API 密钥](https://zhengshuyun.com/console/api-keys)，从聊天右侧边栏的「开始」页打开「整数云 AI 视频」。

Windows、macOS 和 Linux 共用一个插件包。安装时需要联网，安装器会按系统和处理器下载 FFmpeg 和 FFprobe，无需手动选择。若提示合成组件缺失，请检查安装源是否可用，保留可选依赖后重新安装。

项目默认保存在 `~/Documents/整数云视频/`。如果只有旧目录 `~/Documents/整数云影视/`，升级后会继续使用它。你可以在设置中切换项目目录。

工作台不提供云端备份。调用模型时，相关文本和参考素材会发送给整数云模型服务。

## 本地开发

需要 Node.js 24.12.0 或更高版本和 pnpm 10。先运行 `pnpm install --frozen-lockfile` 安装依赖。

- `pnpm dev` 启动[本机调试页](http://127.0.0.1:5178)。AI 编剧和剧本拆解依赖桌面端主会话。
- `pnpm check` 检查 TypeScript 类型。
- `pnpm build` 更新仓库内的插件运行文件 `lib/`。
- `pnpm pack:plugin` 重新构建并在 `dist/` 下生成通用 `.tgz` 安装包。

调试页建议通过环境变量 `ZHENGSHUYUN_API_KEY` 配置密钥。手动填写的密钥会以明文保存在本机。

## 版权与许可

Copyright © 2026 整数科技（丽水）有限公司

自有代码采用 [Apache License 2.0](LICENSE)，署名信息见 [NOTICE](NOTICE)。第三方组件、字体和工具沿用各自的许可证。
