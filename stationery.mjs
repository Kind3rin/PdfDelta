// The four drawings are also used as the visual cues for common actions.
// Each page has a separate transform so its motion follows the tool.
const sheet = `
  <path fill="#fffdf7" stroke="#1b15251c" stroke-width=".8" d="M3 0h25l10 10v37q0 3-3 3H3q-3 0-3-3V3q0-3 3-3Z"/>
  <path fill="currentColor" opacity=".35" d="M28 0v7q0 3 3 3h7Z"/>
  <path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.4" d="M7 12h11m-11 7h23M7 25h23m-23 6h13"/>
`;
const art = {
  merge: `
    <g class="paper-back"><g transform="translate(9 9) rotate(-13 19 25)">
      <rect width="38" height="50" rx="3" fill="currentColor"/>
      <path d="M7 11h20M7 17h15M7 23h18" stroke="white" opacity=".7" stroke-width="2.2" stroke-linecap="round"/>
    </g></g>
    <g transform="translate(28 9) rotate(9 19 25)">${sheet}</g>
    <g class="paper-front">
      <circle cx="62" cy="48" r="13" fill="currentColor"/>
      <path d="M56 48h12m-6-6v12" fill="none" stroke="white" stroke-linecap="round" stroke-width="3.1"/>
    </g>`,
  split: `
    <g class="paper-back"><g transform="translate(8 11) rotate(-8 15 24)">
      <rect width="29" height="47" rx="3" fill="currentColor"/>
      <path d="M6 10h10M6 17h17M6 24h16M6 31h9" fill="none" stroke="white" stroke-linecap="round" stroke-width="2.6"/>
    </g></g>
    <g class="paper-front"><g transform="translate(47 11) rotate(9 15 24)">
      <rect width="29" height="47" rx="3" fill="#fffdf7" stroke="#1b15251c"/>
      <path d="M6 10h10M6 17h17M6 24h16M6 31h9" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.6"/>
    </g></g>
    <path d="M42 2v64" stroke="currentColor" stroke-dasharray="3 5" stroke-width="2.4" stroke-linecap="round"/>`,
  'compress-scan': `
    <g transform="translate(23 9)">${sheet}</g>
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.3">
      <path class="paper-back" d="M9 5l14 14m-12 0h12V7M9 63l14-14m-12 0h12v12"/>
      <path class="paper-front" d="M75 5 61 19m12 0H61V7m14 56L61 49m12 0H61v12"/>
    </g>`,
  'edit-pdf': `
    <g transform="translate(15 8) rotate(-9 19 25)">
      ${sheet}
      <path d="M6 43q12-14 8-3t5 0q1 6 10 1" stroke="#37251e" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    </g>
    <g class="paper-front"><g transform="translate(63 3) rotate(32)">
      <rect width="12" height="47" rx="3" fill="currentColor"/>
      <path d="M0 10h4v36H0Z" fill="#fff" opacity=".28"/>
      <path d="M8 10h4v36H8Z" fill="#35190d" opacity=".2"/>
      <path d="M0 45h12L6 60Z" fill="#eaa766"/>
      <path d="M3.3 53h5.4L6 60ZM0 5h12v6H0Z" fill="#352b29"/>
    </g></g>`,
};
export function stationery(id) {
  if (!Object.hasOwn(art, id)) return '';
  return `<svg class="stationery" viewBox="0 0 84 68" aria-hidden="true">${art[id]}</svg>`;
}
