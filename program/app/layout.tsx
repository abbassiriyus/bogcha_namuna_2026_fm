import type { Metadata } from 'next';
import './globals.css';
import './attendance-register.css';
import './roles.css';
import './crm.css';
import './calls.css';
import './crm-fms.css';
import './polish.css';
import './iq.css';
import './margin.css';
export const metadata:Metadata={icons:{icon:'/namuna-logo.png',apple:'/namuna-logo.png'},title:'NAMUNA BABY — забота в порядке',description:'Управление частным детским садом: дети, посещаемость, платежи и команда.'};
export const viewport={themeColor:'#131f58'};

// Runs before the app's own code, in plain old JavaScript: adds the few functions older browsers lack, sends page errors
// to the server log (/client-error) and, when the app has not started after 20 s, shows what to do instead of a blank
// «Открываем сад…».
const boot=`(function(){
var w=window;
if(typeof w.globalThis==='undefined')w.globalThis=w;
if(typeof w.queueMicrotask!=='function')w.queueMicrotask=function(f){Promise.resolve().then(f).catch(function(e){setTimeout(function(){throw e;});});};
if(!Object.fromEntries)Object.fromEntries=function(it){var o={};Array.from(it,function(p){o[p[0]]=p[1];});return o;};
if(!Array.prototype.flat)Object.defineProperty(Array.prototype,'flat',{value:function(d){d=d===undefined?1:Math.floor(d);var r=[];(function f(a,l){for(var i=0;i<a.length;i++){if(Array.isArray(a[i])&&l>0)f(a[i],l-1);else r.push(a[i]);}})(this,d);return r;},writable:true,configurable:true});
if(!Array.prototype.flatMap)Object.defineProperty(Array.prototype,'flatMap',{value:function(fn,t){return Array.prototype.map.call(this,fn,t).flat(1);},writable:true,configurable:true});
if(!Promise.allSettled)Promise.allSettled=function(ps){return Promise.all(Array.from(ps,function(p){return Promise.resolve(p).then(function(v){return{status:'fulfilled',value:v};},function(e){return{status:'rejected',reason:e};});}));};
if(typeof w.structuredClone!=='function')w.structuredClone=function(v){return v===undefined?v:JSON.parse(JSON.stringify(v));};
if(!Object.hasOwn)Object.hasOwn=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);};
if(!Array.prototype.at)Object.defineProperty(Array.prototype,'at',{value:function(n){n=Math.trunc(n)||0;if(n<0)n+=this.length;return this[n];},writable:true,configurable:true});
if(!String.prototype.at)Object.defineProperty(String.prototype,'at',{value:function(n){n=Math.trunc(n)||0;if(n<0)n+=this.length;return this.charAt(n)||undefined;},writable:true,configurable:true});
if(!String.prototype.replaceAll)Object.defineProperty(String.prototype,'replaceAll',{value:function(a,b){return typeof a==='string'?this.split(a).join(typeof b==='function'?b(a):b):this.replace(a,b);},writable:true,configurable:true});
if(w.crypto&&!w.crypto.randomUUID&&w.crypto.getRandomValues)w.crypto.randomUUID=function(){var b=new Uint8Array(16);w.crypto.getRandomValues(b);b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h=[];for(var i=0;i<16;i++)h.push((b[i]+256).toString(16).slice(1));return h.slice(0,4).join('')+'-'+h.slice(4,6).join('')+'-'+h.slice(6,8).join('')+'-'+h.slice(8,10).join('')+'-'+h.slice(10).join('');};
var seen=[],sent=0;
function report(kind,msg){if(sent>5)return;sent++;try{var x=new XMLHttpRequest();x.open('POST','/client-error',true);x.setRequestHeader('content-type','application/json');x.send(JSON.stringify({kind:kind,msg:String(msg||'').slice(0,600),url:location.pathname+location.hash}));}catch(e){}}
w.addEventListener('error',function(e){var t=e.target,m=t&&t!==w&&(t.src||t.href)?'load failed: '+(t.src||t.href):(e.message||'error')+' @ '+(e.filename||'')+':'+(e.lineno||'');seen.push(m);report('error',m);},true);
w.addEventListener('unhandledrejection',function(e){var r=e.reason;var m=r&&r.message?r.message:String(r);seen.push(m);report('promise',m);});
setTimeout(function(){
 if(w.__namunaStarted)return;
 report('stuck',seen.join(' | ')||'no error seen');
 var d=document.createElement('div');d.className='bootfail';
 d.innerHTML='<strong>Sahifa ochilmadi / Страница не открылась</strong>'+
  '<p>Brauzer eskirgan bo‘lishi mumkin. Google Chrome yoki Microsoft Edge ning yangi versiyasini o‘rnating yoki Windows uchun dasturni yuklab oling.</p>'+
  '<p>Возможно, браузер устарел. Установите новую версию Google Chrome или Microsoft Edge либо скачайте программу для Windows.</p>'+
  '<div><button type="button" onclick="location.reload()">Qayta yuklash / Обновить</button> <a href="/download/NamunaBaby.exe">Windows uchun dastur</a> <a href="https://www.google.com/chrome/" target="_blank" rel="noopener">Google Chrome</a></div>';
 document.body.appendChild(d);
},20000);
})();`;
const bootStyle=`.bootfail{position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:9999;max-width:560px;width:calc(100% - 32px);background:#fff;border:2px solid #e8590c;border-radius:14px;padding:16px 18px;font:14px Arial,sans-serif;color:#131f58;box-shadow:0 10px 40px rgba(0,0,0,.2)}.bootfail p{margin:8px 0}.bootfail button,.bootfail a{display:inline-block;margin:6px 8px 0 0;padding:8px 12px;border-radius:8px;border:1px solid #c5cbe0;background:#f3f6ff;color:#131f58;text-decoration:none;font:inherit;cursor:pointer}`;
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ru"><head><script dangerouslySetInnerHTML={{__html:boot}}/><style dangerouslySetInnerHTML={{__html:bootStyle}}/></head><body>{children}</body></html>}
