import {executeJob} from './compute.mjs?v=1.0.1';
self.onmessage=async({data:job})=>{try{self.postMessage({id:job.id,ok:true,...await executeJob(job)});}catch(error){self.postMessage({id:job.id,ok:false,error:error.message});}};
self.postMessage({ready:true});
