"""Write one acquisition or segmentation brief per missing atlas ID."""
import csv
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
guide='https://upload.wikimedia.org/wikipedia/commons/4/40/A_guide_to_the_dissection_of_the_dog_%28IA_cu31924021941830%29.pdf'
references={
    'M1':('Frontal, lateral and deep reflected views in the same head, with the ear cartilage and facial planes intact.',
          'https://vanat.ahc.umn.edu/carnLabs/Lab22/Lab22.html'),
    'M2':('Serial sections registered to the hyoid, laryngeal cartilages, palate and tongue. Trace individual layers and attachment footprints.',
          'https://pressbooks.umn.edu/dogcatanatomylabguide/chapter/oral-cavity/'),
    'M3':('Serial axial sections with numbered vertebrae, plus a dorsal or lateral dissection delineating successive slips.',
          'https://vanat.ahc.umn.edu/mriK9Atlas/'),
    'M4':('A side-labeled dissection retaining the body-wall layer and showing its full extent relative to the ribs and abdominal wall.',guide),
    'M6':('Palmar and dorsal canine manus dissections with digit numbers, the flexor tendons and the sesamoid insertions identified.',
          'https://vanat.ahc.umn.edu/carnLabs/Lab04/Lab04.html'),
    'M7':('Medial dissection of the dorsal abdominal wall plus serial axial views from the caudal ribs to the ilium. Separate the quadratus lumborum from the psoas and adjacent lumbar muscles.',guide),
    'M8':('Matched plantar and dorsal hindpaw views with numbered digits and serial sections through the tarsus and metatarsus.',guide),
}
skull='https://onlinelibrary.wiley.com/doi/full/10.1002/vms3.70663'
bone={
    'basisphenoid':('Trace the caudal sphenoid body and wings on sagittal and transverse CT, with spheno-occipital and presphenoid interfaces.',skull),
    'presphenoid':('Registered midline and transverse CT resolving its junction with the basisphenoid, orbital wings and optic canals.',skull),
    'lacrimal':('CT label or isolated bone resolving the lacrimal sac fossa and nasolacrimal canal against the adjacent maxilla and frontal.',skull),
    'pterygoid':('Resolve both thin pterygoid plates and hamuli relative to the palatine and basisphenoid in ventral and transverse views.',skull),
    'palatine':('Trace horizontal and perpendicular plates, palatine canals and the caudal border of the hard palate bilaterally.',skull),
    'interparietal':('A registered age-identified specimen showing the actual interparietal boundary before or during fusion. Check adult applicability.',guide),
    'dorsal_nasal_concha':('Thin-section nasal CT separating the dorsal lamella from the ethmoid on both sides, rostral through caudal.',skull),
    'ventral_nasal_concha':('Thin-section nasal CT with both ventral scrolls continuous to their attachments in the maxilla.',skull),
    'clavicle':('A dog with confirmed bilateral clavicular remnants, localized with radiography or dissection inside the brachiocephalicus.',guide),
    'popliteal_sesamoid':('Document the ossified sesamoid in the tendon of popliteus, separately from the lateral fabella, in two planes.',guide),
}
def write_missing():
    catalog={}
    for p in (ROOT.parents[2]/'content/structures').glob('*.json'):
        for record in json.loads(p.read_text(encoding='utf8')).get('structures',[]):
            catalog[record['id']]=record
    with (ROOT/'coverage.csv').open(encoding='utf-8-sig') as f:
        gaps=[r for r in csv.DictReader(f) if r['status']=='missing']
    with (ROOT/'missing-structures.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['atlas_id','name','category','sides','plate','required_evidence','catalog_origin','catalog_insertion','regional_reference'])
        for gap in gaps:
            idx=gap['atlas_id']
            r=catalog[idx]
            plate=gap['plate_or_diagram'].split('|')[0]
            need,ref=bone[idx.rsplit('.',1)[-1]] if gap['category']=='bone' else references[plate]
            if idx.endswith('.special_digit_i_pes'):
                need='A dog with an articulated first hind digit. Document each named abductor, short flexor and adductor and their insertions with side-labeled plantar and medial dissection or registered MRI. The standing source lacks the digit.'
            if idx.endswith('.helicis_tragicus_complex'):
                need='Same-ear microdissection or labeled MRI in two planes identifying helix, tragus and antitragus and distinguishing the helicis, helicis minor and tragicus slips. The external skin lacks these attachment boundaries.'
                ref='https://catalogimages.wiley.com/images/db/pdf/9781405193269.excerpt.pdf'
            if 'obliquus_' in idx or 'palpebrae' in idx or idx.endswith('.orbitalis'):
                need='Orbital MRI or dissection resolving each path around the globe, the trochlea or eyelid interface, and its insertion.'
                ref='https://doi.org/10.1186/s12917-021-03108-0'
            if 'preputial' in idx or 'cremaster' in idx:
                need='Registered male specimen with the prepuce and inguinal structures intact. Trace the individual paired fiber paths.'
            writer.writerow([idx,r['name'],gap['category'],gap['atlas_laterality'],gap['plate_or_diagram'],need,
                             r.get('origin',''),r.get('insertion',''),ref])

if __name__=='__main__':
    write_missing()
