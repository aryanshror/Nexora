// The context resamples the Windows output to 16 kHz. Post mono 100 ms frames.
// No signal is written to the output port, preventing a playback feedback loop.
class SystemFrames extends AudioWorkletProcessor{
 constructor(){
  super()
  this.frame=new Float32Array(1600)
  this.offset=0
 }
 process(inputs){
  const channels=inputs[0]
  for(let i=0;i<(channels[0]?.length||0);i++){
   let sum=0
   for(const ch of channels)sum+=ch[i]
   this.frame[this.offset++]=sum/channels.length
   if(this.offset===this.frame.length){
    this.port.postMessage(this.frame,[this.frame.buffer])
    this.frame=new Float32Array(1600)
    this.offset=0
   }
  }
  return true
 }
}
registerProcessor('system-frames',SystemFrames)
