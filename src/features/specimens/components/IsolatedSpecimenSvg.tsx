"use client";

import React, { useId, useMemo } from "react";

interface IsolatedSpecimenSvgProps {
  defsSvg: string;
  artSvg: string;
  label: string;
  viewBox?: string;
  className?: string;
  /** Optional [x, y] landmark dot to highlight on the parent bone/structure */
  highlightDot?: [number, number] | null;
}

/**
 * Namespaces every SVG `id="..."`, `url(#...)`, and `href="#..."` inside an isolated
 * Miller 2D vector illustration so multiple specimens render simultaneously without gradient/mask collisions.
 */
export function scopeSpecimenMarkup(
  defsSvg: string,
  artSvg: string,
  prefix: string
): { scopedDefs: string; scopedArt: string } {
  const rewrite = (markup: string) =>
    markup
      .replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
      .replace(/(url\(#|href="#)([^)"]+)/g, (_, start, id) => `${start}${prefix}${id}`);

  return {
    scopedDefs: rewrite(defsSvg),
    scopedArt: rewrite(artSvg),
  };
}

export function IsolatedSpecimenSvg({
  defsSvg,
  artSvg,
  label,
  viewBox = "-58 -58 116 116",
  className = "ar-isolated-svg",
  highlightDot = null,
}: IsolatedSpecimenSvgProps) {
  const rawId = useId();
  const prefix = useMemo(
    () => `sp_${rawId.replace(/[^a-zA-Z0-9_]/g, "")}_`,
    [rawId]
  );

  const { scopedDefs, scopedArt } = useMemo(
    () => scopeSpecimenMarkup(defsSvg, artSvg, prefix),
    [defsSvg, artSvg, prefix]
  );

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={viewBox}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs dangerouslySetInnerHTML={{ __html: scopedDefs }} />
      <g dangerouslySetInnerHTML={{ __html: scopedArt }} />
      {highlightDot && (
        <g pointerEvents="none">
          <circle
            cx={highlightDot[0]}
            cy={highlightDot[1]}
            r="6.2"
            fill="rgba(76, 167, 113, 0.28)"
          />
          <circle
            cx={highlightDot[0]}
            cy={highlightDot[1]}
            r="3.4"
            fill="#4CA771"
            stroke="#013237"
            strokeWidth="1.2"
          />
        </g>
      )}
    </svg>
  );
}
