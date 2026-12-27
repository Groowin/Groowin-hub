// Дизайн «миы»: код режиміндегі бағдарламалардың ортақ стилі мен сурет салу құралдары.
// Модель тек класс пен K.* функцияларын қолданады, сондықтан қай ЖИ жазса да түсі, қарпі, батырмасы, графигі бір деңгейде шығады.
// Дайын HTML-ге <head>-тің ішіне бір жолға кіргізіледі: файл өз бетімен толық, қате жолдарының нөмірі ауыспайды.
// Модельге қайта жібергенде (өзгерту, түзету) алынып тасталады: strip().

const CSS = `
:root{--bg:#EAF1F7;--surface:#fff;--ink:#16233A;--muted:#51607A;--line:#CBD8E6;--a:#D2431B;--b:#1B64C4;--c:#1B7F53;--d:#A06C08;--on:#fff;--stage:linear-gradient(#CBE2F6,#F2F8FC);--r:18px;color-scheme:light}
[data-k=chalk]{--bg:#1F3A33;--surface:#27473F;--ink:#F3F5EC;--muted:#B4CABF;--line:#40645A;--a:#FFD166;--b:#8FD3FF;--c:#FF9DB2;--d:#B6E388;--on:#1F2A1E;--stage:linear-gradient(#1A322C,#203D35);color-scheme:dark}
[data-k=space]{--bg:#0D1026;--surface:#171B38;--ink:#EEF0FF;--muted:#A9AFD6;--line:#2E3566;--a:#FFB454;--b:#7DB7FF;--c:#C79BFF;--d:#6FE3C1;--on:#241400;--stage:radial-gradient(120% 90% at 70% 10%,#2A2F6B,#080A1C 70%);color-scheme:dark}
[data-k=heat]{--bg:#FFF1E4;--ink:#3A1714;--muted:#7A524B;--line:#F0D2BD;--a:#C92A1A;--b:#B85F00;--c:#7A3FB0;--d:#0C7482;--stage:linear-gradient(#FFD9B8,#FFF6EC)}
[data-k=wave]{--bg:#E1F3F3;--ink:#0B3140;--muted:#436874;--line:#BBDCDE;--a:#08707F;--b:#C93672;--c:#3557C9;--d:#A06400;--stage:linear-gradient(#B9E5E8,#F0FBFB)}
[data-k=leaf]{--bg:#EBF4E3;--ink:#1D3322;--muted:#506A54;--line:#CCDFC0;--a:#2A7530;--b:#BC4617;--c:#7446B4;--d:#8F6400;--stage:linear-gradient(#D5EBC5,#F8FCF3)}
[data-k=play]{--bg:#F1EAFF;--ink:#24124F;--muted:#625384;--line:#D8CAF6;--a:#6330E0;--b:#D92E63;--c:#007F60;--d:#9A6200;--stage:linear-gradient(#C6B2FF,#F6F0FF)}
[data-k=mono]{--bg:#F4F4F2;--ink:#17181A;--muted:#5D6166;--line:#DCDCD8;--a:#17181A;--b:#2A62CC;--c:#23774A;--d:#B53D0B;--stage:#E9E9E5}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;min-height:100dvh;background:var(--bg);color:var(--ink);font:400 16px/1.5 Onest,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-tap-highlight-color:transparent;overflow-wrap:break-word}
h1,h2,h3{font-family:Geologica,Onest,system-ui,sans-serif;font-weight:650;line-height:1.18;letter-spacing:-.012em;text-wrap:balance;margin:0}
h1{font-size:clamp(1.3rem,1.05rem + 1.3vw,1.95rem)}h2{font-size:1.1rem}h3{font-size:1rem}p{margin:0;max-width:68ch}
canvas{display:block;max-width:100%}
.k-app{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;max-width:1320px;margin:0 auto;padding:14px}
.k-head{display:grid;gap:4px}.k-head p{color:var(--muted)}
.k-stage{position:relative;height:clamp(230px,44vh,460px);border-radius:var(--r);overflow:hidden;background:var(--stage)}
.k-stage>canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
.k-hud{position:absolute;left:12px;top:10px;right:12px;display:flex;flex-wrap:wrap;gap:4px 16px;pointer-events:none;font-weight:600;font-variant-numeric:tabular-nums}
.k-side{display:grid;gap:14px;align-content:start;min-width:0}
.k-panel{display:grid;gap:14px;min-width:0;padding:16px;border-radius:var(--r);background:var(--surface)}
.k-bar{display:flex;flex-wrap:wrap;gap:10px}
.k-btn{flex:1 1 auto;min-height:48px;padding:0 20px;border:0;border-radius:14px;background:var(--a);color:var(--on);font:600 1rem/1.2 Onest,system-ui,sans-serif;cursor:pointer;touch-action:manipulation;transition:transform .12s,filter .15s}
.k-btn:hover{filter:brightness(1.08)}.k-btn:active{transform:scale(.97)}.k-btn:disabled{opacity:.45;cursor:default}
.k-btn.alt{flex:0 1 auto;background:color-mix(in srgb,var(--ink) 9%,transparent);color:var(--ink)}
:focus-visible{outline:3px solid var(--b);outline-offset:2px}
.k-range{display:block;font-weight:500}.k-range sub,.k-range sup{font-size:.7em;line-height:0}
.k-range output{float:right;margin-left:12px;font-weight:650;font-variant-numeric:tabular-nums;color:var(--a)}
.k-range input{display:block;clear:both}
input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:36px;margin:0;background:none;cursor:pointer;touch-action:pan-y}
input[type=range]::-webkit-slider-runnable-track{height:8px;border-radius:8px;background:linear-gradient(90deg,var(--a) var(--p,50%),var(--line) var(--p,50%))}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:26px;height:26px;margin-top:-9px;border-radius:50%;background:var(--surface);border:4px solid var(--a);box-shadow:0 2px 6px rgba(0,0,0,.18)}
input[type=range]::-moz-range-track{height:8px;border-radius:8px;background:var(--line)}input[type=range]::-moz-range-progress{height:8px;border-radius:8px;background:var(--a)}
input[type=range]::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:var(--surface);border:4px solid var(--a)}
input:not([type]),input[type=text],input[type=number],select,textarea{width:100%;min-height:48px;padding:10px 14px;border:1.5px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);font:inherit}
.k-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:12px;margin:0}
.k-stats dt{color:var(--muted);font-size:.875rem;line-height:1.3}.k-stats dd{margin:2px 0 0;font:650 1.3rem/1.2 Geologica,Onest,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.k-graph{width:100%;height:190px}
.k-formula{font:600 1.15rem/1.4 Geologica,Onest,system-ui,sans-serif}.k-formula sub,.k-formula sup{font-size:.7em;line-height:0}
.k-note{color:var(--muted);font-size:.95rem}
.k-seg{display:flex;gap:4px;padding:4px;border-radius:14px;background:color-mix(in srgb,var(--ink) 8%,transparent)}
.k-seg button{flex:1;min-height:44px;padding:0 10px;border:0;border-radius:11px;background:none;color:var(--ink);font:500 .95rem/1.2 Onest,system-ui,sans-serif;cursor:pointer}
.k-seg button[aria-pressed=true]{background:var(--surface);font-weight:650;box-shadow:0 1px 4px rgba(0,0,0,.14)}
.k-over{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;padding:20px;text-align:center;background:color-mix(in srgb,var(--bg) 82%,transparent)}
.k-over[hidden]{display:none}.k-over .k-btn{flex:none;min-width:180px}
@media(min-width:860px){.k-app{grid-template-columns:minmax(0,1fr) minmax(300px,380px);grid-template-rows:auto minmax(0,1fr);gap:20px;padding:22px;min-height:100vh}.k-head{grid-column:1/-1}.k-stage{height:auto;min-height:440px;max-height:78vh}}
@media(prefers-reduced-motion:reduce){.k-btn{transition:none}}
`;

