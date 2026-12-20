export const VERSION='1.0.1';
const finite=Number.isFinite;
export function median(v){const a=v.filter(finite).sort((a,b)=>a-b);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:NaN;}
const extent=a=>{let lo=Infinity,hi=-Infinity;for(const v of a)if(finite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v);}return [lo,hi];};
export const limits=extent;
const num=s=>{s=String(s).trim();return s&&!/^(nan|inf|infinity|na|n\/a|null|none|--)$/i.test(s)?Number(s.replace(/[dD]/g,'e')):NaN;};
const clean=s=>s.toLowerCase().replace(/[\s_.\-\[\]()]/g,'').replaceAll('²','2');
function role(s){s=clean(s);if((s.includes('temperature')||s.includes('温度')||['tk','tc'].includes(s))&&!s.includes('status'))return 't';if(/stderr|stddev|standarderror|误差/.test(s))return 'e';if(/moment|磁矩|^mdc/.test(s)&&!s.includes('/g'))return 'm';if(/magneticfield|磁场/.test(s)||['hoe','ht','fieldoe','fieldt'].includes(s))return 'h';if(/timestamp|elapsedtime|时间/.test(s)||['times','timesec'].includes(s))return 'time';return null;}
function unit(s,r){s=s.toLowerCase().replace(/\s/g,'').replaceAll('²','2').replaceAll('·','');if(r==='t'){if(/[\[(](°?c|celsius)[\])]/.test(s)||s==='tc')return [1,273.15,'°C → K'];if(s.includes('(k)')||s.includes('[k]')||s==='tk')return [1,0,'K'];}if(r==='m'||r==='e'){if(s.includes('emu')&&!s.includes('/g'))return [1,0,'emu'];if(/am2|a\*m2|a\.m2/.test(s))return [1000,0,'A·m² → emu'];}if(r==='h'){if(s.includes('oe'))return [1,0,'Oe'];if(/[\[(]mt[\])]/.test(s))return [10,0,'mT → Oe'];if(/[\[(]t[\])]/.test(s)||s==='ht')return [10000,0,'T → Oe'];}if(r==='time'){if(s.includes('(min)'))return [60,0,'min → s'];if(/sec|\(s\)|\[s\]/.test(s))return [1,0,'s'];}return null;}

export function parseCSV(text,sep=',',startLine=1){
 const rows=[];let row=[],cell='',quoted=false,line=startLine,rowLine=startLine;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(!quoted&&cell!=='')throw Error(`第 ${line} 行引号位置无效`);else quoted=!quoted;}
  else if(c===sep&&!quoted){row.push(cell);cell='';}
  else if((c==='\n'||c==='\r')&&!quoted){row.push(cell);if(row.some(s=>s.trim()))rows.push({cells:row,line:rowLine});row=[];cell='';if(c==='\r'&&text[i+1]==='\n')i++;line++;rowLine=line;}
  else{cell+=c;if(c==='\n')line++;}
  if(rows.length>300000)throw Error('文件超过 300,000 行，请拆分。');
 }
 if(quoted)throw Error('CSV 存在未闭合引号');
 row.push(cell);if(row.some(s=>s.trim()))rows.push({cells:row,line:rowLine});return rows;
}

export function decode(buffer){const b=new Uint8Array(buffer);let encs=(b[0]===255&&b[1]===254)?['utf-16le']:(b[0]===254&&b[1]===255)?['utf-16be']:['utf-8','gb18030'];for(const encoding of encs){try{const text=new TextDecoder(encoding,{fatal:true}).decode(buffer);if(!text.includes('\0'))return {text:text.replace(/^\uFEFF/,''),encoding};}catch{}}throw Error('无法解码文本；支持 UTF-8、UTF-16 BOM 和 GB18030，二进制 DAT 不适用。');}

