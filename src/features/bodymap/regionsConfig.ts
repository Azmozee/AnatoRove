import type { AnatomyStructure } from "@/domain/anatomy/types";

export type BodyMapLayer = "bones" | "joints" | "muscles";

export interface BodyMapRegion {
  id: string;
  number: number;
  layer: BodyMapLayer;
  title: string;
  subtitle: string;
  description: string;
  zoom: number;
  x: number;
  y: number;
  labelSide: "left" | "right";
  featured?: boolean;
  featuredStructureId: string;
  primaryDiagramId: string;
  /** When true, zooming into this region displays its dedicated high-detail regional plate with all verified pins */
  usePrimaryDiagramWhenZoomed?: boolean;
  extraDiagramIds?: string[];
  /** Explicit structure IDs pinned first when zoomed into this region */
  highlightedStructureIds: string[];
  /** Matcher for all structures (including small/deep bones & muscles) belonging to this region */
  matchesStructure: (s: AnatomyStructure) => boolean;
}

export const BODY_MAP_LAYERS: Record<
  BodyMapLayer,
  {
    id: BodyMapLayer;
    tabLabel: string;
    sidebarKicker: string;
    sidebarTitle: string;
    overviewPill: string;
    stageHint: string;
    rightTitle: string;
    rightDescription: string;
    plateDiagramId: string;
    openPlateLabel: string;
    primaryFeaturedRegionId: string;
    primaryFeaturedCta: string;
  }
> = {
  bones: {
    id: "bones",
    tabLabel: "Bones",
    sidebarKicker: "BODY REGIONS · CLICK TO ZOOM",
    sidebarTitle: "Canine Body Map",
    overviewPill: "Whole dog overview (1.0×)",
    stageHint: "Body map · Click any region to zoom",
    rightTitle: "Interactive Body Map",
    rightDescription:
      "Click any of the 8 anatomical regions on the dog skeleton or in the left sidebar to zoom directly into that exact location and inspect bones & small landmarks.",
    plateDiagramId: "canis.diagram.skeleton.full.lateral-left.v1",
    openPlateLabel: "Open 2D Plate →",
    primaryFeaturedRegionId: "shoulder_arm",
    primaryFeaturedCta: "Zoom Shoulder & Arm (2.6×) →",
  },
  joints: {
    id: "joints",
    tabLabel: "Joints",
    sidebarKicker: "ARTHROLOGY · ZOOM MAP",
    sidebarTitle: "Joints & Ligaments",
    overviewPill: "All 4 joint regions (1.0×)",
    stageHint: "Joints & ligaments · Click any region to zoom",
    rightTitle: "Joints & Ligaments Map",
    rightDescription:
      "Click any of the 4 joint clusters to zoom 2.35×–2.7× and inspect synovial articulations, ligaments, and clinical notes.",
    plateDiagramId: "canis.diagram.joints.full.lateral-left.v1",
    openPlateLabel: "Open Joints Plate →",
    primaryFeaturedRegionId: "shoulder_forelimb_joints",
    primaryFeaturedCta: "Zoom Shoulder & Forelimb Joints →",
  },
  muscles: {
    id: "muscles",
    tabLabel: "Muscles",
    sidebarKicker: "MYOLOGY · ZOOM MAP",
    sidebarTitle: "Muscular System",
    overviewPill: "All 4 muscle regions (1.0×)",
    stageHint: "Muscular system · Click any region to zoom",
    rightTitle: "Canine Muscular Map",
    rightDescription:
      "Click any of the 4 muscle regions on the Sisson superficial canine plate to zoom 2.15×–2.3× and inspect individual muscles, origins, insertions, and actions.",
    plateDiagramId: "canis.diagram.muscles.superficial.lateral-right.v1",
    openPlateLabel: "Open Muscles Plate →",
    primaryFeaturedRegionId: "shoulder_forelimb_muscles",
    primaryFeaturedCta: "Zoom Shoulder & Forelimb Muscles →",
  },
};

