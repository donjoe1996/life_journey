"use strict";
(()=>{
 const audio=document.getElementById("soundtrack-audio"), toggle=document.getElementById("soundtrack-toggle"), volume=document.getElementById("soundtrack-volume");
 if(!audio||!toggle||!volume)return;
 // The complete soundtrack is hosted as small MP3 segments on GitHub Pages.
 const tracks=Array.from({length:9},(_,i)=>"./assets/music/soundtrack-"+String(i).padStart(2,"0")+".mp3");
 let index=0, failed=false, pending=false, request=0, noticeTimer;
 audio.volume=Number(volume.value);
 audio.loop=false; // Loop the playlist, not each segment.
 function state(){
   const playing=!audio.paused&&!failed;
   toggle.setAttribute("aria-pressed",String(playing));
   toggle.textContent=playing?"Pause music":failed?"Retry music":"Play music";
   toggle.setAttribute("data-icon",playing?"music-on":failed?"replay":"music");
   toggle.title=failed?"Soundtrack failed — click to retry":playing?"Pause soundtrack":pending?"Loading soundtrack":"Play soundtrack";
   toggle.setAttribute("aria-label",toggle.title);
 }
 function notice(message){
   const toast=document.getElementById("toast");
   if(!toast)return;
   clearTimeout(noticeTimer);toast.textContent=message;toast.hidden=false;
   noticeTimer=setTimeout(()=>{toast.hidden=true;},3500);
 }
 function loadTrack(i){
   index=i;failed=false;audio.src=tracks[i];audio.load();state();
 }
 async function play(manual=false){
   const current=++request;pending=true;state();
   try{await audio.play();if(current===request)failed=false;}
   catch(error){
     if(current!==request)return;
     // Browser autoplay policy is recoverable through the same play button.
     failed=error?.name!=="NotAllowedError"&&error?.name!=="AbortError";
     if(manual)notice(failed?"Soundtrack could not load. Tap music to retry.":"Tap music to start playback.");
   }finally{if(current===request){pending=false;state();}}
 }
 audio.addEventListener("play",()=>{failed=false;state();});
 audio.addEventListener("pause",state);
 audio.addEventListener("error",()=>{failed=true;pending=false;state();});
 audio.addEventListener("ended",()=>{loadTrack((index+1)%tracks.length);play();});
 toggle.addEventListener("click",()=>{
   if(!audio.paused&&!failed){++request;pending=false;audio.pause();state();return;}
   if(failed){loadTrack(index);}
   play(true);
 });
 volume.addEventListener("input",()=>{audio.volume=Number(volume.value);});
 loadTrack(0);
 play();state();
})();
