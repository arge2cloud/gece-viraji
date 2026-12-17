import { JSDOM } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync(process.argv[2],'utf8').replace('<script src="game.js"></script>','');
const dom = new JSDOM(html,{url:'https://example.test/?demo',pretendToBeVisual:true});
const w = dom.window;
const ctx2d = new Proxy({}, {get:(t,k)=>{ if(k==='measureText') return ()=>({width:100}); if(k==='createRadialGradient'||k==='createLinearGradient') return ()=>({addColorStop(){}}); if(k==='canvas') return null; return typeof t[k]!=='undefined'?t[k]:()=>{} }, set:(t,k,v)=>{t[k]=v;return true}});
w.HTMLCanvasElement.prototype.getContext = function(){ return ctx2d; };
let now=0; const rafQ=[];
w.requestAnimationFrame = cb => rafQ.push(cb);
w.performance.now = () => now;
w.innerWidth=390; w.innerHeight=844; w.matchMedia=()=>({matches:true});
w.Element.prototype.setPointerCapture=()=>{};
const errs=[]; w.addEventListener('error',e=>errs.push(e.message));
for (const k of ['document','window','navigator','HTMLCanvasElement','requestAnimationFrame','performance','screen','localStorage','matchMedia','addEventListener','innerWidth','innerHeight','location','getComputedStyle','DOMParser','Image']) { try{ globalThis[k]=w[k] }catch(e){} }
globalThis.window=w; globalThis.self=w;
globalThis.setTimeout=(f,ms)=>{ pending.push({f,at:now+(ms||0)}); }; const pending=[];
const code = fs.readFileSync(process.argv[3],'utf8');
try { new Function(code).call(w); } catch(e){ console.log('BOOT ERROR', e.stack); process.exit(1); }
const g = w.__gv || globalThis.__gv;
const gv = globalThis.window.__gv;
const MODE=process.argv[5]||'auto', DRIFT=process.argv[6]==='drift';
const DT=1/60, T=+process.argv[4]||200;
let lastLog=-1;
for (let f=0; f<T*60; f++){
  now += DT*1000;
  for (const p of pending.splice(0)) { if (p.at<=now) p.f(); else pending.push(p); }
  if (MODE==='human' && gv.game.state==='race'){ const p=gv.player; p.auto=false; const N=gv.TX.length; const j=(p.idx+Math.round(18+p.vF*0.25))%N; const ty=Math.atan2(gv.TX[j],gv.TZ[j]); let want=ty-p.yaw; while(want>Math.PI)want-=2*Math.PI; while(want<-Math.PI)want+=2*Math.PI; want+=p.d*0.035; gv.input.keyL=want>0.06; gv.input.keyR=want<-0.06; let km=0; for(let k=0;k<40;k++) km=Math.max(km,Math.abs(gv.KC[(p.idx+k)%N])); gv.input.drift = DRIFT && km>0.018 && p.vF>25; gv.input.brake = !DRIFT && km>0.025 && p.vF>45; }
  const q=rafQ.splice(0); for(const cb of q){ try{cb(now)}catch(e){ console.log('FRAME ERROR at',f,e.stack); process.exit(1);} }
  const s=Math.floor(now/1000);
  if (s%15===0 && s!==lastLog){ lastLog=s; const p=gv.player; console.log(`t=${s}s state=${gv.game.state} race=${gv.game.raceT.toFixed(1)} lap=${p.lapsDone} dist=${p.dist.toFixed(0)} v=${(p.vF*3.6).toFixed(0)}kmh d=${p.d.toFixed(1)} rank=${gv.game.rank}`); }
}
const r=gv.racers.map(r=>`${r.name}:laps=${r.lapsDone} fin=${r.finished?r.finishTime.toFixed(1):'-'} best=${r.bestLap.toFixed(1)}`);
console.log(r.join('\n'));
console.log('results visible:', !w.document.getElementById('results').classList.contains('hide'), 'title:', w.document.getElementById('resTitle').textContent);
console.log('stats',JSON.stringify(gv.stats));console.log('renders', globalThis.__renders, 'errors', errs);
