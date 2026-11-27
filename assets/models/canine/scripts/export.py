"""Open the master, export disposable LODs, and save pre-export checks."""
import bpy
import csv
import json
from pathlib import Path
import numpy as np
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parents[1]
out=ROOT/'exports'
objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
regions=sorted({o['region'] for o in objects})
expected={}
lod_rows=[]
for region in ['Overview']+regions:
    overview=region=='Overview'
    selection=[o for o in objects if overview or o['region']==region]
    bpy.ops.object.select_all(action='DESELECT')
    filename=region.lower().replace(' ','-')+'.glb'
    expected[filename]={}
    for o in selection:
        original=o.data
        n=len(original.polygons)
        protected=o['region'] in ('Forepaws','Hindpaws') or bool(o.get('part_id'))
        ratio=(.45 if protected else .20) if overview else (1 if protected or o['layer']=='Bones' else .78)
        if n < (220 if overview else 600):ratio=1
        scan_detail=o['source_element'].startswith(('poodle-ossicles.npz/','border-collie-skull.npz/'))
        if scan_detail:
            protected=True
            ratio=.09 if overview else .30
        if o['source_element'].endswith('BONESkull.stl') or o['source_element'].startswith('reconstruction/'):
            protected=True
            ratio=1
        # This thin source mesh produces coincident faces under edge collapse.
        if o.get('atlas_id')=='canis.bone.os_penis' or 'canis.bone.os_coxae' in o['atlas_ids']:
            protected=True
            ratio=1
        mod=None
        error=0.
        # Sample native vertices against the proposed LOD; relax simplification
        # if it exceeds the geometric error budget. Fine features still need review.
        if ratio<1:
            mod=o.modifiers.new('Export reduction','DECIMATE')
            while True:
                mod.ratio=ratio
                deps=bpy.context.evaluated_depsgraph_get()
                deformed=o.evaluated_get(deps)
                reduced=deformed.data
                tree=BVHTree.FromPolygons([v.co.copy() for v in reduced.vertices],
                    [tuple(p.vertices) for p in reduced.polygons],all_triangles=True)
                native=original.vertices
                error=max(tree.find_nearest(native[int(i)].co)[3] for i in np.linspace(0,len(native)-1,min(144,len(native))))
                tolerance=(.00055 if protected else .0015) if overview else .0004
                duplicate_faces=False
                if scan_detail:
                    tolerance=.000065 if overview else .000030
                    # Thin CT lamellae may collapse onto the same triangle
                    # from both sides, even at a small displacement.
                    indices=np.empty(len(reduced.loops),dtype=np.int32)
                    reduced.loops.foreach_get('vertex_index',indices)
                    unordered=np.sort(indices.reshape(-1,3),axis=1)
                    duplicate_faces=len(np.unique(unordered,axis=0))!=len(unordered)
                if ratio>=1:
                    assert not duplicate_faces,(o.name,'coincident CT faces in original')
                    break
                if error<=tolerance and not duplicate_faces:break
                ratio=min(1,ratio+.20)
        evaluated=o.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh=evaluated.data
        bounds=np.array([list(o.matrix_world@v.co) for v in mesh.vertices])
        expected[filename][o.name]=dict(side=o['side'],region=o['region'],atlas_ids=o['atlas_ids'],
            part_id=o.get('part_id',''),joint_ids=o.get('joint_ids',''),material=o.data.materials[0].name,
            bounds=[bounds.min(axis=0).tolist(),bounds.max(axis=0).tolist()],triangles=len(mesh.polygons))
        lod_rows.append(dict(file=filename,object=o.name,master_triangles=n,export_triangles=len(mesh.polygons),
            sampled_error_mm=round(error*1000,4),protected=protected))
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out/filename),export_format='GLB',use_selection=True,
        export_yup=True,export_extras=True,export_apply=True,export_animations=False,
        export_copyright='Pharaoh Dog by leo3Dmodels for DeepMind, Apache-2.0. Os penis by SusanElaineJones via Vet Atlas and poodle ear CT by Matthew J. Mason, University of Cambridge, CC BY 4.0. ELTE canine skull CT by Csoka et al., CC0. AnatoRove adaptation. See CREDITS.md.')
    for o in selection:o.modifiers.clear()
    print('EXPORTED',filename,(out/filename).stat().st_size,flush=True)
(ROOT/'scripts'/'export-check-input.json').write_text(json.dumps(expected,separators=(',',':')),encoding='utf8')
with (ROOT/'exports/detail-check.csv').open('w',newline='',encoding='utf-8-sig') as fp:
    w=csv.DictWriter(fp,fieldnames=list(lod_rows[0]));w.writeheader();w.writerows(lod_rows)

