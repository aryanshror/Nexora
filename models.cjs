const providers={
 Gemini:['https://generativelanguage.googleapis.com/v1beta/openai','gemini-2.5-flash'],
 OpenAI:['https://api.openai.com/v1','gpt-4.1-mini'],
 Groq:['https://api.groq.com/openai/v1','llama-3.3-70b-versatile'],
 OpenRouter:['https://openrouter.ai/api/v1','openai/gpt-4.1-mini'],
 DeepSeek:['https://api.deepseek.com','deepseek-chat'],
 Anthropic:['https://api.anthropic.com/v1','claude-sonnet-4-6'],
 Custom:['','']
}
function endpoint(url){
 const u=new URL(url)
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Enter an HTTPS API base URL without credentials or query parameters.')
 return u.href.replace(/\/+$/,'')
}
function request(config,key,system,messages){
 const {provider,model}=config
 const base=endpoint(provider==='Custom'?config.url:providers[provider][0])
 const headers={'Content-Type':'application/json'}
 let body={model,stream:true,messages:[{role:'system',content:system},...messages]}
 let route='/chat/completions'
 if(provider==='Anthropic'){
  headers['x-api-key']=key
  headers['anthropic-version']='2023-06-01'
  route='/messages'
  body={model,stream:true,max_tokens:4096,system,messages:messages.map(m=>({...m,content:typeof m.content==='string'?m.content:m.content.map(c=>{
   if(c.type==='text')return c
   const [mime,data]=c.image_url.url.split(',')
   return {type:'image',source:{type:'base64',media_type:mime.slice(5,-7),data}}
  })}))}
 }else headers.Authorization='Bearer '+key
 return {url:base+route,headers,body}
}
async function stream(body,emit){
 let buf='',received=false
 const decoder=new TextDecoder()
 function parse(line){
  if(!line.startsWith('data:'))return
  const data=line.slice(5).trim()
  if(!data||data==='[DONE]')return
  const obj=JSON.parse(data)
  if(obj.error)throw Error('Provider stopped the stream. Check your model, quota and inputs.')
  const value=obj.choices?.[0]?.delta?.content??obj.delta?.text
  if(typeof value==='string'&&value){received=true;emit(value)}
 }
 for await(const block of body){
  buf+=decoder.decode(block,{stream:true})
  const lines=buf.split('\n');buf=lines.pop()
  lines.forEach(parse)
 }
 parse(buf+decoder.decode())
 if(!received)throw Error('No answer returned. Check model availability and input format.')
}
async function discover(provider,url,key,send=fetch){
 if(!Object.hasOwn(providers,provider))throw Error('Unknown provider.')
 if(!key)throw Error('Enter your API key first.')
 const google=provider==='Gemini',claude=provider==='Anthropic'
 const base=google?'https://generativelanguage.googleapis.com/v1beta':endpoint(provider==='Custom'?url:providers[provider][0])
 const headers=google?{'x-goog-api-key':key}:claude?{'x-api-key':key,'anthropic-version':'2023-06-01'}:{Authorization:'Bearer '+key}
 const ids=new Set(),seen=new Set(),signal=AbortSignal.timeout(20000)
 let cursor=''
 do{
  const target=new URL(base+'/models')
  if(google||claude)target.searchParams.set(google?'pageSize':'limit','100')
  if(cursor)target.searchParams.set(google?'pageToken':'after_id',cursor)
  const res=await send(target,{headers,signal,redirect:'error'})
  if(!res.ok){
   if([400,401,403].includes(res.status))throw Error('Check your API key and model-list permission (HTTP '+res.status+').')
   if(res.status===429)throw Error('Rate limited. Please retry later.')
   throw Error('Model list unavailable (HTTP '+res.status+').')
  }
  const data=await res.json()
  for(const item of (google?data.models:data.data)||[]){
   if(google&&item.supportedGenerationMethods&&!item.supportedGenerationMethods.includes('generateContent'))continue
   const id=google?item.name?.replace(/^models\//,''):item.id
   if(typeof id!=='string'||!id.trim())continue
   if(provider==='OpenAI'&&/embedding|whisper|transcribe|tts|realtime|moderation|dall-e|gpt-image|sora|audio|^davinci|^babbage/i.test(id))continue
   ids.add(id)
  }
  cursor=google?data.nextPageToken:claude&&data.has_more?data.last_id:null
  if(!cursor||seen.has(cursor)||seen.size>=30)break
  seen.add(cursor)
 }while(true)
 return [...ids].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
}
module.exports={providers,endpoint,request,stream,discover}
