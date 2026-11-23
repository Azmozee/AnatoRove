// Run from the project root with Node and sharp available.
// Rebuilds artwork while keeping every published target's source data attributes.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const atlas=require('../../content/miller-2d-complete-atlas.json');
const {n,esc,group,defs}=require('./drawing.cjs');
const {boneSeries}=require('./bones.cjs');
const {muscleArt}=require('./muscles.cjs');
const {jointArt}=require('./joints.cjs');
const {detail}=require('./details.cjs');
const {trace}=require('./engraving.cjs');
const {specimens}=require('./reference-specimens.cjs');
const {osteology}=require('./regions.cjs');
const script=fs.readFileSync(path.join(__dirname,'interaction.js'),'utf8');
const book={
 B1:'The canine skeleton',B2:'Cranium & face',B3:'Mandible, hyoid & dentition',B4:'Vertebral column & thorax',
 B5:'Scapula, clavicle & humerus',B6:'Antebrachium & manus',B7:'Pelvis, femur & sesamoids',B8:'Crus & pes',
 M1:'Facial & auricular muscles',M2:'Deep muscles of the head',M3:'Neck & back',M4:'Thorax, diaphragm & abdomen',
 M5:'Shoulder & brachium',M6:'Antebrachium & manus',M7:'Pelvis & thigh',M8:'Crus, pes & limb joints'
};
const kinds={spine_crest:'Spine / crest',process:'Process',tubercle:'Tubercle',tuberosity:'Tuberosity',epicondyle:'Epicondyle',trochanter:'Trochanter',fossa:'Fossa',surface:'Bone surface',border:'Bone margin',notch_groove:'Notch / groove',articular_surface:'Articular surface',foramen:'Foramen / canal',sub_bone:'Osseous detail',origin_site:'Origo',insertion_site:'Insertio',head_or_division:'Head / division',belly_fascicles:'Belly / fascicles',opening_or_ring:'Opening',tendon_or_aponeurosis:'Tendon / aponeurosis',bone:'Bone',muscle:'Muscle',joint:'Articulation'};
function title(x,y,s,size,fill,extra=''){return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}" ${extra}>${esc(s)}</text>`;}
function short(s){return s.replace(/\s*[([][\s\S]*$/,'').replace(/\s+[—–].*$/,'').trim()||s;}
function kind(s,p){
 if(p&&s.id.startsWith('canis.joint.'))return /menisci|disc/.test(p.partId)?'Fibrocartilage':'Articular detail';
 return kinds[p?.category||s.id.split('.')[1]];
}
function angle(s){
 const o=s.specificParts.find(p=>p.category==='origin_site'),i=s.specificParts.find(p=>p.category==='insertion_site');
 return o&&i?Math.atan2(i.py-o.py,i.px-o.px)*180/Math.PI:0;
}
function entries(plate,studies){
 const entries=[];
 function add(s,p,m){
   const id=p?p.partId:s.id;
   const [,type,key]=s.id.split('.');
   const name=p?p.name:s.name;
   const category=p?`data-parent="${esc(s.id)}" data-name="${esc(name)}" data-category="${esc(p.category)}"`:`data-name="${esc(name)}" data-type="${type}"`;
   const tag=`<g id="${esc(id)}" class="anatomy-${p?'subpart':'structure'}-node" data-id="${esc(id)}" ${category} data-plate="${esc(m.plateId)}" data-x="${m.x}" data-y="${m.y}" data-zoom="${m.zoomScale}" data-viewbox="${esc(m.viewBox)}"`;
   const useStudy=studies.has(key)&&(!p||p.category==='belly_fascicles');
   const art=useStudy?`<use href="#study-${key}"/>`:p?detail(s,p):type==='bone'?boneSeries(key):type==='joint'?jointArt(key):muscleArt(key);
   const x=p?p.px:m.x*1600,y=p?p.py:m.y*1100;
   const rot=type==='muscle'&&(!p||['head_or_division','belly_fascicles','origin_site','insertion_site','tendon_or_aponeurosis'].includes(p.category))?angle(s):0;
   entries.push({s,p,id,tag,name,art,x,y,m,rot,short:short(name)});
 }
 for(const s of atlas.structures){
   for(const m of s.miller2dMarkers)if(m.plateId===plate.plateId)add(s,null,m);
   for(const p of s.specificParts)if(p.plateId===plate.plateId)add(s,p,p);
 }
 assert.equal(entries.length,plate.structureCount+plate.specificPartCount);
 for(const e of entries){
   const distance=Math.min(...entries.filter(o=>o!==e).map(o=>Math.hypot(e.x-o.x,e.y-o.y)));
   const max=e.p?.partId?31:plate.code==='B1'?37:54;
   e.radius=Math.min(max,distance*(e.p ? .37 : .52));
   const [bx,by,bw,bh]=e.m.viewBox.split(' ').map(Number);
   const clearance=Math.min(e.x-bx,bx+bw-e.x,e.y-by,by+bh-bw*.144-e.y);
   e.focus=Math.min((e.p?76:133)/58,Math.max(12,clearance-5)/62);
 }
 return entries;
}
function layoutLabels(plate,es){
 const labels=[];
 const ordered=[...es.filter(e=>!e.p),...es.filter(e=>e.p&&plate.code.startsWith('B'))];
 for(const e of ordered){
   let label=e.short;
   if(label.length>37)label=label.slice(0,34).replace(/\s+\S*$/,'')+'…';
   const size=e.p?10:12,w=label.length*size*.54+6,h=size+4;
   const r=e.radius;
   const slots=[[0,r+9],[0,-r-8],[r+w/2+4,0],[-r-w/2-4,0],[w*.32,r+8],[-w*.32,r+8]];
   if(!e.p){
     for(const dy of [r+16,-r-16,r+34,-r-34,r+49,-r-49]){
       for(const dx of [0,-w*.46,w*.46,-w*.86,w*.86])slots.push([dx,dy]);
     }
   }
   for(const [dx,dy] of slots){
     const x=e.x+dx,y=e.y+dy;
     if(x-w/2<12||x+w/2>1588||y<107||y>1020)continue;
     if(labels.some(l=>Math.abs(x-l.x)<(w+l.w)/2+2&&Math.abs(y-l.y)<(h+l.h)/2+2))continue;
     if(es.some(o=>o!==e&&Math.hypot(Math.max(0,Math.abs(x-o.x)-w/2),Math.max(0,Math.abs(y-o.y)-h/2)) < o.radius*.86+1))continue;
     labels.push({x,y,w,h});
     const leader=Math.hypot(dx,dy)>r+26?`<path class="specimen-label" d="M0 0 L${n(dx)} ${n(dy)}" fill="none" style="stroke:#9ca096;stroke-width:.8;opacity:.58"/>`:'';
     e.label=leader+title(dx,dy+size*.34,label,size,e.p?'#b9b7a9':'#f0e8d4','text-anchor="middle" class="specimen-label"');break;
   }
 }
}
function node(e){
 const {p,s,x,y,rot}=e;
 const name=esc(e.name),label=esc(e.short),k=esc(kind(s,p));
 const description=esc(p?.description||s.shortDefinition||s.shortDescription||s.name);
 const overview=n(e.radius/55);
 // Both scales act about the published anchor. Focus enlargement does not move it.
 return `${e.tag} tabindex="0" role="button" aria-label="${name}" aria-pressed="false" data-kind="${k}" data-short-name="${label}">
<title>${name}</title><desc>${description}</desc>
<g transform="translate(${n(x)} ${n(y)})">
<circle class="hit" r="${n(Math.max(4,e.radius*.98))}"/>
${e.label||''}<g class="specimen" style="--overview: ${overview}; --detail: ${n(e.focus)}"><g transform="rotate(${n(rot)})">${e.art}</g></g>
</g></g>`;
}
const css=`text{font-family:"Segoe UI",Arial,sans-serif}.plate-heading{font-family:Georgia,serif}.specimen-label{paint-order:stroke;stroke:#182329;stroke-width:3;stroke-linejoin:round;pointer-events:none}
[data-viewbox]{cursor:pointer;outline:none}.hit{fill:transparent}.specimen{transform:scale(var(--overview));transform-origin:0 0}
[mask="url(#specimen-window)"]{clip-path:url(#specimen-hit-boundary)}
[data-viewbox]:hover .specimen,[data-viewbox]:focus-visible .specimen,[data-viewbox][data-active] .specimen{filter:drop-shadow(0 0 1.2px #fff4bd) drop-shadow(0 0 2px #e3bb6f)}
.inspecting [data-viewbox]{opacity:.12}.inspecting [data-context]{opacity:.45}.inspecting [data-active]{opacity:1}
.inspecting [data-active] .specimen{transform:scale(var(--detail))}.inspecting .specimen-label,.inspecting .plate-trim{visibility:hidden}
.inspecting #layer-base-illustration{opacity:.18}
.inspecting [data-viewbox]:hover,.inspecting [data-viewbox]:focus-visible{opacity:.84}.inspecting [data-active]:hover,.inspecting [data-active]:focus-visible{opacity:1}
#overview-control{cursor:pointer}#overview-control:focus-visible text{text-decoration:underline}
`;
function referenceFor(code){return code==='B1'?'skeleton':/B[23]/.test(code)?'skull':/M[12]/.test(code)?'face':code.startsWith('B')?'skeleton':'body';}
function ref(key,x,y,w,h,color,opacity=1){return `<use href="#reference-${key}" x="${x}" y="${y}" width="${w}" height="${h}" color="${color}" opacity="${opacity}"/>`;}
function base(p,es){
 const isBone=p.code.startsWith('B'),key=referenceFor(p.code);
 let backdrop='';
 if(p.code==='B1')backdrop=ref('skeleton',28,116,1525,892,'#e2d3ad',.44);
 else if(isBone)backdrop=osteology(p);
 else{
  // A study sheet separates deep and superficial structures into anchored
  // specimens. A fine leader connects each origin and insertion to its belly.
  const leaders=[];
  for(const e of es.filter(e=>!e.p&&e.s.id.includes('.muscle.'))){
    for(const p of e.s.specificParts.filter(p=>p.category==='origin_site'||p.category==='insertion_site')){
      const dx=p.px-e.x,dy=p.py-e.y;
      leaders.push(`M${n(e.x+dx*.13)} ${n(e.y+dy*.13)} Q${n(e.x+dx*.54-dy*.065)} ${n(e.y+dy*.54+dx*.065)} ${p.px} ${p.py}`);
    }
  }
  backdrop=ref(key,100,146,1400,846,'#deb895',.085)+`<path d="${leaders.join(' ')}" fill="none" stroke="#bcbda8" stroke-width="1" opacity=".26"/>`;
 }
 return `<g id="layer-base-illustration" pointer-events="none">${backdrop}</g>
 <g class="plate-trim" pointer-events="none">
 <rect x="0" y="0" width="1600" height="99" fill="#152127"/>
 ${title(38,35,isBone?'CANINE ANATOMY    /    OSTEOLOGY':'CANINE ANATOMY    /    MYOLOGY & ARTHROLOGY',12,'#c8ad79','letter-spacing="2.3" font-weight="600"')}
 ${title(36,77,p.code+'   '+book[p.code],36,'#fff2d8','class="plate-heading"')}
 ${ref(key,1025,7,180,82,'#d8caae')}
 ${title(1228,40,p.structureCount+' structures    /    '+p.specificPartCount+' details',16,'#f0e4cc')}
 ${title(1228,67,'Select a specimen to magnify',13,'#c3c7bf')}
 <path d="M36 99 H1564 M36 1041 H1564" fill="none" stroke="#68716a" stroke-width="1"/>
 ${title(38,1073,'AnatoRove   /   Canis lupus familiaris',15,'#dfd6be','class="plate-heading"')}
 ${title(383,1073,isBone?'Cortical bone   ·   Articular cartilage   ·   Landmark details':'Origo',12,isBone?'#b8bbaa':'#e79278')}
 ${isBone?'':title(435,1073,'Insertio',12,'#8ec6c0')+title(500,1073,'Muscle belly   ·   Tendon   ·   Ligament',12,'#c1c6b9')}
 ${title(1562,1073,'Draft pending veterinary review',12,'#b4b6ab','text-anchor="end"')}
 </g>`;
}
async function main(){
 const references=new Map();
 const studies=await specimens();
 for(const key of ['skeleton','skull','face','body'])references.set(key,await trace(key));
 const results=[];
 for(const p of atlas.plates){
   const es=entries(p,studies);
   layoutLabels(p,es);
   const key=referenceFor(p.code);
   const studyKeys=new Set(es.map(e=>e.s.id.split('.').pop()).filter(k=>studies.has(k)));
   const content=`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1100" width="1600" height="1100" data-plate-id="${p.plateId}" data-plate-code="${p.code}" aria-labelledby="plate-title">
<title id="plate-title">${esc(p.title)}</title><desc>${esc(p.subtitle)}. Isolated specimen studies at Miller atlas anchors. Select a specimen for its detail view. Select it again or press Escape to return.</desc>
<defs>${defs}
<radialGradient id="paper"><stop stop-color="#29343a"/><stop offset="1" stop-color="#19252b"/></radialGradient>
<linearGradient id="depression" x2=".4" y2="1"><stop stop-color="#806749"/><stop offset=".52" stop-color="#b89b73"/><stop offset="1" stop-color="#e9d5ad"/></linearGradient>
<radialGradient id="edge-fade"><stop offset=".58" stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient>
<mask id="specimen-window" maskUnits="userSpaceOnUse" x="-50" y="-43" width="100" height="86"><ellipse rx="48" ry="39" fill="url(#edge-fade)"/></mask>
<clipPath id="specimen-hit-boundary"><ellipse rx="48" ry="39"/></clipPath>
${references.get(key)}${Array.from(studyKeys,k=>studies.get(k)).join('')}</defs>
<style>${css}</style><rect width="1600" height="1100" fill="url(#paper)"/>
${base(p,es)}
<g id="layer-parent-structures">${es.filter(e=>!e.p).map(node).join('\n')}</g>
<g id="layer-specific-subparts">${es.filter(e=>e.p).map(node).join('\n')}</g>
<g id="selection-caption" visibility="hidden"><rect x="0" y="0" width="600" height="82" rx="3" fill="#152127" fill-opacity=".97"/><g pointer-events="none">
<text id="selection-type" x="12" y="17" font-size="10" fill="#d6b782" font-weight="600"/>
<text id="selection-name" x="12" y="39" font-size="16" fill="#fff3da" class="plate-heading"/></g>
<g id="overview-control" role="button" aria-label="Return to overview" tabindex="0"><rect x="493" y="1" width="105" height="22" fill="#152127"/><text x="588" y="16" text-anchor="end" fill="#e0ddcb" font-size="10">↶  Overview</text></g></g>
<script><![CDATA[${script}]]></script></svg>\n`;
   results.push([p.svgRelativePath,content]);
 }
 for(const [filename,content] of results)fs.writeFileSync(filename,content);
 console.log('Rendered '+results.length+' plates.');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
