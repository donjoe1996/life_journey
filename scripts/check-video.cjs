"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),path=require("node:path");
const root=path.join(__dirname,".."), app=fs.readFileSync(path.join(root,"app.js"),"utf8");
const nodes={};
function el(id){if(!nodes[id])nodes[id]={listeners:{},hidden:false,paused:false,addEventListener(e,fn){this.listeners[e]=fn;},setAttribute(){},showModal(){this.open=true;},close(){this.open=false;this.listeners.close?.();},load(){},pause(){this.paused=true;},play(){this.paused=false;return Promise.resolve();},removeAttribute(a){delete this[a];}};return nodes[id];}
const sandbox={document:{getElementById:el},MemoryStore:{load:()=>new Promise(()=>{})},console,URL};vm.createContext(sandbox);vm.runInContext(app,sandbox);
const rec=JSON.parse(fs.readFileSync(path.join(root,"data/memories/2025-08-23--pantai-pasut.json"),"utf8"));
sandbox.rec=rec;vm.runInContext("selected=rec",sandbox);el("photo-open").listeners.click();
assert.equal(el("full-video").src,rec.properties.media.src);assert.equal(el("full-photo").hidden,true);assert.equal(el("full-video").hidden,false);assert.equal(el("soundtrack-audio").paused,true);
el("photo-close").listeners.click();assert.equal(el("full-video").paused,true);assert.equal(el("full-video").src,undefined);assert.equal(el("soundtrack-audio").paused,false);
vm.runInContext("delete rec.properties.media",sandbox);el("photo-open").listeners.click();assert.equal(el("full-photo").hidden,false);assert.equal(el("full-video").hidden,true);
console.log("Video open/close, soundtrack restore and photo fallback passed.");
