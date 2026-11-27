"""Prepare the poodle ear from Mason's Poodle.zip. Requires NumPy, Pillow, SciPy and scikit-image."""
from pathlib import Path
from zipfile import ZipFile
import hashlib
import io
import sys
import numpy as np
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
from scipy import ndimage
from skimage.measure import marching_cubes
from skimage.segmentation import watershed

path=Path(sys.argv[1])
with path.open('rb') as stream:
    assert hashlib.file_digest(stream,'md5').hexdigest()=='d47ba3e96cd112d64add76e03d019741'
# Slice numbering is preserved below. x and y are relative to the cropped
# JPEG origin (485,1220). Native spacing is isotropic in all three axes.
first,last=1004,1160
with ZipFile(path) as archive:
    header=archive.read('Poodle/Dog8.xtekct').decode()
    spacing=float(next(v.split('=')[1] for v in header.splitlines() if v.startswith('VoxelSizeX=')))
    stack=np.stack([np.asarray(Image.open(io.BytesIO(archive.read(f'Poodle/Dog8_{i:04d}.jpg')))
        .convert('L').crop((485,1220,685,1420))) for i in range(first,last+1)])
z,y,x=np.ogrid[first:last+1,:200,:200]

# The malleoincudal complex floats clear of the cavity wall through slice
# 1135. Its caudal incudal process approaches the wall beyond this point.
# Restrict those terminal slices to the visible contour of that process.
terminal=((x-(98+.12*(z-1135)))/11.0)**2+((y-(104+.10*(z-1135)))/8.8)**2<1
foreground=(stack>=90)&((z<=1135)|terminal)&(z<=1156)
labels,_=ndimage.label(foreground)
complex_mask=labels==labels[1100-first,94,96]
assert not complex_mask[0].any() and 60000<complex_mask.sum()<240000
seeds=np.zeros_like(stack,dtype=np.int32)
seeds[complex_mask & (z<=1100)]=1
seeds[complex_mask & (z>=1116)]=2
seeds[complex_mask & (z>=1104)&(z<=1111)&(x>102)&(x<114)&(y>105)&(y<117)]=2
seeds[complex_mask & (z>=1101)&(z<=1108)&(x>86)&(x<96)&(y>85)&(y<94)]=1
smooth=ndimage.gaussian_filter(stack.astype(np.float32),1.)
identified=watershed(-smooth,seeds,mask=complex_mask)

# The oblique crura are faint, and the denser footplate approaches the
# otic capsule. Preserve only the separable central part of the crura.
axis=139-.64*(x-122)
core=(z>=1116)&(z<=1140)&(x>=123)&(x<=151)&(abs(y-axis)<11)&(stack>=25)
components,n=ndimage.label(core)
sizes=np.bincount(components.ravel())
for component in range(1,n+1):
    if sizes[component]>110:
        identified[(components==component)&(identified==0)]=3

out={}
for index,key in enumerate(('malleus','incus','stapes'),1):
    mask=identified==index
    assert mask.sum()>300,(key,mask.sum())
    # Smooth only at subvoxel scale before extracting the visible contour.
    density=ndimage.gaussian_filter(mask.astype(np.float32),.7)
    verts,faces,_,_=marching_cubes(density,.47,allow_degenerate=False,gradient_direction='ascent')
    # (slice, image-down, image-right) → (caudal, ventral, animal-left).
    # Register the joint head near the bulla in the common skull pose.
    theta=np.deg2rad(16)
    rotation=np.array([[-np.cos(theta),-np.sin(theta),0],[0,0,1],[np.sin(theta),-np.cos(theta),0]])
    anchor=np.array([1109-first,103,98])
    v=(verts-anchor) @ rotation.T*(spacing*.001)+[.295,-.0235,.695]
    if np.linalg.det(rotation)<0:faces=faces[:,::-1]
    # Enforce outward winding in the target coordinate frame.
    tri=v[faces]-v.mean(0)
    volume=np.einsum('ij,ij->i',tri[:,0],np.cross(tri[:,1],tri[:,2])).sum()
    if volume<0:faces=faces[:,::-1]
    out[key+'_vertices']=v.astype('float32')
    out[key+'_faces']=faces.astype('int32')
    print(key,'voxels',int(mask.sum()),'mm3',round(mask.sum()*spacing**3,3),'triangles',len(faces))
np.savez_compressed(ROOT/'sources/poodle-ossicles.npz',**out)

canvas=Image.new('RGB',(960,456),'#18242c')
draw=ImageDraw.Draw(canvas)
palette=np.array([[0,0,0],[247,161,70],[66,190,187],[222,116,192]])
for i,slice_number in enumerate((1080,1108,1120,1132)):
    s=stack[slice_number-first]
    rgb=np.repeat(s[:,:,None],3,axis=2)
    labels=identified[slice_number-first]
    for row in (0,1):
        colored=rgb.copy()
        if row:colored[labels>0]=.38*rgb[labels>0]+.62*palette[labels[labels>0]]
        tile=Image.fromarray(colored[65:170,65:181]).resize((228,202))
        canvas.paste(tile,(i*240+6,row*226+5))
    draw.text((i*240+8,211),f'Dog8 | slice {slice_number}',fill='white')
draw.text((10,438),'Malleus: amber     Incus: teal     Stapes, partial crura: pink     |     M. J. Mason / University of Cambridge, CC BY 4.0',fill='white')
canvas.save(ROOT/'previews/auditory-ct.png')
