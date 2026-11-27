"""Run from Blender in background with factory settings. See README.md."""
import bpy
import collections
import csv
import hashlib
import io
import json
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT.parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0,str(ROOT/'scripts'))
from surfaces import bone, muscle, stl, np
from fitted_drafts import fitted_drafts
from regional_drafts import regional_drafts, EVIDENCE

def csv_out(filename, rows):
    with (ROOT/filename).open('w',newline='',encoding='utf-8-sig') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

atlas=json.loads((PROJECT/'content/miller-2d-complete-atlas.json').read_text(encoding='utf8'))
catalog={}
for path in sorted((PROJECT/'content/structures').glob('*.json')):
    for record in json.loads(path.read_text(encoding='utf8')).get('structures',[]):
        assert record['id'] not in catalog
        catalog[record['id']]=record
assert set(catalog)=={r['id'] for r in atlas['structures']}
plates=collections.defaultdict(list)
for p in atlas['plates']:
    tree=ET.parse(PROJECT/p['svgRelativePath'])
    assert tree.getroot().get('data-plate-id')==p['plateId']
    for idx in {e.get('data-id') for e in tree.iter()} & catalog.keys():
        plates[idx].append(p['code'])
for p in (PROJECT/'content/diagrams').glob('*.json'):
    diagram=json.loads(p.read_text(encoding='utf8'))
    assert (PROJECT/diagram['asset']['localPath']).exists()
    for idx in {m.get('structureId') for m in diagram.get('markers',[])} & catalog.keys():
        plates[idx].append(diagram['diagramId'])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='Canine anatomy | review master'
scene.unit_settings.system='METRIC'
scene['orientation']='metres; +X rostral, +Y anatomical left, +Z dorsal'
scene['source']='leo3Dmodels / DeepMind, Apache-2.0. Dog Baculum by SusanElaineJones via Vet Atlas and poodle ear CT by Matthew J. Mason (Cambridge), CC BY 4.0. ELTE canine skull CT by Csoka et al., CC0. See embedded CREDITS.md.'
scene['review']='Artist-authored reference geometry. Veterinary review pending.'
scene['license_file']='sources/dm-control-LICENSE.txt'
def collection(name,parent):
    c=bpy.data.collections.new(name)
    parent.children.link(c)
    return c
tops={n:collection(n,scene.collection) for n in ['Bones','Joints','Muscles']}
def regional(layer, region):
    name=f'{layer} | {region}'
    return bpy.data.collections.get(name) or collection(name,tops[layer])

def material(name,color):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=m.diffuse_color
    shader.inputs['Roughness'].default_value=.58
    return m

ivory=material('Bone | ivory',(.77,.66,.48))
enamel=material('Teeth | enamel',(.91,.85,.69))
cartilage=material('Cartilage | pale blue',(.46,.66,.69))
flesh=[material('Muscle | '+name,col) for name,col in [
    ('sienna',(.41,.105,.073)),('rose',(.52,.16,.13)),('umber',(.34,.076,.055)),
    ('coral',(.60,.20,.14)),('garnet',(.43,.105,.12))]]
tendon=material('Tendon | pearl',(.71,.61,.52))
source=zipfile.ZipFile(ROOT/'sources/dog-surfaces.zip')
def islands(verts,faces):
    parents=list(range(len(verts)))
    def root(i):
        while parents[i]!=i:
            parents[i]=parents[parents[i]]
            i=parents[i]
        return i
    for a,b,c in faces:
        parents[root(a)]=root(b)
        parents[root(c)]=root(b)
    roots=np.array([root(i) for i in range(len(verts))])
    for k in np.unique(roots):
        f=faces[roots[faces[:,0]]==k]
        ids,indices=np.unique(f,return_inverse=True)
        yield verts[ids],indices.reshape(-1,3)

