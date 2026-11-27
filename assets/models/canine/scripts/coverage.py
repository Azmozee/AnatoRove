"""Generate coverage from the saved geometry bindings and actual plate IDs."""
part_objects=collections.defaultdict(list)
for row in rows:
    if row['part_id']:part_objects[row['part_id']].append(row['object'])
parts=[]
coverage=[]
notes={
    'os_coxae':'The paired source halves each comprise the residual hip bone plus three selectable surface territories. Acetabular and transition faces remain together.',
    'metatarsals':'Native metatarsals II–V per side plus a separately grouped, reconstructed MT I in the articulated dewclaw variant.',
    'phalanges_pes':'Three native phalanges on digits II–V per side. The dewclaw variant adds a proximal and distal phalanx. Digital sesamoids remain unresolved.',
    'phalanges_manus':'Named digital elements plus a carpal sesamoid. Digital sesamoids and identity of medial dewclaw element unresolved.',
    'metacarpals':'Five metacarpals per side. The long lateral source V.001 is assigned V; short medial source V is retained without an ID.',
    'os_penis':'Separate male reference. CC BY 4.0 baculum aligned to pelvic reference and midline. Scale and position are inferred from a second model; confirm against male pelvic CT.',
    'carpus':'Seven member meshes per side; intermedioradial identity inferred from position and remaining named bones.',
    'tarsus':'Seven member meshes per side. Calcaneus uses the source calcaneal-tuber mesh.',
    'thoracic_vertebrae':'Thirteen separately numbered source vertebrae.',
    'caudal_vertebrae':'Twenty-one individually selectable caudal vertebrae in the reference pose.',
    'cervical_vertebrae':'Seven separate vertebrae. C1 and C2 also carry the individual atlas and axis IDs.',
    'skull_sutures_and_gomphosis':'Dental articulations only. Skull sutures and periodontal ligaments unresolved.',
    'sacroiliac':'Sacrum, candidate iliac wing and the residual pelvic surface containing the sacral articular area. Articular margins unresolved.',
    'temporomandibular':'Mandible and residual skull surface containing the mandibular fossa. The separately assigned temporal bulla lies outside the articular surface.',
    'atlanto_occipital':'C1, a candidate occipital condylar surface and adjoining residual skull. Exact articular limits unresolved.',
    'pelvic_symphysis':'The pelvic halves share the native midline seam. Cranial pubic symphyseal faces are selectable. The caudal symphyseal subdivision and cartilage remain unresolved.',
    'costal_cartilage':'Distal disconnected island of each of 26 source rib meshes. Tissue boundary inferred from topology and dorsoventral order.',
    'ceratohyoid':'Paired ascending arms adjacent to the transverse basihyoid. Identity inferred from assembly.',
    'thyrohyoid':'Paired caudally directed arms adjacent to the basihyoid. Identity inferred from assembly.',
    'scalenus':'Dorsal source component only. Medius remains unresolved.',
    'serratus_ventralis':'Thoracic portion labeled by source. Cervical portion unresolved.',
    'flexor_digitorum_superficialis_forelimb':'Right forelimb surface reflected from the left. The source right file is in the hindlimb.',
    'pectoralis_superficialis':'Two source portions; side-specific selection follows existing median edges where separable.',
    'sternohyoideus':'Candidate identification from manubrial region to basihyoid; source name sternohyroideus. Compare the laryngeal attachment against sternothyroideus.',
    'stylohyoid':'Elements 6 and 9 at the cranial suspension, identified by chain order against a canine cadaver reference. Verify the proximal cartilage boundary and short source proportions.',
    'epihyoid':'Elements 5 and 8, interposed between ceratohyoid and terminal stylohyoid. Source files are numbered; identity inferred from chain topology.',
}
for key,territory in {
    'incisive':'upper incisor alveolar region','maxilla':'buccal premolar alveolar region',
    'nasal':'dorsal nasal plate','frontal':'dorsal orbital roof','parietal':'dorsolateral calvarium',
    'zygomatic':'rostral zygomatic arch','temporal':'tympanic bulla','occipital':'occipital condylar region',
    'palatine':'caudal horizontal palatine plate','pterygoid':'short medial lamina territory',
    'ilium':'cranial iliac wing','ischium':'caudal ischial table','pubis':'cranial pubic symphysis'
}.items():
    notes[key]=f'Partial candidate only: {territory}. Unchanged source triangles bounded inside the proposed territory. Complete boundaries and internal surfaces require labeled CT.'
