"use strict";
(() => {
  const host=document.getElementById("soundtrack-player"), toggle=document.getElementById("soundtrack-toggle"), hint=document.getElementById("soundtrack-hint");
  if(!host||!toggle||!hint)return;
  const id="zXGuGHoH2Ag";
  let visible=false,enabled=true,frame=null;
  function stop(){if(frame){frame.remove();frame=null;}}
  function sync(){
    if(!enabled||!visible||document.hidden){stop();return;}
    if(frame)return;
    frame=document.createElement("iframe");
    frame.title="Life Journey soundtrack – YouTube";
    frame.src="https://www.youtube.com/embed/"+id+"?autoplay=1&loop=1&playlist="+id+"&playsinline=1&controls=1";
    frame.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.referrerPolicy="strict-origin-when-cross-origin";
    frame.allowFullscreen=true;
    host.append(frame);
  }
  const observer=new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting && entries[0].intersectionRatio>0.5;
    sync();
  },{threshold:[0,0.51,1]});
  observer.observe(host);
  document.addEventListener("visibilitychange",sync);
  toggle.addEventListener("click",()=>{
    enabled=!enabled;
    toggle.textContent=enabled?"Hide":"Show";
    toggle.setAttribute("aria-expanded",String(enabled));
    host.hidden=!enabled;hint.hidden=!enabled;
    if(!enabled){visible=false;stop();}
    else{observer.unobserve(host);observer.observe(host);}
  });
})();
