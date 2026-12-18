import {segmenter} from './segments.cjs'

export function initSession({$,api,notice,error,send,config,isBusy,addImage}){
 const state=t=>{$('liveState').textContent=t;$('liveState').title=t}
 const panel=show=>{$('livePanel').hidden=!show;document.body.classList.toggle('sessionOpen',show)}
 let live=null,waiting='',sending=false
 const auto=$('autoReply'),text=$('transcript')
 const title=document.title
 const autoOff=()=>{
  waiting='';auto.checked=false
  $('shareInfo').textContent='Local transcript · Review before sending.'
 }
 auto.onchange=()=>{
  if(!auto.checked)return autoOff()
  if(!config().ready){autoOff();notice('Save an answer provider key first.');return}
  if(document.hidden||!live||live.stopping){autoOff();return}
  if(!confirm('Use only with permission. Send new Windows audio transcripts to '+config().provider+' for automatic responses? Text and replies are saved in this chat. API charges may apply.')){
   autoOff();return
  }
  $('shareInfo').textContent='Sending new speech to '+config().provider+' · API charges may apply.'
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)autoOff()})
 api.onMinimize(autoOff)
 async function respond(){
  if(sending||isBusy()||!waiting||!auto.checked||!live||document.hidden||document.querySelector('dialog[open]'))return
  const pending=waiting;waiting='';sending=true
  try{
   const ok=await send({audio:pending})
   if(!ok)autoOff()
  }finally{sending=false}
 }
 function append(line){
  line=line?.trim()
  if(!line)return
  const follow=text.scrollTop+text.clientHeight>=text.scrollHeight-14
  text.value+=(text.value?'\n':'')+line
  if(follow)text.scrollTop=text.scrollHeight
  if(auto.checked&&!live.stopping&&!document.hidden){
   waiting=(waiting+' '+line).trim()
   if(waiting.length>4000){autoOff();notice('Automatic replies paused. Review the transcript.')}
   else respond()
  }
 }
 function finish(s,reason='Stopped · Microphone off'){
  if(live!==s)return
  live=null
  clearInterval(s.timer);clearTimeout(s.timeout)
  s.stream?.getTracks().forEach(t=>t.stop())
  s.node?.disconnect();s.source?.disconnect()
  if(s.ctx&&s.ctx.state!=='closed')s.ctx.close().catch(()=>{})
  s.worker?.terminate()
  $('mic').disabled=false;$('listen').disabled=false
  $('listen').classList.remove('active')
  $('listenText').textContent='Start'
  $('liveTitle').textContent='System audio';state(reason)
  $('meter').hidden=true;document.title=title
  $('closeLive').hidden=false;auto.disabled=true;autoOff()
  $('voice').disabled=false
  if(!text.value)panel(false)
 }
 function fail(s,e){
  if(live!==s)return
  finish(s,'Stopped · Check Windows audio')
  error(e)
 }
 function pump(s){
  if(live!==s||s.processing)return
  if(!s.queue.length){
   if(s.stopping)finish(s)
   else if(s.started)state('Listening · Microphone off')
   return
  }
  s.processing=true
  const samples=s.queue.shift()
  state(s.stopping?'Finishing transcript…':'Transcribing · Microphone off')
  s.timeout=setTimeout(()=>fail(s,Error('Whisper timed out. Try the Tiny model.')),120000)
  s.worker.postMessage({samples,language:s.language},[samples.buffer])
 }
 function stop(){
  const s=live
  if(!s)return
  if(!s.started||s.stopping){finish(s);return}
  autoOff();s.stopping=true
  $('listen').classList.remove('active')
  $('listenText').textContent='Cancel'
  $('liveTitle').textContent='Audio stopped'
  state('Finishing transcript…')
  document.title=title
  s.stream.getTracks().forEach(t=>t.stop())
  s.node.port.onmessage=null
  s.segments.flush()
  pump(s)
 }
 async function start(){
  if($('mic').disabled||$('mic').classList.contains('live')){notice('Finish microphone dictation before starting system audio.');return}
  const engine=localStorage.engine?.startsWith('whisper-')?localStorage.engine:'whisper-base'
  const s=live={queue:[],language:(localStorage.language||'').toLowerCase()}
  $('mic').disabled=true;$('voice').disabled=true;$('listenText').textContent='Cancel'
  $('closeLive').hidden=true;auto.disabled=true
  notice();state('Connecting to Windows audio…')
  try{
   // Keep the start click's user activation. Stop video before reading any frames.
   const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:1},audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},systemAudio:'include'})
   stream.getVideoTracks().forEach(t=>t.stop())
   if(live!==s){stream.getTracks().forEach(t=>t.stop());return}
   s.stream=stream
   const audio=stream.getAudioTracks()[0]
   if(!audio||audio.readyState!=='live')throw Error('No system audio track. Check your default Windows output device and retry.')
   audio.onended=()=>{if(live===s&&!s.stopping)stop()}
   state('Loading '+engine+'…')
   s.worker=new Worker('whisper.js',{type:'module'})
   s.worker.onerror=e=>fail(s,Error(e.message||'Could not load local Whisper.'))
   s.timeout=setTimeout(()=>fail(s,Error('Model download timed out. Check the connection and retry.')),300000)
   s.worker.onmessage=async({data})=>{
    if(live!==s)return
    if(data.error)return fail(s,Error(data.error))
    if(data.progress){state(data.progress);return}
    clearTimeout(s.timeout)
    if(!data.ready){
     s.processing=false;append(data.text);pump(s);return
    }
    try{
     s.ctx=new AudioContext({sampleRate:16000})
     await s.ctx.audioWorklet.addModule('output-worklet.js')
     if(live!==s)return
     s.source=s.ctx.createMediaStreamSource(new MediaStream([audio]))
     s.node=new AudioWorkletNode(s.ctx,'system-frames')
     s.segments=segmenter(samples=>{
      if(s.queue.length>=6){fail(s,Error('Whisper fell behind. Select Tiny under Transcription.'));return}
      s.queue.push(samples);pump(s)
     })
     s.node.port.onmessage=event=>{
      if(live!==s||s.stopping)return
      const level=s.segments.push(event.data)
      if(level>=.002)s.lastSound=Date.now()
      $('meter').firstElementChild.style.width=Math.min(100,level*850)+'%'
     }
     s.source.connect(s.node);s.node.connect(s.ctx.destination)
     await s.ctx.resume()
     if(live!==s)return
     s.started=Date.now()
     panel(true);$('meter').hidden=false;auto.disabled=false
     $('listen').classList.add('active');$('listenText').textContent='Stop'
     document.title='🟢 System audio · '+title
     state('Listening · Microphone off')
     const tick=()=>{
      if(s.stopping)return
      const seconds=Math.floor((Date.now()-s.started)/1000)
      if(!s.processing)state(Date.now()-(s.lastSound||s.started)>10000?'No sound · Check Windows output volume':'Listening · Microphone off')
      $('liveTitle').textContent='System audio · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
      respond()
     }
     tick();s.timer=setInterval(tick,1000)
    }catch(e){fail(s,e)}
   }
   s.worker.postMessage({engine})
  }catch(e){fail(s,e)}
 }
 $('listen').onclick=()=>live?stop():start()
 $('closeLive').onclick=()=>panel(false)
 $('clearText').onclick=()=>{waiting='';text.value=''}
 $('copyText').onclick=async()=>{await navigator.clipboard.writeText(text.value);notice('Transcript copied.')}
 $('reply').onclick=()=>{
  if(!text.value.trim())return notice('Wait for a transcript or paste a question.')
  if(isBusy())return notice('Wait for the current reply to finish.')
  send({audio:text.value.trim()})
 }
 $('keys').onclick=()=>$('help').showModal()
 $('audioPrefs').onclick=()=>{$('help').close();if(live)notice('Stop listening before changing the model.');else $('voice').click()}
 api.shortcuts().then(({capture,toggle})=>{
  if(!capture)$('shotHelp').textContent='Shortcut unavailable. Use Screenshot or close the other app using this shortcut and restart.'
  if(!toggle)$('toggleHelp').textContent='Shortcut unavailable. Use the minimize button, taskbar or Nexora’s system tray menu.'
  if(!toggle||!capture)$('hint').textContent='Some shortcuts are unavailable. Open the keyboard menu for details.'
 })
 let image='',version=0
 const dialog=$('shot')
 function preview(src){
  image=src
  $('shotPreview').hidden=!src
  if(src)$('shotPreview').src=src
  else $('shotPreview').removeAttribute('src')
  $('analyzeShot').disabled=$('addShot').disabled=!src
  $('shotInfo').textContent=src?'Review this image before sending it to '+config().provider+'. Choose a vision model.':'Choose a window or display and click Capture.'
 }
 async function show(src=''){
  if(document.querySelector('dialog[open]')&&!dialog.open)return notice('Close the current dialog before capturing.')
  const run=++version
  preview(src);$('source').replaceChildren();$('snap').disabled=true
  if(!dialog.open)dialog.showModal()
  try{
   const sources=await api.sources()
   if(version!==run)return
   if(src)$('source').add(new Option('Choose a different source…',''))
   for(const s of sources)$('source').add(new Option(s.name,s.id))
   $('snap').disabled=!$('source').value
  }catch{$('shotInfo').textContent='Source list unavailable. Use Ctrl + Alt + S for your display.'}
 }
 $('source').onchange=()=>{$('snap').disabled=!$('source').value;preview('')}
 $('snap').onclick=async()=>{
  const run=++version
  $('snap').disabled=true;$('source').disabled=true
  try{
   const src=await api.snapshot($('source').value)
   if(version===run)preview(src)
  }catch(e){if(version===run)$('shotInfo').textContent=e.message}
  finally{$('snap').disabled=false;$('source').disabled=false}
 }
 dialog.onclose=()=>{version++;preview('');$('shotPrompt').value=''}
 $('screenshot').onclick=()=>show()
 api.onSnapshot(data=>data.error?notice(data.error):show(data.image))
 $('addShot').onclick=()=>{if(addImage(image,$('shotPrompt').value))dialog.close()}
 $('analyzeShot').onclick=()=>{
  if(isBusy()){$('shotInfo').textContent='Wait for the current reply to finish.';return}
  const input={image,prompt:$('shotPrompt').value.trim()}
  if(!config().ready){$('addShot').click();notice('Screenshot attached. Add an API key in Settings, then send.');return}
  dialog.close();send(input)
 }
 return {autoOff,reset:()=>{autoOff();text.value='';if(!live)panel(false)}}
}
