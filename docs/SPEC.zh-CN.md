# EVE 图标服务规格说明

本文与代码 `main` 分支保持一致。英文版：[SPEC.md](SPEC.md)。概览见 [../README.zh-CN.md](../README.zh-CN.md)。

分两部分：A 部分写给**使用**服务的开发者，B 部分写给**维护**服务的开发者。

## 1. 目标与范围

### 目标

- 按 `typeID` 通过固定的 HTTPS URL 提供 EVE Online 物品图标。
- 只依赖 CCP 官方数据（资源服务器和静态数据导出）。生成器代码固定在某个提交并放入本仓库，在本仓库的 CI 里运行；不以第三方发布包为数据来源。
- 提供多种外观：Old Style 科技等级角标（默认）、当前游戏角标、当前角标加模块和克隆角标、无角标的纯图标。
- 在纯图标上自由组合角标，任意物品都可画成蓝图原件或副本，支持多种尺寸。
- 游戏更新后自动更新。

### 非目标

- 不提供 512 px。源图是 64 px，不使用 render 大图。
- 不跳转或回落到 CCP 的图片服务，缺图直接 `404`。
- 没有账号、API Key、限流和写入接口。
- 不是商业服务，见第 12 节。

---

# A 部分：使用服务

参考部署的地址：`https://eve-icons.itworks.cc`；自己部署则是 `workers.dev` 地址或 `ICON_DOMAIN` 里设置的域名。下文写作 `{base}`。所有接口支持 `GET` 和 `HEAD`；其他方法返回 `405`，并带 `Allow: GET, HEAD`。

## 2. 图标 URL

```
{base}/[{style}/]{typeID}_{size}[_{variant}].png[?overlays=…][&add=…][&badges=…]
```

| 部分 | 取值 | 默认 |
|---|---|---|
| `style` | `old`、`new`、`bonus`、`clean` | 省略该段时为 `old` |
| `typeID` | 正整数，最多 9 位 | 必填 |
| `size` | `32`、`64`、`128`、`256`，`MAX_SIZE` 允许时还有 `512`、`1024` | 必填 |
| `variant` | `bpo`、`bpc` | 物品本身 |

示例：`/34_64.png`、`/new/34_64.png`、`/clean/34_128.png`、`/648_64_bpc.png`。

### 2.1 风格

| 风格 | 画什么 |
|---|---|
| `old` | 旧版光泽科技等级角标，按物品自己的科技等级。 |
| `new` | 游戏现在使用的科技等级角标。 |
| `bonus` | `new` 加模块槽位角标和 Alpha/Omega 克隆角标。 |
| `clean` | 无角标，是自定义组合的底图。 |

预设（`old`、`new`、`bonus`，以及不带参数的 `clean`，64 px）是生成器产出的文件，原样返回。其余情况由 Worker 现场绘制。

### 2.2 尺寸

源图是 64 px。`64` 返回存好的原图。其他尺寸由重采样得到，所以 `128` 及以上是放大，不会更清晰。

代码支持 CCP 图片服务的全部尺寸：`32`、`64`、`128`、`256`、`512`、`1024`。Worker 变量 `MAX_SIZE`（`wrangler.toml` 的 `[vars]`）决定最大提供到哪个尺寸，超过返回 `400`。取值必须是这六个之一，其他值或不设置都按 `256` 处理。图标和角标用同一个上限，`/openapi.json` 列出当前部署实际提供的尺寸。CPU 开销见第 11 节。

### 2.3 变体 `_bpo` 和 `_bpc`

`_bpo` 把物品画成蓝图原件的样子，`_bpc` 画成蓝图副本的样子。

| 物品 | `_bpo` | `_bpc` |
|---|---|---|
| 蓝图 | 存好的图标 | 存好的副本图标，没有则 `404` |
| 反应配方 | 存好的图标 | `404` |
| 遗物 | `404` | `404` |
| 其他物品 | 现场绘制 | 现场绘制 |

现场绘制的蓝图外观依次是：CCP 的蓝图底纹、物品图标、叠加（加法混合）的蓝图覆盖层、角标。带 3D render 的物品图标铺满整个方块，底纹在它们身上不明显。

