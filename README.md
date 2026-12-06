# Inteyvat-Wiki 服务端

本仓库是 [Wiki](https://github.com/Inteyvat-Wiki/wiki) 的 Nitro 服务端子模块：读取已发布的 JSON 和图片，按语言和设置生成展示响应，提供全文索引、页内查询与鉴权发布接口。它不读取原始游戏数据，也不运行资源提取工具。

## 仓库结构

- `api/`、`routes/`、`plugins/`：Nitro 路由及运行时插件。
- `utils/`、`search/`：读取发布数据、转换 API 响应与建立搜索索引。哪些正文进入处理和索引由 `utils/text_fields.ts` 声明。
- `tests/`：不依赖站点界面的服务端回归，使用 Wiki 主仓库安装的依赖。
- [`docs/api.md`](docs/api.md)：公开 HTTP API 和管理协议。

## 开发与验证

本仓库不单独发布 npm 包或启动服务。Nuxt 配置、前后端共享协议和语言包仍由 Wiki 主仓库提供；公开数据类型来自 `@inteyvat-wiki/wiki-contracts`。要测试一个 server 分支，应在匹配的 Wiki 主仓库中运行：

```sh
git clone --recurse-submodules https://github.com/Inteyvat-Wiki/wiki.git
cd wiki
git submodule update --init --recursive
# 需要测试其他服务端版本时，在 server 子目录检出该分支或提交。
# 按主仓库说明安装依赖，配置 WIKI_DATA_ROOT 后：
npm run dev
```

用 `GET /api/menu` 检查读数据，再测试目标接口。在 Wiki 根目录运行 `npm run test:server`，单独验证数据目录、文本处理、搜索和上传；`npm run check` 还会检查前后端集成。交付代码时先提交本仓库改动，再由 Wiki 更新 `server` 子模块引用；生产部署构建的是整个 Wiki。

[网站部署](https://github.com/Inteyvat-Wiki/wiki#readme) · [完整导出与发布指南](https://github.com/Inteyvat-Wiki/wiki-data#readme)。代码与第三方内容见 [LICENSE](LICENSE)、[NOTICES](NOTICES.md)。
