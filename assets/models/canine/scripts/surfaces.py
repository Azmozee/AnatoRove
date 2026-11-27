"""Read the pinned dog STLs in their shared, unposed anatomical coordinates."""
from pathlib import Path
import re
import numpy as np

ROMAN = dict(I=1, II=2, III=3, IV=4, V=5)
BONES = {
    'femoris':'femur', 'tibial_tarsal':'talus', 'calcaneal_tuber':'calcaneus',
    'carpal_accessory':'accessory_carpal','carpal_ulnar':'ulnar_carpal',
    'carpal':'intermedioradial_carpal','tarsus_central':'central_tarsal',
    'femoris_fabellae':'fabellae', 'pelvis':'os_coxae',
}
MUSCLES = {
    'abductor_cruris':'abductor_cruris_caudalis', 'abductor_pollicis_longus':'abductor_digiti_i_longus',
    'adductor_longus':'adductor','adductor_magnus':'adductor','capsularis':'articularis_coxae',
    'deltoideus_acromialis':'deltoideus','deltoideus_scapularis':'deltoideus',
    'dorsi_scaleni_dors':'scalenus','extensor_capri_ulnaris':'ulnaris_lateralis',
    'extensor_capri_radialis':'extensor_carpi_radialis','extensor_digitorum_lat':'extensor_digitorum_lateralis',
    'extensor_digitorum_lateralis':'extensor_digitorum_lateralis_pelvic','flexor_capri_radialis':'flexor_carpi_radialis',
    'gemellus':'gemelli','gluteus_profundus_minor':'gluteus_profundus','gluteus_superficialis_major':'gluteus_superficialis',
    'iliacus':'iliopsoas','psoas_major':'iliopsoas','intercostals_ext':'intercostales_externi',
    'intercostals_int':'intercostales_interni','latissimus_dors':'latissimus_dorsi','levator_labii_sup':'levator_labii_superioris',
    'obliquus_ext_abdominis':'obliquus_externus_abdominis','obliquus_int_abdominis':'obliquus_internus_abdominis',
    'obturatorius_ext':'obturatorius_externus','obturatorius_int':'obturatorius_internus',
    'pectorales_superficiales_1':'pectoralis_superficialis','pectorales_superficiales_2':'pectoralis_superficialis',
    'peroneus_brevis':'fibularis_brevis','peroneus_longus':'fibularis_longus','pterygoideus_lat':'pterygoideus_lateralis',
    'pterygoideus_med':'pterygoideus_medialis','rectus_capitis_ventr':'rectus_capitis_ventralis',
    'retractor_anguli_oculi':'retractor_anguli_oculi_lateralis','tensor_f.antebrachii':'tensor_fasciae_antebrachii',
    'tensor_f.latae':'tensor_fasciae_latae','thoracis_m.pectoralis_profundus':'pectoralis_profundus',
    'thoracis_serratus_ventr':'serratus_ventralis','transverses_thoracis':'transversus_thoracis',
    'tranversus_abdominis':'transversus_abdominis','biceps_femoris_tendon':'biceps_femoris',
    'rectus_femoris':'quadriceps_femoris','longissimus__lumborum':'longissimus_lumborum',
}
REGION = {'B1':'Trunk','B2':'Head','B3':'Head','B4':'Trunk','B5':'Forelimbs','B6':'Forepaws',
          'B7':'Hindlimbs','B8':'Hindpaws','M1':'Head','M2':'Head','M3':'Neck and back',
          'M4':'Trunk','M5':'Forelimbs','M6':'Forelimbs','M7':'Hindlimbs','M8':'Hindlimbs'}

def stl(raw):
    dtype = np.dtype([('normal','<f4',3),('points','<f4',(3,3)),('attr','<u2')])
    triangles = np.frombuffer(raw, offset=84, dtype=dtype)['points']
    assert len(triangles) == int.from_bytes(raw[80:84],'little')
    vertices, inv = np.unique(triangles.reshape(-1,3),axis=0,return_inverse=True)
    faces=inv.reshape(-1,3)
    if len(faces):
        _,first=np.unique(np.sort(faces,axis=1),axis=0,return_index=True)
        faces=faces[np.sort(first)]
    return vertices,faces

