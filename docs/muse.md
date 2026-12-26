# 在 EdgeChat 群内使用 Muse

同一个 Cloudflare 账户下部署 EdgeChat 和 [Muse Relay](https://github.com/aozorae/muse-telegram-bridge)。两个 Worker 各自保留自己的 D1 和密钥。只绑定受信任的 Worker，绑定即授权调用命名入口。实例名用来区分数据，不是密码。

## 按顺序启用

1. 先部署含 `MuseGateway` 的 EdgeChat，暂不配置 MUSE。已有部署若自行维护 Wrangler 配置，更新 `main = "worker/src/worker.js"`，保留已有资源及 Secrets。使用 Actions 时合并新版模板后先运行一次部署。
2. 在 Relay 的 `wrangler.jsonc` 顶层加入以下两项。将 cfchat 改成你的 EdgeChat Worker 名。已有 vars 或 services 时合并对应字段。

   ```json
   {
     "vars": { "EDGECHAT_INSTANCE": "community" },
     "services": [
       { "binding": "EDGECHAT", "service": "cfchat", "entrypoint": "MuseGateway" }
     ]
   }
   ```

3. Relay 保留独立的 ADMIN_PASSWORD 和 BRIDGE_KEY，入口为 `src/worker.js`。运行 `npm run deploy` 应用包括 0009 在内的 D1 迁移并部署。登录面板，选择「新建 Muse」→「EdgeChat · @Muse」，填写名称和角色，保存。用接入说明和独立密钥连接实际负责回答的 Muse。无需 Telegram Bot。每个 Relay 实例支持一个 EdgeChat 助手，群内固定显示 Muse 和 BOT 标识。
4. 在 EdgeChat 的 `wrangler.example.toml` 中取消下列配置的注释，再运行 Actions。手动部署时改使用中的 Wrangler 文件。只编辑原有的 [vars] 段，不要创建第二个。服务名使用 Relay 的实际 Worker 名。

   ```toml
   [[services]]
   binding = "MUSE"
   service = "muse-relay"
   entrypoint = "EdgeChatGateway"

   [vars]
   EDGECHAT_INSTANCE = "community"
   MUSE_ROOMS = "1,2"
   ```

5. 两边 EDGECHAT_INSTANCE 必须相同，限 1 至 64 位小写英文字母、数字、下划线和短横线。不同环境、重建的数据库请用不同实例名。MUSE_ROOMS 是允许使用的群 ID 列表，使用英文逗号分隔。可在 EdgeChat D1 查询可用群。

   ```sql
   SELECT id, name, kind FROM channels
   WHERE kind IN ('public', 'private') AND deleted_at IS NULL;
   ```

## 验证和停用

在授权群发 `@Muse 你好`。在线客户端会在原消息下显示排队和处理状态，最终回答引用原消息。状态只通过 WebSocket 发送，最长显示五分钟，刷新不恢复。普通文字、附件、外部桥接消息、私信和未授权群不触发。仅支持以 @Muse 开头、跟空白或冒号、逗号的独立文字指令。不会自动读取被引用的消息或整群历史。

如果显示接入失败，核对服务名称、命名入口、实例名、助手启用状态和 D1 迁移。一直排队时检查面板的最近轮询时间。入队通信错误会立即重试一次，仍失败时需重新提问。Relay 沿用原任务租约和事件重试协议。暂时停用可暂停助手或清空 MUSE_ROOMS。完全拆除时先移除 EdgeChat 侧绑定，再移除 Relay 侧绑定。

## 数据范围

授权群内所有能发言的成员均可消耗该助手额度。建议使用无私人文件和账号操作权限的独立 Muse，并提前告知成员。Relay 接收问题正文、实例名、群 ID、用户 ID 和消息 ID。待处理正文和历史问答使用 BRIDGE_KEY 加密。上下文按实例、助手、群、用户隔离，只取最近 24 小时的该用户问答及摘要。最终回复群内可见。任务领取和回传时重新检查原消息是否仍然存在及群授权。撤回无法收回已发送给助手的内容，也不会删除已完成的历史问答。第一版不提供群管、文件、私聊和多助手讨论。
