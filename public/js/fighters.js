// Original fighter artwork drawn as inline SVG. Colors come from CSS variables
// (see .fighter.viper / .fighter.titan in styles.css) so each fighter is distinct.
// Fighters face right (+x); the right-hand slot is mirrored with CSS.

export const FIGHTERS = {
  a: { variant: 'viper', title: 'Neon Viper' },
  b: { variant: 'titan', title: 'Solar Titan' }
};

const ACCESSORIES = {
  // Viper: swept-back headband tails and a visor spike
  viper: `
    <path class="c-accent" d="M84 62 C60 56 44 66 30 84 C48 80 62 80 84 76 Z"/>
    <path class="c-accent" d="M84 70 C64 72 52 88 44 108 C60 98 72 94 86 88 Z"/>
    <polygon class="c-trim" points="100,30 110,8 120,30"/>`,
  // Titan: horned helmet and big shoulder pad
  titan: `
    <polygon class="c-trim" points="86,52 70,20 98,40"/>
    <polygon class="c-trim" points="134,52 150,20 122,40"/>
    <circle class="c-accent" cx="148" cy="124" r="20"/>
    <circle class="c-accent" cx="72" cy="124" r="16"/>`
};

/**
 * @param {'viper'|'titan'} variant
 * @param {{bust?: boolean}} [opts] bust=true crops to head and shoulders for avatars
 */
export function fighterSVG(variant, opts = {}) {
  const viewBox = opts.bust ? '40 0 140 150' : '0 0 220 320';
  return `
<svg class="fighter-svg" viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">
  <ellipse class="shadow" cx="110" cy="306" rx="70" ry="9"/>
  <g class="body">
    <g class="leg leg-back">
      <rect class="c-dark" x="82" y="190" width="28" height="98" rx="9"/>
      <rect class="c-trim" x="74" y="282" width="46" height="20" rx="7"/>
    </g>
    <g class="leg leg-front">
      <rect class="c-main" x="112" y="190" width="28" height="98" rx="9"/>
      <rect class="c-trim" x="106" y="282" width="50" height="20" rx="7"/>
    </g>
    <g class="arm arm-back">
      <rect class="c-dark" x="58" y="116" width="22" height="72" rx="11"/>
      <circle class="c-trim" cx="69" cy="192" r="14"/>
    </g>
    <rect class="c-main" x="72" y="104" width="76" height="96" rx="18"/>
    <rect class="c-dark" x="72" y="186" width="76" height="14" rx="4"/>
    <rect class="c-trim" x="102" y="184" width="16" height="18" rx="3"/>
    <polygon class="c-trim" points="110,122 116,136 131,137 119,146 123,160 110,152 97,160 101,146 89,137 104,136"/>
    <rect class="c-main" x="84" y="44" width="52" height="58" rx="18"/>
    <rect class="visor" x="98" y="62" width="40" height="18" rx="7"/>
    <rect class="eye" x="116" y="67" width="16" height="7" rx="3"/>
    <rect class="c-dark" x="100" y="90" width="22" height="5" rx="2.5"/>
    ${ACCESSORIES[variant] || ''}
    <g class="arm arm-front">
      <rect class="c-main" x="138" y="116" width="22" height="72" rx="11"/>
      <circle class="c-trim" cx="149" cy="192" r="15"/>
    </g>
  </g>
</svg>`;
}
