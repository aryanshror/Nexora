// Segment 100 ms mono frames. Keep 300 ms pre-roll, flush after a pause,
// and bound continuous audio so the recognizer does not fall behind silently.
function segmenter(emit){
 let frames=[],voiced=0,gap=0,lead=[]
 function flush(){
  if(voiced>=3){
   const result=new Float32Array(frames.length*1600)
   frames.forEach((f,i)=>result.set(f,i*1600))
   emit(result)
  }
  frames=[];voiced=0;gap=0
 }
 function push(f){
  let energy=0
  for(const v of f)energy+=v*v
  const rms=Math.sqrt(energy/f.length)
  if(rms>=0.002){
   if(!frames.length){frames=lead;lead=[]}
   voiced++;gap=0
  }else if(!frames.length){
   lead.push(f);if(lead.length>3)lead.shift()
   return rms
  }else gap++
  frames.push(f)
  if(gap>=9||frames.length>=180)flush()
  return rms
 }
 return {push,flush}
}
module.exports={segmenter}
