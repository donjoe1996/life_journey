/* Presentation-independent memory catalog. Each JSON file is a valid GeoJSON Point Feature. */
(function(root){
  "use strict";
  const isFiniteNumber=n=>typeof n==="number" && Number.isFinite(n);
  function validate(record){
    const p=record?.properties,c=record?.geometry?.coordinates;
    if(record?.schemaVersion!==1 || record.type!=="Feature" || record.geometry?.type!=="Point" || !Array.isArray(c) || c.length!==2 || !isFiniteNumber(c[0]) || !isFiniteNumber(c[1]) || Math.abs(c[0])>180 || Math.abs(c[1])>90)throw Error("Invalid memory geometry");
    if(typeof record.id!=="string" || !/^[a-z0-9][a-z0-9-]*$/.test(record.id) || p?.id!==record.id || !p?.title || typeof p.photo!=="string" || !/^assets\/photos\/[a-z0-9-]+\.(webp|jpg|jpeg|png)$/i.test(p.photo) || !p.capture || !p.terrain)throw Error("Invalid memory properties");
    return record;
  }
  async function readJSON(path){const r=await fetch(path);if(!r.ok)throw Error("Missing "+path);return r.json();}
  async function loadIndex(){const index=await readJSON("./data/index.json");if(index.schemaVersion!==1||!Array.isArray(index.memories)||new Set(index.memories).size!==index.memories.length||index.memories.some(path=>!/^memories\/[a-z0-9][a-z0-9-]*\.json$/.test(path)))throw Error("Invalid catalog index");return index;}
  async function load(){
    const index=await loadIndex();
    const features=await Promise.all(index.memories.map(async path=>validate(await readJSON("./data/"+path))));
    if(new Set(features.map(f=>f.id)).size!==features.length)throw Error("Duplicate memory id");
    return {type:"FeatureCollection",features};
  }
  root.MemoryStore={validate,loadIndex,load};
})(globalThis);
