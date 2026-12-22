"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const app=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
const els={},frames=[],created=[],calls=[],gestures={},nativeEvents={},timers=new Map();let timerId=0;
function element(){
 const classes=new Set();
 return {dataset:{},listeners:{},classList:{toggle(name,v){v?classes.add(name):classes.delete(name);},contains:name=>classes.has(name)},setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this.listeners[k]=fn;},append(){},children:[]};
}
function el(id){return els[id]??(els[id]=element());}
let reduced=false,zoom=5,bearing=24;
const events=new Map();
const mockMap={
 getZoom:()=>zoom,getBearing:()=>bearing,getMinZoom:()=>0,getMaxZoom:()=>17,isMoving:()=>false,isZooming:()=>false,
 getContainer:()=>({clientHeight:600,addEventListener(k,fn){gestures[k]=fn;}}),on(k,fn){nativeEvents[k]=fn;},
 once(k,fn){events.set(k,fn);},off(k,fn){if(events.get(k)===fn)events.delete(k);},
 resize(){},stop(){calls.push(["stop"]);},flyTo(o){calls.push(["fly",o]);},easeTo(o){bearing=o.bearing;if(o.zoom!==undefined)zoom=o.zoom;calls.push(["orbit",o]);},
};
class Marker{
 constructor(opts){this.opts=opts;created.push(this);}
 setLngLat(coords){this.coords=coords;return this;}
 addTo(){return this;}
 getElement(){return this.opts.element;}
}
const sandbox={document:{body:{dataset:{}},getElementById:el,createElement:element,querySelectorAll:()=>[]},window:{addEventListener(){},scrollTo(){},matchMedia:()=>({matches:reduced})},maplibregl:{Marker},MemoryStore:{load:()=>new Promise(()=>{})},URL,location:{href:"https://example.org/"},history:{replaceState(){},pushState(){}},console,requestAnimationFrame:fn=>frames.push(fn),setTimeout:fn=>{const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),mockMap};
vm.createContext(sandbox);vm.runInContext(app,sandbox);
vm.runInContext('map=mockMap;ready=true;features=[{geometry:{coordinates:[115.03678,-8.56331]},properties:{id:"pasut",title:"Pasut",photo:"photo.webp"}},{geometry:{coordinates:[112.66,-7.88]},properties:{id:"temple",title:"Temple",photo:"temple.webp"}}];selected=features[0];catalog={features};currentView="explore";refreshMarkers();',sandbox);
assert.equal(created.length,2);
assert.equal(created[0].opts.anchor,"center");assert.equal(JSON.stringify(created[0].opts.offset),"[0,0]");assert.equal(JSON.stringify(created[0].coords),"[115.03678,-8.56331]");
assert.equal(created[0].getElement().classList.contains("show-card"),false);
zoom=12;vm.runInContext("refreshMarkers()",sandbox);
assert.equal(created.length,2);assert.equal(created[0].getElement().classList.contains("show-card"),true);
zoom=8;vm.runInContext("refreshMarkers()",sandbox);assert.equal(created.length,2);assert.equal(created[0].getElement().classList.contains("show-card"),false);
created[0].getElement().listeners.click({stopPropagation(){}});
assert.equal(calls.at(-1)[0],"fly");assert.equal(calls.at(-1)[1].pitch,60);
const end=()=>{const fn=events.get("moveend");events.delete("moveend");fn?.();while(frames.length)frames.shift()();};
end();assert.equal(calls.at(-1)[0],"orbit");assert.equal(calls.at(-1)[1].bearing,114);assert.equal(calls.at(-1)[1].duration,9000);
end();assert.equal(calls.at(-1)[1].bearing,204);
// Wheel, controls and keyboard zoom update bearing simultaneously without pausing.
vm.runInContext("wireOrbitGestures()",sandbox);
function event(extra={}){return {preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...extra};}
let e=event({deltaY:-100,deltaMode:0});gestures.wheel(e);
assert.equal(e.prevented,true);assert.equal(e.stopped,true);assert.equal(calls.at(-1)[1].zoom,8.5);assert.equal(calls.at(-1)[1].bearing,207.5);assert.equal(vm.runInContext("rotating",sandbox),true);
e=event({deltaY:-100,deltaMode:0});gestures.wheel(e);
assert.equal(calls.at(-1)[1].zoom,9);assert.equal(calls.at(-1)[1].bearing,211);
end();assert.equal(calls.at(-1)[1].bearing,301);assert.equal(zoom,9);
e=event({target:{closest:()=>({classList:{contains:()=>true}})}});gestures.click(e);assert.equal(e.stopped,true);assert.equal(zoom,10);
end();assert.equal(vm.runInContext("rotating",sandbox),true);
e=event({key:"-"});gestures.keydown(e);assert.equal(e.stopped,true);assert.equal(zoom,9);end();
// Pinch hands camera to native zoom and resumes with the new zoom.
gestures.touchstart({touches:[{},{}]});assert.equal(vm.runInContext("orbitHeld&&rotating",sandbox),true);assert.equal(events.size,0);
zoom=11;gestures.touchend({touches:[]});
for(const [id,fn] of [...timers]){timers.delete(id);fn();}
assert.equal(vm.runInContext("rotating&&!orbitHeld",sandbox),true);assert.equal(zoom,11);assert.equal(calls.at(-1)[0],"orbit");
nativeEvents.dragstart();assert.equal(vm.runInContext("rotating",sandbox),false);assert.equal(events.size,0);
vm.runInContext("locate(selected)",sandbox);end();
vm.runInContext("stopOrbit(true)",sandbox);end();assert.equal(events.size,0);assert.equal(calls.at(-1)[0],"stop");
vm.runInContext("is3D=false;locate()",sandbox);assert.equal(calls.at(-1)[1].pitch,0);assert.equal(events.size,0);
reduced=true;vm.runInContext("is3D=true;locate()",sandbox);assert.equal(events.size,0);
vm.runInContext("locate(selected,true)",sandbox);assert.equal(events.size,1);
vm.runInContext("stopOrbit(true)",sandbox);assert.equal(events.size,0);
console.log("Unified markers, click-to-orbit, wheel/button/key zoom with bearing, pinch resume, manual cancellation, 2D and reduced motion passed.");

