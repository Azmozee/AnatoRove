// Embedded in each SVG so the plates can be opened directly or through <object>.
(() => {
  const svg = document.currentScript.ownerSVGElement;
  const home = svg.getAttribute('viewBox');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const caption = document.getElementById('selection-caption');
  let active = null;
  let animation = 0;

  function camera(target) {
    cancelAnimationFrame(animation);
    const start = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    const end = target.split(/\s+/).map(Number);
    if (reduced.matches) { svg.setAttribute('viewBox', target); return; }
    const then = performance.now();
    function frame(time) {
      const t = Math.max(0, Math.min(1, (time - then) / 285));
      if (t === 1) { svg.setAttribute('viewBox', target); return; }
      const u = t * t * (3 - 2 * t);
      svg.setAttribute('viewBox', start.map((v, i) => v + (end[i] - v) * u).join(' '));
      animation = requestAnimationFrame(frame);
    }
    animation = requestAnimationFrame(frame);
  }
  function select(id) {
    const next = id ? document.getElementById(id) : null;
    if (id && (!next || !svg.contains(next) || !next.hasAttribute('data-viewbox'))) return;
    if (active) {
      active.removeAttribute('data-active');
      active.setAttribute('aria-pressed','false');
      if (active.dataset.parent) document.getElementById(active.dataset.parent)?.removeAttribute('data-context');
    }
    active = next;
    svg.classList.toggle('inspecting', !!next);
    if (!next) {
      caption.setAttribute('visibility','hidden');
      camera(home);
      return;
    }
    next.setAttribute('data-active','true');
    next.setAttribute('aria-pressed','true');
    if (next.dataset.parent) document.getElementById(next.dataset.parent)?.setAttribute('data-context','true');
    const box = next.dataset.viewbox;
    const [x,y,w,h] = box.split(/\s+/).map(Number);
    caption.setAttribute('transform',`translate(${x+4} ${y+h-w*.142}) scale(${(w-8)/600})`);
    const parent = next.dataset.parent && document.getElementById(next.dataset.parent);
    document.getElementById('selection-type').textContent = [next.dataset.kind, parent?.dataset.shortName].filter(Boolean).join('   /   ');
    // Fit the entire source label without clipping or shortening an attachment.
    const text = document.getElementById('selection-name');
    const words = next.dataset.name.split(/\s+/);
    text.replaceChildren();
    let span;
    function newLine(){
      span=document.createElementNS('http://www.w3.org/2000/svg','tspan');
      span.setAttribute('x','12');span.setAttribute('dy',text.childElementCount?'1.18em':'0');
      text.append(span);
    }
    newLine();
    for(const word of words){
      const before=span.textContent;
      span.textContent=before?before+' '+word:word;
      if(before && span.getComputedTextLength()>570){span.textContent=before;newLine();span.textContent=word;}
    }
    caption.setAttribute('visibility','visible');
    camera(box);
  }
  function target(event) {
    const el=event.target.closest?.('[data-viewbox]');
    return el && document.getElementById(el.id);
  }
  svg.addEventListener('click', event => {
    const node=target(event);
    if(node) select(node===active?null:node.id);
    else if(active)select(null);
  });
  svg.addEventListener('keydown', event => {
    if(event.key==='Escape' && active){event.preventDefault();select(null);return;}
    if(event.key==='Enter'||event.key===' '){
      const node=target(event);
      if(node){event.preventDefault();select(node===active?null:node.id);}
      else if(document.getElementById('overview-control').contains(event.target)){event.preventDefault();const previous=active;select(null);previous?.focus();}
    }
  });
  function fromHash(){
    let id;
    try {id=decodeURIComponent(location.hash.slice(1));} catch {return;}
    select(id || null);
  }
  window.addEventListener('hashchange',fromHash);
  if(location.hash)fromHash();
})();
