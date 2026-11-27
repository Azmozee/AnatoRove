"""Measure mesh proximity in the editable master. Diagnostic only."""
import bpy, csv
from pathlib import Path
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1]
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
def pick(key,side):
    return [o for o in meshes if key in o['atlas_ids'].split('|') and o['side'] in (side,'axial','bilateral')]
def surface(o):
    points=[o.matrix_world@v.co for v in o.data.vertices]
    return points,BVHTree.FromPolygons(points,[tuple(p.vertices) for p in o.data.polygons],all_triangles=True)
cache={}
def nearest(a,b):
    for o in (a,b):
        if o.name not in cache:cache[o.name]=surface(o)
    p,t=cache[a.name];q,u=cache[b.name]
    return min(min(u.find_nearest(v)[3] for v in p),min(t.find_nearest(v)[3] for v in q))
rows=[]
for key,a,b,kind in [
    ('shoulder','bone.scapula','bone.humerus','articulating pair'),('elbow','bone.humerus','bone.ulna','articulating pair'),
    ('elbow','bone.humerus','bone.radius','articulating pair'),('hip','bone.os_coxae','bone.femur','articulating pair'),
    ('stifle','bone.femur','bone.tibia','articulating pair'),('stifle','bone.femur','bone.patella','articulating pair'),
    ('tarsal','bone.tibia','bone.talus','articulating pair'),('carpal','bone.radius','bone.intermedioradial_carpal','articulating pair'),
    ('temporalis','muscle.temporalis','bone.mandible','insertion vicinity'),
    ('masseter','muscle.masseter','bone.mandible','insertion vicinity'),
    ('infraspinatus','muscle.infraspinatus','bone.scapula','origin vicinity'),
    ('infraspinatus','muscle.infraspinatus','bone.humerus','insertion vicinity'),
    ('popliteus','muscle.popliteus','bone.tibia','insertion vicinity'),
    ('gastrocnemius','muscle.gastrocnemius','bone.femur','origin vicinity'),
    ('sternohyoideus','muscle.sternohyoideus','bone.basihyoid','insertion vicinity'),
    ('atlanto_occipital','bone.atlas','bone.occipital','candidate condylar region'),
    ('ceratohyoideus','muscle.ceratohyoideus','bone.thyrohyoid','draft origin'),
    ('ceratohyoideus','muscle.ceratohyoideus','bone.ceratohyoid','draft insertion'),
    ('stylohyoideus','muscle.stylohyoideus','bone.stylohyoid','draft origin'),
    ('stylohyoideus','muscle.stylohyoideus','bone.basihyoid','draft insertion'),
    ('brachioradialis','muscle.brachioradialis','bone.humerus','draft origin'),
    ('brachioradialis','muscle.brachioradialis','bone.radius','draft insertion'),
    ('piriformis','muscle.piriformis','bone.sacrum','draft origin'),
    ('piriformis','muscle.piriformis','bone.femur','draft insertion'),
    ('articularis_genus','muscle.articularis_genus','bone.femur','draft origin'),
    ('articularis_genus','muscle.articularis_genus','bone.patella','draft insertion'),
    ('malleus and incus','bone.malleus','bone.incus','segmented CT interface'),
    ('genioglossus','muscle.genioglossus','bone.mandible','draft symphyseal origin'),
    ('hyoglossus','muscle.hyoglossus','bone.basihyoid','draft lingual origin'),
    ('styloglossus','muscle.styloglossus','bone.stylohyoid','draft hyoid origin'),
    ('thyrohyoideus','muscle.thyrohyoideus','bone.thyrohyoid','draft hyoid attachment'),
    ('popliteal sesamoid','bone.popliteal_sesamoid','muscle.popliteus','modeled variant in tendon vicinity'),
    ('incus and stapes','bone.incus','bone.stapes','partial CT crura vicinity')]:
    for side in ('L','R'):
        pa=pick('canis.'+a,side);pb=pick('canis.'+b,side)
        assert pa and pb,(key,side)
        d,an,bn=min((nearest(i,j),i.name,j.name) for i in pa for j in pb)
        rows.append(dict(label=key,side=side,comparison=kind,object_a=an,object_b=bn,min_sampled_surface_distance_mm=round(d*1000,3)))
for side in ('L','R'):
    variant=[o for o in meshes if o.get('variant') and o['side']==side]
    assert len(variant)==4
    mt,proximal,distal,flexor=[next(o for o in variant if o.name.startswith(label)) for label in
        ('Metatarsal I (','Digit I proximal','Digit I distal','Flexor hallucis brevis')]
    tarsal=next(o for o in meshes if o['source_element']==f'BONETarsus_{side}_I.stl')
    for a,b,kind in [(tarsal,mt,'tarsal I to MT I'),(mt,proximal,'metatarsophalangeal'),
                     (proximal,distal,'interphalangeal'),(flexor,proximal,'short flexor insertion vicinity')]:
        rows.append(dict(label='articulated hind dewclaw variant',side=side,comparison=kind,object_a=a.name,object_b=b.name,
            min_sampled_surface_distance_mm=round(nearest(a,b)*1000,3)))
with (ROOT/'pose-checks.csv').open('w',newline='',encoding='utf-8-sig') as f:
    w=csv.DictWriter(f,fieldnames=rows[0]);w.writeheader();w.writerows(rows)
print('Max sampled separation (mm):',max(r['min_sampled_surface_distance_mm'] for r in rows))

