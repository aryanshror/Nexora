export function initSpeech({$,api,notice,error,draft,config,updated}){
 let engine=localStorage.engine||'whisper-base',language=localStorage.language||'',worker,rec,stream,ctx,timer
 const info=()=>{
  const cloud=$('engine').value==='eleven'
  $('voiceInfo').textContent=cloud?'Each recording goes to ElevenLabs when you stop. This uses your Scribe API quota.':'On first use, download and cache model files from Hugging Face. Audio stays on your PC. Longer clips can take time to process.'
  $('elkey').hidden=$('removeVoice').hidden=!cloud
 }
 $('voice').onclick=()=>{
  if(rec)return
  $('engine').value=engine;$('language').value=language;$('eleven').value='';$('forgetVoice').checked=false
  info();$('speech').showModal()
 }
 $('engine').onchange=info
 $('saveVoice').onclick=async()=>{
  const c=config()
  if($('engine').value==='eleven'){
   try{updated(await api.configure({...c,eleven:$('eleven').value,forgetVoice:$('forgetVoice').checked}))}catch(e){alert(e.message);return}
  }
  engine=localStorage.engine=$('engine').value;language=localStorage.language=$('language').value
  $('eleven').value='';$('speech').close();notice('Voice settings saved. Use Start for Windows audio or the microphone for dictation.')
 }
 function reset(){
  clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;rec=null
  $('mic').disabled=false;$('mic').classList.remove('live');$('mic').title='Dictate into the draft'
 }
 function ready(text){
  reset()
  if(!text?.trim()){notice('No speech detected.');return}
  draft(($('question').value+' '+text).trim());notice('Transcript added. Review it before sending.')
 }
 function fail(e){reset();worker?.terminate();worker=null;error(e)}
 async function start(){
  if(engine==='eleven'&&!config().eleven){$('voice').click();return}
  $('mic').disabled=true
  if(engine!=='eleven'){
   if(!worker){
    worker=new Worker('whisper.js',{type:'module'})
    worker.onerror=e=>fail(Error(e.message||'Whisper worker unavailable'))
   }
   notice('Loading local Whisper…')
   await new Promise((resolve,reject)=>{
    worker.onmessage=({data})=>{
     if(data.error){reject(Error(data.error));fail(Error(data.error))}
     else if(data.progress)notice(data.progress)
     else if(data.ready)resolve()
     else ready(data.text)
    }
    worker.postMessage({engine})
   })
  }
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
  const pieces=[]
  rec=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus'})
  rec.ondataavailable=e=>pieces.push(e.data)
  rec.onstop=async()=>{
   clearInterval(timer);stream.getTracks().forEach(t=>t.stop())
   $('mic').disabled=true;notice('Transcribing…')
   try{
    const bytes=await new Blob(pieces).arrayBuffer()
    if(engine==='eleven'){ready(await api.dictate(bytes));return}
    ctx=new AudioContext({sampleRate:16000})
    const audio=await ctx.decodeAudioData(bytes)
    const samples=audio.getChannelData(0).slice()
    worker.postMessage({samples,language:language.toLowerCase()},[samples.buffer])
   }catch(e){fail(e)}finally{await ctx?.close();ctx=null}
  }
  rec.start()
  $('mic').disabled=false;$('mic').classList.add('live');$('mic').title='Stop recording'
  let sec=0
  const tick=()=>{notice('Recording microphone · '+sec+'s / 120s · Click the microphone to finish.');if(sec++>=120&&rec.state==='recording')rec.stop()}
  tick();timer=setInterval(tick,1000)
 }
 $('mic').onclick=()=>{if(rec?.state==='recording')rec.stop();else start().catch(fail)}
}