### 2.4 自定义角标（仅 `clean`）

`overlays` 和 `add` 只能用在 `clean` 风格上，其他风格返回 `400`。两者可同时使用。列表用逗号分隔，最多 16 项，不区分大小写。

- `overlays=…`：画**物品本来就有的**角标。每项可以是类别（`meta`、`module`、`clone`）或单个角标名。物品没有的角标会跳过。没有其他科技等级角标的物品会画 `meta-t1`。`none` 或空值表示什么都不画。
- `add=…`：**不管物品是什么**，按给定顺序画出指定角标，画在物品自己的角标之后。同一角落里，后面的盖住前面的。名字不存在返回 `400`。
- `badges=old|new`：用哪套角标图。默认 `old`。

角标在 64 px 图标上的位置由类别决定：`meta` 左上 (0,0)，`clone` 右上 (48,0)，`module` 右下 (48,48)。角标是 16×16，先画再缩放。

示例：

- `/clean/2048_128.png?overlays=meta,module&badges=new`
- `/clean/648_64.png?add=meta-faction,clone-omega`
- `/clean/648_64_bpc.png?add=meta-t2`

### 2.4.1 单独的角标

```
{base}/badges/{badge}_{size}[?badges=old|new][&crop]
```

只返回一个角标的透明 PNG（`{base}/badges/meta-t2_64.png`、`{base}/badges/clone-omega_128.png?badges=new`）。画布与图标同样是正方形，角标位于它在图标上的位置（`meta` 左上、`clone` 右上、`module` 右下），因此可以不加任何偏移，直接叠在同尺寸的图标上。尺寸同 2.2 节；角标原图是 64 px 画布上的 16×16，其他尺寸为重采样结果。名字见 `/badges.json`；名字不存在返回 `404`，尺寸、角标集或 `crop` 取值不支持返回 `400`。

加上 `crop`（或 `crop=1`）只返回角标本身，不带空白画布：`64` 时是 16×16，`32` 时 8×8，`128` 时 32×32，`256` 时 64×64，即与它在对应尺寸图标上的大小一致。

### 2.5 角标名

名字是 `meta-*`、`module-*` 或 `clone-*`。实时列表见 `{base}/badges.json`。

| 名称 | 含义 |
|---|---|
| `meta-t1`、`meta-t2`、`meta-t3` | 科技一、二、三级 |
| `meta-faction`、`meta-deadspace`、`meta-officer`、`meta-storyline` | 势力、死亡空间、官员、剧情 |
| `meta-abyssal`、`meta-aberrant`、`meta-academy`、`meta-nes`、`meta-timelimited` | 深渊、异变、学院、新伊甸商店、限时 |
| `meta-structure-t1`、`meta-structure-t2`、`meta-structure-faction` | 建筑科技等级 |
| `module-high`、`module-medium`、`module-low`、`module-rig`、`module-subsystem` | 模块槽位（高、中、低、改装件、子系统） |
| `clone-alpha`、`clone-omega` | Alpha、Omega 克隆 |

## 3. 其他接口

| 路径 | 响应 |
|---|---|
| `/`、`/openapi.json` | 整个 API 的 OpenAPI 3 JSON 文档（路径、参数、风格/尺寸/角标的枚举、错误响应、本规格说明和许可说明的链接）。由 Worker 自己使用的常量生成，不会和代码脱节。工具和智能体从这里开始即可。`Cache-Control: public, max-age=3600`。 |
| `/build.json` | `{ "build": 数字, "generatedAt": ISO 时间, "types": { "<风格>": 数量 } }`：数据对应的游戏版本号。 |
| `/badges.json` | `{ "badges": { "<名称>": "<含义>" } }` |
| `/types/{typeID}.json` | `{ "typeId": 数字, "kind": "bp"\|"re"\|"rl"\|null, "blueprintCopy": 布尔, "badges": 字符串数组 }`。`kind`：`bp` 蓝图，`re` 反应配方，`rl` 遗物。`badges` 是物品自己的角标。类型不存在返回 `404`。 |

## 4. 错误

