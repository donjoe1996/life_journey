"use strict";
const $=id=>document.getElementById(id);
let file=null, previewURL=null, source="Manually provided by the owner", map=null, marker=null, index=null, generated=null, selectionToken=0;
function val(id){return $(id).value.trim();}
function recordCoords(){const lat=val("lat"),lon=val("lon");if(!lat||!lon)return null;const c=[Number(lon),Number(lat)];return Number.isFinite(c[0])&&Number.isFinite(c[1])&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90?c:null;}
function showPoint(fly=false){const c=recordCoords();if(!map||!c)return;if(!marker)marker=new maplibregl.Marker().setLngLat(c).addTo(map);else marker.setLngLat(c);if(fly)map.flyTo({center:c,zoom:12,pitch:45});}
function setCoords(lat,lon,how){$("lat").value=lat;$("lon").value=lon;source=how;$("accuracy").selectedIndex=how==="EXIF GPS"?2:0;showPoint(true);}
function pad(n){return String(n).padStart(2,"0");}
async function choosePhoto(next){
  if(!next)return;
  const token=++selectionToken;file=next;generated=null;$("exports").hidden=true;$("confirm").checked=false;
  if(previewURL)URL.revokeObjectURL(previewURL);previewURL=URL.createObjectURL(file);$("preview").src=previewURL;$("preview").hidden=false;
  for(const id of ["lat","lon","date","time","zone","elevation","elevation-source"])$(id).value="";
  source="Manually provided by the owner";$("accuracy").selectedIndex=0;
  if(marker){marker.remove();marker=null;}
  if(!$("title").value)$("title").value=next.name.replace(/\.[^.]+$/,"");
  if(!$("id").value)$("id").value=next.name.toLowerCase().replace(/\.[^.]+$/,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  $("exif-status").textContent="Reading metadata…";
  try{
    if(!window.exifr)throw Error("EXIF reader unavailable");
    const [gps,exif]=await Promise.all([exifr.gps(next).catch(()=>null),exifr.parse(next,{reviveValues:false}).catch(()=>null)]);
    if(token!==selectionToken)return;
    if(Number.isFinite(gps?.latitude)&&Number.isFinite(gps?.longitude))setCoords(gps.latitude,gps.longitude,"EXIF GPS");
    const dt=String(exif?.DateTimeOriginal||"").match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}:\d{2}:\d{2})/);
    if(dt){$("date").value=dt.slice(1,4).join("-");$("time").value=dt[4];}
    if(exif?.OffsetTimeOriginal)$("zone").value=String(exif.OffsetTimeOriginal);
    $("exif-status").textContent=(gps?"GPS found. ":"GPS not available. ")+(dt?"Capture time found.":"Enter capture time if known.");
  }catch(e){if(token===selectionToken)$("exif-status").textContent="Metadata unavailable; enter coordinates and date manually.";}
}
$("file").onchange=()=>choosePhoto($("file").files[0]);
$("drop").ondragover=e=>{e.preventDefault();};
$("drop").ondrop=e=>{e.preventDefault();choosePhoto(e.dataTransfer.files[0]);};
for(const id of ["lat","lon"])$(id).addEventListener("change",()=>{source="Manually provided by the owner";$("accuracy").selectedIndex=0;showPoint(true);});
async function optimize(input){
  const bmp=await createImageBitmap(input);
  const ratio=Math.min(1,1600/Math.max(bmp.width,bmp.height));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bmp.width*ratio));canvas.height=Math.max(1,Math.round(bmp.height*ratio));
  canvas.getContext("2d").drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",0.88));
  if(!blob||blob.type!=="image/webp")throw Error("This browser cannot export WebP.");return blob;
}
function download(blob,name){const href=URL.createObjectURL(blob);const a=document.createElement("a");a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),2000);}
const jsonBlob=obj=>new Blob([JSON.stringify(obj,null,2)+"\n"],{type:"application/json"});
$("editor").onsubmit=async e=>{
 e.preventDefault();$("exports").hidden=true;
 try{
  if(!file)throw Error("Select a photo first.");
  const c=recordCoords();if(!c)throw Error("Enter valid latitude and longitude.");
  index=await MemoryStore.loadIndex();
  const id=val("id");const catalog=await MemoryStore.load();if(catalog.features.some(f=>f.id===id))throw Error("This memory ID already exists.");
  if(val("time")&&!val("date"))throw Error("Enter a date when recording a capture time.");
  const record={schemaVersion:1,type:"Feature",id,geometry:{type:"Point",coordinates:c},properties:{id,title:val("title"),place:val("place"),photo:"assets/photos/"+id+".webp",alt:val("alt"),note:val("note"),locationSource:source,locationAccuracy:val("accuracy"),capture:{date:val("date")||null,time:val("time")||null,timezone:val("zone")||null,precision:val("time")?"time":val("date")?"day":"unknown"},terrain:{elevationMeters:val("elevation")?Number(val("elevation")):null,elevationSource:val("elevation-source")||null,verticalDatum:null},view:{zoom:12.5,pitch:60,bearing:24,exaggeration:1}}};
  const paths=MemoryStore.expectedPaths(record);
  record.properties.photo=paths.photo;
  if(index.memories.includes(paths.record)||catalog.features.some(f=>f.properties.photo===paths.photo))throw Error("Filename already exists. Choose a different memory ID.");
  MemoryStore.validate(record);
  const image=await optimize(file);generated={record,image,paths,index:{...index,memories:[...index.memories,paths.record].sort()}};
  $("output").textContent=JSON.stringify(record,null,2);$("result").textContent="Files prepared locally with matching date-first filenames. Review before committing."; $("exports").hidden=false;
 }catch(error){$("result").textContent=error.message;}
};
$("download-image").onclick=()=>generated&&download(generated.image,generated.paths.stem+".webp");
$("download-record").onclick=()=>generated&&download(jsonBlob(generated.record),generated.paths.stem+".json");
$("download-index").onclick=()=>generated&&download(jsonBlob(generated.index),"index.json");
(async()=>{try{
 if(!window.maplibregl)throw Error();
 const r=await fetch("https://tiles.openfreemap.org/styles/liberty");if(!r.ok)throw Error();
 const style=await r.json();style.sources.elevation={type:"raster-dem",tiles:["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],tileSize:256,maxzoom:15,encoding:"terrarium",attribution:'<a href="https://www.mapzen.com/blog/terrain-tile-service/">Mapzen Terrain Tiles</a>'};style.terrain={source:"elevation",exaggeration:1};
 map=new maplibregl.Map({container:"picker-map",style,center:[116.44,-8.39],zoom:8,pitch:45,maxPitch:75});
 map.addControl(new maplibregl.NavigationControl());
 map.on("click",e=>setCoords(e.lngLat.lat,e.lngLat.lng,"Manually selected on terrain"));showPoint();
}catch(e){$("map-message").textContent="Terrain unavailable; enter latitude and longitude manually.";}})();
