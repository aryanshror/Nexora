// Ordinary taskbar minimization. Never changes taskbar or capture visibility.
module.exports=function windowControls(getWindow){
 function available(){
  const win=getWindow()
  return win&&!win.isDestroyed()?win:null
 }
 function restore(){
  const win=available()
  if(!win)return
  if(win.isMinimized())win.restore()
  win.show()
  win.focus()
 }
 function minimize(){
  const win=available()
  if(win&&!win.isMinimized())win.minimize()
 }
 function toggleWindow(){
  const win=available()
  if(!win)return
  if(win.isMinimized()||!win.isVisible())restore()
  else minimize()
 }
 return {restore,minimize,toggleWindow}
}
