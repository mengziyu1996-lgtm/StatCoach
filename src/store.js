import { mkdirSync, readFileSync, writeFileSync, renameSync, statSync, unlinkSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { CoachError } from './providers.js';

export const home = () => process.env.STATCOACH_HOME || join(process.env.LOCALAPPDATA || join(homedir(),'.local','share'),'StatCoach','progress');
export const fresh = () => ({
  version:1, prefs:{goal:10,track:'research',stage:'base',lang:'both',route:'auto',models:{}},
  cards:{}, days:{}, generated:[], sessions:{}, chats:{},
});

// Both entry points acquire the same short lock. Never hold it during inference.
export function store(dir = home()) {
  const file=join(dir,'progress.json'), lock=file+'.lock';
  const invalid=()=>new CoachError('disk','进度文件读取或写入失败。请检查进度目录和权限。原记录不会被重置，可从 progress.json.bak 恢复。');
  function read(){
    try {
      const state=JSON.parse(readFileSync(file,'utf8'));
      if (state?.version!==1 || !state.cards || !state.prefs || !state.days || !state.sessions || !state.chats || !Array.isArray(state.generated)) throw invalid();
      return state;
    } catch(e) { if(e.code==='ENOENT')return fresh(); throw invalid(); }
  }
  function change(edit){
    let locked=false;
    try{
      mkdirSync(dir,{recursive:true});
      for(let i=0;i<30;i++){
        try{ writeFileSync(lock,String(process.pid),{flag:'wx'}); locked=true; break; }
        catch(e){
          if(e.code!=='EEXIST')throw e;
          try{if(Date.now()-statSync(lock).mtimeMs>60000)unlinkSync(lock);}catch{}
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,30);
        }
      }
      if(!locked)throw new CoachError('busy','正在保存另一笔练习，请稍后重试。');
      const state=read(), result=edit(state);
      const tmp=file+'.'+process.pid+'.tmp';
      writeFileSync(tmp, JSON.stringify(state), {encoding:'utf8',flush:true,mode:0o600});
      try{copyFileSync(file,file+'.bak');}catch(e){if(e.code!=='ENOENT')throw e;}
      renameSync(tmp,file);
      return result;
    }catch(e){if(e instanceof CoachError)throw e;throw invalid();}
    finally{ if(locked){try{unlinkSync(lock);}catch{}} }
  }
  return {read,change,dir};
}
