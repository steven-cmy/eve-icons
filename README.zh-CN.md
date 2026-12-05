# eve-icons

[English](README.md)

一个提供 EVE Online 物品图标的小服务。图标由 CCP 官方数据生成，存放在 Cloudflare R2，
由 Cloudflare Worker 对外提供，并支持按需组合角标和缩放。

## URL

| URL | 结果 |
|---|---|
| `/{typeID}_{size}.png` | 默认风格（Old Style）的图标 |
| `/{style}/{typeID}_{size}.png` | 指定风格的图标 |
| `/{style}/{typeID}_{size}_bpc.png` | 蓝图拷贝图标 |
| `/clean/{typeID}_{size}.png?overlays=…&badges=…` | Clean 底图加上你选择的角标 |
| `/types/{typeID}.json` | 该物品有哪些角标，以及是否是蓝图 |
| `/build.json` | 文件对应的游戏版本号 |

**风格**

| 风格 | 内容 |
|---|---|
| `old`（默认） | 旧版带光泽的科技等级角标 |
| `new` | 游戏当前的科技等级角标 |
| `bonus` | 在 `new` 基础上增加槽位和 Alpha/Omega 角标 |
| `clean` | 不带任何角标 |

**尺寸**为 `32`、`64`、`128`、`256`。原图是 64 像素，所以 32 是缩小，128 和 256 是放大。
其他尺寸返回 `400`。

**自定义角标**只支持 `clean` 风格：

- `overlays` 是用逗号分隔的角标类别（`meta`、`module`、`clone`）或单个角标，
  例如 `meta-t2`、`clone-omega`。`none` 表示不画。
- `badges` 选择角标图案：`old`（默认）或 `new`。
- 只有物品本来就有的角标才会画。`meta-t1` 会画在没有其他科技等级角标的物品上。

示例：`/clean/2048_128.png?overlays=meta,module&badges=new`

图标不存在时返回 `404`。响应允许跨域使用，缓存一小时。

## 工作方式

```
CCP 服务器 ──► 图标生成器 (vendor/) ──► scripts/sync.ts ──► R2 ──► Worker (src/)
                在 GitHub Actions 中运行
```

- `.github/workflows/sync.yml` 每小时检查一次 CCP 的客户端版本号。版本变了就生成四种风格，
  并只上传存储里还没有的文件。
- 生成器是 [TurtleTools 的 `eveicongenerator`](https://github.com/SentientTurtle/EVE-TurtleTools)，
  固定在某个提交并复制到 `vendor/turtletools/`（见 `vendor/turtletools/VENDOR.md`）。
  它直接读取 CCP 的资源服务器和静态数据。
- Worker 从 R2 读取文件。预设风格原样返回；自定义角标和其他尺寸用 WebAssembly 图像库处理并缓存。

## 使用

需要 Node.js 24（22.6 以上加 `--experimental-strip-types` 也可以）和 `unzip`。

```sh
npm ci
npm test
npm run dev     # 本地运行 Worker，需要 R2 绑定，见 wrangler.toml
```

要运行同步工作流，先创建 R2 存储桶和对它有编辑权限的 API 令牌，再在仓库里添加：

- Secrets：`R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET`
- 变量 `USER_AGENT`：写明项目名称和联系方式，会随请求发给 CCP 的服务器。

在 `wrangler.toml` 里填好 `bucket_name`，用 `npx wrangler deploy` 部署。

不想用 R2 时可以同步到本地目录：
`npm run sync -- --bundles <含 old.zip new.zip bonus.zip clean.zip 的目录> --target dir:./store --build 1`

## 版权

EVE Online 及其标志是 CCP hf. 的注册商标，保留所有权利。图标是 CCP 的资产，
依据 [EVE Online 开发者许可协议](https://developers.eveonline.com/license-agreement)使用。
生成器来自 SentientTurtle，许可条款见 `vendor/turtletools/LICENSE.md`。