// Ескі WebView-лерде де жүретін қарапайым JS
const JS = `
(function(){var K=window.K={},D=document,C={};
function el(x){return typeof x==='string'?(D.getElementById(x)||D.querySelector(x)):x}
K.color=function(n){return C[n]||(C[n]=getComputedStyle(D.documentElement).getPropertyValue('--'+n).trim()||n)};
K.alpha=function(n,a){var h=K.color(n);if(h[0]!=='#')return h;h=h.slice(1);if(h.length===3)h=h.replace(/./g,'$&$&');var v=parseInt(h,16);return 'rgba('+(v>>16)+','+(v>>8&255)+','+(v&255)+','+a+')'};
K.num=function(v,d){if(typeof v!=='number'||!isFinite(v))return '–';if(d==null)d=Math.abs(v)>=100?0:1;if(Math.abs(v)<.5*Math.pow(10,-d))v=0;return v.toFixed(d).replace('-','−').replace('.',',')};
K.stage=function(cv,draw){var id=cv;cv=el(cv);if(!cv||!cv.getContext)throw new Error('K.stage/K.graph: no canvas with id "'+id+'"');var c=cv.getContext('2d'),r=1,q=0,s={ctx:c,canvas:cv,w:300,h:200};
function fit(){var b=cv.getBoundingClientRect();if(b.width<2||b.height<2)return;r=Math.min(2,window.devicePixelRatio||1);s.w=b.width;s.h=b.height;var W=Math.round(b.width*r),H=Math.round(b.height*r);if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}}
s.draw=function(){c.setTransform(r,0,0,r,0,0);c.clearRect(0,0,s.w,s.h);c.lineCap=c.lineJoin='round';draw(c,s.w,s.h)};
s.redraw=function(){if(!q)q=requestAnimationFrame(function(){q=0;fit();s.draw()})};
fit();s.redraw();if(window.ResizeObserver)new ResizeObserver(s.redraw).observe(cv);else addEventListener('resize',s.redraw);return s};
K.loop=function(step){var o={on:false},id=0,last=0;function f(t){if(!o.on)return;var dt=last?Math.min(.04,(t-last)/1000):0;last=t;step(dt);if(o.on)id=requestAnimationFrame(f)}
o.start=function(){if(o.on)return;o.on=true;last=0;id=requestAnimationFrame(f)};o.stop=function(){o.on=false;cancelAnimationFrame(id)};o.toggle=function(){o.on?o.stop():o.start();return o.on};return o};
K.text=function(c,t,x,y,o){o=o||{};c.save();c.font=(o.weight||600)+' '+(o.size||14)+'px Onest,system-ui,sans-serif';c.textAlign=o.align||'center';c.textBaseline=o.base||'middle';var W=c.canvas.width/(c.getTransform?c.getTransform().a||1:1),m=c.measureText(t).width,L=x-(c.textAlign==='center'?m/2:c.textAlign==='right'?m:0);if(m<W-8)x+=Math.max(4,Math.min(W-4-m,L))-L;if(o.halo){c.lineWidth=4;c.lineJoin='round';c.strokeStyle=K.color(o.halo);c.strokeText(t,x,y)}c.fillStyle=K.color(o.color||'ink');c.fillText(t,x,y);c.restore()};
K.arrow=function(c,x1,y1,x2,y2,col,label,o){var dx=x2-x1,dy=y2-y1,l=Math.hypot(dx,dy);if(l<3)return;var ux=dx/l,uy=dy/l,w=(o&&o.width)||4,h=Math.min(l,w*3.4);c.save();c.strokeStyle=c.fillStyle=K.color(col||'a');c.lineWidth=w;c.lineCap='round';c.beginPath();c.moveTo(x1,y1);c.lineTo(x2-ux*h*.8,y2-uy*h*.8);c.stroke();c.beginPath();c.moveTo(x2,y2);c.lineTo(x2-ux*h-uy*h*.55,y2-uy*h+ux*h*.55);c.lineTo(x2-ux*h+uy*h*.55,y2-uy*h-ux*h*.55);c.closePath();c.fill();c.restore();
if(label){var up=Math.abs(ux)>.5;K.text(c,label,up?(x1+x2)/2:x2+12,up?Math.min(y1,y2)-14:(y1+y2)/2,{color:col||'a',align:up?'center':'left',size:15})}};
K.shadow=function(c,x,y,w){c.save();c.translate(x,y);c.scale(1,.22);var g=c.createRadialGradient(0,0,0,0,0,w);g.addColorStop(0,'rgba(0,0,0,.3)');g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.beginPath();c.arc(0,0,w,0,7);c.fill();c.restore()};
K.ball=function(c,x,y,r,col){c.save();c.fillStyle=K.color(col||'a');c.beginPath();c.arc(x,y,r,0,7);c.fill();var g=c.createRadialGradient(x-r*.35,y-r*.4,r*.05,x,y,r);g.addColorStop(0,'rgba(255,255,255,.7)');g.addColorStop(.35,'rgba(255,255,255,.12)');g.addColorStop(1,'rgba(0,0,0,.28)');c.fillStyle=g;c.fill();c.restore()};
K.box=function(c,x,y,w,h,r,col){r=Math.min(r||0,Math.abs(w)/2,Math.abs(h)/2);c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();if(col){c.fillStyle=K.color(col);c.fill()}};
K.car=function(c,x,y,s,col,dist){var r=s*.13;c.save();c.translate(x,y);K.shadow(c,0,0,s*.62);c.fillStyle=K.color(col||'a');K.box(c,-s*.5,-s*.34,s,s*.23,s*.08);c.fill();c.beginPath();c.moveTo(-s*.3,-s*.32);c.quadraticCurveTo(-s*.22,-s*.54,-s*.1,-s*.54);c.lineTo(s*.1,-s*.54);c.quadraticCurveTo(s*.2,-s*.54,s*.32,-s*.32);c.closePath();c.fill();c.fillStyle='rgba(255,255,255,.72)';c.beginPath();c.moveTo(-s*.23,-s*.34);c.lineTo(-s*.13,-s*.49);c.lineTo(-.01*s,-s*.49);c.lineTo(-.01*s,-s*.34);c.closePath();c.moveTo(s*.03,-s*.34);c.lineTo(s*.03,-s*.49);c.lineTo(s*.1,-s*.49);c.lineTo(s*.23,-s*.34);c.closePath();c.fill();
[-.28,.28].forEach(function(k){c.save();c.translate(k*s,-r);c.rotate((dist||0)/r);c.fillStyle='#1b1d22';c.beginPath();c.arc(0,0,r,0,7);c.fill();c.fillStyle='#d5d9df';c.beginPath();c.arc(0,0,r*.5,0,7);c.fill();c.strokeStyle='#1b1d22';c.lineWidth=Math.max(1,r*.14);c.beginPath();c.moveTo(-r*.5,0);c.lineTo(r*.5,0);c.moveTo(0,-r*.5);c.lineTo(0,r*.5);c.stroke();c.restore()});c.restore()};
K.ground=function(c,w,h,y,col){c.save();c.fillStyle=K.alpha(col||'ink',.12);c.fillRect(0,y,w,h-y);c.strokeStyle=K.alpha(col||'ink',.55);c.lineWidth=2;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();c.restore()};
function sun(c,x,y,r){var g=c.createRadialGradient(x,y,r*.8,x,y,r*2.4);g.addColorStop(0,'rgba(255,205,80,.5)');g.addColorStop(1,'rgba(255,205,80,0)');c.fillStyle=g;c.beginPath();c.arc(x,y,r*2.4,0,7);c.fill();c.fillStyle='#FFC63F';c.beginPath();c.arc(x,y,r,0,7);c.fill()}
function hill(c,w,h,y,amp,len,off,col,a){c.fillStyle=K.alpha(col,a);c.beginPath();c.moveTo(0,h);for(var x=0;x<=w+8;x+=8){var u=(x+off)/len;c.lineTo(x,y-amp*(.55+.3*Math.sin(u)+.15*Math.sin(u*2.3+1)))}c.lineTo(w,h);c.closePath();c.fill()}
function tree(c,x,y,s){c.fillStyle='#7A5A41';c.fillRect(x-s*.05,y-s*.4,s*.1,s*.4);c.fillStyle='#2F8F5B';[[0,-.72,.3],[-.2,-.52,.24],[.2,-.52,.24]].forEach(function(q){c.beginPath();c.arc(x+q[0]*s,y+q[1]*s,q[2]*s,0,7);c.fill()})}
K.scene=function(c,w,h,gy,kind,shift){shift=shift||0;var u=Math.min(w,h),i,x,g;c.save();
if(kind==='space'){for(i=0;i<90;i++){var r=Math.abs(Math.sin(i*12.9898)*43758.5453)%1,q=Math.abs(Math.sin(i*78.233)*24634.6345)%1;x=((r*w-shift*(.02+.05*q))%w+w)%w;c.fillStyle=K.alpha('ink',.25+.6*q);c.beginPath();c.arc(x,(q*7919%1)*h,.6+q*1.1,0,7);c.fill()}c.restore();return h-30}
if(kind==='lab'){c.fillStyle=K.alpha('ink',.05);c.fillRect(0,0,w,gy);c.strokeStyle=K.alpha('ink',.07);c.lineWidth=1;for(x=u*.12;x<w;x+=u*.24){c.beginPath();c.moveTo(x,0);c.lineTo(x,gy);c.stroke()}for(i=gy-u*.24;i>0;i-=u*.24){c.beginPath();c.moveTo(0,i);c.lineTo(w,i);c.stroke()}
g=c.createLinearGradient(0,gy,0,h);g.addColorStop(0,'#DDB382');g.addColorStop(.12,'#CF9F69');g.addColorStop(1,'#B07F4C');c.fillStyle=g;c.fillRect(0,gy,w,h-gy);c.fillStyle='rgba(255,255,255,.35)';c.fillRect(0,gy,w,3);c.restore();return gy+12}
if(kind==='water'){sun(c,w*.8,h*.17,u*.065);for(i=0;i<3;i++){g=c.createLinearGradient(0,gy,0,h);g.addColorStop(0,K.alpha('a',.28));g.addColorStop(1,K.alpha('a',.6));c.fillStyle=g;c.beginPath();c.moveTo(0,h);for(x=0;x<=w+6;x+=6)c.lineTo(x,gy+i*(h-gy)*.22+Math.sin((x+shift*(1+i*.4))/(u*.11)+i*2)*u*.012);c.lineTo(w,h);c.closePath();c.fill()}c.restore();return h-34}
sun(c,w*.82,Math.min(gy*.3,h*.2),u*.07);c.fillStyle=K.alpha('surface',.85);[[.2,.2,1],[.55,.12,.75]].forEach(function(q){var X=((q[0]*w*1.2-shift*.05)%(w*1.2)+w*1.2)%(w*1.2)-w*.1,Y=q[1]*gy+u*.04,R=u*.05*q[2];c.beginPath();c.arc(X,Y,R,0,7);c.arc(X+R*1.2,Y-R*.5,R*1.25,0,7);c.arc(X+R*2.5,Y,R,0,7);c.rect(X,Y,R*2.5,R);c.fill()});
hill(c,w,gy,gy,u*.42,u*.55,shift*.12,'#5B93CF',.32);hill(c,w,gy,gy,u*.24,u*.36,shift*.3+90,'#4FA673',.45);
var gap=u*.62,n=Math.ceil(w/gap)+2,o=(shift*.6)%gap;for(i=-1;i<n;i++){var v=Math.abs(Math.sin((i+Math.floor(shift*.6/gap))*3.7));tree(c,i*gap-o+gap*.3+v*gap*.3,gy,u*(.16+.08*v))}
c.fillStyle=K.color('surface');c.fillRect(0,gy,w,h-gy);c.fillStyle='rgba(98,178,104,.42)';c.fillRect(0,gy,w,h-gy);
if(kind==='road'){var R=Math.max(16,Math.min(26,(h-gy)*.35));c.fillStyle='#454B57';c.fillRect(0,gy-4,w,R+4);c.fillStyle='rgba(255,255,255,.85)';for(x=-((shift%56)+56)%56;x<w;x+=56)c.fillRect(x,gy+R*.5-1.5,30,3);c.restore();return gy+R+6}
c.restore();return gy+8};
K.marks=function(c,xs,y,col){c.save();xs.forEach(function(x){c.fillStyle=K.color(col||'b');c.strokeStyle=K.color('surface');c.lineWidth=2;c.beginPath();c.arc(x,y,5,0,7);c.fill();c.stroke()});c.restore()};
function nice(d){var p=Math.pow(10,Math.floor(Math.log(d)/Math.LN10)),m=d/p;return (m<=1?1:m<=2?2:m<=5?5:10)*p}
K.ruler=function(c,o){var span=o.max-o.min,px=o.x1-o.x0,st=o.step||nice(span/Math.max(2,Math.floor(px/64)));c.save();c.strokeStyle=K.color('ink');c.lineWidth=1.5;for(var v=Math.ceil(o.min/st)*st;v<=o.max+1e-9;v+=st){var x=o.x0+(v-o.min)/span*px;c.beginPath();c.moveTo(x,o.y);c.lineTo(x,o.y+8);c.stroke();var L=v+st>o.max+1e-9&&o.unit;K.text(c,K.num(v,st<1?1:0)+(L?' '+o.unit:''),L?Math.min(x+12,o.x1+16):x,o.y+20,{size:13,weight:650,color:'ink',halo:'surface',align:L&&x+12>o.x1?'right':'center'})}c.restore()};
K.graph=function(cv,o){o.series=o.series||[];var s=K.stage(cv,function(c,w,h){var L=46,R=12,T=22,B=28,X0=o.x0==null?0:o.x0,X1=X0+1,Y0=o.y0==null?0:o.y0,Y1=o.y1==null?Y0+1:o.y1;if(o.x1!=null)X1=o.x1;
o.series.forEach(function(q){(q.pts||[]).forEach(function(p){if(!isFinite(p[0])||!isFinite(p[1]))return;X1=Math.max(X1,p[0]);Y0=Math.min(Y0,p[1]);Y1=Math.max(Y1,p[1])})});
var sx=nice((X1-X0)/Math.max(2,Math.floor((w-L-R)/62))),sy=nice((Y1-Y0)/Math.max(2,Math.floor((h-T-B)/34)));Y1=Math.ceil(Y1/sy-1e-9)*sy;Y0=Math.floor(Y0/sy+1e-9)*sy;
function px(x){return L+(x-X0)/(X1-X0)*(w-L-R)}function py(y){return h-B-(y-Y0)/(Y1-Y0)*(h-T-B)}
c.lineWidth=1;c.strokeStyle=K.color('line');for(var y=Y0;y<=Y1+1e-9;y+=sy){c.beginPath();c.moveTo(L,py(y));c.lineTo(w-R,py(y));c.stroke();K.text(c,K.num(y,sy<1?(sy<.1?2:1):0),L-8,py(y),{size:12,weight:500,color:'muted',align:'right'})}
for(var x=Math.ceil(X0/sx)*sx;x<=X1+1e-9;x+=sx)K.text(c,K.num(x,sx<1?(sx<.1?2:1):0),px(x),h-B+13,{size:12,weight:500,color:'muted'});
c.strokeStyle=K.color('muted');c.lineWidth=1.5;c.beginPath();c.moveTo(L,T-6);c.lineTo(L,h-B);c.moveTo(L,py(Math.max(Y0,Math.min(0,Y1))));c.lineTo(w-R,py(Math.max(Y0,Math.min(0,Y1))));c.stroke();
K.text(c,o.y||'',4,9,{size:12,color:'ink',align:'left'});K.text(c,o.x||'',w-R,h-B-10,{size:12,color:'ink',align:'right',halo:'surface'});
o.series.forEach(function(q,i){var P=q.pts||[],col=q.color||'abcd'[i%4],e=P[P.length-1],k=Math.max(1,Math.floor(P.length/600));if(!e)return;c.strokeStyle=K.color(col);c.lineWidth=3;c.beginPath();for(var j=0;j<P.length;j+=k)c[j?'lineTo':'moveTo'](px(P[j][0]),py(P[j][1]));c.lineTo(px(e[0]),py(e[1]));c.stroke();c.fillStyle=K.color(col);c.beginPath();c.arc(px(e[0]),py(e[1]),5,0,7);c.fill()});
var nx=w-R;o.series.slice().reverse().forEach(function(q,i){if(!q.name)return;var col=q.color||'abcd'[(o.series.length-1-i)%4];K.text(c,q.name,nx,9,{size:12,color:col,align:'right'});c.font='600 12px Onest,system-ui,sans-serif';nx-=c.measureText(q.name).width+14})});o.draw=s.redraw;return o};
K.planets=[['Меркурий',.387,.2408,2440,'#B5B0A8'],['Шолпан',.723,.6152,6052,'#E8C27A'],['Жер',1,1,6371,'#5B8DEF'],['Марс',1.524,1.881,3390,'#D9653B'],['Юпитер',5.203,11.86,69911,'#D9A877'],['Сатурн',9.537,29.45,58232,'#E6CB8A'],['Уран',19.19,84.02,25362,'#8ADBE6'],['Нептун',30.07,164.8,24622,'#5B78F0']].map(function(p){return {name:p[0],a:p[1],T:p[2],km:p[3],color:p[4]}});
K.orbit=function(a,r0,r1){return r0+(r1-r0)*(Math.pow(a/30.07,.4)-.176)/.824};
K.burst=function(){var L=[];return {add:function(x,y,col,n){for(var i=0;i<(n||18);i++){var a=Math.random()*6.283,v=60+Math.random()*200;L.push({x:x,y:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-60,t:0,r:2+Math.random()*4,col:col||'a'})}},step:function(dt){L=L.filter(function(p){p.t+=dt;p.vy+=500*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;return p.t<.9})},draw:function(c){L.forEach(function(p){c.globalAlpha=1-p.t/.9;c.fillStyle=K.color(p.col);c.beginPath();c.arc(p.x,p.y,p.r,0,7);c.fill()});c.globalAlpha=1}}};
var A=null;K.sound=function(f,d,type){try{A=A||new (window.AudioContext||window.webkitAudioContext)();if(A.state==='suspended')A.resume();var o=A.createOscillator(),g=A.createGain(),t=A.currentTime;o.type=type||'sine';o.frequency.value=f||440;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.0001,t+(d||.15));o.connect(g);g.connect(A.destination);o.start(t);o.stop(t+(d||.15))}catch(e){}};
function rng(i){var a=+i.min||0,b=i.max===''?100:+i.max;i.style.setProperty('--p',(b>a?(i.value-a)/(b-a)*100:0)+'%');var l=i.closest&&i.closest('.k-range'),o=l&&l.querySelector('output');if(o&&!o.hasAttribute('data-own')){var st=String(i.step||'1'),d=st.indexOf('.')<0?0:st.split('.')[1].length;o.textContent=K.num(+i.value,d)+(i.dataset.unit?' '+i.dataset.unit:'')}}
K.ranges=function(){[].forEach.call(D.querySelectorAll('input[type=range]'),rng)};
D.addEventListener('input',function(e){if(e.target.type==='range')rng(e.target)},true);D.addEventListener('DOMContentLoaded',K.ranges);
if(D.fonts&&D.fonts.ready)D.fonts.ready.then(function(){dispatchEvent(new Event('resize'))})})();
`;

