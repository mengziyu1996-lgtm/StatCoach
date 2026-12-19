const channel=window.chrome?.webview;
let serial=1;
const queue=new Map();
channel?.addEventListener('message',({data})=>{
  if(data.offline) {
    for(const task of queue.values())task.reject(new Error('请安装 Node.js 22.14 或以上版本并重新启动 StatCoach。'));
    queue.clear();
    return;
  }
  const task=queue.get(data.id);
  if(!task)return;
  queue.delete(data.id);
  if(data.ok)task.resolve(data.result);
  else task.reject(new Error(data.error||'请重试。'));
});
export function call(path,data={},signal){
  if(!channel)return Promise.reject(new Error('请通过 StatCoach.exe 或命令行启动练习。'));
  const id=++serial;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      queue.delete(id);channel.postMessage({id,path:'cancel'});
      reject(new Error('响应超时，请重试。'));
    },['tutor','generate','verify'].includes(path)?325000:30000);
    const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);};
    const abort=()=>{channel.postMessage({id,path:'cancel'});};
    signal?.addEventListener('abort',abort,{once:true});
    queue.set(id,{resolve:v=>{cleanup();resolve(v)},reject:e=>{cleanup();reject(e)}});
    channel.postMessage({id,path,data});
  });
}