export function parseText(text,name='data.dat',encoding='utf-8'){
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);let headers,sep,at;
 search:for(let i=0;i<Math.min(1000,lines.length);i++)for(const s of [',','\t',';']){try{const rr=parseCSV(lines[i],s);if(!rr.length)continue;const h=rr[0].cells.map(v=>v.trim());const rs=h.map(role);if(rs.includes('t')&&rs.includes('m')){headers=h;sep=s;at=i;break search;}}catch{}}
 if(!headers)throw Error('未识别温度/磁矩表头。需要 Temperature (K/°C)、Moment (emu) 等带单位字段。');
 if(headers.length>300||new Set(headers).size!==headers.length)throw Error('列数超过 300 或表头重名。');
 const records=parseCSV(lines.slice(at+1).join('\n'),sep,at+2),issues=[],warnings=[];
 if(!records.length)throw Error('文件没有测量数据。');
 for(const rec of records){if(rec.cells.length>headers.length)throw Error(`第 ${rec.line} 行列数超过表头`);if(rec.cells.length<headers.length){issues.push({line:rec.line,detail:'列数不足，缺失位置保留为空'});while(rec.cells.length<headers.length)rec.cells.push('');}}
 const arrays={},mapping={};
 for(const r of ['t','m','h','e','time']){
  const choices=[];
  headers.forEach((h,j)=>{if(role(h)!==r)return;const u=unit(h,r);if(!u)return;const v=records.map(rec=>{const x=num(rec.cells[j]);return finite(x)?x*u[0]+u[1]:NaN;});choices.push({values:v,name:h,conversion:u[2],count:v.filter(finite).length});});
  choices.sort((a,b)=>b.count-a.count);const pick=choices[0];
  if(!pick?.count){if(r==='t'||r==='m')throw Error('温度或磁矩单位不受支持，或该列没有有效数值。');arrays[r]=records.map(()=>NaN);continue;}
  arrays[r]=pick.values;mapping[r]={column:pick.name,conversion:pick.conversion};
  if(r==='m')for(const alt of choices.slice(1)){let n=0;arrays.m=arrays.m.map((v,i)=>{if(!finite(v)&&finite(alt.values[i])){n++;return alt.values[i];}return v;});if(n)warnings.push(`${n} 行磁矩空值使用 ${alt.name} 补充；未平均不同通道。`);}
 }
 records.forEach((rec,i)=>{if(!finite(arrays.t[i])||arrays.t[i]<=0){arrays.t[i]=NaN;issues.push({line:rec.line,detail:'温度无效，分析在此断开'});}if(!finite(arrays.m[i]))issues.push({line:rec.line,detail:'磁矩无效，分析在此断开'});if(arrays.e[i]<0){arrays.e[i]=NaN;issues.push({line:rec.line,detail:'负的标准误差'});}});
 if(!arrays.t.some(finite)||!arrays.m.some(finite))throw Error('没有可用温度/磁矩');
 if(!arrays.h.every(finite))warnings.push('磁场缺失或不完整；相关采集段不自动报告转变候选。');
 const massMatch=name.match(/(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(mg|ug|μg|µg|g)(?![a-z])/i);
 const mass=massMatch?Number(massMatch[1])*({mg:1,g:1000,ug:.001,'μg':.001,'µg':.001}[massMatch[2].toLowerCase()]):null;
 const frequency=headers.findIndex(h=>/frequency/i.test(h)&&/hz/i.test(h));
 const vsm=headers.some(h=>/peak amplitude.*mm|vsm/i.test(h));
 const ac=frequency>=0&&!vsm&&records.some(rec=>finite(num(rec.cells[frequency]))&&num(rec.cells[frequency])!==0);
 if(ac)warnings.push('存在非零频率且无法确认是 VSM 振动，保守停用 DC 转变筛选。');
 return {name,encoding,headers,records,arrays,mapping,issues,warnings,mass:mass>0?mass:null,massSource:mass>0?'文件名推测（未确认）':'未提供',headerLine:at+1,separator:sep,dc:!ac,sha256:null};
}