orbital='Original bilateral draft around the paired source globes. The orbital apex, tendon width, scleral insertion and muscle thickness require labeled orbital MRI.'
for key in ('rectus_dorsalis','rectus_ventralis','rectus_lateralis','rectus_medialis'):
    notes[key]=orbital
notes.update({
    'dorsal_nasal_concha':'Partial thin scrolls from left and right CT regions of a border collie. Limits omit dense nasal wall, septum and uncertain sections. Check label and fitted scale against midsagittal and transverse anatomy.',
    'ventral_nasal_concha':'Partial bilateral scroll branches in the premolar region of a border collie. CT clearance mask excludes dense maxilla and incompletely resolves thin lamellae. Full attachments and caudal limits unresolved.',
    'basisphenoid':'A short central intracranial cortical patch from the CT sphenoid-body region. Wings, canals and sutures remain unresolved.',
    'presphenoid':'A short central intracranial cortical patch rostral to the basisphenoid sample. Verify its bounds and optic-canal relation. Wings, canals and sutures unresolved.',
    'malleus':'CT-derived poodle ear. Denser head and manubrium retained; faint tips and articular saddle require contour review. Original right-side assignment, reflected left. Whole chain registered as one unit.',
    'incus':'CT-derived poodle ear. Incudomalleolar interface separated using intensity watershed; caudal process cropped near temporal wall. Right-side assignment, reflected left; anatomical registration estimated.',
    'stapes':'Partial CT-derived crura only. Faint footplate adjacent to the otic capsule and the lenticular contact require manual boundary delineation. Right-side assignment, reflected left.',
    'retractor_bulbi':orbital+' Four individually selectable fascicles per eye.',
    'interossei_manus':'Four reconstructed palmar bellies per side, on metacarpals II–V. Sesamoid insertions, distal tendon divisions and extensor branches unresolved.',
    'levatores_costarum':'Twelve draft bilateral slips spanning T1–T12 to ribs 2–13. Compare origin and insertion footprints and section thickness with dissection.',
    'interspinalis':'Six draft lumbar interspinous intervals per side. Thoracic and cervical portions unresolved.',
    'intertransversarius':'Six draft intertransverse intervals per side in the lumbar series. Cervical layers and thoracic portion unresolved.',
    'multifidus':'Five reconstructed two-level lumbar slips per side. Mammillary origin estimated; cervical, thoracic and lumbosacral series unresolved.',
    'retractor_costae':'Three reconstructed slips from L1–L3 to rib 13 per side. Compare fascial origin, fourth lumbar contribution and fan margins against dissection.',
    'ceratohyoideus':'Draft from candidate thyrohyoid to ceratohyoid on each side. Confirm aponeurosis, epihyoid contribution and muscle thickness.',
    'stylohyoideus':'Draft from proximal stylohyoid to ipsilateral basihyoid tip. Proximal cartilage, terminal tendon and neighboring layers require review.',
    'brachioradialis':'Slender bilateral variant reconstructed along the extensor carpi radialis. Presence in this specimen, depth and radius insertion are unverified.',
    'articularis_genus':'Two candidate distal femur-to-patellar slips per side. Suprapatellar pouch attachment and division from vastus intermedius require dissection.',
    'piriformis':'Bilateral candidate sacral-to-trochanteric bellies. Verify relation to deep caudal middle gluteal, first caudal contribution and sacrotuberous attachment.',
})
def missing_need(r):
    typ=r['id'].split('.')[1]
    k=r['id'].split('.')[-1]
    label=r['name']
    if k in notes:return notes[k]
    if k in ('malleus','incus','stapes'): return f'Bilateral temporal-bone micro-CT with an isolated {label} label.'
    if k in ('ilium','pubis','ischium'):return f'Pelvic CT with the {label} boundary delineated on both sides within the os coxae.'
    if typ=='bone':return f'Registered canine CT or multi-view specimen with a separately identified {label} in {r.get("bodyRegion","this region")}.'
    return f'Labeled canine dissection in at least two planes or MRI segmentation covering {label}, its attachments and its relation to adjacent layers in {r.get("bodyRegion","this region")}.'

