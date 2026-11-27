# AnatoRove canine anatomy master

Open **[Canine-Atlas.blend](Canine-Atlas.blend)** in Blender 5.3. The standing model contains 931 editable meshes. All 292 current atlas parent records have a full or partial draft representation. Anatomical review remains open.

The master has 892,665 triangles and occupies 14.94 MB. The overview keeps all 931 objects in 276,693 triangles and occupies 6,051,528 bytes. The [per-file verification report](exports/verification.csv) records the independent selection tests, material and ID checks, and measured round-trip bounds error.

## Inspect the model

- Drag with the middle mouse button to orbit. In the Outliner, click the eye next to **Muscles** to expose the skeleton. Expand **Bones** or **Muscles** to find regional subcollections. Left and right are the dog's own sides.
- Click a mesh and press **Numpad /** for Local View. Press it again to return. **Numpad .** frames the selection. Both commands are also in the View menu. Object Properties → Custom Properties shows atlas IDs, laterality, source element and review status.
- The standing donor has hind digits II–V. To view the added articulated hind-dewclaw variant, expand **Hindpaws** under Bones and Muscles. Toggle each **Articulated hind dewclaw variant** collection to show or hide its three bones and short flexor on each side. The variant is visible when the master first opens.
- Expand **Joints**. Its eye is off initially because its collections link to the same bones in the skeleton. Turn the eye on, right-click a joint's side-specific collection, choose **Select Objects**, then enter Local View. This isolates the actual articulating members. The joint layer has 36 sets for 20 IDs. The coverage table records which groups include only part of the full joint anatomy.
- Blender uses metres, with +X towards the muzzle, +Y towards the dog's left and +Z dorsal. The paw floor is Z=0. The represented surfaces span approximately 1.17 m rostral–caudal, 0.224 m left–right and 0.741 m vertically. The GLBs use glTF's Y-up convention and return to the master axes on Blender import. The stance and open jaw follow the shared source pose. The baculum is a separately registered male reference.

## Coverage by atlas record

| Category | Modeled and anatomically checked | Modeled, awaiting anatomical review | Missing | Catalog |
|---|---:|---:|---:|---:|
| Bones | 0 | 73 | 0 | 73 |
| Joints | 0 | 20 | 0 | 20 |
| Muscles | 0 | 199 | 0 | 199 |

A modeled row means that one or more selectable surfaces or an articulation set represents the record. A paired bone, a chain of vertebrae, and a muscle with multiple heads each count once under their parent ID. Some modeled rows have partial membership. Fine anatomy and attachment boundaries require review even where the parent is present.

Object-name lists in the coverage and joint-set tables are JSON arrays. An empty array indicates that the record has no mapped geometry.

- **[Coverage and representation limits](coverage.csv)** contains one row per ID, with its catalog name, laterality, regional plate or diagram, object names and representation limits. The [missing parent table](missing-structures.csv) has zero entries. The table below and each record's scope field describe incomplete components.
- **[Object mapping](objects.csv)** tracks selectable objects, parent and part IDs, side, source file, mirror evidence and region. **[Joint membership](joint-sets.csv)** expands each joint to its participating objects. In GLBs, `atlas_ids` and `joint_ids` use a vertical bar between IDs. Dental nodes have a separate `part_id`. A fused cranium, unresolved dewclaw elements and tail muscles without catalog parents are retained as context.
- **[Landmarks and subparts](landmarks.csv)** tracks 264 named bone parts, 40 joint parts and 674 muscle parts. Thirty-four part IDs have candidate mesh bindings, including the caudal sagittal crest, hindpaw rays, teeth and selected muscle bellies. A candidate can cover just one named component, as in the superficial longitudinal fibers of the tongue. All 978 parts await anatomical sign-off. **[Additional catalog feature descriptions](catalog-feature-notes.csv)** preserves 270 free-text landmark and ligament entries, including grouped descriptions without their own part IDs.
- **[Source credits](CREDITS.md)** records asset rights, attribution, modifications, a downloadable-source comparison and the account-gated original. Source surfaces are artist-authored except where individually documented. In particular, the measurement-based [Massey comparison](sources/registration.csv) applies only to the five sampled limb bones.
- **[Pose checks](pose-checks.csv)** records 74 side-specific surface proximity measurements across limb and cranial articulations, muscle attachment candidates, the auditory chain, popliteal sesamoid and articulated hind dewclaw. The largest measured separation was 3.585 mm at the femorotibial articulation. The MT I and proximal phalanx surfaces of the hind-dewclaw draft approach to 0.181 mm on both sides. Attachment footprints, cartilage and interpenetration require separate assessment.

## What is needed to finish

Twelve cranial IDs and three pelvic IDs have only selected patches of the fused source surface. Select a patch to see its extent. Complete margins, sutures, internal walls and articular surfaces need labeled volumetric data. The cranial areas are highlighted in the [skull territory preview](previews/skull-territories.png). The original source triangles remain in place.

The last four parent records have the following limits. Inspect the [crest, ear and dewclaw close-ups](previews/crest-ear-dewclaw.png) alongside their coverage rows.

| Atlas ID | Selectable representation | Evidence still needed |
|---|---|---|
| canis.bone.interparietal | Fused posterior sagittal crest surface in the adult | Age-identified developmental CT to distinguish the margins and deep process. |
| canis.bone.lacrimal | Bilateral rostromedial orbital rim patches | Labeled CT tracing the lacrimal sac fossa, canal and adjacent sutures. |
| canis.muscle.helicis_tragicus_complex | One conchal bridge envelope per ear | Registered dissection separating the named slips and deep cartilage attachments. |
| canis.muscle.special_digit_i_pes | Bilateral short flexor with its own MT I, proximal phalanx and distal phalanx in a separately grouped variant | Direct evidence of the cataloged abductor and adductor and their attachments. Muscle thickness and skeletal depth are estimated. |

The bilateral nasal conchae and two midline sphenoid samples come from an independently acquired border-collie skull. Compare the [nasal CT overlay](previews/nasal-ct.png) to the registered surfaces. Both nasal sides were segmented separately. The sampled scrolls omit attachments and uncertain margins. The clavicle and popliteal sesamoid depict ossified variants whose presence in the standing dog is unknown.

The tongue, laryngeal, pharyngeal, facial, axial and paw reconstructions have individual source and review notes in Object Properties and in the mapping. Several deliberately show only a component. The intrinsic tongue has a superficial longitudinal layer, the orbitalis a ventrolateral sector, and the cremaster a proximal portion. Measured cartilage proportions, anatomical sections and standing surface anchors constrain these reconstructions. Registered dissection or MRI is still needed for the individual muscle borders, attachments and tissue depths.

The auditory bones use Cambridge poodle CT data with original physical spacing. The image-left chain is assigned to anatomical right and reflected onto the other side. The malleoincudal interface is estimated from the scan. Only portions of the stapedial crura are represented. Compare the [labeled and unlabeled CT slices](previews/auditory-ct.png) when reviewing the chain.

Some joint sets are deliberately partial. The skull sutures and dental gomphoses group currently exposes the dental components and jaw context. The TMJ and atlanto-occipital sets use the fused cranium. The pelvic symphysis uses the apposed pelvic halves. Ligaments, capsules, discs and tissue interfaces have their own review entries.

Two findings are visible in the regional proof. The source's dorsal scalenus surface is a short, isolated piece near the cranial ribs. One of the source pieces labeled longissimus capitis extends over the back and ends short of the skull. Check their extent and continuity against cervical dissection before using those labels for teaching. The separate baculum is visible below the abdominal layer. The preputialis draft follows the ventral midline towards it. A complete preputial envelope and scrotal reference remain unavailable.

## Exports and previews

The overview and all eight regional GLBs live in **[exports](exports/)**. Each regional export uses the same world origin as the overview. Regional paw bones and teeth retain their master triangles. The ear and border-collie cranial CT meshes have sampled displacement budgets of 0.065 mm for overview and 0.030 mm for regional export. Native skull and pelvic surface patches retain their original triangles at both levels. The master retains the full prepared CT meshes.

**[Export verification](exports/verification.csv)** records bytes, triangles, mesh and total object counts, material counts, per-file hashes and re-import results. **[Per-mesh detail checks](exports/detail-check.csv)** lists master and export triangles and sampled LOD displacement. The error is based on up to 144 sampled source vertices per surface. It is a geometric check; named anatomical detail still requires inspection.

[Left lateral](previews/left-lateral.png) · [Front](previews/front.png) · [Dorsal](previews/dorsal.png) · [Skeleton only](previews/skeleton.png) · [Re-imported GLB proof sheet](previews/export-proof.png)

The proof sheet reads left to right. The first row shows the overview, head, and neck/back. The second shows the trunk, forelimb, and forepaw. The third shows the hindlimb, hindpaw, and tail. It isolates the skeleton for the head view and the left side for paired limb regions.

The [regional anatomy close-ups](previews/regional-anatomy.png) show the re-imported surfaces for the tongue and hyoid, larynx, and nasal and sphenoid CT fragments across the top. The second row shows the left auricular layers, intrinsic manus and intrinsic pes. The CT fragments appear separated because intermediate and surrounding tissues have been hidden.

## Repeat the asset build

From the project root, use the installed Blender executable in PowerShell. All inputs for the master are included in `sources`. Run `build.py` against a fresh scene. The export and measurement scripts open the saved master. The verifier re-imports each GLB into a fresh scene.

```powershell
$blender = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
$asset = 'assets/models/canine'
& $blender -b --factory-startup --python-exit-code 1 -P "$asset/scripts/build.py"
& $blender -b "$asset/Canine-Atlas.blend" --python-exit-code 1 -P "$asset/scripts/export.py"
& $blender -b --factory-startup --python-exit-code 1 -P "$asset/scripts/verify.py"
& $blender -b "$asset/Canine-Atlas.blend" --python-exit-code 1 -P "$asset/scripts/inspect_pose.py"
& $blender -b "$asset/Canine-Atlas.blend" --python-exit-code 1 -P "$asset/scripts/previews.py"
& $blender -b --factory-startup --python-exit-code 1 -P "$asset/scripts/export_proof.py"
```

To reproduce the cross-specimen fit separately, download the pinned Vet Atlas `public/models/dog/skeletal.glb` linked in CREDITS, place it at `sources/skeletal-inspection.tmp.glb` and run `scripts/register_scans.py` in background Blender. The main build uses the prepared baculum in `sources/registered-scans.zip`.

To repeat the ear segmentation, download [Poodle.zip from Cambridge's Zenodo deposit](https://zenodo.org/records/10410546/files/Poodle.zip?download=1) to `assets/models/canine/sources/Poodle.zip`. Run `python assets/models/canine/scripts/segment_ear.py assets/models/canine/sources/Poodle.zip` with NumPy, Pillow, SciPy and scikit-image. This regenerates the prepared `sources/poodle-ossicles.npz` and CT overlay. The regular Blender build reads the included prepared surfaces.

To repeat the nasal and sphenoid segmentations, run `python assets/models/canine/scripts/segment_skull.py` with the same scientific Python packages. The source NIfTI and prepared surfaces are included. The optional `scripts/fetch_skull.py` downloads only specimen 026_A_BORD from the Figshare archive with HTTP range requests and ZIP integrity checking. This asset workflow has no web-app dependencies.

