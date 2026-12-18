const {contextBridge,ipcRenderer}=require('electron')
const api={}
for(const method of ['settings','listModels','configure','ask','stop','save','sessions','remove','dictate','compact','exportText','sources','snapshot','shortcuts','minimize'])api[method]=(...args)=>ipcRenderer.invoke(method,...args)
api.onSnapshot=fn=>ipcRenderer.on('snapshot',(_,value)=>fn(value))
api.onMinimize=fn=>ipcRenderer.on('pause-replies',()=>fn())
api.onText=fn=>ipcRenderer.on('chunk',(_,t)=>fn(t))
contextBridge.exposeInMainWorld('desktop',api)
