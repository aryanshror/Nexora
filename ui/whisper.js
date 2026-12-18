import {pipeline,env} from './lib/transformers.min.js'
env.allowLocalModels=false
env.backends.onnx.wasm.wasmPaths=new URL('./lib/',self.location.href).href
env.backends.onnx.wasm.numThreads=1
let model,name
onmessage=async({data})=>{
 try{
  if(data.engine){
   if(name!==data.engine||!model){
    await model?.dispose()
    model=null
    model=await pipeline('automatic-speech-recognition','onnx-community/'+data.engine,{device:'wasm',dtype:'q8',
     progress_callback:p=>{if(p.status==='progress')postMessage({progress:'Loading '+p.file+(p.progress?' · '+Math.round(p.progress)+'%':'…')})}
    })
    name=data.engine
   }
   postMessage({ready:true})
  }else{
   const result=await model(data.samples,{chunk_length_s:25,stride_length_s:4,task:'transcribe',...(data.language?{language:data.language}:{})})
   postMessage({text:result.text})
  }
 }catch(e){postMessage({error:'Local Whisper: '+e.message})}
}
