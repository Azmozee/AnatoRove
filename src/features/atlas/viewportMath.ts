export interface Size {
  width: number;
  height: number;
}

export interface ViewState {
  zoom: number;
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4.5;
export const FOCUS_MIN_ZOOM = 2.0;

export const INITIAL_VIEW: ViewState = Object.freeze({
  zoom: 1,
  x: 0,
  y: 0,
}) as ViewState;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeStagePadding(
  viewport: Size,
  reserveLabelRails: boolean
): { padX: number; padY: number } {
  if (!reserveLabelRails || viewport.width < 320) {
    return { padX: 24, padY: 24 };
  }
  if (viewport.width < 460) {
    const railPerSide = clamp(Math.round(viewport.width * 0.235), 78, 102);
    return { padX: railPerSide * 2, padY: 16 };
  }
  if (viewport.width < 600) {
    const railPerSide = clamp(Math.round(viewport.width * 0.22), 98, 126);
    return { padX: railPerSide * 2, padY: 20 };
  }
  const railPerSide = clamp(Math.round(viewport.width * 0.2), 120, 176);
  return { padX: railPerSide * 2, padY: 24 };
}

export function computeFittedBox(
  viewport: Size,
  nativeW: number,
  nativeH: number,
  padX = 24,
  padY = padX
): Size {
  const availW = Math.max(120, viewport.width - padX);
  const availH = Math.max(120, viewport.height - padY);
  const aspect = nativeW / Math.max(nativeH, 1);

  let width = availW;
  let height = width / aspect;
  if (height > availH) {
    height = availH;
    width = height * aspect;
  }

  return {
    width: Math.round(width * 100) / 100,
    height: Math.round(height * 100) / 100,
  };
}

export function clampPan(
  x: number,
  y: number,
  zoom: number,
  fitted: Size,
  viewport: Size
): { x: number; y: number } {
  if (zoom <= 1.01) return { x: 0, y: 0 };
  const maxX = Math.max(
    60,
    (fitted.width * zoom - viewport.width * 0.5) * 0.55
  );
  const maxY = Math.max(
    60,
    (fitted.height * zoom - viewport.height * 0.5) * 0.55
  );
  return {
    x: clamp(x, -maxX, maxX),
    y: clamp(y, -maxY, maxY),
  };
}

export function zoomTo(
  view: ViewState,
  nextZoomRaw: number,
  fitted: Size,
  viewport: Size
): ViewState {
  const nextZoom = clamp(Math.round(nextZoomRaw * 100) / 100, MIN_ZOOM, MAX_ZOOM);
  const ratio = view.zoom > 0 ? nextZoom / view.zoom : 1;
  const pan = clampPan(view.x * ratio, view.y * ratio, nextZoom, fitted, viewport);
  return {
    zoom: nextZoom,
    x: pan.x,
    y: pan.y,
  };
}

export function zoomBy(
  view: ViewState,
  factor: number,
  fitted: Size,
  viewport: Size
): ViewState {
  return zoomTo(view, view.zoom * factor, fitted, viewport);
}

export function focusView(
  mx: number,
  my: number,
  baseZoom: number,
  minZoom: number,
  fitted: Size,
  viewport: Size
): ViewState {
  const targetZoom = clamp(Math.max(baseZoom, minZoom), MIN_ZOOM, MAX_ZOOM);
  const dxFromCenter = (mx - 0.5) * fitted.width;
  const dyFromCenter = (my - 0.5) * fitted.height;
  const desiredX = -dxFromCenter * targetZoom;
  const desiredY = -dyFromCenter * targetZoom;
  const pan = clampPan(desiredX, desiredY, targetZoom, fitted, viewport);
  return {
    zoom: targetZoom,
    x: pan.x,
    y: pan.y,
  };
}

export function rescaleViewForResize(
  view: ViewState,
  prev: Size,
  next: Size,
  viewport: Size
): ViewState {
  const sx = prev.width > 0 ? next.width / prev.width : 1;
  const sy = prev.height > 0 ? next.height / prev.height : 1;
  const pan = clampPan(view.x * sx, view.y * sy, view.zoom, next, viewport);
  if (pan.x === view.x && pan.y === view.y) {
    return view;
  }
  return {
    zoom: view.zoom,
    x: pan.x,
    y: pan.y,
  };
}
