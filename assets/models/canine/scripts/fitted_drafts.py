"""Original review surfaces fitted to the paired source globe and identified bones."""
import numpy as np
from surfaces import stl

def unit(v):
    return v / np.linalg.norm(v)

def spindle(path, width, depth, across):
    """Loft elliptical sections along a centerline with a tapered attachment at each end."""
    pts=np.asarray(path)
    across=unit(np.array(across,dtype=float))
    phases=np.linspace(0,2*np.pi,16,endpoint=False)
    vertices=[pts[0]]
    for i in range(1,len(pts)-1):
        tangent=unit(pts[i+1]-pts[i-1])
        u=unit(across-tangent*np.dot(tangent,across))
        w=np.cross(tangent,u)
        profile=np.sin(np.pi*i/(len(pts)-1))**.65
        vertices.extend(pts[i]+profile*(width*np.cos(a)*u+depth*np.sin(a)*w) for a in phases)
    vertices.append(pts[-1])
    faces=[]
    last=len(vertices)-1
    for j in range(16):
        k=(j+1)%16
        faces.append((0,1+k,1+j))
        for start in range(1,last-16,16):
            faces.extend([(start+j,start+k,start+16+k),(start+j,start+16+k,start+16+j)])
        faces.append((last-16+j,last-16+k,last))
    return np.array(vertices),np.array(faces)

