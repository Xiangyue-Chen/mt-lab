import test from 'node:test';
import assert from 'node:assert/strict';
import {ComputeClient,executeJob} from '../src/compute.mjs';

test('unavailable Worker falls back to local calculation',async()=>{
 let warnings=0;const client=new ComputeClient({factory:()=>{throw Error('blocked')},onFallback:()=>warnings++});
 const r=await client.run({kind:'demo'});assert.equal(r.data.records.length,1201);assert.equal(r.computeMode,'compatible');assert.equal(warnings,1);
});
test('worker startup error cannot leave jobs pending',async()=>{
 const fake={terminate(){},postMessage(){queueMicrotask(()=>this.onerror({preventDefault(){}}));}};
 const r=await new ComputeClient({factory:()=>fake}).run({kind:'demo'});assert.equal(r.computeMode,'compatible');
});
test('structured clone failure falls back',async()=>{
 const fake={terminate(){},postMessage(){throw Error('DataCloneError');}};
 const r=await new ComputeClient({factory:()=>fake}).run({kind:'demo'});assert.equal(r.branches.length,1);
});
test('silent worker times out and resumes locally',async()=>{
 const fake={terminate(){},postMessage(){}};
 const r=await new ComputeClient({factory:()=>fake,timeout:10}).run({kind:'demo'});assert.equal(r.computeMode,'compatible');
});
test('buffer path decodes bytes independently of file handles',async()=>{
 const text='Temperature (K),Moment (emu),Magnetic Field (Oe)\n300,1,500\n301,0.9,500\n';
 const r=await executeJob({kind:'buffer',name:'sample.dat',buffer:new TextEncoder().encode(text).buffer});
 assert.equal(r.data.records.length,2);assert.equal(r.data.name,'sample.dat');
});
test('bad data surfaces an error instead of indefinite waiting',async()=>{
 const client=new ComputeClient({factory:()=>{throw Error('blocked')}});
 await assert.rejects(client.run({kind:'buffer',name:'bad.dat',buffer:new TextEncoder().encode('not measurement data').buffer}),/未识别/);
});
test('idle worker failure does not leave the UI busy',async()=>{
 let notices=0;const fake={terminate(){},postMessage(job){executeJob(job).then(r=>this.onmessage({data:{id:job.id,ok:true,...r}}));}};
 const c=new ComputeClient({factory:()=>fake,onFallback:()=>notices++});await c.run({kind:'demo'});
 fake.onerror({preventDefault(){}});assert.equal(notices,0);assert.equal((await c.run({kind:'demo'})).computeMode,'compatible');
});
