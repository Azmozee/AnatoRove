"""Prepare source candidates against the common pose without deforming their surfaces.

Input is the pinned public Vet Atlas derivative (see CREDITS). The output archive
retains only the selected, registered licensed surfaces. A new atlas build reads
this archive directly, so rebuilding the master requires no network.
"""
from pathlib import Path
import sys, zipfile, csv, io, json
import bpy
import numpy as np
from mathutils.kdtree import KDTree
ROOT=Path(__file__).resolve().parents[1]
sys.dont_write_bytecode=True
sys.path.insert(0,str(ROOT/'scripts'))
from surfaces import stl
source=zipfile.ZipFile(ROOT/'sources/dog-surfaces.zip')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT/'sources/skeletal-inspection.tmp.glb'))
def node(key):
    obj=bpy.data.objects['dog_skeletal_'+key]
    # Importer restores Z-up. Rotate the derivative's +Y rostral to source +X.
    a=np.array([list(obj.matrix_world@p.co) for p in obj.data.vertices])
    v=np.column_stack((a[:,1],-a[:,0],a[:,2]))
    obj.data.calc_loop_triangles()
    f=np.array([p.vertices[:] for p in obj.data.loop_triangles],dtype=np.int32)
    return v,f
def tree(x):
    t=KDTree(len(x))
    for i,p in enumerate(x):t.insert(p,i)
    t.balance()
    return t
def nearest(t,x):
    return np.array([t.find(p)[1:] for p in x])
def fit(x,y):
    xc=x.mean(0);yc=y.mean(0)
    a=x-xc;b=y-yc
    u,s,vt=np.linalg.svd(a.T@b)
    sign=np.sign(np.linalg.det(u@vt))
    q=u@np.diag([1,1,sign])@vt
    scale=(s[0]+s[1]+sign*s[2])/(a*a).sum()
    return q*scale,yc-xc@(q*scale)
def principal(x):
    val,vec=np.linalg.eigh(np.cov(x.T))
    return vec[:,::-1]
def register(v,target):
    # Start in known cranial/dorsal axes, using the long-bone principal axes.
    vx=principal(v);vy=principal(target)
    q=vx@np.diag(np.sign(np.diag(vx.T@vy)))@vy.T
    if np.linalg.det(q)<0:q=np.eye(3)
    length=lambda x:np.ptp((x-x.mean(0))@principal(x)[:,0])
    mat=q*(length(target)/length(v))
    loc=target.mean(0)-v.mean(0)@mat
    fixed=tree(target)
    sample=v[np.linspace(0,len(v)-1,min(len(v),2800),dtype=int)]
    for _ in range(35):
        current=sample@mat+loc
        n=nearest(fixed,current)
        moving=tree(current)
        inverse=nearest(moving,target)
        original=np.vstack((sample,sample[inverse[:,0].astype(int)]))
        dest=np.vstack((target[n[:,0].astype(int)],target))
        errors=np.r_[n[:,1],inverse[:,1]]
        good=errors<=np.percentile(errors,94)
        mat,loc=fit(original[good],dest[good])
    transformed=v@mat+loc
    a=nearest(fixed,transformed)[:,1]
    b=nearest(tree(transformed),target)[:,1]
    return transformed,float(np.percentile(np.r_[a,b],95)),mat,loc
def store(out,name,v,f):
    content=io.BytesIO();np.savez_compressed(content,v=v.astype('f4'),f=f.astype('i4'))
    out.writestr(name+'.npz',content.getvalue())
report=[]
with zipfile.ZipFile(ROOT/'sources/registered-scans.zip','w') as out:
    for key,filename in [('scapula','BONEScapula_L'),('humerus','BONEhumerus_L'),('ulna','BONEUlna_L'),
                         ('femur','BONEFemoris_L'),('tibia','BONETibia_L')]:
        v,f=node(key+'_L')
        target,_=stl(source.read(filename+'.stl'))
        placed,err,mat,loc=register(v,target)
        # Keep the same-specimen base when scan-to-template disagreement
        # exceeds 5 mm at the 95th percentile; this is an engineering limit.
        use=(key!='tibia' and err<=.005)
        if use:store(out,key,placed,f)
        report.append(dict(source_node=key+'_L',reference=filename+'.stl',used=use,p95_bidirectional_vertex_mm=round(err*1000,3),
            uniform_scale=round(np.linalg.det(mat)**(1/3),6),matrix_row_vector=json.dumps(mat.tolist()),translation_m=json.dumps(loc.tolist())))
    # Preserve the relationship of the baculum to the pelvic midline. Derive
    # uniform size from the longitudinal span of the paired hip bones.
    pelvis,_=node('os-coxae_L')
    target,_=stl(source.read('BONEPelvis.stl'))
    target=target[target[:,1]>=0]
    v,f=node('os-penis')
    scale=np.ptp(target[:,0])/np.ptp(pelvis[:,0])
    center=lambda p:(p.min(axis=0)+p.max(axis=0))/2
    loc=center(target)-scale*center(pelvis);loc[1]=0
    placed=v*scale+loc
    placed[:,1]-=center(placed)[1]
    store(out,'os_penis',placed,f)
    report.append(dict(source_node='os-penis',reference='BONEPelvis.stl',used=True,p95_bidirectional_vertex_mm='',
        uniform_scale=round(scale,6),matrix_row_vector=json.dumps((np.eye(3)*scale).tolist()),
        translation_m=json.dumps((placed[0]-v[0]*scale).tolist())))
with (ROOT/'sources/registration.csv').open('w',encoding='utf-8-sig',newline='') as file:
    w=csv.DictWriter(file,fieldnames=report[0]);w.writeheader();w.writerows(report)
print([(r['source_node'],r['used'],r['p95_bidirectional_vertex_mm']) for r in report])

