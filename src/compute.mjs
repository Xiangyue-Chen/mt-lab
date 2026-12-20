import {readBuffer,analyze,defaults,demo} from './core.mjs?v=1.0.1';

export async function executeJob(job){
 const settings=job.settings??defaults();
 const data=job.kind==='buffer'?await readBuffer(job.buffer,job.name):job.kind==='demo'?demo():job.data;
 return {data,settings,branches:analyze(data,settings)};
}

export function readLocalFile(file){
 if(file.size>64*1024*1024)return Promise.reject(Error('单文件超过 64 MiB，请先拆分。'));
 if(!file.size)return Promise.reject(Error('文件为空，请确认选择的是实际 DAT 文件。'));
 return new Promise((resolve,reject)=>{
  const reader=new FileReader(),timer=setTimeout(()=>{reader.abort();reject(Error('读取文件超时，请将文件复制到本机后重试。'));},20000);
  reader.onload=()=>{clearTimeout(timer);resolve(reader.result);};
  reader.onerror=()=>{clearTimeout(timer);reject(Error('浏览器无法读取这个文件，请将文件复制到本机后重新选择。'));};
  reader.onabort=()=>{clearTimeout(timer);reject(Error('文件读取已中断，请重新选择文件。'));};
  reader.readAsArrayBuffer(file);
 });
}

export class ComputeClient{
 constructor({factory=()=>new Worker(new URL('./worker.mjs?v=1.0.1',import.meta.url),{type:'module'}),timeout=20000,onFallback=()=>{}}={}){
  this.factory=factory;this.timeout=timeout;this.onFallback=onFallback;this.worker=null;this.disabled=false;this.jobs=new Map();this.id=0;
 }
 async compatible(job){await new Promise(resolve=>setTimeout(resolve,0));return {...await executeJob(job),computeMode:'compatible'};}
 fail(){
  this.disabled=true;this.worker?.terminate();this.worker=null;if(this.jobs.size)this.onFallback();
  for(const entry of this.jobs.values()){clearTimeout(entry.timer);this.compatible(entry.job).then(entry.resolve,entry.reject);}
  this.jobs.clear();
 }
 run(job){
  if(this.disabled)return this.compatible(job);
  if(!this.worker){
   try{this.worker=this.factory();this.worker.onmessage=({data:r})=>{if(r.ready)return;const p=this.jobs.get(r.id);if(!p)return;clearTimeout(p.timer);this.jobs.delete(r.id);r.ok?p.resolve({...r,computeMode:'worker'}):p.reject(Error(r.error));};this.worker.onerror=e=>{e.preventDefault?.();this.fail();};this.worker.onmessageerror=()=>this.fail();}
   catch{this.disabled=true;this.onFallback();return this.compatible(job);}
  }
  return new Promise((resolve,reject)=>{
   const id=++this.id,timer=setTimeout(()=>this.fail(),this.timeout);
   this.jobs.set(id,{job,resolve,reject,timer});
   try{this.worker.postMessage({...job,id});}catch{this.fail();}
  });
 }
}
