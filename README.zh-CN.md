# eve-icons

[English](README.md)

一个提供 EVE Online 物品图标的小服务。图标由 CCP 官方数据生成，存放在 Cloudflare R2，
由 Cloudflare Worker 对外提供，并支持按需组合角标和缩放。

完整规格说明：[docs/SPEC.zh-CN.md](docs/SPEC.zh-CN.md)

## URL

| URL | 结果 |
|---|---|
| `/{typeID}_{size}.png` | 默认风格（Old Style）的图标 |
| `/{style}/{typeID}_{size}.png` | 指定风格的图标 |
| `/{style}/{typeID}_{size}_bpo.png` | 该物品的蓝图原版外观 |
| `/{style}/{typeID}_{size}_bpc.png` | 该物品的蓝图拷贝外观 |
| `/clean/{typeID}_{size}.png?overlays=…&add=…&badges=…` | Clean 底图加上你选择的角标 |
| `/` 或 `/openapi.json` | 整个 API 的 OpenAPI 3 文档，给工具和脚本用 |
| `/badges/{name}_{size}.png` | 单独的角标，透明背景，位于画布对应角落 |
| `/badges.json` | 所有可用的角标名称 |
| `/types/{typeID}.json` | 该物品有哪些角标，以及是否是蓝图 |
| `/build.json` | 文件对应的游戏版本号 |

**风格**

| 风格 | 内容 |
|---|---|
| `old`（默认） | 旧版带光泽的科技等级角标 |
| `new` | 游戏当前的科技等级角标 |
| `bonus` | 在 `new` 基础上增加槽位和 Alpha/Omega 角标 |
| `clean` | 不带任何角标 |

**尺寸**为 `32`、`64`、`128`、`256`；部署允许时还有 `512`、`1024`（配置项 `MAX_SIZE`，见下）。原图是 64 像素，所以 32 是缩小，更大的是放大。其他尺寸返回 `400`。

**最大尺寸。** 代码支持 CCP 图片服务提供的全部尺寸（32 到 1024）。`wrangler.toml` 里 `[vars]` 的 `MAX_SIZE` 决定最大提供到多少，默认 `256`，适合 Workers 免费版（每请求 CPU 10 ms）。只有付费版才建议改成 `512` 或 `1024`：缩放耗时 512 约 18 ms、1024 约 83 ms。
其他尺寸返回 `400`。

**蓝图外观**：对蓝图来说，`_bpo` 是原版（和不带后缀的地址相同），`_bpc` 是拷贝。
对其他物品，它们会给图标套上蓝图外观：蓝图背景、物品图标、蓝图叠加层，再加上该风格自己的角标。
反应公式没有拷贝，遗物两种外观都没有。铺满整个方块的图标（舰船等有 3D 渲染图的物品）会把背景
几乎完全盖住，所以这类物品的蓝图外观很淡。

**自定义角标**只支持 `clean` 风格，有两种方式，可以同时使用：

- `overlays` 画**物品本来就有的**角标。值是用逗号分隔的角标类别（`meta`、`module`、`clone`）
  或单个角标，例如 `meta-t2`。物品没有的角标会跳过。`meta-t1` 会画在没有其他科技等级角标的
  物品上。`none` 表示不画。
- `add` 画你指定的角标，**不管物品是什么**，按给定顺序画在物品自带角标之上。同一个角落里后画的会盖住先画的。
  示例：`add=meta-t2,module-high,clone-omega`。
- `badges` 选择角标图案：`old`（默认）或 `new`。

角标名是 `meta-*`、`module-*`、`clone-*`，位置由前缀决定（`meta` 左上、`clone` 右上、
`module` 右下）。完整列表也可从 `/badges.json` 获取。

| 名称 | 含义 |
|---|---|
| `meta-t1`、`meta-t2`、`meta-t3` | 科技一、二、三级 |
| `meta-faction`、`meta-deadspace`、`meta-officer`、`meta-storyline` | 势力、死亡空间、官员、剧情 |
| `meta-abyssal`、`meta-aberrant`、`meta-academy`、`meta-nes`、`meta-timelimited` | 深渊、异变、学院、新伊甸商店、限时 |
| `meta-structure-t1`、`meta-structure-t2`、`meta-structure-faction` | 建筑科技等级 |
| `module-high`、`module-medium`、`module-low`、`module-rig`、`module-subsystem` | 模块槽位（高、中、低、改装件、子系统） |
| `clone-alpha`、`clone-omega` | Alpha、Omega 克隆 |

示例：

- `/clean/2048_128.png?overlays=meta,module&badges=new`：物品自带的角标，新版图案
- `/clean/648_64.png?add=meta-faction,clone-omega`：随意指定角标
- `/clean/648_64_bpc.png?add=meta-t2`：把任意物品做成蓝图拷贝外观并加上指定角标

图标不存在时返回 `404`。响应允许跨域使用，浏览器可缓存一周。

## 工作方式

