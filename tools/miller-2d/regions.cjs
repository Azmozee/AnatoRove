const {n,group,line,bone,path}=require('./drawing.cjs');
const {boneArt,scroll}=require('./bones.cjs');
const {tooth}=require('./details.cjs');

function at(key,x,y,s,r=0){
 return group(`translate(${x} ${y}) rotate(${r}) scale(${s})`,boneArt(key));
}
function foot(hind){
 const ph=hind?'phalanges_pes':'phalanges_manus',met=hind?'metatarsals':'metacarpals';
 return at(hind?'tarsus':'carpus',0,-64,.82)+at(met,0,0,1.05)+at(ph,0,73,1.02);
}
function ribcage(){
 let ink='';
 for(let i=0;i<13;i++){
   const x=-75+i*11,y=Math.sin(i/13*Math.PI)*-3,depth=29+30*Math.sin(i/13*Math.PI+.38)-i*.8;
   ink+=group(`translate(${x} ${y})`,bone(`M0-3 Q11-7 13 4 Q25 ${n(depth*.55)} 8 ${n(depth)} L5 ${n(depth+5)} Q20 ${n(depth*.5)} 8 5 Q5-1 0 0Z`));
 }
 return ink;
}
function dentition(x,y,adult){
 const quadrant=upper=>['incisor','incisor','incisor','canine',...Array(adult?4:3).fill('premolar'),...Array(adult?(upper?2:3):0).fill('molar')];
 let art='';
 for(const upper of [true,false])for(const side of [-1,1]){
   quadrant(upper).forEach((kind,i)=>{
    const t=i/(adult?10:6),h=upper?-1:1;
    const tx=side*(10+25*i),ty=h*(26+Math.pow(t,1.55)*56);
    const sc=(kind==='incisor'?.48:kind==='canine'?.85:.55)*(adult?1:.85);
    const crown=adult&&((upper&&i===7)||(!upper&&i===8))?'carnassial':kind;
    art+=group(`translate(${n(tx)} ${n(ty)}) rotate(${n(-side*h*t*31)}) scale(${n(sc*side)} ${n(-h*sc)})`,tooth(crown));
   });
 }
 return group(`translate(${x} ${y})`,art);
}
function hyoid(){
 let art=at('basihyoid',1130,465,1.5);
 for(const side of [-1,1]){
  const chain=at('stylohyoid',126,9,1.37,-28)+at('epihyoid',79,82,1.13,-42)+at('ceratohyoid',50,126,1.12,-45)+at('thyrohyoid',72,157,1.07,52);
  art+=group(`translate(1130 316) scale(${side} 1)`,chain);
 }
 return art;
}
function dorsalSkull(palatal){
 const outer='M-86-9 Q-83-16-68-18 L-29-20 Q-17-21-7-29 L2-27 Q14-35 29-38 Q50-43 65-30 L75-24 77-13 86-8 83 0 86 8 77 13 75 24 65 30 Q47 42 29 38 Q14 35 2 27 L-7 29 Q-18 22-29 20 L-68 18 Q-83 16-86 9Z M1-24 Q11-32 31-35 Q48-37 56-27 Q41-30 27-24 Q12-18 1-24Z M1 24 Q12 18 27 24 Q41 30 56 27 Q48 37 31 35 Q10 32 1 24Z';
 let art=bone(outer);
 for(const side of [-1,1]){
   const half=palatal?line('M-77 4 Q-62 9-45 10 Q-21 12-14 13 L-9 10-4 12 3 9-1 4 M6 10 Q18 12 32 9 L43 5','#977a59',1.4)+group('translate(47 16) rotate(-21) scale(.48 .35)',boneArt('patella'))+
    Array.from({length:10},(_,i)=>group(`translate(${-79+i*7.5} ${i<3?4+i*2.6:13+i*.35}) rotate(90) scale(${i===3?.26:.16} ${i===3?.27:.18})`,tooth(i<3?'incisor':i===3?'canine':i<8?'premolar':'molar'))).join(''):
    line('M-84 4 L-70 6-58 5-28 7-19 4-12 7-6 3 M-63 7 L-62 13-58 16 M-13 14 L-8 12-7 16 0 13 3 16 11 13 M16 3 L19 7 17 10 25 11 27 18 34 21 M56 0 L56 8 60 12 58 17 65 23','#987c5c',1.1);
   art+=group(`scale(1 ${side})`,half);
 }
 if(palatal)art+=path('M-2-10 Q11-12 23-9 L30-4 28 0 30 4 23 9 Q9 11-2 10 L5 3 14 0 5-3Z','#62554a')+group('translate(72 0) rotate(90) scale(.42)',boneArt('occipital'));
 else art+=line('M-84 0 L-63 0-57 1-52-1-28 0-21-1-10 0-5-1 15 0 27-2 59-1 75 0','#967551',1.4);
 return art;
}
function sagittalSkull(){
 let art=bone('M-88 5 Q-59-4-37-13 L-12-21 Q5-40 30-40 Q62-44 73-25 L79-31 80-20 84-14 81-1 84 13 76 16 68 11 60 17 48 11 Q32 19 14 14 L-10 11-35 17-66 19-82 16Z');
 art+=path('M-74 6 Q-48-1-23-14 L-7-16-4 3 Q-29 7-51 12 L-74 13Z','#76614d')+
  path('M3-15 Q8-34 31-35 Q55-39 67-25 Q72-15 63-8 L45 0 28 2 15-4Z','#6a5b50','#bba784',1.8)+line('M-69 10 Q-45 4-17 1 M-59 1 Q-39-5-21-9','#e0ccaa',1.7)+
  group('translate(-14 -7) scale(.39 .51)',scroll(1.7))+group('translate(-29 0) scale(.46 .3)',scroll(1.3));
 return art;
}
// Low-contrast assembled specimens provide orientation beneath the independently
// selectable details. The disarticulated studies are diagrammatic projections.
function osteology(p){
 let ink='';
 switch(p.code){
 case 'B2':
   return `<g opacity=".2"><use href="#reference-skull" x="95" y="147" width="610" height="360" color="#d9cdae"/>
   ${group('translate(1190 323) scale(3.74)',dorsalSkull(false))}${group('translate(393 780) scale(3.75)',dorsalSkull(true))}
   ${group('translate(1194 794) scale(3.62)',sagittalSkull())}</g>
   <g fill="#a6ada4" font-size="13"><text x="48" y="117">Lateral</text><text x="825" y="117">Dorsal</text><text x="48" y="571">Palatal</text><text x="825" y="571">Median sagittal</text></g>`;
 case 'B3':
   return `<g opacity=".28">${group('translate(412 358) scale(6.2)','<use href="#study-mandible"/>')}${hyoid()}</g>
   <g opacity=".86"><text x="112" y="752" font-size="16" fill="#dbd3ba">Permanent dentition · 42 teeth</text><text x="871" y="752" font-size="16" fill="#dbd3ba">Deciduous dentition · 28 teeth</text>
   ${dentition(410,879,true)}${dentition(1171,879,false)}</g>`;
 case 'B4':
   ink=at('atlas',235,267,2.2)+at('axis',503,270,2.3)+at('cervical_vertebrae',773,270,2.6)+at('thoracic_vertebrae',1064,270,2.4)+at('lumbar_vertebrae',1352,270,2.55)+group('translate(586 618) scale(3.6)',ribcage())+at('sacrum',237,716,2.4);
   break;
 case 'B5':
   ink=at('scapula',314,507,5.8,-12)+group('translate(616 504) rotate(12) scale(4.6)',`<use href="#study-scapula"/>`)+at('humerus',1038,535,5.5)+group('translate(1354 529) rotate(-8) scale(5.3)',`<use href="#study-humerus"/>`);
   break;
 case 'B6':
   ink=at('radius',302,527,6,-4)+at('ulna',564,509,6,4)+group('translate(1148 558) scale(3.72)',foot(false));break;
 case 'B7':
   ink=at('os_coxae',400,497,6.5,-18)+at('femur',1120,515,6)+at('patella',1320,671,1.8)+at('fabellae',1350,790,1.3);break;
 case 'B8':
   ink=at('tibia',315,508,6)+at('fibula',587,531,6)+group('translate(1146 559) scale(3.8)',foot(true));break;
 }
 return `<g opacity=".15">${ink}</g>`;
}
module.exports={osteology};
