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
/** The app icon: Nigel, the whole lorry, with the flag up behind the trailer and the wheels on a kerb, about 280 × 200 from the origin. */
const CAB = 'M178 156V66h14q26 4 40 24 10 0 13 9l13 34v23z', BOX = 'M-8 56h172v86H-8z', WHEELS = [20, 66, 150, 220]
const wheels = (r: number, fill = '') => WHEELS.map(x => `<circle cx="${x}" cy="163" r="${r}"${fill && ` fill="${fill}"`}/>`).join('')
/** The lorry on its own, without the flag or the ground, and the white border that goes behind it: for the icon and the logo. */
const CAR = `<g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">
    <path fill="#2f3138" d="M-2 142h250v16H-2z"/><path fill="#fff6e4" d="${BOX}"/><path fill="#ffc23d" stroke-width="6" d="M-8 56h172v15H-8zM-8 122h172v20H-8z"/>
    <path fill="#ffc23d" d="${CAB}"/><path stroke-width="6" d="M182 90h50"/><path fill="#9fd0d8" stroke-width="7" d="M196 102h36l9 24h-45z"/><path fill="#fff6e4" stroke-width="6" d="M240 144h24v14h-24z"/>
    ${wheels(22, '#2f3138')}${wheels(8, '#f3ead6')}
  </g>`
const OUTLINE = `<path d="${CAB}"/><path d="${BOX}"/>${wheels(22)}`
export const ICON = `
  <g fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"><path d="M-6 184h272v26H-6zM20 150h200v35H20z"/>${OUTLINE}<path transform="translate(44 -58) scale(1.06)" d="${cloth(0, 1, 0, 1)}"/><path d="M27 -13L18 50" stroke-linecap="round"/></g>
  <g transform="translate(44 -58) scale(1.06)">${FLAG.replaceAll(POLE, 'M-30 134L-16 42')}</g>
  <g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">
    <path fill="#fff" d="M-6 184h272v26H-6z"/><path fill="#d8352c" stroke="none" d="M2 188h42v18H2zM88 188h42v18H88zM174 188h42v18h-42z"/><path fill="none" d="M-6 184h272v26H-6z"/>
  </g>
  ${CAR}`
/** Where they stand on the logo: the flag is in the same place on every Flat Out game, and stays inside the end of the slab under it. */
const CAR_AT = 'translate(546 16) scale(.978)', FLAG_AT = 'translate(860 34) scale(.95)'
/** The tagline, and again with a narrower outline: the wide one alone leaves see-through specks inside letters like o. */
const outlined = (text: string) => text + text.replace('stroke-width="14"', 'stroke-width="7"')
/** The title lockup: Tiny Tarmac's road-sign slabs with the car and the Flat Out flag, and a plate for the game's name. */
export const LOGO = `<svg class="logo-art" viewBox="0 -4 1000 604" role="img" aria-label="Tiny Tarmac: Heavy Traffic">
  <g transform="rotate(-3 500 300)">
    <g fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round"><path d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/><g transform="${FLAG_AT}"><path d="${cloth(0, 1, 0, 1)}"/><path d="${POLE}" stroke-width="50" stroke-linecap="round"/></g><g transform="${CAR_AT}">${OUTLINE}<path d="M20 150h200v35H20z"/></g><path d="M196 414h610l-14 102H182z"/></g>
    <path fill="#26272d" d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/>
    <path fill="#34353d" d="M66 372h880l-8 52H18l4-24z"/>
    <g fill="#f3ead6"><path d="M66 387h70l-2 12H64zM186 387h70l-2 12h-70zM306 387h70l-2 12h-70zM426 387h70l-2 12h-70zM546 387h70l-2 12h-70zM666 387h70l-2 12h-70zM786 387h70l-2 12h-70z"/></g>
    <g ${FONT}>
      <text x="92" y="190" font-size="156" fill="#ffbe3d" textLength="372" lengthAdjust="spacingAndGlyphs">TINY</text>
      <text x="58" y="364" font-size="216" fill="#fff" textLength="872" lengthAdjust="spacingAndGlyphs">TARMAC</text>
    </g>
    <g transform="${FLAG_AT}">${FLAG}</g>
    <g transform="${CAR_AT}">${CAR}</g>
    <path fill="#ffe066" stroke="#26272d" stroke-width="10" stroke-linejoin="round" d="M196 416h610l-14 100H182z"/>
    <text x="494" y="497" text-anchor="middle" ${FONT} font-size="90" fill="#26272d" textLength="520" lengthAdjust="spacingAndGlyphs">HEAVY TRAFFIC</text>
    ${outlined(`<text x="494" y="578" text-anchor="middle" ${FONT} font-size="44" fill="#fff6e4" stroke="#26272d" stroke-width="14" stroke-linejoin="round" paint-order="stroke">The boxes are gone. The wobble isn’t.</text>`)}
  </g></svg>`
