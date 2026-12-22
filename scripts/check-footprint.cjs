"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),path=require("node:path");
const root=path.resolve(__dirname,"..");
const data=JSON.parse(fs.readFileSync(path.join(root,"data/footprints/sumatra-2020-2023.geojson"),"utf8"));
assert.equal(data.type,"FeatureCollection");
assert.equal(data.metadata.period.start,"2020-12");
assert.equal(data.metadata.period.end,"2023-04");
assert.ok(data.metadata.controlFitRmseMeters<2000);
assert.ok(data.features.length>100);
const ids=new Set();
for(const f of data.features){
 assert.equal(f.geometry.type,"Polygon");assert.ok(!ids.has(f.id));ids.add(f.id);
 const ring=f.geometry.coordinates[0];assert.equal(ring.length,7);assert.deepEqual(ring[0],ring.at(-1));
 for(const [x,y] of ring){assert.ok(x>100&&x<104);assert.ok(y>-1.6&&y<2.5);}
}
const nodes={},calls=[],sources={},layers={};
const mockMap={
 getSource:id=>sources[id],getLayer:id=>layers[id],getStyle:()=>({layers:[{id:"labels",type:"symbol"}]}),
 addSource(id,source){sources[id]=source;},addLayer(layer,before){layers[layer.id]=layer;assert.equal(before,"labels");},
 setLayoutProperty(id,key,value){calls.push([id,key,value]);},
 stop(){},jumpTo(opts){assert.equal(opts.pitch,0);},
 fitBounds(bounds,opts){calls.push(["fit",bounds]);assert.equal(opts.pitch,0);},
 getContainer:()=>({clientWidth:400,clientHeight:600})
};
const location={href:"https://example.org/?view=map"};
const sandbox={document:{getElementById(id){return nodes[id]??(nodes[id]={setAttribute(){},addEventListener(){}});}},MemoryStore:{load:()=>new Promise(()=>{})},URL,location,history:{replaceState(_,__,url){location.href=String(url);}},console,clearTimeout(){},mapMock:mockMap,fetch:async()=>({ok:true,json:async()=>data})};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,"app.js"),"utf8"),sandbox);
vm.runInContext('map=mapMock;ready=false;currentView="explore";',sandbox);
(async()=>{
 await sandbox.showFootprint();
 assert.equal(nodes["sumatra-footprint"].disabled,false);
 assert.equal(nodes["sumatra-footprint"].textContent,"Waiting for map…");
 assert.equal(vm.runInContext("footprintRequested",sandbox),true);
 vm.runInContext("ready=true",sandbox);
 await sandbox.showFootprint();
 assert.equal(nodes["sumatra-footprint"].disabled,false);
 assert.equal(vm.runInContext("footprintRequested",sandbox),false);
 assert.equal(sources["sumatra-footprint"].data,data);
 assert.equal(layers["sumatra-footprint-fill"].type,"fill");
 assert.ok(calls.some(c=>c[0]==="fit"));
 assert.ok(location.href.includes("footprint=sumatra"));
 assert.equal(nodes["footprint-legend"].hidden,false);
 sandbox.hideFootprint();assert.equal(calls.at(-1)[2],"none");assert.equal(nodes["footprint-legend"].hidden,true);
 assert.ok(!location.href.includes("footprint=sumatra"));
 assert.equal(vm.runInContext("features.length",sandbox),0);
 assert.equal(nodes["sumatra-footprint"].disabled,false);
 // Source exists but layer was lost or failed to add. Retrying must recreate it.
 delete layers["sumatra-footprint-fill"];
 await sandbox.showFootprint();
 assert.equal(layers["sumatra-footprint-fill"].type,"fill");
 assert.equal(nodes["sumatra-footprint"].disabled,false);
 console.log("Footprint early tap, enabled control, layer retry, geometry, fit, share and hide passed.");
})().catch(e=>{console.error(e);process.exitCode=1;});

