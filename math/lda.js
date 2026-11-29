const $ = id => document.getElementById(id);
const classCount = Number(document.currentScript.dataset.classes);
const svg = $('plot'), NS = 'http://www.w3.org/2000/svg';
const colors = ['#3279d6', '#e18436', '#9254bd'];
let seed = 42, samples;
function uniform() { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return (seed + .5) / 4294967296; }
function normalPair() { const r = Math.sqrt(-2 * Math.log(uniform())), t = 2 * Math.PI * uniform(); return [r * Math.cos(t), r * Math.sin(t)]; }
function resample() { samples = Array.from({length: classCount}, () => Array.from({length: Number($('count').value)}, normalPair)); }
function el(tag, attrs, parent = svg) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.appendChild(node); return node;
}
function render() {
  const inputs = [...document.querySelectorAll('input')];
  if (inputs.some(input => input.value === '' || !input.checkValidity())) return;
  if (!samples || samples[0].length !== Number($('count').value)) resample();
  const means = Array.from({length: classCount}, (_, i) => [Number($(`mean${i}x`).value), Number($(`mean${i}y`).value)]);
  const sx = Number($('sx').value), sy = Number($('sy').value), r = Number($('rho').value), q = Math.sqrt(1-r*r);
  const center = [0,1].map(i => means.reduce((sum,m) => sum+m[i],0)/classCount);
  const inverse = ([x,y]) => [(x/(sx*sx)-r*y/(sx*sy))/(1-r*r), (y/(sy*sy)-r*x/(sx*sy))/(1-r*r)];
  // Whiten with L^-1 for Sigma = L L^T, then diagonalize symmetric between-class covariance.
  const whitened = means.map(([x,y]) => [(x-center[0])/sx, ((y-center[1])/sy-r*(x-center[0])/sx)/q]);
  const a = whitened.reduce((sum,[x]) => sum+x*x,0)/classCount;
  const b = whitened.reduce((sum,[x,y]) => sum+x*y,0)/classCount;
  const d = whitened.reduce((sum,[,y]) => sum+y*y,0)/classCount;
  const gap = Math.hypot(a-d,2*b), theta = .5*Math.atan2(2*b,a-d);
  const eigenvalues = [(a+d+gap)/2, Math.max(0,(a+d-gap)/2)];
  const directions = [[Math.cos(theta),Math.sin(theta)],[-Math.sin(theta),Math.cos(theta)]].map(([x,y]) => [(x-r*y/q)/sx,y/(sy*q)]);
  const tolerance = 1e-9*Math.max(1,eigenvalues[0]);
  $('directions').replaceChildren();
  const active = classCount-1;
  for (let k=0;k<active;k++) {
    const item=document.createElement('div');
    const title=document.createElement('small'), value=document.createElement('strong');
    title.textContent=`LD${k+1} · λ = ${eigenvalues[k].toFixed(3)}`;
    value.textContent=eigenvalues[k]>tolerance ? `(${directions[k].map(v=>v.toFixed(3)).join(', ')})` : 'No separating direction (λ = 0)';
    item.append(title,value);$('directions').appendChild(item);
  }
  $('directionNote').textContent=eigenvalues[0]<=tolerance ? 'All centroids coincide: LDA has no separating direction.' : classCount===3 && eigenvalues[1]<=tolerance ? 'The centroids are collinear: only LD1 separates classes; LD2 has zero discriminant information.' : classCount===3 && gap<=tolerance ? 'Equal eigenvalues: the displayed LD axes are one valid choice; their orientation is not unique.' : 'Direction signs are arbitrary; reversing an LD axis leaves the separation unchanged.';
  $('rhoVal').textContent=r.toFixed(2);
  $('v1').textContent=(sx*sx).toFixed(2);$('v2').textContent=(sy*sy).toFixed(2);
  $('c1').textContent=$('c2').textContent=(r*sx*sy).toFixed(2);
  // Equal units on both axes, with room for moving centroids and changing spread.
  const extent=Math.max(4,...means.flatMap(([x,y])=>[Math.abs(x-center[0])+3*sx,Math.abs(y-center[1])+3*sy]));
  const scale=240/extent, px=x=>380+scale*(x-center[0]), py=y=>280-scale*(y-center[1]);
  const left=center[0]-extent*1.2,right=center[0]+extent*1.2,bottom=center[1]-extent,top=center[1]+extent;
  svg.replaceChildren();
  const defs=el('defs',{}), clip=el('clipPath',{id:'plotClip'},defs);
  el('rect',{x:px(left),y:py(top),width:(right-left)*scale,height:(top-bottom)*scale},clip);
  const g=el('g',{'clip-path':'url(#plotClip)'});
  const line=(x1,y1,x2,y2,attrs)=>el('line',{x1:px(x1),y1:py(y1),x2:px(x2),y2:py(y2),...attrs},g);
  const weights=means.map(inverse), biases=means.map(([x,y],k)=>-.5*(x*weights[k][0]+y*weights[k][1]));
  means.forEach((mean,k)=>{
    // For coincident classes, show the first class as the deterministic tie winner.
    if(means.some((m,j)=>j<k && m[0]===mean[0] && m[1]===mean[1]))return;
    let polygon=[[left,bottom],[right,bottom],[right,top],[left,top]];
    means.forEach((_,other)=>{
      if(other===k)return;
      const a=weights[k][0]-weights[other][0],b=weights[k][1]-weights[other][1],c=biases[k]-biases[other],clipped=[];
      polygon.forEach((p,n)=>{
        const next=polygon[(n+1)%polygon.length],fp=a*p[0]+b*p[1]+c,fq=a*next[0]+b*next[1]+c;
        if(fp>=0)clipped.push(p);
        if((fp>=0)!==(fq>=0)){const t=fp/(fp-fq);clipped.push([p[0]+t*(next[0]-p[0]),p[1]+t*(next[1]-p[1])]);}
      });polygon=clipped;
    });
    el('polygon',{points:polygon.map(([x,y])=>`${px(x)},${py(y)}`).join(' '),fill:colors[k],'fill-opacity':.1,stroke:'#888','stroke-width':1.5},g);
  });
  const step=Math.max(1,Math.ceil(extent/5));
  for(let x=Math.ceil(left/step)*step;x<=right;x+=step){line(x,bottom,x,top,{stroke:'#ddd'});el('text',{x:px(x),y:py(bottom)+20,'text-anchor':'middle','font-size':12}).textContent=x;}
  for(let y=Math.ceil(bottom/step)*step;y<=top;y+=step){line(left,y,right,y,{stroke:'#ddd'});el('text',{x:px(left)-8,y:py(y)+4,'text-anchor':'end','font-size':12}).textContent=y;}
  means.forEach(([mx,my],k)=>{
    for(const radius of [2,1]){
      const points=Array.from({length:65},(_,i)=>{const t=i*Math.PI/32,a=radius*Math.cos(t),b=radius*Math.sin(t);return `${px(mx+sx*a)},${py(my+sy*(r*a+q*b))}`;});
      el('polygon',{points:points.join(' '),fill:colors[k],'fill-opacity':.055,stroke:colors[k],'stroke-opacity':.55,'stroke-width':1.5},g);
    }
    for(const [a,b] of samples[k])el('circle',{cx:px(mx+sx*a),cy:py(my+sy*(r*a+q*b)),r:4,fill:colors[k],opacity:.65},g);
  });
  if(classCount===2){const [a,b]=means;line(a[0],a[1],b[0],b[1],{stroke:'#222','stroke-width':3,'stroke-dasharray':'8 6'});}
  for(let k=0;k<active;k++){
    if(eigenvalues[k]<=tolerance)continue;
    const norm=Math.hypot(...directions[k]),[ux,uy]=directions[k].map(v=>v/norm),[x,y]=center,color=['#159947','#c02c79'][k];
    line(x-extent*2*ux,y-extent*2*uy,x+extent*2*ux,y+extent*2*uy,{stroke:color,'stroke-width':3,'stroke-dasharray':k?'9 4':'none'});
    el('text',{x:px(x+extent*.75*ux)+8,y:py(y+extent*.75*uy)-8,fill:color,'font-size':18,'font-weight':'bold'},g).textContent=`LD${k+1}`;
  }
  means.forEach(([x,y],k)=>el('circle',{cx:px(x),cy:py(y),r:8,fill:colors[k],stroke:'white','stroke-width':2},g));
  el('text',{x:px(left)-15,y:py(top)-8,'font-size':18}).textContent='X₂';
  el('text',{x:px(right),y:py(bottom)+42,'text-anchor':'end','font-size':18}).textContent='X₁';
}
$('generation').addEventListener('input',render);
$('rho').addEventListener('input',render);
$('resample').addEventListener('click',()=>{if([...document.querySelectorAll('input')].every(input=>input.value!==''&&input.checkValidity())){resample();render();}});
$('reset').addEventListener('click',()=>{document.querySelectorAll('input').forEach(input=>{input.value=input.defaultValue;});seed=42;resample();render();});
render();
