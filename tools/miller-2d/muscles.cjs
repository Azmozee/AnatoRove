const {n,group,path,line,bone,flesh,collagen} = require('./drawing.cjs');

// Widths are relative proximal, mid-belly and distal breadth in a standard
// specimen window. Curvature describes the sweep of the line of pull.
const architecture = {};
function register(form, records) {
  for(const record of records.trim().split(/\s+/)){
    const [name,prox,mid,dist,curve]=record.split('/');
    architecture[name]={form,prox:+prox,mid:+mid,dist:+dist,curve:+curve};
  }
}
register('strap',`
zygomaticus/3/6/3/-9 incisivus_superioris_et_inferioris/4/7/4/6 levator_labii_superioris/9/10/3/-5
caninus/8/11/3/4 mentalis/5/10/8/6 levator_nasolabialis/16/18/9/-4 retractor_anguli_oculi_lateralis/5/5/2/-6
levator_anguli_oculi_medialis/6/8/3/8 levator_palpebrae_superioris/3/6/12/-8 orbitalis/10/12/9/17
occipitalis/11/14/8/-5 scutuloauricularis_superficialis/10/10/5/7 scutuloauricularis_profundus/6/8/4/11
frontalis/11/17/9/-6 frontoscutularis/9/11/5/-4 zygomaticoauricularis/5/8/5/-12
interscutularis/8/9/8/4 parietoscutularis/11/13/6/7 parietoauricularis/10/12/4/10
cervicoscutularis/11/14/6/-8 cervicoauricularis_superficialis/10/13/5/-9 cervicoauricularis_medius/8/10/4/-7
cervicoauricularis_profundus/6/8/3/-6 parotidoauricularis/4/8/4/14 styloauricularis/3/5/3/11
obliquus_ventralis/4/8/9/18 obliquus_dorsalis/4/7/2/-19 rectus_lateralis/3/7/10/-10
rectus_medialis/3/8/9/10 rectus_dorsalis/3/8/10/-12 rectus_ventralis/4/8/9/12
styloglossus/3/8/6/-12 hyoglossus/12/13/8/6 tensor_veli_palatini/6/8/2/12 levator_veli_palatini/4/9/6/-12
palatinus/3/5/3/2 palatopharyngeus/6/9/7/-11 stylopharyngeus/3/6/7/9
vocalis/5/9/4/4 ventricularis/5/7/4/-4 arytenoideus_transversus/6/10/7/5 hyoepiglotticus/3/7/4/-6
sternohyoideus/7/8/6/3 sternothyroideus/7/8/5/-4 thyrohyoideus/9/10/6/4
ceratohyoideus/5/8/5/-4 geniohyoideus/3/10/8/3 stylohyoideus/3/5/3/9 occipitohyoideus/5/8/5/-6
preputialis_cranialis/7/8/6/-7 longissimus_lumborum/20/21/7/-4 longissimus_thoracis/14/16/6/-5
longissimus_cervicis/8/11/5/-7 longissimus_capitis/7/10/3/-8 longissimus_atlantis/6/9/3/-6
rectus_capitis_dorsalis_major/6/13/12/5 rectus_capitis_dorsalis_minor/7/9/11/4 rectus_capitis_ventralis/6/9/9/-5
rectus_capitis_lateralis/5/7/6/6 obliquus_capitis_cranialis/9/15/10/-4 obliquus_capitis_caudalis/13/17/11/4
longus_capitis/7/11/5/-8 rectus_thoracis/9/9/7/6 retractor_costae/8/11/5/9 cremaster/2/5/2/20
omotransversarius/6/8/8/6 teres_minor/5/10/3/8 teres_major/9/14/5/-9 tensor_fasciae_antebrachii/10/11/13/7
brachialis/5/15/3/19 coracobrachialis/2/10/7/-6 supinator/8/13/10/16 brachioradialis/3/5/2/7
pronator_teres/3/10/7/6 abductor_digiti_i_longus/12/12/2/9 interflexorius_manus/2/4/3/-7
abductor_digiti_i_brevis_manus/4/8/4/6 flexor_digiti_i_brevis_manus/3/7/3/3 adductor_digiti_i_manus/5/7/3/-6
adductor_digiti_v_manus/4/6/3/5 abductor_digiti_v_manus/5/8/3/-8 flexor_digiti_v_manus/3/7/2/4
adductor_digiti_ii_manus/5/7/2/-5 psoas_minor/3/9/2/6 abductor_cruris_caudalis/3/5/4/-10
piriformis/9/16/4/6 gracilis/11/18/14/-6 semitendinosus/6/13/3/-4 articularis_coxae/2/5/3/7
articularis_genus/3/5/4/-5 fibularis_brevis/8/10/2/7 extensor_digiti_i_longus/2/5/1/6
tibialis_caudalis/4/8/2/-5 quadratus_plantae/7/12/6/4 abductor_digiti_v_pes/5/7/3/-9
`);
register('fan',`temporalis/29/25/3/-8 pterygoideus_lateralis/13/15/6/-5 pterygoideus_medialis/15/19/9/6
genioglossus/3/22/29/-8 cricothyroideus/8/16/12/6 cricoarytenoideus_dorsalis/17/16/4/-9
cricoarytenoideus_lateralis/10/12/5/6 splenius/24/23/9/-7 transversus_thoracis/18/18/9/-5
coccygeus/5/17/21/9 levator_ani/22/22/7/-6 pectoralis_superficialis/15/19/7/5
pectoralis_profundus/24/23/5/-5 trapezius/34/26/4/-5 rhomboideus/24/18/8/-4
latissimus_dorsi/32/27/3/9 deltoideus/18/20/3/6 anconeus/13/14/5/-4
tensor_fasciae_latae/5/16/24/-9 gluteus_superficialis/16/18/5/-7 gluteus_medius/24/25/5/-6
gluteus_profundus/18/17/5/-7 obturatorius_internus/23/19/3/13 obturatorius_externus/21/18/4/-7
adductor/20/23/15/-8 biceps_femoris/8/25/29/6 popliteus/3/14/21/-9`);
register('sheet',`sphincter_colli_superficialis/19/24/19/18 platysma/24/25/18/-7 sphincter_colli_profundus/17/23/15/14
buccinator/19/20/11/5 mylohyoideus/23/24/18/6 cutaneous_trunci/29/31/18/-8 intercostales_externi/13/14/13/-8
intercostales_interni/12/13/12/8 subcostalis/10/12/9/10 obliquus_externus_abdominis/25/28/20/-9
obliquus_internus_abdominis/20/25/24/9 transversus_abdominis/24/26/21/2 pronator_quadratus/15/16/15/0
quadratus_lumborum/13/15/12/-4 quadratus_femoris/13/15/13/2`);
register('pennate',`masseter/19/24/18/6 infraspinatus/18/20/4/5 supraspinatus/12/19/5/-4
subscapularis/26/26/5/-5 extensor_carpi_radialis/6/15/2/3 extensor_digitorum_communis/5/13/2/-3
extensor_digitorum_lateralis/5/11/2/5 ulnaris_lateralis/6/13/3/-5 flexor_carpi_radialis/4/10/2/4
flexor_digitorum_superficialis_forelimb/6/13/3/4 tibialis_cranialis/8/15/2/7
extensor_digitorum_longus/5/13/2/-5 fibularis_longus/8/13/2/-9 extensor_digitorum_lateralis_pelvic/4/9/2/4
flexor_digitorum_superficialis_pelvic/4/13/3/8`);
register('slips',`helicis_tragicus_complex/4/6/3/14 retractor_bulbi/4/7/6/12
spinalis_et_semispinalis_thoracis_et_cervicis/9/12/4/-8 semispinalis_capitis/8/13/4/6
multifidus/7/10/4/-8 intertransversarius/4/7/5/5 interspinalis/4/6/5/-4 rotatores/3/6/4/7
iliocostalis_lumborum/8/12/4/-7 iliocostalis_thoracis/6/10/3/-10 longus_colli/5/9/5/8
scalenus/5/9/3/8 serratus_dorsalis_cranialis/13/16/5/-8 serratus_dorsalis_caudalis/12/15/4/8
levatores_costarum/5/8/4/-6 serratus_ventralis/20/23/7/-9 interossei_manus/3/7/2/2
lumbricales_manus/2/5/1/9 extensor_digitorum_brevis/5/8/2/7 lumbricales_pes/2/5/1/-8
interflexorii_pes/2/4/2/5 special_digit_i_pes/3/6/2/6`);
register('composite',`thyroarytenoideus/6/12/5/6 sternocephalicus/5/9/4/6 brachiocephalicus/8/11/7/5
triceps_brachii/7/16/3/-5 flexor_carpi_ulnaris/5/11/3/6 flexor_digitorum_profundus_forelimb/6/12/3/5
iliopsoas/9/15/4/-7 gemelli/6/9/6/-6 sartorius/6/9/5/-4 quadriceps_femoris/7/19/4/4
semimembranosus/7/15/6/-6 gastrocnemius/5/16/3/-7 flexor_digitorum_profundus_pelvic/5/13/2/6`);
register('fusiform',`biceps_brachii/2/17/3/3 pectineus/4/13/3/-5`);
register('arc',`cricopharyngeus/10/11/9/27 thyropharyngeus/12/16/13/29 hyopharyngeus/11/14/10/25 pterygopharyngeus/7/11/8/22`);
register('ring',`orbicularis_oculi/11/15/10/0 orbicularis_oris/7/13/6/0`);
register('special',`diaphragma/20/25/8/0 rectus_abdominis/9/12/8/3 digastricus/6/13/5/6 propria_linguae/10/16/8/4`);

