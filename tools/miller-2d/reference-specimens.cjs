// Hand-segmented specimens from the bundled public-domain engravings. Polygon
// vertices and the proximal-to-distal axis are in reference-image study space.
const {contours}=require('./engraving.cjs');
const {n,path,line,group}=require('./drawing.cjs');
const skeleton={
 scapula:['255,294 258,277 263,257 273,233 284,219 296,216 306,220 314,230 316,241 313,253 299,263 282,275 271,286 261,298 254,304','287,220 256,296'],
 humerus:['231,315 238,310 245,313 254,308 260,312 256,322 251,328 250,343 251,355 256,370 266,385 278,397 286,405 290,417 287,424 281,427 273,423 267,416 259,403 253,390 244,375 238,360 235,341 232,333','243,317 280,420'],
 radius:['267,429 277,429 282,435 278,444 270,454 266,470 260,499 254,532 250,551 252,564 252,570 245,575 235,572 236,562 239,548 241,535 246,509 250,481 255,455 260,439','272,433 244,567'],
 femur:['626,269 634,264 643,266 649,275 642,284 631,286 615,311 605,333 601,351 600,367 607,377 609,387 604,397 597,400 591,397 585,400 578,395 576,386 579,374 584,360 586,342 591,325 603,302 615,284','637,272 592,390'],
 tibia:['589,402 599,396 607,400 613,413 612,427 617,449 627,475 639,501 649,521 656,529 656,539 651,546 644,544 641,535 637,522 628,504 618,480 609,457 603,438 597,427 594,419','598,406 650,538'],
 mandible:['45,166 54,175 74,180 96,179 118,176 131,168 141,153 144,136 153,133 163,132 166,138 160,153 167,151 174,147 177,151 173,155 165,160 173,161 168,165 157,166 142,176 124,183 98,189 76,189 56,184','50,173 168,155']
};
const superficial={
 latissimus_dorsi:['345,200 383,184 405,175 442,174 465,182 486,195 507,212 535,238 530,256 521,280 517,291 502,284 472,269 432,255 391,240 351,227 338,218','365,205 518,279'],
 obliquus_externus_abdominis:['220,207 277,205 333,207 342,224 351,226 355,239 365,232 372,245 382,240 389,252 399,246 406,260 418,255 423,267 436,263 450,270 464,276 472,288 449,307 419,327 399,342 356,330 305,316 259,305 222,300','329,223 396,334'],
 gluteus_medius:['118,206 137,190 162,178 192,166 205,169 212,179 211,195 197,210 171,228 152,237 148,226 143,207 139,199','189,174 152,226'],
 biceps_femoris:['111,233 119,230 133,240 148,252 170,248 198,236 202,248 200,278 205,307 209,337 210,363 198,389 178,400 154,404 144,389 134,366 126,337 119,306 112,279 107,253','119,241 176,393'],
 semitendinosus:['107,244 112,249 115,273 121,300 128,331 137,363 148,395 143,410 132,425 128,411 124,388 118,364 112,338 107,305 102,277','108,252 136,412'],
 deltoideus:['531,197 542,201 553,215 568,230 584,248 589,269 596,297 594,315 584,304 572,282 558,262 545,242 535,221','537,204 589,306'],
 brachiocephalicus:['652,59 662,54 672,59 677,75 667,103 658,132 650,161 645,194 641,221 643,240 634,266 621,294 600,318 596,312 598,285 594,258 598,234 600,208 599,177 597,144 605,112 622,88','656,72 601,306'],
 masseter:['697,86 706,83 726,88 745,99 756,111 750,120 735,127 714,123 704,114 698,101','706,88 738,120'],
 gluteus_superficialis:['101,222 112,208 126,197 141,190 145,205 148,222 152,239 140,247 127,242 117,229','125,199 145,238']
};
async function specimens(){
 const sharp=require('sharp'),defs=new Map();
 for(const [type,items,file,width,height] of [
  ['bone',skeleton,'dog-anatomy-lateral-skeleton-view.jpg',872,720],
  ['muscle',superficial,'dog-muscles-superficial-right-lateral.jpg',875,490]
 ]){
  const input='assets/diagrams/'+file;
  const source=await sharp(input).metadata();
  for(const [key,[polygon,axis]] of Object.entries(items)){
   const coords=s=>s.split(' ').map(p=>p.split(',').map(Number));
   const poly=coords(polygon),[[ox,oy],[ix,iy]]=coords(axis);
   const x0=Math.floor(Math.min(...poly.map(p=>p[0])))-2,y0=Math.floor(Math.min(...poly.map(p=>p[1])))-2;
   const w=Math.ceil(Math.max(...poly.map(p=>p[0])))-x0+2,h=Math.ceil(Math.max(...poly.map(p=>p[1])))-y0+2;
   const sx=source.width/width,sy=source.height/height,left=Math.max(0,Math.round(x0*sx)),top=Math.max(0,Math.round(y0*sy));
   const {data,info}=await sharp(input).extract({left,top,width:Math.min(source.width-left,Math.round(w*sx)),height:Math.min(source.height-top,Math.round(h*sy))}).resize(w*2,h*2,{fit:'fill'}).greyscale().raw().toBuffer({resolveWithObject:true});
   const d='M'+poly.map(([x,y])=>n((x-x0)*2)+' '+n((y-y0)*2)).join('L')+'Z';
   let pigment=path(d,type==='bone'?'url(#ivory)':'url(#flesh)');
   for(const [threshold,opacity] of (type==='bone'?[[200,.21],[154,.32],[97,.57]]:[[208,.22],[184,.30],[151,.42]])){
    pigment+=`<path d="${contours(data,info.width,info.height,threshold)}" fill="${type==='bone'?'#553d2a':'#592c27'}" fill-opacity="${opacity}" fill-rule="evenodd"/>`;
   }
   const angle=Math.atan2(iy-oy,ix-ox)*180/Math.PI, scale=43/Math.hypot(iy-oy,ix-ox);
   const transform=`rotate(${n((type==='bone'&&key!=='mandible'?90:0)-angle)}) scale(${n(scale)}) translate(${n(-(ox+ix-2*x0))} ${n(-(oy+iy-2*y0))})`;
   defs.set(key,`<g id="study-${key}"><desc>Isolated outline and tonal contours from ${file}.</desc><clipPath id="crop-${key}"><path d="${d}"/></clipPath>${group(transform,`<g clip-path="url(#crop-${key})">${pigment}</g>`+line(d,type==='bone'?'#67503b':'#69352f',1.5))}</g>`);
  }
 }
 return defs;
}
module.exports={specimens};