错误是一行纯文本（`text/plain; charset=utf-8`），状态码如下。只有 `404` 带缓存头（5 分钟），见第 5 节。

| 状态码 | 情况 |
|---|---|
| `400` | 尺寸不在列表里（消息会列出可用尺寸）；在 `clean` 以外的风格上用了 `overlays`/`add`；角标名无效或格式错误（消息会列出可用名称）；超过 16 项；`badges` 不是 `old` 或 `new`。 |
| `404` | 路径不存在；该物品没有图标；该物品没有此变体（见 2.3）；`/types/` 里的类型不存在。 |
| `405` | 不是 `GET` 或 `HEAD`。 |
| `503` | 存储里缺少蓝图底纹资源（数据还没同步）。 |

## 5. 缓存与响应头

- 图片以及 `/badges.json`：`Cache-Control: public, max-age=604800, stale-while-revalidate=86400`。图标几乎不变，缓存一周能让大多数请求不经过 Worker。代价：URL 不带版本号，新版本构建后，浏览器或边缘缓存最多会继续显示旧图 7 天（重新验证期间再加最多一天）。有意不提供清缓存流程，因此不需要任何令牌。客户端想更快看到新图，可以自己加一个无关的查询参数，或者用 `Cache-Control: no-cache` 重新验证。
- `/types/…`：`Cache-Control: public, max-age=86400, stale-while-revalidate=604800`。
- `404` 响应：`Cache-Control: public, max-age=300`，避免对不存在的图标反复请求。其他错误不带缓存头。
- `/build.json`：`Cache-Control: public, max-age=300`。
- 所有响应：`Access-Control-Allow-Origin: *`。
- 每张图片都带 `ETag`：原样返回的 64 px 预设用存储里的文件名，其余用绘制结果的哈希。`If-None-Match` 匹配时返回没有正文的 `304`。
- Worker 把现场绘制的图片放进 Cloudflare Cache API。缓存键是规范化后的 URL：`overlays` 各项排序，`add` 保持顺序（顺序有影响），再加 `badges` 套别。等价请求共用一条缓存。
- 游戏更新后 URL 不变，浏览器最多一周内可能还显示旧图。客户端需要自己失效缓存时，可以读 `/build.json`。

## 6. 前端接入

用类型 ID 和需要的尺寸拼 URL，选部署实际提供的最接近的尺寸（默认 `32` 到 `256`，见 `MAX_SIZE`）；请求大于 64 不会增加细节。

```ts
const BASE = import.meta.env.VITE_ICON_SERVICE_BASE ?? 'https://eve-icons.itworks.cc';

export function iconUrl(typeId: number, size: 32 | 64 | 128 | 256 | 512 | 1024 = 64, opts: { style?: string; bpc?: boolean } = {}) {
  const style = opts.style && opts.style !== 'old' ? `${opts.style}/` : '';
  return `${BASE}/${style}${typeId}_${size}${opts.bpc ? '_bpc' : ''}.png`;
}
```

EVE-Multitool：设置 `VITE_ICON_SERVICE_BASE=https://eve-icons.itworks.cc`（末尾不加斜杠）。拼 URL 的钩子在 `src/api/eis/eis.ts`，格式是 `{base}/{typeID}_{size}.png`，蓝图副本加 `_bpc` 后缀。如果页面设了内容安全策略（CSP），要把域名加进 `img-src`：

```
img-src 'self' data: https://eve-icons.itworks.cc
```

如果在浏览器里读 `/build.json` 或 `/types/…`，还要加进 `connect-src`。跨域是开放的。请遵守服务的缓存头，不要启动时把所有类型都请求一遍，只请求屏幕上要显示的。

---

# B 部分：维护服务

## 7. 架构

```
CCP 服务器 ──► 图标生成器 (vendor/) ──► scripts/sync.ts ──► R2 存储桶 ──► Worker (src/)
                在 GitHub Actions 中运行
```

