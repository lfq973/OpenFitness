// Use explicit registry membership to keep plan identifiers out of arbitrary paths.
(() => {
  'use strict';
  const names = new Set(window.Motion?.ids || []);
  const anatomy = new Set((window.OFAnatomy?.ids || []).map(key => 'anatomy:' + key));
  const ids = Object.freeze([...names, ...anatomy]);
  function poster(id) {
    if (names.has(id)) return 'motion/posters/' + id + '.webp';
    if (anatomy.has(id)) return 'anatomy/full3d-' + id.slice(8) + '-poster.png';
    return '';
  }
  function mount(el,id,options) {
    if (anatomy.has(id)) return window.OFAnatomy.mount(el,id.slice(8),options);
    if (names.has(id)) return window.Motion.mount(el,id,options);
    throw new Error('No local animation registered for this ID');
  }
  window.OFMotion = Object.freeze({ids,mount,poster});
})();
