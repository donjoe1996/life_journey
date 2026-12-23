"use strict";
const $ = id => document.getElementById(id);
const defaultView = {zoom:12.5,pitch:60,bearing:24,exaggeration:1};
const memoryView = f => ({...defaultView,...f?.properties.view});
let features=[], selected, map, is3D=true, markers=[], ready=false, toastTimer;
const zeroPadding={top:0,bottom:0,left:0,right:0};
let overview=true, currentView="chronicle", catalog, mapLoading=false, galleryScroll=0;
let viewportMemories=null, viewportFrame=null;
const footprints={
  malang:{title:"Malang",date:"Dec 2017 – Mar 2026",file:"malang-2017-2026.geojson",buffer:5},
  sumatra:{title:"Sumatra",date:"Dec 2020 – Apr 2023",file:"sumatra-2020-2023.geojson",buffer:50},
  bangka:{title:"Bangka",date:"12–17 Dec 2022",file:"bangka-2022.geojson",buffer:12},
  belitung:{title:"Belitung",date:"18–21 Dec 2022",file:"belitung-2022.geojson",buffer:12},
  gorontalo:{title:"Gorontalo",date:"Nov–Dec 2021",file:"gorontalo-2021.geojson",buffer:12},
  "bolaang-mongondow":{title:"Bolaang Mongondow",date:"17–18 Jan 2024",file:"bolaang-mongondow-2024.geojson",buffer:6}
};
const footprintIds=Object.keys(footprints),footprintStates=Object.fromEntries(footprintIds.map(id=>[id,{data:null,visible:false,pending:false,requested:false}]));
let focusedFootprint=null,footprintIntent=0;
const footprintParam=params=>footprintIds.includes(params.get("footprint"))?params.get("footprint"):null;
const sourceId=id=>id+"-footprint",layerId=id=>id+"-footprint-fill";
let orbitToken=0,orbitListener=null,rotating=false;
let orbitZoomTarget=null,orbitHeld=false,pinchActive=false,orbitResumeTimer;

