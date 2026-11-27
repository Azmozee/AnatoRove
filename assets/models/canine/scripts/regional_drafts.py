"""Original review geometry, constructed in the standing dog's source coordinates.

Control stations and cross-sectional radii are in mm. Side-specific source meshes
are folded into a left-handed-side view for authoring and unfolded on output.
"""
import struct
import io
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
from surfaces import stl

ROOT=Path(__file__).resolve().parents[1]
EVIDENCE={}
REFERENCES={
    'ear':'https://repositorio.ufra.edu.br/jspui/bitstream/123456789/621/1/ATLAS%20DOS%20M%C3%9ASCULOS%20DO%20C%C3%83O.o.pdf',
    'tongue':'https://doi.org/10.1002/(SICI)1097-0185(19991201)256:4<412::AID-AR8>3.0.CO;2-5',
    'larynx':'https://www.scielo.cl/pdf/amv/v42n1/art13.pdf',
    'orbit':'https://doi.org/10.1186/s12917-021-03108-0',
    'paw':'https://upload.wikimedia.org/wikipedia/commons/4/40/A_guide_to_the_dissection_of_the_dog_%28IA_cu31924021941830%29.pdf',
    'axial':'https://spine.osu.edu/sites/default/files/uploads/Publications/2016/researchinveterinaryscience_109_2016_94-100.pdf',
    'inguinal':'https://elsevier-elibrary.com/contents/fullcontent/58799/epubcontent_v2/OEBPS/xhtml/B9781437702460000022.htm',
    'intrinsic_ear':'Miller, Christensen and Evans, Anatomy of the Dog, 1964, p. 142, figs. 3-1 to 3-4. https://catalogimages.wiley.com/images/db/pdf/9781405193269.excerpt.pdf',
    'hallux':'Miller, Christensen and Evans, Anatomy of the Dog, 1964, p. 263. Articulated hindpaw comparison: https://agmv.ro/wp-content/uploads/2021/03/33_38_Covasa_6.pdf',
}

