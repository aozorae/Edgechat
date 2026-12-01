# Cloudflare 日志与计费

## 更新已有部署

- **GitHub Actions**：同步包含此配置的版本，并确认 `00 Deploy Worker` 成功部署。工作流从模板生成部署配置，默认关闭 Worker 持久化日志、自动调用日志、Traces、Issues 和 Workers Logpush。
- **手动部署**：先运行 `npm ci`。将 [`wrangler.example.toml`](../wrangler.example.toml) 里的顶层 `logpush = false` 和整个 `[observability]` 配置块（含子表）合并到实际使用的 Wrangler 配置。使用命名环境时，也核对该环境有无覆盖。保留自己的 Worker 名、数据库 ID 和绑定，再重新部署。
- **R2**：在原生 R2 桶的 Settings 中单独检查 **Data Access Logs**。没有对象访问审计需求时可关闭。它有独立开关，会与其他 Observability 数据共用账户额度。

部署后，可在目标 Worker 的 Observability 设置核对开关，在 Cloudflare **Manage Account → Billing → Billable Usage** 查看账户摄入和存储。此前保留的遥测到期前仍可能计存储。其他账户数据集以及 Workers、D1、R2 等服务各自的用量费用仍按 Cloudflare 规则计算。[Observability 定价](https://developers.cloudflare.com/observability/pricing/) · [R2 Data Access Logs](https://developers.cloudflare.com/r2/buckets/data-access-logs/)

## 日常排障

站内管理员操作记录继续写入 D1。临时需要运行时日志时，在终端执行 `npx wrangler tail <Worker名称> --status error`。实时流不会写入 Workers Logs，但输出可能含敏感信息。共享前先删去请求 URL 中的凭据、Cookie 和其他个人数据。[实时日志](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/)

## Logging and billing

- **GitHub Actions** applies the template through `00 Deploy Worker`. Make sure that run succeeds after syncing the update.
- **Manual deployment** requires `npm ci` and merging the top-level `logpush = false` setting and all `[observability]` tables from [the template](../wrangler.example.toml) into your active Wrangler config. Check named environment overrides, retain your own resource bindings, and redeploy.
- **R2 Data Access Logs** have their own bucket-level switch and use the account’s shared allowance. Turn them off in bucket settings if you do not need object access logs. Check **Billable Usage** for ingestion and storage. Previously retained telemetry can still be metered until expiry, and other Cloudflare services have their own usage charges. [Observability pricing](https://developers.cloudflare.com/observability/pricing/) · [R2 Data Access Logs](https://developers.cloudflare.com/r2/buckets/data-access-logs/)

Administrator activity records are still written to D1. For temporary troubleshooting, use `npx wrangler tail <worker-name> --status error` to stream without writing to Workers Logs. Remove credentials and personal data before sharing output. [Real-time logs](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/)
