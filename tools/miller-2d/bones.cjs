const {n, bone, group, line, collagen} = require('./drawing.cjs');

// Contours in specimen space. The second path describes surface relief and the
// third, where present, is the visible articular face.
const plates = {
  scapula:['M-38-39 Q-24-51 3-44 Q20-42 34-34 Q28-18 11 4 Q-1 21 1 32 Q9 36 5 42 Q-1 49-12 43 L-17 38 Q-22 39-21 32 Q-16 23-23 7 Q-37-15-38-39Z','M5-42 Q-3-14-12 24 L-16 35 L-11 32 Q-6 8 12-36 M-29-29 Q-21-17-19-5 M22-27 Q12-15 5-1','M-13 39 Q-3 34 4 39 Q2 47-9 44Z'],
  humerus:['M-8-42 C-7-51 4-50 9-42 C25-47 27-30 18-24 Q9-17 7-4 Q5 9 14 26 Q17 31 15 35 L20 39 Q17 51 8 46 Q0 50-4 42 L-12 43 Q-17 38-9 30 Q-3 23-6 7 L-13-13 Q-18-26-14-37Z M2 33 Q3 28 8 30 Q11 33 6 36 Q2 37 2 33Z','M-11-33 Q-5-38 0-28 L-3-13 -7-7 M14-26 Q0-14-2-3 M-8 37 Q-2 33-1 39','M-1-41 Q14-50 20-38 Q21-31 17-27 Q14-39-1-41Z M-3 39 Q3 42 8 37 L14 38 Q13 48 6 44 Q0 48-3 39Z'],
  radius:['M-13-40 Q-10-48 5-46 Q15-45 14-39 Q13-33 5-31 Q3-10 5 12 Q7 30 14 35 L12 43 Q3 48-8 42 L-15 48-13 35 Q-6 24-7 5 L-9-30Z','M-9-33 Q0-29 8-34 M-4-24 Q-5-2 1 24 M3 36 L8 41','M-12-40 Q-4-47 9-43 Q13-40 6-37 Q-6-34-12-40Z'],
  ulna:['M-15-44 Q-11-51-5-46 L-2-43 4-46 7-38 3-31 11-30 Q-2-22 4-14 L14-13 9-6 4-8 Q1 14 8 38 L10 46 5 49 Q0 42 0 35 L-9-2 Q-10-18-11-28Z','M-6-39 Q-9-33-6-26 M-6-15 Q-2-6-3 5 L4 33','M10-30 Q1-24 4-16 L12-14 8-12 Q-4-15-1-22 Q2-28 10-30Z'],
  femur:['M-4-32 Q-9-32-12-39 C-16-50-31-48-31-36 C-33-26-21-20-14-27 L-7-23 Q-5-14-10-12 L-7-7-3-10 Q3 12-1 26 Q-3 33-10 36 Q-15 47-5 49 Q0 49 4 44 Q14 52 20 44 Q22 39 16 33 Q10 26 9 12 L6-20 Q6-25 13-32 Q14-43 7-46 Q-1-45-4-32Z','M4-38 Q2-28-4-25 M0-17 Q5 6 5 24 M-6 36 Q0 30 8 33','M-31-36 Q-30-48-21-46 Q-12-45-13-37 Q-20-42-31-36Z M-9 41 Q-4 34 2 38 L4 42 Q-4 53-9 46Z M6 36 Q15 33 18 42 Q16 50 9 45Z'],
  tibia:['M-19-39 Q-16-47-5-43 L0-48 4-43 Q16-48 20-40 Q22-33 12-29 L6-11 Q1 12 6 31 L11 39 6 43 1 42-5 48-10 43-8 33 Q-4 17-8-5 L-13-21-16-25Z','M-13-31 L-7-26-4-7 Q-3 0-2 9 M1-36 Q8-28 5-19 M-6 37 L0 34 5 37','M-18-39 Q-12-46-4-42 L-1-39 Q-10-34-18-39Z M3-41 Q12-48 19-40 Q14-34 4-37Z'],
  fibula:['M-7-45 Q0-51 7-43 Q8-38 1-34 Q-4-13 0 10 L5 31 10 39 6 48-1 43 0 35 Q-9-9-5-32Z','M-3-41 L2-40 M-3-21 Q-4 1 2 23'],
  clavicle:['M-26 4 Q-13-10 8-9 Q24-9 29-2 Q23 3 7 3 Q-9 4-22 10Z','M-20 5 Q2-4 18-4'],
  occipital:['M-41 10 Q-35-12-27-15 Q-20-33 0-38 Q19-31 27-13 L38-6 44 19 37 32 28 14 Q21 34 11 30 L0 35-12 30 Q-25 35-30 15 L-40 32Z M-15 8 C-18-8-6-16 2-15 C15-14 20-4 14 10 Q0 21-15 8Z','M-27-14 Q-12-23 0-27 Q14-23 25-13','M-24 6 Q-16 10-12 20 Q-12 28-19 27 Q-26 23-24 6Z M18 7 Q28 3 24 20 Q21 30 15 27 Q11 22 18 7Z'],
  frontal:['M-40 15 L-31-4-21-8-20-19-12-16-5-26 1-22 14-28 25-22 37-18 32-8 44 4 29 0 Q17 1 12 17 L4 27-3 23-13 30-20 22-27 24Z','M-25 12 Q-15-5 12-12 Q22-14 31-10 M1 16 Q3 6 14 1'],
  parietal:['M-40 15 L-34 1-37-4-26-9-26-16-14-18-11-25 0-23 7-30 20-22 23-24 37-14 35-7 42 1 34 12 23 14 16 22 5 19-6 26-13 22-24 25Z','M-29 12 Q-7-11 25-12 M-10 18 Q6 1 29-3'],
  interparietal:['M-29 13 L-17-4-13-17 0-28 11-14 15-3 31 14 17 19 10 17 0 24-12 17-20 20Z','M0-24 L-3 16 2 20 4-12'],
  temporal:['M-46-8 Q-28-6-14-12 L-5-24 8-21 16-27 30-17 34-4 45 7 33 13 32 25 25 21 Q18 36 6 28 Q-4 24-5 12 L-15 6 Q-27 4-46-8Z M9 1 Q12-7 19-4 Q26 0 21 6 Q13 11 9 1Z','M-3 12 Q5 2 7 11 Q8 23 18 25 M21-12 L28-6'],
  ethmoid:['M-28-25 Q-5-30 18-23 L28-15 23-9 29-2 24 7 27 15 16 24 4 21 0 35-5 24-23 22-29 14-22 6-30-2-24-10Z','M-1-23 L-3 24 M-8-14 Q-27-16-20-7 Q-8-3-11-9 Q-12-13-17-10 M6 1 Q25-6 19 6 Q12 13 9 6 M-20 13 Q-8 19-9 8'],
  sphenoid:['M-39-21 L-17-16-9-24-4-34 6-33 10-20 17-16 37-24 32-8 22-2 35 13 28 23 11 12 8 29-6 33-9 12-30 24-38 10-21-2-32-8Z','M-6-24 L-6-1 Q1 7 7-2 L6-22 M-25 12 L-13 6 M13 6 L26 13'],
  presphenoid:['M-36-10 L-16-8-8-22 0-28 9-22 17-8 36-10 29 5 14 4 8 20-8 20-14 4-29 5Z','M-18-2 L-9 2 M9 2 L18-2 M0-20 L0 12'],
  basisphenoid:['M-38-16 L-14-12-7-20 7-20 14-12 38-16 31 0 18 4 29 18 17 24 8 15 6 28-6 28-8 15-17 24-29 18-18 4-31 0Z','M-7-10 Q0 2 7-10 M-20 10 L-10 6 M10 6 L20 10'],
  malleus:['M-14-26 Q-2-36 12-26 Q18-14 8-4 L18 4 12 10 4 4 L-4 28-12 32-12 22-4-2 Q-18-10-14-26Z','M-4-20 Q4-24 6-14 M-2 2 L-8 22'],
  incus:['M-18-22 Q-2-32 14-22 Q20-10 12 2 L24 22 18 28 4 10-12 16-22 10-12-2 Q-22-12-18-22Z','M-8-16 Q4-18 6-6 L16 18'],
  stapes:['M-6-26 L6-26 8-14 20 12 26 16 26 24-26 24-26 16-20 12-8-14Z M-4-8 L-12 14 12 14 4-8Z','M-20 20 L20 20'],
  maxilla:['M-46 16 Q-37 8-27-5 L-11-13 0-28 11-33 16-22 15-10 27 1 39-3 47 1 35 10 27 19 18 22 12 18 5 22-1 19-11 23-19 20-28 25-34 21-42 25Z M-1 3 Q4-4 10-1 Q11 3 2 6Z','M-32 12 Q-27 8-25 18 M-19 9 Q-14 7-13 19 M14 6 Q24 9 26 14'],
  incisive:['M-36 16 Q-33 1-23-3 L4-7 35-26 38-24 16-3 1 6 29 13 27 17-4 11-16 16-20 22-27 19-32 23Z','M-28 11 Q-24 7-23 15 M-17 7 Q-13 4-12 10'],
  palatine:['M-37 11 L-7 6-4-23 4-30 11-25 14-7 26-11 33-5 18 9 23 19 12 23-4 16-29 23Z','M-4 7 Q2 14 16 13 M-27 16 L-11 12'],
  nasal:['M-43 8 L-36-4-13-7 16-10 37-8 43-3 35 6 28 4 17 10-9 11-26 15-30 11Z','M-34 5 Q-4 1 31-4'],
  zygomatic:['M-42 14 Q-33 0-19-13 L-8-22-6-8 Q-11 5 1 5 Q21 5 45-10 Q31 10 9 16 Q-10 23-24 13 L-35 21Z','M-25 8 Q-5 21 24 7'],
  lacrimal:['M-23 12 L-17-3-21-13-7-23 12-16 22-5 15 3 19 15 6 23-6 18-17 21Z M2-3 Q7-9 10-3 Q9 3 3 4Z','M-8 11 Q-5-5 3-11'],
  pterygoid:['M-18-25 L6-29 14-20 9-5 7 13 15 21 20 17 Q21 32 10 30 L-1 20-4 5-13-8Z','M-8-19 Q0-7 2 14'],
  vomer:['M-46 10 Q-25 5-12 0 L22-13 40-20 35-8 46-6 37 2 12 3-22 13-41 16Z','M-35 11 Q0 3 30-9'],
  mandible:['M-48 13 Q-28 15-8 13 L7 11 Q15 3 19-18 L29-40 Q34-22 31-9 L38-5 47-10 Q50-4 40 2 L33 10 40 15 35 18 25 16 Q19 28 1 29 Q-29 28-45 23Z M-33 19 Q-31 16-28 17 Q-27 20-33 20Z','M-16 21 Q4 24 16 16 M21-6 Q17 7 12 14 Q26 12 30 4'],
  atlas:['M-48 4 L-39-18-21-14 Q-11-28 1-27 Q14-28 22-14 L40-20 48 5 39 19 23 11 Q15 26 2 26 Q-13 24-22 12 L-40 20Z M-14-3 Q-12-17 1-16 Q15-15 16-3 Q14 12 0 12 Q-13 11-14-3Z','M-37-11 L-25 4 M25 4 L38-13'],
  axis:['M-45 10 L-26 4-20-7-26-24 Q-7-23 19-30 L38-30 24-8 32 2 43 8 40 15 29 12 27 22 8 25-15 22-22 15-40 17Z','M-14-8 Q0-17 25-22 M-21 12 Q0 7 25 12'],
  sacrum:['M-30-30 L-12-24 0-36 12-25 32-30 37-14 23-1 15 24 4 39-7 32-19 10-23-1-37-12Z M-16-9q8-6 8 1q-4 7-8 4Z M10-8q5-6 8-2q0 7-8 8Z M-9 10q5-4 6 0l-4 6Z M6 10q7-5 6 0l-6 6Z','M0-22 L3-14 0-4 4 6 1 24'],
  os_coxae:['M-43-34 Q-30-48-14-36 Q-9-26-12-15 Q-12-4 0 0 L10 2 25-5 36-2 44 9 38 12 47 16 38 25 22 25 Q8 37-8 25 L-15 10 Q-17 0-28-6 Q-43-15-43-34Z M0 12 Q4 6 17 7 Q32 8 29 15 Q24 24 12 23 Q1 21 0 12Z','M-35-33 Q-17-25-17-10 M-12 0 Q-2-9 7 2','M-13 4 Q-10-7-1-5 Q8-4 8 4 Q2 0-3 4 L-8 9Z'],
  ilium:['M-37-35 Q-24-44-6-35 Q9-30 11-16 L7-2 Q12 13 23 22 L32 28 27 36 15 36 10 28 Q-8 12-17 8 Q-30 5-35-11Z','M-29-29 Q-13-29-3-11 M-22-21 Q-16-7-7 0'],
  ischium:['M-31-15 L-20-22-9-16 1-25 6-17 2-6 Q15-8 29-13 L40-6 33 2 42 6 36 16 15 14-9 23-25 18-24 12-5 8 8 2-8-2-22-5Z','M-12-11 Q-4 1 9-1 M8 10 L29 5'],
  pubis:['M-34-12 L-23-19-9-13 Q5-13 18-19 L25-15 18-6 1-2-10 6 Q2 12 28 9 L32 17 Q6 25-17 18 L-27 10-19 0Z','M-24-12 Q-7-5 11-13'],
  patella:['M-18-22 Q-9-38 8-33 Q22-30 20-14 Q17 9 2 35 Q-3 40-7 25 Q-21 0-18-22Z','M-12-22 Q-16-1-4 20 M2-26 Q12-20 10-7'],
  calcaneus:['M-13-40 Q-6-50 4-46 Q15-46 14-36 L8-29 4 1 17 8 20 16 9 18 8 33 0 42-13 39-17 26-9 8-6-29Z','M-5-35 Q3-40 9-35 M-3-22 L-3 0','M-11 16 Q-5 5 5 7 L7 13 Q-3 15-6 22Z'],
  talus:['M-17-28 Q-12-38-6-33 L-1-26 5-34 Q15-38 20-28 L18-8 10-2 13 10 22 18 Q26 29 13 33 L-2 29-4 16-14 8-22 0Z','M-11-24 Q-6-20-9-8 M1-21 Q9-21 10-28','M-18-25 Q-15-34-9-31 L-6-24-10-4-16 1Z M2-24 Q12-37 17-28 L12-10 5-4Z M0 20 Q12 12 21 20 Q24 29 12 31Z'],
};
const carpals = {
  intermedioradial_carpal:'M-33-13 Q-29-25-15-23 L-4-17 Q11-28 26-18 L33-5 25 8 11 11 2 22-12 15-27 17-35 6Z',
  ulnar_carpal:'M-21-18 Q-3-28 13-20 L25-4 15 9 8 7 5 24-6 28-10 12-24 4Z',
  accessory_carpal:'M-34-9 L-26-19-11-15-2-7 18-6 30-12 Q41-8 37 5 L29 13 14 5-5 5-22 17-35 10Z',
  carpal_1:'M-20-12 Q-11-25 4-20 L18-12 21 3 7 17-9 20-21 10Z',
  carpal_2:'M-26-12 L18-19 25-5 14 16 2 24-17 8Z',
  carpal_3:'M-26-12 Q-7-23 15-18 L24-6 17 9 6 8-1 25-15 20-18 9-27 4Z',
  carpal_4:'M-28-18 L-5-24 19-16 31-3 23 17 4 22-3 15-20 19-30 5Z',
  central_tarsal:'M-29-10 Q-23-24-5-20 L20-16 29-3 18 8 7 9 4 21-8 23-14 11-27 8Z',
  tarsal_1:'M-20-16 Q-11-23 1-20 L15-13 19 1 11 13 5 23-4 20-8 8-19 2Z',
  tarsal_2:'M-18-15 L16-19 21-8 14 9-4 18-15 8Z',
  tarsal_3:'M-23-10 L-12-20 5-17 22-12 20 3 5 14-4 18-14 13-20 4Z',
  tarsal_4:'M-13-29 Q-3-35 12-29 L19-14 12 0 17 15 11 28-5 31-16 20-13 4-19-12Z'
};
function ossicle(k) {return bone(carpals[k],'M-17-11 Q-7-4 0-7 L13-12 M-18 5 Q-3 11 9 5');}
const scroll = turns => {
  let curve='M';
  for(let i=0;i<=72;i++){const t=i/72*turns*Math.PI*2, r=27*(1-i/80);curve+=(i?' L':'')+n(Math.cos(t)*r)+' '+n(Math.sin(t)*r*.77);}
  return line(curve,'#80654d',6)+line(curve,'#f0dcb6',3.5);
};
function vertebra(kind) {
  const shapes={
    cervical_vertebrae:'M-30 4 L-34-9-22-14-12-7-8-18 1-24 9-16 15-5 28-12 33-5 27 4 39 13 32 20 16 14 10 22-10 24-20 15-35 21-40 15Z',
    thoracic_vertebrae:'M-24 3 L-30-8-19-16-7-10 14-47 21-49 11-9 20-12 33-4 27 6 17 4 20 16 11 25-13 23-20 14-17 7-29 9Z',
    lumbar_vertebrae:'M-12 2 L-20-6-15-14-7-12-13-29-5-32 6-21 10-8 20-15 26-9 20-1 44 12 47 19 18 10 13 22-10 24-17 13-44 21-48 15Z',
    caudal_vertebrae:'M-38-10 Q-34-18-25-14 L-16-7 3-6 12-14 18-11 16-5 31-9 39-5 35 3 39 10 29 14 18 11 3 8-18 9-30 14-39 10-34 0Z'
  };
  return bone(shapes[kind]+(kind==='caudal_vertebrae'?'':' M-9 0 Q-7-13 2-10 Q12-8 11 2 Q2 9-9 4Z'),'M-11 14 Q0 10 13 14');
}
function row(keys){return keys.map((k,i)=>group(`translate(${(i-(keys.length-1)/2)*20} 0) scale(.4)`,ossicle(k))).join('');}
function digits(hind,phalanges) {
  const lengths=hind?[64,77,80,66]:[35,68,78,80,66];
  return lengths.map((length,i)=>{
    const a=(i-(lengths.length-1)/2)*9;
    let d=bone('M-4-33 Q1-38 6-32 Q2-15 3 11 L5 23 Q8 29 4 33 Q0 36-2 31 Q-9 35-6 26 L-3 18 Q-2-9-4-33Z','M0-20 L0 18');
    if(phalanges){
      d=group('translate(0 -20) scale(.95 .35)',d)+group('translate(0 0) scale(.8 .23)',d)+bone('M-5 10 Q3 6 6 13 L6 18 Q8 28 13 34 Q3 33-2 23 L-6 19Z');
      if(!hind && i===0) d=group('translate(0 -11) scale(.9 .45)',bone('M-5-30 Q1-37 7-29 L3 18 8 28 5 34-5 34-7 26-3 16Z'))+bone('M-5 5 Q3 1 6 10 Q6 23 12 27 Q1 26-4 14Z');
    }
    return group(`translate(${(i-(lengths.length-1)/2)*12} ${(80-length)*-.22}) rotate(${-a}) scale(1 ${length/77})`,d);
  }).join('');
}
function boneArt(k){
  if(plates[k])return bone(...plates[k]);
  if(carpals[k])return ossicle(k);
  if(k.endsWith('_vertebrae'))return vertebra(k);
  if(k.endsWith('nasal_concha'))return (k.startsWith('ventral')?group('translate(-12 1) scale(.8)',scroll(1.7))+group('translate(15 4) scale(-.62 .62)',scroll(1.4)):scroll(1.58));
  if(k==='ribs'||k==='costal_cartilage')return [0,1,2,3].map((i)=>group(`translate(${i*7-12} ${i*1.6-3})`,k==='ribs'?bone('M-17-37 Q-15-46-9-42 L-8-36-3-38 Q23-28 22 4 Q21 28 2 44 L-1 42 Q17 17 15-3 Q13-28-7-31 L-16-32Z','M-5-32 Q19-23 18-1'):bone('M-31 30 Q-15 21-6 2 Q3-21 24-34 L27-31 Q9-14 3 6 Q-5 25-28 35Z'))).join('');
  if(k==='sternum')return Array.from({length:8},(_,i)=>group(`translate(${(i-3.5)*11} 0) scale(${i===0?.8:.53} .6)`,bone(i===7?'M-9-4 L2-6 18-9 Q25 0 17 8 L0 5-9 4Z':'M-9-6 Q0-4 9-6 L10 5 Q0 3-9 6Z'))).join('');
  if(k==='os_penis')return bone('M-46-4 Q-34-12-20-8 Q0-4 43-2 L48 1 Q13 3-12 3 Q-32 6-43 9Z','M-40 3 Q-9-1 37 0');
  if(k==='carpus')return group('translate(0 -10)',row(['intermedioradial_carpal','ulnar_carpal','accessory_carpal']))+group('translate(0 9)',row(['carpal_1','carpal_2','carpal_3','carpal_4']));
  if(k==='tarsals_distal_1_to_4')return row(['tarsal_1','tarsal_2','tarsal_3','tarsal_4']);
  if(k==='tarsus')return group('translate(-8 -15) scale(.5)',boneArt('talus'))+group('translate(14 -22) scale(.52)',boneArt('calcaneus'))+group('translate(-5 8) scale(.56)',ossicle('central_tarsal'))+group('translate(0 25) scale(.8)',boneArt('tarsals_distal_1_to_4'));
  if(/metacarpals|metatarsals|phalanges/.test(k))return digits(/pes|metatarsals/.test(k),k.startsWith('phalanges'));
  if(k==='fabellae')return group('translate(-12 -2) scale(.52 .68)',boneArt('patella'))+group('translate(12 3) rotate(20) scale(.45)',boneArt('patella'));
  if(k==='popliteal_sesamoid')return group('scale(.58 .64)',boneArt('patella'));
  const hyoid={
    stylohyoid:'M-44 17 Q-28 5-5-3 L35-22 40-19 37-13 Q-3 0-36 22Z',
    epihyoid:'M-28 10 L-5-1 23-13 28-9 26-6 1 2-25 16Z',
    ceratohyoid:'M-19 8 Q-9 1 13-11 L19-8 16-3-2 4-16 13Z',
    basihyoid:'M-34-5 Q-13 1 0-1 Q14 1 33-6 L35 1 Q2 14-33 3Z',
    thyrohyoid:'M-32 17 Q-20 0 1-7 L25-13 32-10 28-6 Q-3-3-25 20Z'
  };
  if(hyoid[k])return bone(hyoid[k]);
  throw Error('Unknown bone '+k);
}
function boneSeries(k){
 if(k==='ribs'||k==='costal_cartilage'){
  let art='';
  for(const side of [-1,1])for(let i=12;i>=0;i--){
    const x=-42+i*6.5,top=-15-Math.sin(i*.2)*4,depth=16+19*Math.sin(i*.19+.38)-i*.3;
    const y=side*2,bulge=side<0?7:15;
    const d=k==='ribs'
      ? `M${x} ${n(top+y)} q-1-3 2-4 l2 2 Q${n(x+bulge)} ${n(top+depth*.45)} ${n(x+bulge-1)} ${n(top+depth*.8)} Q${n(x+bulge-1)} ${n(top+depth)} ${n(x+4)} ${n(top+depth+6+y)} l-1.2-1.4 Q${n(x+bulge+2)} ${n(top+depth*.66)} ${x} ${n(top+y)}Z`
      : `M${x} ${n(-depth*.35+y)} q5 9 1 14 l${i>8?-8:-4} ${n(depth*.39)} l-2-1 Q${x+1} 4 ${x-2} ${n(-depth*.35+y)}Z`;
    art+=k==='ribs'?bone(d):collagen(d);
  }
  return art;
 }
 const count={cervical_vertebrae:7,thoracic_vertebrae:13,lumbar_vertebrae:7,caudal_vertebrae:20}[k];
 if(!count)return boneArt(k);
 const pitch=88/count;
 return Array.from({length:count},(_,i)=>{
  const t=i/(count-1),taper=k==='caudal_vertebrae'?1-.58*t:1;
  const sx=pitch/(k==='caudal_vertebrae'?65:49);
  let art;
  if(k==='cervical_vertebrae'&&i<2)art=boneArt(i===0?'atlas':'axis');
  else if(k==='thoracic_vertebrae'){
   const lean=13-1.3*i,height=20-5*t;
   art=bone(`M-20 6 L-24 0-16-6-7-5 L${n(lean-3)} ${n(-height-12)} l5 0 L6-4 17-8 25-3 20 3 14 4 20 13 16 18-18 18-21 13Z`,'M-16 9 Q0 5 13 9');
  }else art=vertebra(k);
  return group(`translate(${n(-44+(i+.5)*pitch)} ${n(Math.sin(t*Math.PI)*-3)}) scale(${n(sx)} ${n(Math.min(.42,sx*1.8)*taper)})`,art);
 }).join('');
}
module.exports={boneArt,boneSeries,scroll};