const line = (s: string) => s.replace(/\n\s*/g, "").trim();
export const HEAD = `<style data-kit>${line(CSS)}</style><script data-kit>${line(JS)}</script>`;
const RX = /<style data-kit>[\s\S]*?<\/style><script data-kit>[\s\S]*?<\/script>/g;
export const strip = (code: string) => code.replace(RX, "");
/** Бағдарлама жинақты қолданса ғана қосылады. Жол нөмірлері ауыспайды: бәрі <head>-пен бір жолда */
export function dress(code: string): string {
  const c = strip(code);
  if (!/class\s*=\s*["'][^"']*\bk-[a-z]|\bK\.[a-z]+\s*\(|data-k=/.test(c)) return c;
  const m = /<head[^>]*>/i.exec(c) || /<html[^>]*>/i.exec(c) || /<!doctype[^>]*>/i.exec(c);
  const at = m ? m.index + m[0].length : 0;
  return c.slice(0, at) + HEAD + c.slice(at);
}

export const GUIDE = `DESIGN KIT. A stylesheet and a small library named K are already in the page. Use them for every program: do not redefine, copy or import them. Write only the extra CSS you need, with the kit variables.

Palette: set it on the root, <html lang="kk" data-k="...">. Choose by topic, do not always take the same one:
sky = clear day, motion and mechanics · chalk = green blackboard, maths and proofs · space = night, gravity, stars, optics, atoms · heat = thermodynamics, electricity, fire · wave = oscillation, sound, water, fluids · leaf = biology, ecology, geography · play = games and quizzes · mono = tools, timers, calculators, tables.
CSS variables: --bg --surface --ink --muted --line, accents --a (main) --b --c --d, --stage. Never hard-code greys or blues. One meaning = one colour in the scene, the graph, the numbers and the formula (for example velocity is always b).

Layout classes: .k-app (page grid: scene left, controls right on desktop, stacked on phones) > .k-head (h1 + one short p) + .k-stage (holds the main canvas, already sized; .k-hud inside for live text; .k-over inside for start / game over) + .k-side > .k-panel. Inside a panel: .k-bar with .k-btn and .k-btn.alt; .k-range; dl.k-stats (div > dt + dd); canvas.k-graph; p.k-formula; p.k-note; .k-seg (buttons with aria-pressed). Never put a panel inside a panel.
Slider: <label class="k-range">Жылдамдық<output></output><input type="range" id="v" min="1" max="20" step="1" value="5" data-unit="м/с"></label>. The kit prints the value and unit in <output>. After changing a value from JS call K.ranges().

Library:
K.scene(c, w, h, groundY, 'road' | 'field' | 'lab' | 'space' | 'water', shiftPx) paints a complete layered background (sun, clouds, hills, trees, asphalt / lab wall and table / stars / waves) and returns the y for K.ruler. Make it the FIRST call in the draw function of every real-world scene. Never cover it with a full-size fillRect. Pass shiftPx to scroll it when the camera follows the object, 0 when the object crosses a fixed view.
K.stage(id, (c, w, h) => {...}) sharp responsive 2D canvas, clears itself, returns {w, h, draw(), redraw()}. Draw everything from the state, positions as fractions of w and h.
K.loop(dt => {...}) returns {on, start(), stop(), toggle()}, dt is in seconds and already clamped.
K.color('a'), K.alpha('a', 0.3), K.num(value, digits)
K.text(c, text, x, y, {size, color, align, halo:'bg'}), K.arrow(c, x1, y1, x2, y2, 'b', 'v'), K.ball(c, x, y, r, 'a'), K.box(c, x, y, w, h, radius, 'c'), K.car(c, centreX, groundY, length, 'a', travelledPixels) (has its own shadow; length 26-32% of w on phones, at least 100), K.shadow(c, x, groundY, width), K.marks(c, [x1, x2], y, 'b') dots at equal time intervals, K.ruler(c, {x0, x1, y, min, max, unit:'м'})
g = K.graph(id, {x:'t, с', y:'x, м', x1:10, y1:50, series:[{name:'x(t)', color:'a', pts:[[0,0]]}]}); push points into g.series[0].pts, then g.draw()
fx = K.burst(); fx.add(x, y, 'a'), fx.step(dt), fx.draw(c): short particle burst for a hit or a win (x, y are scene canvas pixels, not page coordinates). K.sound(440, 0.15): short tone.
K.planets: the 8 real planets [{ name, a (AU), T (years), km (radius), color }]. K.orbit(p.a, rMin, rMax): orbit radius in px on a compressed scale that fits all planets, K.orbit is for drawing only. For anything about the Solar System always use these and never type your own distances or periods: angle = 2 * Math.PI * years / p.T, label K.num(p.a, 2) + ' а.б.', and one line on the page that the picture is not to scale. Rings from rMin = 34 to rMax = Math.min(w, h) / 2 - 14; start each planet at a different angle; at phone width write only names (size 11) beside the planets.
Never call K.stage on a canvas that THREE renders to; for 3D put the renderer canvas inside .k-stage and read colours with K.color.
All colour arguments take a kit name (a, b, c, d, ink, muted, line, surface) or any CSS colour.

ART DIRECTION. The result must look like a finished product from a good studio, not a school exercise.
- The scene is the hero: a real, recognisable setting for this topic (road with distance marks and a horizon, a lab bench, a night sky, water with depth), at least three depth layers (background, subject, foreground or shadow), the subject large: 12-25% of the scene width. Never a lone circle on an empty field.
- Motion is alive: wheels turn, springs stretch, trails fade, a landing squashes slightly. Ease interface changes, keep physical motion physically exact.
- Teach at a glance: label the vectors, show live numbers with units, mark equal time intervals, draw the graph in step with the scene. The first frame, before pressing start, must already look complete and explain itself.
- One accent leads, the others only carry meaning. Empty space is good. No emoji, no neon glow, no glass panels, no gradient text, no ALL CAPS labels.
- Short, natural Kazakh for every label. Decimal comma (use K.num).

MOTION SCENE pattern (car on a road, fixed view):
const gy = h * 0.72, S = Math.max(100, Math.min(w * 0.28, h * 0.5)), x0 = S * 0.6, x1 = w - S * 0.6, X = m => x0 + m / max * (x1 - x0);
const ry = K.scene(c, w, h, gy, 'road'); K.ruler(c, {x0, x1, y: ry, min: 0, max, unit: 'м'});
K.marks(c, marks.map(X), gy - S * 0.95, 'b'); K.car(c, X(x), gy, S, 'a', X(x)); K.arrow(c, X(x), gy - S * 0.68, X(x) + v / vMax * w * 0.2, gy - S * 0.68, 'b', 'v');
marks holds the real positions at t = 0, 1, 2... s (or every 2 s), pushed while moving. max is chosen from the current parameters so the object uses the whole width.

GAME / QUIZ pattern: inside .k-stage put <div class="k-over" id="over"><h2 id="ot">Name</h2><p id="op">One line on how to play</p><button class="k-btn" id="play">Бастау</button></div>. play.onclick = start; start() resets score and time, sets over.hidden = true and calls loop.start(); at the end call loop.stop(), write the score into ot / op, set the button text to 'Қайта ойнау', over.hidden = false. Show live score and time in .k-hud. Quiz answers are real buttons in a .k-panel grid, not canvas drawings; a right answer gives K.sound(880) and fx.add, a wrong one K.sound(180) and shows the right answer for a moment. The rest of .k-stage must show the theme of the game, not an empty box.

EXAMPLE of the expected structure and style (another topic, do not copy its content):
\`\`\`html
<!doctype html>
<html lang="kk" data-k="wave">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Серіппелі маятник</title>
</head>
<body>
<main class="k-app">
  <header class="k-head"><h1>Серіппелі маятник</h1><p>Жүкті тартып жібер де, периодын бақыла.</p></header>
  <section class="k-stage"><canvas id="scene"></canvas></section>
  <aside class="k-side">
    <div class="k-panel">
      <div class="k-bar"><button class="k-btn" id="go">Бастау</button><button class="k-btn alt" id="reset">Қайтадан</button></div>
      <label class="k-range">Масса<output></output><input type="range" id="m" min="0.5" max="5" step="0.5" value="2" data-unit="кг"></label>
      <dl class="k-stats"><div><dt>Ығысу</dt><dd id="sx">0</dd></div><div><dt>Период</dt><dd id="sT">0</dd></div></dl>
    </div>
    <div class="k-panel"><canvas class="k-graph" id="graph"></canvas><p class="k-formula">T = 2π√(m/k)</p></div>
  </aside>
</main>
<script>
const $ = id => document.getElementById(id), k = 40, A = 0.2;
let m = 2, t = 0;
const T = () => 2 * Math.PI * Math.sqrt(m / k), x = () => A * Math.cos(2 * Math.PI * t / T());
const g = K.graph('graph', { x: 't, с', y: 'x, м', x1: 6, y0: -0.2, y1: 0.2, series: [{ name: 'x(t)', color: 'a', pts: [] }] });
const scene = K.stage('scene', (c, w, h) => {
  const top = h * 0.12, rest = h * 0.55, y = rest + x() * h * 0.9, s = Math.min(w, h) * 0.2, cx = w / 2;
  K.scene(c, w, h, h * 0.86, 'lab'); K.shadow(c, cx, h * 0.88, s * 0.8);
  K.box(c, w * 0.2, top - 12, w * 0.6, 12, 4, 'ink');
  c.strokeStyle = K.color('muted'); c.lineWidth = 4; c.beginPath(); c.moveTo(cx, top);
  for (let i = 1; i < 14; i++) c.lineTo(cx + (i % 2 ? 1 : -1) * s * 0.28, top + (y - s / 2 - top) * i / 14);
  c.lineTo(cx, y - s / 2); c.stroke();
  K.box(c, cx - s / 2, y - s / 2, s, s, 10, 'a'); K.text(c, K.num(m) + ' кг', cx, y, { color: 'on', size: 16 });
});
function show() { $('sx').textContent = K.num(x(), 2) + ' м'; $('sT').textContent = K.num(T(), 2) + ' с'; g.draw(); scene.redraw(); }
const loop = K.loop(dt => { t += dt; if (t < 6) g.series[0].pts.push([t, x()]); show(); });
function reset() { loop.stop(); t = 0; g.series[0].pts = []; $('go').textContent = 'Бастау'; show(); }
$('go').onclick = () => { $('go').textContent = loop.toggle() ? 'Кідірту' : 'Жалғастыру'; };
$('reset').onclick = reset;
$('m').oninput = e => { m = +e.target.value; reset(); };
show();
</script>
</body>
</html>
\`\`\``;
