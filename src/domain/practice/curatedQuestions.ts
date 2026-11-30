import type { AnatomyStructure } from "@/domain/anatomy/types";
import {
  EXAM_CATEGORY_LABELS,
  type DifficultyLevel,
  type ExamQuestion,
  type ExamQuestionCategory,
} from "./types";

interface CuratedQuestionSeed {
  id: string;
  structureId: string;
  category: ExamQuestionCategory;
  difficulty: DifficultyLevel;
  prompt: string;
  correctAnswer: string;
  distractors: [string, string, string];
  explanation: string;
}

/**
 * Curated veterinary anatomy examination items grounded directly in the
 * verified canine anatomy records loaded by loadAtlasDataset().
 * Every item is checked at runtime against the active dataset and automatically
 * excluded if its referenced structure is missing or has disputed claims.
 */
const CURATED_QUESTION_SEEDS: CuratedQuestionSeed[] = [
  {
    id: "curated.bone.humerus.shoulder_elbow",
    structureId: "canis.bone.humerus",
    category: "location",
    difficulty: "easy",
    prompt: "Which bone connects the shoulder joint to the elbow joint in the canine forelimb?",
    correctAnswer: "Humerus",
    distractors: ["Scapula", "Ulna", "Femur"],
    explanation:
      "The humerus is the long bone of the upper forelimb (brachium), articulating proximally with the scapula at the shoulder joint and distally with the radius and ulna at the elbow joint.",
  },
  {
    id: "curated.bone.scapula.spine_acromion",
    structureId: "canis.bone.scapula",
    category: "structure_identification",
    difficulty: "easy",
    prompt:
      "Which flat triangular bone of the canine shoulder girdle features a prominent lateral spine ending distally in an acromion?",
    correctAnswer: "Scapula",
    distractors: ["Humerus", "Ilium (Os coxae)", "Ulna"],
    explanation:
      "The scapula (shoulder blade) is a large flat bone on the lateral thoracic wall divided laterally by the scapular spine, which terminates distally at the acromion and hamate process.",
  },
  {
    id: "curated.bone.ulna.olecranon",
    structureId: "canis.bone.ulna",
    category: "related_structures",
    difficulty: "easy",
    prompt:
      "Which forearm bone forms the point of the elbow via its prominent proximal olecranon?",
    correctAnswer: "Ulna",
    distractors: ["Humerus", "Scapula", "Tibia"],
    explanation:
      "The ulna lies caudal and lateral in the canine antebrachium and bears the prominent olecranon proximally, providing the lever arm for the triceps brachii.",
  },
  {
    id: "curated.bone.femur.hip_stifle",
    structureId: "canis.bone.femur",
    category: "location",
    difficulty: "easy",
    prompt: "Which long bone extends from the hip joint (acetabulum) to the stifle joint?",
    correctAnswer: "Femur",
    distractors: ["Tibia", "Fibula", "Humerus"],
    explanation:
      "The femur is the heavy long bone of the thigh, articulating proximally with the acetabulum of the os coxae and distally with the patella and tibia at the stifle joint.",
  },
  {
    id: "curated.bone.tibia.main_crus",
    structureId: "canis.bone.tibia",
    category: "function",
    difficulty: "easy",
    prompt:
      "Which bone serves as the main weight-bearing bone of the canine lower hindlimb (crus) between the stifle and hock?",
    correctAnswer: "Tibia",
    distractors: ["Fibula", "Femur", "Calcaneus"],
    explanation:
      "The tibia is the sturdy craniomedial long bone of the crus that carries the primary axial load between the femur proximally and the talus of the tarsus distally.",
  },
  {
    id: "curated.bone.patella.sesamoid",
    structureId: "canis.bone.patella",
    category: "classification",
    difficulty: "easy",
    prompt:
      "Which structure is the largest sesamoid bone in the canine body, embedded in the tendon of the quadriceps femoris?",
    correctAnswer: "Patella",
    distractors: ["Calcaneus", "Talus", "Accessory carpal bone"],
    explanation:
      "The patella (kneecap) is the largest sesamoid bone in the dog; it glides within the femoral trochlea and increases the mechanical leverage of the quadriceps femoris during stifle extension.",
  },
  {
    id: "curated.bone.atlas.c1_wings",
    structureId: "canis.bone.atlas",
    category: "structure_identification",
    difficulty: "easy",
    prompt:
      "Which first cervical vertebra lacks a typical vertebral body and instead forms a bony ring with broad lateral wings?",
    correctAnswer: "Atlas (C1)",
    distractors: ["Axis (C2)", "Sacrum (S1–S3)", "Thoracic vertebrae (T1–T13)"],
    explanation:
      "The atlas (C1) is the first cervical vertebra; it forms a ring with prominent transverse wings and articulates cranially with the occipital condyles to permit nodding movements.",
  },
  {
    id: "curated.bone.axis.dens",
    structureId: "canis.bone.axis",
    category: "structure_identification",
    difficulty: "medium",
    prompt:
      "Which second cervical vertebra projects a cranial peg-like dens (odontoid process) that pivots within the atlas?",
    correctAnswer: "Axis (C2)",
    distractors: ["Atlas (C1)", "Cervical vertebrae (C3–C7)", "Lumbar vertebrae (L1–L7)"],
    explanation:
      "The axis (C2) is the longest cervical vertebra and features the cranial dens and a tall dorsal spinous crest, enabling rotation of the head and atlas.",
  },
  {
    id: "curated.bone.calcaneus.hock",
    structureId: "canis.bone.calcaneus",
    category: "function",
    difficulty: "medium",
    prompt:
      "Which large proximal tarsal bone projects proximocaudally to form the point of the hock and serve as the lever for the common calcanean tendon?",
    correctAnswer: "Calcaneus",
    distractors: ["Talus", "Central tarsal bone", "Patella"],
    explanation:
      "The calcaneus (fibular tarsal bone) projects proximocaudally as the tuber calcanei, providing the insertion point and lever arm for the common calcanean (Achilles) tendon.",
  },
  {
    id: "curated.bone.carpus.seven_bones",
    structureId: "canis.bone.carpus",
    category: "classification",
    difficulty: "medium",
    prompt:
      "How many short bones make up the canine carpus (arranged in three proximal and four distal bones)?",
    correctAnswer: "7 bones",
    distractors: ["5 bones", "9 bones", "12 bones"],
    explanation:
      "The canine carpus comprises 7 short bones arranged in two transverse rows: 3 proximal (intermedioradial, ulnar, accessory) and 4 distal (carpal bones I–IV).",
  },
  {
    id: "curated.bone.os_penis.splanchnic",
    structureId: "canis.bone.os_penis",
    category: "classification",
    difficulty: "hard",
    prompt:
      "Which canine bone is classified as a splanchnic (visceral/heterotopic) bone developing in soft tissue rather than articulating with the rest of the skeleton?",
    correctAnswer: "Os penis (Baculum)",
    distractors: ["Patella", "Clavicle", "Accessory carpal bone"],
    explanation:
      "The os penis (baculum) is a splanchnic bone embedded in the penis of male dogs, grooved ventrally to house and protect the penile urethra.",
  },
  {
    id: "curated.joint.tmj.disc",
    structureId: "canis.joint.temporomandibular",
    category: "related_structures",
    difficulty: "medium",
    prompt:
      "Which cranial synovial joint contains a fibrocartilaginous articular disc (meniscus) between the mandible and the squamous temporal bone?",
    correctAnswer: "Temporomandibular joint (TMJ)",
    distractors: ["Atlanto-occipital joint", "Sacroiliac joint", "Shoulder joint (Glenohumeral joint)"],
    explanation:
      "The temporomandibular joint connects the condylar process of the mandible to the mandibular fossa of the squamous temporal bone and is divided by a fibrocartilaginous articular disc.",
  },
  {
    id: "curated.joint.shoulder.ball_socket",
    structureId: "canis.joint.shoulder",
    category: "classification",
    difficulty: "easy",
    prompt:
      "Which major forelimb articulation is a multi-axial synovial ball-and-socket (spheroid) joint formed by the glenoid cavity of the scapula and the head of the humerus?",
    correctAnswer: "Shoulder joint (Glenohumeral joint)",
    distractors: ["Carpal joint", "Stifle joint (Knee)", "Tarsal joint (Hock)"],
    explanation:
      "The shoulder (glenohumeral) joint is a ball-and-socket synovial joint between the scapular glenoid cavity and the humeral head, stabilized primarily by surrounding shoulder muscles.",
  },
  {
    id: "curated.joint.stifle.cruciate",
    structureId: "canis.joint.stifle",
    category: "related_structures",
    difficulty: "medium",
    prompt:
      "Which compound pelvic limb joint is stabilized internally by cranial and caudal cruciate ligaments together with medial and lateral menisci?",
    correctAnswer: "Stifle joint (Knee)",
    distractors: ["Tarsal joint (Hock)", "Shoulder joint (Glenohumeral joint)", "Sacroiliac joint"],
    explanation:
      "The canine stifle joint comprises the femorotibial and femoropatellar articulations and relies on the cranial/caudal cruciate ligaments, collateral ligaments, and menisci for stability.",
  },
  {
    id: "curated.muscle.triceps.elbow_extensor",
    structureId: "canis.muscle.triceps_brachii",
    category: "muscle_mechanics",
    difficulty: "easy",
    prompt:
      "Which large caudal brachial muscle inserts on the olecranon and serves as the primary extensor of the elbow joint?",
    correctAnswer: "Triceps brachii",
    distractors: ["Biceps brachii", "Brachialis", "Deltoideus"],
    explanation:
      "The triceps brachii (comprising four heads in the dog) inserts on the olecranon of the ulna and is the chief extensor of the elbow joint, innervated by the radial nerve.",
  },
  {
    id: "curated.muscle.biceps_brachii.action",
    structureId: "canis.muscle.biceps_brachii",
    category: "muscle_mechanics",
    difficulty: "medium",
    prompt:
      "Which cranial brachial muscle originates from the supraglenoid tubercle of the scapula and flexes the elbow while extending the shoulder?",
    correctAnswer: "Biceps brachii",
    distractors: ["Triceps brachii", "Infraspinatus", "Supraspinatus"],
    explanation:
      "The biceps brachii originates from the supraglenoid tubercle of the scapula, traverses the intertubercular groove of the humerus, and flexes the elbow while extending the shoulder.",
  },
  {
    id: "curated.muscle.quadriceps.stifle_extensor",
    structureId: "canis.muscle.quadriceps_femoris",
    category: "muscle_mechanics",
    difficulty: "easy",
    prompt:
      "Which four-headed cranial thigh muscle inserts via the patella onto the tibial tuberosity and acts as the principal extensor of the stifle joint?",
    correctAnswer: "Quadriceps femoris",
    distractors: ["Biceps femoris", "Semitendinosus", "Gastrocnemius"],
    explanation:
      "The quadriceps femoris (rectus femoris and vastus lateralis, medialis, and intermedius) is innervated by the femoral nerve and serves as the primary extensor of the stifle joint.",
  },
  {
    id: "curated.muscle.gastrocnemius.hock",
    structureId: "canis.muscle.gastrocnemius",
    category: "muscle_mechanics",
    difficulty: "medium",
    prompt:
      "Which caudal crural muscle inserts on the tuber calcanei as a major component of the common calcanean tendon to extend the hock (tarsus)?",
    correctAnswer: "Gastrocnemius",
    distractors: ["Cranialis tibialis", "Quadriceps femoris", "Pectineus"],
    explanation:
      "The gastrocnemius originates from the supracondylar tuberosities of the femur and inserts onto the tuber calcanei, acting to extend the tarsal joint (hock) and flex the stifle.",
  },
  {
    id: "curated.muscle.diaphragm.respiration",
    structureId: "canis.muscle.diaphragm",
    category: "function",
    difficulty: "easy",
    prompt:
      "Which dome-shaped musculotendinous partition separates the thoracic and abdominal cavities and serves as the principal muscle of inspiration?",
    correctAnswer: "Diaphragm",
    distractors: ["Rectus abdominis", "External abdominal oblique", "Latissimus dorsi"],
    explanation:
      "The diaphragm separates the thoracic cavity from the abdominal cavity; contraction flattens its dome, enlarging thoracic volume for inspiration under phrenic nerve innervation.",
  },
  {
    id: "curated.muscle.latissimus_dorsi.action",
    structureId: "canis.muscle.latissimus_dorsi",
    category: "muscle_mechanics",
    difficulty: "medium",
    prompt:
      "Which broad triangular extrinsic forelimb muscle arises from the thoracolumbar fascia and inserts on the teres major tuberosity of the humerus to draw the forelimb caudally?",
    correctAnswer: "Latissimus dorsi",
    distractors: ["Trapezius", "Serratus ventralis", "Superficial pectoral"],
    explanation:
      "The latissimus dorsi spans the lateral thoracic wall from the thoracolumbar fascia to the medial humerus, flexing the shoulder joint and pulling the trunk cranially when the limb is fixed.",
  },
];