export const BODY_MAP_REGIONS: BodyMapRegion[] = [
  // ==================== BONES (8 REGIONS) ====================
  {
    id: "head_skull",
    number: 1,
    layer: "bones",
    title: "Head & skull",
    subtitle: "Cranium, jaw & TMJ",
    description:
      "Cranium, facial bones, mandible, hyoid apparatus, auditory ossicles (malleus, incus, stapes), and temporomandibular joint.",
    zoom: 2.8,
    x: 0.165,
    y: 0.168,
    labelSide: "left",
    featured: true,
    featuredStructureId: "canis.bone.parietal",
    primaryDiagramId: "canis.diagram.skull.lateral-left.v1",
    usePrimaryDiagramWhenZoomed: true,
    extraDiagramIds: [
      "canis.diagram.skull.dorsal.v1",
      "canis.diagram.skull.ventral.v1",
    ],
    highlightedStructureIds: [
      "canis.bone.nasal",
      "canis.bone.maxilla",
      "canis.bone.frontal",
      "canis.bone.parietal",
      "canis.bone.mandible",
      "canis.bone.occipital",
      "canis.bone.temporal",
      "canis.bone.zygomatic",
      "canis.bone.lacrimal",
      "canis.bone.incisive",
      "canis.joint.temporomandibular",
    ],
    matchesStructure: (s) =>
      (s.type === "bone" || s.type === "joint") && s.regionCategory === "head",
  },
  {
    id: "neck_back",
    number: 2,
    layer: "bones",
    title: "Neck & back",
    subtitle: "Cervical, thoracic & lumbar",
    description:
      "Cervical (C1–C7 incl. atlas & axis), thoracic (T1–T13 incl. T11 anticlinal), and lumbar (L1–L7) vertebral column.",
    zoom: 2.35,
    x: 0.422,
    y: 0.302,
    labelSide: "left",
    featured: true,
    featuredStructureId: "canis.bone.thoracic_vertebrae",
    primaryDiagramId: "canis.diagram.skeleton.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.bone.atlas",
      "canis.bone.axis",
      "canis.bone.cervical_vertebrae",
      "canis.bone.thoracic_vertebrae",
      "canis.bone.lumbar_vertebrae",
    ],
    matchesStructure: (s) =>
      s.type === "bone" && s.regionCategory === "neck_back",
  },
  {
    id: "chest_abdomen",
    number: 3,
    layer: "bones",
    title: "Chest & abdomen",
    subtitle: "Ribs, sternum & costal arch",
    description:
      "13 pairs of canine ribs (9 sternal, 3 asternal, 1 floating), costal cartilages, and segmented sternum (manubrium, body, xiphoid).",
    zoom: 2.5,
    x: 0.435,
    y: 0.482,
    labelSide: "right",
    featured: true,
    featuredStructureId: "canis.bone.ribs",
    primaryDiagramId: "canis.diagram.skeleton.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.bone.ribs",
      "canis.bone.costal_cartilage",
      "canis.bone.sternum",
      "canis.bone.thoracic_vertebrae",
    ],
    matchesStructure: (s) =>
      s.type === "bone" &&
      (s.regionCategory === "thorax_abdomen" ||
        s.id === "canis.bone.thoracic_vertebrae"),
  },
  {
    id: "pelvis_tail",
    number: 4,
    layer: "bones",
    title: "Pelvis & tail",
    subtitle: "Ilium, sacrum, ischium & tail",
    description:
      "Pelvic girdle (os coxae: ilium, ischium, pubis), fused sacrum (S1–S3), caudal vertebrae (Cd 20–24), and visceral os penis.",
    zoom: 2.6,
    x: 0.742,
    y: 0.312,
    labelSide: "right",
    featuredStructureId: "canis.bone.ilium",
    primaryDiagramId: "canis.diagram.skeleton.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.bone.sacrum",
      "canis.bone.ilium",
      "canis.bone.ischium",
      "canis.bone.pubis",
      "canis.bone.caudal_vertebrae",
    ],
    matchesStructure: (s) =>
      s.type === "bone" && s.regionCategory === "pelvis_tail",
  },
  {
    id: "shoulder_arm",
    number: 5,
    layer: "bones",
    title: "Shoulder & arm",
    subtitle: "Scapula, shoulder & humerus",
    description:
      "Proximal thoracic limb: scapula, vestigial clavicle, shoulder joint, humerus (18 named bony landmarks), and elbow joint.",
    zoom: 2.6,
    x: 0.312,
    y: 0.488,
    labelSide: "left",
    featured: true,
    featuredStructureId: "canis.bone.humerus",
    primaryDiagramId: "canis.diagram.skeleton.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.bone.scapula",
      "canis.joint.shoulder",
      "canis.bone.humerus",
      "canis.joint.elbow",
      "canis.bone.ulna",
      "canis.bone.radius",
    ],
    matchesStructure: (s) =>
      [
        "canis.bone.scapula",
        "canis.bone.clavicle",
        "canis.bone.humerus",
        "canis.joint.shoulder",
        "canis.joint.elbow",
        "canis.muscle.triceps_brachii",
        "canis.muscle.deltoideus",
        "canis.muscle.biceps_brachii",
      ].includes(s.id),
  },
  {
    id: "forearm_forepaw",
    number: 6,
    layer: "bones",
    title: "Forearm & forepaw",
    subtitle: "Radius, ulna, carpus & manus",
    description:
      "Distal thoracic limb: radius, ulna, all 7 individual carpal bones (intermedioradial, ulnar, accessory, carpals I–IV), metacarpals, and forepaw phalanges/sesamoids.",
    zoom: 2.7,
    x: 0.348,
    y: 0.728,
    labelSide: "left",
    featuredStructureId: "canis.bone.carpus",
    primaryDiagramId: "canis.diagram.forepaw.carpus.lateral.v1",
    highlightedStructureIds: [
      "canis.bone.radius",
      "canis.bone.ulna",
      "canis.bone.carpus",
      "canis.bone.accessory_carpal",
      "canis.bone.metacarpals",
      "canis.bone.phalanges_manus",
    ],
    matchesStructure: (s) =>
      s.type === "bone" &&
      s.regionCategory === "forelimb" &&
      !["canis.bone.scapula", "canis.bone.clavicle", "canis.bone.humerus"].includes(
        s.id
      ),
  },
  {
    id: "hip_thigh",
    number: 7,
    layer: "bones",
    title: "Hip & thigh",
    subtitle: "Hip joint, femur & stifle",
    description:
      "Proximal pelvic limb: hip joint, femur, patella, gastrocnemius fabellae, popliteal sesamoid, and stifle joint.",
    zoom: 2.6,
    x: 0.738,
    y: 0.495,
    labelSide: "right",
    featured: true,
    featuredStructureId: "canis.bone.femur",
    primaryDiagramId: "canis.diagram.skeleton.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.bone.ilium",
      "canis.joint.hip",
      "canis.bone.femur",
      "canis.bone.patella",
      "canis.joint.stifle",
    ],
    matchesStructure: (s) =>
      [
        "canis.bone.femur",
        "canis.bone.patella",
        "canis.bone.fabellae",
        "canis.bone.popliteal_sesamoid",
        "canis.joint.hip",
        "canis.joint.stifle",
        "canis.bone.os_coxae",
      ].includes(s.id),
  },
  {
    id: "leg_hindpaw",
    number: 8,
    layer: "bones",
    title: "Leg & hindpaw",
    subtitle: "Tibia, fibula, hock & pes",
    description:
      "Distal pelvic limb: tibia, fibula, all 7 individual tarsal bones (talus, calcaneus, central tarsal, tarsals I–IV), metatarsals, and hindpaw phalanges.",
    zoom: 2.7,
    x: 0.818,
    y: 0.728,
    labelSide: "right",
    featuredStructureId: "canis.bone.tibia",
    primaryDiagramId: "canis.diagram.hindpaw.tarsus.lateral.v1",
    highlightedStructureIds: [
      "canis.bone.tibia",
      "canis.bone.fibula",
      "canis.bone.calcaneus",
      "canis.bone.talus",
      "canis.bone.tarsus",
      "canis.bone.metatarsals",
      "canis.bone.phalanges_pes",
    ],
    matchesStructure: (s) =>
      s.type === "bone" &&
      s.regionCategory === "hindlimb" &&
      ![
        "canis.bone.femur",
        "canis.bone.patella",
        "canis.bone.fabellae",
        "canis.bone.popliteal_sesamoid",
      ].includes(s.id),
  },

  // ==================== JOINTS (4 REGIONS) ====================
  {
    id: "head_spine_joints",
    number: 1,
    layer: "joints",
    title: "Head & spine joints",
    subtitle: "TMJ, atlas, axis & vertebral",
    description:
      "Temporomandibular joint, skull sutures, atlanto-occipital ('yes' joint), atlanto-axial ('no' joint), intervertebral discs, costovertebral & sternocostal joints.",
    zoom: 2.35,
    x: 0.258,
    y: 0.258,
    labelSide: "left",
    featured: true,
    featuredStructureId: "canis.joint.temporomandibular",
    primaryDiagramId: "canis.diagram.joints.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.joint.temporomandibular",
      "canis.joint.atlanto_occipital",
      "canis.joint.atlanto_axial",
      "canis.joint.intervertebral",
      "canis.joint.costovertebral",
      "canis.joint.sternocostal",
    ],
    matchesStructure: (s) =>
      s.type === "joint" &&
      [
        "canis.joint.temporomandibular",
        "canis.joint.skull_sutures_and_gomphosis",
        "canis.joint.atlanto_occipital",
        "canis.joint.atlanto_axial",
        "canis.joint.intervertebral",
        "canis.joint.costovertebral",
        "canis.joint.sternocostal",
      ].includes(s.id),
  },
  {
    id: "shoulder_forelimb_joints",
    number: 2,
    layer: "joints",
    title: "Shoulder & forelimb joints",
    subtitle: "Shoulder, elbow & carpus",
    description:
      "Glenohumeral (shoulder), humeroradioulnar (elbow), composite carpal, metacarpophalangeal, and forepaw interphalangeal joints.",
    zoom: 2.5,
    x: 0.322,
    y: 0.562,
    labelSide: "left",
    featured: true,
    featuredStructureId: "canis.joint.shoulder",
    primaryDiagramId: "canis.diagram.joints.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.joint.shoulder",
      "canis.joint.elbow",
      "canis.joint.carpal",
      "canis.joint.metacarpophalangeal",
      "canis.joint.interphalangeal_manus",
    ],
    matchesStructure: (s) =>
      s.type === "joint" && s.regionCategory === "forelimb",
  },
  {
    id: "hip_stifle_joints",
    number: 3,
    layer: "joints",
    title: "Hip & stifle joints",
    subtitle: "Sacroiliac, hip & stifle",
    description:
      "Sacroiliac joint, pelvic symphysis, coxofemoral (hip) joint, and femorotibial/femoropatellar (stifle) joint with cranial cruciate ligament & menisci.",
    zoom: 2.55,
    x: 0.742,
    y: 0.468,
    labelSide: "right",
    featured: true,
    featuredStructureId: "canis.joint.stifle",
    primaryDiagramId: "canis.diagram.joints.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.joint.sacroiliac",
      "canis.joint.hip",
      "canis.joint.stifle",
    ],
    matchesStructure: (s) =>
      s.type === "joint" &&
      [
        "canis.joint.sacroiliac",
        "canis.joint.pelvic_symphysis",
        "canis.joint.hip",
        "canis.joint.stifle",
        "canis.joint.tibiofibular",
      ].includes(s.id),
  },
  {
    id: "distal_paw_hock_joints",
    number: 4,
    layer: "joints",
    title: "Distal paw & hock joints",
    subtitle: "Tarsus, carpus & digits",
    description:
      "Composite tarsal (hock) joint, metatarsophalangeal joints, hindpaw interphalangeal joints, and distal forepaw articulations.",
    zoom: 2.7,
    x: 0.832,
    y: 0.788,
    labelSide: "left",
    featured: true,
    featuredStructureId: "canis.joint.tarsal",
    primaryDiagramId: "canis.diagram.joints.full.lateral-left.v1",
    highlightedStructureIds: [
      "canis.joint.tarsal",
      "canis.joint.metatarsophalangeal",
      "canis.joint.interphalangeal_pes",
      "canis.joint.carpal",
    ],
    matchesStructure: (s) =>
      s.type === "joint" &&
      [
        "canis.joint.tarsal",
        "canis.joint.metatarsophalangeal",
        "canis.joint.interphalangeal_pes",
        "canis.joint.carpal",
        "canis.joint.metacarpophalangeal",
        "canis.joint.interphalangeal_manus",
      ].includes(s.id),
  },

  // ==================== MUSCLES (4 REGIONS) ====================
  {
    id: "head_neck_muscles",
    number: 1,
    layer: "muscles",
    title: "Head & neck muscles",
    subtitle: "Mastication, facial & neck",
    description:
      "Muscles of mastication (masseter, temporalis, digastricus), facial expression, ear, tongue, pharynx, larynx, hyoid, and cervical neck muscles.",
    zoom: 2.3,
    x: 0.768,
    y: 0.275,
    labelSide: "right",
    featured: true,
    featuredStructureId: "canis.muscle.masseter",
    primaryDiagramId: "canis.diagram.muscles.head.lateral-left.v1",
    extraDiagramIds: ["canis.diagram.muscles.ventral.neck-thorax.v1"],
    highlightedStructureIds: [
      "canis.muscle.masseter",
      "canis.muscle.temporalis",
      "canis.muscle.brachiocephalicus",
      "canis.muscle.sternocephalicus",
      "canis.muscle.omotransversarius",
    ],
    matchesStructure: (s) =>
      s.type === "muscle" &&
      (s.regionCategory === "head" || s.regionCategory === "neck_back"),
  },
  {
    id: "shoulder_forelimb_muscles",
    number: 2,
    layer: "muscles",
    title: "Shoulder & forelimb muscles",
    subtitle: "Trapezius, triceps & extensors",
    description:
      "Extrinsic shoulder girdle, lateral & medial shoulder stabilizers, 4-headed triceps brachii, biceps brachii, forearm extensors/flexors, and intrinsic forepaw muscles.",
    zoom: 2.15,
    x: 0.585,
    y: 0.555,
    labelSide: "right",
    featured: true,
    featuredStructureId: "canis.muscle.triceps_brachii",
    primaryDiagramId: "canis.diagram.muscles.forelimb.lateral-right.v1",
    extraDiagramIds: [
      "canis.diagram.muscles.forelimb.medial.v1",
      "canis.diagram.muscles.forelimb.lateral-sisson.v1",
      "canis.diagram.muscles.forelimb.frontal-right.v1",
    ],
    highlightedStructureIds: [
      "canis.muscle.trapezius",
      "canis.muscle.deltoideus",
      "canis.muscle.triceps_brachii",
      "canis.muscle.extensor_carpi_radialis",
      "canis.muscle.extensor_digitorum_communis",
      "canis.muscle.ulnaris_lateralis",
    ],
    matchesStructure: (s) =>
      s.type === "muscle" && s.regionCategory === "forelimb",
  },
  {
    id: "trunk_abdominal_muscles",
    number: 3,
    layer: "muscles",
    title: "Trunk & abdominal muscles",
    subtitle: "Latissimus, obliques & pectorals",
    description:
      "Latissimus dorsi, serratus ventralis, pectoral group, intercostals, diaphragm, external/internal obliques, transversus abdominis, and rectus abdominis.",
    zoom: 2.25,
    x: 0.425,
    y: 0.505,
    labelSide: "left",
    featured: true,
    featuredStructureId: "canis.muscle.latissimus_dorsi",
    primaryDiagramId: "canis.diagram.muscles.superficial.lateral-right.v1",
    extraDiagramIds: ["canis.diagram.muscles.ventral.neck-thorax.v1"],
    highlightedStructureIds: [
      "canis.muscle.latissimus_dorsi",
      "canis.muscle.obliquus_externus_abdominis",
      "canis.muscle.pectoralis_profundus",
      "canis.muscle.serratus_ventralis",
    ],
    matchesStructure: (s) =>
      s.type === "muscle" && s.regionCategory === "thorax_abdomen",
  },
  {
    id: "hip_hindlimb_muscles",
    number: 4,
    layer: "muscles",
    title: "Hip & hindlimb muscles",
    subtitle: "Gluteals, biceps femoris & calf",
    description:
      "Gluteal muscles, biceps femoris, semitendinosus, semimembranosus, quadriceps femoris, sartorius, gracilis, gastrocnemius, tibialis cranialis, and hindpaw muscles.",
    zoom: 2.15,
    x: 0.19,
    y: 0.565,
    labelSide: "right",
    featured: true,
    featuredStructureId: "canis.muscle.biceps_femoris",
    primaryDiagramId: "canis.diagram.muscles.pelvic.medial.v1",
    highlightedStructureIds: [
      "canis.muscle.gluteus_medius",
      "canis.muscle.gluteus_superficialis",
      "canis.muscle.tensor_fasciae_latae",
      "canis.muscle.biceps_femoris",
      "canis.muscle.semitendinosus",
      "canis.muscle.gastrocnemius",
    ],
    matchesStructure: (s) =>
      s.type === "muscle" &&
      (s.regionCategory === "hindlimb" || s.regionCategory === "pelvis_tail"),
  },
];

export function findRegionForStructure(
  structure: AnatomyStructure
): BodyMapRegion | null {
  const preferredLayer: BodyMapLayer =
    structure.type === "muscle"
      ? "muscles"
      : structure.type === "joint"
        ? "joints"
        : "bones";
  return (
    BODY_MAP_REGIONS.find(
      (r) => r.layer === preferredLayer && r.matchesStructure(structure)
    ) ??
    BODY_MAP_REGIONS.find((r) => r.matchesStructure(structure)) ??
    null
  );
}
