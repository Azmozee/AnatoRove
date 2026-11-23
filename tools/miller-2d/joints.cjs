const {n,group,path,line,bone,collagen}=require('./drawing.cjs');
const {boneArt}=require('./bones.cjs');

function band(x1,y1,x2,y2,w1=5,w2=4,bend=2){
  const length=Math.hypot(x2-x1,y2-y1),ang=Math.atan2(y2-y1,x2-x1)*180/Math.PI;
  const mid=length/2;
  let art=collagen(`M0 ${-w1} Q${mid} ${bend-w2} ${length} ${-w2} L${length} ${w2} Q${mid} ${bend+w1} 0 ${w1}Z`);
  for(const v of [-.6,-.18,.32,.7])art+=line(`M0 ${n(v*w1)} Q${n(mid)} ${n(bend+v*(w1+w2)/2)} ${n(length)} ${n(v*w2)}`,v<0?'#8a9f9e':'#f9f4e3',.75);
  return group(`translate(${x1} ${y1}) rotate(${n(ang)})`,art);
}
function meniscus(medial){
  const shape=medial?'M12-24 Q-21-19-17 4 Q-15 21 12 24 Q-4 26-14 18 Q-30 7-24-11 Q-16-29 12-24Z':'M9-19 Q-13-17-12 2 Q-9 19 10 13 L8 21 Q-15 28-24 8 Q-32-14-10-25 Q-2-28 9-19Z';
  return collagen(shape)+line('M-8-20 Q-26-10-19 8 Q-15 18-5 20','#8fa5a2',1.6);
}
const menisci=()=>group('translate(-8 0)',meniscus(true))+group('translate(12 0) scale(-1 1)',meniscus(false))+band(-1,16,4,16,1,1,0);
const disc=()=>bone('M-31-20 Q0-29 31-17 L30-11 Q0-17-32-9Z')+collagen('M-35-2 Q-29-18-5-16 Q24-19 35-4 Q38 12 11 17 Q-23 23-34 9Z')+line('M-27-3 Q-18-13 4-12 Q28-13 30-2 Q28 11 7 12 Q-19 15-26 5Z','#92a7a5',2)+path('M-9-1 Q0-9 11-4 Q20 2 10 7 Q-5 12-9 4Z','#a9c9c4');
const suture=()=>bone('M-42-20 L-9-24-5-14-12-9-4-4-10 2-1 9-9 14-5 22-41 18Z')+bone('M-6-25 L40-21 42 21-1 25-5 14 3 9-6 2 0-4-8-9-2-14Z');
function jointArt(k) {
  const place=(b,x,y,s,r=0)=>group(`translate(${x} ${y}) rotate(${r}) scale(${s})`,boneArt(b));
  if(k==='skull_sutures_and_gomphosis')return suture();
  if(k==='intervertebral')return disc();
  if(k==='pelvic_symphysis')return place('pubis',-18,-3,.7,75)+place('pubis',16,4,.7,-105)+band(0,-21,0,23,2,2);
  if(k==='stifle')return place('femur',-4,-30,.69)+place('tibia',0,37,.72)+place('fibula',17,34,.63)+group('translate(0 4) scale(.55 .15)',menisci())+band(-8,-6,8,8,2.5,2)+band(10,-7,-5,8,2.5,2);
  if(k==='temporomandibular')return place('temporal',3,-17,.91)+place('mandible',-18,15,.9)+band(10,11,28,8,2,3);
  if(k==='atlanto_occipital')return place('occipital',0,-17,.8)+place('atlas',1,21,.8);
  if(k==='atlanto_axial')return place('atlas',-15,-7,.7,85)+place('axis',12,9,.8);
  if(k==='shoulder')return place('scapula',1,-26,.78)+place('humerus',5,35,.73,10);
  if(k==='elbow')return place('humerus',-5,-28,.7)+place('radius',0,33,.66)+place('ulna',10,26,.75);
  if(k==='hip')return place('os_coxae',-8,-12,.85)+place('femur',8,21,.82,-15);
  if(k==='sacroiliac')return place('sacrum',10,-7,.85)+place('ilium',-14,10,.84,14);
  if(k==='tibiofibular')return place('tibia',-8,0,.97)+place('fibula',13,4,.89)+band(0,-15,7,20,4,3);
  if(k==='carpal'||k==='tarsal')return place(k==='carpal'?'radius':'tibia',-4,-35,.67)+place(k==='carpal'?'carpus':'tarsus',0,9,.75)+place(k==='carpal'?'metacarpals':'metatarsals',0,42,.52);
  if(k==='costovertebral')return place('thoracic_vertebrae',-12,-6,.78)+place('ribs',23,15,.64,-20);
  if(k==='sternocostal')return place('sternum',0,8,.93)+place('costal_cartilage',2,-13,.63);
  if(k.startsWith('interphalangeal'))return place(k.endsWith('pes')?'phalanges_pes':'phalanges_manus',0,0,1.13);
  if(k.endsWith('phalangeal'))return place(k.startsWith('metatar')?'metatarsals':'metacarpals',0,-21,.8)+place(k.startsWith('metatar')?'phalanges_pes':'phalanges_manus',0,22,.8);
  throw Error('Unknown joint '+k);
}
const shelf=(x,y,r)=>group(`translate(${x} ${y}) rotate(${r})`,bone('M-19-6 Q-11-13-2-9 Q9-12 18-6 L14 2 16 7 Q2 12-12 8 L-17 4Z','M-12 2 Q-1 6 12 1'));
function jointDetail(k,id){
  if(id.includes('menisci'))return menisci();
  if(id.includes('disc_annulus'))return disc();
  if(id.startsWith('serrate'))return suture();
  if(id.includes('gomphosis'))return bone('M-28-21 L-14-18 Q-7 28 0 30 Q8 20 13-17 L28-21 24 25 11 36-16 33Z')+collagen('M-13-18 Q-9 15 0 26 Q7 9 11-18 L8-20 Q4 4 0 10 L-9-19Z')+bone('M-11-23 Q-4-42 8-29 L10-21 Q7 0 0 17 Q-8 6-11-23Z');
  if(id.includes('tmj_articular_disc'))return collagen('M-38 1 Q-22-13-4-6 Q12-2 32-11 L39-3 Q23 8 2 4 Q-21 2-31 12Z')+line('M-29 3 Q-16-5 0 0 Q17 3 31-5','#a4b8b3');
  if(id.includes('cruciate')){
    const dir=id.startsWith('cranial')?1:-1;
    const art=group('translate(14 -51) scale(.79)',boneArt('femur'))+group('translate(-13 54) scale(.78)',boneArt('tibia'));
    return group(`scale(${dir} 1)`,`<g mask="url(#specimen-window)">${art}</g>`+band(17,-20,-16,23,id.startsWith('cranial')?6:8,5,-5));
  }
  if(id.includes('nuchal'))return group('translate(-35 6) scale(.4)',boneArt('axis'))+group('translate(32 2) scale(.4)',boneArt('thoracic_vertebrae'))+band(-26,-5,38,-16,2.2,2,-2)+band(-25,0,39,-12,2.4,2,-1);
  if(id.includes('sacrotuberous'))return group('translate(-29 -19) scale(.46)',boneArt('sacrum'))+group('translate(25 18) scale(.52)',boneArt('ischium'))+band(-26,-11,38,20,3.5,5,4);
  if(/retinaculum|annular|sheath|zona/.test(id))return bone('M-29 4 Q-21-13-4-15 Q18-21 30-3 L33 11 Q19 22 0 21 Q-20 22-29 13Z')+band(-26,9,27,-5,5,7,-18)+line('M-5-28 Q-2-14-5-6 M-5 9 Q-8 22-5 30','#e9dbc1',4);
  if(/three_carpal|talocrural_intertarsal/.test(id))return jointArt(k);
  if(id.includes('ligament_of_head'))return group('translate(-16 -6) scale(.66)',boneArt('os_coxae'))+group('translate(27 23) scale(.65)',boneArt('femur'))+band(-19,-4,10,0,4,3,6);
  if(id.includes('apical_alar'))return shelf(0,18,4)+band(0,12,-25,-16,4,6)+band(1,12,24,-19,4,6)+band(0,12,0,-29,1.5,2);
  if(id.includes('transverse_ligament_of_atlas'))return boneArt('atlas')+band(-21,3,20,4,4,4,6);
  if(id.includes('supraspinous_interspinous')){
    const lumbar=boneArt('lumbar_vertebrae');
    return group('translate(-22 7) scale(.55)',lumbar)+group('translate(22 7) scale(.55)',lumbar)+band(-28,-11,16,-11,2,2,1)+band(-24,-6,16,4,4,5,2)+band(-18,9,13,9,2,3);
  }
  if(id.includes('longitudinal_ligaments')){
    return [-24,0,24].map(x=>group(`translate(${x} 3) scale(.3 .56)`,boneArt('lumbar_vertebrae'))).join('')+band(-38,5,38,5,2.3,2)+band(-38,18,38,17,3.6,3,2);
  }
  if(id.includes('atlanto_axial_membrane'))return group('translate(-20 -7) rotate(85) scale(.55)',boneArt('atlas'))+group('translate(16 9) scale(.6)',boneArt('axis'))+band(-15,-10,14,-4,7,9,-5);
  if(id.includes('ao_membranes'))return group('translate(0 -17) scale(.61)',boneArt('occipital'))+group('translate(0 20) scale(.65)',boneArt('atlas'))+band(-17,-5,17,-5,5,4,-6)+band(-15,5,15,6,3,3,3);
  if(id.includes('sternal_ligament'))return group('scale(.88 1.45)',boneArt('sternum'))+band(-34,-1,33,-1,2,2,0);
  if(id.includes('intercapital'))return group('scale(.6)',boneArt('thoracic_vertebrae'))+shelf(-30,4,-14)+shelf(30,4,15)+band(-30,0,30,1,2.5,2.6,-3);
  if(id.includes('patellar_femoropatellar'))return group('translate(0 -15) scale(.42)',boneArt('patella'))+shelf(-1,26,4)+band(-1,-2,0,25,6,4,2)+band(-6,-17,-22,-9,2,3)+band(6,-18,22,-12,2,3)+band(-25,-11,-17,22,2.5,3)+band(25,-12,14,22,2.5,2.5);
  if(id.includes('oblique_olecranon'))return group('scale(.7)',jointArt('elbow'))+band(-10,-12,5,12,2.5,2,4)+band(12,-18,13,-4,2,2)+band(2,14,7,24,2,3);
  if(id.includes('interosseous_crus'))return group('translate(-8 0) scale(.95)',boneArt('tibia'))+group('translate(14 0) scale(.92)',boneArt('fibula'))+band(1,-20,6,22,5,3,-2)+band(7,-35,14,-34,2,2)+band(0,35,16,36,3,2);
  if(id.includes('sacroiliac_ligaments'))return group('scale(.7)',jointArt('sacroiliac'))+band(-18,-9,9,-18,4,3)+band(-12,11,11,4,3,2);
  if(id.includes('arcuate_ligament'))return group('scale(.79)',jointArt('pelvic_symphysis'))+band(-23,15,22,15,3,3,14);
  if(id.includes('sesamoidean'))return group('scale(.72)',jointArt(k))+group('translate(0 4) scale(.38)',boneArt('fabellae'))+band(-15,-11,-15,13,2,2)+band(15,-11,15,14,2,2)+band(-5,6,1,23,2,2)+band(5,6,-1,22,2,2);
  if(id.includes('pip_dip_collateral'))return group('scale(.86)',jointArt(k))+[-15,9].map(y=>band(-8,y,-7,y+11,1.8,1.5)+band(8,y,9,y+12,1.7,1.6)+band(-1,y-3,1,y+12,1.5,1.4)).join('');
  if(id.includes('long_short_collateral'))return group('scale(.76)',jointArt('tarsal'))+band(-14,-13,-17,23,2.5,2)+band(-10,-11,-11,4,2,2)+band(12,-15,17,22,2,2.5)+band(9,-12,12,3,2,2)+band(2,1,4,26,3,2);
  if(id.includes('glenohumeral'))return group('scale(.78)',jointArt('shoulder'))+band(-10,-4,-8,13,3,3)+band(9,-7,13,9,2.3,2);
  if(id.includes('collateral_ligaments_elbow'))return group('scale(.8)',jointArt('elbow'))+band(-11,-7,-7,17,3,2.3)+band(10,-7,14,14,3,2.4);
  if(id.includes('tmj_lateral_ligament'))return group('scale(.76)',jointArt(k))+band(9,-4,13,14,5,3,-4);
  const membrane=/membrane|symphysis|interosseous/.test(id);
  const parallel=/collateral|lateral_atlanto|longitudinal|patellar|sacroiliac|supraspinous/.test(id);
  const radiate=/radiate|sesamoidean/.test(id);
  let art=shelf(-9,-22,-6)+shelf(8,22,8);
  if(radiate)return art+[-1,0,1].map(i=>band(-10+i*3,-19,7+i*19,20,2.6,4,i*2)).join('');
  if(parallel)return art+band(-24,-21,-9,23,3.7,4,2)+band(7,-22,23,21,3,3.6,-4)+(id.includes('patellar')?band(-6,-20,7,19,6,5,2):'');
  return art+band(-9,-20,8,21,membrane?16:5,membrane?18:4,membrane?-5:4);
}
module.exports={jointArt,jointDetail,band};