def dental_part(key):
    top='_Top_' in key
    if key.startswith('Incisors') and top:return 'incisive.part.upper_incisors_triadan_101_203'
    if key.startswith(('Incisors','Canine')) and not top:return 'mandible.part.lower_incisors_canine_triadan_301_404'
    if key.startswith('Canine'):return 'maxilla.part.upper_canine_triadan_104_204'
    if key.startswith('Premolars') and top:
        return 'maxilla.part.upper_carnassial_p4_triadan_108_208' if key.endswith(('_4','_7')) else 'maxilla.part.upper_premolars_p1_to_p3'
    if key.startswith('Premolars'):return 'mandible.part.lower_premolars_p1_to_p4_triadan_305_408'
    return 'maxilla.part.upper_molars_m1_m2_triadan_109_210' if top else 'mandible.part.lower_carnassial_m1_and_m2_m3_triadan_309_411'

surfaces=[]
for filename in sorted(source.namelist()):
    if not filename.endswith('.stl'):continue
    stem=Path(filename).stem
    verts,faces=stl(source.read(filename))
    is_muscle=stem.startswith('MUSC')
    spec=muscle(stem[4:],verts,catalog) if is_muscle else bone(stem[4:],verts)
    if not spec: continue
    keys,label,region,side=spec
    layer='Muscles' if is_muscle else 'Bones'
    ids=['canis.'+('muscle.' if is_muscle else 'bone.')+k for k in keys]
    assert all(idx in catalog for idx in ids)
    if stem=='BONESkull':
        # Select only small exposed territories within recognizable regions.
        # These limits use millimetres in the source pose. A mixed triangle
        # stays on the residual mesh, retaining the original tessellation.
        xyz=verts[faces]*1000
        x,y,z=(xyz[:,:,i] for i in range(3))
        used=np.zeros(len(faces),dtype=bool)
        def skull_portion(key,title,side,mask):
            mask=mask.all(1)
            assert mask.any() and not (used&mask).any(),(key,side)
            indices,remap=np.unique(faces[mask],return_inverse=True)
            surfaces.append((filename,verts[indices],remap.reshape(-1,3),title+' (partial)',region,side,layer,['canis.bone.'+key]))
            used[mask]=True
        skull_portion('occipital','Occipital condylar region','axial',(x<278)&(z<707)&(z>688)&(abs(y)>4))
        # Compare the native skull in its own dorsal plane to Sisson fig. 123.
        # Isolate exterior triangles only. The caudal crest is fused in this
        # adult, and the rostral orbital patch does not trace the duct.
        sx=.932*(x-274)-.362*(z-726)
        height=.362*(x-274)+.932*(z-726)
        along,across,h=(a.mean(axis=1) for a in (sx,y,height))
        def crest_band(a):
            return np.interp(a,[3,8,13,18],[13,16.7,19.0,20.5])
        crest=((along-11)/8.5)**2+(across/2.15)**2<1
        crest &= h>crest_band(along)-1.25
        skull_portion('interparietal','Interparietal fused crest territory','axial',np.broadcast_to(crest[:,None],x.shape))
        for side,sign in [('L',1),('R',-1)]:
            lateral=y*sign
            oblique_rim=((along-108.6)/2.6)**2+((across*sign-23.1)/3.7)**2<1
            oblique_rim &= (h>1.6)&(h<8.6)
            skull_portion('lacrimal','Lacrimal orbital rim territory',side,np.broadcast_to(oblique_rim[:,None],x.shape))
            for key,title,territory in [
                ('incisive','Upper incisor alveolar region',(x>435)&(z<668)),
                ('maxilla','Buccal premolar alveolar region',(x>383)&(x<410)&(z<675)&(lateral>17)),
                ('nasal','Dorsal nasal plate',(x>396)&(x<426)&(lateral<6)&(z>684)),
                ('frontal','Dorsal orbital roof',(x>343)&(x<359)&(lateral>5)&(lateral<18)&(z>725)),
                ('parietal','Dorsolateral calvarium',(x>309)&(x<324)&(lateral>6)&(lateral<21)&(z>723)),
                ('zygomatic','Rostral zygomatic arch',(x>347)&(x<360)&(lateral>38)),
                ('palatine','Caudal horizontal palatine plate',(x>351)&(x<362)&(lateral<12)&(z<667)),
                ('pterygoid','Medial pterygoid lamina territory',(x>316)&(x<324)&(lateral>6)&(lateral<13)&(z<684)),
                ('temporal','Tympanic bulla surface',(x>290)&(x<304)&(lateral>15)&(lateral<24)&(z<685))]:
                skull_portion(key,title,side,(lateral>.05)&territory)
        indices,remap=np.unique(faces[~used],return_inverse=True)
        surfaces.append((filename,verts[indices],remap.reshape(-1,3),label,region,'axial',layer,[]))
        continue
    # Preserve the native bilateral seam wherever no triangle crosses it.
    # Open medial boundaries retain the source surface without invented caps.
    separable=stem=='BONEPelvis' or (is_muscle and side=='bilateral' and keys
        and keys[0] not in ('diaphragma','interscutularis'))
    ys=verts[:,1][faces]
    if separable and not ((ys.min(axis=1)<-1e-7)&(ys.max(axis=1)>1e-7)).any():
        for positive,half in [(True,'L'),(False,'R')]:
            subset=faces[(ys.mean(axis=1)>0)==positive]
            if stem=='BONEPelvis':
                # Assign unambiguous surface territories only. Keep the
                # acetabular region and transition zones on the parent mesh.
                xyz=verts[subset]
                territories=[
                    ('ilium','Iliac wing',xyz[:,:,0].min(1)>-.265),
                    ('ischium','Caudal ischial table',xyz[:,:,0].max(1)<-.367),
                    ('pubis','Cranial pubic symphysis', (xyz[:,:,0].min(1)>-.341)&
                        (xyz[:,:,0].max(1)<-.324)&(np.abs(xyz[:,:,1]).max(1)<.012)&(xyz[:,:,2].max(1)<.450))]
                used=np.zeros(len(subset),dtype=bool)
                for child,title,mask in territories:
                    assert mask.any() and not (used&mask).any()
                    indices,remap=np.unique(subset[mask],return_inverse=True)
                    surfaces.append((filename,verts[indices],remap.reshape(-1,3),title+' (partial)',region,half,layer,
                        ['canis.bone.'+child,*ids]))
                    used|=mask
                subset=subset[~used]
            indices,remap=np.unique(subset,return_inverse=True)
            surfaces.append((filename,verts[indices],remap.reshape(-1,3),label,region,half,layer,ids))
        continue
    if stem.startswith('BONERib_'):
        distal,proximal=sorted(islands(verts,faces),key=lambda pair:pair[0][:,2].max())
        number=stem.split('_')[-1]
        surfaces.append((filename,*distal,'Costal cartilage '+number,region,side,layer,['canis.bone.costal_cartilage']))
        verts,faces=proximal
    if stem=='MUSCm.flexor_digitorum_superficialis_L':
        reflected=verts.copy()
        reflected[:,1]*=-1
        surfaces.append((filename,reflected,faces[:,::-1],label,region,'R',layer,ids))
    surfaces.append((filename,verts,faces,label,region,side,layer,ids))
