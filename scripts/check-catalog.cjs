"use strict";
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
require(path.join(root,"memory-store.js"));
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),"utf8"));
const idx=read("data/index.json"), ids=new Set(), records=new Set(), photos=new Set(), videos=new Set();
if(idx.schemaVersion!==1||!Array.isArray(idx.memories)||new Set(idx.memories).size!==idx.memories.length)throw Error("Invalid index");
for(const entry of idx.memories){
  if(!/^memories\/[a-z0-9][a-z0-9-]*\.json$/.test(entry))throw Error("Invalid index path: "+entry);
  const record=MemoryStore.validate(read("data/"+entry)), expected=MemoryStore.expectedPaths(record);
  if(entry!==expected.record || record.properties.photo!==expected.photo)throw Error("Date-first names do not match record "+record.id);
  if(ids.has(record.id)||photos.has(expected.photo))throw Error("Duplicate ID or photo: "+record.id);
  ids.add(record.id);records.add(entry);photos.add(expected.photo);
  if(!fs.statSync(path.join(root,expected.photo)).isFile())throw Error("Photo missing: "+expected.photo);
  if(expected.video){
    if(videos.has(expected.video)||!fs.statSync(path.join(root,expected.video)).isFile())throw Error("Duplicate or missing video: "+expected.video);
    videos.add(expected.video);
  }
  console.log("PASS",entry,expected.photo,expected.video||"");
}
for(const name of fs.readdirSync(path.join(root,"data/memories")))if(name.endsWith(".json")&&!records.has("memories/"+name))throw Error("Unindexed record: "+name);
for(const name of fs.readdirSync(path.join(root,"assets/photos")))if(/\.(webp|jpe?g|png)$/i.test(name)&&!photos.has("assets/photos/"+name))throw Error("Unindexed image: "+name);
if(fs.existsSync(path.join(root,"assets/videos")))for(const name of fs.readdirSync(path.join(root,"assets/videos")))if(/\.mp4$/i.test(name)&&!videos.has("assets/videos/"+name))throw Error("Unindexed video: "+name);
console.log("Catalog valid: "+ids.size+" memories.");


const yearOnly={id:"year-test",properties:{capture:{date:"2017",precision:"year"}}};
if(MemoryStore.fileStem(yearOnly)!=="2017--year-test")throw Error("Year-only filename mismatch");
