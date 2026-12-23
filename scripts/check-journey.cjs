"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),path=require("node:path");
const root=path.join(__dirname,".."),nodes={},sources={},layers={},frames=new Map(),positions=[],selectedIds=[];
let frameId=0,clock=0,removed=0,reduced=false,fitCount=0,lastBounds;
function node(){return {dataset:{},attrs:{},listeners:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,f){this.listeners[k]=f;}};}
const doc={getElementById(id){return nodes[id]??(nodes[id]=node());},createElement:node,querySelectorAll(){return [];},body:{dataset:{}}};
const mapMock={
 getContainer:()=>({clientWidth:400,clientHeight:430}),isMoving:()=>false,project:()=>({x:200,y:215}),stop(){},jumpTo(){},fitBounds(bounds){fitCount++;lastBounds=bounds;},getStyle:()=>({layers:[{id:"labels",type:"symbol"}]}),
 addSource(id,data){sources[id]=data;},getSource:id=>sources[id],removeSource(id){delete sources[id];},
 addLayer(l,before){assert.equal(before,"labels");layers[l.id]=l;},getLayer:id=>layers[id],removeLayer(id){delete layers[id];},setFilter(id,f){layers[id].filter=f;}
};
class Marker{setLngLat(p){positions.push([...p]);return this;}addTo(){return this;}remove(){removed++;}}
const index=JSON.parse(fs.readFileSync(path.join(root,"data/index.json")));
const memories=index.memories.map(p=>JSON.parse(fs.readFileSync(path.join(root,"data",p)))).reverse();
const sandbox={document:doc,MemoryStore:{load:()=>new Promise(()=>{})},URL,location:{href:"https://example.org/?memory=abc"},history:{replaceState(_,__,url){sandbox.location.href=String(url);}},console,clearTimeout(){},window:{matchMedia:()=>({matches:reduced})},maplibregl:{Marker},mapMock,memories,requestAnimationFrame(fn){frames.set(++frameId,fn);return frameId;},cancelAnimationFrame(id){frames.delete(id);}};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(root,"app.js"),"utf8"),sandbox);
const expr=s=>vm.runInContext(s,sandbox);
const tick=(n=1)=>{for(let i=0;i<n;i++){clock+=100;const next=[...frames.values()];frames.clear();for(const fn of next)fn(clock);}};
expr('features=memories;catalog={features};map=mapMock;ready=true;currentView="explore";updateJourneyControl()');
const datedCount=memories.filter(f=>f.properties.capture.date).length;
assert.equal(expr('journeyStops().length'),datedCount);
assert.equal(expr('journeyStops().find(f=>f.properties.id==="lengkuas-island").properties.capture.date'),"2022-12-21");
const ordered = memories.filter(f=>f.properties.capture.date).sort((a,b)=>a.properties.capture.date.localeCompare(b.properties.capture.date)||(a.properties.capture.time||'').localeCompare(b.properties.capture.time||'')||a.id.localeCompare(b.id));
assert.equal(expr('journeyStops()[0].id'),ordered[0].id);
assert.equal(expr('compactDate(journeyStops().find(f=>f.id==="bromo-motorcycle-ride"))'),"2017");
assert.match(expr('dateLabel(journeyStops().find(f=>f.id==="bromo-motorcycle-ride"))'),/year only/);
assert.equal(expr('journeyStops().find(f=>f.id==="dino-park-batu").properties.capture.date'),"2026-03-26");
assert.ok(expr('journeyStops().findIndex(f=>f.id==="laoban-malang") < journeyStops().findIndex(f=>f.id==="dino-park-batu")'));
assert.equal(expr('journeyStops().find(f=>f.id==="laoban-malang").properties.capture.time'),"08:04:57");
assert.equal(expr('journeyStops().at(-1).properties.capture.date'),memories.map(f=>f.properties.capture.date).filter(Boolean).sort().at(-1));
const future=JSON.parse(JSON.stringify(memories.find(f=>f.properties.capture.date)));
future.properties.id="new-2020";future.properties.capture.date="2020-01-01";sandbox.future=future;
expr("features.push(future)");
assert.equal(expr('journeyStops().findIndex(f=>f.properties.id==="new-2020")'),ordered.filter(f=>f.properties.capture.date < '2020-01-01').length);expr("features.pop()");
const seam=JSON.parse(JSON.stringify(expr('journeyLeg([179,0],[-179,2]).geometry')));
assert.equal(seam.type,"MultiLineString");assert.equal(seam.coordinates[0].at(-1)[0],180);assert.equal(seam.coordinates[1][0][0],-180);
assert.ok(expr('journeyLeg([179,0],[-179,2]).point(.5)[0]')>179);
const arch=JSON.parse(JSON.stringify(expr('journeyLeg([0,0],[20,0]).geometry')));
assert.equal(arch.type,"LineString");assert.equal(arch.coordinates.length,65);
assert.deepEqual(arch.coordinates[0],[0,0]);assert.deepEqual(arch.coordinates.at(-1),[20,0]);
assert.ok(arch.coordinates[32][1]>4); // northward bow, not straight
assert.ok(expr('journeyLeg([0,0],[0,20]).point(.5)[0]')>4); // vertical link bows east
assert.ok(Math.abs(expr('journeyLeg([0,0],[20,0]).point(.5)[1]')-arch.coordinates[32][1])<1e-9);
assert.ok(Math.abs(expr('journeyLeg([20,0],[0,0]).point(.5)[1]')-arch.coordinates[32][1])<1e-9);
for(const test of ['journeyLeg([179,-30],[179,30])','journeyLeg([-179,30],[-179,-30])','journeyLeg([180,0],[-170,10])','journeyLeg([20,85],[80,85])']){
 const g=JSON.parse(JSON.stringify(expr(test+'.geometry')));
 const lines=g.type==="LineString"?[g.coordinates]:g.coordinates;
 for(const line of lines)for(let i=0;i<line.length;i++){
  const [x,y]=line[i];assert.ok(Math.abs(x)<=180&&Math.abs(y)<=85.051129);
  if(i)assert.ok(Math.abs(x-line[i-1][0])<180);
 }
}
assert.ok(Math.abs(expr('journeyLeg([10,20],[12,30]).point(1)[1]')-30)<1e-8);
assert.equal(expr('journeyLeg([5,5],[5,5]).point(.5)[0]'),5);
nodes["journey-toggle"].listeners.click();
assert.equal(fitCount,1);assert.equal(sources["chronicle-journey"].data.features.length,datedCount-1);
for(const f of sources["chronicle-journey"].data.features){
 const lines=f.geometry.type==="LineString"?[f.geometry.coordinates]:f.geometry.coordinates;
 for(const line of lines)for(const [x,y] of line){assert.ok(x>=lastBounds[0][0]&&x<=lastBounds[1][0]&&y>=lastBounds[0][1]&&y<=lastBounds[1][1]);}
}
assert.equal(layers["journey-links"].paint["line-color"],"#ffffff");
assert.equal(nodes["journey-toggle"].textContent,"❚❚ Pause");
assert.equal(nodes["title"].textContent,ordered[0].properties.title);
assert.equal(nodes["journey-undated"].textContent,"3 undated memories excluded from playback");
assert.ok(sandbox.location.href.includes("view=map"));assert.ok(!sandbox.location.href.includes("memory="));
tick(15);const before=positions.length;
nodes["journey-toggle"].listeners.click();assert.equal(frames.size,0);
tick(100);assert.equal(positions.length,before);assert.equal(nodes["journey-toggle"].textContent,"▶ Resume");
nodes["journey-toggle"].listeners.click();tick(20);
assert.equal(expr("journey.index"),1);assert.equal(nodes.title.textContent,ordered[1].properties.title);
tick(datedCount*40);assert.equal(expr("journey.finished"),true);assert.equal(nodes["journey-toggle"].textContent,"↻ Replay");assert.equal(nodes.title.textContent,expr("journeyStops().at(-1).properties.title"));assert.equal(frames.size,0);
assert.equal(layers["journey-active"].filter[2],datedCount-2);
nodes["journey-toggle"].listeners.click();assert.equal(expr("journey.index"),0);assert.equal(removed,1);
nodes["journey-close"].listeners.click();assert.equal(Object.keys(layers).length,0);assert.equal(Object.keys(sources).length,0);assert.equal(frames.size,0);
assert.equal(nodes["journey-panel"].hidden,true);assert.equal(nodes["journey-map-caption"].hidden,true);
reduced=true;nodes["journey-toggle"].listeners.click();tick(15);
assert.deepEqual(positions.at(-1),ordered[0].geometry.coordinates);
tick(20);assert.equal(expr("journey.index"),1);
expr("fitAll(0)");assert.equal(expr("journey"),null);assert.equal(frames.size,0);
console.log("Journey arches, matching light coordinates, fitted bounds, dates, dynamic catalog updates, antimeridian, pause/resume/replay/close, selected memory, reduced motion, and overview reset passed.");