surfaces.extend(fitted_drafts(source))
surfaces.extend(regional_drafts(source))
with np.load(ROOT/'sources/border-collie-skull.npz',allow_pickle=False) as ct:
    for key in ('dorsal_nasal_concha','ventral_nasal_concha','basisphenoid','presphenoid'):
        for side in (('L','R') if key.endswith('concha') else ('axial',)):
            prefix=key+'_'+side
            surfaces.append(('border-collie-skull.npz/'+prefix,ct[prefix+'_v'],ct[prefix+'_f'],
                key.replace('_',' ').capitalize()+' (CT portion)','Head',side,'Bones',['canis.bone.'+key]))
with np.load(ROOT/'sources/poodle-ossicles.npz',allow_pickle=False) as ear:
    for key in ('malleus','incus','stapes'):
        label=key.title()+' (CT'+(', partial crura)' if key=='stapes' else ')')
        v,faces=ear[key+'_vertices'],ear[key+'_faces']
        for side in ('R','L'):
            vertices=v.copy()
            if side=='L':vertices[:,1]*=-1
            surfaces.append(('poodle-ossicles.npz/'+key,vertices,faces if side=='R' else faces[:,::-1],
                label,'Head',side,'Bones',['canis.bone.'+key]))
with zipfile.ZipFile(ROOT/'sources/registered-scans.zip') as scans:
    data=np.load(io.BytesIO(scans.read('os_penis.npz')),allow_pickle=False)
    v,remap=np.unique(data['v'],axis=0,return_inverse=True)
    f=remap[data['f']].reshape(-1,3)
    f=f[(np.diff(np.sort(f,axis=1),axis=1)!=0).all(axis=1)]
    _,first=np.unique(np.sort(f,axis=1),axis=0,return_index=True)
    surfaces.append(('registered-scans.zip/os_penis.npz',v,f[np.sort(first)],'Os penis','Trunk','axial','Bones',['canis.bone.os_penis']))
