const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const p=await browser.newPage();p.on('pageerror',console.error)
 await p.setContent('<rich-textarea><div contenteditable="true" role="textbox">draft</div></rich-textarea><button class="send-button">Send</button><model-response>old</model-response>')
 await p.evaluate(()=>{
   window.results=[]; window.chrome={}
   const event={addListener(){}}
   window.fixture={};window.fixture.runtime={id:'fixture',onMessage:{addListener(f){window.start=f}},
     connect(){return {onMessage:{addListener(f){window.job=f}},onDisconnect:event,postMessage(m){results.push(m)}}}}
   const editor=document.querySelector('[role=textbox]')
   document.querySelector('button').onclick=()=>{
    const q=document.createElement('user-query')
    q.textContent=editor.innerText
    editor.textContent=''
    document.body.append(q)
    const r=document.createElement('model-response')
    r.innerHTML='<message-content>partial</message-content><button aria-label="Copy">copy</button>'
    document.body.append(r)
    setTimeout(()=>r.firstChild.textContent='final answer',500)
   }
 })
 await p.addScriptTag({content:'(function(chrome){'+require('fs').readFileSync('upstream/dist/chromium/relay-content.js','utf8')+'})(window.fixture)'})
 const results=await p.evaluate(async()=>{
  window.start({relay:'start'},{id:'fixture'})
  const req={id:'a',prompt:'你好 Gemini',expiry:Date.now()/1000+12}
  await job(req)
  document.querySelector('[role=textbox]').textContent=''
  await job({...req,id:'b'})
  return window.results
 })
 assert(results[0].failed&&results[0].text.includes('Draft'))
 assert.equal(results[1].text,'final answer')
 console.log('Chrome simulated DOM: draft protection + response matching OK')
 }finally{await browser.close()}
})()
