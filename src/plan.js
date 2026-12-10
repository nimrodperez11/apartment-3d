// Apartment plan. All sizes in cm. x = distance from the left wall, y = distance from the entrance wall.
// Copied unchanged from the original model (index.html), plus the bedroom column.
export const CEIL = 246;
export const T = 15; // wall thickness

// a: 'h' runs along x, 'v' runs along y. c: wall line. f..t: extent. n: side the thickness grows to.
// o: openings [start, end, bottom, top]. sp: splash-textured wall.
export const WALLS = [
  { a: 'h', c: 0, f: -15, t: 762, n: -1, o: [[164, 256, 0, 210]] },        // entrance wall, door 92
  { a: 'v', c: 0, f: -15, t: 638, n: -1, o: [[256, 392, 100, 202]] },      // left wall, window 136x102
  { a: 'h', c: 623, f: -15, t: 445, n: 1, o: [[123, 274, 105, 203]] },     // kitchen wall, window 151x98
  { a: 'v', c: 430, f: 0, t: 623, n: 1, o: [[0, 78, 0, 210]], sp: 1 },     // splash wall, 78 opening to the corridor
  { a: 'h', c: 623, f: 445, t: 762, n: 1, o: [[562, 667, 99, 202.5]] },    // bedroom window 105x103.5, sill 99
  { a: 'v', c: 747, f: -15, t: 638, n: 1, o: [] },
  { a: 'h', c: 203, f: 445, t: 747, n: -1, o: [[450, 542, 0, 210]] },      // bedroom door 92
  { a: 'v', c: 560, f: 0, t: 188, n: 1, o: [[8, 78, 0, 205]] }             // bathroom door (approx.)
];

// Bedroom column 20 x 22.5 on the bedroom's left wall (the splash wall), 115 from the north wall.
// Assumed: it sticks out 20 into the room and runs 22.5 along the wall, its north face 115 from the north wall.
export const PILLARS = [{ x0: 445, x1: 465, y0: 623 - 115 - 22.5, y1: 623 - 115 }];

export const ROOMS = [
  { n: 'סלון ומטבח', d: '430 × 623', x0: 0, y0: 0, x1: 430, y1: 623, lx: 215, ly: 300 },
  { n: 'חדר שינה', d: '302 × 420', x0: 445, y0: 203, x1: 747, y1: 623, lx: 596, ly: 400 },
  { n: 'מסדרון', d: 'משוער', x0: 445, y0: 0, x1: 560, y1: 188, lx: 502, ly: 120 },
  { n: 'שירותים ומקלחת', d: 'מידות משוערות', x0: 575, y0: 0, x1: 747, y1: 188, lx: 661, ly: 70 }
];

// Fixed items, locked by default.
export const DEF = [
  { n: 'ארונות מטבח + שיש', w: 167, d: 67, h: 90, e: 0, x: 206.5, y: 589.5, r: 0, c: '#f4f4f1', top: '#161616', k: 1, f: 1 },
  { n: 'תנור וכיריים', w: 60, d: 60, h: 90, e: 0, x: 320, y: 593, r: 0, c: '#3b3c3e', k: 1, f: 1 },
  { n: 'מקרר', w: 80, d: 70, h: 200, e: 0, x: 390, y: 588, r: 0, c: '#f7f7f5', k: 1, f: 1 },
  { n: 'ארון מטבח עליון', w: 80, d: 35, h: 70, e: 145, x: 75, y: 605.5, r: 0, c: '#f4f4f1', k: 1, f: 1 },
  { n: 'מזגן סלון', w: 90, d: 22, h: 30, e: 208, x: 198.5, y: 612, r: 0, c: '#e9e1cc', k: 1, f: 1 },
  { n: 'מזגן חדר שינה', w: 85, d: 22, h: 30, e: 208, x: 614.5, y: 612, r: 0, c: '#efefec', k: 1, f: 1 },
  { n: 'ארון חדר שינה', w: 200, d: 54, h: 225, e: 0, x: 647, y: 230, r: 0, c: '#8b6b42', k: 1, f: 1, s: 'wardrobe' },
  { n: 'ארון מעל הכיור', w: 60, d: 15, h: 65, e: 120, x: 610, y: 180.5, r: 0, c: '#dfe7ea', k: 1, f: 1 }
];

// Quick presets for the generic "add furniture" form: name, w, d, h, colour, elevation, shape
export const PRE = [
  ['ספה תלת', 210, 90, 85, '#5a6378', 0, 'sofa'], ['ספה פינתית', 260, 160, 85, '#5a6378', 0, 'sofa'],
  ['כורסה', 80, 80, 85, '#3f4a6b', 0, 'armchair'], ['שולחן סלון', 90, 50, 45, '#b08a5a', 0, 'table'],
  ['מזנון טלוויזיה', 180, 40, 50, '#a07a4f', 0, 'bench'], ['טלוויזיה 65"', 145, 8, 84, '#151515', 52, 'box'],
  ['שולחן אוכל', 140, 80, 75, '#eceae4', 0, 'table'], ['כיסא', 45, 50, 90, '#d8cdb8', 0, 'chair'],
  ['מיטה זוגית', 160, 200, 45, '#c9d2d8', 0, 'bed'], ['מיטה וחצי', 120, 190, 45, '#c9d2d8', 0, 'bed'],
  ['שידת לילה', 45, 40, 50, '#b08a5a', 0, 'drawers'], ['שולחן עבודה', 140, 70, 75, '#c9a878', 0, 'table'],
  ['ספרייה', 80, 30, 180, '#c9a878', 0, 'shelf'], ['שטיח', 200, 140, 1, '#b85c4a', 0, 'rug'],
  ['מערכת תופים', 160, 140, 110, '#7a2e2e', 0, 'box'], ['מכונת כביסה', 60, 60, 85, '#ffffff', 0, 'box']
];

export const SHAPES = [
  ['box', 'קופסה פשוטה'], ['sofa', 'ספה'], ['armchair', 'כורסה'], ['bed', 'מיטה'], ['mattress', 'מזרן'],
  ['drawers', 'שידה'], ['wardrobe', 'ארון בגדים'], ['shelf', 'ספרייה / מדפים'], ['bench', 'מזנון'],
  ['table', 'שולחן'], ['chair', 'כיסא'], ['rug', 'שטיח'], ['lamp', 'מנורה עומדת']
];
