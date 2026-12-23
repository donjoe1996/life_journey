"use strict";
const fs=require("node:fs"),path=require("node:path");
const R=6378137,rad=Math.PI/180;
const merc=(lon,lat)=>[R*lon*rad,R*Math.asinh(Math.tan(lat*rad))];
const inv=([x,y])=>[x/R/rad,Math.atan(Math.sinh(y/R))/rad].map(v=>Number(v.toFixed(5)));
// Label centres in the supplied 709 x 1536 north-up screenshot. The text
// positions are not surveyed ground control points; document their uncertainty.
const controls=[
 ["Batu",166,602,112.52833,-7.87,"https://www.geonames.org/1649824/batu.html"],
 ["Lawang",509,490,112.6947,-7.8353,"https://www.geonames.org/1638284/lawang.html"],
 ["Singosari",448,622,112.6658,-7.8924,"https://www.geonames.org/1626899/singosari.html"],
 ["Malang",374,777,112.6304,-7.9797,"https://www.geonames.org/1636722/malang.html"],
 ["Kepanjen",241,1127,112.5727,-8.1303,"https://www.geonames.org/1640296/kepanjen.html"],
 ["Prigen",364,210,112.64062,-7.68056,"https://mapcarta.com/15606976"],
 ["Bangil",676,16,112.7845,-7.5976,"https://mapcarta.com/15646316"],
 ["Gondanglegi",394,1238,112.63807,-8.17694,"https://mapcarta.com/N1308670687"]
];
const patches=[[532,24],[148,462],[402,475],[153,574],[205,574],[208,634],[441,608],[309,727],[297,760],[334,762],[364,721],[429,718],[334,799],[351,782],[374,796],[289,1198]];
const xy=controls.map(p=>merc(p[3],p[4])),mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const mx=mean(controls.map(p=>p[1])),my=mean(controls.map(p=>p[2])),mX=mean(xy.map(p=>p[0])),mY=mean(xy.map(p=>p[1]));
// Constrain fit to one metres-per-pixel scale and north-up orientation.
const scale=controls.reduce((s,p,i)=>s+(p[1]-mx)*(xy[i][0]-mX)-(p[2]-my)*(xy[i][1]-mY),0)/controls.reduce((s,p)=>s+(p[1]-mx)**2+(p[2]-my)**2,0);
const project=([x,y])=>[mX+scale*(x-mx),mY-scale*(y-my)];
const rmse=Math.sqrt(mean(controls.map((p,i)=>{const q=project([p[1],p[2]]);return (q[0]-xy[i][0])**2+(q[1]-xy[i][1])**2;})));
const pts=patches.map(project),r=750,buffer=1500,dx=1.5*r,dy=Math.sqrt(3)*r;
const lo=[Math.min(...pts.map(p=>p[0]))-buffer,Math.min(...pts.map(p=>p[1]))-buffer],hi=[Math.max(...pts.map(p=>p[0]))+buffer,Math.max(...pts.map(p=>p[1]))+buffer];
const features=[];
for(let i=Math.floor(lo[0]/dx);i<=Math.ceil(hi[0]/dx);i++)for(let j=Math.floor(lo[1]/dy)-1;j<=Math.ceil(hi[1]/dy)+1;j++){
 const x=i*dx,y=(j+(Math.abs(i)%2)/2)*dy;
 if(!pts.some(p=>Math.hypot(x-p[0],y-p[1])<=buffer))continue;
 const ring=Array.from({length:6},(_,k)=>inv([x+r*Math.cos(k*Math.PI/3),y+r*Math.sin(k*Math.PI/3)]));ring.push(ring[0]);
 features.push({type:"Feature",id:"malang-"+i+"-"+j,properties:{footprint:"malang-2017-2026"},geometry:{type:"Polygon",coordinates:[ring]}});
}
const data={type:"FeatureCollection",metadata:{title:"Malang footprint",period:{start:"2017-12",end:"2026-03",precision:"month"},source:"Owner-provided Google Photos map screenshot: 384 photos shown; individual GPS records unavailable.",method:"Visually sampled 16 patch centres, including outlying visible patches. North-up Web Mercator least-squares fit constrained to a single scale using eight approximate town-label references; generalized independent hexagonal cells. No connecting routes or per-cell photo counts inferred.",accuracy:"Approximate coverage, not GPS or a measured visited area. Label placement and screenshot heatmap blur introduce uncertainty. The control-fit RMSE is alignment consistency, not independently validated positional accuracy.",georeferenceConfidence:"Approximate: eight place-label controls; no independent validation.",gridRadiusMeters:r,traceBufferMeters:buffer,controlFitRmseMeters:Math.round(rmse),mercatorMetersPerPixel:Number(scale.toFixed(3)),controlPoints:controls.map(([name,x,y,lon,lat,source])=>({name,pixel:[x,y],coordinates:[lon,lat],source})),screenshotSize:[709,1536],patchCenters:patches},features};
fs.writeFileSync(path.join(__dirname,"../data/footprints/malang-2017-2026.geojson"),JSON.stringify(data)+"\n");
console.log("Malang:",features.length,"cells; control fit RMSE",Math.round(rmse),"m");