export async function readBuffer(buffer,name){if(buffer.byteLength>64*1024*1024)throw Error('单文件超过 64 MiB');const d=decode(buffer);const data=parseText(d.text,name,d.encoding);if(globalThis.crypto?.subtle){data.sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(v=>v.toString(16).padStart(2,'0')).join('');}return data;}
export async function readFile(file){if(file.size>64*1024*1024)throw Error('单文件超过 64 MiB');return readBuffer(await file.arrayBuffer(),file.name);}

export function validate(s){if(!finite(s.window)||s.window<=0||s.window>500)throw Error('平滑窗口应大于 0 且不超过 500 K');for(const v of [s.low,s.high])if(v!==null&&(!finite(v)||v<=0))throw Error('搜索温度应为正数 K，或留空');if(s.low!==null&&s.high!==null&&s.low>=s.high)throw Error('温度下限必须小于上限');return s;}
export const defaults=()=>({window:8,low:null,high:null,reversal:2,threshold:.1});
function thermal(ids,t,threshold){if(ids.length<2)return [ids];const out=[];let start=0,dir=0,ex=0;for(let j=1;j<ids.length;j++){if(!dir){if(Math.abs(t[ids[j]]-t[ids[start]])>=threshold){dir=t[ids[j]]>t[ids[start]]?1:-1;ex=j;}continue;}if(dir*(t[ids[j]]-t[ids[ex]])>=0)ex=j;else if(dir*(t[ids[ex]]-t[ids[j]])>=threshold){out.push(ids.slice(start,ex+1));start=ex+1;dir*=-1;ex=j;}}if(start<ids.length)out.push(ids.slice(start));return out.filter(a=>a.length);}
function segments(d,s){const a=d.arrays,ids=[];a.t.forEach((v,i)=>{if(finite(v)&&finite(a.m[i]))ids.push(i);});if(!ids.length)throw Error('没有同时有效的温度和磁矩');let chunks=[],start=0;for(let j=1;j<ids.length;j++){const p=ids[j-1],q=ids[j],field=finite(a.h[p])&&finite(a.h[q])&&Math.abs(a.h[p]-a.h[q])>Math.max(5,.02*Math.max(Math.abs(a.h[p]),Math.abs(a.h[q])));if(q!==p+1||a.time[q]<a.time[p]||field){chunks.push(ids.slice(start,j));start=j;}}chunks.push(ids.slice(start));return chunks.flatMap(c=>thermal(c,a.t,s.reversal));}

