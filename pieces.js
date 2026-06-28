// Original SVG chess piece set, drawn from scratch as clean filled silhouettes
// in the traditional Staunton proportions (a generic, uncopyrightable convention
// shared by virtually every chess set). No specific copyrighted artwork is copied.
//
// ---------------------------------------------------------------------------
// CUSTOM ASSETS
// Drop your own images in the same folder as index.html, named exactly:
//   White pieces: wK.png  wQ.png  wR.png  wB.png  wN.png  wP.png
//   Black pieces: bK.png  bQ.png  bR.png  bB.png  bN.png  bP.png
//   Board:        board.png   (a single image of the full 8x8 board)
// Any file that's present is used automatically; any file that's missing
// falls back to the built-in SVG art (or the default board colors) below.
// Other image extensions (.jpg, .jpeg, .webp, .gif) are also auto-detected.
// ---------------------------------------------------------------------------

const PIECE_SVGS = {
  wP: pieceSVG('w', pawnPath()),
  wR: pieceSVG('w', rookPath()),
  wN: pieceSVG('w', knightPath()),
  wB: pieceSVG('w', bishopPath()),
  wQ: pieceSVG('w', queenPath()),
  wK: pieceSVG('w', kingPath()),
  bP: pieceSVG('b', pawnPath()),
  bR: pieceSVG('b', rookPath()),
  bN: pieceSVG('b', knightPath()),
  bB: pieceSVG('b', bishopPath()),
  bQ: pieceSVG('b', queenPath()),
  bK: pieceSVG('b', kingPath()),
};

// ---------------------------------------------------------------------------
// Asset detection: probe for each custom file once at startup. Results are
// cached in CUSTOM_PIECE_URLS / CUSTOM_BOARD_URL, and ASSET_READY resolves
// once every probe has finished (success or fail) so app.js can wait for it
// before the first render.
// ---------------------------------------------------------------------------

const PIECE_KEYS = ['wK','wQ','wR','wB','wN','wP','bK','bQ','bR','bB','bN','bP'];
const IMAGE_EXTENSIONS = ['png','jpg','jpeg','webp','gif'];

const CUSTOM_PIECE_URLS = {};   // e.g. CUSTOM_PIECE_URLS.wK = 'wK.png' if found
let CUSTOM_BOARD_URL = null;    // e.g. 'board.png' if found

