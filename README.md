# Gemini Relay
**Codex → Gemini Web → 本机项目** · Windows / Chrome · MIT · 实验版
一个 Chrome 扩展，两条 MCP 通道。让支持 stdio MCP 的客户端向指定的 Gemini 网页会话提问，同时保留 Gemini Bridge 的本地项目工具和审批面板。非 Google 或 OpenAI 官方项目。
> 当前状态：通过真实 MCP stdio、Native Messaging 帧和 Chrome 模拟页面测试。未完成登录状态下 Gemini 网页的端到端测试。页面改版、账号功能、语言和模型模式都可能影响结果。请先用空白测试项目，不要用于无人值守操作。
## 两条通道有什么不同
| 方向 | 调用路径 | 启用条件 |
| --- | --- | --- |
| 提问 | Codex → 本地 stdio → SQLite → Native Messaging → 当前网页 → 返回文本 | 手动指定一个 Gemini 标签页，页面保持打开 |
| 项目操作 | Gemini 自定义应用 → 已配对的 HTTPS MCP → 本机项目 | 单独配对并在会话里激活工具，按本地策略审批 |
提问端没有新增公网监听端口。反向的项目工具沿用上游隧道和 OAuth。没有自动登录、导出 Cookie、调用私有模型接口或自动批准工具。这里的电脑操作范围是上游支持的项目文件、Git、受控命令等，未实现通用鼠标键盘远控。
## 安装
需要 Windows、Chrome、Node.js 22 和 PowerShell。先查看安装脚本。上游安装器可下载 uv、Python 依赖和 cloudflared，注册当前用户的 Native Messaging 主机，添加用户 PATH 和桌面快捷方式。
```powershell
git clone https://github.com/chenzhui/Gemini-Relay.git
Set-Location Gemini-Relay
./install.ps1
```
**已有 Gemini Bridge 的用户**：本项目复用同名主机及安装目录，会替换上游程序、扩展目录和注册信息。先退出桌面伴侣、禁用旧扩展，将本机 GeminiBridge 状态目录备份到私密位置，再用 `./install.ps1 -UpgradeBridge`。不要同时启用两个扩展。旧版审批策略可能保留，逐项检查。回退时退出程序、移除本扩展并用上游原版本重新安装和恢复备份。
1. 在 Chrome 扩展管理页启用开发者模式，加载已解包目录 `%LOCALAPPDATA%\GeminiBridge\extension\chromium`。扩展 ID 应为 `hneglilhengdkdkclbindjcfafmgigef`。扩展保留上游面板，右键菜单新增 Gemini Relay。
2. 给 Codex 的用户 config.toml 添加下方配置。先在 PowerShell 用 `$env:LOCALAPPDATA` 确认实际路径，再替换 USER。其他 stdio 客户端使用相同的 command 和 args。重启客户端。
```toml
[mcp_servers.gemini_relay]
command = 'C:\Users\USER\AppData\Local\GeminiBridge\install\venv\Scripts\python.exe'
args = ["-m", "gemini_bridge.relay"]
tool_timeout_sec = 150
```
3. 浏览器打开 [Gemini](https://gemini.google.com/app)，自行登录，使用新对话，清空附件和草稿。右键页面空白处，选择 **Gemini Relay · 开启 / 关闭本页接收**。保持页面在前台。点击右下角状态按钮可停止接收，刷新后需重新开启。
4. 让 Codex 先调用 `gemini_status`。收到 `tabs: 1` 且 `busy: false` 后，调用 `ask_gemini`，参数示例为 `{"prompt":"请只回复 RELAY_OK","timeout":90}`。核对页面和客户端是否都出现同一回答。默认 90 秒，范围 5–300 秒，长任务需相应提高客户端超时。
5. 若还要操作项目，打开桌面伴侣，参考[上游配对说明](upstream/README.zh-CN.md)添加独立测试目录、启动隧道、在 Gemini 自定义应用中连接 MCP。首次授权由本人完成。建议读取只放行测试目录，写入、删除和命令逐次审批。不要把整个主目录注册成项目。
6. 在测试目录手动创建一个带随机词的 hello.txt。在 Gemini 会话用浮窗「激活工具」或 @ 绑定本机连接。再让 Codex 调用 ask_gemini，要求只读取该测试项目的 hello.txt 并返回内容。不要把随机词写进问题。对照本机活动日志和文件内容验证第二条通道。网页每次新对话可能需要重新激活。若网页要求人工确认，自己检查并决定。
## 运行边界
- 只对信任的客户端开启。开启后同一系统用户的进程可使用本地队列，问题将发送到该页登录的 Google 账号。不要发送密钥、身份凭据、客户隐私或未经许可的源代码。使用前核对服务条款和账号限制。
- 本机队列是明文 SQLite，位于 Bridge 状态目录的 relay.sqlite3。正常结束清理任务，异常退出后的过期记录在下一次访问时清理。网页聊天历史和上游活动日志另行管理。
- 一次只允许一个请求。不要在接收过程中切换对话或手动输入。超时、取消或关闭接收无法撤回已发送的问题。不会自动重试。网页选择器只做尽力匹配，返回值可能不完整，必须当作不可信文本。
- tabs 为 0 时检查主机注册、扩展 ID、右键菜单和页面状态。若提示 Busy，先检查尚未结束的调用。卡在草稿时手动检查，不要连续重发。能问答但不能读取项目时，检查自定义应用、会话绑定、隧道和权限。
## 开发与测试
```powershell
node build.mjs
python -m pip install "mcp>=1.30,<2"
python test_relay.py
npm install --no-save --no-package-lock playwright-core
node test-page.cjs
```
构建产物在 upstream/dist/chromium。Python 测试使用临时状态目录与真实子进程，覆盖工具发现、错误会话、并发、重复回包、长回答和断开。Chrome 测试使用本地模拟 DOM，不访问 Google。测试不覆盖真实站点、浏览器主机注册和 OAuth。
## 来源与许可
本项目基于 [Sword-New-New/Gemini-Bridge v0.2.2](https://github.com/Sword-New-New/Gemini-Bridge/tree/f9578f87b8dc9a9d348938288fe4f72ff558c3eae30eb8ed26c3484f26179e18) 的独立分支，保留[原 MIT 许可](upstream/LICENSE)。新增代码采用 [MIT](LICENSE)。新增逻辑位于 relay.py、relay-worker.js、relay-content.js 和根目录构建脚本。请使用本仓库根目录安装入口，直接安装上游发行包不会包含 Relay。
