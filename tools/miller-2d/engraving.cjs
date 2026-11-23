// Trace isodensity contours of the repository's public-domain reference plates.
// Each closed contour is a vector path, including small enclosed highlights.
const fs=require('node:fs');
const images={
  skeleton:['dog-anatomy-lateral-skeleton-view.jpg',[.02,.065,.94,.87]],
  skull:['dog-skull-bones-left-lateral.jpg',[0,0,1,1]],
  face:['dog-head-muscles-left-lateral.jpg',[0,0,1,1]],
  body:['dog-muscles-superficial-right-lateral.jpg',[.012,.06,.965,.92]]
};
function simplify(points,tolerance){
  if(points.length<3)return points;
  const [ax,ay]=points[0],[bx,by]=points.at(-1),dx=bx-ax,dy=by-ay;
  let far=tolerance*tolerance,index=-1;
  for(let i=1;i<points.length-1;i++){
    const [x,y]=points[i],u=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
    const d=(x-ax-u*dx)**2+(y-ay-u*dy)**2;
    if(d>far){far=d;index=i;}
  }
  return index<0?[points[0],points.at(-1)]:[...simplify(points.slice(0,index+1),tolerance).slice(0,-1),...simplify(points.slice(index),tolerance)];
}
function contours(data,w,h,level){
  const stride=2*w+3, links=new Map();
  function join(a,b){for(const [i,j] of [[a,b],[b,a]]){if(!links.has(i))links.set(i,[]);links.get(i).push(j);}}
  // Cells include a white margin so every contour closes at a crop boundary.
  const at=(x,y)=>x<0||y<0||x>=w||y>=h?255:data[y*w+x];
  const cases=[[],[[0,3]],[[1,0]],[[1,3]],[[2,1]],[[0,3],[2,1]],[[2,0]],[[2,3]],[[3,2]],[[0,2]],[[1,0],[3,2]],[[1,2]],[[3,1]],[[0,1]],[[3,0]],[]];
  for(let y=-1;y<h;y++)for(let x=-1;x<w;x++){
    const c=(at(x,y)<level?1:0)+(at(x+1,y)<level?2:0)+(at(x+1,y+1)<level?4:0)+(at(x,y+1)<level?8:0);
    if(!c||c===15)continue;
    const base=2*(y+1)*stride+2*(x+1), edges=[base+1,base+stride+2,base+2*stride+1,base+stride];
    for(const [p,q] of cases[c])join(edges[p],edges[q]);
  }
  let d='';
  for(const start of links.keys()){
    const points=[];let id=start,prev=-1;
    while(links.has(id)){
      points.push([(id%stride)/2-1,Math.floor(id/stride)/2-1]);
      const next=links.get(id).find(v=>v!==prev);links.delete(id);prev=id;id=next;
    }
    if(id!==start||points.length<6)continue;
    points.push(points[0]);
    const simple=simplify(points,.48);
    if(simple.length>3)d+='M'+simple.slice(0,-1).map(p=>p.join(' ')).join('L')+'Z';
  }
  return d;
}
async function trace(key){
 const sharp=require('sharp'),[filename,crop]=images[key];
 const source=fs.readFileSync('assets/diagrams/'+filename),meta=await sharp(source).metadata(),[x,y,w,h]=crop;
 const {data,info}=await sharp(source).extract({left:Math.round(meta.width*x),top:Math.round(meta.height*y),width:Math.floor(meta.width*w),height:Math.floor(meta.height*h)}).resize({width:key==='skeleton'?830:390}).greyscale().raw().toBuffer({resolveWithObject:true});
 const layers=[200,163,125].map((threshold,i)=>`<path d="${contours(data,info.width,info.height,threshold)}" fill="currentColor" fill-opacity="${[.4,.4,.72][i]}" fill-rule="evenodd"/>`).join('');
 return `<symbol id="reference-${key}" viewBox="0 0 ${info.width} ${info.height}"><desc>Vector study from ${filename}. ${key==='body'?'Sisson, Fig. 230.':'Ellenberger, Baum and Dittrich, Der Hund.'}</desc>${layers}</symbol>`;
}
module.exports={trace,contours};
