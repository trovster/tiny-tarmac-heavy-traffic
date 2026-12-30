const FONT = 'font-family="Barlow, sans-serif" font-weight="900" font-style="italic"'
/** A waving chequered flag, 5 squares by 3: `at` is a point on the cloth, from 0 to 1 each way. */
const at = (u: number, v: number) => `${(-17 + 122 * u - 9 * v).toFixed(1)} ${(46 + 72 * v - 8 * Math.sin(2 * Math.PI * u)).toFixed(1)}`
const cloth = (u0: number, u1: number, v0: number, v1: number) => {
  const across = Array.from({ length: 9 }, (_, i) => u0 + (u1 - u0) * i / 8)
  return `M${[...across.map(u => at(u, v0)), ...across.reverse().map(u => at(u, v1))].join('L')}z`
}
const SQUARES = Array.from({ length: 15 }, (_, i) => [i % 5, Math.floor(i / 5)]).filter(([x, y]) => (x + y) % 2 === 0).map(([x, y]) => cloth(x / 5, (x + 1) / 5, y / 3, (y + 1) / 3)).join('')
const POLE = 'M-35 168L-16 42'
/** The Flat Out flag, the same on every game in the series. */
export const FLAG = `<path d="${POLE}" stroke="#1d1e23" stroke-width="18" stroke-linecap="round"/><path d="${POLE}" stroke="#7b8594" stroke-width="7" stroke-linecap="round"/>
    <path fill="#fff" d="${cloth(0, 1, 0, 1)}"/><path fill="#1d1e23" d="${SQUARES}"/><path fill="none" stroke="#1d1e23" stroke-width="7" stroke-linejoin="round" d="${cloth(0, 1, 0, 1)}"/>`
/** The app icon: the big red truck with nothing on the back but the flag, up on a kerb, about 260 × 200 from the origin. */
const CAB = 'M164 160V88q0-14 14-14h36q12 0 18 10l17 31 9 4q8 4 8 13v28z', BED = 'M-2 112h160v36H-2z'
export const ICON = `
  <g fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"><path d="M-6 184h272v26H-6z"/><path d="${CAB}"/><path d="${BED}"/><circle cx="50" cy="157" r="28"/><circle cx="210" cy="157" r="28"/><path transform="translate(44 -16) scale(1.06)" d="${cloth(0, 1, 0, 1)}"/><path d="M27 29L13 118" stroke-linecap="round"/></g>
  <g transform="translate(44 -16) scale(1.06)">${FLAG.replaceAll(POLE, 'M-30 134L-16 42')}</g>
  <g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">
    <path fill="#fff" d="M-6 184h272v26H-6z"/><path fill="#d8352c" stroke="none" d="M2 188h42v18H2zM88 188h42v18H88zM174 188h42v18h-42z"/><path fill="none" d="M-6 184h272v26H-6z"/>
    <path fill="#2f3138" d="M4 146h170v16H4z"/><path fill="#df3b30" d="${BED}"/><path stroke-width="6" d="M38 114v32M78 114v32M118 114v32"/>
    <path fill="#df3b30" d="${CAB}"/><path fill="#9fd0d8" d="M184 92h28q5 0 8 5l12 22h-48z"/><path fill="#fff6e4" stroke-width="6" d="M252 130h14v14h-14z"/>
    <circle cx="50" cy="157" r="28" fill="#2f3138"/><circle cx="210" cy="157" r="28" fill="#2f3138"/><circle cx="50" cy="157" r="11" fill="#f3ead6"/><circle cx="210" cy="157" r="11" fill="#f3ead6"/>
  </g>`
/** The title lockup: Tiny Tarmac's road-sign slabs with the Flat Out flag, and a plate for the game's name. */
export const LOGO = `<svg class="logo-art" viewBox="0 -4 1000 604" role="img" aria-label="Tiny Tarmac: Heavy Traffic">
  <g transform="rotate(-3 500 300)">
    <g fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round"><path d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/><g transform="translate(562 26)"><path d="${cloth(0, 1, 0, 1)}"/><path d="${POLE}" stroke-width="50" stroke-linecap="round"/></g><path d="M196 414h610l-14 102H182z"/></g>
    <path fill="#26272d" d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/>
    <path fill="#34353d" d="M66 372h880l-8 52H18l4-24z"/>
    <g fill="#f3ead6"><path d="M66 387h70l-2 12H64zM186 387h70l-2 12h-70zM306 387h70l-2 12h-70zM426 387h70l-2 12h-70zM546 387h70l-2 12h-70zM666 387h70l-2 12h-70zM786 387h70l-2 12h-70z"/></g>
    <g ${FONT}>
      <text x="92" y="190" font-size="156" fill="#ffbe3d" textLength="372" lengthAdjust="spacingAndGlyphs">TINY</text>
      <text x="58" y="364" font-size="216" fill="#fff" textLength="872" lengthAdjust="spacingAndGlyphs">TARMAC</text>
    </g>
    <g transform="translate(562 26)">${FLAG}</g>
    <path fill="#ffe066" stroke="#26272d" stroke-width="10" stroke-linejoin="round" d="M196 416h610l-14 100H182z"/>
    <text x="494" y="497" text-anchor="middle" ${FONT} font-size="90" fill="#26272d" textLength="520" lengthAdjust="spacingAndGlyphs">HEAVY TRAFFIC</text>
    <text x="494" y="578" text-anchor="middle" ${FONT} font-size="44" fill="#fff6e4" stroke="#26272d" stroke-width="14" stroke-linejoin="round" paint-order="stroke">The boxes are gone. The wobble isn’t.</text>
  </g></svg>`
