import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
import relay_server as relay

class VisibleTests(unittest.IsolatedAsyncioTestCase):
    def test_reject_public_listener(self):
        listener = SimpleNamespace(status="LISTEN", laddr=SimpleNamespace(port=9222, ip="0.0.0.0"))
        with patch.object(relay.psutil, "net_connections", return_value=[listener]):
            with self.assertRaises(relay.ChatGPTWebError):
                relay.verify_listener()

    async def test_close_own_target_only(self):
        tab = relay.RelayTab()
        tab.target_id = "mine"
        client = tab.cdp_client = MagicMock()
        client.stop = AsyncMock()
        target = client.send.Target
        target.getTargetInfo = AsyncMock(return_value={"targetInfo":{"url":"https://gemini.google.com/app"}})
        target.closeTarget = AsyncMock()
        with self.assertRaises(relay.ChatGPTWebError):
            await tab.get_or_create_cdp_session("other")
        await tab.kill()
        target.closeTarget.assert_awaited_once_with(params={"targetId":"mine"})
        client.send.Browser.close.assert_not_called()
        client.stop.assert_awaited_once()

