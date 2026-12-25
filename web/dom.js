// Making page elements. Every piece of text is added as text, never as HTML, so nothing copied from a posting can act
// as part of the page.

/** @returns {any} */
export const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

/**
 * Make an element: h('p', { class: 'quiet' }, 'Hello', child)
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {any[]} children
 * @returns {any}
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(9).filter((c) => c != null && c !== false));
  return el;
}

const ICONS = {
  today: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  jobs: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  board: 'M4 5h4.5v14H4zM10 5h4.5v9H10zM16 5h4v6h-4z',
  people:
    'M9 11.5a3 3 0 100-6 3 3 0 000 6zM3.5 19c.4-3.4 2.6-5 5.5-5s5.1 1.6 5.5 5M16.5 10.5a2.4 2.4 0 100-4.8M17 13.5c2 .2 3.3 1.6 3.5 4',
  companies: 'M5 20V5h9v15M14 10h5v10M3 20h18M8 9h3M8 13h3',
  setup: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM9 19.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  search: 'M10.5 16a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM15 15l4.5 4.5',
  resume: 'M7 4h7l4 4v12H7zM10 12h5M10 16h5',
  review: 'M12 3.5l7 3V12c0 4.5-3 7.3-7 8.8-4-1.5-7-4.3-7-8.8V6.5zM9 12l2.3 2.3 4-4.5',
  outreach: 'M4 6h16v11h-9l-4 3.5V17H4z',
  app: 'M5 12.5l4.5 4.5L19 7',
};
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