def loft(stations, width, depth, across):
    """Closed loft with a smoothly transported section and variable belly profile."""
    p=np.asarray(stations,dtype=float)
    assert len(p)>=2 and np.min(np.linalg.norm(np.diff(p,axis=0),axis=1))>.01,stations
    extended=np.vstack((p[0],p,p[-1]))
    centers=[]
    for a,b,c,d in zip(extended,extended[1:],extended[2:],extended[3:]):
        for t in np.linspace(0,1,6,endpoint=False):
            centers.append(.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    centers=np.vstack((centers,p[-1]))
    length=np.r_[0,np.cumsum(np.linalg.norm(np.diff(centers,axis=0),axis=1))]
    phase=length/length[-1]
    angles=np.linspace(0,2*np.pi,16,endpoint=False)
    v=[centers[0]]
    previous=None
    across=np.asarray(across,dtype=float)
    for j in range(1,len(centers)-1):
        tangent=centers[j+1]-centers[j-1]
        tangent/=np.linalg.norm(tangent)
        u=across-tangent*np.dot(across,tangent)
        if np.linalg.norm(u)<.10:
            guide=previous if previous is not None else np.eye(3)[np.argmin(abs(tangent))]
            u=guide-tangent*np.dot(tangent,guide)
        u/=np.linalg.norm(u)
        if previous is not None and np.dot(u,previous)<0:u=-u
        previous=u
        w=np.cross(tangent,u)
        t=phase[j]
        profile=np.sin(np.pi*t)**.55
        def radius(r):
            q=np.atleast_1d(r)
            return np.interp(t,np.linspace(0,1,len(q)),q)*profile
        v.extend(centers[j]+np.outer(radius(width)*np.cos(angles),u)+np.outer(radius(depth)*np.sin(angles),w))
    v.append(centers[-1])
    faces=[]
    for k in range(16):
        h=(k+1)%16
        faces.append((0,1+h,1+k))
        for start in range(1,len(v)-17,16):
            faces.extend(((start+k,start+h,start+16+h),(start+k,start+16+h,start+16+k)))
        faces.append((len(v)-17+k,len(v)-17+h,len(v)-1))
    return np.asarray(v)*.001,np.asarray(faces)

class Reference:
    def __init__(self,source,side):
        self.source=source
        self.side=side
        self.sign=1 if side=='L' else -1
        raw=(ROOT/'sources/dog_skin.skn').read_bytes()
        count=struct.unpack_from('<i',raw)[0]
        self.skin=np.unique(np.frombuffer(raw,'<f4',3*count,16).reshape(-1,3),axis=0)*[1000,self.sign*1000,1000]
        nv,nt,nf,_=struct.unpack_from('<4i',raw)
        vertices=np.frombuffer(raw,'<f4',3*nv,16).reshape(-1,3)*[1000,self.sign*1000,1000]
        faces=np.frombuffer(raw,'<i4',3*nf,16+12*nv+8*nt).reshape(-1,3)
        self.skin_tri=vertices[faces]

    @lru_cache(maxsize=None)
    def mesh(self,name):
        v=stl(self.source.read(name.replace('@',self.side)+'.stl'))[0]
        return v*np.array([1000,self.sign*1000,1000])

    def near(self,name,point):
        cloud=self.skin if name=='skin' else self.mesh(name)
        return cloud[np.argmin(np.sum((cloud-point)**2,axis=1))]

    def make(self,key,portion,region,path,width,depth,across,reference,limit,also=()):
        vertices,faces=loft(path,width,depth,across)
        vertices[:,1]*=self.sign
        if self.sign<0:faces=faces[:,::-1]
        source=f'regional-fit/{key}/{portion}/{self.side}'
        EVIDENCE[source]=(REFERENCES[reference],limit)
        label=key.replace('_',' ').capitalize()+(' '+portion if portion else '')+' (draft)'
        return (source,vertices,faces,label,region,self.side,'Muscles',['canis.muscle.'+x for x in (key,*also)])

def oral(r):
    """Tongue dorsum follows the open-mouth skin at measured sagittal stations."""
    xy=[(330,651),(350,644),(370,628),(390,619),(410,613),(422,609)]
    roof={x:r.near('skin',[x,1,z]) for x,z in xy}
    base=r.near('BONELingual_bone_1',[310,8,632])
    stylo=r.near('BONELingual_bone_'+('6' if r.side=='L' else '9'),[290,24,681])
    sym=r.near('extras/BONEMandible',[396,2,600])
    def dorsum(x,lateral,under):
        p=roof[x].copy()
        p[1]=lateral
        p[2]-=under
        return p
    def make(key,part,points,width,depth,axis):
        return r.make(key,part,'Head',points,width,depth,axis,'tongue',
            'Dissection-informed lingual portion fitted beneath the native tongue surface. Fascicle thickness, floor and interdigitation require section review.')
    for x,level in [(330,'caudal'),(350,'middle'),(390,'rostral')]:
        yield make('genioglossus',level+' fan',[sym+(0,1,0),(sym+dorsum(x,3,5))/2+[0,0,-2],dorsum(x,3,4)],(1,3,4),1.6,[0,1,0])
    yield make('hyoglossus','', [base,dorsum(330,10,8),dorsum(350,11,7),dorsum(370,11,6)],(2,5,2),1.9,[0,0,1])
    yield make('styloglossus','long portion',[stylo,[310,18,651],dorsum(330,14,7),dorsum(370,13,6),dorsum(410,5,3)],(2,3.8,1.2),1.6,[0,0,1])
    yield make('propria_linguae','superior longitudinal layer',[dorsum(x,5,1.5) for x,z in xy],(4,7,3),1.,[0,1,0])
    # The short occipital-to-hyoid strap is outside the tongue body.
    yield r.make('occipitohyoideus','','Head',[r.near('extras/BONESkull',[282,22,681]),[285,24,682],stylo],2.2,1.3,[1,0,0],
                 'tongue','Candidate from the paracondylar region to proximal stylohyoid; both borders need dissection review.')

def face_and_ear(r):
    """Use the original pinna, interscutularis, temporalis and lip surfaces."""
    def skin(p,inset):
        point=r.near('skin',p).copy()
        return point+inset
    scut=r.near('extras/MUSCm.interscutularis',[292,32,735])
    crest=r.near('extras/BONESkull',[289,2,739])
    ear=skin([292,52,738],[0,-1,-1])
    tragus=skin([307,52,721],[-1,-1,0])
    nuchal=skin([256,3,708],[0,0,-2])
    forehead=skin([350,9,730],[0,0,-1.3])
    lip=r.near('extras/MUSCm.orbicularis_oris_@',[377,32,646])
    eyelid=skin([366,22,718],[0,-.6,-.6])
    def ear_band(key,path,w,h,axis,part=''):
        return r.make(key,part,'Head',path,w,h,axis,'ear',
            'Standing skin and interscutularis constrain ear position. Conchal and scutiform insertion areas, layer boundaries and thickness are estimated.')
    # The aggregate spans the basal fold across the entrance to the concha.
    # The front view resolves the shallow basal fold, but not its fine slips.
    conchal_fold=[skin(p,[-1.2,-.45,.45]) for p in
        ([305,57,719],[303,61,714],[302,65,711],[302,69,712])]
    yield r.make('helicis_tragicus_complex','conchal bridge','Head',conchal_fold,
        (1.25,2.15,1.1),.75,[0,0,1],'intrinsic_ear',
        'One envelope per ear spans the projected basal conchal fold. The deep cartilage attachments, individual helicis, helicis minor and tragicus, and correspondence between nomenclatures require dissection.')
    for key,path,w,h,axis in [
        ('cervicoauricularis_superficialis',[nuchal,[269,24,728],ear+[0,5,3]],7,1.4,[1,0,0]),
        ('cervicoauricularis_medius',[nuchal+[1,1,-4],[271,26,721],ear+[-3,7,-7]],4.8,1.4,[1,0,0]),
        ('cervicoauricularis_profundus',[crest+[0,2,-4],[281,23,725],ear+[-2,-2,-8]],4.3,1.7,[1,0,0]),
        ('cervicoscutularis',[nuchal+[0,1,-1],[271,17,729],scut+[-4,-2,0]],5.2,1.2,[1,0,0]),
        ('parietoauricularis',[crest,[292,20,738],ear+[1,2,2]],4.2,1.2,[1,0,0]),
        ('parietoscutularis',[crest+[6,0,0],[294,16,738],scut],3.1,.9,[1,0,0]),
        ('scutuloauricularis_profundus',[scut+[4,0,-2],scut+[0,7,-1],ear+[-2,-2,-3]],3.8,1.2,[1,0,0]),
        ('scutuloauricularis_superficialis',[scut+[2,1,.5],scut+[4,8,1],ear+[3,-1,1]],4.3,1.0,[1,0,0]),
        ('zygomaticoauricularis',[scut+[12,2,-1],[307,37,731],tragus],3.6,1.1,[1,0,0]),
        ('frontoscutularis',[scut+[5,-1,1],[319,17,740],forehead,eyelid],(4,3,1.2),.8,[0,1,0]),
        ('frontalis',[scut+[3,-5,2],[319,9,741],forehead+[0,-4,1],eyelid+[-1,-2,2]],(5,5,3),.8,[0,1,0]),
        ('occipitalis',[crest+[-5,0,-2],[294,7,741],[315,6,740],forehead+[-18,-2,3]],4.8,1.0,[0,1,0]),
        ('styloauricularis',[r.near('extras/BONEMandible',[302,34,668]),[298,41,688],tragus+[0,0,3]],2.,1.,[1,0,0]),
        ('parotidoauricularis',[skin([263,12,598],[0,-1,1]),skin([274,37,636],[0,-1,0]),skin([288,47,672],[0,-1,0]),tragus],(3,5,2),1.2,[1,0,0]),
    ]:
        yield ear_band(key,path,w,h,axis)
    for key,path,w,h,axis,part in [
        ('levator_anguli_oculi_medialis',[forehead,forehead+[7,3,-2],eyelid],3.1,.9,[1,0,0],''),
        ('levator_nasolabialis',[forehead+[7,-2,-4],skin([381,17,695],[0,-1,0]),r.near('extras/MUSCm.caninus_@',[412,20,664]),r.near('extras/MUSCm.orbicularis_oris_@',[426,20,656])],(4,5,2.5),1.,[0,0,1],''),
        ('mentalis',[r.near('extras/BONEMandible',[411,9,599]),[414,11,599],skin([420,10,593],[0,-.7,.7])],2.5,1.4,[0,1,0],''),
        ('incisivus_superioris_et_inferioris',[r.near('extras/BONESkull',[437,8,661]),[438,15,659],r.near('extras/MUSCm.orbicularis_oris_@',[434,16,654])],2.,1.,[0,0,1],'upper'),
        ('incisivus_superioris_et_inferioris',[r.near('extras/BONEMandible',[416,6,600]),[416,12,602],skin([412,17,603],[0,-1,0])],1.9,1.,[0,0,1],'lower'),
    ]:
        yield r.make(key,part,'Head',path,w,h,axis,'ear','Original facial draft, fitted to skin and adjacent muscle or alveolar bone. Resolve fascial insertions and breadth on dissection.')

def orbital(r):
    globe=r.mesh('BONEeye_@');cornea=r.mesh('extras/MUSCEye_@')
    center=(globe.max(0)+globe.min(0))/2
    visual=cornea.mean(0)-globe.mean(0);visual/=np.linalg.norm(visual)
    lateral=np.cross([0,0,1],visual);lateral/=np.linalg.norm(lateral)
    dorsal=np.cross(visual,lateral)
    rad=np.median(np.linalg.norm(globe-center,axis=1))
    def eye(stations):
        return [center+rad*(a*visual+b*lateral+c*dorsal) for a,b,c in stations]
    for key,path,w,h,axis in [
        ('obliquus_dorsalis',[(-2.05,-.22,.06),(-1.28,-.67,.46),(-.35,-.82,.73),(.12,-.68,.88),(.08,-.27,1.05),(-.03,.30,1.01),(-.16,.70,.74)],(2.,1.7,.65),.65,visual),
        ('obliquus_ventralis',[(.28,-1.15,-.65),(.14,-.81,-.75),(.03,-.32,-1.01),(-.13,.23,-1.04),(-.22,.69,-.80),(-.23,1.01,-.21)],(1.4,2.,1.1),.82,visual),
        ('levator_palpebrae_superioris',[(-2.08,-.05,.20),(-1.24,-.08,.78),(-.40,-.08,1.12),(.23,-.04,1.13),(.70,.01,.83)],(1.0,2.1,2.8),.65,lateral)
    ]:
        yield r.make(key,'','Head',eye(path),w,h,axis,'orbit','Arc fitted to source globe and corneal direction. Trochlear, optic-canal and eyelid attachments remain approximate.')

def throat(r):
    """Local airway frame based on the hyoid chain and measured canine larynx.

    Dzierzecka & Charuta, dog 13: thyroid width 33.34, height 34.65,
    cricoid lamina length 21.63 and inlet width 15.06 mm. Cartilages and
    muscle borders are inferred in this pose from the published sections.
    """
    cranial=np.array([.68,0,.7332])
    dorsal=np.array([-.7332,0,.68])
    transverse=np.array([0.,1.,0.])
    thyro=r.mesh('BONELingual_bone_'+('3' if r.side=='L' else '2'))
    base=thyro[thyro[:,2].argmax()].copy()
    base[1]=0
    base-=8*cranial+12*dorsal
    def local(a,b,c):return base+a*cranial+b*transverse+c*dorsal
    vocal_process=local(2,5.8,8)
    muscular_process=local(-3,10,11)
    cricoid_side=local(-15,13,-2)
    thyroid_floor=local(7,1,-13)
    thyroid_side=local(1,16,0)
    cerato=r.mesh('BONELingual_bone_'+('4' if r.side=='L' else '7'))
    stylo=r.mesh('BONELingual_bone_'+('6' if r.side=='L' else '9'))
    epiglottis=local(24,1,8)
    palate_rostral=r.near('extras/BONESkull',[363,7,662])
    palate_caudal=epiglottis+[-3,1,7]
    bulla=r.near('extras/BONESkull',[298,18,681])
    hamulus=r.near('extras/BONESkull',[325,11,669])
    pharynx_roof=local(8,1,25)
    def group(key,path,w,h,axis,part='',also=()):
        return r.make(key,part,'Head',path,w,h,axis,'larynx',
          'Section-informed reconstruction in a hyoid-registered laryngeal frame. Cartilage processes, raphe, soft palate and boundaries are inferred. Confirm on registered MRI.',also)
    for key,path,w,h,axis in [
        ('cricoarytenoideus_dorsalis',[local(-22,3,11),local(-15,7,13),local(-9,10,13),muscular_process],(4.7,4.2,1.6),1.8,transverse),
        ('cricoarytenoideus_lateralis',[cricoid_side,local(-10,12,2),muscular_process+[1,0,-1]],(2.8,3,1.2),1.4,cranial),
        ('arytenoideus_transversus',[muscular_process+[0,0,1],local(-4,7,15),local(-3,.3,16)],2.1,1.1,cranial),
        ('cricothyroideus',[local(-18,6,-10),local(-14,12,-8),local(-7,15,-4),thyroid_side],(3,4,3),1.5,cranial),
        ('thyrohyoideus',[thyroid_side,local(8,16,4),thyro[thyro[:,2].argmax()]],(3.4,3.4,2),1.6,cranial),
        ('hyoepiglotticus',[cerato[np.argmin(cerato[:,1])],epiglottis+[4,3,-3],epiglottis],1.6,1.,transverse),
        ('cricopharyngeus',[local(-19,13,1),local(-20,16,10),local(-22,11,20),local(-22,.3,22)],3,1.3,cranial),
        ('thyropharyngeus',[local(0,15,-6),local(-1,19,5),local(-5,17,16),local(-7,9,22),local(-8,.3,24)],(5.7,6.3,4),1.5,cranial),
        ('hyopharyngeus',[thyro[thyro[:,2].argmax()],local(12,18,12),local(11,13,22),pharynx_roof],(4.5,5.6,3.5),1.4,cranial),
        ('palatinus',[palate_rostral,[340,4,658],[319,4,656],palate_caudal],(2,3.3,2),1.1,transverse),
        ('palatopharyngeus',[palate_caudal+[4,7,0],local(15,15,18),local(5,16,21),local(-4,2,25)],2.8,1.3,cranial),
        ('pterygopharyngeus',[hamulus,[316,13,663],local(16,15,21),pharynx_roof+[3,0,3]],3.,1.4,cranial),
        ('stylopharyngeus',[stylo[stylo[:,2].argmax()],[288,20,673],local(10,15,23)],2.5,1.3,[1,0,0]),
        ('levator_veli_palatini',[bulla,[306,14,674],[313,9,663],palate_caudal+[4,5,0]],2.4,1.2,transverse),
        ('tensor_veli_palatini',[bulla+[2,1,1],[314,16,674],hamulus,[327,3,665]],(2,2.3,.8),1.,transverse),
    ]:
        yield group(key,path,w,h,axis)
    yield group('vocalis',[thyroid_floor,local(4,3,-5),local(2,5,1),vocal_process],2.4,1.3,cranial,also=('thyroarytenoideus',))
    yield group('ventricularis',[local(14,5,-1),local(11,7,4),local(8,9,10),muscular_process+[1,0,1]],2.6,1.3,cranial,also=('thyroarytenoideus',))

def paws(r):
    def band(key,where,path,width,depth,part=''):
        reg='Hindpaws' if where=='pes' else 'Forepaws'
        return r.make(key,part,reg,path,width,depth,[0,1,0],'paw',
          'Original belly or tendon portion fitted to named digit, source tendons and local bones. Retinacular origins, small sesamoid slips and tendon blending remain approximate.')
    metacarpals={d:r.mesh('BONEOs_metacarpale_'+d+'_@'+('.001' if d=='V' else '')) for d in ['I','II','III','IV','V']}
    def base(v):return v[v[:,2].argmax()]
    def sole(v,z):
        sample=v[np.argsort(abs(v[:,2]-z))[:12]]
        return sample[sample[:,0].argmin()]
    accessory=r.mesh('BONECarpal_accessory_@')
    accessory_tip=accessory[accessory[:,2].argmin()]
    origin=base(metacarpals['IV'])
    fore_flex='extras/MUSCm.flexor_digitorum_profundus_@'
    hind_flex=fore_flex+'(2)'
    def fore_phalanx(d):
        if d=='I':
            # Short medial element in the source is a candidate, not an
            # independently identified proximal phalanx of the dewclaw.
            return base(r.mesh('BONEOs_metacarpale_V_@'))
        names=[n[:-4] for n in r.source.namelist() if 'Phalanxpmxinutlis_digiti_'+d+'_'+r.side in n and n.endswith('.stl')]
        return base(r.mesh(names[0]))
    for key,d,source,start_off,via,dist in [
        ('abductor_digiti_v_manus','V',accessory_tip,[0,0,0],[-2,4,0],[0,3,0]),
        ('flexor_digiti_v_manus','V',accessory_tip,[4,0,-4],[-3,1,0],[-1,1,0]),
        ('adductor_digiti_v_manus','V',origin,[-3,0,0],[-4,-2,0],[0,-2,0]),
        ('adductor_digiti_ii_manus','II',origin,[-3,-3,0],[-3,2,0],[0,2,0]),
        ('adductor_digiti_i_manus','I',base(metacarpals['II']),[-3,0,0],[-1,1,0],[0,1,0]),
        ('abductor_digiti_i_brevis_manus','I',base(metacarpals['I']),[-4,-2,2],[-3,-2,0],[0,-2,0]),
        ('flexor_digiti_i_brevis_manus','I',base(metacarpals['I']),[-5,1,2],[-3,0,0],[-2,0,0]),
    ]:
        mid=sole(metacarpals[d],np.median(metacarpals[d][:,2]))
        yield band(key,'manus',[source+start_off,mid+via,fore_phalanx(d)+dist],(1.1,2,1.1),1.0)
    for kind,flex in [('manus',fore_flex),('pes',hind_flex)]:
        for j,d in enumerate(('III','IV','V'),1):
            end=fore_phalanx(d) if kind=='manus' else base(r.mesh(f'BONEPhalanges_B_@_{j+1}'))
            middle=sole(metacarpals[d],51) if kind=='manus' else sole(r.mesh(f'BONEMetatarsi_@_{j+1}'),65)
            start=r.near(flex,middle+[-2,-3,8])
            yield band('lumbricales_'+kind,kind,[start,middle+[-2,-3,-2],end+[-1,-2,0]],1.4,.8,d)
        for j,d in enumerate(('III','IV'),2):
            q=metacarpals[d] if kind=='manus' else r.mesh(f'BONEMetatarsi_@_{j}')
            mid=sole(q,np.median(q[:,2]))
            end=sole(q,np.quantile(q[:,2],.10))
            # Digital tendons of both source limbs are individually identifiable
            # at these x/z levels although they share a single source STL.
            start=r.near(flex,base(q)+[-8,0,20])
            yield band('interflexorius_manus' if kind=='manus' else 'interflexorii_pes',kind,
                       [start,r.near(flex,base(q)),r.near(flex,mid),r.near(flex,end)],1.2,.65,d+' slip')
    calc=r.mesh('BONECalcaneal_tuber_@'); tip=base(calc)
    mt5=r.mesh('BONEMetatarsi_@_4')
    yield band('abductor_digiti_v_pes','pes',[tip+[0,2,-2],sole(calc,157)+[-1,3,0],base(mt5)+[0,2,0]],2.5,1.4)
    yield band('quadratus_plantae','pes',[sole(calc,152)+[0,3,0],sole(calc,139)+[0,3,0],
            r.near(hind_flex,base(mt5)+[-5,-4,-2])],2.7,1.2)
    ext='extras/MUSCm.extensor_digitorum_longus_@'
    for j,d in enumerate(('II','III','IV'),1):
        mt=r.mesh(f'BONEMetatarsi_@_{j}')
        top=base(mt)
        mid=mt[np.argmax(mt[:,0]-.12*abs(mt[:,2]-70))]
        end=base(r.mesh(f'BONEPhalanges_B_@_{j}'))
        yield band('extensor_digitorum_brevis','pes',[r.near('BONECalcaneal_tuber_@',[-537,76,139]),top+[3,0,0],mid+[1,0,0],r.near(ext,end)],(1.4,2.,.7),1.0,d+' ray')
    fib=r.mesh('BONEFibula_@')
    start=fib[np.argmax(fib[:,0]-.5*abs(fib[:,2]-260))]
    m2=r.mesh('BONEMetatarsi_@_1')
    yield band('extensor_digiti_i_longus','pes',[start,r.near(ext,[-472,83,202]),r.near(ext,base(m2)+[5,0,15]),
              r.near(ext,base(m2)),r.near(ext,base(r.mesh('BONEPhalanges_B_@_1')))],(1.8,1.8,.65),1.0,'digit II candidate')

def axial(r):
    c=[None]+[r.mesh(f'BONEC_{i}') for i in range(1,8)]
    t=[None]+[r.mesh(f'extras/BONET_{i}') for i in range(1,14)]
    l=[None]+[r.mesh(f'BONEL_{i}') for i in range(1,8)]
    ribs=[None]+[r.mesh(f'extras/BONERib_@_{i}') for i in range(1,14)]
    def transverse(v):return v[np.argmax(v[:,1])]
    def spinous(v):
        q=v[v[:,1]>0]
        return q[np.argmax(q[:,2])]+[0,1,0]
    def ventral(v):
        q=v[(v[:,1]>1)&(v[:,1]<6)]
        return q[np.argmin(q[:,2])]
    def angle(i):
        rib=ribs[i]; top=rib[:,2].max()
        q=rib[(rib[:,2]<top-11)&(rib[:,2]>top-21)]
        return transverse(q)
    def bundle(key,part,path,w,h):
        return r.make(key,part,'Neck and back',path,w,h,[0,1,0],'axial',
         'Representative slips fitted to source vertebrae, ribs or ilium. Tendinous inscriptions, series completeness and depth relative to adjacent epaxial muscles require review.')
    for i in range(3,9):
        for jump,label in [(1,'short'),(2,'long')]:
            start=transverse(t[i]); end=spinous(t[i-jump])
            yield bundle('rotatores',f'T{i} {label}',[start,(start+end)/2+[0,1,1],end],2.,1.2)
    for i in range(3,8):
        start=transverse(c[i]);end=ventral(c[i-2])
        yield bundle('longus_colli',f'C{i} to C{i-2}',[start,(start+end)/2+[0,0,-4],end],3.7,2.)
    yield bundle('longus_colli','thoracic portion',[ventral(t[i])+[0,0,-2] for i in (5,3,1)]+[transverse(c[6])],4.2,2.3)
    yield bundle('longissimus_atlantis','',[transverse(c[7]),transverse(c[5])+[0,4,2],transverse(c[3])+[0,4,2],transverse(c[1])],5.,3.)
    crest=r.near('extras/BONESkull',[278,10,729])
    for key,start,mid in [('biventer',transverse(t[3]),[spinous(c[7])+[0,6,1],spinous(c[4])+[0,6,2]]),
                          ('complexus',transverse(c[6]),[transverse(c[4])+[0,0,8],transverse(c[2])+[0,0,9]])]:
        yield bundle('semispinalis_capitis',key,[start,*mid,crest+[0,0,1 if key=='biventer' else -3]],(4.,6.,4.),3.)
    for i in (1,3,5):
        start=spinous(t[i+1]);end=spinous(c[2+i//2])
        yield bundle('spinalis_et_semispinalis_thoracis_et_cervicis',f'cervical slip {i}',
            [start,spinous(c[7])+[0,2+i,2],end],3.,2.)
    ilium=r.near('BONEPelvis',[-238,34,493])
    for i in (10,12,13):
        yield bundle('iliocostalis_lumborum',f'rib {i}',[ilium,transverse(l[5])+[0,2,5],transverse(l[2])+[0,3,7],angle(i)],(3.5,5.,2.3),2.9)
    for i in (5,7,9,11,12):
        start=angle(i);end=angle(i-3)
        yield bundle('iliocostalis_thoracis',f'rib {i} to {i-3}',[start,angle(i-1)+[0,2,1],angle(i-2)+[0,1,1],end],3.5,2.)
    sacrum=r.near('BONESacrum',[-246,20,491])
    yield bundle('quadratus_lumborum','lumbar portion',[sacrum,*[transverse(l[i])+[0,-3,-4] for i in (6,4,2)],angle(13)+[0,-3,-2]],(3.6,6.,4.),2.8)
    for i in (9,10,11):
        start=angle(i)+[0,-4,-3];end=angle(i+2)+[0,-5,-8]
        yield r.make('subcostalis',f'ribs {i} to {i+2}','Trunk',[start,angle(i+1)+[0,-5,-6],end],3.2,1.,[0,0,1],'paw',
           'Three draft slips on the inner caudal thoracic wall. Rib attachment ranges and continuity require dissection.')

def superficial(r):
    # Intersect the native skin in lateral projection, then place the sheet
    # just deep to that surface. The skin itself is absent from the exports.
    def sheet(key,region,stations):
        tri=r.skin_tri
        stations=np.asarray(stations)
        tri=tri[(tri[:,:,0].max(1)>=stations[0,0]-2)&(tri[:,:,0].min(1)<=stations[-1,0]+2)&
                (tri[:,:,2].max(1)>=stations[:,1].min()-2)&(tri[:,:,2].min(1)<=stations[:,2].max()+2)]
        a,b,c=tri[:,0],tri[:,1],tri[:,2]
        e=b-a;f=c-a
        den=e[:,0]*f[:,2]-e[:,2]*f[:,0]
        den[np.abs(den)<1e-6]=np.nan
        nx,ny=40,13
        top=[]
        for x in np.linspace(stations[0,0],stations[-1,0],nx):
            bottom,upper=[np.interp(x,stations[:,0],stations[:,k]) for k in (1,2)]
            for z in np.linspace(bottom,upper,ny):
                u=((x-a[:,0])*f[:,2]-(z-a[:,2])*f[:,0])/den
                v=(e[:,0]*(z-a[:,2])-e[:,2]*(x-a[:,0]))/den
                hits=(u>=-.0001)&(v>=-.0001)&(u+v<=1.0001)
                if not hits.any():raise ValueError((key,'outside skin projection',x,z))
                y=(a[:,1]+u*e[:,1]+v*f[:,1])[hits].max()
                top.append([x,y-1.0,z])
        top=np.array(top); n=len(top)
        vertices=np.vstack((top,top-[0,.75,0]))
        faces=[]
        for i in range(nx-1):
            for j in range(ny-1):
                k=i*ny+j
                for u,v,w in [(k,k+1,k+ny+1),(k,k+ny+1,k+ny)]:
                    faces.extend(((u,v,w),(n+u,n+w,n+v)))
        rim=[*range(ny),*[i*ny+ny-1 for i in range(1,nx)],*range(n-2,n-ny-1,-1),*[i*ny for i in range(nx-2,0,-1)]]
        for a,b in zip(rim,rim[1:]+rim[:1]):
            faces.extend(((a,a+n,b+n),(a,b+n,b)))
        vertices[:,1]*=r.sign
        faces=np.array(faces)
        source=f'regional-fit/{key}/subdermal/{r.side}'
        EVIDENCE[source]=(REFERENCES['ear'] if region=='Head' else REFERENCES['paw'],
          'Thin subdermal sheet conforms to the same-pose skin. Anterior and posterior limits, subdivisions and fascial attachments require dissection.')
        return (source,vertices*.001,faces if r.sign>0 else faces[:,::-1],key.replace('_',' ').capitalize()+' (sheet draft)',region,r.side,'Muscles',['canis.muscle.'+key])
    yield sheet('cutaneous_trunci','Trunk',[(-269,416,423),(-219,391,465),(-131,363,487),(-41,329,490),(51,319,468),(103,347,439),(133,391,398)])
    yield sheet('platysma','Head',[(221,584,587),(242,586,621),(264,605,650),(283,619,661),(314,628,659),(349,629,651),(371,637,642)])

def regional_drafts(source):
    for side in ('L','R'):
        ref=Reference(source,side)
        for group in (oral,face_and_ear,orbital,throat,paws,axial,superficial,additional,hallux_variant):
            yield from group(ref)
        ref.mesh.cache_clear()

def hallux_variant(r):
    """Articulated first hind digit, a second phenotype registered to tarsal I."""
    tarsal=r.mesh('BONETarsus_@_I')
    mt2=r.mesh('BONEMetatarsi_@_1')
    span=np.ptp(mt2[:,2])
    base=r.near('BONETarsus_@_I',[-548,60,109])
    # Fig. 11 shows an articulated MT I about one third of a main metatarsal,
    # with two phalanges. The oblique view constrains the projected lengths.
    # Medial depth, rotation and thickness are fitted to the standing tarsus.
    mt_head=base+span*np.array([-.054,-.094,-.30])
    p1_tip=mt_head+span*np.array([.009,-.048,-.137])
    p3_tip=p1_tip+span*np.array([.085,-.014,-.083])
    def frame(axis):
        axis=axis/np.linalg.norm(axis)
        lateral=np.array([0.,1.,0.])-axis[1]*axis
        lateral/=np.linalg.norm(lateral)
        return np.array([axis,lateral,np.cross(axis,lateral)])
    for part,donor,axis,start,end,radius_scale,parent in [
        ('Metatarsal I','BONEMetatarsi_@_1',[0,0,-1],base,mt_head,.52,'metatarsals'),
        ('Digit I proximal phalanx','BONEPhalanges_B_@_1',[1,0,0],mt_head+[0,0,-.55],p1_tip,.53,'phalanges_pes'),
        ('Digit I distal phalanx','BONEPhalanges_B_3_@_1',[1,0,0],p1_tip+[.2,0,-.35],p3_tip,.64,'phalanges_pes')]:
        filename=donor.replace('@',r.side)+'.stl'
        vertices,faces=stl(r.source.read(filename))
        v=vertices*[1000,1000*r.sign,1000]
        along=v@axis
        proximal=v[along<=np.quantile(along,.045)].mean(0)
        distal=v[along>=np.quantile(along,.955)].mean(0)
        coords=(v-proximal)@frame(distal-proximal).T
        coords*=np.array([np.linalg.norm(end-start)/np.linalg.norm(distal-proximal),radius_scale,radius_scale])
        fitted=(start+coords@frame(end-start))*[.001,.001*r.sign,.001]
        source=f'hallux-variant/{part}/{filename}'
        EVIDENCE[source]=(REFERENCES['hallux'],'Articulated hind digit I variant. Proportions estimated from published canine radiographs. Adapted digit II donor: '+filename+'. Articular contours and depth require variant-specific CT.')
        yield source,fitted,faces,part+' (hind dewclaw variant)','Hindpaws',r.side,'Bones',['canis.bone.'+parent]
    start=tarsal[np.argmin(tarsal[:,0]+.45*tarsal[:,1])].copy()
    result=r.make('special_digit_i_pes','short flexor variant','Hindpaws',
        [start,base+[-2.8,-1,-2],(base+mt_head)/2+[-2.6,-.8,0],mt_head+[-2.2,0,-1.6],p1_tip+[-.8,.2,.6]],
        (1.3,2.,.55),1.0,[0,1,0],'hallux','Only flexor digiti I brevis (flexor hallucis brevis) in an articulated hind-dewclaw variant. Width and depth are inferred. The cataloged abductor and adductor lack confirmed attachments and are unmodeled.')
    yield result

def additional(r):
    def skin(p):
        v=r.near('skin',p)
        return v+[0,-.8,.5]
    for x in [283,293]:
        points=[skin([x+3,1,583]),skin([x,18,598]),skin([x,32,618]),skin([x-3,40,635])]
        yield r.make('sphincter_colli_superficialis',f'cervical slip {x-282}','Head',
            points,3.2,.6,[1,0,0],'ear','Two representative superficial transverse slips around the ventrolateral throat. Full sheet and variable margins unresolved.')
    yield r.make('sphincter_colli_profundus','intermediate portion','Head',
        [skin([295,50,716])+[0,-2,0],skin([304,47,688])+[0,-2,0],skin([322,37,656])+[0,-2,0],skin([345,29,634])+[0,-2,0]],
        (4,7,3),1.,[1,0,0],'ear','Intermediate portion deep to platysma, fitted from the ear base across the cheek. Palpebral and other expansions unresolved.')
    # Reconstruct a short ventrolateral periorbital sector. A row of
    # linked rings follows the source globe at different angular stations.
    globe=r.mesh('BONEeye_@');center=(globe.min(0)+globe.max(0))/2
    visual=r.mesh('extras/MUSCEye_@').mean(0)-globe.mean(0);visual/=np.linalg.norm(visual)
    lateral=np.cross([0,0,1],visual);lateral/=np.linalg.norm(lateral)
    dorsal=np.cross(visual,lateral)
    radius=np.median(np.linalg.norm(globe-center,axis=1))
    radial=lambda a: np.cos(a)*lateral-np.sin(a)*dorsal
    lengths=np.linspace(0,1,14); angles=np.linspace(.12,1.30,19)
    v=[center+radius*((-1.8+1.93*t)*visual+(.30+.88*np.sin(1.57*t)+thick)*radial(a))
       for thick in (0,.037) for t in lengths for a in angles]
    faces=[]
    n=len(lengths)*len(angles)
    m=len(angles)
    for i in range(len(lengths)-1):
        for j in range(m-1):
            p=i*m+j
            for a,b,c in [(p,p+1,p+m),(p+1,p+m+1,p+m)]:
                faces.extend([(a,b,c),(a+n,c+n,b+n)])
    rim=[*range(m),*[i*m+m-1 for i in range(1,len(lengths))],*range(n-2,n-m-1,-1),*[i*m for i in range(len(lengths)-2,0,-1)]]
    for a,b in zip(rim,rim[1:]+rim[:1]):faces.extend([(a,a+n,b+n),(a,b+n,b)])
    spec='regional-fit/orbitalis/lateral sector/'+r.side
    EVIDENCE[spec]=(REFERENCES['orbit'],'Ventrolateral periorbital sector only. Smooth-muscle extent, tarsal extensions and third-eyelid insertion require histology.')
    faces=np.asarray(faces);v=np.asarray(v)*[.001,.001*r.sign,.001]
    fv=v[faces]-v.mean(0)
    if np.einsum('ij,ij->i',fv[:,0],np.cross(fv[:,1],fv[:,2])).sum()<0:faces=faces[:,::-1]
    yield spec,v,faces,'Orbitalis sector (draft)','Head',r.side,'Muscles',['canis.muscle.orbitalis']
    with zipfile.ZipFile(ROOT/'sources/registered-scans.zip') as z:
        penis=np.load(io.BytesIO(z.read('os_penis.npz')))['v']*1000
    cranial=penis[penis[:,0].argmax()].copy();cranial[1]=4
    start=r.near('BONEXiphoid_cartilage',[-32,3,319])
    yield r.make('preputialis_cranialis','male variant','Trunk',[start+[0,1,-3],.55*start+.45*cranial+[0,2,-4],
        cranial+[5,1,-1],cranial+[1,2,-1]],(2.2,3.2,1.5),1.,[0,1,0],'inguinal',
        'Male-variant draft from xiphoid fascia toward the registered baculum. Preputial orifice and terminal loop lack an independent soft-tissue fit.')
    origin=r.near('extras/MUSCm.obliquus_int_abdominis_@',[-238,23,368])
    yield r.make('cremaster','proximal male variant','Trunk',[origin,origin+[-4,-3,-2],origin+[-10,-5,-5]],
        2.,1.,[0,1,0],'inguinal','Proximal male-variant portion at the caudal internal oblique. Distal course on the vaginal tunic is absent; scrotal registration is required.')
    for key,reg,center,dx,w,h,across,ref in [
        ('clavicle','Forelimbs',r.near('extras/MUSCm.brachiocephalicus',[212,35,425]),[1.8,2.4,1.2],1.5,.75,[0,0,1],'https://pubmed.ncbi.nlm.nih.gov/3400932/'),
        ('popliteal_sesamoid','Hindlimbs',r.near('extras/MUSCm.popliteus_@',[-371,92,295]),[1.2,1.1,1.6],1.9,1.4,[0,1,0],'https://doi.org/10.1111/j.1439-0264.1989.tb00581.x')]:
        delta=np.array(dx)
        vertices,faces=loft([center-delta,center+[.2,0,.22],center+delta],w,h,across)
        vertices[:,1]*=r.sign
        source=f'regional-fit/{key}/ossified variant/{r.side}'
        EVIDENCE[source]=(ref,'Ossified-variant reconstruction placed at the source muscle or tendon. Size, shape and presence in this specimen await direct CT.')
        yield source,vertices,faces if r.sign>0 else faces[:,::-1],key.replace('_',' ').capitalize()+' (variant draft)',reg,r.side,'Bones',['canis.bone.'+key]