def fitted_drafts(source):
    def surface(file):
        return stl(source.read(file))[0]
    def result(key,detail,region,side,geometry):
        label=key.replace('_',' ').capitalize()+' '+detail+' (draft)'
        return ('reconstruction/'+key+'/'+detail+'/'+side,*geometry,label.strip(),region,side,'Muscles',['canis.muscle.'+key])
    for side,sign in [('L',1),('R',-1)]:
        def projected(v, direction):
            return v[np.argmax(v @ np.array(direction))]

        def bow(start, end, offset):
            t=np.linspace(0,1,13)[:,None]
            return (1-t)*start+t*end+np.sin(np.pi*t)*np.array(offset)

        def tongue_element(number):
            return surface(f'BONELingual_bone_{number}.stl')

        thyro,cerato,stylo=(tongue_element(n) for n in ((3,4,6) if side=='L' else (2,7,9)))
        # Retain the ipsilateral line of suspension and give the terminal
        # tendon space alongside the source hyoid chain.
        start=projected(stylo,[0,0,1])
        end=projected(tongue_element(1),[0,sign,0])
        yield result('stylohyoideus','','Head',side,
            spindle(bow(start,end,[0,sign*.003,0]),.0017,.0009,[1,0,0]))
        upper=thyro[thyro[:,2]>np.quantile(thyro[:,2],.68)]
        start=projected(upper,[1,0,0])
        end=projected(cerato,[0,0,1])
        yield result('ceratohyoideus','','Head',side,
            spindle(bow(start,end,[-.002,sign*.001,0]),.002,.0009,[1,0,0]))
        lumbar=[surface(f'BONEL_{i}.stl') for i in range(1,8)]
        # A representative lumbar multifidus series. Project onto the
        # ipsilateral dorsal articular region without using the TP tip.
        for i,caudal in enumerate(lumbar[2:]):
            lateral=sign*caudal[:,1]
            q=caudal[(lateral>.004)&(lateral<.012)]
            start=projected(q,[0,0,1])
            target=lumbar[i]
            upper=target[(target[:,2]>np.quantile(target[:,2],.90))&(sign*target[:,1]>0)]
            end=projected(upper,[-.5,sign*.6,1])
            yield result('multifidus',f'L{i+3} to L{i+1}','Neck and back',side,
                spindle(bow(start,end,[0,.0025*sign,.002]),.004,.002,[0,1,0]))
        rib=surface(f'extras/BONERib_{side}_13.stl')
        upper=rib[(rib[:,2]>np.quantile(rib[:,2],.53))&(rib[:,2]<np.quantile(rib[:,2],.78))]
        for i in range(3):
            start=projected(lumbar[i],[0,sign,0])
            end=projected(upper,[-1,sign*(.32*i),0])
            yield result('retractor_costae',f'L{i+1} slip','Trunk',side,
                spindle(bow(start,end,[0,.001*sign,.001]),.002,.001,[0,0,1]))
        for i,(cranial,caudal) in enumerate(zip(lumbar,lumbar[1:]),1):
            for key in ('interspinalis','intertransversarius'):
                if key=='interspinalis':
                    # Face the adjacent spinous process on each dorsal flank.
                    a=cranial[(cranial[:,2]>np.quantile(cranial[:,2],.91))&(sign*cranial[:,1]>0)]
                    b=caudal[(caudal[:,2]>np.quantile(caudal[:,2],.91))&(sign*caudal[:,1]>0)]
                    start=projected(a,[-1,sign*.4,0])
                    end=projected(b,[1,sign*.4,0])
                    across=[0,0,1]
                else:
                    start=projected(cranial,[0,sign,0])
                    end=projected(caudal,[0,sign,0])
                    across=[0,1,0]
                yield result(key,f'L{i} to L{i+1}','Neck and back',side,
                    spindle(bow(start,end,[0,sign*.001,0]),.0020,.0010,across))
        humerus=surface(f'BONEhumerus_{side}.stl')
        radius_bone=surface(f'BONERadius_{side}.stl')
        ecr_file='MUSCm_extensor_capri_radialis_L' if side=='L' else 'MUSCm.extensor_capri_radialis_R'
        ecr=surface('extras/'+ecr_file+'.stl')
        distal_humerus=humerus[humerus[:,2]<np.quantile(humerus[:,2],.26)]
        start=projected(distal_humerus,[0,sign,.2])
        distal_radius=radius_bone[radius_bone[:,2]<np.quantile(radius_bone[:,2],.2)]
        end=projected(distal_radius,[0,-sign,0])
        path=[start]
        for t in np.linspace(.06,.94,15):
            z=(1-t)*start[2]+t*end[2]
            slab=ecr[np.argsort(abs(ecr[:,2]-z))[:16]]
            border=projected(slab,[1,sign*(1-2*t),0]).copy()
            border[2]=z
            path.append(border)
        path.append(end)
        yield result('brachioradialis','variant','Forelimbs',side,spindle(path,.0018,.0007,[0,1,0]))
        femur=surface(f'BONEFemoris_{side}.stl')
        patella=surface(f'BONEPatella_{side}.stl')
        distal=femur[(femur[:,2]>patella[:,2].max()+.009)&(femur[:,2]<patella[:,2].max()+.022)]
        for name,direction in [('medial',-1),('lateral',1)]:
            start=projected(distal,[1,sign*direction*.45,0])
            end=projected(patella,[0,sign*direction*.5,1])
            yield result('articularis_genus',name+' slip','Hindlimbs',side,
                spindle(bow(start,end,[.001,0,0]),.0017,.0008,[0,1,0]))
        sacrum=surface('BONESacrum.stl')
        caudal=sacrum[sacrum[:,0]<np.quantile(sacrum[:,0],.18)]
        start=projected(caudal,[0,sign,0])
        proximal=femur[femur[:,2]>np.quantile(femur[:,2],.87)]
        end=projected(proximal,[0,sign,.35])
        yield result('piriformis','','Hindlimbs',side,
            spindle(bow(start,end,[-.004,.002*sign,.004]),.006,.003,[1,0,0]))
        globe=surface('BONEeye_'+side+'.stl')
        front=surface('extras/MUSCEye_'+side+'.stl')
        center=(globe.min(0)+globe.max(0))/2
        visual=unit(front.mean(0)-globe.mean(0))
        lateral=unit(np.cross([0,0,1],visual))*sign
        dorsal=unit(np.cross(visual,lateral))*sign
        radius=np.median(np.linalg.norm(globe-center,axis=1))
        muscles=[('rectus_dorsalis',dorsal,''),('rectus_ventralis',-dorsal,''),
                 ('rectus_lateralis',lateral,''),('rectus_medialis',-lateral,'')]
        muscles += [('retractor_bulbi',unit(d*dorsal+l*lateral),label) for d,l,label in
                    [(1,1,'dorsolateral'),(1,-1,'dorsomedial'),(-1,1,'ventrolateral'),(-1,-1,'ventromedial')]]
        for key,radial,label in muscles:
            inner=key=='retractor_bulbi'
            # Sample a posterior cone and then follow the globe towards the
            # scleral insertion. Dimensions are reconstruction estimates.
            axial=np.array([-2.10,-1.83,-1.57,-1.30,-1.07,-.88,-.68,-.45,-.22,0,.15])
            outward=np.array([.14,.27,.39,.51,.62,.71,.83,.94,1.02,1.05,1.02])
            if inner:
                axial=axial-.10
                outward=np.array([.10,.15,.21,.27,.34,.43,.56,.77,.93,1.00,1.00])
                axial=axial[:-3];outward=outward[:-3]
            path=center+radius*(axial[:,None]*visual+outward[:,None]*radial)
            yield result(key,label,'Head',side,spindle(path,radius*(.13 if inner else .18),radius*.06,np.cross(visual,radial)))
        for digit,tail in [('II',''),('III',''),('IV',''),('V','.001')]:
            v=surface(f'BONEOs_metacarpale_{digit}_{side}{tail}.stl')
            path=[]
            for z in np.linspace(np.quantile(v[:,2],.92),np.quantile(v[:,2],.07),13):
                local=v[np.argsort(abs(v[:,2]-z))[:14]]
                path.append([local[:,0].min()-.0014,local[:,1].mean(),z])
            yield result('interossei_manus',digit+' belly','Forepaws',side,spindle(path,.002,.00135,[0,1,0]))
        for i in range(1,13):
            v=surface(f'extras/BONET_{i}.stl')
            rib=surface(f'extras/BONERib_{side}_{i+1}.stl')
            base=v[np.argmax(sign*v[:,1])]
            band=rib[(rib[:,2]>np.quantile(rib[:,2],.60))&(rib[:,2]<np.quantile(rib[:,2],.82))]
            end=band[np.argmax(band[:,0])]
            path=np.linspace(base,end,13)
            yield result('levatores_costarum',f'T{i} to rib {i+1}','Trunk',side,spindle(path,.0022,.001,[1,0,0]))
