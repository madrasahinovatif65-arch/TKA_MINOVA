'use strict';

const RASTER = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i;
const SVG_TAGS = new Set('svg g path rect circle ellipse line polyline polygon text tspan defs marker clipPath'.split(' '));
const NUMBER = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const LENGTH = new RegExp('^' + NUMBER + '(?:%|px)?$');
const LENGTH_ATTRIBUTES = new Set('x y x1 y1 x2 y2 cx cy r rx ry width height dx dy stroke-width font-size stroke-dashoffset refX refY markerWidth markerHeight opacity fill-opacity stroke-opacity stroke-miterlimit'.split(' '));
const FRAGMENT = /^url\(#[A-Za-z_][\w.-]{0,63}\)$/;
const PAINT = /^(?:#[\da-f]{3,8}|[a-z]{1,24}|rgba?\([\d.,%\s]+\)|hsla?\([\d.,%\s]+\))$/i;
const VALUES = {
  xmlns: /^http:\/\/www\.w3\.org\/2000\/svg$/,
  id: /^[A-Za-z_][\w.-]{0,63}$/,
  d: /^[Mm][MmZzLlHhVvCcSsQqTtAaEe\d+.,\s-]*$/,
  points: /^[\deE+.,\s-]+$/,
  'stroke-dasharray': /^(?:none|[\deE.,%\s+-]+)$/,
  transform: /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\deE+.,\s-]+\)[,\s]*)+$/,
  'clip-path': FRAGMENT, 'marker-start': FRAGMENT, 'marker-mid': FRAGMENT, 'marker-end': FRAGMENT,
  'font-family': /^[a-z\d ,_-]{1,100}$/i,
  'font-weight': /^(?:normal|bold|[1-9]00)$/,
  'font-style': /^(?:normal|italic|oblique)$/,
  'text-anchor': /^(?:start|middle|end)$/,
  'dominant-baseline': /^(?:auto|middle|central|hanging|alphabetic|text-bottom|text-top)$/,
  'stroke-linecap': /^(?:butt|round|square)$/,
  'stroke-linejoin': /^(?:miter|round|bevel)$/,
  'fill-rule': /^(?:nonzero|evenodd)$/,
  'clip-rule': /^(?:nonzero|evenodd)$/,
  'vector-effect': /^(?:none|non-scaling-stroke)$/,
  preserveAspectRatio: /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/,
  markerUnits: /^(?:strokeWidth|userSpaceOnUse)$/,
  clipPathUnits: /^(?:objectBoundingBox|userSpaceOnUse)$/,
  orient: new RegExp('^(?:auto|auto-start-reverse|' + NUMBER + ')$'),
};

function validSvgAttribute(name, value) {
  if (name === 'viewBox') {
    const parts = value.split(/[\s,]+/);
    if (parts.length !== 4 || parts.some((part) => !new RegExp('^' + NUMBER + '$').test(part) || !Number.isFinite(Number(part)))) return false;
    return Number(parts[2]) > 0 && Number(parts[3]) > 0;
  }
  if (name === 'fill' || name === 'stroke') return PAINT.test(value);
  if (LENGTH_ATTRIBUTES.has(name)) return LENGTH.test(value);
  return Object.hasOwn(VALUES, name) && VALUES[name].test(value);
}

// Parse only the static subset, fail closed on all other XML, and serialize the
// validated tokens. SVG is displayed as an image rather than injected into the DOM.
function sanitizeSvg(content) {
  if (typeof content !== 'string' || content.length > 100000 || !content.isWellFormed() || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(content)) return null;
  const input = content.trim();
  const token = /<\/?[A-Za-z][\w-]*(?:\s+[A-Za-z][\w-]*\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*\s*\/?\s*>|[^<]+/gy;
  const stack = [];
  const output = [];
  let pos = 0;
  while (pos < input.length) {
    const match = token.exec(input);
    if (!match) return null;
    pos = token.lastIndex;
    const item = match[0];
    if (!item.startsWith('<')) {
      if (!stack.length && item.trim()) return null;
      if (/&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-fA-F]{1,6});)/.test(item)) return null;
      output.push(item);
      continue;
    }
    const [, closing, name] = /^<(\/?)([A-Za-z][\w-]*)/.exec(item);
    if (!SVG_TAGS.has(name)) return null;
    if (closing) {
      if (!/^<\/[A-Za-z][\w-]*\s*>$/.test(item) || stack.pop() !== name) return null;
      output.push('</' + name + '>');
      continue;
    }
    const root = !stack.length;
    if (root ? name !== 'svg' || output.length > 0 : name === 'svg' || stack.length >= 40) return null;
    const attrs = new Map();
    for (const attr of item.matchAll(/\s+([A-Za-z][\w-]*)\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')/g)) {
      const value = (attr[2] ?? attr[3]).trim();
      if (attrs.has(attr[1]) || !validSvgAttribute(attr[1], value)) return null;
      attrs.set(attr[1], value);
    }
    if (root) {
      if (!attrs.has('viewBox')) return null;
      attrs.set('xmlns', 'http://www.w3.org/2000/svg');
    } else if (attrs.has('xmlns')) return null;
    const selfClosing = /\/\s*>$/.test(item);
    output.push('<' + name + [...attrs].map(([key, value]) => ' ' + key + '="' + value + '"').join('') + (selfClosing ? '/>' : '>'));
    if (!selfClosing) stack.push(name);
  }
  return !stack.length && output.length ? output.join('') : null;
}

function safeMedia(media) {
  if (!media || typeof media !== 'object' || typeof media.alt !== 'string' || !media.alt.trim() || media.alt.length > 1000) return null;
  if (typeof media.content !== 'string') return null;
  const content = media.type === 'svg' ? sanitizeSvg(media.content)
    : media.type === 'image' && media.content.length <= 600000 && RASTER.test(media.content) ? media.content : null;
  return content ? { type: media.type, content, alt: media.alt.trim() } : null;
}

// Keep only exact, attribute-free notation tags. Escape all other text.
function mathMarkup(value) {
  return String(value ?? '').split(/(<\/?(?:sup|sub|strong|em|span)>|<br\s*\/?>)/gi)
    .map((part, index) => index % 2 ? part.toLowerCase()
      : part.replace(/&(?!amp;|lt;|gt;|quot;|apos;|nbsp;|#\d{1,7};|#x[\da-f]{1,6};)|[<>]/gi, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]))
    .join('');
}

module.exports = { safeMedia, sanitizeSvg, mathMarkup };