function inverse(mat){const n=mat.length,a=mat.map((row,i)=>[...row,...Array.from({length:n},(_,j)=>+(j===i))]);for(let c=0;c<n;c++){let best=c;for(let r=c+1;r<n;r++)if(Math.abs(a[r][c])>Math.abs(a[best][c]))best=r;[a[best],a[c]]=[a[c],a[best]];const pivot=a[c][c];if(Math.abs(pivot)<1e-15)throw Error('平滑矩阵不可逆');for(let j=0;j<2*n;j++)a[c][j]/=pivot;for(let r=0;r<n;r++)if(r!==c){const fac=a[r][c];for(let j=0;j<2*n;j++)a[r][j]-=fac*a[c][j];}}return a.map(row=>row.slice(n));}
const cache=new Map();
function weights(n,dx){const key=n+':'+dx;if(cache.has(key))return cache.get(key);const half=(n-1)/2,rows=Array.from({length:n},(_,i)=>{const x=(i-half)/half;return [1,x,x*x,x*x*x];}),gram=Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>rows.reduce((sum,r)=>sum+r[i]*r[j],0))),inv=inverse(gram);const result=[rows.map(r=>r.reduce((v,x,j)=>v+x*inv[0][j],0)),rows.map(r=>r.reduce((v,x,j)=>v+x*inv[1][j],0)/(half*dx))];cache.set(key,result);return result;}
function interpolate(xs,ys,grid){let j=0;return grid.map(x=>{while(j<xs.length-2&&xs[j+1]<x)j++;const f=(x-xs[j])/(xs[j+1]-xs[j]);return ys[j]+f*(ys[j+1]-ys[j]);});}
export function curve(t,y,window){
 const pairs=t.map((v,i)=>[v,y[i]]).sort((a,b)=>a[0]-b[0]),xs=[],ys=[];
 for(let i=0;i<pairs.length;){let j=i+1;while(j<pairs.length&&pairs[j][0]===pairs[i][0])j++;xs.push(pairs[i][0]);ys.push(median(pairs.slice(i,j).map(v=>v[1])));i=j;}
 const empty={grid:[],smooth:[],derivative:[],actual:null,noise:null};
 if(xs.length<15||xs.at(-1)-xs[0]<2*window)return empty;
 const steps=xs.slice(1).map((v,i)=>v-xs[i]),span=xs.at(-1)-xs[0],step=Math.max(median(steps),span/15000),ngrid=Math.floor(span/step)+1,dx=span/(ngrid-1);
 let nw=Math.max(7,Math.round(window/dx));if(nw%2===0)nw++;if(ngrid<2*nw+1)return empty;
 const grid=Array.from({length:ngrid},(_,i)=>xs[0]+i*dx),values=interpolate(xs,ys,grid),sm=grid.map(()=>NaN),der=sm.slice(),half=(nw-1)/2,[w0,w1]=weights(nw,dx);
 for(let i=half;i<ngrid-half;i++){let sy=0,dy=0;for(let j=0;j<nw;j++){const v=values[i-half+j];sy+=w0[j]*v;dy+=w1[j]*v;}sm[i]=sy;der[i]=dy;}
 const gapLimit=Math.max(3,5*median(steps));
 for(let j=0;j<steps.length;j++)if(steps[j]>gapLimit)for(let i=0;i<grid.length;i++)if(grid[i]>=xs[j]-window/2&&grid[i]<=xs[j+1]+window/2)sm[i]=der[i]=NaN;
 const residual=interpolate(grid,sm,xs).map((v,i)=>ys[i]-v).filter(finite),med=median(residual),noise=1.4826*median(residual.map(v=>Math.abs(v-med)));
 return {grid,smooth:sm,derivative:der,actual:(nw-1)*dx,noise:finite(noise)?noise:0};
}
function candidates(c,s,window){const {grid:g,smooth:sm,derivative:dd,noise}=c;if(g.length<3)return [];const score=dd.map(v=>-v),[amin,amax]=extent(sm),amp=amax-amin;if(amp<=Math.max(8*noise,1e-14))return [];const eligible=score.filter((v,i)=>finite(v)&&(s.low===null||g[i]>=s.low)&&(s.high===null||g[i]<=s.high));if(!eligible.length)return [];const maxScore=extent(eligible)[1],dx=g[1]-g[0],context=Math.max(3,Math.floor(Math.max(2*window,10)/dx)),found=[];
 for(let i=1;i<g.length-1;i++){
  const v=score[i],t=g[i];if(!finite(v)||!finite(score[i-1])||!finite(score[i+1])||!(v>score[i-1]&&v>=score[i+1]&&v>0)||v<s.threshold*maxScore)continue;
  if((s.low!==null&&t-s.low<window/2)||(s.high!==null&&s.high-t<window/2))continue;
  const lo=Math.max(0,i-context),hi=Math.min(g.length,i+context+1),left=score.slice(lo,i+1).filter(finite),right=score.slice(i,hi).filter(finite);if(left.length<4||right.length<4)continue;
  const prom=v-Math.max(extent(left)[0],extent(right)[0]);if(prom<Math.max(s.threshold*v,4*noise/window))continue;
  if(!(sm[Math.max(lo,i-Math.floor(context/2))]-sm[Math.min(hi-1,i+Math.floor(context/2))]>=Math.max(.02*amp,6*noise)))continue;
  const support=Math.max(2,Math.floor(window/(2*dx)));if(i<support||i+support>=g.length||score.slice(i-support,i+support+1).some(v=>!finite(v)))continue;
  found.push({temperatureK:t,temperatureC:t-273.15,derivative:dd[i],moment:sm[i],prominence:prom});
 }
 found.sort((a,b)=>a.derivative-b.derivative);const distinct=[];for(const p of found){if(distinct.every(c=>Math.abs(c.temperatureK-p.temperatureK)>=window))distinct.push(p);if(distinct.length>=6)break;}return distinct;
}
export function analyze(data,settings=defaults()){
 const s=validate({...defaults(),...settings}),a=data.arrays;
 return segments(data,s).map((ids,k)=>{const t=ids.map(i=>a.t[i]),m=ids.map(i=>a.m[i]),h=ids.map(i=>a.h[i]),[lo,hi]=extent(t),[hl,hh]=extent(h),hf=median(h),dir=t.at(-1)-t[0]>=s.reversal?'升温':t.at(-1)-t[0]<=-s.reversal?'降温':'恒温/短段',warnings=[];
  const validField=h.every(finite)&&hh-hl<=Math.max(5,.02*Math.abs(hf)),c=curve(t,m,s.window);
  if(!validField)warnings.push('磁场缺失或变化较大，自动候选分析停用。');if(!c.grid.length)warnings.push('温区或点数不足，保留原始曲线。');if(!data.dc)warnings.push('无法确认是直流 M–T 测量，转变筛选停用。');if(median(m)<0)warnings.push('磁矩多数为负；当前仅筛选负向导数峰，未自动翻转符号。');
  const peaks=validField&&data.dc&&dir!=='恒温/短段'?candidates(c,s,s.window):[],sensitivity=[];
  if(peaks.length)for(const f of [.5,.75,1,1.5,2]){const w=s.window*f,cc=curve(t,m,w),pp=candidates(cc,s,w).filter(p=>Math.abs(p.temperatureK-peaks[0].temperatureK)<=Math.max(2*s.window,10)).sort((a,b)=>Math.abs(a.temperatureK-peaks[0].temperatureK)-Math.abs(b.temperatureK-peaks[0].temperatureK));sensitivity.push({window:w,actual:cc.actual,temperatureK:pp[0]?.temperatureK??null});}
  if(peaks.length>1)warnings.push('检出多个下降候选，不能自动解释为多个居里点。');const hits=sensitivity.map(x=>x.temperatureK).filter(x=>x!==null);if(peaks.length&&hits.length<5)warnings.push('部分窗口没有检出同一候选，需检查平滑敏感性。');if(hits.length&&extent(hits)[1]-extent(hits)[0]>Math.max(2,s.window/2))warnings.push('候选随平滑窗口移动较大。');
  return {index:k+1,direction:dir,ids,minK:lo,maxK:hi,field:finite(hf)?hf:null,...c,peaks,sensitivity,warnings};
 });
}
export function result(d,branches,s){return {version:VERSION,file:d.name,sourceSha256:d.sha256,rows:d.records.length,validRows:branches.reduce((n,b)=>n+b.ids.length,0),encoding:d.encoding,columns:d.mapping,headerLine:d.headerLine,massMg:d.mass,massSource:d.massSource,settings:s,warnings:d.warnings,issues:d.issues,method:'等温网格线性插值 + 三次 Savitzky–Golay + 负向导数极小值，五窗口敏感性。',interpretation:'有限磁场 M–T 转变候选，不是已确认的零场居里温度；窗口敏感性范围不是置信区间。',branches:branches.map(({index,direction,ids,minK,maxK,field,actual,noise,peaks,sensitivity,warnings})=>({index,direction,rows:ids.length,minK,maxK,field,actualWindow:actual,noise,peaks,sensitivity,warnings}))};}
export function demo(){let text='Time Stamp (sec),Temperature (K),Magnetic Field (Oe),Moment (emu),M. Std. Err. (emu)\n';for(let i=0;i<=1200;i++){const t=300+i*.25,m=1/(1+Math.exp((t-450)/7))+.0004*Math.sin(i*1.7);text+=`${i*2},${t},500,${m},0.0004\n`;}const d=parseText(text,'模拟曲线-50mg.dat');d.massSource='模拟示例参数';d.synthetic=true;return d;}
