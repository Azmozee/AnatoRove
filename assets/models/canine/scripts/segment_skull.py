"""Prepare internal skull study surfaces from ELTE 026_A_BORD. Requires Pillow, SciPy, scikit-image."""
import gzip
import struct
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage.measure import marching_cubes

ROOT=Path(__file__).resolve().parents[1]
with gzip.open(ROOT/'sources/026_A_BORD.nii.gz','rb') as f:
    header=f.read(352)
    assert struct.unpack_from('<3h',header,42)==(389,357,649)
    assert struct.unpack_from('<h',header,70)==(4,)
    scan=np.frombuffer(f.read(),'<i2').reshape(649,357,389)

# Registration stations: occipital condyles, sphenoid area, caudal hard
# palate, cheek teeth and incisors. Scale each coronal section to the source
# pose using the measured skull vault and palate. The result is a fitted
# cross-specimen study object; the source voxel distances are retained here.
stations=[(70,278,40,239,735,684),(205,317,17,216,738,671),
          (320,353,66,230,730,659),(405,379,108,216,711,657),
          (455,395,112,205,696,657),(510,411,110,194,690,657),(625,442,174,204,665,656)]
stations=np.array(stations)
def fitted(voxels):
    k,j,i=voxels.T
    x,roof,floor,top,base=[np.interp(k,stations[:,0],stations[:,col]) for col in range(1,6)]
    z=base+(floor-j)/(floor-roof)*(top-base)
    # Near-nasal width varies independently of dorsoventral depth.
    scale=np.interp(k,[70,205,320,405,510,625],[.26,.26,.28,.27,.29,.27])
    return np.column_stack((x,(194.-i)*scale,z))*.001

out={}
labels=np.zeros((151,140,171),np.uint8)
def extract(key,side,box,mask,cutoff,min_voxels):
    z0,z1,y0,y1,x0,x1=box
    ct=scan[z0:z1,y0:y1,x0:x1]
    filtered=ndimage.gaussian_filter(ct.astype('f'),.45)
    selected=mask&(filtered>cutoff)
    if key.endswith('concha'):
        # The thick maxillary and nasal walls and the septum can pass
        # through the search windows. Leave a clearance around dense
        # cortical bone, retaining the separable delicate scrolls only.
        selected &= ndimage.distance_transform_edt(filtered<240)>3.5
    components,_=ndimage.label(selected,structure=np.ones((3,3,3)))
    sizes=np.bincount(components.ravel())
    good=sizes>=min_voxels
    good[0]=False
    selected=good[components]
    assert selected.sum()>500,(key,side)
    if key.endswith('concha'):
        labels[z0-380:z1-380,y0-75:y1-75,x0-110:x1-110][selected]=1 if key.startswith('dorsal') else 2
    density=ndimage.gaussian_filter(np.pad(selected.astype('f'),2),.48)
    verts,faces,_,_=marching_cubes(density,.47,allow_degenerate=False)
    world=fitted(verts+np.array([z0-2,y0-2,x0-2]))
    triangles=world[faces]-world.mean(0)
    if np.einsum('ij,ij->i',triangles[:,0],np.cross(triangles[:,1],triangles[:,2])).sum()<0:faces=faces[:,::-1]
    out[key+'_'+side+'_v']=world.astype('f')
    out[key+'_'+side+'_f']=faces
    print(key,side,int(selected.sum()),len(faces))

for side,sign in [('L',-1),('R',1)]:
    for key,box,control,cutoff in [
        ('dorsal_nasal_concha',(393,493,88,169,140,248),
         [(393,14,124,11,17),(420,13,128,10,14),(450,12,128,10,12),(492,12,129,9,10)],-750),
        ('ventral_nasal_concha',(456,512,119,208,123,265),
         [(456,36,159,17,20),(475,34,160,21,25),(495,29,158,18,22),(511,27,156,13,18)],-785),
    ]:
        z0,z1,y0,y1,x0,x1=box
        k,j,i=np.ogrid[z0:z1,y0:y1,x0:x1]
        ctrl=np.array(control)
        u,v,w,h=[np.interp(k,ctrl[:,0],ctrl[:,col]) for col in range(1,5)]
        lateral=sign*(i-194)
        mask=((lateral-u)/w)**2+((j-v)/h)**2<1
        extract(key,side,box,mask,cutoff,80)

# Intracranial portions of the sphenoid bodies: keep the dorsal cortical
# surface only. Exclude the neighboring wings and caudal and rostral sutures.
for key,z0,z1,width in [('basisphenoid',206,231,12),('presphenoid',259,279,10)]:
    y0,y1=157,224
    x0,x1=194-width,195+width
    volume=scan[z0:z1,y0:y1,x0:x1]
    valid=volume>280
    row=np.arange(y1-y0)[None,:,None]
    first=np.argmax(valid,axis=1)[:,None,:]
    mask=(row>=first)&(row<=first+5)&valid.any(1)[:,None,:]
    extract(key,'axial',(z0,z1,y0,y1,x0,x1),mask,280,100)

np.savez_compressed(ROOT/'sources/border-collie-skull.npz',**out)
canvas=Image.new('RGB',(960,410),'#17252c');draw=ImageDraw.Draw(canvas)
for col,k in enumerate((415,465,480,500)):
    img=scan[k,75:215,110:281]
    grey=np.uint8(np.clip((img+970)/650*255,0,255))
    original=np.repeat(grey[:,:,None],3,axis=2)
    for row in range(2):
        tile=original.copy()
        if row:
            for num,color in [(1,[235,161,69]),(2,[75,201,188])]:
                mask=labels[k-380]==num
                tile[mask]=tile[mask]*.28+np.array(color)*.72
        canvas.paste(Image.fromarray(tile).resize((226,184)),(col*240+7,row*191))
    draw.text((col*240+8,379),f'026_A_BORD   |   {k}',fill='white')
draw.text((8,395),'Dorsal concha candidate: amber      Ventral concha candidate: teal      |      ELTE canine skull CT database, CC0',fill='white')
canvas.save(ROOT/'previews/nasal-ct.png')