| 路径 | 作用 |
|---|---|
| `src/layout.ts` | 存储布局和 URL 约定，Worker 和脚本共用。 |
| `src/route.ts` | URL 解析和校验，生成缓存键。 |
| `src/compose.ts` | 用 `@cf-wasm/photon` 绘制：角标、蓝图外观、缩放。 |
| `src/worker.ts` | 请求处理、读存储、缓存。 |
| `src/openapi.ts` | 用 `layout.ts` 的常量生成 `/` 返回的 OpenAPI 文档。新增路径或参数时要同步更新。 |
| `scripts/` | `check-build.ts`、`sync.ts`、`index-builder.ts`、`store.ts`、`user-agent.ts`、`redact-logs.py`、`check-upstream.sh`。 |
| `vendor/turtletools/` | 上游生成器在固定提交下的原样副本（见 `VENDOR.md`）。 |
| `assets/utility-list.txt` | 随 `clean` 一起导出的 CCP 资源（蓝图底纹和覆盖层）。 |
| `wrangler.toml` | Worker 名 `eve-icons`，不写路由（域名来自变量 `ICON_DOMAIN`，见 README），R2 绑定 `BUCKET` 对应存储桶 `eve-icons`。 |

绘制算术（`compose.ts` 里的 `over`、`addWeighted`）复刻了 Rust 的 `image` 和 `image-blend`（单精度、截断）；蓝图外观与用仓库内置 crate 构建的参照程序相比，300 个样本全部一致。请保持这一点。

## 8. 存储布局（R2）

```
blobs/{file}.png                 按内容哈希命名的图标，所有风格共用，不可变
index/{style}/{n}.json           分片 n = floor(typeID / 512)：{ "<typeID>": 条目 }
badges/{old|new}/{name}.png      16x16 角标图
assets/{bpo,bpo_overlay,bpc,bpc_overlay}.png   现场绘制蓝图外观用的图层
meta/build.json                  { build, generatedAt, types: { 风格: 数量 } }，最后写入
```

索引条目：`{ "i": "<图标文件>", "k"?: "bp"|"re"|"rl", "c"?: "<副本图标文件>", "o"?: ["<角标>", …] }`。`k` 标记图标本身已有特殊底纹的类型（反应配方先于蓝图判断，因为生成器也会给它们列出蓝图图标）。`o`（物品自己的角标）只出现在 `clean` 索引里。分片在 Worker 实例里缓存 5 分钟。

同步的写入顺序是：先 blobs，再角标和资源，再有变化的分片，最后写 `meta/build.json`，所以读取方不会看到指向缺失文件的索引。某个风格少于 20,000 个类型时同步会拒绝发布。旧 blob 从不删除。

## 9. 自动化

| 工作流 | 触发 | 作用 |
|---|---|---|
| `ci.yml` | push、pull request | 类型检查和测试（不需要网络和凭据）。 |
| `sync.yml` | 每天 UTC 11:30、13:00、16:00；手动（`force`） | `check` 任务：读取 CCP 客户端版本（`eveclient_TQ.json`），与 `meta/build.json` 比较。有变化（或 `force`）则进入 `generate` 任务：编译生成器，依次生成 `new`、`old`（`--old_overlays`）、`bonus`（`--module_overlays --clone_overlays`）、`clean`（`--external_overlays`，并导出蓝图资源），再运行 `scripts/sync.ts`。完整一次约 25 分钟；CCP 下载的数据会在两次运行之间缓存。 |
| `deploy.yml` | push 到 `main` 且改动了 `src/**`、`wrangler.toml`、`package*.json`；手动 | 类型检查、测试、`wrangler deploy`。 |
| `upstream-check.yml` | 每周一 UTC 06:17；手动 | 把 `vendor/turtletools/VENDOR.md` 里固定的上游提交与上游最新提交比较。vendor 的三个目录有改动时，建一个带 `upstream-update` 标签的 Issue；如果该 Issue 还开着就原地改正文；固定提交追上后自动关闭。不会修改 vendor 文件。 |

