const {n,group,path,line,bone,collagen,flesh}=require('./drawing.cjs');
const {boneArt,scroll}=require('./bones.cjs');
const {muscleArt,architecture}=require('./muscles.cjs');
const {jointDetail,band}=require('./joints.cjs');
const {substrate}=require('./attachments.cjs');

// Landmark locations in the artist's local bone contours, in atlas feature order.
// Plate-space anchors are applied separately by the renderer.
const sites={
 scapula:'0,-13 -14,32 -13,24 -17,-12 10,-17 -2,-10 -9,-29 0,-43 -27,-10 -17,25 14,-8 -37,-35 30,-31 -10,31 -4,41 -17,35 -16,30 2,33',
 humerus:'10,-37 5,-25 -9,-40 -10,-22 -1,-35 -4,-34 -6,-5 -8,-9 6,-16 5,-8 -2,1 5,26 4,40 12,37 -9,36 0,30 3,27 5,33',
 ulna:'-6,-42 7,-30 1,-22 9,-13 5,-12 4,-9 -4,-7 -3,4 5,39 8,45',
 femur:'-22,-36 -24,-34 -12,-29 7,-39 1,-34 0,-27 -7,-12 8,-11 3,4 6,23 5,38 5,42 6,32 4,39 7,34 11,32',
 tibia:'1,-39 0,-43 4,-34 12,-31 -10,-25 -6,-12 0,0 1,38 -7,43 7,37',
 occipital:'0,0 0,-29 20,18 35,20 15,13 -2,25',frontal:'33,-2 -2,-13 15,4',
 parietal:'0,4 -4,-20',interparietal:'0,-8 0,14',temporal:'-27,-5 -14,2 13,5 27,-7 14,0 23,14',
 ethmoid:'-11,-10 -1,-13 15,2',sphenoid:'-1,-18 0,0 10,-4 15,3 17,9',
 maxilla:'4,2 -17,18 9,16 11,4',incisive:'-24,13 7,13 16,-9',
 palatine:'-14,14 3,-10',nasal:'-25,9 8,-2',zygomatic:'20,8 -12,-12',lacrimal:'4,0',pterygoid:'1,-8 14,24',vomer:'2,2',
 mandible:'-41,18 -17,20 -30,19 26,-22 16,7 38,-2 33,14 18,9',
 atlas:'34,1 0,-21 -20,-8 -32,-3',axis:'-31,11 9,-20 23,1',
 cervical_vertebrae:'2,14 -24,9 -20,0',thoracic_vertebrae:'13,-32 20,-2 -13,-9',lumbar_vertebrae:'-1,13 31,12 -13,-3',
 sacrum:'0,-21 23,-17 1,5 13,-4',caudal_vertebrae:'0,0 -8,8 2,0',
 ribs:'-15,-39 -5,-35 16,2',costal_cartilage:'2,-3 15,-21',os_penis:'-26,0 0,0 35,-1',
 radius:'1,-40 0,-42 4,-36 -2,-30 -5,-24 -2,1 0,39 9,36 -11,40 4,35',
 intermedioradial_carpal:'1,-13 5,16',ulnar_carpal:'1,-5 2,17',accessory_carpal:'-22,0 26,0',
 os_coxae:'-4,1 4,3 -8,1 0,4 14,14 4,26',ilium:'-17,-19 4,11 -20,-34 -33,-19 -4,-33 -13,-14 -4,-11 8,18 9,5 20,23',
 ischium:'-10,-7 0,-20 12,-7 32,2 4,10 10,15',pubis:'-8,2 -9,-11 -22,-13 -8,13',patella:'0,-27 0,28 0,0',
 fibula:'0,-39 -1,2 5,40',talus:'1,-19 5,19',calcaneus:'0,-39 11,12 -8,15'
};
function location(k,part){
 const token=sites[k]?.split(' ')[part.index-1];return token?token.split(',').map(Number):[0,0];
}
const ink='#3c3330';
function holes(shape,nerves=false, count=1){
 let out=shape?bone(shape):'';
 for(let i=0;i<count;i++){
   const x=(i-(count-1)/2)*(count>3?12:19);
   out+=group(`translate(${x} ${i%2?2:-1}) scale(${count>3?.42:count>1?.69:1})`,
     path('M-15 3 Q-17-5-6-10 Q7-16 16-7 Q22 0 12 7 Q-3 18-15 3Z','#b69a76','#f2dfb7',1.6)+
     path('M-11 2 Q-13-4-4-7 Q8-12 13-6 Q18 0 9 5 Q-3 12-11 2Z',ink)+
     (nerves?line('M2 0 Q12-2 18 6 Q24 12 31 9','#e8ba66',2.4):''));
 }
 return out;
}
const segment='M-42-9 Q-30-20-8-20 Q10-24 33-15 L41-4 35 11 Q14 23-10 21 Q-31 20-40 10Z';
function tooth(kind) {
 const crown=kind==='canine'?'M-9 0 Q-12 18-5 33 Q9 21 13-2Z':kind==='molar'?'M-23-3 L-17 13-9 7-2 18 7 7 15 13 22-3Z':kind==='incisor'?'M-12-2 L-11 9-6 9-1 15 4 10 10 11 14-2Z':'M-23-1 L-15 9-11 7-1 25 5 12 11 15 20 3 24 0Z';
 const roots=/canine|incisor/.test(kind)?'M-9 0 Q-12-18 2-35 Q-1-15 9 0Z':'M-20 1 Q-23-12-17-29 Q-10-13-8-7 Q0-2 7-9 L16-29 Q20-12 19 0Z';
 return bone(roots)+path(crown,'url(#ivory)','#8e7a60',1.5)+line('M-8 0 Q1-3 9 0','#b59570',1.4);
}
function subBone(k,id){
 if(id.includes('ossicles'))return bone('M-34-14 Q-27-24-20-16 Q-15-7-23-5 L-16 19-20 23-29-4-35-6Z')+bone('M-8-12 Q-6-23 6-18 L14-10 9-7 5 9-1 14 0-5-11-2Z')+bone('M21 13 L27-7 Q30-15 35-7 L44 11 43 16 20 18Z M26 10 L31-4 38 10Z');
 if(/triadan|premolars|carnassial|upper_molars|upper_incisors/.test(id)){
   const kind=/canine/.test(id)?'canine':/incisor/.test(id)?'incisor':/carnassial|premolar/.test(id)?'carnassial':'molar';
   if(id.includes('incisors_canine'))return group('translate(23 0) scale(.75)',tooth('canine'))+[-1,0,1].map((v,i)=>group(`translate(${-18+v*12} 6) scale(${.38+i*.05})`,tooth('incisor'))).join('');
   if(/premolars|incisors|molars/.test(id))return [-1,0,1].slice(id.includes('molars_m1_m2')?1:0).map((v,i)=>group(`translate(${v*25} 0) scale(${.43+i*.1})`,tooth(kind))).join('');
   return tooth(kind);
 }
 if(/carpal_row|tarsal_row|middle_central_row/.test(id)){
   let list=id.startsWith('middle')?['central_tarsal']:id.startsWith('proximal')?k==='tarsus'?['talus','calcaneus']:['intermedioradial_carpal','ulnar_carpal','accessory_carpal']:k==='tarsus'?['tarsal_1','tarsal_2','tarsal_3','tarsal_4']:['carpal_1','carpal_2','carpal_3','carpal_4'];
   return list.map((b,i)=>group(`translate(${(i-(list.length-1)/2)*22} 0) scale(${list.length===1?.95:.54})`,boneArt(b))).join('');
 }
 if(/first_tarsal|second_tarsal|third_tarsal|fourth_tarsal/.test(id))return boneArt('tarsal_'+(['first','second','third','fourth'].indexOf(id.split('_')[0])+1));
 if(/sesamoid|fabella/.test(id)){
   if(id==='popliteal_sesamoid')return bone('M-11-8 Q-6-19 5-16 Q17-13 16-3 Q14 9 4 15 Q-6 19-12 9 Q-16 2-11-8Z');
   const count=id.endsWith('_9')?9:id.endsWith('_4')?4:id.includes('dorsal_plantar')?5:1;
   return Array.from({length:count},(_,i)=>group(`translate(${count===1?0:(i%5-Math.min(4,count-1)/2)*15} ${count>5?(i<5?-9:10):0}) rotate(${id.includes('medial')?17:-12}) scale(${count>1?.25:.65} ${count>1?.33:.7})`,boneArt('patella'))).join('');
 }
 if(/ungual/.test(id))return bone('M-34-9 Q-34-24-22-20 L-14-13-8-15 Q3-12 11-2 Q24 13 38 19 Q11 22-12 8 L-23 9-25 15-35 9Z','M-22-7 Q-3-10 12 5');
 if(/metacarpal_1|metatarsal_1|phalanges_p[12]|hallux|base_body_head/.test(id))return group(id.includes('middle')?'scale(.65 .65)':'scale(.6 1)',bone('M-14-30 Q-8-40 0-34 L7-37 16-29 10-21 Q5-10 6 8 L10 21 Q18 30 9 35 Q4 39 0 33 Q-8 39-12 32 L-10 22 Q-3 10-6-10Z','M-9-28 Q-1-23 8-29','M-12 28 Q-7 24 0 30 Q6 23 12 28 Q12 37 4 34 L0 32-6 35Z'));
 if(id.includes('manubrium')||id.includes('sternebrae')||id.includes('xiphoid'))return id.includes('xiphoid')?bone('M-39-5 L-12-6 16-14 Q40-16 39 0 Q31 18 13 13 L-11 5-40 5Z'):id.includes('manubrium')?bone('M-38-3 Q-21-8-5-11 L27-9 37-4 30 7 2 9-17 3-37 4Z'):group('scale(.95 .8)',boneArt('sternum'));
 if(id.includes('os_acetabuli'))return bone('M-20 11 Q-13-12 7-18 L20-9 Q7-2-3 14Z');
 return boneArt(k);
}
function boneDetail(k,p){
 const id=p.partId.split('.').pop(),cat=p.category;
 if(cat==='sub_bone')return subBone(k,id);
 if(/scroll|turbinates/.test(id))return k==='ethmoid'?group('translate(-17 0) scale(.72)',scroll(1.8))+group('translate(17 3) scale(-.7 .7)',scroll(1.65)):boneArt(k);
 if(id.includes('clavicular_intersection'))return band(-35,-8,34,6,8,7,-4)+group('scale(.6)',boneArt('clavicle'));
 if(id.includes('sagittal_suture'))return jointDetail('skull_sutures_and_gomphosis','serrate');
 const [x,y]=location(k,p);
 const context=group(`translate(${-x} ${-y})`,boneArt(k));
 if(cat==='foramen'){
   if(id==='foramen_magnum'||id==='obturator_foramen')return group(`translate(${-x} ${-y})`,boneArt(k));
   const count=/cribriform/.test(id)?6:/mental_foramina/.test(id)?3:/sacral_foramina/.test(id)?4:1;
   const slit=/fissure|choanae/.test(id),canal=/canal/.test(id);
   const aperture=group(`rotate(${slit?-21:canal?12:0}) scale(${slit?1.35:1} ${slit?.47:canal?.82:1})`,holes('',!/supratrochlear|cribriform|carpal_canal/.test(id),count));
   return `<g mask="url(#specimen-window)">${group('scale(2.25)',context)}</g>`+aperture;
 }
 if(/surface|border/.test(cat)&&!['articular_surface'].includes(cat)&&!/serrated|alveol|neck/.test(id))return `<g mask="url(#specimen-window)">${group('scale(2.25)',context)}</g>`;
 let feature='';
 if(cat==='fossa'||cat==='notch_groove'){
   const groove=cat==='notch_groove';
   feature=path(groove?'M-29-8 Q-9 11 9 3 L28-10 Q18 11 0 12 Q-18 14-29-8Z':'M-29 5 Q-29-12-6-17 Q12-21 27-9 Q36 2 16 14 Q-10 25-29 5Z','url(#depression)','#bc9c71',1.4);
   for(let i=0;i<5;i++)feature+=line(groove?`M${-22+i*4} ${-1+i}q16 12 38 -5`:`M${-20+i*3} ${2+i*2}q14 11 ${34-i*3} -4`,'#947451',.85);
 }else if(cat==='articular_surface'){
   if(/trochlea|cochlea|condyles|condyle_trochlea/.test(id))feature=path('M-27 4 Q-25-15-12-16 Q-2-16 0-4 Q8-21 21-16 Q31-11 28 6 Q24 19 12 17 Q4 14 1 5 Q-7 19-18 17 Q-29 15-27 4Z','url(#hyaline)','#81978b',1.4);
   else feature=path(/fossa|fovea|glenoid|acetabul|notch/.test(id)?'M-30-4 Q-19-19 0-14 Q20-13 28-3 Q25 15 5 19 Q-14 17-30-4Z':'M-28 7 Q-29-11-10-18 Q9-25 23-11 Q32-3 27 6 Q1 0-20 15Z','url(#hyaline)','#849a8e',1.3);
   feature+=line('M-18-5 Q-10-14 0-13','#fffae6',2);
 }else if(/process|trochanter|tubercle|tuberosity|epicondyle|spine_crest/.test(cat)){
   const contour=cat==='spine_crest'?'M-39 13 Q-22 5-12-7 Q0-16 30-20 Q11-9 4 1 Q-9 12-39 13Z':cat==='process'?'M-29 15 Q-12 8-7-8 Q-4-17 13-26 Q20-25 17-16 L9 0 Q6 9 24 13 Q1 22-29 15Z':cat==='trochanter'?'M-27 15 Q-20 5-20-6 Q-18-22-6-26 Q9-27 12-12 Q12-1 26 8 Q9 23-27 15Z':'M-27 12 Q-20 5-18-7 Q-15-16-5-16 L2-20 Q14-20 18-10 Q17 2 26 7 Q10 17-7 17Z';
   feature=bone(contour,'M-16 10 Q-1 2 6-13 M-8 11 Q5 4 11-5');
 }else feature=bone(segment,/alveol/.test(id)?'M-23 4q2-17 9-1m6 2q2-19 10-3m4 1q4-15 10-4':'M-27 6 Q-4-8 22-7 M-23 12 Q1 0 17 0');
 return `<g mask="url(#specimen-window)">${group('scale(1.55)',context)}</g>`+group('scale(.72)',feature);
}
function attachment(k,s,origin){
 const p=architecture[k],breadth=origin?p.prox:p.dist;
 const w=Math.min(27,8+breadth*.7),t=origin?-1:1;
 const bed=substrate(origin?s.origin:s.insertion);
 const patch=`M${-w} 3 Q${-w-2} -4 ${n(-w*.56)} -8 L-3 -10 Q6-7 ${n(w*.72)} -9 L${w} -4 ${n(w*.78)} 5 Q5 13 -5 10 L${n(-w*.64)} 12Z`;
 let art=bed+path(patch,origin?'#A63D2F':'#1E5D57',origin?'#752e28':'#174640',1.2);
 for(let i=-3;i<=3;i++){
   const x=n(i*w/4);
   art+=line(`M${x} 6 Q${n(+x*.8)} -3 ${n(+x*.5+t*7)} -14 Q${n(+x*.4+t*13)} -20 ${n(+x*.36+t*16)} -27`,origin?'#d68862':'#b7d9d2',i%2?1.4:2.1);
 }
 return art;
}
function tendon(id){
 if(/central_tendon/.test(id))return collagen('M-41 5 Q-40-19-23-23 Q-14-25-7-13 Q0-6 10-16 Q28-33 40-13 L43 8 Q32 0 23 6 Q15 10 9 22 Q3 32-9 22 Q-17 6-27 9 L-39 16Z')+line('M-30-13 Q-14-12-4 9 M30-15 Q11-7 4 14','#91aaa7',1.4);
 if(/sheath_linea|aponeurosis|fascia_lata/.test(id))return band(-38,9,36,-8,19,11,-5)+line('M-30 18 Q2 9 35-4','#fff5d9',2.8);
 if(/trochlea_pulley|retinacul|tendon_sheath|manica/.test(id)){
  const loop=collagen('M-17 5 Q-23-15-3-20 Q15-20 19-4 Q22 11 3 16 Q-10 19-17 5Z M-10 3 Q-8 10 3 7 Q14 5 11-3 Q7-12-3-10 Q-13-8-10 3Z');
  if(id.includes('manica'))return [-1.5,-.5,.5,1.5].map(i=>group(`translate(${i*19} ${Math.abs(i)*4}) rotate(${i*7}) scale(.45)`,band(-3,-42,4,39,4,3,4)+loop+band(0,1,4,39,3,3))).join('');
  return band(-35,19,32,-17,3,3,-2)+loop+band(-3,1,32,-17,3,3,0);
 }
 const count=/four|5_slips|three_lateral/.test(id)?(id.includes('5_slips')?5:id.includes('three')?3:4):1;
 if(count>1)return band(-41,0,-6,0,7,6,0)+Array.from({length:count},(_,i)=>band(-8,(i-(count-1)/2)*2,37,(i-(count-1)/2)*11,2.5,1.7,-2)).join('');
 if(id.includes('common_calcaneal'))return band(-37,-14,35,6,4,6,0)+band(-36,13,36,7,5,5,-5)+band(-38,-1,35,9,4,4,8);
 if(id.includes('clavicular_intersection'))return flesh('M-38-18 L37-12 39 15-35 18Z')+band(-1,-17,2,17,3,4,-4);
 return (id.includes('bursa')?path('M-16 6Q-8-3 13 0Q24 3 14 9Q-1 15-16 6Z','#96bdb8'):id.includes('sesamoid')?group('scale(.35)',boneArt('patella')):'')+band(-42,11,40,-9,id.includes('cap')?10:4,id.includes('cap')?7:3,id.includes('crossing')?15:-4);
}
function hiatus(id){
 const a=id==='aortic_hiatus',c=id==='caval_foramen';
 const outer=a?'M-41 19 Q-34-3-11-25 L-4-34 1-22 7-31 14-22 Q25-4 42 17 Q17 13 8 6 Q1-3-5 6 Q-18 21-41 19Z':id.includes('inguinal')?'M-43 4 Q-14-25 25-17 L42-1 Q12 24-25 18Z M-20 4 L17-8 4 6Z':'M-37 0 Q-31-23-4-24 Q22-25 36-3 Q43 17 12 24 Q-20 31-34 11Z M-15 2 Q-15-10-1-12 Q12-12 16-2 Q17 11 2 13 Q-12 14-15 2Z';
 return (c||id.includes('inguinal')?collagen(outer):flesh(outer))+(!a&&!id.includes('inguinal')?line('M-23 0 Q-20-17-2-17 M-16 14 Q0 23 18 11',c?'#98afad':'#efb194',1.5):'');
}
function detail(s,p){
 const [,type,k]=s.id.split('.'),id=p.partId.split('.').pop();
 if(type==='bone')return boneDetail(k,p);
 if(type==='joint')return jointDetail(k,id);
 switch(p.category){
  case 'origin_site':return attachment(k,s,true);
  case 'insertion_site':return attachment(k,s,false);
  case 'opening_or_ring':return hiatus(id);
  case 'tendon_or_aponeurosis':return tendon(id);
  case 'head_or_division':case 'belly_fascicles':return muscleArt(k,id);
  default:throw Error('Unknown detail '+p.partId);
 }
}
module.exports={detail,tooth};
