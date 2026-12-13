# 整数云 AI 视频

整数云桌面端的视频创作插件。可通过主会话或右侧工作台编写剧本、管理资产、制作分镜和生成视频，支持导出素材和本地合成 MP4。

[整数云官网](https://zhengshuyun.com/) · [开发说明](docs/development.md) · [更新日志](CHANGELOG.md)

## 安装与使用

1. 在桌面端进入「设置 → 插件管理 → 添加插件 → 安装第三方插件」，填写与系统和处理器匹配的 `.tgz` 插件包绝对路径，安装并启用。
2. 在账号设置中选择 [API 密钥](https://zhengshuyun.com/console/api-keys)，从聊天右侧边栏的「开始」页打开「整数云 AI 视频」。

项目默认保存在 `~/Documents/整数云影视/`，可在设置中切换目录。工作台不提供云端备份。调用模型时，相关文本和参考素材会发送给整数云模型服务。

## 本地开发

需要 Node.js 24.12.0 或更高版本和 pnpm 10。先运行 `pnpm install --frozen-lockfile` 安装依赖。

- `pnpm dev` 启动[本机调试页](http://127.0.0.1:5178)。AI 编剧和剧本拆解依赖桌面端主会话。
- `pnpm check` 检查 TypeScript 类型。
- `pnpm pack:plugin` 为当前平台打包，输出到 `dist/<系统>-<架构>/`。

调试页建议通过环境变量 `ZHENGSHUYUN_API_KEY` 配置密钥。手动填写的密钥会以明文保存在本机。

## 版权与许可

Copyright © 2026 整数科技（丽水）有限公司

自有代码采用 [Apache License 2.0](LICENSE)，署名信息见 [NOTICE](NOTICE)。第三方组件、字体和工具沿用各自的许可证。
