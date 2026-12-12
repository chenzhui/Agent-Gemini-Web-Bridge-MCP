// Only an explicit browser context-menu gesture arms a tab.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({id:'relay-toggle', title:'Agent-Gemini-Web-Bridge-MCP · 开启 / 关闭本页接收',
    contexts:['page','editable'],documentUrlPatterns:['https://gemini.google.com/*']})
})
chrome.contextMenus.onClicked.addListener(async (info,tab) => {
  if(info.menuItemId!=='relay-toggle'||!tab?.id||!tab.url?.startsWith('https://gemini.google.com/')) return
  const tabId=tab.id
  if((await chrome.storage.session.get('armed')).armed===tabId){
    await chrome.storage.session.remove('armed')
    await chrome.tabs.sendMessage(tabId,{relay:'stop'},{frameId:0}).catch(()=>{})
    return
  }
  if((await chrome.storage.session.get('armed')).armed) return
  await chrome.storage.session.set({armed:tabId})
  try {await chrome.tabs.sendMessage(tabId,{relay:'start'},{frameId:0})}
  catch {await chrome.storage.session.remove('armed')}
})
chrome.tabs.onRemoved.addListener(async id=>{
  if((await chrome.storage.session.get('armed')).armed===id) await chrome.storage.session.remove('armed')
})
chrome.runtime.onConnect.addListener(async port=>{
  if(port.name!=='relay-v1') return
  const s=port.sender, id=s.tab?.id
  if(!id||s.frameId!==0||s.origin!=='https://gemini.google.com'||s.id!==chrome.runtime.id||
    (await chrome.storage.session.get('armed')).armed!==id) return port.disconnect()
  const owner=crypto.randomUUID()
  const native=chrome.runtime.connectNative('com.geminibridge.host')
  let closed=false
  function close(){
    if(closed) return
    closed=true
    try {native.postMessage({op:'relay.stop',owner})}catch{}
    native.disconnect()
    port.disconnect()
    chrome.storage.session.remove('armed')
  }
  native.onDisconnect.addListener(close)
  port.onDisconnect.addListener(close)
  native.onMessage.addListener(m=>{if(!closed) port.postMessage(m)})
  port.onMessage.addListener(m=>{
    if(m.op==='relay.poll'||m.op==='relay.result')
      native.postMessage({op:m.op,owner,id:m.id,text:m.text,failed:m.failed})
  })
  port.postMessage({ready:true})
})
