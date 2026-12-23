/* Presentation-independent memory catalog. Each JSON file is a valid GeoJSON Point Feature. */
(function(root){
  "use strict";
  const isFiniteNumber=n=>typeof n==="number" && Number.isFinite(n);
  function validate(record){
    const p=record?.properties,c=record?.geometry?.coordinates;
    if(record?.schemaVersion!==1 || record.type!=="Feature" || record.geometry?.type!=="Point" || !Array.isArray(c) || c.length!==2 || !isFiniteNumber(c[0]) || !isFiniteNumber(c[1]) || Math.abs(c[0])>180 || Math.abs(c[1])>90)throw Error("Invalid memory geometry");
    if(typeof record.id!=="string" || !/^[a-z0-9][a-z0-9-]*$/.test(record.id) || p?.id!==record.id || !p?.title || typeof p.photo!=="string" || !/^assets\/photos\/[a-z0-9-]+\.(webp|jpg|jpeg|png)$/i.test(p.photo) || !p.capture || !p.terrain)throw Error("Invalid memory properties");
    if(p.media!==undefined){
      if(p.media?.type!=="video"||typeof p.media.src!=="string"||p.media.src!==expectedPaths(record).video||!isFiniteNumber(p.media.durationSeconds)||p.media.durationSeconds<=0)throw Error("Invalid video media");
    }
    return record;
  }
  // Date is derived only from the record; unknown dates are not invented.
  function fileStem(record){
    const id=record?.id,date=record?.properties?.capture?.date;
    if(typeof id!=="string"||!/^[a-z0-9][a-z0-9-]*$/.test(id))throw Error("Invalid memory ID");
    if(date==null || date==="")return "undated--"+id;
    if(/^\d{4}$/.test(date)&&date!=="0000"&&record.properties.capture.precision==="year")return date+"--"+id;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+"T00:00:00Z"))||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date)throw Error("Invalid capture date");
    const redundant="-"+date.replaceAll("-","");
    const slug=id.endsWith(redundant)&&id.length>redundant.length?id.slice(0,-redundant.length):id;
    return date+"--"+slug;
  }
  function expectedPaths(record){
    const stem=fileStem(record);
    return {stem,record:"memories/"+stem+".json",photo:"assets/photos/"+stem+".webp",...(record.properties?.media?.type==="video"?{video:"assets/videos/"+stem+".mp4"}:{})};
  }
  async function readJSON(path){const r=await fetch(path,{cache:"no-cache"});if(!r.ok)throw Error("Missing "+path);return r.json();}
  async function loadIndex(){const index=await readJSON("./data/index.json");if(index.schemaVersion!==1||!Array.isArray(index.memories)||new Set(index.memories).size!==index.memories.length||index.memories.some(path=>!/^memories\/[a-z0-9][a-z0-9-]*\.json$/.test(path)))throw Error("Invalid catalog index");return index;}
  async function load(){
    const index=await loadIndex();
    const features=await Promise.all(index.memories.map(async path=>{const record=validate(await readJSON("./data/"+path));const expected=expectedPaths(record);if(path!==expected.record||record.properties.photo!==expected.photo)throw Error("Filename does not match capture date/ID: "+record.id);return record;}));
    if(new Set(features.map(f=>f.id)).size!==features.length)throw Error("Duplicate memory id");
    return {type:"FeatureCollection",features};
  }
  root.MemoryStore={validate,fileStem,expectedPaths,loadIndex,load};
})(globalThis);

