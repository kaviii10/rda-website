/* Christmas scene: a little kid opens an RDA timber door and waves. Original artwork, drawn in SVG.
   Used by app.js. Motion is in site.css (door swing, wave, snow) and stops for "reduce motion". */
window.RDA_XMAS = function (where, still) {
  'use strict';
  var flakes = '';
  for (var i = 0; i < 14; i++) flakes += '<i class="xs-flake f' + i + '"></i>';
  var back =
    '<svg class="xs-back" viewBox="0 0 200 250" aria-hidden="true">' +
    '<defs>' +
    '<linearGradient id="xsSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1b3a"/><stop offset="1" stop-color="#26345e"/></linearGradient>' +
    '<linearGradient id="xsWarm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffdf9a"/><stop offset=".6" stop-color="#f6b25a"/><stop offset="1" stop-color="#e48a3a"/></linearGradient>' +
    '<radialGradient id="xsLamp"><stop offset="0" stop-color="#ffe7a8" stop-opacity=".9"/><stop offset="1" stop-color="#ffe7a8" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="xsSpill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd98a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></linearGradient>' +
    '<pattern id="xsBrick" width="20" height="10" patternUnits="userSpaceOnUse"><rect width="20" height="10" fill="#8a4b34"/><path d="M0 9.5h20M10 0v4.5M0 4.5h20M0 4.5v5M20 4.5v5" stroke="#6e3a28" stroke-width="1"/></pattern>' +
    '<clipPath id="xsRoom"><rect x="60" y="72" width="80" height="138"/></clipPath>' +
    '</defs>' +
    '<rect width="200" height="250" fill="url(#xsSky)"/>' +
    '<g fill="#fff" opacity=".8"><circle cx="20" cy="14" r="1"/><circle cx="64" cy="8" r=".8"/><circle cx="150" cy="12" r="1.1"/><circle cx="182" cy="30" r=".8"/></g>' +
    // house wall and roof eave with snow
    '<rect x="0" y="34" width="200" height="186" fill="url(#xsBrick)"/>' +
    '<path d="M-6 30 L206 30 L206 40 L-6 40 Z" fill="#3b2418"/>' +
    '<path d="M-6 31c10-8 22-6 30-2 8-6 20-6 28 0 9-6 21-5 29 0 8-6 21-6 30 0 8-5 20-6 29 0 9-6 22-5 30 1 6-4 12-4 16-2v-6H-6z" fill="#f4f8ff"/>' +
    // fairy lights along the eave
    '<path d="M0 42 Q 25 52 50 42 T 100 42 T 150 42 T 200 42" fill="none" stroke="#2b2b2b" stroke-width="1"/>' +
    '<g><circle cx="12" cy="46" r="3" fill="#ff6b5e"/><circle cx="37" cy="47" r="3" fill="#ffd75e"/><circle cx="62" cy="46" r="3" fill="#7fd3ff"/><circle cx="87" cy="46" r="3" fill="#b6f28a"/><circle cx="112" cy="46" r="3" fill="#ff6b5e"/><circle cx="137" cy="47" r="3" fill="#ffd75e"/><circle cx="162" cy="46" r="3" fill="#7fd3ff"/><circle cx="187" cy="46" r="3" fill="#b6f28a"/></g>' +
    // lit room behind the door (everything inside is trimmed to the doorway)
    '<g clip-path="url(#xsRoom)">' +
    '<rect x="60" y="72" width="80" height="138" fill="url(#xsWarm)"/>' +
    '<path d="M62 80 Q 80 88 100 80 T 138 80" fill="none" stroke="#7a4a20" stroke-width=".8"/>' +
    '<g><circle cx="70" cy="83" r="1.8" fill="#ff6b5e"/><circle cx="84" cy="85" r="1.8" fill="#4caf50"/><circle cx="100" cy="81" r="1.8" fill="#ffeb3b"/><circle cx="116" cy="85" r="1.8" fill="#42a5f5"/><circle cx="130" cy="82" r="1.8" fill="#ff6b5e"/></g>' +
    // christmas tree inside, right
    '<g><path d="M128 122 L146 150 L110 150 Z M128 138 L150 170 L106 170 Z M128 156 L154 192 L102 192 Z" fill="#2e7d3e"/>' +
    '<rect x="124" y="192" width="8" height="10" fill="#6d4c41"/>' +
    '<path d="M128 114 l2.4 5 5.4.6-4 3.7 1.1 5.3-4.9-2.7-4.9 2.7 1.1-5.3-4-3.7 5.4-.6z" fill="#ffd54f"/>' +
    '<circle cx="122" cy="146" r="2" fill="#e53935"/><circle cx="134" cy="160" r="2" fill="#ffd54f"/><circle cx="118" cy="178" r="2" fill="#42a5f5"/><circle cx="140" cy="184" r="2" fill="#e53935"/><circle cx="128" cy="170" r="2" fill="#fff"/></g>' +
    // floor inside
    '<rect x="60" y="202" width="80" height="8" fill="#b8733a"/>' +
    // the kid
    '<g class="xs-kid">' +
    '<ellipse cx="91" cy="207" rx="7" ry="3.6" fill="#6d4c41"/><ellipse cx="107" cy="207" rx="7" ry="3.6" fill="#6d4c41"/>' +
    '<path d="M84 165 Q84 152 99 152 Q114 152 114 165 L116 200 Q99 206 82 200 Z" fill="#d32f2f"/>' +
    '<path d="M82 199 Q99 205 116 199 L116 203 Q99 209 82 203 Z" fill="#fff"/>' +
    '<circle cx="99" cy="168" r="1.6" fill="#fff"/><circle cx="99" cy="178" r="1.6" fill="#fff"/><circle cx="99" cy="188" r="1.6" fill="#fff"/>' +
    '<path d="M86 160 Q80 175 82 186" fill="none" stroke="#d32f2f" stroke-width="7" stroke-linecap="round"/><circle cx="82" cy="188" r="4.4" fill="#f6d0b1"/>' +
    // head
    '<circle cx="99" cy="134" r="22" fill="#f6d0b1"/>' +
    '<path d="M77 132 Q76 110 99 109 Q122 110 121 132 Q117 121 110 119 Q108 126 101 124 Q100 119 96 121 Q92 127 85 124 Q83 129 77 132 Z" fill="#5a3825"/>' +
    '<ellipse cx="90.5" cy="136" rx="4.2" ry="5.6" fill="#2b1a12"/><ellipse cx="107.5" cy="136" rx="4.2" ry="5.6" fill="#2b1a12"/>' +
    '<circle cx="89" cy="133.6" r="1.7" fill="#fff"/><circle cx="106" cy="133.6" r="1.7" fill="#fff"/><circle cx="91.8" cy="138.4" r=".8" fill="#fff"/><circle cx="108.8" cy="138.4" r=".8" fill="#fff"/>' +
    '<ellipse cx="84.5" cy="143.5" rx="4" ry="2.4" fill="#ff8a80" opacity=".6"/><ellipse cx="113.5" cy="143.5" rx="4" ry="2.4" fill="#ff8a80" opacity=".6"/>' +
    '<path d="M94.5 144 Q99 150 103.5 144 Z" fill="#b23a3a"/>' +
    // santa hat
    '<path d="M78 119 Q86 92 108 94 Q124 96 128 110 Q120 104 114 108 Q118 113 120 119 Z" fill="#d32f2f"/>' +
    '<path d="M76 117 Q99 109 122 117 L122 123 Q99 115 76 123 Z" fill="#fff"/>' +
    '<circle cx="129" cy="111" r="5" fill="#fff"/>' +
    '</g>' +
    // waving arm (moves)
    '<g class="xs-arm"><path d="M112 160 Q122 150 126 136" fill="none" stroke="#d32f2f" stroke-width="7" stroke-linecap="round"/><circle cx="127" cy="132" r="4.6" fill="#f6d0b1"/></g>' +
    '</g>' +
    // door frame, step, light spill, snow ground, mat, lamp
    '<path d="M54 66 H146 V212 H140 V72 H60 V212 H54 Z" fill="#3b2418"/>' +
    '<rect x="50" y="210" width="100" height="6" fill="#9e9e9e"/>' +
    '<path class="xs-spill" d="M60 216 L140 216 L172 250 L28 250 Z" fill="url(#xsSpill)"/>' +
    '<path d="M0 222 Q30 214 60 220 Q100 226 140 220 Q170 214 200 222 V250 H0 Z" fill="#eef3fb"/>' +
    '<rect x="74" y="216" width="52" height="10" rx="2" fill="#8d6e63"/><text x="100" y="224" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="8" fill="#f3e0c8">rda</text>' +
    '<circle cx="166" cy="100" r="26" fill="url(#xsLamp)"/><rect x="162" y="92" width="8" height="13" rx="1.5" fill="#2b2b2b"/><rect x="163.5" y="94" width="5" height="8" fill="#ffe08a"/>' +
    '</svg>';
  // the RDA door leaf: horizontal timber slats, wreath, long pull handle (swings open, hinged on the left)
  var door =
    '<div class="xs-door"><svg viewBox="0 0 80 138" aria-hidden="true">' +
    '<defs><linearGradient id="xsWood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9b5a2e"/><stop offset=".5" stop-color="#b8723e"/><stop offset="1" stop-color="#8e4f27"/></linearGradient></defs>' +
    '<rect width="80" height="138" fill="url(#xsWood)"/>' +
    '<g stroke="#6e3a1c" stroke-width="1.2">' + (function () { var s = ''; for (var y = 10; y < 134; y += 8) s += '<path d="M6 ' + y + 'H74"/>'; return s; })() + '</g>' +
    '<rect x="1" y="1" width="78" height="136" fill="none" stroke="#5d3018" stroke-width="2"/>' +
    '<rect x="66" y="40" width="3.2" height="58" rx="1.6" fill="#d9d9d9"/>' +
    '<circle cx="40" cy="38" r="14" fill="none" stroke="#2e7d3e" stroke-width="7"/><circle cx="40" cy="38" r="14" fill="none" stroke="#3a8f4a" stroke-width="3" stroke-dasharray="3 4"/>' +
    '<circle cx="31" cy="30" r="1.8" fill="#e53935"/><circle cx="50" cy="33" r="1.8" fill="#e53935"/><circle cx="46" cy="49" r="1.8" fill="#e53935"/><circle cx="33" cy="47" r="1.8" fill="#e53935"/>' +
    '<path d="M40 50 l-6 9 M40 50 l6 9" stroke="#c62828" stroke-width="3" stroke-linecap="round"/><path d="M40 50 q-8-5-9 1 q5 3 9-1 q8-5 9 1 q-5 3-9-1z" fill="#c62828"/>' +
    '</svg></div>';
  // Each copy gets its own gradient names: a hidden copy with the same names would blank the visible one.
  var uniq = function (h) { return h.replace(/xs(Sky|Warm|Lamp|Spill|Brick|Wood|Room)/g, 'xs$1-' + where); };
  back = uniq(back); door = uniq(door);
  return '<figure class="xs xs-' + where + (still ? ' xs-still' : '') + '" aria-label="A little kid opens a Royal Doors timber door on Christmas night and waves">' +
    '<div class="xs-scene">' + back + door + '<div class="xs-snow">' + flakes + '</div></div>' +
    '<figcaption><b>Merry Christmas!</b> from Royal Doors Australia</figcaption></figure>';
};