function probeImage(url){
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

async function probeFirstExisting(baseName){
  for (const ext of IMAGE_EXTENSIONS){
    const url = `${baseName}.${ext}`;
    if (await probeImage(url)) return url;
  }
  return null;
}

const ASSET_READY = (async () => {
  const piecePromises = PIECE_KEYS.map(async key => {
    const url = await probeFirstExisting(key);
    if (url) CUSTOM_PIECE_URLS[key] = url;
  });
  const boardPromise = (async () => {
    const url = await probeFirstExisting('board');
    if (url) CUSTOM_BOARD_URL = url;
  })();
  await Promise.all([...piecePromises, boardPromise]);
})();

// Returns the HTML markup to render a given piece (e.g. "wK"): a custom
// <img> tag if that piece's image was found, otherwise the built-in SVG.
function getPieceMarkup(colorType){
  const url = CUSTOM_PIECE_URLS[colorType];
  if (url){
    return `<img src="${url}" alt="${colorType}" draggable="false">`;
  }
  return PIECE_SVGS[colorType];
}

function pieceSVG(color, innerMarkup){
  const fill = color === 'w' ? 'var(--white-piece-fill)' : 'var(--black-piece-fill)';
  const stroke = color === 'w' ? 'var(--white-piece-stroke)' : 'var(--black-piece-stroke)';
  return `<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">
    <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd">
      ${innerMarkup}
    </g>
  </svg>`;
}

function pawnPath(){
  return `
    <path d="M22.5 9.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 1 0 0-9z"/>
    <path d="M19 21.5c-1.8 1.3-3 3.4-3 5.8 0 2 .8 3.7 2.1 5-2.6 1.3-4.4 3.9-4.6 6.9h18c-.2-3-2-5.6-4.6-6.9 1.3-1.3 2.1-3 2.1-5 0-2.4-1.2-4.5-3-5.8" fill="none" stroke="none"/>
    <path d="M22.5 14.7c2.6 0 4.8 1.4 6 3.5.5.9.8 2 .8 3.1 0 2-.9 3.8-2.4 5 2.7 1.3 4.6 4 4.8 7.2H13.3c.2-3.2 2.1-5.9 4.8-7.2-1.5-1.2-2.4-3-2.4-5 0-1.1.3-2.2.8-3.1 1.2-2.1 3.4-3.5 6-3.5z"/>
    <rect x="12" y="36" width="21" height="4.5" rx="1.2"/>
  `;
}

function rookPath(){
  return `
    <path d="M10.5 9h4.5v4.5h-4.5z"/>
    <path d="M20.5 9h4v4.5h-4z"/>
    <path d="M30 9h4.5v4.5h-4.5z"/>
    <path d="M10 14.5h25v4l-2 2v15h2.5v4.5h-26V35.5H12v-15l-2-2z"/>
    <path d="M14 20.5h17" fill="none" stroke-width="1.5" opacity=".0"/>
    <path d="M13.5 20.5h18v2.5h-18z" fill="${'rgba(0,0,0,0)'}" stroke="none"/>
    <rect x="9.5" y="40" width="26" height="3.2" rx="1"/>
  `;
}

function knightPath(){
  // Profile horse head facing left, built from a simple deliberate point path:
  // snout (left) -> forehead -> ear -> mane (right edge, jagged) -> chest -> jaw -> back to snout.
  return `
    <path d="M10 23
             C10 20.5 11 18.7 12.6 17.4
             C12.1 16.3 12.3 15 13.2 14.1
             C14.1 13.2 15.4 13 16.5 13.5
             C17.3 11 19.2 9 21.7 8.1
             C21.2 7.1 21.4 5.9 22.3 5.1
             C23.3 4.2 24.8 4.3 25.6 5.3
             C26.2 6 26.3 6.9 25.9 7.7
             C28.7 8.5 31 10.5 32.2 13.2
             L29.5 14.3
             L33 15.8
             L30 17.7
             L33.5 19.8
             L29.8 21.1
             C30.6 22.7 31 24.5 31 26.4
             C31 28.7 30.3 30.8 29 32.5
             C28.2 33.6 28.4 34.9 29.5 35.7
             L29.9 36
             L15 36
             C14.6 33.7 15.4 31.9 17.2 30.8
             C18 30.3 18.3 29.4 17.9 28.5
             C17.4 27.4 16.1 27 15 27.6
             C14.2 28 13.7 28.8 13.6 29.7
             C12.2 28.7 11.5 27 11.8 25.3
             C10.7 25 10 24.1 10 23 Z"/>
    <path d="M24.3 11.3a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 1 1 0-2.6z" fill="var(--black-piece-stroke)" stroke="none"/>
    <path d="M13.6 19.6c1.1-.5 2.3-.3 3.1.5" fill="none" stroke-width="1.1"/>
    <path d="M15 36c-.3-2.7 1.1-4.5 3.2-5.2h8.7c2.1.7 3.5 2.5 3.2 5.2z"/>
    <rect x="12.8" y="36" width="19.6" height="3.4" rx="1"/>
    <rect x="11.2" y="39.4" width="22.8" height="3" rx="1"/>
  `;
}

function bishopPath(){
  return `
    <path d="M22.5 5.3a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 1 0 0-4.6z"/>
    <path d="M22.5 10.8c-1.6 1.2-2.7 2.3-2.7 3.8 0 .9.4 1.6 1 2.2-3.6 2.2-6.3 6.5-6.3 11.7 0 2.1.5 4 1.2 5.7h13.6c.7-1.7 1.2-3.6 1.2-5.7 0-5.2-2.7-9.5-6.3-11.7.6-.6 1-1.3 1-2.2 0-1.5-1.1-2.6-2.7-3.8zM22.5 18.1l3.2 3.2-3.2 3.2-3.2-3.2z"/>
    <path d="M16.2 33.5c2-1.2 4-1.8 6.3-1.8s4.3.6 6.3 1.8c-.2 1.6-1.6 2.8-3.3 2.8h-6c-1.7 0-3.1-1.2-3.3-2.8z"/>
    <rect x="13.5" y="37.3" width="18" height="3" rx="1"/>
    <rect x="11.5" y="40.3" width="22" height="3" rx="1"/>
  `;
}

function queenPath(){
  return `
    <circle cx="8.5" cy="8.5" r="2.3"/>
    <circle cx="16" cy="6" r="2.3"/>
    <circle cx="22.5" cy="5" r="2.5"/>
    <circle cx="29" cy="6" r="2.3"/>
    <circle cx="36.5" cy="8.5" r="2.3"/>
    <path d="M9 11.5l2.5 16h22l2.5-16-6.5 6.2-2.8-10.3-2.2 10.8-2.5-10.8-2.2 10.8-2.8-10.8z"/>
    <path d="M14 30.5h17v2.7h-17z"/>
    <path d="M13 36c2.4-1.4 5.8-2.2 9.5-2.2s7.1.8 9.5 2.2c.3 1.5-.8 2.9-2.4 2.9H15.4c-1.6 0-2.7-1.4-2.4-2.9z"/>
    <rect x="11.5" y="40" width="22" height="3.3" rx="1"/>
  `;
}

function kingPath(){
  return `
    <rect x="21.3" y="2" width="2.4" height="6.5"/>
    <rect x="18.8" y="4.2" width="7.4" height="2.3"/>
    <path d="M22.5 11a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 1 0 0-5.2z"/>
    <path d="M16 19c2-1 4.2-1.5 6.5-1.5s4.5.5 6.5 1.5l-1.6 6.5c-1.6-.6-3.2-.9-4.9-.9s-3.3.3-4.9.9z"/>
    <path d="M14.8 25.8c2.4 9-.5 9-.5 9h16.4s-2.9 0-.5-9c-2.5-1-5-1.5-7.7-1.5s-5.2.5-7.7 1.5z"/>
    <rect x="14.5" y="34.5" width="16" height="3.6" rx="1"/>
    <path d="M12.5 38.3c2.8-1.4 6.2-2.1 10-2.1s7.2.7 10 2.1c.3 1.6-.7 3-2.3 3H14.8c-1.6 0-2.6-1.4-2.3-3z"/>
    <rect x="10.5" y="41.3" width="24" height="2.9" rx="1"/>
  `;
}
