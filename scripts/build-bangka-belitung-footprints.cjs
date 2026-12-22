"use strict";
const fs=require("node:fs"),path=require("node:path");
const R=6378137,rad=Math.PI/180,merc=(lon,lat)=>[R*lon*rad,R*Math.asinh(Math.tan(lat*rad))];
const inverse=([x,y])=>[x/R/rad,Math.atan(Math.sinh(y/R))/rad].map(v=>Number(v.toFixed(5)));
const configs=[
 {id:"bangka",title:"Bangka footprint",start:"2022-12-12",end:"2022-12-17",photos:140,radius:2000,buffer:3500,
 controls:[
 ["Sungailiat",202,528,106.12215,-1.85442,"https://www.geonames.org/1625958/sungailiat.html"],
 ["Pangkalpinang",203,678,106.1135,-2.1207,"https://mapcarta.com/id/Pangkalpinang"],
 ["Petaling",134,659,105.99873,-2.10911,"https://mapcarta.com/N1308374959"],
 ["Sungaiselan",127,825,105.98482,-2.38368,"https://mapcarta.com/15597468"],
 ["Koba",378,885,106.40806,-2.48922,"https://mapcarta.com/15625358"],
 ["Perlang",437,922,106.48182,-2.56511,"https://mapcarta.com/15608354"],
 ["Toboali",406,1186,106.45493,-3.01071,"https://mapcarta.com/15592962"]
 ],
 patches:[[210,485],[244,543],[202,678],[236,666],[116,798],[121,846],[181,846],[232,851],[297,841],[156,1016],[212,1070]]},
 {id:"belitung",title:"Belitung footprint",start:"2022-12-18",end:"2022-12-21",photos:71,radius:1500,buffer:2500,
 controls:[
 ["Tanjung Pandan",130,758,107.6545,-2.7423,"https://mapcarta.com/id/Tanjung_Pandan"],
 ["Sungai Padang",315,635,107.878,-2.591,"https://openadmindata.org/id/districts/sijuk-1902062/"],
 ["Badau",232,829,107.78264,-2.81518,"https://mapcarta.com/15647346"],
 ["Manggar",648,865,108.2775,-2.8659,"https://mapcarta.com/id/Manggar"],
 ["Gantung",541,951,108.16559,-2.96777,"https://mapcarta.com/15634594"],
 ["Dendang",330,1047,107.92202,-3.09806,"https://mapcarta.com/15636762"],
 ["Membalong",129,1079,107.68407,-3.13182,"https://mapcarta.com/15616926"]
 ],
 patches:[[107,590],[139,600],[181,600],[391,867],[413,895],[547,941],[406,1022]]}
];
function fit(xs,ys){
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length,xm=mean(xs),ym=mean(ys);
 const b=xs.reduce((s,v,i)=>s+(v-xm)*(ys[i]-ym),0)/xs.reduce((s,v)=>s+(v-xm)**2,0);
 return [ym-b*xm,b];
}
for(const c of configs){
 const xy=c.controls.map(p=>merc(p[3],p[4]));
 const [ax,bx]=fit(c.controls.map(p=>p[1]),xy.map(p=>p[0])),[ay,by]=fit(c.controls.map(p=>p[2]),xy.map(p=>p[1]));
 const project=([x,y])=>[ax+bx*x,ay+by*y];
 const errors=c.controls.map((p,i)=>{const q=project([p[1],p[2]]);return Math.hypot(q[0]-xy[i][0],q[1]-xy[i][1]);});
 const pts=c.patches.map(project),r=c.radius,b=c.buffer,dx=1.5*r,dy=Math.sqrt(3)*r;
 const lo=[Math.min(...pts.map(p=>p[0]))-b,Math.min(...pts.map(p=>p[1]))-b],hi=[Math.max(...pts.map(p=>p[0]))+b,Math.max(...pts.map(p=>p[1]))+b];
 const features=[];
 for(let i=Math.floor(lo[0]/dx);i<=Math.ceil(hi[0]/dx);i++)for(let j=Math.floor(lo[1]/dy)-1;j<=Math.ceil(hi[1]/dy)+1;j++){
  const x=i*dx,y=(j+(Math.abs(i)%2)/2)*dy;
  if(!pts.some(p=>Math.hypot(x-p[0],y-p[1])<=b))continue;
  const ring=Array.from({length:6},(_,k)=>inverse([x+r*Math.cos(k*Math.PI/3),y+r*Math.sin(k*Math.PI/3)]));ring.push(ring[0]);
  features.push({type:"Feature",id:c.id+"-"+i+"-"+j,properties:{footprint:c.id+"-2022"},geometry:{type:"Polygon",coordinates:[ring]}});
 }
 const data={type:"FeatureCollection",metadata:{title:c.title,period:{start:c.start,end:c.end,precision:"day"},source:"Owner-provided photo map screenshot; "+c.photos+" photos shown, individual GPS records unavailable.",method:"Visually sampled colored patch centers; approximate north-up Web Mercator fit to seven reference place markers/label centers; independent generalized hexagonal cells. No connecting routes or photo densities inferred.",accuracy:"Approximate coverage, not GPS or a measured visited area. Label placements, shoreline and screenshot heatmap blur introduce uncertainty; coastal cells may overlap water.",gridRadiusMeters:r,traceBufferMeters:b,controlFitRmseMeters:Math.round(Math.sqrt(errors.reduce((s,v)=>s+v*v,0)/errors.length)),controlPoints:c.controls.map(([name,x,y,lon,lat,source])=>({name,pixel:[x,y],coordinates:[lon,lat],source})),screenshotSize:[709,1536],patchCenters:c.patches},features};
 const target=path.join(__dirname,"../data/footprints/"+c.id+"-2022.geojson");
 fs.writeFileSync(target,JSON.stringify(data)+"\n");
 console.log(c.id,features.length+" cells",data.metadata.controlFitRmseMeters+" m control fit RMSE");
}