floor=min(v[:,2].min() for _,v,_,_,reg,_,layer,_ in surfaces if layer=='Bones' and reg in ('Hindpaws','Forepaws'))
scene['source_floor_z_m']=float(floor)
rows=[]
by_id=collections.defaultdict(list)
refs=collections.defaultdict(list)
pair_vertices={}
def coord_hash(v,flip=False):
    a=np.round(v * 100000).astype(np.int64)
    if flip:a[:,1]*=-1
    return hashlib.sha256(a[np.lexsort((a[:,2],a[:,1],a[:,0]))].tobytes()).digest()
for filename,v,*_ in surfaces:
    pair_vertices.setdefault(coord_hash(v),[]).append(filename)

for filename,v,faces,label,region,side,layer,ids in surfaces:
    mirror=[n for n in pair_vertices.get(coord_hash(v,True),[]) if n!=filename]
    origin='source mirror pair (10 micrometre coordinate grid)' if mirror else 'supplied mesh; independent acquisition undocumented'
    if filename.endswith('flexor_digitorum_superficialis_L.stl') and side=='R':
        origin='AnatoRove reflection of supplied left forelimb across Y=0'
    elif filename.endswith('flexor_digitorum_superficialis_L.stl'):
        origin='Supplied left forelimb; used as the reflection source'
    elif side in ('L','R') and any(s[0]==filename and s[5]!=side for s in surfaces):
        origin='Separated at existing bilateral source seam'
    source_key=Path(filename).stem[4:]
    suffix=source_key.split(side,1)[-1] if side in ('L','R') and side in source_key else ''
    if layer=='Muscles' and suffix and ('_'+side) in source_key: label+=' '+suffix.strip('_.')
    if layer=='Bones' and label.endswith((' L',' R')):label=label[:-2].strip()
    if filename.startswith('regional-fit/special_digit_i_pes/'):
        label='Flexor hallucis brevis (hind dewclaw variant)'
    name=label.strip()+(f' [{side}]' if side!='axial' else '')
    # Keep stable suffixes for separate source portions sharing one anatomical name.
    if bpy.data.objects.get(name):name+=' | '+source_key.replace('_',' ')
    v=v.copy()
    if filename in EVIDENCE:
        # Every reconstructed volume must have a closed, oriented surface.
        edges=np.concatenate((faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]))
        unique,counts=np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)
        assert (counts==2).all(),(filename,'open or nonmanifold reconstruction')
        assert (np.unique(edges,axis=0,return_counts=True)[1]==1).all(),(filename,'inconsistent winding')
        t=v[faces]-v.mean(0)
        signed=np.einsum('ij,ij->i',t[:,0],np.cross(t[:,1],t[:,2])).sum()
        assert abs(signed)>1e-12,(filename,'collapsed volume')
        if signed<0:faces=faces[:,::-1]
    v[:,2]-=floor
    center=v.mean(axis=0)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata((v-center).tolist(),[],faces.tolist())
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    object_collection=regional(layer,region)
    hallux=filename.startswith(('hallux-variant/','regional-fit/special_digit_i_pes/'))
    if hallux:
        group=layer+' | Articulated hind dewclaw variant'
        object_collection=bpy.data.collections.get(group) or collection(group,object_collection)
        obj['variant']='Articulated first hind digit, literature reconstruction'
    object_collection.objects.link(obj)
    obj.location=center.tolist()
    dental=any(k in source_key for k in ('Incisors','Molars','Premolars','Canine_'))
    mat=ivory if layer=='Bones' else flesh[sum((ids[0] if ids else label).encode())%len(flesh)]
    if dental:mat=enamel
    if 'cartilage' in label.lower():mat=cartilage
    if 'tendon' in source_key:mat=tendon
    mesh.materials.append(mat)
    mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),dtype=bool))
    obj['atlas_ids']='|'.join(ids)
    if dental:obj['part_id']='canis.bone.'+dental_part(source_key)
    if filename.startswith('BONEMetatarsi_') and ids==['canis.bone.metatarsals']:
        obj['part_id']=ids[0]+'.part.metatarsals_2_to_5'
    if filename.startswith('BONEPhalanges_B_') and ids==['canis.bone.phalanges_pes']:
        obj['part_id']=ids[0]+'.part.pes_digits_2_to_5_phalanges'
    if hallux and ids==['canis.bone.phalanges_pes']:
        obj['part_id']=ids[0]+'.part.pes_digit_1_hallux'
    if ids:obj['atlas_id']=ids[0]
    obj['source_element']=filename
    if filename.endswith('os_penis.npz'):
        origin='Separate male reference, registered to pelvis; placement awaiting review'
        obj['source_credit']='Dog Baculum by SusanElaineJones, via Ketbome/Vet Atlas. CC BY 4.0.'
    if filename.startswith('poodle-ossicles.npz/'):
        origin=('Image-left ear assigned to anatomical right from stack orientation; local registration estimated'
            if side=='R' else 'AnatoRove reflection of the CT-derived right-side reconstruction')
        obj['source_credit']='Matthew J. Mason, University of Cambridge. Poodle.zip, doi:10.5281/zenodo.10410546. CC BY 4.0. Segmented and registered by AnatoRove.'
    obj['side']=side
    obj['region']=region
    obj['layer']=layer
    obj['review']='awaiting anatomical review' if ids else 'context only; no parent coverage'
    if filename.startswith('poodle-ossicles.npz/'):
        obj['review']='CT-derived candidate; inspect scan overlay, articular interfaces and cross-specimen placement'
    if filename.startswith('border-collie-skull.npz/'):
        origin='Independently segmented side in specimen 026_A_BORD' if side!='axial' else 'Midline cranial-base portion of specimen 026_A_BORD'
        obj['source_credit']='Csoka et al., ELTE canine skull CT database, 026_A_BORD. Figshare 26082811, CC0. Cropped and fitted by AnatoRove.'
        obj['review']='Partial CT-derived candidate; cross-specimen registration and limits await review'
    if filename.startswith('reconstruction/'):
        origin='Fitted to side-specific source landmarks; dimensions inferred'
        obj['review']='Original draft reconstruction; attachments and volume unverified'
        obj['source_credit']='AnatoRove reconstruction from same-pose bone geometry and cited references in CREDITS.md.'
        key=ids[0].split('.')[-1]
        parts=catalog[ids[0]]['specificParts']
        if key=='retractor_bulbi':
            obj['part_id']=parts[int('/ventro' in filename)]['partId']
        elif key in ('interossei_manus','intertransversarius','interspinalis','multifidus','ceratohyoideus','stylohyoideus','brachioradialis','piriformis','articularis_genus'):
            obj['part_id']=parts[0]['partId']
    if label.endswith('(partial)'):
        origin='Unaltered source triangles; candidate bone territory identified from local anatomy'
        obj['review']='Partial surface territory; bone margins and identity await review'
        if ids[0] in ('canis.bone.interparietal','canis.bone.lacrimal'):
            if ids[0].endswith('.interparietal'):
                obj['part_id']=ids[0]+'.part.external_sagittal_crest_caudal'
            obj['anatomy_reference']='Sisson, A Text-Book of Veterinary Anatomy, p.155 fig.123; Miller and Evans, Anatomy of the Dog, fig.2.38; Canine orbital CT, doi:10.3390/ani14020197.'
            obj['review_scope']=('Fused adult posterior sagittal crest surface only. Its embryonic margins and deep extent cannot be recovered from the standing mesh.'
                if ids[0].endswith('.interparietal') else 'Small rostromedial orbital rim territory. The fossa, lacrimal canal and sutures are unresolved. Verify border against labeled orbital CT.')
    if filename in EVIDENCE:
        evidence,limitation=EVIDENCE[filename]
        obj['review']='Original anatomical reconstruction, awaiting review'
        obj['review_scope']=limitation
        obj['anatomy_reference']=evidence
        key=ids[0].rsplit('.',1)[1]
        if key in ('genioglossus','styloglossus','lumbricales_manus','lumbricales_pes','helicis_tragicus_complex','special_digit_i_pes'):
            obj['part_id']=ids[0]+'.part.contractile_belly'
        if key=='propria_linguae' and 'superior longitudinal layer' in filename:
            obj['part_id']=ids[0]+'.part.longitudinalis_superficialis_profundus'
        if key=='semispinalis_capitis':
            obj['part_id']=ids[0]+'.part.'+('biventer_cervicis' if 'biventer' in filename else 'complexus')
        if key in ('vocalis','ventricularis') and 'canis.muscle.thyroarytenoideus' in ids:
            obj['part_id']='canis.muscle.thyroarytenoideus.part.'+('vocalis_caudal' if key=='vocalis' else 'ventricularis_rostral')
        obj['source_credit']='AnatoRove original fitted surface. Same-pose geometry by leo3Dmodels / DeepMind, Apache-2.0. See CREDITS.md.'
        origin='Contralateral reconstruction matches a reflected surface' if mirror else 'Reconstructed in the side-specific source frame; dimensions inferred'
        assert np.isfinite(v).all() and obj['atlas_id'] in catalog
    obj['side_evidence']=origin
    if mirror:obj['mirror_match']='|'.join(mirror)
    for idx in ids:by_id[idx].append(obj)
    refs[source_key].append(obj)
    rows.append(dict(object=obj.name,atlas_ids=obj['atlas_ids'],part_id=obj.get('part_id',''),side=side,region=region,layer=layer,
        source=filename,side_evidence=origin,mirror_match='|'.join(mirror),review=obj['review'],
        reference=obj.get('anatomy_reference',''),scope=obj.get('review_scope','')))