def bone(name, v):
    n = name.lower()
    side = 'L' if v[:,1].mean() > .002 else 'R' if v[:,1].mean() < -.002 else 'axial'
    key = re.sub(r'_[lr](?=_|\.|$)', '', n).strip('_')
    ref = ''
    if n in ('jaw','mergedskull','ribcage') or n.startswith('eye_'):
        return None
    if n == 'skull':
        return [], 'Cranium (fused surface)', 'Head','axial'
    dental = re.match(r'(incisors|canine|molars|premolars)_(bottom|top)',n)
    if dental:
        typ, jaw = dental.groups()
        digit = re.search(r'\d+',n)
        ordinal = digit.group() if digit else '1'
        if ordinal == '7': ordinal = '4 (inferred by position)'
        return [], f"{'Maxillary' if jaw=='top' else 'Mandibular'} {typ.rstrip('s')} {ordinal}", 'Head',side
    for prefix,group,region in [('Ca','caudal_vertebrae','Tail'),('C','cervical_vertebrae','Neck and back'),
                                ('T','thoracic_vertebrae','Trunk'),('L','lumbar_vertebrae','Neck and back')]:
        if re.fullmatch(prefix+r'_\d+',name):
            i=int(name.split('_')[-1])
            extra=['atlas' if i==1 else 'axis'] if prefix=='C' and i<=2 else []
            return extra+[group],f"{'Cd' if prefix=='Ca' else prefix}{i}",region,'axial'
    if n.startswith('lingual_bone'):
        i=int(n.split('_')[-1])
        # Candidate IDs follow the source's bilateral chain from the
        # basihyoid to the skull (cadaver comparison in CREDITS.md).
        identity={1:'basihyoid',2:'thyrohyoid',3:'thyrohyoid',4:'ceratohyoid',7:'ceratohyoid',
                  5:'epihyoid',8:'epihyoid',6:'stylohyoid',9:'stylohyoid'}.get(i)
        return ([identity] if identity else []), (identity.capitalize() if identity else f'Hyoid element {i}'), 'Head', side
    if n.startswith('rib_'): return ['ribs'],'Rib '+n.split('_')[-1], 'Trunk',side
    if n.startswith('sternum_'): return ['sternum'],'Sternebra '+n.split('_')[-1], 'Trunk','axial'
    if n=='xiphoid_cartilage': return ['sternum'],'Xiphoid cartilage','Trunk','axial'
    if n.startswith('phalanges_b'):
        rank=int(n.split('_')[-1])
        level='middle' if '_b_2_' in n else 'distal' if '_b_3_' in n else 'proximal'
        return ['phalanges_pes'],f'Hind digit {rank+1} {level} phalanx','Hindpaws',side
    if n.startswith('phalan') or n.startswith('carpal_sesamoid'):
        return ['phalanges_manus'],name.replace('Phalanxpmxinutlis','Proximal phalanx').replace('_',' '),'Forepaws',side
    if n.startswith('os_metacarpale'):
        # The source designates two elements V. The shorter, medial element
        # sits at the dewclaw, so do not assign an ordinal to that mesh.
        if re.fullmatch(r'os_metacarpale_v_[lr]',n):
            return [],'Medial dewclaw element (identity pending)','Forepaws',side
        return ['metacarpals'],'Metacarpal '+name.split('_')[2],'Forepaws',side
    if n.startswith('metatarsi'):
        return ['metatarsals'],'Metatarsal '+str(int(n.split('_')[-1])+1),'Hindpaws',side
    if n.startswith('femoris_fabellae'):
        return ['fabellae'],'Fabella '+n.split('_')[-1],'Hindlimbs',side
    for family,g,region in [('carpal','carpus','Forepaws'),('tarsus','tarsus','Hindpaws')]:
        if key.startswith(family):
            num=key.split('_')[-1].upper()
            if num in ROMAN:
                ref=('carpal' if family=='carpal' else 'tarsal')+'_'+str(ROMAN[num])
            else: ref=BONES[key]
            return [ref,g],ref.replace('_',' ').capitalize(),region,side
    ref=BONES.get(key,key)
    if ref in ('talus','calcaneus'):return [ref,'tarsus'],ref.capitalize(),'Hindpaws',side
    if ref in ('scapula','humerus','radius','ulna'): region='Forelimbs'
    elif ref in ('femur','fibula','tibia','patella','os_coxae'):region='Hindlimbs'
    elif ref in ('sacrum',):region='Trunk'
    else:region='Head'
    return [ref],ref.replace('_',' ').capitalize(),region,side

def muscle(name, v, catalog):
    key=re.sub(r'^(mm[._]|m[._])','',name,flags=re.I).lstrip('_')
    key=re.sub(r'([._][LR])(\d+)?(\(2\)|\.001)?$','',key)
    if key in ('Eye','Nose','Skutulum','abdominis_Aponeurosis','dorsi_Fascia_thoracolumbar_','Ligament'): return None
    ref=MUSCLES.get(key,key)
    if key.startswith(('triceps_brachii_','tricepsbrachii_')): ref='triceps_brachii'
    if key.startswith('vastus_'): ref='quadriceps_femoris'
    if key.startswith('flexor_digitorum_'): ref=key+('_forelimb' if v[:,0].mean()>0 else '_pelvic')
    # The cranial end of the misspelled source surface reaches the basihyoid.
    if key=='sternohyroideus':ref='sternohyoideus'
    item=catalog.get('canis.muscle.'+ref)
    if item: region=REGION[item['primaryPlateId'].split('-')[1].upper()]
    elif 'caudae' in key:region='Tail'
    else:region='Neck and back'
    bounds=v[:,1]
    if bounds.min() < -.012 and bounds.max() > .012 and abs(bounds.mean()) < .003:side='bilateral'
    elif bounds.mean()>.001:side='L'
    elif bounds.mean()<-.001:side='R'
    else:side='axial'
    label=ref.replace('_',' ').capitalize() if item else key.replace('_',' ').capitalize()
    portions={
        'deltoideus_acromialis':'acromial part','deltoideus_scapularis':'scapular part',
        'adductor_longus':'longus','adductor_magnus':'magnus','dorsi_scaleni_dors':'dorsal part',
        'iliacus':'iliacus','psoas_major':'psoas major','biceps_femoris_tendon':'tendon',
        'pectorales_superficiales_1':'source portion 1','pectorales_superficiales_2':'source portion 2',
        'thoracis_serratus_ventr':'thoracic part','rectus_femoris':'rectus femoris',
        'vastus_lat':'vastus lateralis','vastus_med':'vastus medialis','vastus_intermedius':'vastus intermedius',
        'vastus_lat_ander_fascia_lata':'vastus lateralis, subfascial portion',
        'triceps_brachii_long':'long head','triceps_brachii_medial':'medial head',
        'triceps_brachii_lateral':'lateral head','tricepsbrachii_lateral':'lateral head',
        'triceps_brachii_accessory':'accessory head',
    }
    if key in portions:label+=' - '+portions[key]
    return [ref] if item else [],label,region,side