function buildSourceLabel(structure: AnatomyStructure): string {
  const firstCitation = structure.sourceCitations[0];
  if (firstCitation?.deckTitle) {
    return firstCitation.deckTitle;
  }
  const firstSource = structure.sources[0];
  if (firstSource?.sourceName || firstSource?.title) {
    return firstSource.sourceName ?? firstSource.title ?? "Canine anatomy reference";
  }
  return "Verified anatoRove canine anatomy dataset";
}

export function buildCuratedExamQuestions(
  structureById: Map<string, AnatomyStructure>,
  optionShuffle: <T>(items: T[], seedKey: string) => T[]
): ExamQuestion[] {
  const results: ExamQuestion[] = [];

  for (const seed of CURATED_QUESTION_SEEDS) {
    const structure = structureById.get(seed.structureId);
    if (!structure || !structure.hasTraceableSource || structure.hasDisputedClaims) {
      continue;
    }

    const rawOptions = [
      { id: `${seed.id}::opt_correct`, text: seed.correctAnswer, isCorrect: true },
      ...seed.distractors.map((text, idx) => ({
        id: `${seed.id}::opt_d${idx}`,
        text,
        isCorrect: false,
      })),
    ];

    const shuffled = optionShuffle(rawOptions, seed.id);
    const correctOption = shuffled.find((o) => o.isCorrect);
    if (!correctOption) continue;

    results.push({
      id: seed.id,
      category: seed.category,
      categoryLabel: EXAM_CATEGORY_LABELS[seed.category],
      difficulty: seed.difficulty,
      system: structure.type,
      regionCategory: structure.regionCategory,
      structureId: structure.id,
      structureName: structure.name,
      prompt: seed.prompt,
      options: shuffled.map(({ id, text }) => ({ id, text })),
      correctOptionId: correctOption.id,
      explanation: seed.explanation,
      sourceLabel: buildSourceLabel(structure),
    });
  }

  return results;
}