# Selection sets link the actual bone meshes. Hidden collection paths leave the
# independent bone layer visible. Joint metadata travels in node extras.
special={'temporomandibular':['Skull'],'atlanto_occipital':['Skull'],
         'sacroiliac':['Pelvis'],'pelvic_symphysis':['Pelvis']}
jointrows=[]
for idx,r in catalog.items():
    if '.joint.' not in idx:continue
    key=idx.split('.')[-1]
    members={obj for bid in r['articulatingBones'] for obj in by_id[bid]}
    members.update(obj for s in special.get(key,[]) for obj in refs[s] if not obj['atlas_ids'] or obj['atlas_ids']=='canis.bone.os_coxae')
    if key in ('hip','sacroiliac','pelvic_symphysis'):
        allowed={'hip':set(),'sacroiliac':{'canis.bone.ilium'},'pelvic_symphysis':{'canis.bone.pubis','canis.bone.ischium'}}[key]
        members={o for o in members if '|canis.bone.os_coxae' not in o['atlas_ids'] or o['atlas_id'] in allowed}
    if key=='skull_sutures_and_gomphosis':
        members.update(refs['Skull'])
        members.update(o for o in bpy.data.objects if o.get('part_id','').startswith(('canis.bone.mandible.part.','canis.bone.maxilla.part.','canis.bone.incisive.part.')))
    if key=='temporomandibular':
        members={o for o in members if o.get('atlas_id')!='canis.bone.temporal'}
    if key=='interphalangeal_manus':
        members={o for o in members if 'sesamoid' not in o.name.lower()}
    if key.startswith(('metacarpophalangeal','metatarsophalangeal')):
        members={o for o in members if not any(k in o['source_element'] for k in ('distalis','media','Phalanges_B_2','Phalanges_B_3','Digit I distal phalanx'))}
    region= {'atlanto_axial':'Neck and back','atlanto_occipital':'Neck and back','temporomandibular':'Head',
        'intervertebral':'Trunk','costovertebral':'Trunk','sternocostal':'Trunk','skull_sutures_and_gomphosis':'Head','sacroiliac':'Hindlimbs','pelvic_symphysis':'Hindlimbs','shoulder':'Forelimbs',
        'elbow':'Forelimbs','carpal':'Forepaws','stifle':'Hindlimbs','hip':'Hindlimbs','tibiofibular':'Hindlimbs',
        'tarsal':'Hindpaws'}.get(key,'Forepaws' if 'manus' in key or 'metacarpo' in key else 'Hindpaws')
    bilateral=key not in ('intervertebral','atlanto_axial','atlanto_occipital','pelvic_symphysis')
    for side in (('L','R') if bilateral else ('axial',)):
        selected=sorted([o for o in members if not bilateral or o['side'] in (side,'axial','bilateral')],key=lambda o:o.name)
        assert len(selected)>=2,(idx,side)
        name=r['name'].split(' (')[0].split(' &')[0]+' ['+side+']'
        c=collection(name,regional('Joints',region))
        c['atlas_id']=idx
        for obj in selected:
            c.objects.link(obj)
            joint_ids=set(obj.get('joint_ids','').split('|'))-{''}
            obj['joint_ids']='|'.join(sorted(joint_ids|{idx}))
        jointrows.append(dict(atlas_id=idx,set=c.name,side=side,region=region,members=json.dumps([o.name for o in selected],ensure_ascii=False)))