for idx,r in sorted(catalog.items()):
    typ=idx.split('.')[1]; key=idx.split('.')[-1]
    matches=by_id.get(idx,[])
    jsets=[s for s in jointrows if s['atlas_id']==idx]
    names=[o.name for o in matches]+[s['set'] for s in jsets]
    side=sorted({o['side'] for o in matches}|{s['side'] for s in jsets})
    status='modeled; awaiting anatomical review' if names else 'missing'
    detail=notes.get(key,'')
    if matches and any(o.get('review_scope') for o in matches):
        scopes=sorted({o['review_scope'] for o in matches if o.get('review_scope')})
        detail=' '.join(([detail] if detail and key in ('metatarsals','phalanges_pes') else [])+scopes)
        if key=='thyroarytenoideus':detail+=' Shared parent of the vocalis and ventricularis portions.'
    if not names:detail=missing_need(r)
    elif not detail and typ=='joint': detail='Selection sets contain articulating bones. Joint surfaces, discs, ligaments and capsules require separate review.'
    elif not detail: detail='Selectable source surface(s); identity, shape, extent and anatomical placement await review.'
    coverage.append(dict(atlas_id=idx,name=r['name'],category=typ,status=status,atlas_laterality=r.get('laterality','see articulation'),represented_sides='|'.join(side),
        atlas_region=r.get('bodyRegion',''),plate_or_diagram='|'.join(plates[idx]),representation=json.dumps(names,ensure_ascii=False),scope_or_needed_evidence=detail))
    for part in r['specificParts']:
        part_id=part['partId']
        bindings=part_objects.get(part_id,[])
        parts.append(dict(parent_id=idx,part_id=part_id,name=part['name'],kind=part.get('structureType',''),
            plate=part['plateId'],objects='|'.join(bindings),status='mapped; awaiting anatomical review' if bindings else 'unverified',
            evidence_needed='Compare identity, topology, side and shape against canine reference in two planes.' if bindings else 'Locate and delineate this part in registered 3D; compare with the named atlas plate.'))
assert len({p['part_id'] for p in parts})==len(parts)
assert set(part_objects)<={p['part_id'] for p in parts}
csv_out('coverage.csv',coverage)
csv_out('landmarks.csv',parts)
# Some free-text landmark lists describe several features in one entry and
# have no persistent part ID. Preserve the original entry separately.
free=[dict(parent_id=r['id'],field=k,entry=i+1,description=x if isinstance(x,str) else json.dumps(x,ensure_ascii=False),
    status='unverified') for r in catalog.values() for k in ('keyLandmarks','keyLigamentsAndFeatures')
    for i,x in enumerate(r.get(k,[]))]
if free:csv_out('catalog-feature-notes.csv',free)
totals={k:dict(checked=0,awaiting_review=sum(x['category']==k and x['status']!='missing' for x in coverage),
    missing=sum(x['category']==k and x['status']=='missing' for x in coverage)) for k in ('bone','joint','muscle')}
print('PARENT COVERAGE',totals,flush=True)
(ROOT/'coverage-summary.json').write_text(json.dumps(dict(parents=totals,parts=len(parts),parts_with_mesh_candidates=len(part_objects),
    checked_parts=0,meshes=len(rows),joint_sets=len(jointrows)),indent=2),encoding='utf8')