```
CCP 服务器 ──► 图标生成器 (vendor/) ──► scripts/sync.ts ──► R2 ──► Worker (src/)
                在 GitHub Actions 中运行
```

- `.github/workflows/sync.yml` 在每天停机维护之后运行（UTC 11:30，13:00 和 16:00 各重试一次，
  以防新版本还没发布）。它检查 CCP 的客户端版本号，版本变了就生成四种风格，并只上传存储里
  还没有的文件。也可以手动运行，勾选 `force` 即使版本号没变也会重新生成。
- 生成器是 [TurtleTools 的 `eveicongenerator`](https://github.com/SentientTurtle/EVE-TurtleTools)，
  固定在某个提交并复制到 `vendor/turtletools/`（见 `vendor/turtletools/VENDOR.md`）。
  它直接读取 CCP 的资源服务器和静态数据。
- Worker 从 R2 读取文件。预设风格原样返回；自定义角标和其他尺寸用 WebAssembly 图像库处理并缓存。

## 部署自己的服务

把仓库 fork 或克隆到你自己的 GitHub 账号，然后按顺序操作。需要一个 Cloudflare 账号；只有想用自己的域名时，才需要一个托管在 Cloudflare 的域名。

1. **创建 R2 存储桶**，并创建对它有读写权限的 R2 API 令牌。桶名要和 `wrangler.toml` 里的 `bucket_name`（`eve-icons`）一致，改哪一边都行。
2. **添加仓库 Secrets**（Settings，Secrets and variables，Actions，Secrets）：
   - `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET`：存储桶和它的令牌。
   - `CONTACT_EMAIL`：只填你的邮箱地址。同步工作流会用它拼出发给 CCP 服务器的 User-Agent，格式遵循
     [ESI 指南](https://developers.eveonline.com/docs/services/esi/best-practices/#user-agents)：
     `eve-icons/<版本号> (<邮箱>; +https://github.com/<owner>/eve-icons)`。版本号取自 `package.json`，
     发布新版本时在那里修改即可。邮箱是 Secret：工作流会在日志里隐藏它，并在保留日志文件前把它删掉。
     见 `scripts/user-agent.ts`。
   - `CLOUDFLARE_API_TOKEN`（对 Workers 脚本有编辑权限；用域名时还需要该区域的路由和 DNS 编辑权限）和 `CLOUDFLARE_ACCOUNT_ID`：部署工作流使用。
3. **先把存储桶填满。** 在 Actions 页手动运行 `sync` 工作流并勾选 `force`。第一次会生成四种风格的全部图标，需要一些时间。之后它每天在 CCP 停机维护后自动运行。fork 出来的仓库要先在它的 Actions 页启用工作流，GitHub 才会运行定时任务。
4. **再部署 Worker。** 手动运行 `deploy` 工作流，或者往 `main` 推送对 `src/` 或 `wrangler.toml` 的修改。它会先检查类型和测试，再执行 `wrangler deploy`。手动部署：`npx wrangler deploy`。
5. **可选：自己的域名。** 不设置时，Worker 用它的 `workers.dev` 地址（`https://eve-icons.<你的子域>.workers.dev`）。要用域名，就加仓库**变量**（Variables 页，不是 Secrets）`ICON_DOMAIN`，值是主机名，例如 `icons.example.com`，然后再运行一次 `deploy`。该主机名必须在你 Cloudflare 账号下的某个区域里，并且不能已有 DNS 记录：记录由 Cloudflare 自动创建，已有记录时部署会报 “already has externally managed DNS records”，这时先删掉旧记录，再重新运行 `deploy`。手动部署：`npx wrangler deploy --domain icons.example.com`。设了域名后，`workers.dev` 会被关闭。
6. **可选：更大的尺寸。** `wrangler.toml` 里的 `MAX_SIZE` 是 `256`，适合 Workers 免费版。只有付费版才改成 `512` 或 `1024`（见上面的“最大尺寸”），然后重新部署。

验证：打开 `https://<你的地址>/648_64.png`，以及 `https://<你的地址>/build.json` 查看已存的构建号。桶还是空的时，图标请求会返回 `404`。

本地开发：

```sh
npm ci
npm test
npm run dev     # 本地运行 Worker，需要 R2 绑定，见 wrangler.toml
```

需要 Node.js 24（22.6 以上加 `--experimental-strip-types` 也可以）和 `unzip`。

不想用 R2 时可以同步到本地目录：
`npm run sync -- --bundles <含 old.zip new.zip bonus.zip clean.zip 的目录> --target dir:./store --build 1`

## 版权

本仓库的代码使用 MIT 许可证（`LICENSE`），`vendor/` 除外，它保留自己的许可证。
EVE Online 及其标志是 CCP hf. 的注册商标，保留所有权利。图标是 CCP 的资产，依据
[EVE Online 开发者许可协议](https://developers.eveonline.com/license-agreement)使用，该协议只允许
非商业用途：不要对基于本项目的服务收费。完整声明见 `NOTICE.md`。
