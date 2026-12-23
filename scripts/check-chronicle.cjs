"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const root=path.join(__dirname,".."),app=fs.readFileSync(path.join(root,"app.js"),"utf8"),css=fs.readFileSync(path.join(root,"styles.css"),"utf8");
function node(tag="div"){return {tag,children:[],dataset:{},attrs:{},listeners:{},classList:{toggle(){}},append(...xs){this.children.push(...xs);},replaceChildren(){this.children=[];},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,f){this.listeners[k]=f;}};}
const nodes={};const doc={body:{dataset:{}},getElementById(id){return nodes[id]??(nodes[id]=node());},createElement:node,querySelectorAll(){return [];}};
const idx=JSON.parse(fs.readFileSync(path.join(root,"data/index.json"),"utf8"));
const memories=idx.memories.map(p=>JSON.parse(fs.readFileSync(path.join(root,"data",p),"utf8")));
const sandbox={clearTimeout(){},window:{scrollY:0,scrollTo(){},addEventListener(){}},requestAnimationFrame:fn=>fn(),document:doc,MemoryStore:{load:()=>new Promise(()=>{})},memories,URL,location:{href:"https://example.org/"},history:{replaceState(){},pushState(){}},console};
vm.createContext(sandbox);vm.runInContext(app,sandbox);vm.runInContext("catalog={features:memories};features=memories;mapLoading=true;renderChronicle();",sandbox);
const cards=nodes.entries.children.map(li=>li.children[0]),timeline=nodes["timeline-items"].children;
assert.equal(cards.length,memories.length);assert.equal(timeline.length,memories.length);
for(const btn of [...cards,...timeline]){
 assert.ok(btn.dataset.memory);assert.equal(btn.attrs["aria-pressed"],"false");
 assert.equal(btn.children[0].className,"memory-thumb");assert.equal(btn.children[0].children[0].tag,"img");
 assert.equal(btn.children[1].children[0].className,"memory-title");assert.equal(btn.children[1].children[1].className,"memory-date");
 assert.ok(btn.attrs["aria-label"]);assert.ok(btn.title);
}
assert.equal(cards.find(card=>card.dataset.memory==="pantai-pasut").children[1].children[1].textContent,"23 Aug 2025");
assert.equal(cards.find(card=>card.dataset.memory==="dino-park-batu").children[1].children[1].textContent,"26 Mar 2026");
assert.deepEqual(cards.map(card=>card.dataset.memory),[...memories].sort((a,b)=>[b.properties.capture.date,b.properties.capture.time].filter(Boolean).join("T").localeCompare([a.properties.capture.date,a.properties.capture.time].filter(Boolean).join("T"))).map(f=>f.id));
assert.ok(cards.find(card=>card.dataset.memory==="pantai-pasut").children[0].children.some(el=>el.className==="thumb-play"));
assert.equal(cards.at(-1).children[1].children[1].textContent,"Undated");
assert.match(css,/\.memory-thumb\{[^\n]+aspect-ratio:1/);
assert.match(css,/\.memory-thumb img\{[^\n]+object-fit:cover/);
cards.find(card=>card.dataset.memory.startsWith("mount-agung")).listeners.click();assert.equal(nodes.title.textContent,"Mount Agung");assert.equal(doc.body.dataset.view,"explore");
 nodes.chronicle.listeners.click();assert.equal(doc.body.dataset.view,"chronicle");
console.log("Chronicle cards, date formatting, video badge, uniform crop, selection, and timeline passed.");

