import {readFileSync,writeFileSync,cpSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const root='upstream/extension/', out='upstream/dist/chromium/'
const m=JSON.parse(readFileSync(root+'manifest.chromium.json'))
m.key=readFileSync('extension.pub','utf8').trim()
m.name='Agent-Gemini-Web-Bridge-MCP'
m.action.default_title='Agent-Gemini-Web-Bridge-MCP'
m.permissions.push('contextMenus')
m.content_scripts[0].js.push('relay-content.js')
mkdirSync(out,{recursive:true})
cpSync(root+'src',out,{recursive:true,filter:p=>!/(mock_fixtures.js|preview.js|preview.html)$/.test(p)})
writeFileSync(out+'manifest.json',JSON.stringify(m,null,2))
const id=createHash('sha256').update(Buffer.from(m.key,'base64')).digest('hex').slice(0,32).replace(/./g,x=>String.fromCharCode(97+parseInt(x,16)))
console.log('Agent-Gemini-Web-Bridge-MCP extension:',id)
writeFileSync(out+'background.js',readFileSync(root+'src/background.js','utf8')+"\nimport './relay-worker.js';\n")
