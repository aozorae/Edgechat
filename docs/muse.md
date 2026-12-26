# 在 EdgeChat 群内使用 Muse

群成员发送 `@Muse 你好`，助手会引用原消息回答。只处理以 @Muse 和空格或分隔符开头的群聊文字，私信、附件、外部桥接消息和普通聊天均不会触发。无需 Telegram 机器人。

## 日常管理

- **EdgeChat → 管理后台 → 集成 → Muse 群聊助手**。超级管理员按群名或 ID 搜索，查看公开、私有及本人是否加入。勾选群后保存即可生效。取消勾选会阻止对应群的后续回复。暂停整个站点会保留选择。
- **Muse Relay → EdgeChat**。填写名称和角色，创建本实例唯一的专用助手。群内始终显示 Muse。点击「接入说明」，将说明与助手接入密钥分开交给实际回答的 Muse。管理密码仅用于登录 Relay。暂停、修改角色后记得保存，密钥在「运行与密钥」中维护。
- 首次保存群授权前沿用 `MUSE_ROOMS`。保存后 D1 中的选择优先，包括空名单。更换群无需部署，移除服务绑定可完全停用。不要在普通站点设置中添加凭据。

## 首次部署

两个 Worker 须位于同一 Cloudflare 账户，分别使用自己的数据库和密钥。只绑定受信任的 Worker。两端 `EDGECHAT_INSTANCE` 必须一致，限 1 到 64 位小写英文字母、数字、下划线和短横线。重建数据库请更换实例名。

1. 先部署 EdgeChat，入口为 `worker/src/worker.js`，暂不添加 MUSE 绑定。使用 Actions 时先用新版模板部署一次。保留现有资源和 Secrets。
2. 在 [Muse Relay](https://github.com/aozorae/muse-telegram-bridge) 的 Wrangler 配置中合并以下顶层字段。将 cfchat 替换为实际 Worker 名。可选的 EDGECHAT_URL 用于跳转到授权页，请设为自己的 HTTPS 站点地址。

```json
{
  "main": "src/worker.js",
  "vars": { "EDGECHAT_INSTANCE": "community", "EDGECHAT_URL": "https://chat.example.com" },
  "services": [{ "binding": "EDGECHAT", "service": "cfchat", "entrypoint": "MuseGateway" }]
}
```

3. 按 Relay 的部署指南配置独立的 ADMIN_PASSWORD 和 BRIDGE_KEY。使用有迁移记录的标准安装时运行 `npm run deploy`，确保应用至 0009。旧手动安装先核对表结构，避免重放已有迁移。
4. 回到 EdgeChat，在 Actions 使用的 `wrangler.example.toml` 或手动部署用的配置文件加入绑定，把变量合并进原有的 `[vars]` 段。替换实际 Relay 服务名和可选面板地址，再部署一次。

```toml
[[services]]
binding = "MUSE"
service = "muse-relay"
entrypoint = "EdgeChatGateway"

[vars]
EDGECHAT_INSTANCE = "community"
MUSE_PANEL_URL = "https://relay.example.com"
```

## 验证与排障

在两端刷新状态。服务未连通时核对两个命名入口、实例名和两边的版本。已连接时按上方步骤创建助手、授权并在自己已加入的群里提问。一直排队时检查助手是否暂停及最近轮询时间。无密钥检测不算轮询，空轮询也不能证明回复送达。进度通过 WebSocket 暂时显示，刷新后不恢复。接入失败时先排查配置再重新提问。

## 数据范围

授权群内所有能发言的成员均可消耗助手额度，回答群内可见。建议使用没有私人文件和账号操作权限的独立助手，并提前告知成员。Relay 接收问题正文、实例名、群 ID、用户 ID 和消息 ID。队列正文和历史问答由 BRIDGE_KEY 加密，按实例、助手、群、用户隔离，只取最近 24 小时该用户的问答及摘要。助手不会自动读取被引用的消息或整群历史。撤回、撤权或暂停无法收回已发给助手的内容。管理面板查询状态时仅向 Relay 返回授权数量和启停状态，不共享群名与成员名单。
