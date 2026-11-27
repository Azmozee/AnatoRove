"""Independently load each GLB in a fresh scene and check the delivered geometry."""
import bpy
import csv
import json
import struct
import hashlib
from pathlib import Path
import numpy as np
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
exported=json.loads((ROOT/'scripts/export-check-input.json').read_text(encoding='utf8'))
reports=[]
detail=list(csv.DictReader((ROOT/'exports/detail-check.csv').open(encoding='utf-8-sig')))
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'Canine-Atlas.blend'))
master={o.name:dict(material=o.data.materials[0].name, color=list(o.data.materials[0].diffuse_color),
    ids=o['atlas_ids'],joints=o.get('joint_ids',''),part=o.get('part_id',''),source=o['source_element'],
    side=o['side'], region=o['region'],review_fields={k:o.get(k,'') for k in
    ('variant','review','review_scope','side_evidence','anatomy_reference')}) for o in bpy.context.scene.objects if o.type=='MESH'}
master_triangles=sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type=='MESH')
assert set(exported['overview.glb'])==master.keys()
regional_names=[name for file,entries in exported.items() if file!='overview.glb' for name in entries]
assert len(regional_names)==len(set(regional_names))==len(master) and set(regional_names)==master.keys()
for file,entries in exported.items():
    path=ROOT/'exports'/file
    raw=path.read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    gltf=json.loads(raw[20:20+length])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    objects={o.name:o for o in bpy.context.scene.objects if o.type=='MESH'}
    assert set(objects)==set(entries),(file,'selection names',sorted(set(entries)-set(objects))[:10],sorted(set(objects)-set(entries))[:10])
    assert len(gltf['meshes'])==len(objects)
    bpy.ops.object.select_all(action='DESELECT')
    materials=set()
    max_delta=0.
    for name,o in objects.items():
        e=entries[name]; m=master[name]
        assert o['source_element']==m['source'] and o['side']==m['side'] and o['region']==m['region']
        assert all(o.get(k,'')==v for k,v in m['review_fields'].items()),(file,name,'review metadata')
        assert o.get('atlas_ids','')==m['ids'] and o.get('joint_ids','')==m['joints'] and o.get('part_id','')==m['part']
        assert len(o.material_slots)==1 and o.material_slots[0].material.name==m['material'],(file,name,'material')
        mat=o.material_slots[0].material
        col=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'].default_value
        assert np.allclose(list(col),m['color'],atol=.001),(file,name,'base color')
        materials.add(mat.name)
        assert not o.hide_select and o.visible_get()
        o.select_set(True)
        assert len(bpy.context.selected_objects)==1 and bpy.context.selected_objects[0]==o
        o.select_set(False)
        coords=np.array([list(o.matrix_world@v.co) for v in o.data.vertices])
        bounds=[coords.min(axis=0),coords.max(axis=0)]
        error=float(np.max(np.abs(np.array(bounds)-np.array(e['bounds']))))
        assert error < .00002,(file,name,'bounds',error)
        max_delta=max(max_delta,error)
        assert len(o.data.polygons)==e['triangles'],(file,name,'triangles')
    counts=sum(len(o.data.polygons) for o in objects.values())
    error=max(float(r['sampled_error_mm']) for r in detail if r['file']==file)
    reports.append(dict(file=file,bytes=len(raw),triangles=counts,mesh_objects=len(objects),total_objects=len(bpy.context.scene.objects),
        materials=len(materials),max_roundtrip_bounds_error_mm=round(max_delta*1000,6),max_sampled_LOD_error_mm=error,
        independent_selection='passed for every mesh',name_ids_material_pose='passed',sha256=hashlib.sha256(raw).hexdigest()))
    print('PASSED',file,counts,flush=True)
with (ROOT/'exports/verification.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,fieldnames=reports[0]);w.writeheader();w.writerows(reports)
print('MASTER TRIANGLES',master_triangles)