11:30 UTC 的那次紧接每日停机维护之后，后面两次用来兜住新版本还没发布的情况。对 CCP 的请求使用 `eve-icons/<版本> (<联系方式>; +https://github.com/<owner>/eve-icons)` 形式的 User-Agent，符合 [ESI 指南](https://developers.eveonline.com/docs/services/esi/best-practices/#user-agents)。版本号取自 `package.json`。

更新 vendor 的生成器：见 `vendor/turtletools/VENDOR.md`，之后用 `force` 手动跑一次 `sync`。

工作流不用 `actions/checkout`，而是用 `git init --object-format=sha256` 加 `git fetch`，因为本仓库使用 SHA-256 对象格式。要推送，请在用 `git init --object-format=sha256` 创建的克隆里操作。

## 10. 密钥与设置

仓库 **Secrets**（不需要仓库变量）：

| Secret | 使用者 | 用途 |
|---|---|---|
| `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET` | `sync.yml` | 通过 S3 兼容接口访问存储桶。 |
| `CONTACT_EMAIL` | `sync.yml` | 放进 User-Agent 的联系邮箱。仓库是公开的：不要把它写进代码、文档、测试或提交。工作流会遮盖它，`scripts/redact-logs.py` 会把它从保留的日志文件里去掉。 |
| `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` | `deploy.yml` | 部署 Worker（需要 Workers 脚本和路由的编辑权限，以及该域名区域的 DNS 权限）。 |
| 变量 `ICON_DOMAIN`（可选） | `deploy.yml` | 提供服务的主机名。不设则用 `workers.dev` 地址。该主机名不能已有 DNS 记录。 |

每个 Secret 只传给需要它的步骤。因为 `R2_BUCKET` 的值和仓库名相同，GitHub 可能在日志里把仓库名显示成 `***`，这是无害的。

`upstream-check.yml` 使用内置令牌，权限为 `issues: write`。

## 11. 限制与已知问题

- **源图尺寸：** 64 px。128 和 256 是放大。CCP 图片服务提供 32、64、128、256、512、1024（PNG）；代码全部支持，但 `MAX_SIZE` 默认是 256。缩放耗时（在 Node 里实测）512 约 18 ms、1024 约 83 ms，远超 Workers 免费版的 10 ms CPU，所以这两档需要付费版（CPU 30 秒）：在 `wrangler.toml` 里设 `MAX_SIZE = "512"` 或 `"1024"` 后部署。尚未在真实的付费部署上实测。
- **CPU：** Workers 免费版每个请求 CPU 上限 10 ms。在 Node 里实测：64 px 绘制约 0.2 ms，128 px 约 1.6 ms，256 px 约 5.6 ms。部署后已人工检查过 128、256、`_bpc` 和 `add` 请求，都正常；真实 CPU 时间可在 Cloudflare 后台（Workers，`eve-icons`，Metrics）查看。如果请求出现 1102 错误，需要升级套餐或把常用尺寸预生成。
- **请求额度：** Worker 绑定在自定义域名上，每个请求都会执行，包括命中缓存的。免费版每天 100,000 个请求。Cache API 只节省计算，不减少请求数。
- **蓝图外观偏淡：** 带 3D render 的物品图标铺满方块，现场绘制的蓝图底纹在它们身上不明显。
- **`clean` 底图略有不同：** 约 14,000 个有 render 的类型，`clean` 图标是 512 px render 缩小得到的，不是游戏的 64 px 图标。所以预设来自各自的包，只有自定义组合用 `clean`。`clean` 的蓝图图标已把原来烙在图上的角标抹掉。
- **源图缺失：** 生成器会报告少数没有图标的类型（build 3778828 时是 82346、82438、95458）。
- **尚未在生产验证：** 真实流量下的表现和高峰期 CPU 余量。

## 12. 许可与合规

本仓库代码是 MIT（`LICENSE`）。`vendor/turtletools/` 保留自己的 `LICENSE.md`（MIT，部分文件适用 EVE Online 开发者许可）。EVE Online 和 EVE 标志是 CCP hf. 的注册商标。图标是 CCP 的资产，依据 [EVE Online 开发者许可协议](https://developers.eveonline.com/license-agreement)使用：**仅限非商业用途，不得收取访问费用**，保留 CCP 的声明，不得暗示获得 CCP 认可。CCP 可以限制使用。不要把本服务做成付费产品。详见 `NOTICE.md`。
