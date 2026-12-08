# 汇比比 (HuiBiBi) · 中国各大银行实时比价与汇率报警

一个面向本地自部署与开源协作的中国各大银行外汇牌价实时比价、并行换算、纯本地隐私外汇账本与全通道汇率报警 Web 应用。  
已原生直连 **中国银行 (BOC)**、**中国建设银行 (CCB)**、**招商银行 (CMB)** 实时官网数据源，并预留统一的 `BankAdapter` 适配器接口供社区扩展更多银行。

## 核心功能

- **三行官网实时直连与一键比价**：原生直连 **中国银行 (HTML)**、**中国建设银行 (XML)**、**招商银行 (JSON)** 实时牌价，支持按「购汇最省 / 结汇最赚」排序、**买卖点差 %** 与 **钞汇差防坑提示**。
- **多银行并行换算器（含电汇费开关）**：支持加减乘除算式输入（如 `3500+1500`），同屏对比多家银行购汇/结汇金额与差价，支持勾选 **境内跨境电汇参考费（手续费 + 电报费 / 优惠减免）** 对比真实总成本。
- **币种详情与交互走势图**：本地沉淀 30 天时序快照（`data/history.json`），支持 `24h / 7d / 30d` 交互式曲线、区间最高/最低/均值/历史分位与多行横评。
- **四合一汇率报警 + 10 通道免费推送**：
  - 支持 **固定目标价**、**24h/7d/30d 智能极值**、**异动波动** 与 **阶梯网格分批报警**（一键批量生成 2–6 批阶梯闹钟）。
  - 支持浏览器桌面通知 + 音效 + 10 种零成本自托管推送通道：**Server酱 / PushPlus / WxPusher（个人微信）**、**企业微信**、**飞书**、**钉钉**、**Bark (iOS)**、**ntfy (安卓/桌面)**、**Telegram**、**通用 Webhook**。
- **纯本地隐私外汇账本**：所有购汇/结汇记录 100% 存于浏览器本地 `localStorage`（绝不上传服务器），自动计算持仓均价、实时浮盈浮亏、**当年个人 $50,000 便利化额度备忘进度条**，支持 JSON 一键备份恢复。
- **BYOK（自带 Key）AI 能力**：支持接入用户自己的 OpenAI / Gemini / DeepSeek / 通义千问 / 本地 Ollama 接口，解锁 **一句话自然语言建报警**（无 Key 亦可本地离线解析）与 **银行回单截图 OCR 自动记账**。

## 银行支持路线图

| 银行 | 状态 | 适配器路径 |
| --- | --- | --- |
| 中国银行 (BOC) | ✅ 已上线（官网实时 HTML） | `server/banks/boc.ts` |
| 中国建设银行 (CCB) | ✅ 已上线（官网实时 XML） | `server/banks/ccb.ts` |
| 招商银行 (CMB) | ✅ 已上线（一网通实时 JSON） | `server/banks/cmb.ts` |
| 中国工商银行 (ICBC) | 🚧 计划支持 | 欢迎 PR |
| 中国农业银行 (ABC) | 🚧 计划支持 | 欢迎 PR |

## 快速开始

### 环境要求

- Node.js >= 20

### 本地开发运行

```bash
npm install
npm run dev
```

启动后访问：
- 前端开发服务器：`http://localhost:5173`
- 后端 API 服务：`http://localhost:3001`

### 生产构建与运行

```bash
npm run build
npm start
```

生产模式下后端会自动托管 `dist/` 静态资源，访问 `http://localhost:3001` 即可。

### 运行单元测试

```bash
npm test
```

## REST API 一览

- `GET /api/banks` — 获取支持的银行列表与状态
- `GET /api/rates?bank=boc&refresh=true` — 获取指定银行最新汇率与本次新触发的报警事件
- `GET /api/alerts` — 获取所有报警规则与触发历史
- `POST /api/alerts` — 创建报警规则
- `PATCH /api/alerts/:id` — 修改或启用/暂停报警规则
- `DELETE /api/alerts/:id` — 删除报警规则
- `POST /api/alerts/test` — 发送一条模拟报警事件用于验证通知
- `DELETE /api/alerts/events` — 清空触发历史

## 如何贡献新银行适配器

1. 在 `server/banks/` 下新建银行解析文件（例如 `icbc.ts`），导出 `fetchIcbcRates()`，返回统一的 `ExchangeRate[]` 结构（基准单位为每 100 外币）。
2. 在 `server/banks/registry.ts` 中将该银行的 `status` 改为 `'active'` 并在 `ADAPTERS` 中注册。
3. 在 `server/tests/` 中为该银行的 HTML/JSON 解析器补充单元测试。

## 安全与免责声明

- **隐私与密钥安全**：`data/` 目录（包含你的报警规则、Webhook URL 与 BYOK AI API Key）已默认写入 `.gitignore`，请勿手动提交到公开仓库。如需将服务暴露到公网，强烈建议通过反向代理（Basic Auth / Authelia）或 Tailscale / Cloudflare Access 做好访问控制。
- **免责声明**：本项目仅用于个人学习与参考，所有实时牌价、买卖点差与电汇参考费率均来源于银行公开页面或公开费率表，不构成任何外汇交易或投资建议，实际交易请以各银行官方 App 与柜台最终成交为准。

## License

[MIT](./LICENSE)
