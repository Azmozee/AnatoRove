const {group,path,line,collagen}=require('./drawing.cjs');
const {boneArt}=require('./bones.cjs');

// Coordinates here locate the supporting surface within a local specimen study.
// These never replace the atlas coordinates of the red/blue attachment patch.
const boneSites=[
 [/coracoid process|supraglenoid/,'scapula',-16,32],
 [/infraglenoid/,'scapula',1,32],[/spine of (?:the )?scapula|scapular spine/,'scapula',-3,-9],
 [/acromion|acromial/,'scapula',-14,29],[/serrated face/,'scapula',-12,-25],
 [/infraspinous/,'scapula',9,-14],[/supraspinous fossa/,'scapula',-19,-18],
 [/subscapular fossa/,'scapula',-4,-15],[/dorsal border.*scapula/,'scapula',-6,-40],
 [/caudal angle.*scapula/,'scapula',28,-31],[/caudal border.*scapula/,'scapula',10,-8],
 [/lateral epicondyle.*humer|humer.*lateral epicondyle/,'humerus',14,35],
 [/medial epicondyle.*humer|humer.*medial epicondyle/,'humerus',-9,37],
 [/deltoid tuberosity/,'humerus',-6,-9],[/teres major tuberosity/,'humerus',5,-9],
 [/teres minor tuberosity/,'humerus',7,-19],[/lesser tubercle/,'humerus',1,-34],
 [/greater tubercle/,'humerus',-8,-38],[/distal.*humerus/,'humerus',4,33],
 [/olecranon/,'ulna',-7,-40],[/radial tuberosity/,'radius',-6,-23],
 [/accessory carpal|pisiform/,'accessory_carpal',25,0],
 [/ischia(?:tic|l) tuberosity|tuber ischi/,'ischium',28,4],[/ischial spine/,'ischium',0,-18],
 [/trochanteric fossa/,'femur',1,-33],[/greater trochanter/,'femur',7,-38],
 [/lesser trochanter/,'femur',-7,-12],[/supracondylar.*femur|distal femur|condyle of (?:the )?femur/,'femur',6,33],
 [/tibial tuberosity|tibial crest/,'tibia',-9,-23],[/calcanean tuber|tuber calcanei|calcaneal tuber/,'calcaneus',0,-38],
 [/wing of (?:the )?ilium|iliac crest/,'ilium',-23,-29],[/tuber coxae/,'ilium',-32,-18],
 [/obturator foramen/,'os_coxae',6,11],[/acetabul/,'os_coxae',-8,0],[/iliopubic|pubic|pubis/,'pubis',-17,-10],
 [/temporal fossa/,'parietal',2,0],[/sagittal crest/,'interparietal',0,-6],
 [/coronoid/,'mandible',26,-22],[/mastoid/,'temporal',26,-8],
 [/tympanic bulla/,'temporal',11,13],[/paracondylar/,'occipital',33,15],[/nuchal crest|occipital protuberance/,'occipital',0,-29],
 [/infraorbital/,'maxilla',5,4],[/zygomatic arch/,'zygomatic',5,10],
 [/pterygoid|hamulus/,'pterygoid',9,16],[/wing.*atlas/,'atlas',31,2],[/axis|\bc2\b/,'axis',5,-16],
 [/scapul/,'scapula',-4,-10],[/humeral|humerus/,'humerus',0,-8],[/ulna/,'ulna',-4,-3],[/radius|radial/,'radius',-3,0],
 [/tibia/,'tibia',0,-9],[/fibula/,'fibula',-3,-17],[/femur|femoral/,'femur',3,7],[/ischium/,'ischium',5,2],
 [/ilium|iliac/,'ilium',-9,-10],[/sacrum|sacral/,'sacrum',2,-13],[/patella/,'patella',0,-4],
 [/basihyoid/,'basihyoid',0,3],[/thyrohyoid/,'thyrohyoid',0,-4],[/ceratohyoid/,'ceratohyoid',0,0],
 [/epihyoid/,'epihyoid',0,0],[/stylohyoid/,'stylohyoid',0,0],[/mandib/,'mandible',-18,20],
 [/maxill/,'maxilla',-6,8],[/frontal bone/,'frontal',4,-9],[/occipital|occiput/,'occipital',0,-22],
 [/metacarp/,'metacarpals',2,0],[/metatars/,'metatarsals',2,0],[/rib|costae/,'ribs',13,2],
 [/sternum|sternebra|manubrium/,'sternum',0,0],[/lumbar/,'lumbar_vertebrae',16,1],
 [/cervical/,'cervical_vertebrae',12,0],[/thoracic vertebra|spinous process/,'thoracic_vertebrae',6,-17],
 [/caudal vertebra|tail vertebra/,'caudal_vertebrae',4,0]
];
const softBeds=[
 [/sclera|eyeball/, 'M-44 3 Q-35-30-8-32 Q23-35 42-7 Q25 20-7 23 Q-31 22-44 3Z','M-34-4 Q-6-29 26-12 M-30 11 Q-4 25 25 7'],
 [/scutiform/, 'M-38 13 Q-34 1-20-9 L9-23 28-18 40-4 13 12-14 19Z','M-29 10 Q-5-6 24-14'],
 [/concha|base of the ear|auricul|helix|antitragus/,'M-35 22 Q-42 1-23-21 Q-6-38 20-32 Q40-26 30-1 Q26 10 10 20 L-6 31Z','M-24 16 Q-29-8-6-18 Q12-26 23-16 Q18-6 7-6'],
 [/cricoid/,'M-35 4 Q-38-22-14-27 L10-25 Q36-22 38-2 Q35 22 9 26 Q-18 30-35 4Z M-20 1 Q-13-14 8-13 Q25-13 25 1 Q18 13-3 13 Q-18 12-20 1Z','M-32-5 Q-24-25 4-22'],
 [/arytenoid/,'M-29 18 L-15-1-18-21-7-30 0-16 15-22 19-13 10-1 31 9 29 15 9 12-3 24Z','M-13 13 Q-5-3 10-9'],
 [/thyroid cartilage|thyroid lamina/,'M-37-16 L-19-24 1-17 27-20 34-27 37-21 28-5 25 17 17 24 10 14-18 18-28 25-31 17Z','M-26-11 Q-9-1 16-6'],
 [/lip|mucosa|commissure|skin|canthus|eyelid/,'M-43-7 Q-24-12-3-9 Q18-6 41-14 L44-1 Q20 16-6 14 Q-30 14-43 6Z','M-40-3 Q-18 4 0 1 Q27-2 37-7 M-30 6 Q-6 12 14 6'],
 [/optic canal|fibrous ring/,'M-37 1 Q-32-24-5-25 Q23-27 36-5 Q41 15 12 25 Q-21 31-37 1Z M-16 2 Q-14-11 1-12 Q19-11 18 2 Q14 13-2 14 Q-15 14-16 2Z','M-24-4 Q-13-20 5-18'],
 [/fascia|raphe|tendon|ligament|aponeurosis|retinacul|linea alba/, 'M-43-10 Q-17-20 0-12 Q17-5 40-14 L43 8 Q22 19-2 13 Q-21 9-39 18Z','M-36-7 Q-16-16 6-7 Q21-3 35-8 M-36 6 Q-21 0 4 7 Q23 12 35 4'],
 [/cartilage|palate|pharyn|laryn|tongue/,'M-37 8 Q-34-8-17-17 Q5-24 28-13 L39-2 Q21 9 7 16 Q-13 26-37 8Z','M-26 7 Q-6-9 19-11']
];
function substrate(text) {
 if(!text)return '';
 const wording=text.toLowerCase();
 const soft=softBeds.map(([re,d,r])=>[wording.search(re),d,r]).filter(([i])=>i>=0).sort((a,b)=>a[0]-b[0])[0];
 const b=boneSites.find(([re])=>re.test(wording));
 if(soft&&(!b||soft[0]<wording.search(b[0]))){
  return collagen(soft[1])+line(soft[2],'#93a9a1',1.1);
 }
 if(b){
  const [,k,x,y]=b;return `<g mask="url(#specimen-window)">${group(`scale(1.5) translate(${-x} ${-y})`,boneArt(k))}</g>`;
 }
 return soft?collagen(soft[1])+line(soft[2],'#93a9a1',1.1):'';
}
module.exports={substrate};