function ribbon(p) {
  const {prox,mid,dist,curve,form}=p;
  function point(t,v){
    const bulge=Math.sin(Math.PI*t);
    const breadth=(prox*(1-t)+dist*t)*(1-bulge)+mid*bulge;
    return n(-43+86*t)+' '+n(curve*bulge+v*breadth);
  }
  function trace(start,end,v,finish=v){
    const pts=[];
    for(let i=0;i<=10;i++){const u=i/10;pts.push(point(start+(end-start)*u,v+(finish-v)*u));}
    return pts.join(' L');
  }
  const outline='M'+trace(0,1,-1)+' Q49 '+n(-dist*.1)+' '+point(1,1)+' L'+trace(1,0,1)+' Q-49 0 '+point(0,-1)+'Z';
  let art=flesh(outline);
  for(let i=-4;i<=4;i++){
    const v=i*.2;
    if(form==='pennate'){
      const t=(i+4)/14+.02;
      for(const side of [-1,1])art+=line('M'+trace(t,t+.33,side*.9,side*.035),'#f4c2a0',1);
    }else if(form==='sheet'){
      const t=(i+4)/11+.035;
      art+=line('M'+trace(t,t+.2,-.9,.9),'#f3b596',1);
    }else{
      art+=line('M'+trace(.03+Math.abs(v)*.05,.96-Math.abs(v)*.025,v,v*(form==='fan'?.58:.9)),i%2?'#9b4b41':'#f7c4a4',1.05);
    }
  }
  if(form==='pennate')art+=line('M'+trace(.13,1,0),'#e7d5b8',1.7);
  if(dist<8)art+=collagen(`M33 ${n(curve*.3-dist*.45)} Q41 ${n(-dist*.2)} 49 -1.2 L49 1.7 Q40 ${n(dist*.9)} 32 ${n(curve*.32+dist*.6)} Q39 ${n(curve*.2)} 33 ${n(curve*.3-dist*.45)}Z`);
  return art;
}
function ring(eye,arc=0) {
  const h=eye?24:16;
  const a=`M-43 0 Q-19 ${-h*1.9} 8 ${-h} Q31 ${-h} 44 -2 Q17 ${-h*.63} 5 ${-h*.55} Q-17 ${-h*.65}-43 0Z`;
  const b=`M-43 0 Q-18 ${h*1.45} 10 ${h*.83} Q31 ${h*.8} 44 -2 Q17 ${h*.4} 3 ${h*.43} Q-20 ${h*.49}-43 0Z`;
  return (arc!==1?flesh(a)+line(`M-37-3 Q0 ${-h*1.62} 37-5`,'#e8a38a',1.3):'')+(arc!==-1?flesh(b)+line(`M-35 3 Q3 ${h*1.18} 36 2`,'#e8a38a',1.3):'');
}
const diaphragm=()=>flesh('M-43 15 Q-49-8-26-23 Q-18-29-13-40 L-8-45-3-29 4-24 9-41 15-44 14-28 Q45-18 46 5 Q48 28 22 36 Q-18 48-39 25Z')+Array.from({length:24},(_,i)=>{let a=(i/24)*2*Math.PI;return line(`M${n(18*Math.cos(a))} ${n(6+13*Math.sin(a))} Q${n(29*Math.cos(a)-3)} ${n(7+21*Math.sin(a))} ${n(41*Math.cos(a))} ${n(6+27*Math.sin(a))}`,'#efb99a',1.2);}).join('')+collagen('M-27 5 Q-20-10-11-7 L0-2 Q11-12 21-7 Q30-5 29 10 Q20 7 13 12 Q4 25-6 20 Q-11 10-21 13Z M12 0q7-4 8 1q-1 6-7 5Z')+path('M-6-12q2-9 7-8q5 3 2 9q-4 4-9-1Z','#392a30');
// Longitudinal sections through individual heads. A succession of smoothly
// interpolated dorsal and ventral edges gives each its own belly and tendon.
const headProfiles={
 caput_longum:[[-47,-15,-11],[-36,-19,-5],[-18,-22,5],[3,-16,11],[25,-4,9],[45,4,7]],
 caput_laterale:[[-31,-14,-8],[-20,-16,1],[-4,-12,9],[16,-5,15],[32,5,12],[46,7,9]],
 caput_accessorium:[[-19,-8,-5],[-12,-9,-2],[0,-4,5],[13,1,10],[27,6,11],[42,8,10]],
 caput_mediale:[[-25,1,4],[-12,-1,10],[3,2,17],[19,7,20],[32,11,17],[45,9,12]],
 rectus_femoris:[[-46,-4,-2],[-33,-8,7],[-15,-13,15],[3,-14,17],[23,-6,12],[43,3,6]],
 vastus_lateralis:[[-37,-17,-9],[-24,-23,0],[-5,-22,4],[15,-13,7],[31,-4,8],[44,4,7]],
 vastus_medialis:[[-29,3,7],[-16,2,11],[1,4,19],[18,7,23],[32,9,19],[45,6,10]],
 vastus_intermedius:[[-32,-7,-3],[-19,-10,4],[0,-9,8],[18,-4,11],[34,2,9],[44,6,8]],
 caput_laterale_gastrocnemius:[[-43,-12,-7],[-32,-21,-2],[-15,-19,5],[4,-8,10],[24,0,9],[45,4,8]],
 caput_mediale_gastrocnemius:[[-47,4,7],[-35,1,17],[-16,-2,22],[4,2,18],[23,5,12],[45,5,9]]
};
// Division-level profiles. Several atlas records describe adjacent layers or
// serial slips within one muscle and need their own breadth and fiber course.
const divisions={
 pars_oralis:['sheet',18,20,7,10],pars_palpebralis:['fan',7,12,19,-11],
 pars_buccalis:['sheet',15,19,8,4],pars_molaris:['sheet',8,12,12,-6],
 dorsolateral_dorsomedial_fascicles:['strap',4,7,8,-14],ventrolateral_ventromedial_fascicles:['strap',4,8,7,14],
 chondropharyngeus:['arc',7,12,14,22],ceratopharyngeus:['arc',4,9,12,17],
 spinalis_thoracis_et_cervicis:['strap',10,12,5,-5],semispinalis_thoracis:['pennate',7,14,4,-14],
 complexus:['strap',11,16,7,8],biventer_cervicis:['strap',7,12,5,-4],
 multifidus_lumborum:['pennate',14,18,7,-7],multifidus_thoracis:['pennate',8,12,4,-10],multifidus_cervicis:['pennate',6,9,4,-13],
 lumbar_part_thin_bundles_in_dogs:['strap',2,4,3,2],thoracic_part:['strap',3,6,3,-4],
 sternomastoideus:['strap',6,9,3,5],sternooccipitalis:['fan',5,11,13,-7],
 pars_cervicalis_longus_colli:['strap',7,11,5,-8],pars_thoracica_longus_colli:['strap',6,8,4,9],
 scalenus_medius:['fan',9,14,7,5],scalenus_dorsalis:['strap',5,9,3,-7],
 iliocaudalis:['fan',16,18,4,8],pubocaudalis:['fan',11,16,5,-5],
 pectoralis_descendens:['strap',9,14,5,-6],pectoralis_transversus:['sheet',18,20,12,4],
 cleidobrachialis:['strap',13,16,8,4],cleidocervicalis:['fan',7,14,22,-6],cleidomastoideus:['strap',7,10,3,9],
 pars_cervicalis_trapezius:['fan',29,22,4,-12],pars_thoracica_trapezius:['fan',23,19,5,11],
 rhomboideus_capitis:['strap',5,8,6,-8],rhomboideus_cervicis:['strap',17,18,12,4],rhomboideus_thoracis:['sheet',15,20,15,-5],
 serratus_ventralis_cervicis:['fan',19,18,9,-11],serratus_ventralis_thoracis:['fan',24,22,9,13],
 caput_radiale_ddf:['strap',3,7,2,4],caput_ulnare_ddf:['strap',4,9,2,-7],
 psoas_major:['strap',6,14,4,-8],iliacus:['fan',20,18,4,6]
};
function headStudy(key,isolated){
 const profile=headProfiles[key],xs=profile.map(a=>a[0]);
 const top=profile.map(([x,y])=>[x,y]),bottom=profile.map(([x,,y])=>[x,y]);
 const spline=pts=>pts.slice(1).map(([x,y],i)=>{
   const [px,py]=pts[i],[ax,ay]=pts[Math.max(0,i-1)],[bx,by]=pts[Math.min(pts.length-1,i+2)];
   return `C${n(px+(x-ax)/6)} ${n(py+(y-ay)/6)} ${n(x-(bx-px)/6)} ${n(y-(by-py)/6)} ${x} ${y}`;
 }).join(' ');
 const curve=pts=>'M'+pts[0].join(' ')+spline(pts);
 const rev=bottom.slice().reverse();
 let art=flesh(curve(top)+'L'+rev[0].join(' ')+spline(rev)+'Z');
 for(let i=1;i<=11;i++){
   const u=i/12;
   const pts=profile.map(([x,a,b],j)=>[x,n(a+(b-a)*u+Math.sin(j*Math.PI/5)*Math.sin(u*Math.PI)*.8)]).map(([x,y])=>[x,+y]);
   art+=line(curve(pts),i%3?'#eeb59a':'#985347',i%3?.55:.8);
 }
 const last=profile.at(-1),prev=profile.at(-2);
 art+=collagen(`M${prev[0]-3} ${n((prev[1]*3+prev[2])/4)} Q${last[0]-5} ${last[1]} ${last[0]+3} ${last[1]} L${last[0]+3} ${last[2]} Q${last[0]-6} ${last[2]} ${prev[0]-3} ${n((prev[2]*2+prev[1])/3)} Q${prev[0]+7} ${n((prev[1]+prev[2])/2)} ${prev[0]-3} ${n((prev[1]*3+prev[2])/4)}Z`);
 if(!isolated)return art;
 const centerY=(Math.min(...top.map(p=>p[1]))+Math.max(...bottom.map(p=>p[1])))/2;
 return group(`translate(${n(-(xs[0]+xs.at(-1))/2)} ${n(-centerY)})`,art);
}
function muscleArt(k,part=''){
  const p=architecture[k];if(!p)throw Error('Unregistered muscle '+k);
 if(divisions[part]){
   const [form,prox,mid,dist,curve]=divisions[part];
   const drawing=ribbon({form,prox,mid,dist,curve});
   if(part.endsWith('medial_fascicles'))return group('rotate(-10) translate(0 -5) scale(1 .55)',drawing)+group('rotate(10) translate(0 5) scale(1 .55)',drawing);
   return drawing;
 }
 if(part==='caput_humerale_ddf_3_bellies')return [-1,0,1].map(i=>group(`translate(0 ${i*6}) rotate(${i*-6}) scale(1 .48)`,ribbon(p))).join('');
 if(headProfiles[part])return headStudy(part,true);
 const layers={triceps_brachii:['caput_accessorium','caput_mediale','caput_longum','caput_laterale'],quadriceps_femoris:['vastus_intermedius','vastus_lateralis','vastus_medialis','rectus_femoris'],gastrocnemius:['caput_mediale_gastrocnemius','caput_laterale_gastrocnemius']};
 if(!part&&layers[k])return layers[k].map(h=>headStudy(h,false)).join('');
  if(p.form==='ring')return ring(k.endsWith('oculi'),part.startsWith('upper_')?-1:part.startsWith('lower_')?1:0);
  if(k==='diaphragma'&&!part)return diaphragm();
  if(part && part!=='contractile_belly'){
    if(part==='pars_lumbaris_crura')return group('translate(0 -6) rotate(-9) scale(1 .64)',ribbon(p))+group('translate(4 8) rotate(8) scale(.84 .55)',ribbon(p));
    if(k==='diaphragma')return part==='pars_costalis'?ribbon({prox:24,mid:22,dist:10,curve:19,form:'fan'}):ribbon({prox:8,mid:13,dist:16,curve:-5,form:'fan'});
    if(/rectus_belly_tendinous|four_fleshy|lateral_middle_medial/.test(part))return muscleArt(k);
    const prof={...p,form:p.form==='composite'?'strap':p.form};
    if(/deep|profund|intermed|brevis|minor|accessor/.test(part)){prof.mid*=.74;prof.curve-=5;prof.dist*=.8;}
    if(/superfic|cranial|rostral|longus/.test(part)){prof.prox*=1.14;prof.curve+=5;}
    if(/cauda|ulnar|latera|ventral/.test(part)){prof.curve-=7;prof.dist*=1.25;}
    if(/fan|pterygo|pars_costalis|scapularis/.test(part)){prof.prox*=1.45;prof.form='fan';}
    if(/pennate|bipenn|vastus/.test(part))prof.form='pennate';
    return ribbon(prof);
  }
  if(k==='diaphragma')return diaphragm();
  if(k==='digastricus')return group('translate(-22 0) rotate(-10) scale(.49 .8)',ribbon(p))+group('translate(23 0) rotate(8) scale(.5 .65)',ribbon(p))+collagen('M-4-1 L4-3 7 0-1 3Z');
  if(k==='rectus_abdominis')return ribbon(p)+[-24,-5,15,32].map((x,i)=>line(`M${x} ${i===3?-6:-8} q4 9 -2 19`,'#ded1b1',2.2)).join('');
  if(k==='propria_linguae')return ribbon({...p,form:'sheet'})+group('scale(.98 .68)',ribbon(p));
  if(p.form==='composite'||p.form==='slips'){
    const count= /^(quadriceps_femoris|triceps_brachii|interossei_manus|retractor_bulbi)$/.test(k)?4:/serratus|multifidus|iliocostalis|rotatores|levatores_costarum/.test(k)?6:p.form==='slips'||k.includes('profundus_forelimb')?3:2;
    const converges=p.form==='composite'||k.includes('serratus');
    return Array.from({length:count},(_,i)=>{
      const u=i-(count-1)/2,offset=u*(count>4?6:10);
      return group(`translate(${n(Math.abs(u)*3)} ${n(offset)}) rotate(${n(converges?-offset*.9:u*2)}) scale(${n(1-Math.abs(u)*.1)} ${count>4?.36:.56})`,ribbon({...p,form:k==='quadriceps_femoris'?'pennate':'strap',curve:p.curve+u*2}));
    }).join('');
  }
  return ribbon(p);
}
module.exports={muscleArt,architecture,ribbon};
