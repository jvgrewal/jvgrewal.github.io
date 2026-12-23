// A still panorama. The same ridges are sampled at the available character resolution.
(() => {
  const canvas = document.querySelector('.mountains');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const hash = (n) => {
    let h = Math.imul(n ^ 0x65ab7, 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = x => {
    const i = Math.floor(x), f = x-i;
    return (1-f)*hash(i) + f*hash(i+1) - .5;
  };
  const ranges = [
    [[0,.54],[.08,.77],[.12,.68],[.17,.79],[.24,.52],[.31,.73],[.35,.63],[.39,.68],[.47,.42],[.54,.65],[.58,.58],[.66,.82],[.7,.77],[.74,.6],[.8,.78],[.87,.46],[.95,.71],[1,.62]],
    [[0,.50],[.06,.40],[.14,.65],[.166,.61],[.225,.94],[.246,.83],[.265,.80],[.34,.45],[.375,.55],[.46,.28],[.52,.43],[.55,.37],[.61,.59],[.635,.56],[.68,.71],[.71,.65],[.766,.88],[.79,.82],[.84,.52],[.88,.59],[.95,.34],[1,.51]],
    [[0,.36],[.08,.22],[.15,.32],[.22,.17],[.295,.31],[.33,.24],[.4,.16],[.47,.24],[.54,.14],[.62,.27],[.69,.18],[.76,.26],[.83,.17],[.91,.33],[.94,.29],[1,.43]]
  ];
  function render() {
    const extra = parseFloat(getComputedStyle(canvas).getPropertyValue('--foothills')) || 0;
    const w = canvas.clientWidth, h = canvas.clientHeight - extra;
    if (!w || !h) return;
    const dpr=Math.min(devicePixelRatio, 2);
    canvas.width=Math.round(w*dpr); canvas.height=Math.round((h+extra)*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const size = w < 520 ? 7.5 : Math.min(11, Math.max(9, h / 30));
    ctx.font=size+'px Menlo, monospace';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle=getComputedStyle(canvas).color;
    const cols=Math.ceil(w/(size*.60)), rows=Math.ceil(h/(size*.91));
    const dx=w/cols, dy=h/rows;
    const ramp='  ..::-=~+*xX#%@';
    // Extend the ridges beyond the original frame on panoramic screens.
    // Keep the two main summits centered and the surrounding foothills lower.
    const span = Math.min(w, Math.max(1440, h * 5.5));
    const shape=ranges.map((points,k)=>Array.from({length:cols},(_,i)=>{
      const offset = ((i + .5) * dx - w / 2) / span;
      const edge = Math.max(0, Math.abs(offset) - .5);
      const x = .5 + Math.sign(offset) * (Math.min(.5, Math.abs(offset)) - .22 * Math.abs(Math.sin(edge * 8)));
      let j = 1;
      while (points[j][0]<x) j++;
      const [a,ha]=points[j-1], [b,hb]=points[j];
      const p = i + .5 + 111*k;
      return (ha+(hb-ha)*(x-a)/(b-a)) * (1 - Math.min(.26,edge*1.6)) + .087*noise(p/5)+.048*noise(p/2)+.036*noise(p);
    }));
    for(let i=0;i<cols;i++) for(let r=-Math.ceil(extra/dy);r<rows;r++){
      const y=(r+.5)/rows;
      const k=shape.findLastIndex(s=>s[i]>=y);
      if(k<0)continue;
      const crest=shape[k][i],depth=(crest-y)*rows;
      const t=hash(239*r+1973*i),u=hash(859*i+17*r);
      const tilt=noise(i/17+7*k)*.9+.35;
      const q=i+depth*tilt+noise(r/3+i/8)*2;
      const ridge=shape[k];
      const at=j=>ridge[Math.max(0,Math.min(cols-1,Math.round(j)))];
      const slope=(at(q+3)-at(q-3))*rows/5;
      const fold=noise(q/3+71*k)+noise(q/7+19*k)*.8;
      let shade=.39-.5*slope+.48*fold+.25*(t-.5);
      if(k===2) shade=.52+.34*fold+.2*u-.18*slope;
      shade=Math.min(.99,Math.max(0,shade));
      let char=ramp[Math.floor(shade*ramp.length)];
      if(depth<1) char=at(i+1)-at(i-1)>.035?'/':at(i-1)-at(i+1)>.035?'\\':u>.5?'^':'-';
      else if(shade<.42 && u>.65)char=slope>0?'/':'\\';
      const fade=Math.max(0,1-(depth+Math.min(r,0))/(rows*(k === 2 ? .46 : .67)));
      ctx.globalAlpha=[.32,.79,.6][k]*fade*(.75+.25*u);
      ctx.fillText(char, (i+.5)*dx,h-(r+.5)*dy);
    }
  }
  new ResizeObserver(render).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',render);
})();
