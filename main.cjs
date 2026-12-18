const {app,BrowserWindow,ipcMain,protocol,net,session,safeStorage,dialog,desktopCapturer,globalShortcut,screen,Tray,Menu,nativeImage}=require('electron')
const {providers,endpoint,request,stream,discover}=require('./models.cjs')
const {DatabaseSync}=require('node:sqlite')
const path=require('path'),fs=require('fs'),{pathToFileURL}=require('url')
const test=process.argv.includes('--nexora-test')
if(test)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'nexora-test-')))
// Preserve the v1 profile and its Windows-encrypted database across the rename.
else app.setPath('userData',path.join(app.getPath('appData'),'NEXORA AI'))
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,allowServiceWorkers:true}}])
let win,db,active,normalBounds,tray
const origin='app://nexora/'
const seal=x=>{if(!safeStorage.isEncryptionAvailable())throw Error('Windows encryption unavailable.');return safeStorage.encryptString(x)}
const read=x=>safeStorage.decryptString(Buffer.from(x))
function get(id){const row=db.prepare('SELECT value FROM store WHERE id=?').get(id);return row?JSON.parse(read(row.value)):null}
function put(id,value){db.prepare('INSERT OR REPLACE INTO store VALUES (?, ?, ?)').run(id,seal(JSON.stringify(value)),Date.now())}
function settings(){
 const c=get('preferences')||{provider:'Gemini',model:providers.Gemini[1],url:''}
 const profiles=Object.fromEntries(Object.keys(providers).map(p=>{
  const last=p===c.provider?c:get('profile:'+p)
  return [p,{model:last?.model||providers[p][1],url:last?.url||'',ready:!!get('key:'+p)?.key}]
 }))
 return {...c,providers,profiles,ready:profiles[c.provider].ready,eleven:!!get('key:eleven')}
}
async function listModels({provider,url,key}){
 if(!Object.hasOwn(providers,provider))throw Error('Unknown provider.')
 const saved=get('key:'+provider)
 const base=provider==='Custom'?endpoint(url):''
 const credential=key?.trim()||(saved?.url===base?saved.key:null)
 return discover(provider,base,credential)
}
function configure({provider,model,url,key,eleven,forget,forgetVoice}){
 if(!Object.hasOwn(providers,provider)||!model.trim())throw Error('Choose a provider and enter a model ID.')
 url=provider==='Custom'?endpoint(url):''
 const id='key:'+provider
 if(forget||provider==='Custom'&&get(id)?.url!==url)put(id,null)
 if(key?.trim())put(id,{key:key.trim(),url})
 if(forgetVoice)put('key:eleven',null)
 if(eleven?.trim())put('key:eleven',eleven.trim())
 const previous=get('preferences')
 if(previous)put('profile:'+previous.provider,previous)
 const profile={provider,model:model.trim(),url}
 put('profile:'+provider,profile)
 put('preferences',profile)
 return settings()
}
async function ask(system,messages){
 const c=settings(),key=get('key:'+c.provider)?.key
 if(!key)throw Error('Add your API key in Settings.')
 if(active)throw Error('An answer is already in progress.')
 const {url,headers,body}=request(c,key,system,messages)
 const ctl=active=new AbortController()
 try{
  const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(180000)])})
  if(!response.ok)throw Error('Provider returned HTTP '+response.status+'. '+({401:'Check your API key.',403:'Check model permissions.',429:'Check quota or try again later.',400:'Check the model and its image support.',404:'Check your model ID and endpoint.'}[response.status]||'Try again later.'))
  await stream(response.body,t=>win.webContents.send('chunk',t))
 }finally{active=null}
}
async function dictate(bytes){
 const key=get('key:eleven')
 if(!key)throw Error('Add an ElevenLabs API key first.')
 const form=new FormData()
 form.append('model_id','scribe_v2')
 form.append('file',new Blob([bytes],{type:'audio/webm'}),'voice.webm')
 const r=await fetch('https://api.elevenlabs.io/v1/speech-to-text',{method:'POST',headers:{'xi-api-key':key},body:form,signal:AbortSignal.timeout(90000)})
 if(!r.ok)throw Error('ElevenLabs returned HTTP '+r.status)
 return (await r.json()).text
}
const shortcutStatus={}
let capturing=false
const {restore,minimize,toggleWindow}=require('./window-controls.cjs')(()=>win)
function createTray(){
 const icon=nativeImage.createFromPath(path.join(__dirname,'ui','logo.png')).resize({width:32,height:32})
 tray=new Tray(icon)
 tray.setToolTip('Optimized Rocky Local Assistant')
 tray.setContextMenu(Menu.buildFromTemplate([
  {label:'Restore Rocky',click:restore},
  {label:'Minimize Rocky',click:minimize},
  {type:'separator'},
  {label:'Quit Rocky',click:()=>app.quit()}
 ]))
 tray.on('double-click',restore)
}
async function sources(){
 const list=await desktopCapturer.getSources({types:['screen','window'],thumbnailSize:{width:0,height:0}})
 return list.filter(s=>s.id!==win.getMediaSourceId()).map(s=>({id:s.id,name:s.name}))
}
async function snapshot(id){
 const windowOnly=id?.startsWith('window:')
 const monitor=screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
 const list=await desktopCapturer.getSources({types:[windowOnly?'window':'screen'],thumbnailSize:{width:2160,height:1440}})
 const source=id?list.find(s=>s.id===id):list.find(s=>s.display_id===String(monitor.id))||list[0]
 if(!source||source.thumbnail.isEmpty())throw Error('No image available. Restore the window or choose another screen.')
 return 'data:image/jpeg;base64,'+source.thumbnail.toJPEG(91).toString('base64')
}
function registerShortcuts(){
 shortcutStatus.toggle=globalShortcut.register('Ctrl+Alt+R',toggleWindow)
 shortcutStatus.capture=globalShortcut.register('Ctrl+Alt+S',async()=>{
  if(capturing)return
  capturing=true
  try{
   const image=await snapshot()
   restore();win.webContents.send('snapshot',{image})
  }catch{restore();win.webContents.send('snapshot',{error:'Could not capture this display. Try the Screenshot button.'})}
  finally{capturing=false}
 })
}
function bind(){
 const handlers={settings,listModels,configure,ask,dictate,sources:test?()=>[{id:'window:demo',name:'Test document'}]:sources,snapshot:test?()=>'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'ui','logo.png')).toString('base64'):snapshot,shortcuts:()=>test?{toggle:true,capture:true}:shortcutStatus,stop:()=>active?.abort(),minimize:()=>{minimize()},
 save:s=>put('chat:'+s.id,s),
 sessions:()=>db.prepare("SELECT value FROM store WHERE id LIKE 'chat:%' ORDER BY updated DESC").all().map(r=>JSON.parse(read(r.value))),
 remove:id=>{db.prepare('DELETE FROM store WHERE id=?').run('chat:'+id)},
 compact:()=>{
  if(normalBounds){win.setBounds(normalBounds);normalBounds=null;return false}
  normalBounds=win.getBounds();win.setSize(550,710);return true
 },
 exportText:async text=>{
  const result=await dialog.showSaveDialog(win,{defaultPath:'Optimized Rocky notes.md',filters:[{name:'Markdown',extensions:['md']}]})
  if(!result.canceled)await fs.promises.writeFile(result.filePath,text)
 }}
 for(const [name,fn] of Object.entries(handlers))ipcMain.handle(name,(ev,...args)=>{
  if(ev.sender!==win.webContents||ev.senderFrame!==win.webContents.mainFrame||!ev.senderFrame.url.startsWith(origin))throw Error('Invalid window')
  return fn(...args)
 })
}
app.whenReady().then(async()=>{
 const root=path.join(__dirname,'ui')
 protocol.handle('app',req=>{
  const url=new URL(req.url)
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname))
  if(url.host!=='nexora'||!file.startsWith(root+path.sep))return new Response('',{status:403})
  return net.fetch(pathToFileURL(file).href)
 })
 db=new DatabaseSync(path.join(app.getPath('userData'),'workspace.sqlite'))
 db.exec('CREATE TABLE IF NOT EXISTS store(id TEXT PRIMARY KEY,value BLOB,updated INTEGER)')
 bind()
 session.defaultSession.setPermissionRequestHandler((wc,p,cb,details)=>cb(wc===win.webContents&&wc.getURL().startsWith(origin)&&(p==='display-capture'||(p==='media'&&details.mediaTypes?.every(t=>t==='audio')))))
 let checkedDisplay=false
 session.defaultSession.setDisplayMediaRequestHandler(async(req,done)=>{
  if(!win||req.frame!==win.webContents.mainFrame||!req.frame.url.startsWith(origin)||!req.audioRequested||!req.userGesture)return done(null)
  if(test){checkedDisplay=true;return done(null)}
  // Chromium requires video for getDisplayMedia. The renderer immediately stops it.
  let display
  try{[display]=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:0,height:0}})}catch{}
  done(display?{video:display,audio:'loopback'}:null)
 })
 win=new BrowserWindow({width:1220,height:810,minWidth:490,minHeight:580,show:!test,backgroundColor:'#0c0e15',icon:path.join(root,'logo.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
 win.removeMenu()
 win.on('minimize',()=>win.webContents.send('pause-replies'))
 if(!test){
  registerShortcuts()
  try{createTray()}catch(e){console.warn('Tray unavailable:',e.message)}
 }
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 if(test)win.webContents.on('console-message',event=>console.log(event.message))
 await win.loadURL(origin+'index.html')
 if(test){
  win.webContents.setBackgroundThrottling(false)
  const evalUI=code=>win.webContents.executeJavaScript(code)
  await new Promise(r=>setTimeout(r,900))
  fs.writeFileSync('preview.png',(await win.webContents.capturePage()).toPNG())
  if(!await evalUI("document.querySelectorAll('#modes option').length===7 && document.querySelectorAll('.suggest').length===4"))throw Error('UI failed to load')
  await evalUI("document.querySelector('#settings').click()")
  if(!await evalUI("document.querySelector('dialog[open]')!==null"))throw Error('Settings failed')
  let lastRequest
  global.fetch=async(url,options)=>{
   if(url.pathname==='/v1beta/models'&&options.headers['x-goog-api-key']==='dummy')
    return Response.json({models:['gemini-2.5-flash','gemini-test'].map(id=>({name:'models/'+id,supportedGenerationMethods:['generateContent']}))})
   if(url.pathname==='/v1/models'&&options.headers.Authorization==='Bearer second')
    return Response.json({data:[{id:'gpt-test'}]})
   lastRequest=JSON.parse(options.body)
   if(lastRequest.model!=='gemini-test')throw Error('Wrong model')
   if(!lastRequest.messages[0].content.includes('3 to 5 Markdown bullet points'))throw Error('Missing key points instructions')
   if(lastRequest.messages.at(-1).content==='What is multiprocessing?'){
    const content='- **Multiprocessing** lets a computer use multiple processors or cores to run separate processes at the same time.\n- Each process has its own memory, so processes need a way to exchange data when they work together.\n- **Example:** A photo editor can split a batch of images across four cores and resize several photos at once.\n- It works best for independent tasks because coordinating processes also takes time.'
    return new Response('data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\ndata: [DONE]\n')
   }
   return new Response('data: {"choices":[{"delta":{"content":"**Answer**"}}]}\n\ndata: [DONE]\n')
  }
  const pause=()=>new Promise(r=>setTimeout(r,300))
  for(const [provider,key,model] of [['Gemini','dummy','gemini-test'],['OpenAI','second','gpt-test'],['Gemini','','gemini-test']]){
   await evalUI(`{
    const pick=document.querySelector('#vendor')
    if(!document.querySelector('#prefs').open)document.querySelector('#settings').click()
    pick.value='${provider}';pick.dispatchEvent(new Event('change'))
    if('${key}'){document.querySelector('#key').value='${key}';document.querySelector('#refresh').click()}
   }`)
   await pause()
   if(!key){
    if(await evalUI("document.querySelector('#choices').value")!==model)throw Error('Model preference missing')
    win.webContents.invalidate()
    await pause()
    fs.writeFileSync('model-picker.png',(await win.webContents.capturePage()).toPNG())
   }
   await evalUI(`{
    const choices=document.querySelector('#choices')
    choices.value='${model}'
    if(!choices.value)throw Error('Missing model option')
    choices.dispatchEvent(new Event('change'))
    document.querySelector('#form').requestSubmit()
   }`)
   await pause()
   if(!settings().ready||settings().model!==model)throw Error('Wrong active model')
  }
  await evalUI("document.querySelector('#question').value='Study';document.querySelector('#send').click()")
  await new Promise(r=>setTimeout(r,450))
  if(!await evalUI("document.querySelector('#thread strong')?.textContent==='Answer'"))throw Error('Mock response failed')
  await evalUI("document.querySelector('#screenshot').click()")
  await pause()
  await evalUI("document.querySelector('#snap').click()")
  await pause()
  await evalUI("document.querySelector('#analyzeShot').click()")
  await pause()
  if(!lastRequest.messages.at(-1).content[1]?.image_url)throw Error('Screenshot was not attached')
  console.log('SCREENSHOT PREVIEW PASS')
  await evalUI(`{
   document.querySelector('#new').click()
   document.body.classList.add('sessionOpen')
   document.querySelector('#livePanel').hidden=false
   document.querySelector('#transcript').value='What is multiprocessing?'
   document.querySelector('#reply').click()
  }`)
  await pause()
  if(!await evalUI("document.querySelectorAll('#thread li').length===4 && document.querySelector('#transcript').clientHeight>=150"))throw Error('Transcript sizing or bullet rendering failed')
  if(process.argv.includes('--preview-points')){
   await pause()
   fs.writeFileSync('key-points.png',(await win.webContents.capturePage()).toPNG())
   win.setSize(550,650)
   await pause()
   if(!await evalUI("document.querySelector('#transcript').clientHeight>=90 && document.querySelector('#scroll').clientHeight>=100 && document.querySelector('#send').getBoundingClientRect().bottom<=innerHeight"))throw Error('Compact layout failed')
   win.setSize(1220,810)
  }
  await evalUI("document.querySelector('#new').click()")
  console.log('TRANSCRIPT AND BULLETS PASS')
  if(process.argv.includes('--check-permissions')){
   await win.webContents.executeJavaScript("navigator.mediaDevices.getDisplayMedia({video:{frameRate:1},audio:true,systemAudio:'include'}).catch(e=>console.log(e.name))",true)
   if(!checkedDisplay)throw Error('Display capture permission handler did not receive the request')
   console.log('PERMISSION CHECK PASS')
  }
  if(process.argv.includes('--test-session')){
   const wav=fs.readFileSync('sample.wav').toString('base64')
   await evalUI(`(async()=>{
    localStorage.engine='whisper-tiny'
    const ctx=new AudioContext()
    const dest=ctx.createMediaStreamDestination()
    const player=ctx.createBufferSource()
    player.buffer=await ctx.decodeAudioData(Uint8Array.from(atob('${wav}'),v=>v.charCodeAt(0)).buffer)
    player.connect(dest)
    navigator.mediaDevices.getDisplayMedia=async()=>dest.stream
    window.playSynthetic=async()=>{await ctx.resume();player.start()}
    window.confirm=()=>true
    document.querySelector('#listen').click()
   })()`)
   const waitFor=async expr=>{
    for(let i=0;i<400;i++){
     if(await evalUI(expr))return
     const error=await evalUI("document.querySelector('#notice').textContent")
     if(error)throw Error(error)
     await pause()
    }
    throw Error('Timed out '+expr)
   }
   await waitFor("document.querySelector('#listen').classList.contains('active')")
   await evalUI("document.querySelector('#autoReply').click();window.playSynthetic()")
   await waitFor("document.querySelector('#transcript').value.length>0")
   const text=await evalUI("document.querySelector('#transcript').value")
   console.log('Synthetic transcript',text)
   await pause()
   if(lastRequest.messages.at(-1).content!==text)throw Error('Automatic reply failed')
   await evalUI("document.querySelector('#listen').click()")
   if(await evalUI("document.querySelector('#listen').classList.contains('active')"))throw Error('Stop failed')
   console.log('SESSION PASS')
  }
  if(process.argv.includes('--check-voice')){
   const result=await evalUI(`new Promise((resolve,reject)=>{
    const w=new Worker('whisper.js',{type:'module'})
    w.onerror=e=>reject(new Error(e.message||'Worker failure'))
    w.onmessage=({data})=>{
     if(data.error)resolve(data.error)
     if(data.ready)w.postMessage({samples:new Float32Array(16000)})
     if(data.text!==undefined)resolve('VOICE PASS')
    }
    w.postMessage({engine:'whisper-tiny'})
    setTimeout(()=>resolve('Voice timeout'),110000)
   })`)
   console.log(result)
   if(result!=='VOICE PASS')throw Error(result)
  }
  put('chat:test',{id:'test',title:'test'})
  if(get('chat:test').title!=='test')throw Error('Storage failed')
  console.log('ROCKY SMOKE PASS')
  app.quit()
 }
}).catch(e=>{console.error(e);if(!test)dialog.showErrorBox('Optimized Rocky Local Assistant',e.message);app.exit(1)})
app.on('window-all-closed',()=>{active?.abort();db?.close();app.quit()})
app.on('will-quit',()=>{globalShortcut.unregisterAll();tray?.destroy();tray=null})
