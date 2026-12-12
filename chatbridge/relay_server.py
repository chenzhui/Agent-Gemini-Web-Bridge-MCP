"""Text-only Agent-Gemini-Web-Bridge-MCP for an existing visible Chrome instance on Windows."""
import json
import os
from pathlib import Path
import re
from typing import Literal
from urllib.request import build_opener, ProxyHandler
os.environ["ANONYMIZED_TELEMETRY"] = "false"
os.environ["BROWSER_USE_CLOUD_SYNC"] = "false"
import server
import psutil
from cdp_use import CDPClient
from mcp.server.fastmcp import FastMCP
from common_bridge import ChatGPTWebError
PROFILE = Path.home() / ".gemini" / "visible-chrome"
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

def verify_listener():
    listeners = [c for c in psutil.net_connections("tcp")
                 if c.status == "LISTEN" and c.laddr.port == 9222]
    if len(listeners) != 1 or listeners[0].laddr.ip != "127.0.0.1":
        raise ChatGPTWebError("Start visible-chrome on loopback port 9222.")
    proc = psutil.Process(listeners[0].pid)
    args = proc.cmdline()
    dirs = [Path(a.split("=", 1)[1]) for a in args if a.startswith("--user-data-dir=")]
    if (Path(proc.exe()) != CHROME or dirs != [PROFILE]
            or "--remote-debugging-port=9222" not in args):
        raise ChatGPTWebError("Unexpected Chrome executable or profile on 9222.")
    return proc.pid, proc.create_time()

class RelayTab:
    target_id = None
    cdp_client = None

    async def start(self):
        owner = verify_listener()
        with build_opener(ProxyHandler({})).open(
                "http://127.0.0.1:9222/json/version", timeout=3) as response:
            url = json.load(response)["webSocketDebuggerUrl"]
        if not re.fullmatch(r"ws://127\.0\.0\.1:9222/devtools/browser/[\da-f-]+", url):
            raise ChatGPTWebError("Unexpected local debugger address.")
        client = self.cdp_client = CDPClient(url)
        await client.start()
        if owner != verify_listener():
            raise ChatGPTWebError("Chrome restarted during connection.")
        target = await client.send.Target.createTarget(params={"url": "about:blank"})
        self.target_id = target["targetId"]
        attached = await client.send.Target.attachToTarget(
            params={"targetId": self.target_id, "flatten": True})
        self.session_id = attached["sessionId"]

    async def get_or_create_cdp_session(self, target_id=None, focus=False):
        if target_id is not None and target_id != self.target_id:
            raise ChatGPTWebError("Relay tab changed.")
        return self

    async def kill(self):
        if self.cdp_client is None:
            return
        try:
            if self.target_id:
                info = await self.cdp_client.send.Target.getTargetInfo(params={"targetId": self.target_id})
                url = info["targetInfo"]["url"]
                if url == "about:blank" or url.startswith("https://gemini.google.com/"):
                    await self.cdp_client.send.Target.closeTarget(params={"targetId": self.target_id})
        except Exception:
            pass  # The user may have already closed the tab. Never close the browser.
        finally:
            await self.cdp_client.stop()

class VisibleGemini(server.GeminiBridge):
    async def _ensure_session(self):
        if self._session is None:
            tab = RelayTab()
            try:
                await tab.start()
            except BaseException:
                await tab.kill()
                raise
            self._session = tab
        return self._session

    def _read_transcript_js(self):
        return """(() => {
          const turns = document.querySelectorAll('model-response');
          const last = turns[turns.length - 1];
          if (!last) return '';
          const blocks = [...last.querySelectorAll('message-content')];
          return (blocks.length ? blocks.map(b => b.innerText).join('\\n') :
            last.querySelector('.markdown')?.innerText || '').trim();
        })()"""

server.BRIDGES["gemini"] = VisibleGemini(profile_dir=PROFILE)
app = FastMCP("Agent-Gemini-Web-Bridge-MCP", lifespan=server.app_lifespan)

@app.tool()
async def ask_gemini(prompt: str = "", action: Literal["ask","status","last_response","close","new_chat"] = "ask",
                     new_chat: bool = True, timeout_seconds: int = 100) -> dict:
    """Use Gemini Web in a Relay-owned tab. On timeout use last_response without resending."""
    return await server._run_provider("gemini", action=action, prompt=prompt, new_chat=new_chat,
                                      timeout_seconds=timeout_seconds, ctx=None)

if __name__ == "__main__":
    app.run(transport="stdio")
