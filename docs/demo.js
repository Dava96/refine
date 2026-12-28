'use strict';
const el=id=>document.getElementById(id);
const bin=(n,w)=>n.toString(2).padStart(w,'0');
const cells=(text,cls)=>Array.from(text,(c,i)=>'<span class="'+cls(i,c)+'">'+c+'</span>').join('');
function draw(){
  const n=+el('units').value,flag=Number(el('paused').checked);
  el('amount').value=el('count').textContent=n;
  el('flag').textContent=flag;
  el('record').textContent='Packed record';
  el('bits').innerHTML=cells(bin(n+flag*1024,16),(i,c)=>i<5?'empty':i===5?'gold':c==='1'?'lit':'digit');
  el('meaning').textContent='P = '+flag+(flag?' means sales are paused.':' means sales are open.');
  el('weights').innerHTML='<span class="mask">Count bits →</span>'+Array.from({length:10},(_,i)=>2**(9-i)).map(w=>'<span class="'+(n&w?'lit':'digit')+'">'+w+'</span>').join('');
  el('upper').textContent='High byte · '+((n+flag*1024)>>8);
  el('lower').textContent='Low byte · '+(n&255);
  el('sum').textContent='Box count · '+(Array.from({length:10},(_,i)=>2**(9-i)).filter(w=>w&n).join(' + ')||'0')+' = '+n;
}
el('units').oninput=el('paused').onchange=draw;
el('invalid').onclick=()=>el('check').textContent=' Refine rejects 1,023. The limit is 1,000.';
draw();
function shelves(){
  const add=el('add').checked;
  el('standardStrip').innerHTML='<strong>Standard Blood · '+(add?'20':'16')+' bytes for '+(add?5:4)+' shelves</strong><div class="strip"><span class="block half">Shelf 1</span><span class="block half">Shelf 2</span></div>';
  for(const dense of [false,true]){
    let strip='';
    for(let i=1;i<=4;i++){
      strip+='<span class="block">Shelf '+i+'</span>';
      if(!dense)strip+='<span class="gap">5</span>';
    }
    if(dense)strip+=add?'<span class="block gold">Shelf 5</span><span class="gap rest">9 bits</span>':'<span class="gap wide">20 bits</span>';
    const name=(dense?'Dense · 8':add?'Packed · 10':'Packed · 8')+' bytes for '+(add?5:4)+' shelves';
    el(dense?'denseStrip':'packedStrip').innerHTML='<strong>'+name+'</strong><div class="strip">'+strip+'</div>';
  }
  el('space').textContent=add?'Shelf 5 uses 11 of the 20 free bits in Dense. The five records take 8 bytes in Dense and 10 bytes in Packed.':'The gray gaps add up to 20 bits. Only Dense has room for a fifth shelf in the same word.';
}
el('add').onchange=shelves;
shelves();
function split(){
  const n=+el('sixth').value, code=n+1024*Number(el('sixPause').checked);
  el('shelfCount').value=n;
  const high=bin(code>>9,2),low=bin(code&511,9);
  el('split').innerHTML='<div class="part"><strong class="hi">'+high+'</strong><small>Word 2 · 2 bits</small></div><div class="part"><strong class="lo">'+low+'</strong><small>Word 1 · 9 bits</small></div>';
  const packed=[1,2,3,4,5,code].reduce((v,x,i)=>v|(BigInt(x)<<BigInt(11*i)),0n);
  el('words').innerHTML=[0,1].map(i=>{
    const word=BigInt.asUintN(64,packed>>BigInt(64*i));
    const bytes=bin(word,64).match(/.{8}/g);
    const note=i?'Last 2 bits · right edge':'First 9 bits · left edge';
    return '<div class="caption"><strong>Word '+(i+1)+'</strong><span class="'+(i?'hi':'lo')+'">'+note+'</span></div><div class="word">'+bytes.map((byte,j)=>{
      const digits=cells(byte,k=>i===0&&8*j+k<9?'lo':i===1&&8*j+k>=62?'hi':'');
      return '<div><div>'+digits+'</div><small>'+parseInt(byte,2).toString(16).toUpperCase().padStart(2,'0')+'</small></div>';
    }).join('')+'</div><div class="hex">0x'+word.toString(16).padStart(16,'0')+'</div>';
  }).join('');
}
el('sixth').oninput=el('sixPause').onchange=split;
split();
function label(){
  const s=el('sku').value, valid=/^SKU-[0-9]{6}$/.test(s);
  el('chars').innerHTML='';
  for(let i=0;i<10;i++){
    const node=document.createElement('span');
    node.textContent=s[i]||'·';
    node.className=(i<4?s[i]==='SKU-'[i]:/[0-9]/.test(s[i]||''))?(i<4?'empty':'lit'):'wrong';
    el('chars').append(node);
  }
  if(!valid){
    el('conversion').textContent='Invalid label. '+(!s.startsWith('SKU-')?'The prefix must be SKU-.':s.length!==10?'The label must have ten characters.':'Only digits can follow the prefix.');
    return;
  }
  const n=Number(s.slice(4));
  el('conversion').innerHTML='<div class="caption"><strong>Stored number · '+n+'</strong><span>20 bits</span></div><div class="grid binary">'+cells(bin(n,20),(_,v)=>v==='1'?'lit':'digit')+'</div><p class="hint">Refine restores the label <code>SKU-'+String(n).padStart(6,'0')+'</code>.</p>';
}
el('sku').oninput=label;
el('badSku').onclick=()=>{el('sku').value='SKU-0034I7';label()};
el('reset').onclick=()=>{el('sku').value='SKU-003417';label()};
label();
const cap=s=>s==='plain'?'Standard Blood':s[0].toUpperCase()+s.slice(1);
const fmt=n=>Number(n).toLocaleString('en-US');
const metrics=[['Time','elapsed_ms',1,3,'ms'],['Storage','payload_bytes',1048576,2,'MiB'],['Peak RAM','peak_kib',1024,2,'MiB']];
function difference(a,b){
  const delta=100*(b-a)/a;
  return '<span class="'+(Math.abs(delta)<1?'neutral':delta<0?'less':'more')+'">'+(delta<0?'−':delta>0?'+':'')+Math.abs(delta).toFixed(1)+'%</span>';
}
const tests=[
  ['stockResult','inventory','plain','packed','Restock check'],
  ['denseResult','inventory','packed','dense','Restock check'],
  ['skuResult','catalogue','plain','packed','Count labels with the prefix SKU-0']
];
const titles={inventory:'Count shelves with fewer than ten boxes and sales on',catalogue:'Count labels that start with SKU-0',terrain:'Edit map tiles and count roads',flags:'Check account access for a new feature',logs:'Find slow server errors and exclude retries',telemetry:'Find cold sensors with low batteries and no signal'};
const counts={inventory:[1000000,2000000,4000000,8000000],catalogue:[125000,250000,500000,1000000]};
const level={inventory:3,catalogue:3};
let skuLayout='packed';
function dataset(key){
  return counts[key]&&level[key]!==3?sizes.filter(r=>r.scenario===key+counts[key][level[key]]):results.filter(r=>r.scenario===key);
}
function refresh(key){
  const rows=dataset(key);
  const n=fmt(rows[0].rows);
  const unit=key==='inventory'?'shelves':'labels';
  for(const [id,name,from,target] of tests){
    if(name!==key)continue;
    const to=name==='catalogue'?skuLayout:target;
    const a=rows.find(r=>r.layout===from),b=rows.find(r=>r.layout===to);
    el(id+'Range').value=level[key];
    el(id+'Count').value=n+' '+unit;
    el(id+'Range').setAttribute('aria-valuetext',n+' '+unit);
    if(id==='denseResult'){
      const header='<tr><th>Format</th><th>Time (ms)</th><th>Data (MiB)</th><th>RAM (MiB)</th></tr>';
      const lines=rows.map((r,i)=>'<tr><th>'+cap(r.layout)+'</th>'+metrics.map(([,field,scale,d])=>'<td>'+(r[field]/scale).toFixed(d)+(i?'<small>'+difference(rows[0][field],r[field])+'</small>':'')+'</td>').join('')+'</tr>');
      el(id+'Data').innerHTML='<table><thead>'+header+'</thead><tbody>'+lines.join('')+'</tbody></table><p>Changes compare each format with Standard Blood. Dense saves '+((a.payload_bytes-b.payload_bytes)/1048576).toFixed(2)+' MiB over Packed and takes '+(b.elapsed_ms-a.elapsed_ms).toFixed(2)+' ms longer.</p>';
      continue;
    }
    const body=metrics.map(([title,field,scale,digits,u])=>{
      const value=r=>(r[field]/scale).toFixed(digits);
      return '<tr><th scope="row">'+title+' <small>'+u+'</small></th><td>'+value(a)+'</td><td>'+value(b)+'</td><td>'+difference(a[field],b[field])+'</td></tr>';
    }).join('');
    const dt=b.elapsed_ms-a.elapsed_ms;
    const note=cap(to)+' saves '+((a.payload_bytes-b.payload_bytes)/1048576).toFixed(2)+' MiB of storage. The test took '+Math.abs(dt).toFixed(2)+' ms '+(dt>0?'more':'less')+' than '+cap(from)+'.';
    el(id+'Data').innerHTML='<table><thead><tr><th>Metric</th><th>'+cap(from)+'</th><th>'+cap(to)+'</th><th>Change</th></tr></thead><tbody>'+body+'</tbody></table><p>'+note+'</p>';
  }
  const header='<h3>'+titles[key]+' · '+n+' rows</h3>';
  el('all'+key).innerHTML=header+'<table><thead><tr><th>Format</th><th>Time (ms)</th><th>Data (MiB)</th><th>RAM (MiB)</th></tr></thead><tbody>'+rows.map((r,i)=>'<tr><th>'+cap(r.layout)+'</th>'+metrics.map(([,field,scale,d])=>'<td>'+(r[field]/scale).toFixed(d)+(i?'<small>'+difference(rows[0][field],r[field])+'</small>':'')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
for(const [id,name,,,task] of tests){
  const box=el(id);
  box.className='report';
  box.innerHTML='<h3>'+task+'</h3><label class="scale">Test size <input type="range" min="0" max="3" step="1" id="'+id+'Range"><output id="'+id+'Count"></output></label><div id="'+id+'Data" aria-live="polite"></div>';
  el(id+'Range').oninput=e=>{level[name]=+e.target.value;refresh(name)};
}
for(const key of Object.keys(titles)){
  el('all').insertAdjacentHTML('beforeend','<div id="all'+key+'"></div>');
  refresh(key);
}
function button(id,text,fn){const b=document.createElement('button');b.onclick=fn;b.textContent=text;el(id).append(b);return b}
function select(id,i){Array.from(el(id).children).forEach((b,k)=>b.setAttribute('aria-pressed',i===k))}
el('skuResult').insertAdjacentHTML('afterbegin','<div id="layoutChoice"></div>');
['packed','dense'].forEach((layout,i)=>button('layoutChoice',cap(layout),()=>{
  skuLayout=layout;select('layoutChoice',i);refresh('catalogue');
}));
select('layoutChoice',0);
function choices(id,labels,action){
  labels.forEach((name,i)=>{
    const b=button(id,'',()=>action(i));
    b.innerHTML='<strong></strong><span>'+name+'</span>';
  });
}
function bars(id,items){
  const max=Math.max(1,...items.map(r=>r[1]));
  el(id).innerHTML=items.map(([name,n])=>'<div class="bar"><span>'+name+'</span><span class="track"><i style="width:'+100*n/max+'%"></i></span><span>'+fmt(n)+' B</span></div>').join('');
}
const links=['Offline','Weak','Good','No report'];
let signal=3;
// The local CSV is embedded for file:// previews. Keep the individual trials
// to compute medians and the sensitivity of the estimated crossover.
function quantile(values,p){
  const xs=values.slice().sort((a,b)=>a-b);
  const at=(xs.length-1)*p,i=Math.floor(at);
  return xs[i]+(xs[Math.ceil(at)]-xs[i])*(at-i);
}
function optionMetrics(id,key,n,left,right,selected){
  const samples=optionSamples.filter(s=>s[0]===key&&s[1]===n);
  const stats=[0,1].map(side=>{
    const rows=samples.filter(s=>s[2]===side);
    const get=(phase,index)=>rows.filter(s=>s[3]===phase).sort((a,b)=>a[4]-b[4]).map(s=>s[index]);
    const builds=get('build',5),runs=get('run',5);
    return {builds,runs,values:[builds,runs,get('build',6),get('run',6),get('run',7),get('run',8)].map(a=>quantile(a,0.5))};
  });
  const [a,b]=stats;
  const fields=[['Compile','ms',1,1],['Execution','ms',1,3],['Compiler RAM','MiB',1024,2],['Peak RAM','MiB',1024,2],['Storage','KiB',1024,2],['Executable','KiB',1024,2]];
  const label=(s,on)=>'<th'+(selected===on?' class="selected"':'')+'>'+s+'</th>';
  const rows=fields.map(([title,unit,scale,digits],i)=>{
    const x=a.values[i],y=b.values[i];
    return '<tr><th>'+title+' <small>'+unit+'</small></th><td>'+(x/scale).toFixed(digits)+'</td><td>'+(y/scale).toFixed(digits)+'</td><td>'+difference(x,y)+'</td></tr>';
  });
  el(id).innerHTML='<table class="opt"><thead><tr><th>Metric</th>'+label(left,false)+label(right,true)+'<th>Change</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  return stats;
}
function updatePathBench(){
  const suffix=el('benchmarkSuffix').value;
  const n=[100000,250000,500000][+el('pathCount').value];
  el('fileCount').value=fmt(n);
  el('pathCount').setAttribute('aria-valuetext',fmt(n)+' files');
  optionMetrics('pathMetrics',suffix.slice(1),n,'Standard Blood','Affixed');
}
function crossover(cost,saving){
  // First whole run for which the total time with a table is no greater.
  if(saving<=0)return Infinity;
  return Math.max(1,Math.ceil(cost/saving));
}
function payback(){
  const key=el('domain').value,n=[10400,104000,1040000][+el('batch').value];
  const runs=+el('repeats').value;
  el('batchCount').value=fmt(n);
  el('batch').setAttribute('aria-valuetext',fmt(n)+' reads');
  el('repeatCount').value=fmt(runs);
  const [a,b]=optionMetrics('preMetrics',key,n,'Direct','Table',el('table').checked);
  const extra=b.values[0]-a.values[0],saved=a.values[1]-b.values[1];
  const at=crossover(extra,saved);
  const totals=[a,b].map(x=>x.values[0]+runs*x.values[1]);
  const net=totals[0]-totals[1];
  const point=at===Infinity?'No sustained time saving':at===1?'The table saves time on the first run':'Break-even estimate · '+fmt(at)+' runs per build';
  el('estimate').innerHTML='<h3>'+point+'</h3><p>The table '+(extra>=0?'adds ':'saves ')+Math.abs(extra).toFixed(2)+' ms at compile time and '+(saved>=0?'saves ':'adds ')+Math.abs(saved).toFixed(3)+' ms per run.</p>'+
    '<div class="totals">'+totals.map((value,i)=>'<div><small>'+(i?'Table':'Direct')+' · build + '+fmt(runs)+(runs===1?' run':' runs')+'</small><strong>'+value.toFixed(2)+' ms</strong></div>').join('')+'</div>'+
    '<p class="'+(net>=0?'less':'more')+'">The table takes '+Math.abs(net).toFixed(2)+' ms '+(net>=0?'less':'more')+' for '+fmt(runs*n)+' reads.</p>';
  const costs=b.builds.map((x,i)=>x-a.builds[i]),savings=a.runs.map((x,i)=>x-b.runs[i]);
  const lo=crossover(quantile(costs,.25),quantile(savings,.75)),hi=crossover(quantile(costs,.75),quantile(savings,.25));
  el('spread').textContent=Number.isFinite(hi)?'Sensitivity range · '+fmt(lo)+' to '+fmt(hi)+' runs per build.':'Some trials show no sustained saving.';
}
el('benchmarkSuffix').onchange=el('pathCount').oninput=updatePathBench;
el('repeats').oninput=el('batch').oninput=el('domain').onchange=payback;
el('table').addEventListener('change',payback);
payback();

function sensor(i){
  signal=i;
  const on=el('niche').checked;
  select('signals',i);
  const codes=links.map((_,j)=>bin(!on&&j===3?4:j,on?2:3));
  Array.from(el('signals').children).forEach((b,j)=>b.firstChild.textContent=codes[j]);
  el('attribute').hidden=!on;
  el('signalOut').textContent=(i===3?'The report is missing.':'The sensor reported '+links[i]+'.')+' '+(on?'Refine stores '+codes[i]+' in two bits.':'Refine stores '+codes[i]+'. The first bit indicates a missing report.');
  const n=[800000,3200000,12800000][+el('readings').value];
  el('volume').value=fmt(n);
  el('readings').setAttribute('aria-valuetext',fmt(n)+' reports');
  optionMetrics('signalMetrics','signal',n,'Default','Niche',on);
  bars('signalBars',[['Default · 3 bits',8*Math.ceil(n*3/64)],['Niche · 2 bits',8*Math.ceil(n*2/64)]]);
  el('signalBars').children[on?1:0].classList.add('selected');
}
choices('signals',links,sensor);
el('niche').onchange=el('readings').oninput=()=>sensor(signal);
sensor(signal);
const states=['OPEN','PAID','VOID','Invalid'];
let current=1;
function lookup(i){
  current=i;
  select('codes',i);
  const enabled=el('table').checked,n=+el('reads').value;
  el('times').value=n===1?'once':fmt(n)+' times';
  el('tableCode').textContent=(enabled?'const LABELS: refine.DecodeTable<Label> =\n    refine.precompute_word<Label>()\n\nlet result = LABELS.get(':'let result = Label.from_raw(')+i+')';
  el('lookup').textContent=(enabled?'Look up entry '+i:'Decode '+bin(i,2))+' → '+(i===3?'rejected':states[i])+'. '+(enabled?'The table stores all four results.':'The decoder checks each request.');
  el('work').innerHTML='<table><thead><tr><th>Method</th><th>Build checks</th><th>Runtime work</th></tr></thead><tbody><tr class="'+(!enabled?'selected':'')+'"><th>Direct</th><td>0</td><td>'+fmt(n)+(n===1?' check':' checks')+'</td></tr><tr class="'+(enabled?'selected':'')+'"><th>Table</th><td>4</td><td>'+fmt(n)+(n===1?' lookup':' lookups')+'</td></tr></tbody></table>';
}
choices('codes',states,lookup);
Array.from(el('codes').children).forEach((b,i)=>b.firstChild.textContent=bin(i,2));
el('table').onchange=el('reads').oninput=()=>lookup(current);
lookup(current);
let previous='';
const textBytes=s=>new TextEncoder().encode(s).length;
function pool(){
  const suffix=el('suffix').value;
  if(['.png','.blood'].includes(suffix)){
    el('benchmarkSuffix').value=suffix;
    updatePathBench();
  }
  el('literal').textContent=JSON.stringify(suffix);
  const paths=el('paths').value.split('\n').filter(Boolean);
  const target=el('pool');
  target.replaceChildren();
  if(!suffix||!paths.length){
    target.textContent=!suffix?'Enter a shared suffix.':'Enter a path to compare storage.';
    return;
  }
  const bad=paths.findIndex(s=>!s.endsWith(suffix));
  if(bad!==-1){
    target.textContent='Path '+(bad+1)+' rejected. It must end in '+suffix+'.';
    return;
  }
  const n=paths.length, original=paths.reduce((sum,s)=>sum+textBytes(s),0);
  const variable=original-textBytes(suffix)*n,stored=variable+4*n;
  const preview=document.createElement('p');
  preview.append('First path · '+paths[0].slice(0,-suffix.length));
  const fixed=document.createElement('b');
  fixed.textContent=suffix;
  preview.append(fixed);
  target.append(preview);
  const chart=document.createElement('div');chart.id='pathBytes';target.append(chart);
  bars('pathBytes',[['UTF-8 text',original],['Affixed',stored]]);
  const note=document.createElement('p');
  note.textContent=variable+' variable bytes + '+4*n+' offset bytes = '+stored+' bytes. '+(stored===original?'Both use the same space.':'Affixed uses '+Math.abs(original-stored)+' bytes '+(stored<original?'less.':'more.'));
  target.append(note);
}
function suffixChanged(){
  const next=el('suffix').value;
  if(next){
    if(previous)el('paths').value=el('paths').value.split('\n').map(path=>path.endsWith(previous)?path.slice(0,-previous.length)+next:path).join('\n');
    previous=next;
  }
  pool();
}
function resetPaths(s){
  previous=el('suffix').value=s;
  el('paths').value=(s==='.png'?['logo','icons/cart','photos/cover']:['main','src/orders','tests/cart']).map(v=>v+s).join('\n');
  pool();
}
el('paths').oninput=pool;
el('suffix').oninput=suffixChanged;
el('png').onclick=()=>resetPaths('.png');
el('pathsReset').onclick=()=>resetPaths('.blood');
resetPaths('.blood');
