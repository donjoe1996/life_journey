"use strict";
(()=>{
 const audio=document.getElementById("soundtrack-audio"), toggle=document.getElementById("soundtrack-toggle"), volume=document.getElementById("soundtrack-volume");
 if(!audio||!toggle||!volume)return;
 let unavailable=false;
 audio.volume=Number(volume.value);
 function state(){
   const playing=!audio.paused&&!unavailable;
   toggle.setAttribute("aria-pressed",String(playing));
   toggle.textContent=playing?"♫":"♪";
   toggle.title=unavailable?"Soundtrack unavailable":playing?"Pause soundtrack":"Play soundtrack";
   toggle.setAttribute("aria-label",toggle.title);
 }
 async function play(){try{await audio.play();}catch{/* Audible autoplay may need an intentional click. */}state();}
 audio.addEventListener("play",state);audio.addEventListener("pause",state);
 audio.addEventListener("error",()=>{unavailable=true;state();});
 toggle.addEventListener("click",()=>{if(unavailable)return;if(audio.paused)play();else audio.pause();state();});
 volume.addEventListener("input",()=>{audio.volume=Number(volume.value);});
 play();state();
})();