csv_out('joint-sets.csv',jointrows)
csv_out('objects.csv',rows)

view=bpy.context.view_layer
view.layer_collection.children['Joints'].hide_viewport=True
tops['Joints'].hide_render=True
bpy.context.view_layer.update()
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.region_3d.view_perspective='ORTHO'
        space.region_3d.view_rotation=Vector((-.06,-1,-.08)).to_track_quat('-Z','Y')
        space.region_3d.view_location=(-.12,0,.34)
        space.region_3d.view_distance=1.85
        space.shading.color_type='MATERIAL'
        space.clip_start=.001
        space.overlay.show_floor=False
        space.overlay.show_axis_x=False
        space.overlay.show_axis_y=False
        space.overlay.show_cursor=False
        space.overlay.show_relationship_lines=False
scene.world=bpy.data.worlds.new('Studio')
bpy.context.preferences.filepaths.save_version=0
if (ROOT/'CREDITS.md').exists():
    for path in [ROOT/'CREDITS.md',ROOT/'sources/dm-control-LICENSE.txt']:
        txt=bpy.data.texts.new(path.name)
        txt.write(path.read_text(encoding='utf8'))
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'Canine-Atlas.blend'),compress=True)
exec(compile((ROOT/'scripts/coverage.py').read_bytes(),'coverage.py','exec'))
from remaining_evidence import write_missing
write_missing()