const captureKey = f => [f.properties.capture?.date, f.properties.capture?.time].filter(Boolean).join("T");
const dateLabel = f => { const c=f.properties.capture; if(c?.precision==="year"&&c.date)return c.date+" (year only)"; return c?.date ? [c.date,c.time,c.timezone].filter(Boolean).join(" ")+(c.source==="filename"?" (filename-derived)":c.source==="video-file-creation"?" (file date; unverified)":"") : "Date unknown"; };
const status = message => { $("map-status").textContent=message; $("map-status").hidden=!message; };
function toast(message){clearTimeout(toastTimer);$("toast").textContent=message;$("toast").hidden=false;toastTimer=setTimeout(()=>$("toast").hidden=true,3000);}
function sortedFeatures(){return [...features].sort((a,b)=>captureKey(b).localeCompare(captureKey(a)));}
// Chronological links are illustrative, not observed tracks or actual travel times.
const JOURNEY_SOURCE="chronicle-journey", JOURNEY_LAYERS=["journey-outline","journey-links","journey-active"];
const JOURNEY_TRAVEL=2200,JOURNEY_HOLD=850;
let journey=null,journeyFrame=null,journeyMarker=null;
function journeyStops(items=features){
  return items.filter(f=>{
    const d=f.properties.capture?.date;
    if(typeof d==="string"&&/^\d{4}$/.test(d)&&d!=="0000"&&f.properties.capture.precision==="year")return true;
    return typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
  }).sort((a,b)=>captureKey(a).localeCompare(captureKey(b))||a.properties.id.localeCompare(b.properties.id));
}
const wrapLon=lon=>((lon+180)%360+360)%360-180;
const mercLat=lat=>Math.asinh(Math.tan(Math.max(-85.05112878,Math.min(85.05112878,lat))*Math.PI/180));
const invMercLat=y=>Math.atan(Math.sinh(y))*180/Math.PI;
function journeyLeg(a,b){
  // Quadratic Bezier in Mercator coordinates, with a north-facing bulge
  // (east-facing for vertical links). Its height scales with the chord length.
  const deg=180/Math.PI,x=a[0],dx=wrapLon(b[0]-x),y=mercLat(a[1])*deg,dy=mercLat(b[1])*deg-y;
  const side=dx<0?-1:1,vertical=Math.abs(dx)<1e-10;
  const offsetX=vertical?Math.abs(dy)*0.46:-dy*0.46*side;
  const offsetY=vertical?0:dx*0.46*side;
  const maxY=mercLat(85.05112878)*deg;
  const cx=x+dx/2+offsetX,cy=Math.max(-maxY,Math.min(maxY,y+dy/2+offsetY));
  const projected=t=>{
    const u=1-t;
    return [u*u*x+2*u*t*cx+t*t*(x+dx),u*u*y+2*u*t*cy+t*t*(y+dy)];
  };
  const geo=([lon,lat])=>[lon,invMercLat(lat/deg)];
  // Dense samples make the map line and moving light follow the same curve.
  const samples=Array.from({length:65},(_,i)=>projected(i/64));
  const point=t=>{const q=projected(t);return geo([wrapLon(q[0]),q[1]]);};
  // Split every sampled segment crossing the antimeridian. A curved link can
  // cross more than once, even when both endpoints lie on the same side.
  const band=lon=>Math.floor((lon+180)/360);
  let world=band(samples[0][0]),line=[geo([samples[0][0]-world*360,samples[0][1]])];
  const lines=[];
  for(let i=1;i<samples.length;i++){
    const [ax,ay]=samples[i-1],[bx,by]=samples[i],next=band(bx);
    if(next!==world){
      const east=next>world,edge=world*360+(east?180:-180);
      const f=(edge-ax)/(bx-ax),lat=ay+(by-ay)*f;
      line.push(geo([east?180:-180,lat]));lines.push(line);
      line=[geo([east?-180:180,lat])];world=next;
    }
    line.push(geo([bx-world*360,by]));
  }
  lines.push(line);
  return {point,geometry:{type:lines.length===1?"LineString":"MultiLineString",coordinates:lines.length===1?lines[0]:lines}};
}
function journeyData(stops){
  const legs=stops.slice(1).map((f,i)=>journeyLeg(stops[i].geometry.coordinates,f.geometry.coordinates));
  return {legs,data:{type:"FeatureCollection",features:legs.map((leg,i)=>({type:"Feature",properties:{leg:i},geometry:leg.geometry}))}};
}
function updateJourneyControl(){
  const btn=$("journey-toggle");
  btn.disabled=!ready||journeyStops().length<2;
  btn.textContent=journey?.running?"❚❚ Pause":journey?.finished?"↻ Replay":journey?"▶ Resume":"▶ Journey";
  const action=journey?.running?"Pause journey":journey?.finished?"Replay journey":journey?"Resume journey":"Play journey";
  btn.setAttribute("data-icon",journey?.running?"pause":journey?.finished?"replay":"play");
  btn.setAttribute("aria-label",action);btn.title=action;
  btn.setAttribute("aria-pressed",String(!!journey?.running));
  $("journey-close").hidden=!journey;
  $("journey-panel").hidden=!journey;
  $("journey-map-caption").hidden=!journey;
}
function journeySelect(i){
  const f=journey.stops[i];
  select(f,false,false); // Keep the overview URL and never trigger per-memory orbit.
  $("journey-step").textContent=(i+1)+" / "+journey.stops.length+" · "+compactDate(f);
  $("journey-map-caption").textContent=compactDate(f)+" · "+f.properties.title;
  $("journey-progress").max=journey.stops.length-1;
  $("journey-progress").value=i;
}
function journeySetLeg(i){
  map.setFilter("journey-active",["<=",["get","leg"],i]);
}
function journeyTick(timestamp){
  journeyFrame=null;
  const state=journey;if(!state?.running)return;
  if(state.last===null)state.last=timestamp;
  state.elapsed+=Math.max(0,Math.min(100,timestamp-state.last));
  state.last=timestamp;
  const i=state.index;
  // At each location, pause long enough to register the date and photo.
  if(state.elapsed<JOURNEY_HOLD){
    journeyMarker.setLngLat(state.stops[i].geometry.coordinates);
  }else if(i===state.stops.length-1){
    state.running=false;state.finished=true;updateJourneyControl();return;
  }else{
    if(!state.departed){state.departed=true;journeySetLeg(i);}
    const t=Math.min(1,(state.elapsed-JOURNEY_HOLD)/JOURNEY_TRAVEL);
    if(!state.reduceMotion||t===1)journeyMarker.setLngLat(state.legs[i].point(t));
    if(t===1){
      state.index++;state.elapsed=0;state.departed=false;journeySelect(state.index);
    }
  }
  journeyFrame=requestAnimationFrame(journeyTick);
}
function pauseJourney(){
  if(!journey?.running)return;
  journey.running=false;journey.last=null;
  if(journeyFrame!==null)cancelAnimationFrame(journeyFrame);
  journeyFrame=null;updateJourneyControl();
}
function stopJourney(){
  if(!journey)return;
  pauseJourney();
  journeyMarker?.remove();journeyMarker=null;
  for(const id of [...JOURNEY_LAYERS].reverse())if(map?.getLayer(id))map.removeLayer(id);
  if(map?.getSource(JOURNEY_SOURCE))map.removeSource(JOURNEY_SOURCE);
  journey=null;updateJourneyControl();
}
function startJourney(){
  if(!ready||currentView!=="explore")return;
  const stops=journeyStops();if(stops.length<2)return;
  stopJourney();closeFootprintMenu();closeMapSettings();footprintIntent++;
  const {legs,data}=journeyData(stops);
  const arcPoints=data.features.flatMap(f=>(f.geometry.type==="LineString"?[f.geometry.coordinates]:f.geometry.coordinates).flat()).map(coordinates=>({geometry:{coordinates}}));
  fitAll(0,[...features,...arcPoints],true);
  map.addSource(JOURNEY_SOURCE,{type:"geojson",data});
  // Above footprint fills, below labels. The moving DOM marker stays above terrain.
  const before=map.getStyle().layers.find(l=>l.type==="symbol")?.id;
  const layer=(id,paint,filter)=>map.addLayer({id,source:JOURNEY_SOURCE,type:"line",layout:{"line-cap":"round","line-join":"round"},paint,...(filter?{filter}:{})},before);
  layer("journey-outline",{"line-color":"#19313e","line-width":4.5,"line-opacity":0.6,"line-dasharray":[1.67,1.39]});
  layer("journey-links",{"line-color":"#ffffff","line-width":2.5,"line-opacity":0.65,"line-dasharray":[3,2.5]});
  layer("journey-active",{"line-color":"#f4ffff","line-width":2.5,"line-opacity":1,"line-dasharray":[3,2.5]},["<=",["get","leg"],-1]);
  const light=document.createElement("div");light.className="journey-light";light.setAttribute("aria-hidden","true");
  journeyMarker=new maplibregl.Marker({element:light,anchor:"center",pitchAlignment:"viewport",rotationAlignment:"viewport",opacityWhenCovered:1}).setLngLat(stops[0].geometry.coordinates).addTo(map);
  journey={stops,legs,index:0,elapsed:0,last:null,departed:false,running:true,finished:false,reduceMotion:!!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches};
  journeySelect(0);
  $("journey-undated").textContent=(features.length-stops.length)+" undated memories excluded from playback";
  $("journey-undated").hidden=features.length===stops.length;
  updateJourneyControl();
  journeyFrame=requestAnimationFrame(journeyTick);
}
function toggleJourney(){
  if(journey?.running){pauseJourney();return;}
  if(!journey||journey.finished){startJourney();return;}
  journey.running=true;journey.last=null;updateJourneyControl();journeyFrame=requestAnimationFrame(journeyTick);
}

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
// Reserve clear map space for the floating controls and photo preview.
function overviewPadding(playback=false){
  const canvas=map.getContainer(),w=canvas.clientWidth,h=canvas.clientHeight;
  const x=Math.max(12,Math.min(36,Math.floor(w/10)));
  const rect=canvas.getBoundingClientRect?.(),tools=$("atlas-tools").getBoundingClientRect?.(),card=$("memory-drawer").getBoundingClientRect?.();
  const top=Math.max(12,Math.min(Math.floor(h*.38),tools&&rect?Math.ceil(tools.bottom-rect.top+12):88));
  if(!rect||!card||!card.height)return {left:x,right:x,top,bottom:Math.max(12,Math.min(56,Math.floor(h/6)))};
  const side=w>=760||w>h;
  const bottom=side?36:Math.min(Math.floor(h*.46),Math.ceil(rect.bottom-card.top+12+(playback?55:0)));
  return {left:x,right:side?Math.min(Math.floor(w*.5),Math.ceil(rect.right-card.left+12)):x,top,bottom};
}
function fitAll(duration=700,items=features,playback=false){
  if(!ready||!features.length||currentView!=="explore")return;
  stopJourney();
  closeAtlasMenu();
  overview=true;
  stopOrbit(true);
  const url=new URL(location.href);url.searchParams.delete("memory");url.searchParams.delete("footprint");url.searchParams.set("view","map");history.replaceState(null,"",url);
  const bounds=catalogBounds(items);
  map.stop();
  // A north-up overview keeps the whole bounding box in frame. Terrain remains enabled.
  map.jumpTo({pitch:0,bearing:0,padding:zeroPadding});
  map.fitBounds(bounds,{padding:overviewPadding(playback),maxZoom:12.5,bearing:0,pitch:0,duration});
}
function footprintBounds(data,buffer=50){
  const vertices=data.features.flatMap(f=>f.geometry.coordinates[0].map(coordinates=>({geometry:{coordinates}})));
  return catalogBounds(vertices,buffer);
}
function closeAtlasMenu(restoreFocus=false){
  $("atlas-menu").hidden=true;
  $("menu-toggle").setAttribute("aria-expanded","false");
  $("menu-toggle").setAttribute("aria-label","Open menu");
  $("menu-toggle").title="Open menu";
  closeMapSettings();closeFootprintMenu();
  if(restoreFocus)$("menu-toggle").focus?.();
}
function closeMapSettings(){
  $("map-settings").hidden=true;$("map-settings-toggle").setAttribute("aria-expanded","false");
}
function closeFootprintMenu(){
  $("footprints-menu").hidden=true;
  $("footprints-toggle").setAttribute("aria-expanded","false");
}
function fitFootprint(id=focusedFootprint){
  const state=footprintStates[id],config=footprints[id];
  if(!ready||!state?.visible||!state.data||currentView!=="explore")return;
  stopJourney();
  focusedFootprint=id;footprintUI();closeAtlasMenu();
  overview=true;stopOrbit(true);
  const url=new URL(location.href);url.searchParams.delete("memory");url.searchParams.set("view","map");url.searchParams.set("footprint",id);history.replaceState(null,"",url);
  map.jumpTo({pitch:0,bearing:0,padding:zeroPadding});
  map.fitBounds(footprintBounds(state.data,config.buffer),{padding:overviewPadding(),maxZoom:12,pitch:0,bearing:0,duration:700});
}
function footprintUI(){
  const visible=footprintIds.filter(id=>footprintStates[id].visible);
  if(!visible.includes(focusedFootprint))focusedFootprint=visible.at(-1)||null;
  $("footprints-toggle").textContent="Footprints"+(visible.length?" ("+visible.length+")":"")+" ▾";
  const layersLabel="Footprints"+(visible.length?" ("+visible.length+" active)":"");
  $("footprints-toggle").setAttribute("aria-label",layersLabel);$("footprints-toggle").title=layersLabel;
  $("footprints-toggle").setAttribute("data-count",visible.length?String(visible.length):"");
  for(const id of footprintIds){
    const state=footprintStates[id],btn=$("toggle-"+id);
    btn.setAttribute("aria-pressed",String(state.visible));
    btn.setAttribute("aria-busy",String(state.pending||state.requested));
    btn.textContent=state.pending?"Loading…":state.requested?"Waiting…":state.visible?"Hide":"Show";
    const label=(state.pending?"Loading":state.requested?"Waiting":state.visible?"Hide":"Show")+" "+footprints[id].title+" footprint";
    btn.setAttribute("data-icon",state.pending||state.requested?"clock":state.visible?"eye-off":"eye");
    btn.setAttribute("aria-label",label);btn.title=label;
    const fit=$("fit-"+id);fit.setAttribute("aria-label","Fit "+footprints[id].title+" footprint");fit.title="Fit "+footprints[id].title+" footprint";
    btn.disabled=false;
    $("fit-"+id).disabled=!state.visible||!ready;
  }
  $("footprint-legend").hidden=!focusedFootprint;
  if(focusedFootprint){
    $("footprint-legend-title").textContent=footprints[focusedFootprint].title+" footprint"+(visible.length>1?" · "+visible.length+" active":"");
    $("footprint-legend-date").textContent=footprints[focusedFootprint].date+" · Approximate coverage";
  }
}
async function showFootprint(id,focus=true){
  const state=footprintStates[id],config=footprints[id];
  if(!state||state.pending)return;
  if(!ready){
    state.requested=true;footprintUI();
    if(catalog&&!mapLoading&&!map)navigate("explore");
    return;
  }
  state.requested=false;
  if(state.visible){if(focus)fitFootprint(id);return;}
  state.pending=true;footprintUI();
  const initialUrl=location.href,intent=focus?++footprintIntent:footprintIntent;
  try{
    if(!state.data){
      const response=await fetch("./data/footprints/"+config.file,{signal:globalThis.AbortSignal?.timeout?.(15000)});
      if(!response.ok)throw Error("Footprint unavailable");
      const data=await response.json();
      if(data.type!=="FeatureCollection"||!data.features.length||!data.features.every(f=>f.geometry.type==="Polygon"))throw Error("Invalid footprint data");
      state.data=data;
    }
    if(!map.getSource(sourceId(id)))map.addSource(sourceId(id),{type:"geojson",data:state.data});
    if(!map.getLayer(layerId(id))){
      const symbol=map.getStyle().layers.find(l=>l.type==="symbol")?.id;
      map.addLayer({id:layerId(id),type:"fill",source:sourceId(id),paint:{
        "fill-color":"#c5a34f","fill-opacity":["interpolate",["linear"],["zoom"],3,0.72,8,0.48,13,0.26],
        "fill-outline-color":"#a18038","fill-antialias":true
      }},symbol);
    }
    map.setLayoutProperty(layerId(id),"visibility","visible");
    state.visible=true;
    if(currentView==="explore"&&initialUrl===location.href&&intent===footprintIntent){
      focusedFootprint=id;
      if(focus)fitFootprint(id);
    }
  }catch(error){toast("Could not load the "+config.title+" footprint. Tap to retry.");console.warn(error);}
  finally{state.pending=false;footprintUI();}
}
function hideFootprint(id){
  const state=footprintStates[id];if(!state)return;
  state.requested=false;
  if(map?.getLayer(layerId(id)))map.setLayoutProperty(layerId(id),"visibility","none");
  state.visible=false;footprintUI();
  const url=new URL(location.href);
  if(url.searchParams.get("footprint")===id){url.searchParams.delete("footprint");history.replaceState(null,"",url);}
}
function updateOrbitControl(){
  const button=$("orbit");
  button.hidden=!ready||overview||!is3D||!selected;
  $("rotation-row").hidden=button.hidden;
  button.textContent=rotating?"Pause rotation":"Rotate";
  button.setAttribute("data-icon",rotating?"pause":"rotate");button.setAttribute("aria-label",rotating?"Pause rotation":"Rotate map");button.title=rotating?"Pause rotation":"Rotate map";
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
  stopJourney();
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
  map.flyTo({center:f.geometry.coordinates,zoom:v.zoom,pitch:is3D?v.pitch:0,bearing:is3D?v.bearing:0,padding:overviewPadding(),duration:1000,essential:false});
}
function panel(mode){
  const explore=mode==="explore", changed=currentView!==mode;
  if(changed&&explore)galleryScroll=window.scrollY;
  currentView=mode;
  closeAtlasMenu();
  document.body.dataset.view=mode;
  $("explore").setAttribute("aria-pressed",String(explore));
  $("chronicle").setAttribute("aria-pressed",String(!explore));
  if(!explore){
    for(const state of Object.values(footprintStates))state.requested=false;footprintUI();closeFootprintMenu();
    stopOrbit(true);
    if(changed)requestAnimationFrame(()=>{if(currentView==="chronicle")window.scrollTo(0,galleryScroll);});
  }else if(changed){
    window.scrollTo(0,0);
    if(map)map.resize();
  }
}
function navigate(mode, f=null, push=true){
  if(!catalog)return;
  stopJourney();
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
    const id=footprintParam(url.searchParams);if(id)showFootprint(id,!f);
  }
  else if(!mapLoading&&!map){mapLoading=true;initMap(catalog).finally(()=>{mapLoading=false;});}
}
function routeFromUrl(push=false){
  const params=new URLSearchParams(location.search);
  const linked=features.find(f=>f.properties.id===params.get("memory"));
  navigate(linked||params.get("view")==="map"||footprintParam(params)?"explore":"chronicle",linked||null,push);
}
// Use the projected point positions, not just a bounding rectangle around a
// tilted map. The catalog remains the only source of photo locations.
function visibleMemoryEntries(){
  const {clientWidth:w,clientHeight:h}=map.getContainer();
  if(!w||!h)return [];
  return sortedFeatures().map(f=>{
    const {x,y}=map.project(f.geometry.coordinates);
    return {f,x,y,distance:(x-w/2)**2+(y-h/2)**2};
  }).filter(({x,y})=>Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=w&&y>=0&&y<=h);
}
function updateMemoryNavigation(order=viewportMemories??sortedFeatures()){
  const index=order.indexOf(selected);
  $("memory-count").textContent=index<0?"No memories in view":"Memory "+(index+1)+" / "+order.length+(viewportMemories!==null?" · In view":"");
  $("prev-memory").disabled=index<=0;
  $("next-memory").disabled=index<0||index>=order.length-1;
}
function syncViewportMemories(){
  if(!ready||currentView!=="explore"||journey||map.isMoving())return;
  const entries=visibleMemoryEntries(),order=entries.map(({f})=>f);
  // Keep the current photo while its point remains visible. During orbit,
  // never replace the orbit target (including during pinch/zoom).
  if(rotating&&!order.includes(selected))return;
  const next=order.includes(selected)?selected:entries.reduce((best,e)=>!best||e.distance<best.distance?e:best,null)?.f;
  viewportMemories=order;
  if(next&&next!==selected)select(next,false,false,order);
  else if(!next){
    selected=undefined;
    $("memory-panel").hidden=true;$("memory-empty").hidden=false;
    document.querySelectorAll("[data-memory]").forEach(el=>{el.classList.toggle("selected",false);el.setAttribute("aria-pressed","false");});
  }
  updateMemoryNavigation(order);
  updateOrbitControl();
  // A manually changed extent is not the previously shared point.
  const url=new URL(location.href),linked=url.searchParams.get("memory");
  if(linked&&linked!==selected?.properties.id){
    url.searchParams.delete("memory");url.searchParams.set("view","map");history.replaceState(null,"",url);
  }
}
function scheduleViewportMemories(){
  if(viewportFrame!==null)return;
  // Defer until the camera settles, including chained fit/fly operations.
  viewportFrame=requestAnimationFrame(()=>{viewportFrame=null;syncViewportMemories();});
}
function select(f,fly=false,writeLink=true,order=null){
  viewportMemories=order;
  $("memory-panel").hidden=false;$("memory-empty").hidden=true;
  $("locate").disabled=!ready;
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
  $("compact-date").textContent=compactDate(f);
  updateMemoryNavigation();

  if(writeLink){overview=false;const url=new URL(location.href);url.searchParams.set("memory",p.id);url.searchParams.delete("view");history.replaceState(null,"",url);}
  document.querySelectorAll("[data-memory]").forEach(el=>{const active=el.dataset.memory===p.id;el.classList.toggle("selected",active);el.setAttribute("aria-pressed",String(active));});
  if(fly)locate(f);
}
// Concise display dates leave capture provenance in the full memory detail.
function compactDate(f){
  const date=f.properties.capture?.date;
  if(!date)return "Undated";
  if(/^\d{4}$/.test(date))return date;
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
    map=new maplibregl.Map({container:"map",style,zoom:broad?3:start.zoom,pitch:broad?0:start.pitch,bearing:broad?0:start.bearing,center,maxPitch:75,maxZoom:17,renderWorldCopies:false,attributionControl:false});
    map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"top-right");map.addControl(new maplibregl.ScaleControl({unit:"metric"}),"bottom-left");map.addControl(new maplibregl.AttributionControl({compact:true}),"bottom-right");
    let sourceError=false;
    map.on("error",()=>{sourceError=true;status("Some map data could not load. Check your connection.");});
    map.on("zoom",()=>{$("zoom").textContent="Zoom "+map.getZoom().toFixed(1);});
    map.on("zoomend",refreshMarkers);
    map.on("moveend",scheduleViewportMemories);
    wireOrbitGestures();
    map.once("load",()=>{
      // Retain the WGS84 catalog source; DOM markers provide the sole visible point/thumbnail pair.
      map.addSource("memories",{type:"geojson",data:collection,cluster:false});
      ready=true;["mode","reset","z","locate"].forEach(id=>$(id).disabled=false);
      footprintUI();updateJourneyControl();
      if(currentView==="explore"){
        const wantsFootprint=footprintParam(new URLSearchParams(location.search));
        map.resize();if(overview)fitAll(0);else locate(selected);
        for(const id of footprintIds){
          if(footprintStates[id].requested||id===wantsFootprint)showFootprint(id,footprintStates[id].requested||overview);
        }
      }else updateOrbitControl();
      $("zoom").textContent="Zoom "+map.getZoom().toFixed(1);refreshMarkers();scheduleViewportMemories();if(!sourceError)status("");
    });
    map.on("idle",()=>{if(!sourceError&&ready)status("");});
    $("mode").onclick=()=>{
      stopJourney();stopOrbit(true);is3D=!is3D;
      $("mode").textContent=is3D?"3D terrain":"2D map";$("mode").setAttribute("data-icon",is3D?"mountain":"map");$("mode").setAttribute("aria-label",is3D?"3D terrain — switch to 2D map":"2D map — switch to 3D terrain");$("mode").title=$("mode").textContent;$("mode").setAttribute("aria-pressed",String(is3D));$("z").disabled=!is3D;
      map.setTerrain(is3D?terrain():null);map.setMaxPitch(is3D?75:0);
      if(overview){fitAll(0);}else if(is3D&&selected){locate(selected);}else{map.easeTo({pitch:0,bearing:0});updateOrbitControl();}
    };
    $("orbit").onclick=()=>{if(rotating)stopOrbit(true);else locate(selected,true);};
    $("z").oninput=()=>{$("z-value").textContent=Number($("z").value)+"×";if(is3D)map.setTerrain(terrain());};
    $("reset").onclick=()=>{$("z").value=defaultView.exaggeration;$("z-value").textContent=$("z").value+"×";if(is3D)map.setTerrain(terrain());fitAll();};
  }catch(error){
    if(map&&!ready){map.remove();map=undefined;markers=[];}
    for(const state of Object.values(footprintStates))state.requested=false;footprintUI();closeFootprintMenu();
    status("Map could not load. Check your connection or WebGL support. Your photo remains available.");console.warn(error);
  }
}
// Single disclosure; nested sections stay inside its scrollable panel.
$("menu-toggle").addEventListener("click",()=>{
  if(!$("atlas-menu").hidden){closeAtlasMenu(true);return;}
  $("atlas-menu").hidden=false;
  $("menu-toggle").setAttribute("aria-expanded","true");
  $("menu-toggle").setAttribute("aria-label","Close menu");
  $("menu-toggle").title="Close menu";
});
document.addEventListener?.("pointerdown",event=>{
  if(!$("atlas-tools").contains(event.target))closeAtlasMenu();
});
document.addEventListener?.("keydown",event=>{
  if(event.key==="Escape"&&!$("atlas-menu").hidden)closeAtlasMenu(true);
});
$("map-settings-toggle").addEventListener("click",()=>{
  closeFootprintMenu();
  const opening=$("map-settings").hidden;
  $("map-settings").hidden=!opening;$("map-settings-toggle").setAttribute("aria-expanded",String(opening));
});
function toggleMemoryDetails(open){
  $("memory-details").hidden=!open;$("details-toggle").setAttribute("aria-expanded",String(open));
}
$("details-toggle").addEventListener("click",()=>toggleMemoryDetails($("memory-details").hidden));
$("preview-toggle").addEventListener("click",()=>{
  const drawer=$("memory-drawer"),collapsed=drawer.getAttribute("data-collapsed")!=="true";
  drawer.setAttribute("data-collapsed",String(collapsed));
  $("preview-toggle").setAttribute("aria-expanded",String(!collapsed));
  $("preview-toggle").setAttribute("aria-label",collapsed?"Expand memory preview":"Collapse memory preview");
  $("preview-toggle").title=collapsed?"Expand memory preview":"Collapse memory preview";
  $("preview-toggle").textContent=collapsed?"+":"−";
  if(collapsed)toggleMemoryDetails(false);
});
function stepMemory(delta){
  const order=viewportMemories??sortedFeatures(),next=order[order.indexOf(selected)+delta];
  if(!next)return;
  if(viewportMemories!==null&&!journey&&!rotating){
    select(next,false,false,order);scheduleViewportMemories();
  }else navigate("explore",next);
}
$("prev-memory").addEventListener("click",()=>stepMemory(-1));
$("next-memory").addEventListener("click",()=>stepMemory(1));
$("journey-toggle").addEventListener("click",()=>{closeAtlasMenu(true);toggleJourney();});
$("journey-close").addEventListener("click",()=>{stopJourney();syncViewportMemories();});
$("explore").addEventListener("click",()=>{if(currentView!=="explore"||(!map&&!mapLoading))navigate("explore");else closeAtlasMenu(true);});
$("view-map").addEventListener("click",()=>navigate("explore"));
$("footprints-toggle").addEventListener("click",()=>{
  closeMapSettings();
  const opening=$("footprints-menu").hidden;
  $("footprints-menu").hidden=!opening;$("footprints-toggle").setAttribute("aria-expanded",String(opening));
});
for(const id of footprintIds){
  $("toggle-"+id).addEventListener("click",()=>footprintStates[id].visible?hideFootprint(id):showFootprint(id));
  $("fit-"+id).addEventListener("click",()=>fitFootprint(id));
}
$("fit-footprint").addEventListener("click",()=>fitFootprint());
$("chronicle").addEventListener("click",()=>navigate("chronicle"));
$("back-chronicle").addEventListener("click",()=>navigate("chronicle"));
globalThis.window?.addEventListener?.("popstate",()=>{if(catalog)routeFromUrl();});
$("locate").addEventListener("click",()=>locate());
let resumeSoundtrack=false;
$("photo-open").addEventListener("click",()=>{
  if(!selected)return;
  pauseJourney();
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
  closeAtlasMenu(true);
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


