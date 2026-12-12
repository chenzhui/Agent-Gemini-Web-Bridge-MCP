(() => {
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const visible=e=>!!e?.getClientRects().length
  const all=q=>Array.from(document.querySelectorAll(q)).filter(visible)
  const normalize=t=>t.replace(/\s+/g,' ').trim()
  const busy=()=>all('button.stop,button[aria-label*="Stop response" i],button[aria-label*="停止生成"],button[data-test-id="stop-button"]').length
  let current=null
  async function answer(job,session){
    const editor=all('rich-textarea [contenteditable="true"], [role="textbox"][contenteditable="true"]')
    if(editor.length!==1||busy()) throw Error('Expected one idle editor')
    const box=editor[0], copy=box.cloneNode(true)
    copy.querySelectorAll('[contenteditable="false"],[data-mention]').forEach(x=>x.remove())
    if(normalize(copy.textContent)||all('input[type=file]').some(f=>f.files.length)||
       all('file-preview-container,attachment-preview,[data-test-id="file-preview"]').length)
      throw Error('Draft or attachment detected')
    const before=new Set(all('model-response')), prev=new Set(all('user-query'))
    const start=location.href
    box.focus()
    const range=document.createRange()
    range.selectNodeContents(box)
    range.collapse(false)
    const sel=getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
    if(!document.execCommand('insertText',false,job.prompt)) throw Error('Cannot insert text')
    await wait(500)
    const send=all('button.send-button,button[aria-label="Send message"],button[aria-label="发送消息"],button[data-test-id="send-button"]')
    if(current!==session||location.href!==start||!box.isConnected||Date.now()>=job.expiry*1000||
       !normalize(box.innerText).endsWith(normalize(job.prompt))||send.length!==1||send[0].disabled||busy())
      throw Error('Send not confirmed. Inspect draft manually.')
    send[0].click()
    let last='',since=0,thread=''
    while(current===session&&Date.now()<job.expiry*1000){
      await wait(450)
      if(thread&&location.href!==thread) throw Error('Conversation changed')
      const turns=all('user-query').filter(x=>!prev.has(x))
      if(turns.length>1) throw Error('Ambiguous conversation')
      const turn=turns[0]
      if(!turn||!normalize(turn.innerText).includes(normalize(job.prompt))) continue
      if(location.href!==start) thread=location.href
      const replies=all('model-response').filter(x=>!before.has(x)&&(turn.compareDocumentPosition(x)&Node.DOCUMENT_POSITION_FOLLOWING))
      if(replies.length!==1||busy()){since=0;continue}
      const reply=replies[0], body=reply.querySelector('message-content,.markdown,.model-response-text')
      const value=body?.innerText.trim()
      if(!value||!visible(reply.querySelector('button[aria-label*="Copy" i],button[aria-label*="复制"],copy-button button,[data-test-id="copy-button"]'))){since=0;continue}
      if(value!==last||!since){since=Date.now();last=value;continue}
      if(Date.now()-since>2200){
        if(value.length>60000) throw Error('Reply too long')
        return value
      }
    }
    throw Error('Timeout, inspect the conversation')
  }
  chrome.runtime.onMessage.addListener((msg,sender)=>{
    if(sender.id!==chrome.runtime.id) return
    if(msg.relay==='stop'){current?.disconnect();current=null;document.getElementById('relay-stop-local')?.remove();return}
    if(msg.relay!=='start'||current) return
    const port=current=chrome.runtime.connect({name:'relay-v1'})
    const badge=document.createElement('button')
    badge.id='relay-stop-local'
    badge.textContent='Relay · 连接中'
    badge.style.cssText='position:fixed;z-index:2147483647;right:18px;bottom:12px;background:#124740;color:white;border:0;border-radius:20px;padding:9px 15px;cursor:pointer'
    document.body.append(badge)
    let active=false,timer
    badge.onclick=()=>{current=null;port.disconnect();cleanup()}
    function cleanup(){clearInterval(timer);badge.remove();if(current===port)current=null}
    port.onDisconnect.addListener(cleanup)
    port.onMessage.addListener(async job=>{
      if(job.ready){
        badge.textContent='Relay · 等待提问 ×'
        timer=setInterval(()=>{if(!active)port.postMessage({op:'relay.poll'})},1500)
        return
      }
      if(job.error){badge.textContent='Relay · 连接错误 ×';return}
      if(!job.id||active) return
      active=true
      badge.textContent='Relay · 处理中 ×'
      let text,failed=false
      try{text=await answer(job,port)}catch(e){failed=true;text=e.message||'Page error'}
      if(current===port){
        port.postMessage({op:'relay.result',id:job.id,text,failed})
        badge.textContent=failed?'Relay · 请检查页面 ×':'Relay · 等待提问 ×'
      }
      active=false
    })
  })
})();
