# anatoRove Design System — Clinical Anatomy Workstation

> **Implemented from approved Google Stitch project (`12712114718688376392`) — Clinical Precision / Clinical Anatomy Workstation.**  
> **Scope**: Surrounding application shell, navigation, dashboards, sidebars, toolbars, clinical inspectors, modals, practice workflow, and offline pack manager. All existing 2D canine anatomy diagrams, marker coordinates, collision-free callout solvers, zoom/pan math, and isolated SVG specimens are strictly preserved.

---

## 1. Aesthetic Philosophy & Anti-Slop Rules

- **Audience**: Veterinary medical students, surgical residents, prosectors, and comparative anatomy educators studying *Canis lupus familiaris* (NAV 6th Ed.).
- **Visual Direction**: Swiss editorial clarity paired with high-density clinical workstation ergonomics (flat lab paper in Light Mode, surgical carbon in Dark Mode).
- **Anatomy Plate as Sole Hero**: Existing historical engravings and 1:1 isolated vector specimens remain the focal centerpiece inside calm dotted clinical wells. Surrounding controls are compact, flat, and architectural.
- **Strict Visual Discipline**:
  - **No Bento Slop**: Replaced 4-card bento grids and floating KPI boxes with a unified flat 3-column KPI strip and a structured hairline-divided Anatomical System row matrix.
  - **No Card-in-Card Nesting or Ambient Shadows**: Hierarchy is established through 1px hairline borders, horizontal rules (`border-top` / `border-bottom`), flat surface tiering, and 2px left active indicator bars on directory rows.
  - **No Pill Buttons or Oversized Radii**: Interactive controls, inputs, tabs, and micro-tags use `4px` (`--radius-sm`); panels and containers use `6px` (`--radius-md`); modals use `8px` (`--radius-lg`).
  - **Protected Diagram Assets**: Dark-ink engravings and isolated SVG vector frames sit on preserved light specimen surfaces (`#f5f8f7`) in Dark Mode so anatomical linework stays razor sharp.

---

## 2. Color Tokens (Light & Dark Modes)

### Light Mode (Default — Cool Lab Paper)
| Role | Token | Value |
|---|---|---|
| App Canvas | `--atlas-paper` | `#f6faf9` |
| Docked Panel Surface | `--atlas-white` | `#ffffff` |
| Muted / Input Surface | `--atlas-pale` | `#f0f4f3` |
| Subtle Hover Surface | `--atlas-subtle` | `#e7eeec` |
| Hairline Border | `--atlas-line` | `#dce4e2` |
| Strong Control Border | `--atlas-border-strong` | `#c2cecb` |
| Ink Primary | `--atlas-ink` | `#0f172a` |
| Ink Secondary | `--atlas-body` | `#475569` |
| Ink Muted / Metadata | `--atlas-muted` | `#64748b` |
| Clinical Surgical Teal | `--atlas-teal` | `#0f5b54` (hover `#0b443f`, tint `#ebf5f3`, border `#b4dbd4`) |
| System Accents | Bones / Joints / Muscles | `#0f5b54` / `#0284c7` / `#c2410c` |
| Status Accents | Verified / Draft / Error | `#065f46` (`#ecfdf5`) / `#92400e` (`#fffbeb`) / `#991b1b` (`#fef2f2`) |

### Dark Mode (`[data-theme="dark"]` — Surgical Carbon)
| Role | Token | Value |
|---|---|---|
| App Canvas | `--atlas-paper` | `#0b1116` |
| Top Bar | `--topbar-bg` | `#0c141c` |
| Docked Panel Surface | `--atlas-white` | `#10181f` |
| Muted / Input Surface | `--atlas-pale` | `#152028` |
| Hairline Border | `--atlas-line` | `#1f2e38` |
| Strong Control Border | `--atlas-border-strong` | `#2d414e` |
| Ink Primary | `--atlas-ink` | `#edf4f3` |
| Ink Secondary | `--atlas-body` | `#9fb2b8` |
| Ink Muted | `--atlas-muted` | `#768e96` |
| Clinical Teal Accent | `--atlas-teal` | `#2dd4bf` (primary fill `#0d746d`, tint `rgba(13, 116, 109, 0.18)`) |

---

## 3. Typography Triad

1. **UI & Workstation Controls (`Inter`)**: Primary interface typeface (`12px–14px` body/controls, `20px–32px` tight-tracked headings `-0.02em`, `font-variant-numeric: tabular-nums` on counts, zoom percentages, and scores).
2. **Wordmark & Scientific Nomenclature (`Newsreader`)**: Editorial serif reserved for the `AnatoRove` wordmark, topographic panel headings, and official italicized *Nomina Anatomica Veterinaria* Latin terms.
3. **Clinical Data, Codes & Keycaps (`JetBrains Mono`)**: Monospace (`10px–11.5px`) for structure IDs (`canis.bone.humerus`), plate codes (`PLATE 03`), system micro-tags (`OSTEOLOGY`, `2D`), magnification readouts (`2.8×`), and keyboard shortcuts (`Ctrl K`).

---

## 4. Layout & Component Architecture

- **Desktop Top Bar (`48px`)**: Flat sticky header with 1px bottom border, teal square paw emblem + `AnatoRove` serif wordmark + `NAV 6th Ed.` tag, rectangular segmented navigation (`Home`, `Atlas`, `Body map`, `Practice`, `Downloads`), `Ctrl K` Quick Search trigger, and `Light / Dark` segmented toggle.
- **Mobile Bottom Navigation (`52px`)**: Persistent 5-tab bottom bar with a crisp 2px top teal active indicator bar.
- **Home (`/`)**: 2-column split hero with concise taxon line, rectangular CTAs, unified 3-column hairline-divided KPI strip, and interactive lateral skeleton plate preview; followed by a 4-row tabular Anatomical System index.
- **2D Canine Atlas (`/atlas`)**: Full-height 3-column workstation (`StructureIndex` directory with hairline rows and 2px left active bar | center toolbar + protected `DiagramStage` or `StructureSpecimenStage` | `AnatomyCard` clinical inspector with plate jump rows, location spec box, and collapsible landmarks/notes).
- **Interactive Body Map (`/body-map`) & 4× Landmarks (`/parts`)**: 3-column workstation framing the preserved zoomable plate and Miller 2D vector SVG stage with padded monospace `01..08` region rows, flat rectangular top/bottom HUD controls, and right clinical inspector.
- **Identification Practice (`/practice`)**: Compact header + inline diagram selector, flat active question prompt strip with monospace score box, 2-column grid pairing protected blind-pin `DiagramStage` with a right `Progress Metric` & `Assessment Rule` panel.
- **Offline Packs & App Install (`/downloads`)**: Monospace storage telemetry bar, 4-column desktop module grid with tabular key-value package specs, 2-column PWA install card with Android Chrome / Safari steps + USB ADB reverse proxy notice, and collapsible provenance bar.
- **Modals (`Ctrl K` Quick Search & `ExplorePartsModal`)**: Flat `8px`-radius dialogs with hairline row dividers and a 3-column Specific Part Detail triptych above a tabular `DEFINITION / RELATIONS / TAXONOMY` specification table.
