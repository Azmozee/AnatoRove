"""Render four orthographic views of the master, using the saved material colors."""
import bpy
from mathutils import Vector, Matrix
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=9
scene.cycles.use_denoising=True
scene.world.use_nodes=True
bg=scene.world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.30,.35,.39,1)
bg.inputs['Strength'].default_value=.5
# Camera rays see the atlas background; indirect rays retain studio fill.
nodes=scene.world.node_tree.nodes
links=scene.world.node_tree.links
back=nodes.new('ShaderNodeBackground')
back.inputs['Color'].default_value=(.021,.036,.044,1)
mix=nodes.new('ShaderNodeMixShader')
links.new(nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'],mix.inputs[0])
links.new(bg.outputs[0],mix.inputs[1]);links.new(back.outputs[0],mix.inputs[2])
links.new(mix.outputs[0],nodes.get('World Output').inputs['Surface'])
for name,pos,energy,size in [('Key',(1,1.7,2.1),130,1.55),('Fill',(.9,-1.4,1.0),85,1.4),('Rim',(-1.1,-.2,1.3),95,1.15)]:
    lamp=bpy.data.lights.new(name,'AREA');lamp.energy=energy;lamp.shape='DISK';lamp.size=size
    obj=bpy.data.objects.new(name,lamp);scene.collection.objects.link(obj);obj.location=pos
    obj.rotation_euler=(Vector((-.1,0,.36))-obj.location).to_track_quat('-Z','Y').to_euler()
cam=bpy.data.cameras.new('Atlas orthographic')
c=bpy.data.objects.new('Atlas orthographic',cam);scene.collection.objects.link(c)
scene.camera=c;cam.type='ORTHO'
for view,normal,up in [('left-lateral',(0,1,0),(0,0,1)),('front',(1,0,0),(0,0,1)),
    ('dorsal',(0,0,1),(0,-1,0)),('skeleton',(.25,1,.14),(0,0,1)),('skull-territories',(.17,1,.42),(0,0,1))]:
    skull=view=='skull-territories'
    skeleton=skull or view=='skeleton'
    bpy.data.collections['Muscles'].hide_render=skeleton
    if skull:
        # This render-only overlay highlights proposed territories. Materials
        # in the saved educational master retain the standard bone color.
        for o in scene.objects:
            if o.type!='MESH':continue
            o.hide_render=o['region']!='Head' or o['layer']!='Bones'
            if o['source_element'].endswith('BONESkull.stl') and o.get('atlas_id'):
                mat=o.data.materials[0].copy()
                hue={'occipital':(.15,.63,.55),'parietal':(.27,.45,.72),'frontal':(.48,.23,.64),
                     'nasal':(.12,.53,.42),'maxilla':(.67,.22,.11),'incisive':(.80,.55,.13),
                     'temporal':(.42,.32,.22),'zygomatic':(.72,.34,.43),'palatine':(.77,.46,.21),
                     'pterygoid':(.20,.58,.64),'interparietal':(.94,.47,.12),'lacrimal':(.06,.70,.80)}[o['atlas_id'].split('.')[-1]]
                mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(*hue,1)
                o.data.materials[0]=mat
    scene.render.resolution_x=720 if view=='front' else 1220
    scene.render.resolution_y=900 if view=='front' else 540 if view=='dorsal' else 800
    scene.render.resolution_percentage=100
    n=Vector(normal).normalized();right=Vector(up).cross(n).normalized();u=n.cross(right)
    coords=[o.matrix_world@Vector(v) for o in scene.objects if o.type=='MESH' and not o.hide_render and (not skeleton or o['layer']=='Bones') for v in o.bound_box]
    def limits(axis):
        a=[v.dot(axis) for v in coords]
        return min(a),max(a)
    x0,x1=limits(right);y0,y1=limits(u);z0,z1=limits(n)
    center=right*((x0+x1)/2)+u*((y0+y1)/2)+n*((z0+z1)/2)
    c.location=center+n*2.5
    c.rotation_euler=Matrix([right,u,n]).transposed().to_euler()
    aspect=scene.render.resolution_x/scene.render.resolution_y
    cam.ortho_scale=max(x1-x0,(y1-y0)*aspect)*1.09/min(1,aspect)
    scene.render.filepath=str(ROOT/'previews'/(view+'.png'))
    bpy.ops.render.render(write_still=True)

