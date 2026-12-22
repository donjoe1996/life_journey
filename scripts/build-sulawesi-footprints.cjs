"use strict";
const fs=require("node:fs"),path=require("node:path");
const R=6378137,rad=Math.PI/180,merc=(lon,lat)=>[R*lon*rad,R*Math.asinh(Math.tan(lat*rad))];
const inverse=([x,y])=>[x/R/rad,Math.atan(Math.sinh(y/R))/rad].map(v=>Number(v.toFixed(5)));
const configs=[
 {id:"gorontalo",year:2021,title:"Gorontalo footprint",start:"2021-11",end:"2021-12",precision:"month",photos:303,radius:1500,buffer:2500,
 controls:[
 ["Popalo",273,692,122.78339,0.79547,"https://mapcarta.com/26302378"],
 ["Molingkapoto",321,738,122.87211,0.77208,"https://mapcarta.com/15615844"],
 ["Biyonga",426,846,122.9814,0.6622,"https://www.geonames.org/1648684/biyonga.html"],
 ["Gorontalo",519,979,123.0625,0.5375,"https://www.geonames.org/1643837/gorontalo.html"],
 ["Bilungala",661,1125,123.21218,0.37931,"https://mapcarta.com/15643200"]
 ],
 patches:[[115,645],[120,668],[128,686],[160,701],[111,724],[73,729],[475,587],[437,612],[451,640],[450,651],[395,659],[412,669],[442,681],[449,694],[310,868],[463,896],[520,953],[519,975],[517,997]]},
 {id:"bolaang-mongondow",year:2024,title:"Bolaang Mongondow footprint",start:"2024-01-17",end:"2024-01-18",precision:"day",photos:42,radius:750,buffer:1500,approximate:true,
 controls:[
 ["Bakan Mine area (approximate site reference)",415,410,124.311667,0.571944,"https://cyanidecode.org/sig-directory-type/pt-j-resources-nusantara-indonesia/"],
 ["Deaga Bay Villa Putih (plus-code reference)",275,1278,124.2850625,0.4219375,"https://tempatasik.id/tempat/8-tempat-wisata-di-molibagu/"]
 ],
 patches:[[432,409],[139,1154]]}
];
function fit(xs,ys){
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length,xm=mean(xs),ym=mean(ys);
 const b=xs.reduce((s,v,i)=>s+(v-xm)*(ys[i]-ym),0)/xs.reduce((s,v)=>s+(v-xm)**2,0);
 return [ym-b*xm,b];
}
for(const c of configs){
 const xy=c.controls.map(p=>merc(p[3],p[4]));
 let [ax,bx]=fit(c.controls.map(p=>p[1]),xy.map(p=>p[0])),[ay,by]=fit(c.controls.map(p=>p[2]),xy.map(p=>p[1]));
 // Two approximate references: constrain the north-up Mercator fit to a single scale.
 if(c.approximate){
  const [a,b]=c.controls,dx=b[1]-a[1],dy=b[2]-a[2],dX=xy[1][0]-xy[0][0],dY=xy[1][1]-xy[0][1];
  bx=(dx*dX-dy*dY)/(dx*dx+dy*dy);by=-bx;
  ax=(xy[0][0]+xy[1][0]-bx*(a[1]+b[1]))/2;
  ay=(xy[0][1]+xy[1][1]-by*(a[2]+b[2]))/2;
 }
 const project=([x,y])=>[ax+bx*x,ay+by*y];
 const errors=c.controls.map((p,i)=>{const q=project([p[1],p[2]]);return Math.hypot(q[0]-xy[i][0],q[1]-xy[i][1]);});
 const pts=c.patches.map(project),r=c.radius,b=c.buffer,dx=1.5*r,dy=Math.sqrt(3)*r;
 const lo=[Math.min(...pts.map(p=>p[0]))-b,Math.min(...pts.map(p=>p[1]))-b],hi=[Math.max(...pts.map(p=>p[0]))+b,Math.max(...pts.map(p=>p[1]))+b];
 const features=[];
 for(let i=Math.floor(lo[0]/dx);i<=Math.ceil(hi[0]/dx);i++)for(let j=Math.floor(lo[1]/dy)-1;j<=Math.ceil(hi[1]/dy)+1;j++){
  const x=i*dx,y=(j+(Math.abs(i)%2)/2)*dy;
  if(!pts.some(p=>Math.hypot(x-p[0],y-p[1])<=b))continue;
  const ring=Array.from({length:6},(_,k)=>inverse([x+r*Math.cos(k*Math.PI/3),y+r*Math.sin(k*Math.PI/3)]));ring.push(ring[0]);
  features.push({type:"Feature",id:c.id+"-"+i+"-"+j,properties:{footprint:c.id+"-"+c.year},geometry:{type:"Polygon",coordinates:[ring]}});
 }
 const data={type:"FeatureCollection",metadata:{title:c.title,period:{start:c.start,end:c.end,precision:c.precision},source:"Owner-provided photo map screenshot; "+c.photos+" photos shown, individual GPS records unavailable.",method:"Visually sampled colored patch centers; approximate north-up Web Mercator fit to visible place references; independent generalized hexagonal cells. No connecting routes or photo densities inferred.",accuracy:"Approximate coverage, not GPS or a measured visited area. Label placements, shoreline and screenshot heatmap blur introduce uncertainty; coastal cells may overlap water.",georeferenceConfidence:c.approximate?"Low: two approximate site/landmark references; no independent accuracy validation.":"Approximate: five place-label references; no independent accuracy validation.",gridRadiusMeters:r,traceBufferMeters:b,controlFitRmseMeters:c.approximate?null:Math.round(Math.sqrt(errors.reduce((s,v)=>s+v*v,0)/errors.length)),controlPoints:c.controls.map(([name,x,y,lon,lat,source])=>({name,pixel:[x,y],coordinates:[lon,lat],source})),screenshotSize:[709,1536],patchCenters:c.patches},features};
 const target=path.join(__dirname,"../data/footprints/"+c.id+"-"+c.year+".geojson");
 fs.writeFileSync(target,JSON.stringify(data)+"\n");
 console.log(c.id,features.length+" cells",c.approximate?"two-control fit; unvalidated":data.metadata.controlFitRmseMeters+" m control fit RMSE");
}
