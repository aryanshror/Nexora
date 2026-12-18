const test=require('node:test'),assert=require('node:assert/strict')
const {request,endpoint,stream,providers}=require('./models.cjs')
test('credentials go only to the selected provider',()=>{
 for(const provider in providers){
 const r=request({provider,model:'test',url:'https://example.com/v1/'},'test-key','tutor',[{role:'user',content:'hi'}])
 assert.ok(r.url.startsWith(providers[provider][0]||'https://example.com/v1/'))
 assert.ok(!JSON.stringify(r.body).includes('test-key'))
 }
 assert.throws(()=>endpoint('http://example.com'))
 assert.throws(()=>endpoint('https://foo:bar@example.com'))
})
test('multilingual streaming across split bytes',async()=>{
 const bytes=Buffer.from('data: {"choices":[{"delta":{"content":"नमस्ते"}}]}\r\n\ndata: {"delta":{"text":"!"}}\ndata: [DONE]')
 let out=''
 await stream([...bytes].map(v=>Buffer.from([v])),x=>out+=x)
 assert.equal(out,'नमस्ते!')
})
test('vision conversion',()=>{
 const r=request({provider:'Anthropic',model:'test'},'fake','hello',[{role:'user',content:[{type:'image_url',image_url:{url:'data:image/jpeg;base64,abc'}}]}])
 assert.equal(r.body.messages[0].content[0].source.media_type,'image/jpeg')
})
test('empty stream is an error',async()=>assert.rejects(stream([],()=>{})))
const {discover}=require('./models.cjs')
const {segmenter}=require('./segments.cjs')
test('silence and transients do not cause requests',()=>{
 const out=[],gate=segmenter(f=>out.push(f))
 for(let i=0;i<40;i++)gate.push(new Float32Array(1600).fill(i===10?.01:0))
 gate.flush()
 assert.equal(out.length,0)
})
test('speech includes pre-roll, pauses split phrases, stop flushes last phrase',()=>{
 const out=[],gate=segmenter(f=>out.push(f))
 for(const [count,volume] of [[22,0],[12,.05],[9,0],[5,.1]])
  for(let i=0;i<count;i++)gate.push(new Float32Array(1600).fill(volume))
 gate.flush()
 assert.deepEqual(out.map(o=>o.length),[24*1600,5*1600])
})
test('Gemini lists pages and drops embeddings and duplicates',async()=>{
 const found=await discover('Gemini','','secret',async(u,opts)=>{
  assert.equal(opts.headers['x-goog-api-key'],'secret')
  assert.equal(u.searchParams.has('key'),false)
  assert.equal(opts.redirect,'error')
  return Response.json(u.searchParams.get('pageToken')==='next'?{models:[{name:'models/b'},{name:'models/a'}]}:
   {models:[{name:'models/a'},{name:'models/e',supportedGenerationMethods:['embedContent']}],nextPageToken:'next'})
 })
 assert.deepEqual(found,['a','b'])
})
test('OpenAI ignores transcription-only models',async()=>{
 const found=await discover('OpenAI','','secret',async(u,opts)=>{
  assert.equal(u.href,'https://api.openai.com/v1/models')
  assert.equal(opts.headers.Authorization,'Bearer secret')
  return Response.json({data:[{id:'whisper-1'},{id:'gpt-4.1'}]})
 })
 assert.deepEqual(found,['gpt-4.1'])
})
test('Discovery fails safely for missing key, invalid URL and permissions',async()=>{
 await assert.rejects(discover('OpenAI','',''),/API key/)
 await assert.rejects(discover('Custom','http://fake.com','test'),/HTTPS/)
 await assert.rejects(discover('Gemini','','test',async()=>new Response('',{status:403})),/permission/)
})

const windowControls=require('./window-controls.cjs')
test('window shortcut minimizes normally and restores and focuses on second press',()=>{
 const calls=[]
 let minimized=false
 const win={
  isDestroyed:()=>false,isMinimized:()=>minimized,isVisible:()=>!minimized,
  minimize:()=>{calls.push('minimize');minimized=true},
  restore:()=>{calls.push('restore');minimized=false},
  show:()=>calls.push('show'),focus:()=>calls.push('focus')
 }
 const {toggleWindow,minimize,restore}=windowControls(()=>win)
 toggleWindow()
 assert.equal(minimized,true)
 minimize()
 toggleWindow()
 assert.equal(minimized,false)
 assert.deepEqual(calls,['minimize','restore','show','focus'])
 restore()
 assert.deepEqual(calls.slice(-2),['show','focus'])
})
test('window controls safely ignore a missing or destroyed window',()=>{
 for(const win of [undefined,{isDestroyed:()=>true}]){
  const {toggleWindow,minimize,restore}=windowControls(()=>win)
  assert.doesNotThrow(()=>{toggleWindow();minimize();restore()})
 }
})
