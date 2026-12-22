"use strict";
const $ = id => document.getElementById(id);
const defaultView = {zoom:12.5,pitch:60,bearing:24,exaggeration:1};
const memoryView = f => ({...defaultView,...f?.properties.view});
let features=[], selected, map, is3D=true, markers=[], ready=false, toastTimer;
const zeroPadding={top:0,bottom:0,left:0,right:0};
let overview=true, currentView="chronicle", catalog, mapLoading=false, galleryScroll=0;
let footprintData=null,footprintVisible=false,footprintPending=false,footprintRequested=false;
const FOOTPRINT_SOURCE="sumatra-footprint",FOOTPRINT_LAYER="sumatra-footprint-fill";
let orbitToken=0,orbitListener=null,rotating=false;
let orbitZoomTarget=null,orbitHeld=false,pinchActive=false,orbitResumeTimer;

const captureKey = f => [f.properties.capture?.date, f.properties.capture?.time].filter(Boolean).join("T");
const dateLabel = f => { const c=f.properties.capture; return c?.date ? [c.date,c.time,c.timezone].filter(Boolean).join(" ")+(c.source==="filename"?" (filename-derived)":c.source==="video-file-creation"?" (file date; unverified)":"") : "Date unknown"; };
const status = message => { $("map-status").textContent=message; $("map-status").hidden=!message; };
function toast(message){clearTimeout(toastTimer);$("toast").textContent=message;$("toast").hidden=false;toastTimer=setTimeout(()=>$("toast").hidden=true,3000);}
function sortedFeatures(){return [...features].sort((a,b)=>captureKey(b).localeCompare(captureKey(a)));}
// Geographic buffer, not viewport padding: spherical Earth, 50 km.
const OVERVIEW_BUFFER_KM=50;
function catalogBounds(items, bufferKm=OVERVIEW_BUFFER_KM){
  if(!items.length)return null;
  const rad=Math.PI/180, d=bufferKm/6371.0088, mercatorLimit=85.05112878;
  let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
  for(const item of items){
    const [lon,lat]=item.geometry.coordinates;
    const latRad=lat*rad;
    const deltaLon=Math.abs(latRad)+d>=Math.PI/2?180:Math.asin(Math.sin(d)/Math.cos(latRad))/rad;
    west=Math.min(west,lon-deltaLon);east=Math.max(east,lon+deltaLon);
    south=Math.min(south,lat-d/rad);north=Math.max(north,lat+d/rad);
  }
  // Use a conservative world-width view if the buffer crosses the dateline.
  if(west < -180 || east > 180){west=-180;east=180;}
  return [[west,Math.max(-mercatorLimit,Math.min(mercatorLimit,south))],[east,Math.max(-mercatorLimit,Math.min(mercatorLimit,north))]];
}
function overviewPadding(){
  const canvas=map.getContainer(),w=canvas.clientWidth,h=canvas.clientHeight;
  const x=Math.max(12,Math.min(64,Math.floor(w/6)));
  return {left:x,right:x,top:Math.max(12,Math.min(88,Math.floor(h/4))),bottom:Math.max(12,Math.min(56,Math.floor(h/6)))};
}
function fitAll(duration=700){
  if(!ready||!features.length||currentView!=="explore")return;
  overview=true;
  stopOrbit(true);
  const url=new URL(location.href);url.searchParams.delete("memory");url.searchParams.delete("footprint");url.searchParams.set("view","map");history.replaceState(null,"",url);
  const bounds=catalogBounds(features);
  map.stop();
  // A north-up overview keeps the whole bounding box in frame. Terrain remains enabled.
  map.jumpTo({pitch:0,bearing:0,padding:zeroPadding});
  map.fitBounds(bounds,{padding:overviewPadding(),maxZoom:12.5,bearing:0,pitch:0,duration});
}
function footprintBounds(data){
  // Reuse the same WGS84 50 km extent calculation on the coverage vertices.
  const vertices=data.features.flatMap(f=>f.geometry.coordinates[0].map(coordinates=>({geometry:{coordinates}})));
  return catalogBounds(vertices);
}
function fitFootprint(){
  if(!ready||!footprintVisible||!footprintData||currentView!=="explore")return;
  overview=true;stopOrbit(true);
  const url=new URL(location.href);url.searchParams.delete("memory");url.searchParams.set("view","map");url.searchParams.set("footprint","sumatra");history.replaceState(null,"",url);
  map.jumpTo({pitch:0,bearing:0,padding:zeroPadding});
  map.fitBounds(footprintBounds(footprintData),{padding:overviewPadding(),maxZoom:10,pitch:0,bearing:0,duration:700});
}
function footprintUI(){
  $("sumatra-footprint").setAttribute("aria-pressed",String(footprintVisible));
  $("sumatra-footprint").textContent=footprintPending?"Loading footprint…":footprintRequested?"Waiting for map…":footprintVisible?"Hide footprint":"Sumatra footprint";
  $("sumatra-footprint").disabled=false;
  $("sumatra-footprint").setAttribute("aria-busy",String(footprintPending||footprintRequested));
  $("footprint-legend").hidden=!footprintVisible;
}
async function showFootprint(focus=true){
  if(footprintPending)return;
  if(!ready){
    footprintRequested=true;footprintUI();
    if(catalog&&!mapLoading&&!map)navigate("explore");
    return;
  }
  footprintRequested=false;
  if(footprintVisible){if(focus)fitFootprint();return;}
  footprintPending=true;footprintUI();
  const initialUrl=location.href;
  try{
    if(!footprintData){
      const response=await fetch("./data/footprints/sumatra-2020-2023.geojson",{signal:globalThis.AbortSignal?.timeout?.(15000)});
      if(!response.ok)throw Error("Footprint unavailable");
      const data=await response.json();
      if(data.type!=="FeatureCollection"||!data.features.length||!data.features.every(f=>f.geometry.type==="Polygon"))throw Error("Invalid footprint data");
      footprintData=data;
    }
    if(!map.getSource(FOOTPRINT_SOURCE)){
      map.addSource(FOOTPRINT_SOURCE,{type:"geojson",data:footprintData});
    }
    // A failed layer addition may leave the source behind; retry the layer independently.
    if(!map.getLayer(FOOTPRINT_LAYER)){
      // Place the overlay under basemap labels. Photo DOM markers remain on top.
      const symbol=map.getStyle().layers.find(l=>l.type==="symbol")?.id;
      map.addLayer({id:FOOTPRINT_LAYER,type:"fill",source:FOOTPRINT_SOURCE,paint:{
        "fill-color":"#c5a34f","fill-opacity":["interpolate",["linear"],["zoom"],3,0.72,8,0.43,13,0.19],
        "fill-outline-color":"#a18038","fill-antialias":true
      }},symbol);
    }
    map.setLayoutProperty(FOOTPRINT_LAYER,"visibility","visible");
    footprintVisible=true;
    if(currentView==="explore"&&initialUrl===location.href){
      const url=new URL(location.href);url.searchParams.set("footprint","sumatra");history.replaceState(null,"",url);
      if(focus)fitFootprint();
    }
  }catch(error){toast("Could not load the Sumatra footprint. Tap to retry.");console.warn(error);}
  finally{footprintPending=false;footprintUI();}
}
function hideFootprint(){
  if(map?.getLayer(FOOTPRINT_LAYER))map.setLayoutProperty(FOOTPRINT_LAYER,"visibility","none");
  footprintVisible=false;footprintUI();
  const url=new URL(location.href);url.searchParams.delete("footprint");history.replaceState(null,"",url);
}
function updateOrbitControl(){
  const button=$("orbit");
  button.hidden=!ready||overview||!is3D;
  button.textContent=rotating?"Pause rotation":"Rotate";
  button.setAttribute("aria-pressed",String(rotating));
}
function clearOrbitStep(){
  orbitToken++;
  if(map&&orbitListener){map.off("moveend",orbitListener);orbitListener=null;}
}
function stopOrbit(stopCamera=false){
  clearOrbitStep();
  rotating=false;orbitZoomTarget=null;orbitHeld=false;pinchActive=false;
  clearTimeout(orbitResumeTimer);
  if(stopCamera&&map)map.stop();
  updateOrbitControl();
}
function nextOrbitQuarter(token,f){
  if(token!==orbitToken||!rotating||orbitHeld||!is3D||overview||selected!==f)return;
  const v=memoryView(f);
  orbitListener=()=>{
    orbitListener=null;
    requestAnimationFrame(()=>nextOrbitQuarter(token,f));
  };
  map.once("moveend",orbitListener);
  map.easeTo({center:f.geometry.coordinates,pitch:v.pitch,bearing:map.getBearing()+90,duration:9000,easing:t=>t,essential:true});
}
// Zoom and bearing share one camera animation while the orbit is active.
function zoomDuringOrbit(delta){
  if(!rotating||!is3D||overview||!selected)return false;
  const target=Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),(orbitZoomTarget??map.getZoom())+delta));
  clearOrbitStep();clearTimeout(orbitResumeTimer);orbitHeld=false;pinchActive=false;
  orbitZoomTarget=target;
  map.stop();
  const token=orbitToken,f=selected,v=memoryView(f);
  orbitListener=()=>{
    orbitListener=null;orbitZoomTarget=null;
    requestAnimationFrame(()=>nextOrbitQuarter(token,f));
  };
  map.once("moveend",orbitListener);
  // 3.5 degrees over 350 ms matches the normal 10 degrees/second orbit speed.
  map.easeTo({center:f.geometry.coordinates,zoom:target,pitch:v.pitch,bearing:map.getBearing()+3.5,duration:350,easing:t=>t,essential:true});
  return true;
}
// Pinch uses MapLibre's native gesture. Keep the orbit enabled and resume once
// both fingers have finished and native zoom/inertia is complete.
function holdOrbitForPinch(){
  if(!rotating)return;
  pinchActive=true;
  if(orbitHeld)return;
  clearOrbitStep();orbitZoomTarget=null;orbitHeld=true;
  clearTimeout(orbitResumeTimer);map.stop();
}
function resumeOrbitAfterPinch(){
  if(!rotating||!orbitHeld||pinchActive)return;
  clearTimeout(orbitResumeTimer);
  const token=orbitToken;
  orbitResumeTimer=setTimeout(()=>{
    if(token!==orbitToken||!rotating||!orbitHeld||pinchActive)return;
    if(map.isMoving()||map.isZooming()){resumeOrbitAfterPinch();return;}
    orbitHeld=false;nextOrbitQuarter(token,selected);
  },100);
}
function wireOrbitGestures(){
  const container=map.getContainer();
  const consumed=e=>{e.preventDefault();e.stopImmediatePropagation();};
  container.addEventListener("wheel",e=>{
    if(!rotating)return;
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?container.clientHeight:1);
    const delta=Math.max(-0.8,Math.min(0.8,-pixels*0.005));
    if(delta&&zoomDuringOrbit(delta))consumed(e);
  },{capture:true,passive:false});
  container.addEventListener("click",e=>{
    const control=e.target.closest?.(".maplibregl-ctrl-zoom-in,.maplibregl-ctrl-zoom-out");
    if(control&&zoomDuringOrbit(control.classList.contains("maplibregl-ctrl-zoom-in")?1:-1))consumed(e);
  },true);
  container.addEventListener("dblclick",e=>{
    if(e.target.closest?.(".photo-marker,.maplibregl-ctrl"))return;
    if(zoomDuringOrbit(e.shiftKey?-1:1))consumed(e);
  },true);
  container.addEventListener("keydown",e=>{
    if(["+","=","Add","-","_","Subtract"].includes(e.key)&&zoomDuringOrbit(["+","=","Add"].includes(e.key)?1:-1)){consumed(e);return;}
    if(rotating&&["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key))stopOrbit(true);
  },true);
  container.addEventListener("touchstart",e=>{if(e.touches.length>=2)holdOrbitForPinch();},{capture:true,passive:true});
  for(const event of ["touchend","touchcancel"])container.addEventListener(event,e=>{
    if(e.touches.length<2&&pinchActive){pinchActive=false;resumeOrbitAfterPinch();}
  },{capture:true,passive:true});
  // Manual pan/rotation still stops the orbit, not normal zoom.
  map.on("dragstart",()=>{if(rotating&&!orbitHeld)stopOrbit(false);});
  for(const event of ["rotatestart","pitchstart"])map.on(event,e=>{if(rotating&&!orbitHeld&&e.originalEvent)stopOrbit(false);});
  map.on("zoomend",resumeOrbitAfterPinch);
}
function locate(f=selected,forceOrbit=false){
  if(!f||!ready||currentView!=="explore")return;
  stopOrbit(true);
  overview=false;
  const url=new URL(location.href);url.searchParams.set("memory",f.properties.id);url.searchParams.delete("view");history.replaceState(null,"",url);
  const v=memoryView(f);
  const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const shouldOrbit=is3D&&(forceOrbit||!reduced);
  if(shouldOrbit){
    rotating=true;
    const token=orbitToken;
    orbitListener=()=>{
      orbitListener=null;
      requestAnimationFrame(()=>nextOrbitQuarter(token,f));
    };
    map.once("moveend",orbitListener);
  }
  updateOrbitControl();
  map.flyTo({center:f.geometry.coordinates,zoom:v.zoom,pitch:is3D?v.pitch:0,bearing:is3D?v.bearing:0,padding:zeroPadding,duration:1000,essential:false});
}
function panel(mode){
  const explore=mode==="explore", changed=currentView!==mode;
  if(changed&&explore)galleryScroll=window.scrollY;
  currentView=mode;
  document.body.dataset.view=mode;
  $("explore").setAttribute("aria-pressed",String(explore));
  $("chronicle").setAttribute("aria-pressed",String(!explore));
  if(!explore){
    footprintRequested=false;footprintUI();
    stopOrbit(true);
    if(changed)requestAnimationFrame(()=>{if(currentView==="chronicle")window.scrollTo(0,galleryScroll);});
  }else if(changed){
    window.scrollTo(0,0);
    if(map)map.resize();
  }
}
function navigate(mode, f=null, push=true){
  if(!catalog)return;
  const existing=new URL(location.href),url=new URL(existing);
  url.searchParams.delete("memory");url.searchParams.delete("view");
  if(mode==="chronicle")url.searchParams.delete("footprint");
  if(mode==="explore"){
    if(f)url.searchParams.set("memory",f.properties.id);
    else url.searchParams.set("view","map");
  }
  if(push&&url.href!==existing.href)history.pushState(null,"",url);
  if(mode==="chronicle"){panel(mode);return;}
  overview=!f;
  if(f)select(f,false,false);
  panel(mode);
  if(ready){
    map.resize();
    if(f)locate(f);else fitAll();
    if(url.searchParams.get("footprint")==="sumatra")showFootprint(!f);
  }
  else if(!mapLoading&&!map){mapLoading=true;initMap(catalog).finally(()=>{mapLoading=false;});}
}
function routeFromUrl(push=false){
  const params=new URLSearchParams(location.search);
  const linked=features.find(f=>f.properties.id===params.get("memory"));
  navigate(linked||params.get("view")==="map"||params.get("footprint")==="sumatra"?"explore":"chronicle",linked||null,push);
}
function select(f,fly=false,writeLink=true){
  selected=f;const p=f.properties,[lon,lat]=f.geometry.coordinates;
  $("title").textContent=p.title;$("place").textContent=p.place;
  $("photo").src=p.photo;$("photo").alt=p.alt;
  const video=p.media?.type==="video";
  $("photo-open").setAttribute("aria-label",video?"Play video":"Open full photo");
  $("video-badge").hidden=!video;
  $("date").textContent=dateLabel(f);
  $("coordinates").textContent=lat.toFixed(6)+", "+lon.toFixed(6);
  $("note").textContent=p.note||"";$("note").hidden=!p.note;
  $("accuracy").textContent=p.locationAccuracy+" · "+p.locationSource;
  $("memory-count").textContent="Memory "+(features.indexOf(f)+1)+" of "+features.length;
  if(writeLink){overview=false;const url=new URL(location.href);url.searchParams.set("memory",p.id);url.searchParams.delete("view");history.replaceState(null,"",url);}
  document.querySelectorAll("[data-memory]").forEach(el=>{const active=el.dataset.memory===p.id;el.classList.toggle("selected",active);el.setAttribute("aria-pressed",String(active));});
  if(fly)locate(f);
}
// Concise display dates leave capture provenance in the full memory detail.
function compactDate(f){
  const date=f.properties.capture?.date;
  if(!date)return "Undated";
  const parsed=new Date(date+"T00:00:00Z");
  return Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).format(parsed):date;
}
function renderChronicle(){
  $("entries").replaceChildren();$("timeline-items").replaceChildren();
  for(const f of sortedFeatures()){
    const p=f.properties,isVideo=p.media?.type==="video";
    for(const [parent,detail] of [[$("entries"),true],[$("timeline-items"),false]]){
      const btn=document.createElement("button");btn.className=detail?"chronicle-card":"timeline-card";btn.dataset.memory=p.id;btn.setAttribute("aria-pressed","false");
      btn.setAttribute("aria-label",p.title+" · "+dateLabel(f)+" · "+p.place+(isVideo?" · Video":""));
      btn.title=p.title+" · "+dateLabel(f)+" · "+p.place;
      const thumb=document.createElement("span");thumb.className="memory-thumb";
      const img=document.createElement("img");img.src=p.photo;img.alt="";img.loading="lazy";img.decoding="async";thumb.append(img);
      if(isVideo){const play=document.createElement("span");play.className="thumb-play";play.textContent="▶";play.setAttribute("aria-hidden","true");thumb.append(play);}
      const label=document.createElement("span");label.className="memory-copy";
      const title=document.createElement("span");title.className="memory-title";title.textContent=p.title;
      const date=document.createElement("span");date.className="memory-date";date.textContent=compactDate(f);
      label.append(title,date);
      if(detail){const place=document.createElement("span");place.className="memory-place";place.textContent=p.place;label.append(place);}
      if(detail){
        const arrow=document.createElement("span");arrow.className="card-map-link";arrow.setAttribute("aria-hidden","true");arrow.textContent="Map ↗";label.append(arrow);
      }
      btn.append(thumb,label);btn.addEventListener("click",()=>navigate("explore",f));
      if(detail){const li=document.createElement("li");li.append(btn);parent.append(li);}else parent.append(btn);
    }
  }
  $("timeline-summary").textContent=features.length===1?"1 memory":features.length+" memories";
  $("chronicle-summary").textContent=$("timeline-summary").textContent;
}
function terrain(){return {source:"elevation",exaggeration:Number($("z").value)};}
function refreshMarkers(){
  if(!ready)return;
  // One viewport-aligned DOM marker per coordinate: the dot is its true center,
  // and its thumbnail is a child positioned directly above that dot.
  const close=map.getZoom()>=11;
  if(!markers.length){
    for(const f of features){
      const btn=document.createElement("button");btn.className="photo-marker";btn.dataset.memory=f.properties.id;
      btn.setAttribute("aria-label","Locate "+f.properties.title);
      const active=f===selected;btn.setAttribute("aria-pressed",String(active));btn.classList.toggle("selected",active);
      const card=document.createElement("span");card.className="marker-card"+(f.properties.media?.type==="video"?" video-marker":"");
      const img=document.createElement("img");img.src=f.properties.photo;img.alt="";img.loading="lazy";card.append(img);btn.append(card);
      btn.addEventListener("click",event=>{event.stopPropagation();navigate("explore",f);});
      markers.push(new maplibregl.Marker({element:btn,anchor:"center",offset:[0,0],pitchAlignment:"viewport",rotationAlignment:"viewport",opacityWhenCovered:1}).setLngLat(f.geometry.coordinates).addTo(map));
    }
  }
  for(const marker of markers)marker.getElement().classList.toggle("show-card",close);
}
function loadMapLibrary(){
  if(!document.getElementById("maplibre-css")){
    const css=document.createElement("link");css.id="maplibre-css";css.rel="stylesheet";
    css.href="https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.css";document.head.append(css);
  }
  if(window.maplibregl)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.js";
    const timer=setTimeout(()=>{script.remove();reject(Error("Map library timed out"));},15000);
    script.onload=()=>{clearTimeout(timer);resolve();};
    script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error("Map library unavailable"));};
    document.head.append(script);
  });
}
async function initMap(collection){
  status("Loading terrain…");
  try{
    await loadMapLibrary();
    const response=await fetch("https://tiles.openfreemap.org/styles/liberty",{signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error("Basemap unavailable");
    const style=await response.json();
    const dem={type:"raster-dem",tiles:["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],tileSize:256,maxzoom:15,encoding:"terrarium",attribution:'<a href="https://www.mapzen.com/blog/terrain-tile-service/">Mapzen Terrain Tiles</a>'};
    style.sources.elevation=dem;style.sources.shade={...dem};
    const ix=style.layers.findIndex(l=>l.type==="symbol");
    style.layers.splice(ix<0?style.layers.length:ix,0,{id:"journey-hillshade",type:"hillshade",source:"shade",paint:{"hillshade-shadow-color":"#324438","hillshade-exaggeration":0.4}});
    $("z").value=memoryView(selected).exaggeration;$("z-value").textContent=$("z").value+"×";style.terrain=terrain();
    const start=memoryView(selected), bounds=catalogBounds(features), broad=overview;
    const center=broad?[(bounds[0][0]+bounds[1][0])/2,(bounds[0][1]+bounds[1][1])/2]:selected.geometry.coordinates;
    map=new maplibregl.Map({container:"map",style,zoom:broad?3:start.zoom,pitch:broad?0:start.pitch,bearing:broad?0:start.bearing,center,maxPitch:75,maxZoom:17,renderWorldCopies:false});
    map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"top-right");map.addControl(new maplibregl.ScaleControl({unit:"metric"}),"bottom-left");
    let sourceError=false;
    map.on("error",()=>{sourceError=true;status("Some map data could not load. Check your connection.");});
    map.on("zoom",()=>{$("zoom").textContent="Zoom "+map.getZoom().toFixed(1);});
    map.on("zoomend",refreshMarkers);
    wireOrbitGestures();
    map.once("load",()=>{
      // Retain the WGS84 catalog source; DOM markers provide the sole visible point/thumbnail pair.
      map.addSource("memories",{type:"geojson",data:collection,cluster:false});
      ready=true;["mode","reset","z","locate"].forEach(id=>$(id).disabled=false);
      footprintUI();
      if(currentView==="explore"){
        const wantsFootprint=new URLSearchParams(location.search).get("footprint")==="sumatra";
        map.resize();if(overview)fitAll(0);else locate(selected);
        if(footprintRequested||wantsFootprint)showFootprint(footprintRequested||overview);
      }else updateOrbitControl();
      $("zoom").textContent="Zoom "+map.getZoom().toFixed(1);refreshMarkers();if(!sourceError)status("");
    });
    map.on("idle",()=>{if(!sourceError&&ready)status("");});
    $("mode").onclick=()=>{
      stopOrbit(true);is3D=!is3D;
      $("mode").textContent=is3D?"3D terrain":"2D map";$("mode").setAttribute("aria-pressed",String(is3D));$("z").disabled=!is3D;
      map.setTerrain(is3D?terrain():null);map.setMaxPitch(is3D?75:0);
      if(overview){fitAll(0);}else if(is3D){locate(selected);}else{map.easeTo({pitch:0,bearing:0});updateOrbitControl();}
    };
    $("orbit").onclick=()=>{if(rotating)stopOrbit(true);else locate(selected,true);};
    $("z").oninput=()=>{$("z-value").textContent=Number($("z").value)+"×";if(is3D)map.setTerrain(terrain());};
    $("reset").onclick=()=>{$("z").value=defaultView.exaggeration;$("z-value").textContent=$("z").value+"×";if(is3D)map.setTerrain(terrain());fitAll();};
  }catch(error){
    if(map&&!ready){map.remove();map=undefined;markers=[];}
    footprintRequested=false;footprintUI();
    status("Map could not load. Check your connection or WebGL support. Your photo remains available.");console.warn(error);
  }
}
$("explore").addEventListener("click",()=>{if(currentView!=="explore"||(!map&&!mapLoading))navigate("explore");});
$("view-map").addEventListener("click",()=>navigate("explore"));
$("sumatra-footprint").addEventListener("click",()=>footprintVisible?hideFootprint():showFootprint());
$("fit-footprint").addEventListener("click",fitFootprint);
$("chronicle").addEventListener("click",()=>navigate("chronicle"));
$("back-chronicle").addEventListener("click",()=>navigate("chronicle"));
globalThis.window?.addEventListener?.("popstate",()=>{if(catalog)routeFromUrl();});
$("locate").addEventListener("click",()=>locate());
let resumeSoundtrack=false;
$("photo-open").addEventListener("click",()=>{
  if(!selected)return;
  const p=selected.properties,video=$("full-video"),photo=$("full-photo"),isVideo=p.media?.type==="video",soundtrack=$("soundtrack-audio");
  photo.hidden=isVideo;video.hidden=!isVideo;
  $("lightbox").setAttribute("aria-label",isVideo?"Video memory":"Full photo");
  $("lightbox-caption").textContent=p.title;
  if(isVideo){
    resumeSoundtrack=Boolean(soundtrack&&!soundtrack.paused);
    if(soundtrack)soundtrack.pause();
    video.poster=p.photo;video.src=p.media.src;video.load();
  }else{photo.src=p.photo;photo.alt=p.alt;}
  $("lightbox").showModal();
});
$("photo-close").addEventListener("click",()=>$("lightbox").close());
$("lightbox").addEventListener("close",()=>{
  const video=$("full-video");video.pause();video.removeAttribute("src");video.load();
  if(resumeSoundtrack){$("soundtrack-audio")?.play().catch(()=>{});resumeSoundtrack=false;}
});
$("share").addEventListener("click",async()=>{
  const url=new URL(location.href);
  try{
    if(navigator.share){await navigator.share({title:"Life Journey",url:url.href});return;}
    await navigator.clipboard.writeText(url.href);toast("Link copied");
  }catch(e){if(e?.name!=="AbortError")window.prompt("Copy this link",url.href);}
});
(async()=>{try{
  catalog=await MemoryStore.load();features=catalog.features;
  if(!features.length)throw Error("No memories");
  renderChronicle();select(sortedFeatures()[0],false,false);routeFromUrl();
}catch(e){
  $("chronicle-summary").textContent="Could not load memories. Please refresh to try again.";
  $("title").textContent="No memory available";
  status("Could not load memory data. Open via GitHub Pages or a local HTTP preview.");console.warn(e);
}})();


