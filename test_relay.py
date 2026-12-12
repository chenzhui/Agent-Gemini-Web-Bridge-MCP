"""Offline MCP stdio -> queue -> real Native Messaging frames -> queue -> MCP."""
import asyncio, json, os, struct, sys, tempfile
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

async def exercise(tmp):
    env=dict(os.environ,GEMINI_BRIDGE_STATE_DIR=tmp,
             PYTHONPATH=str(Path('upstream/backend').resolve()))
    native=await asyncio.create_subprocess_exec(sys.executable,'-m','gemini_bridge.native_host',
        stdin=-1,stdout=-1,env=env)
    async def frame(op,owner='test-window',**kw):
        b=json.dumps(dict(op='relay.'+op,owner=owner,**kw)).encode()
        native.stdin.write(struct.pack('=I',len(b))+b)
        size=struct.unpack('=I',await native.stdout.readexactly(4))[0]
        return json.loads(await native.stdout.readexactly(size))
    params=StdioServerParameters(command=sys.executable,args=['-m','gemini_bridge.relay'],env=env)
    try:
        async with stdio_client(params) as streams, ClientSession(*streams) as s:
            await s.initialize()
            assert {t.name for t in (await s.list_tools()).tools}=={'gemini_status','ask_gemini'}
            async def ask():
                return await s.call_tool('ask_gemini',{'prompt':'审阅规划','timeout':5})
            assert (await ask()).isError
            assert not await frame('poll')
            await frame('poll','other-window')
            assert (await ask()).isError
            await frame('stop','other-window')
            task=asyncio.create_task(ask())
            await asyncio.sleep(.3)
            job=await frame('poll')
            assert job['prompt']=='审阅规划'
            assert not await frame('poll')
            assert (await ask()).isError
            assert not (await frame('result','other-window',id=job['id'],text='wrong'))['accepted']
            result='审阅完成'*3000
            assert (await frame('result',id=job['id'],text=result))['accepted']
            assert not (await frame('result',id=job['id'],text='again'))['accepted']
            assert (await task).content[0].text==result
            assert not (await s.call_tool('gemini_status',{})).isError
            task=asyncio.create_task(ask())
            await asyncio.sleep(.35)
            await frame('stop')
            assert (await task).isError
            print('MCP + native frames + ownership + concurrency + disconnect: OK')
    finally:
        native.stdin.close()
        await native.wait()

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(exercise(tmp))
