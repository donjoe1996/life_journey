"use strict";
// Reproducible, coarsened digitization of the owner's supplied 709x1536
// photo-map screenshot. Pixel traces are coverage hints, NOT GPS routes.
const fs=require("node:fs"),path=require("node:path");
const controls=[
 ["Kuala Lumpur",290,263,101.687,3.141,"https://www.geonames.org/MY/largest-cities-in-malaysia.html"],
 ["Johor Bahru",673,570,103.758,1.466,"https://www.geonames.org/MY/largest-cities-in-malaysia.html"],
 ["Pekanbaru",246,749,101.44167,0.51667,"https://www.geonames.org/1631761/pekanbaru.html"],
 ["Padang",45,1018,100.35427,-0.94924,"https://www.geonames.org/1633419/padang.html"],
 ["Payakumbuh",95,882,100.63340,-0.21590,"https://www.geonames.org/1631905"],
 ["Rengat",448,914,102.54810,-0.37546,"https://www.geonames.org/1629708/rengat.html"],
 ["Tembilahan",559,905,103.16030,-0.32270,"https://www.geonames.org/1624219/tembilahan.html"]
];
const R=6378137,rad=Math.PI/180;
const merc=(lon,lat)=>[R*lon*rad,R*Math.asinh(Math.tan(lat*rad))];
const inverse=([x,y])=>[x/R/rad,Math.atan(Math.sinh(y/R))/rad].map(v=>Number(v.toFixed(5)));
function fit(xs,ys){
  const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const xm=mean(xs),ym=mean(ys),slope=xs.reduce((s,v,i)=>s+(v-xm)*(ys[i]-ym),0)/xs.reduce((s,v)=>s+(v-xm)**2,0);
  return [ym-slope*xm,slope];
}
const xy=controls.map(c=>merc(c[3],c[4]));
const [ax,bx]=fit(controls.map(c=>c[1]),xy.map(p=>p[0]));
const [ay,by]=fit(controls.map(c=>c[2]),xy.map(p=>p[1]));
const project=([x,y])=>[ax+bx*x,ay+by*y];
const residuals=controls.map((c,i)=>{const p=project([c[1],c[2]]);return Math.hypot(p[0]-xy[i][0],p[1]-xy[i][1]);});
// Only visually colored coverage patches in the screenshot, kept as separate
// strands. We never interpolate between separate marks or infer travel order.
const traces=[
 [[217,674],[196,662],[177,666],[149,675],[159,649],[136,633],[124,613],[124,594],[158,577],[197,558],[200,551],[179,537],[153,528],[153,491],[170,491],[201,503],[227,510]],
 [[248,515],[249,473],[268,478],[288,490],[310,510]],
 [[344,545],[365,556],[398,566],[389,580],[369,599],[357,617],[350,651],[341,686],[322,697],[302,709],[284,721]],
 [[339,693],[332,727],[321,747],[319,768],[298,779],[270,790],[247,789]],
 [[247,749]],[[372,774],[351,772],[330,783],[301,799],[270,806]],
 [[385,666],[406,650],[423,634],[427,659],[443,678],[469,686],[494,691],[522,704],[536,722],[524,744]],
 [[575,741],[572,759],[577,787]],
 [[119,813],[141,819],[170,823],[197,823]],[[120,828],[123,854]],[[235,815]],
 [[253,828],[249,853],[234,874],[216,890],[208,919],[193,938],[175,961],[149,971],[118,998]],
 [[315,847]],[[350,865]],[[436,872]],
 [[400,808],[423,818],[455,826]],
 [[310,884],[305,912],[295,941],[292,960]],
 [[319,951],[328,979],[327,1006],[326,1033],[304,1033],[286,1032]],
 [[188,1014]],[[231,1019]],
 [[420,906],[445,932],[474,961],[499,980],[513,969],[531,958],[552,968],[575,982],[587,951],[586,930],[566,932]],
 [[447,921],[471,931],[498,928],[529,913],[544,892],[558,870],[567,857]]
];
const lines=traces.map(line=>line.map(project));
const segments=lines.flatMap(line=>line.length===1?[[line[0],line[0]]]:line.slice(1).map((p,i)=>[line[i],p]));
function distance([x,y],[[a,b],[c,d]]){
  const dx=c-a,dy=d-b,den=dx*dx+dy*dy,t=den?Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/den)):0;
  return Math.hypot(x-a-t*dx,y-b-t*dy);
}
const radius=5000,buffer=8000,dx=1.5*radius,dy=Math.sqrt(3)*radius;
const pts=lines.flat(),lo=[Math.min(...pts.map(p=>p[0]))-buffer,Math.min(...pts.map(p=>p[1]))-buffer],hi=[Math.max(...pts.map(p=>p[0]))+buffer,Math.max(...pts.map(p=>p[1]))+buffer];
const features=[];
for(let i=Math.floor(lo[0]/dx);i<=Math.ceil(hi[0]/dx);i++){
  for(let j=Math.floor(lo[1]/dy)-1;j<=Math.ceil(hi[1]/dy)+1;j++){
    const x=i*dx,y=(j+(Math.abs(i)%2)/2)*dy;
    if(!segments.some(seg=>distance([x,y],seg)<=buffer))continue;
    const ring=Array.from({length:6},(_,k)=>inverse([x+radius*Math.cos(k*Math.PI/3),y+radius*Math.sin(k*Math.PI/3)]));ring.push(ring[0]);
    features.push({type:"Feature",id:"sumatra-"+i+"-"+j,properties:{footprint:"sumatra-2020-2023"},geometry:{type:"Polygon",coordinates:[ring]}});
  }
}
const data={type:"FeatureCollection",metadata:{title:"Sumatra footprint",period:{start:"2020-12",end:"2023-04",precision:"month"},source:"Owner-provided photo map screenshot (1,171 photos indicated; individual GPS records not available)",method:"Manual tracing of visible colored patches; north-up Web Mercator fit to seven city markers; 5 km-radius hexagonal cells with centers within 8 km of traces; no route order or density inferred.",accuracy:"Approximate regional footprint, not recorded GPS or a measured visited area.",gridRadiusMeters:radius,traceBufferMeters:buffer,controlFitRmseMeters:Math.round(Math.sqrt(residuals.reduce((s,v)=>s+v*v,0)/residuals.length)),controlPoints:controls.map(([name,x,y,lon,lat,source])=>({name,pixel:[x,y],coordinates:[lon,lat],source}))},features};
const target=path.join(__dirname,"../data/footprints/sumatra-2020-2023.geojson");
fs.writeFileSync(target,JSON.stringify(data)+"\n");
console.log(features.length+" approximate cells; control fit RMSE "+data.metadata.controlFitRmseMeters+" m");
