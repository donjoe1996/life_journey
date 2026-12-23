"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const script=fs.readFileSync(path.join(__dirname,"../soundtrack.js"),"utf8");
function node(){return {listeners:{},attrs:{},addEventListener(e,fn){this.listeners[e]=fn;},setAttribute(k,v){this.attrs[k]=v;}};}
const audio=Object.assign(node(),{paused:true,attempts:0,loads:0,load(){this.loads++;this.paused=true;},async play(){this.attempts++;if(this.attempts===1)throw Object.assign(new Error("blocked"),{name:"NotAllowedError"});this.paused=false;this.listeners.play();},pause(){this.paused=true;this.listeners.pause();}});
const toggle=node(),volume=Object.assign(node(),{value:"0.45"}),toast=node();
const nodes={"soundtrack-audio":audio,"soundtrack-toggle":toggle,"soundtrack-volume":volume,toast};
const flush=()=>new Promise(setImmediate);
(async()=>{
 vm.runInNewContext(script,{document:{getElementById:id=>nodes[id]},setTimeout:()=>0,clearTimeout:()=>{}});
 await flush();assert.equal(audio.src,"./assets/music/soundtrack-00.mp3");assert.equal(toggle.title,"Play soundtrack");
 toggle.listeners.click();await flush();assert.equal(audio.paused,false);assert.equal(toggle.attrs["data-icon"],"music-on");
 toggle.listeners.click();assert.equal(audio.paused,true);assert.equal(toggle.attrs["data-icon"],"music");
 audio.listeners.error();assert.match(toggle.title,/retry/);
 toggle.listeners.click();await flush();assert.equal(audio.paused,false);assert.equal(audio.loads,2);
 for(let i=1;i<=9;i++){audio.listeners.ended();await flush();assert.equal(audio.src,"./assets/music/soundtrack-"+String(i%9).padStart(2,"0")+".mp3");assert.equal(audio.paused,false);}
 assert.equal(audio.loop,false);volume.value="0.8";volume.listeners.input();assert.equal(audio.volume,.8);
 console.log("Autoplay fallback, click retry, pause, all nine segments and loop passed.");
})().catch(e=>{console.error(e);process.exitCode=1;});
