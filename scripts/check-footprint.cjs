"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),path=require("node:path");
const root=path.resolve(__dirname,"..");
const files={
 malang:"malang-2017-2026.geojson",
 sumatra:"sumatra-2020-2023.geojson",
 bangka:"bangka-2022.geojson",
 belitung:"belitung-2022.geojson",
 gorontalo:"gorontalo-2021.geojson",
 "bolaang-mongondow":"bolaang-mongondow-2024.geojson"
};
const periods={malang:["2017-12","2026-03"],sumatra:["2020-12","2023-04"],bangka:["2022-12-12","2022-12-17"],belitung:["2022-12-18","2022-12-21"],gorontalo:["2021-11","2021-12"],"bolaang-mongondow":["2024-01-17","2024-01-18"]};
const ranges={malang:[112.45,112.78,-8.21,-7.55],sumatra:[100,104,-1.6,2.5],bangka:[105.7,106.5,-3.1,-1.65],belitung:[107.5,108.4,-3.3,-2.45],gorontalo:[122.5,123.3,0.4,1.1],"bolaang-mongondow":[124.20,124.40,0.38,0.62]};
const data={};
for(const [id,file] of Object.entries(files)){
 const d=data[id]=JSON.parse(fs.readFileSync(path.join(root,"data/footprints",file),"utf8"));
 assert.equal(d.type,"FeatureCollection");assert.deepEqual([d.metadata.period.start,d.metadata.period.end],periods[id]);
 if(id==="bolaang-mongondow"){assert.equal(d.metadata.controlFitRmseMeters,null);assert.equal(d.metadata.controlPoints.length,2);assert.equal(d.metadata.patchCenters.length,2);}else{assert.ok(d.metadata.controlFitRmseMeters<2500);}assert.ok(d.features.length>10);
 if(id==="malang"){assert.equal(d.metadata.controlPoints.length,8);assert.equal(d.metadata.patchCenters.length,16);assert.match(d.metadata.source,/384 photos/);}
 const ids=new Set(),[x0,x1,y0,y1]=ranges[id];
 for(const f of d.features){
  assert.equal(f.geometry.type,"Polygon");assert.ok(!ids.has(f.id));ids.add(f.id);
  const ring=f.geometry.coordinates[0];assert.equal(ring.length,7);assert.deepEqual(ring[0],ring.at(-1));
  for(const [x,y] of ring){assert.ok(x>x0&&x<x1,id+" longitude "+x);assert.ok(y>y0&&y<y1,id+" latitude "+y);}
 }
}
const nodes={},calls=[],sources={},layers={};
const mockMap={
 getSource:id=>sources[id],getLayer:id=>layers[id],getStyle:()=>({layers:[{id:"labels",type:"symbol"}]}),
 addSource(id,source){sources[id]=source;},addLayer(layer,before){layers[layer.id]=layer;assert.equal(before,"labels");},
 setLayoutProperty(id,key,value){calls.push([id,key,value]);},stop(){},jumpTo(opts){assert.equal(opts.pitch,0);},
 fitBounds(bounds,opts){calls.push(["fit",bounds]);assert.equal(opts.pitch,0);},
 getContainer:()=>({clientWidth:400,clientHeight:600})
};
const location={href:"https://example.org/?view=map"};
const sandbox={document:{getElementById(id){return nodes[id]??(nodes[id]={setAttribute(){},addEventListener(){}});}},MemoryStore:{load:()=>new Promise(()=>{})},URL,location,history:{replaceState(_,__,url){location.href=String(url);}},console,clearTimeout(){},mapMock:mockMap,fetch:async url=>({ok:true,json:async()=>data[Object.keys(files).find(id=>url.endsWith(files[id]))]})};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(root,"app.js"),"utf8"),sandbox);
vm.runInContext('map=mapMock;ready=false;currentView="explore";',sandbox);
(async()=>{
 await sandbox.showFootprint("sumatra");assert.equal(nodes["toggle-sumatra"].disabled,false);
 assert.equal(nodes["toggle-sumatra"].textContent,"Waiting…");assert.equal(vm.runInContext("footprintStates.sumatra.requested",sandbox),true);
 vm.runInContext("ready=true",sandbox);
 for(const id of Object.keys(files)){
  await sandbox.showFootprint(id);
  assert.equal(sources[id+"-footprint"].data,data[id]);assert.equal(layers[id+"-footprint-fill"].type,"fill");
  assert.equal(nodes["toggle-"+id].disabled,false);assert.equal(nodes["toggle-"+id].textContent,"Hide");
  assert.ok(location.href.includes("footprint="+id));assert.equal(nodes["footprint-legend"].hidden,false);
  const b=calls.at(-1)[1];assert.ok(b[1][0]>b[0][0]);
 }
 assert.equal(nodes["footprints-toggle"].textContent,"Footprints ("+Object.keys(files).length+") ▾");
 sandbox.hideFootprint("bangka");assert.equal(calls.at(-1)[2],"none");
 assert.equal(nodes["toggle-sumatra"].textContent,"Hide");assert.equal(nodes["toggle-belitung"].textContent,"Hide");
 assert.equal(nodes["toggle-bangka"].textContent,"Show");
 delete layers["bangka-footprint-fill"];await sandbox.showFootprint("bangka");
 assert.ok(layers["bangka-footprint-fill"]);
 sandbox.fitFootprint("belitung");assert.ok(location.href.includes("footprint=belitung"));
 for(const id of Object.keys(files))sandbox.hideFootprint(id);
 assert.equal(nodes["footprint-legend"].hidden,true);assert.equal(vm.runInContext("features.length",sandbox),0);
 console.log("Six independent footprint layers, dates/geometries, early tap, retry, fit, URL, and hide passed.");
})().catch(e=>{console.error(e);process.exitCode=1;});
