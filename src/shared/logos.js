// The logos as SVG text: Rolimon's (RB.ICON_ROLIMONS), RoUtility's (RB.ICON_ROUTILITY) and the USD sign (RB.ICON_USD).

// In detail:
//
// Used by the pages' scripts and the pop-up (src/popup/popup.html): Rolimon's logo and RoUtility's R, in currentColor
// (white in Rolimon's top bar: src/rolimons/values/values-switch.js), and the USD's coin (src/rolimons/values/usd.js: a
// player's stats, an item's USD box), grey as Rolimon's own stat icons.
var RB = globalThis.RB || (globalThis.RB = {});

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.ICON_ROLIMONS =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="5.54 0 64 64" aria-hidden="true">' + // (its shape centred: it spans x 15.16 to 59.92)
  '<path d="M59.92 23.34 15.16 2v19.21l5.77-2.75 10.23 4.87-16 7.63V46.1L48.53 62 28.05 38.55l31.87-15.2Z" fill="currentColor"/></svg>';
RB.ICON_ROUTILITY =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" aria-hidden="true">' +
  '<path d="M5.62 4.1L5.12 4.28L4.45 4.88L4.13 5.5L4.03 6.25L4.04 53.62L4.34 54.88L5.25 55.66L6.38 55.86L17.62 55.84L18.5 55.63' +
  'L19.39 54.88L19.68 53.75L19.68 21.88L19.86 21L21 19.86L22 19.68L38.12 19.69L39 19.94L40.04 21L40.18 22L40.01 22.88L39.23 23.75' +
  'L38.38 24.13L24.21 24.25L24.21 35.25L29.66 40.75L47.54 58.62L48.75 59.65L49.88 59.87L51 59.49L59.5 51L59.9 49.75L59.5 48.41' +
  'L51.39 40.12L51.62 39.81L54 39.76L54.85 39.5L55.42 39L55.84 37.75L55.86 6.25L55.67 5.25L55.38 4.78L54.62 4.2L53.62 4.03Z" fill="currentColor"/></svg>';
RB.ICON_USD =
  '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" width="2em" height="2em" preserveAspectRatio="xMidYMid meet" viewBox="0 0 24 24"' +
  ' fill="none" stroke="#7a8288">' +
  '<circle cx="12" cy="12" r="8.65" stroke-width="1.5"/>' +
  '<circle cx="12" cy="12" r="9.85" stroke-width="1.1" pathLength="64" stroke-dasharray="1.1 .9" stroke-dashoffset=".55"/>' +
  '<g stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.3v11.4"/>' +
  '<path d="M14.852 9.148C14.418 8.218 13.364 7.66 12 7.66c-1.612 0-2.852.93-2.852 2.17 0 2.852 5.704 1.488 5.704 4.34 0 1.24-1.24 2.17-2.852 2.17-1.426 0-2.542-.62-2.976-1.612"/></g></svg>';
});
