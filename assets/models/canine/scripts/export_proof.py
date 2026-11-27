"""Render orthographic proof tiles from the delivered GLBs in fresh scenes."""
import bpy
import numpy as np
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
files=['overview','head','neck-and-back','trunk','forelimbs','forepaws','hindlimbs','hindpaws','tail']
width,height=510,338
details=[
    ('head','Tongue and hyoid',set('genioglossus hyoglossus styloglossus propria_linguae basihyoid stylohyoid ceratohyoid'.split()),(.3,1,.45)),
    ('head','Larynx and caudal hyoid',set('cricoarytenoideus_dorsalis cricoarytenoideus_lateralis arytenoideus_transversus cricothyroideus vocalis ventricularis thyrohyoideus thyrohyoid'.split()),(.5,1,.3)),
    ('head','Nasal and sphenoid CT fragments',set('basisphenoid presphenoid dorsal_nasal_concha ventral_nasal_concha'.split()),(.8,1,.45)),
    ('head','Left auricular layers',set('interscutularis cervicoscutularis cervicoauricularis_superficialis cervicoauricularis_medius cervicoauricularis_profundus parietoscutularis scutuloauricularis_superficialis scutuloauricularis_profundus zygomaticoauricularis'.split()),(.1,1,1)),
    ('forepaws','Left intrinsic manus',set('metacarpals lumbricales_manus interossei_manus abductor_digiti_v_manus adductor_digiti_v_manus flexor_digiti_v_manus adductor_digiti_i_manus abductor_digiti_i_brevis_manus flexor_digiti_i_brevis_manus adductor_digiti_ii_manus'.split()),(-1,.2,-.1)),
    ('hindpaws','Left intrinsic pes',set('metatarsals lumbricales_pes quadratus_plantae abductor_digiti_v_pes interflexorii_pes extensor_digitorum_brevis'.split()),(-1,.35,-.15))]
def render_panel(name,title,keys=None,angle=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'exports'/(name+'.glb')))
    scene=bpy.context.scene
    meshes=[o for o in scene.objects if o.type=='MESH']
    # Show a bone study for the head and both paw regions. Render one side
    # of a paired distal region so the second paw cannot hide small elements.
    for o in meshes:
        if keys:
            ids={k.rsplit('.',1)[-1] for k in o.get('atlas_ids','').split('|')}
            if keys=={'cranial-territories'}:
                o.hide_render=not o['source_element'].endswith('BONESkull.stl')
                if ids & {'interparietal','lacrimal'}:
                    mat=o.data.materials[0].copy()
                    tint=(.96,.33,.035,1) if 'interparietal' in ids else (.02,.62,.75,1)
                    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=tint
                    o.data.materials[0]=mat
                continue
            if keys=={'hallux-variant'}:
                o.hide_render=o['side']!='L' or not (o.get('variant') or 'tarsal_i' in ids or o['source_element']=='BONETarsus_L_I.stl')
                continue
            o.hide_render=not bool(ids & keys) or (o['side']=='R' and name.endswith('paws')) or (o['side']=='R' and 'interscutularis' in keys)
            if 'helicis_tragicus_complex' in keys:
                o.hide_render=o.hide_render or o['side']=='R'
                if 'helicis_tragicus_complex' in ids:
                    mat=o.data.materials[0].copy()
                    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.04,.65,.66,1)
                    o.data.materials[0]=mat
            continue
        if name=='head' and o['layer']=='Muscles':o.hide_render=True
        if name in ('forepaws','hindpaws','forelimbs','hindlimbs') and o['side']=='R':o.hide_render=True
    corners=[o.matrix_world@Vector(p) for o in meshes if not o.hide_render for p in o.bound_box]
    outward=Vector(angle or ((.45,1,.30) if name in ('head','forepaws','hindpaws') else (.12,1,.13))).normalized()
    rotation=(-outward).to_track_quat('-Z','Y')
    right=rotation@Vector((1,0,0));up=rotation@Vector((0,1,0))
    ranges=[(min(p.dot(d) for p in corners),max(p.dot(d) for p in corners)) for d in (right,up,outward)]
    center=sum((d*((a+b)/2) for d,(a,b) in zip((right,up,outward),ranges)),Vector())
    camera=bpy.data.cameras.new('Proof')
    cam=bpy.data.objects.new('Proof',camera);scene.collection.objects.link(cam)
    cam.location=center+outward*2;cam.rotation_euler=rotation.to_euler()
    camera.type='ORTHO'
    camera.ortho_scale=max(ranges[0][1]-ranges[0][0],(ranges[1][1]-ranges[1][0])*width/height)*1.24
    cam.location-=up*camera.ortho_scale*.027
    scene.camera=cam
    label=bpy.data.curves.new('Panel title','FONT')
    label.body=title
    label.size=camera.ortho_scale*.037
    caption=bpy.data.objects.new('Panel caption',label)
    scene.collection.objects.link(caption)
    caption.parent=cam
    caption.location=(-camera.ortho_scale*.465,-camera.ortho_scale*height/width*.46,-.65)
    ink=bpy.data.materials.new('Caption ink')
    ink.use_nodes=True
    emission=ink.node_tree.nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value=(.91,.93,.94,1)
    ink.node_tree.links.new(emission.outputs[0],ink.node_tree.nodes.get('Material Output').inputs['Surface'])
    label.materials.append(ink)
    scene.world=bpy.data.worlds.new('Proof world');scene.world.color=(.11,.13,.15)
    for n,offset,power in [('Main',(1,2,2),230),('Fill',(-1,-1,1),110)]:
        data=bpy.data.lights.new(n,'AREA');data.energy=power;data.size=1.6
        light=bpy.data.objects.new(n,data);scene.collection.objects.link(light)
        light.location=center+Vector(offset);light.rotation_euler=(center-light.location).to_track_quat('-Z','Y').to_euler()
    scene.render.engine='CYCLES';scene.cycles.samples=5;scene.cycles.use_denoising=True
    scene.render.resolution_x=width;scene.render.resolution_y=height;scene.render.resolution_percentage=100
    tmp=ROOT/'previews'/'.proof-tile.tmp.png'
    scene.render.filepath=str(tmp)
    bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(str(tmp))
    pixel=np.empty(width*height*4,dtype='f');im.pixels.foreach_get(pixel)
    tmp.unlink()
    return pixel.reshape(height,width,4)

def save_sheet(panels,rows,filename):
    sheet=np.ones((height*rows,width*3,4),dtype='f')
    for i,(name,title,keys,angle) in enumerate(panels):
        y=(rows-1-i//3)*height;x=i%3*width
        sheet[y:y+height,x:x+width]=render_panel(name,title,keys,angle)
    image=bpy.data.images.new('Re-imported anatomy',width*3,height*rows,alpha=False)
    image.pixels.foreach_set(sheet.ravel())
    image.file_format='PNG'
    image.filepath_raw=str(ROOT/'previews'/filename)
    image.save()

save_sheet([(name,name.replace('-',' ').capitalize(),None,None) for name in files],3,'export-proof.png')
save_sheet(details,2,'regional-anatomy.png')
save_sheet([
    ('head','Fused crest and orbital rim',{'cranial-territories'},(.16,.48,1)),
    ('head','Left conchal bridge',{'helicis_tragicus_complex','zygomaticoauricularis','scutuloauricularis_superficialis'},(1,.52,.17)),
    ('hindpaws','Left articulated dewclaw variant',{'hallux-variant'},(.3,-1,.1))],1,'crest-ear-dewclaw.png')

