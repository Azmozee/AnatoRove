import type { BodyRegionCategory } from "./types";

export interface RegionOption {
  id: BodyRegionCategory;
  label: string;
  shortLabel: string;
}

export const BODY_REGION_OPTIONS: RegionOption[] = [
  { id: "all", label: "All body regions", shortLabel: "All regions" },
  { id: "head", label: "Head & Skull", shortLabel: "Head" },
  { id: "neck_back", label: "Neck & Back", shortLabel: "Neck & Back" },
  { id: "thorax_abdomen", label: "Thorax & Abdomen", shortLabel: "Thorax & Abd." },
  { id: "forelimb", label: "Thoracic Limb (Forelimb)", shortLabel: "Forelimb" },
  { id: "hindlimb", label: "Pelvic Limb (Hindlimb)", shortLabel: "Hindlimb" },
  { id: "pelvis_tail", label: "Pelvis, Hip & Tail", shortLabel: "Pelvis & Tail" },
];

export function classifyBodyRegion(
  bodyRegion: string,
  group?: string | null,
  name?: string | null
): Exclude<BodyRegionCategory, "all"> {
  const haystack = `${bodyRegion || ""} ${group || ""} ${name || ""}`.toLowerCase();

  if (
    /\b(thoracic limb|forelimb|forepaw|manus|carpus|carpal|metacarp|scapula|humerus|radius|ulna|brachium|antebrachium|shoulder|elbow|clavicle)\b/.test(
      haystack
    )
  ) {
    return "forelimb";
  }

  // Pelvic girdle bones & tail / perineum before hindlimb so ilium/ischium/pubis/os coxae live cleanly in pelvis_tail
  if (
    /\b(os coxae|ilium|ischium|pubis|sacrum|sacral|sacroiliac|pelvic symphysis|caudal vertebra|caudal vertebrae|tail|coccyge|perine|os penis|levator ani|piriformis|obturator)\b/.test(
      haystack
    )
  ) {
    return "pelvis_tail";
  }

  if (
    /\b(pelvic limb|hindlimb|hindpaw|pes|tarsus|tarsal|metatars|femur|tibia|fibula|patella|fabella|stifle|hock|thigh|crus|calcaneus|talus|popliteal)\b/.test(
      haystack
    )
  ) {
    return "hindlimb";
  }

  // Head & skull BEFORE generic pelvis/thorax checks (prevents "caudal cranium" / "caudal hard palate" from matching pelvis_tail)
  if (
    /\b(head|skull|crani|occipit|parietal|interparietal|frontal|temporal|facial|mandib|maxill|nasal|orbit|eye|ear|auric|tongue|palat|pharyn|laryn|hyoid|mastica|tmj|temporomandib|incisive|zygomatic|lacrimal|ethmoid|sphenoid|basisphenoid|presphenoid|pterygoid|vomer|malleus|incus|stapes|cheek|lip|nose|forehead|scalp|middle ear)\b/.test(
      haystack
    )
  ) {
    return "head";
  }

  if (
    /\b(pelvis|pelvic|hip)\b/.test(haystack)
  ) {
    return "pelvis_tail";
  }

  // Vertebral column (including thoracic vertebrae) belongs in neck_back
  if (
    /\b(thoracic vertebra|thoracic vertebrae|cervical|atlas|axis|atlanto|lumbar|vertebr|spine|neck|back|epaxial|suboccipital|nuchal|longissimus|iliocostalis|transversospinalis)\b/.test(
      haystack
    )
  ) {
    return "neck_back";
  }

  if (
    /\b(thorax|thoracic|rib|sternum|sternal|costal|abdom|diaphragm|inguinal|pectoral|chest|belly|preput|cremaster|cutaneous trunci|trunk — thorax|trunk — abdomen)\b/.test(
      haystack
    )
  ) {
    return "thorax_abdomen";
  }

  return "thorax_abdomen";
}

export function getRegionLabel(category: BodyRegionCategory): string {
  return BODY_REGION_OPTIONS.find((item) => item.id === category)?.label ?? "All body regions";
}
