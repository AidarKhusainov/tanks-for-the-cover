'use strict';
// A single icon set, embedded for offline play.
const paths={
  clock:'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M12 6v6l4 3',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  hq:'M2 21h20M4 21V10h5V7h6v3h5v11M12 7V2l7 2-7 2m-3 9 3-2 3 2m-6 4 3-2 3 2',
  light:'M7 8h9v12H7zM4 10v8M19 10v8M11.5 3v9',
  medium:'M6 6h12v15H6zM3 8v11M21 8v11M12 2v10M9 10h6v6H9z',
  heavy:'M5 6h14v15H5zM2 6v15M22 6v15M11 2h2v10h-2zM8 10h8v8H8z',
  boss:'M6 6h12l2 5v10H4V11zM1 8v12M23 8v12M9 2v9m6-9v9M8 11h8v7H8zM8 14h8',
  sapper:'M5 9h14v11H5zM2 10v9M22 10v9M3 2l9 4 9-4M12 6v7',
  info:'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M11 11h1v6m-2 0h4m-2-10v.4',
  mine:'M3 16h18v4H3zM6 16a6 6 0 0 1 12 0M12 3v4M3 6l3 3m15-3-3 3',
  barricade:'M3 6h18v11H3zM3 11h18M8 6v5m7 0v6M6 17v4m12-4v4',
  swap:'M3 7h17m-5-5 5 5-5 5M21 17H4m5 5-5-5 5-5',
  reserve:'M3 7h18v14H3zM2 3h20v4H2zM9 12h6',
  armor:'M3 5l9-3 9 3v7q-2 7-9 10-7-3-9-10zM7 9l5-2 5 2m-10 5 5-2 5 2',
  salvage:'M3 5h18M9 2h6M5 5l1 16h12l1-16M10 10v6m4-6v6',
  mg:'M3 14l11-8 3 4-11 8zM16 7l5-4M6 17l2 4M11 15l3 4 4-3-3-4M19 3l3 3',
  spider:'M8 10h8v9H8zM10 10V3m4 7V3M8 12l-4-4-2 3m6 4H2m6 2-4 4H2m14-9 4-4 2 3m-6 4h6m-6 2 4 4h2',
  hover:'M12 3q8 0 8 10v5q0 4-8 4t-8-4v-5Q4 3 12 3M12 2v9M7 12h10M8 17h1m6 0h1',
  cannon:'M5 11h10l4 4v5H3v-5l2-4zm6 0 7-8 3 3-6 7M7 16h.1m3 0h.1',
  flame:'M13 2q2 7-3 10L8 7Q0 16 9 21q-1-4 3-6 0 4 3 6 11-7-2-19z',
  tesla:'M14 2 4 14h7l-1 8 10-13h-7z',
  hangar:'M3 21V8l9-5 9 5v13M7 21V11h10v10M7 15h10m-10 4h10',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  pause:'M7 5h3v14H7zM14 5h3v14h-3z',
  play:'M6 4v16l13-8Z',
  flag:'M5 22V3m0 1q4-2 8 0t7 0v10q-3 2-7 0t-8 0',
  shield:'M12 2 3 6v5q1 7 9 11 8-4 9-11V6Z M12 7v9m-4-5h8',
  tank:'M3 12h16l2 3-2 4H5l-3-4zM6 12l2-6h7l2 6M16 8h6M7 15.5h.3m4.7 0h.3m4.7 0h.3',
  scrap:'M7 3h10l5 9-5 9H7l-5-9zM8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  aim:'M2 12h5m10 0h5M12 2v5m0 10v5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0',
  mouse:'M5 10a7 7 0 0 1 14 0v4a7 7 0 0 1-14 0zM12 4v6m-7 1h14',
  compass:'M2 12a10 10 0 0 0 20 0 10 10 0 0 0-20 0M16 8l-3 6-5 2 3-6z',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6',
  check:'m4 12 5 5L20 6',
  up:'m5 17 7-6 7 6M5 11l7-6 7 6',
  undo:'M3 11h11a6 6 0 0 1 0 12h-2M9 5l-6 6 6 6',
  tool:'M13 8a6 6 0 0 1 7-6l-4 4 2 3 4-4a6 6 0 0 1-8 8l-8 8-3-3 8-8z',
  close:'M6 6l12 12M6 18 18 6',
  point:'M2 11l10-7 10 7m-17-1v10h14V10m-10 10v-6h6v6',
  pin:'M5 10a7 7 0 1 1 14 0q0 5-7 12-7-7-7-12M10 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  medal:'M6 3H3v4q0 5 5 5m10-9h3v4q0 5-5 5M6 3h12v3q0 9-6 9T6 6zM12 15v5m-5 1h10'
};
function icon(id){return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="${['pause','play'].includes(id)?'currentColor':'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;}
function landscape(){
  let seed=846;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const scatter=(n,item)=>Array.from({length:n},(_,i)=>item(i)).join('');
  const ridge=(height,fill)=>{
    let y=height;
    return '<path fill="'+fill+'" d="M0 180V'+height+
      scatter(82,()=>{y=Math.round(Math.max(height-28,Math.min(height+22,y+rand()*12-6)));return 'h5V'+y;})+'V180Z"/>';
  };
  const trees=(y,fill,step)=>'<g fill="'+fill+'">'+scatter(Math.ceil(410/step),i=>{
    const x=i*step,h=step*(1.3+rand());
    return '<path transform="translate('+x+' '+Math.round(y+rand()*9)+') scale('+h/10+')" d="M0 0v2h1v2h1v1H1v1h2v2H2v1h2v2H1v3h-2v-3h-3V9h2V8h-1V6h2V5h-1V4h1V2h1Z"/>';
  })+'</g>';
  return `<svg class="landscape" viewBox="0 0 400 180" aria-hidden="true" preserveAspectRatio="none" shape-rendering="crispEdges">
    <defs><linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#0e1c36"/><stop offset=".56" stop-color="#446783"/><stop offset=".78" stop-color="#52879a"/></linearGradient></defs>
    <path d="M0 0H400V180H0Z" fill="url(#dusk)"/>
    ${scatter(160,()=>`<rect x="${Math.floor(rand()*400)}" y="${Math.floor(rand()*105)}" fill="#b5ecff" width=".6" height=".6" opacity="${.1+rand()*.45}"/>`)}
    <path d="M32 36h8v2h2v2h2v8h-2v2h-2v2h-8v-2h-2v-2h-2V40h2v-2h2z" fill="#b5d6e8"/>
    <path d="M14 48h9v-2h3v-2h7v2h4v2h13v2H14zm340 9h12v-2h5v-3h9v2h4v3h7v2h-37z" fill="#507799"/>
    ${ridge(99,'#2d516c')}${ridge(117,'#213d57')}${trees(109,'#1b3851',8)}${ridge(138,'#152c44')}${trees(122,'#10273e',17)}${trees(142,'#0e2034',21)}
    <path d="M0 164H400V180H0Z" fill="#0e2034"/>
  </svg>`;
}
// Small painted silhouettes for selectable items. No shared SVG ids: the
// same part can appear simultaneously in the loadout, storage and preview.
const chassis='<path d="M5 32h43l4 10H2z" fill="#304862" stroke="#102337" stroke-width="2.4"/><path d="M6 32h40v5H6z" fill="#82a1b9"/><path d="M10 38h6m4 0h6m4 0h6" stroke="#18293d" stroke-width="3"/><path d="M9 31V21l7-7h14l6 5 4 13z" fill="#4e799e" stroke="#12283b" stroke-width="2.6"/><path d="M11 21h22l-5-5H17z" fill="#b5e0e7"/><path d="M12 25h11v4H12z" fill="#233c4b"/>';
const turret='<path d="M11 18h22v12H11z" fill="#365d7b" stroke="#142b3c" stroke-width="2"/><path d="M13 19h18v5H13z" fill="#7bb8d4"/><path d="M18 18V5h8v13" fill="#6088a1" stroke="#102432" stroke-width="2"/><rect x="15" y="17" width="14" height="11" rx="3" fill="#6095b5" stroke="#20384a" stroke-width="2"/>';
const art={
  tool:'<path d="M38 9q4 13-10 14L14 39Q4 44 3 34l2-5 15-14Q17 1 31 3l-7 8 6 6Z" fill="#7892a1" stroke="#0d2335" stroke-width="3"/><path d="M36 10q1 10-10 10L11 36Q5 38 5 32l16-17Q20 4 30 4l-7 7 7 7Z" fill="#c7d9df"/><path d="M7 30 21 16l6 5-14 15z" fill="#3d9875" stroke="#143d3c" stroke-width="1.5"/><path d="m9 29 12-12" stroke="#96eaae" stroke-width="2"/><circle cx="9" cy="34" r="2" fill="#25364b"/>',
  kit:'<path d="M13 13V6h17v7" fill="none" stroke-width="4"/><path d="M13 12V6h17v6" fill="none" stroke="#bac9cf"/><rect x="2" y="11" width="39" height="29" rx="4" fill="#2d7459"/><path d="M4 14h35v19H4z" fill="#409b74" stroke="none"/><path d="M2 22v-8q0-4 4-4h31q4 0 4 4v8Z" fill="#60bc8b"/><path d="M6 13h31" stroke="#a0f6c2"/><path d="M8 19v7m27-7v7" stroke="#ffce73" stroke-width="4"/><rect x="14" y="17" width="15" height="15" rx="2" fill="#246049" stroke-width="1.4"/><path d="M21.5 19v11M16 24.5h11" stroke="#e8ffda" stroke-width="4"/>',
  armor:'<path d="M22 2 40 9l-2 17-6 9-10 7-10-7-6-9L4 9Z" fill="#739cbe" stroke="#102634" stroke-width="2.7"/><path d="m22 6-14 6 2 13 5 7 7 5 7-5 5-7 2-13z" fill="#36688e"/><path d="M22 7v29l-7-5-5-7-1-12Z" fill="#4688b5"/><path d="M6 10 22 4l16 6" fill="none" stroke="#d5e9fa" stroke-width="3"/><path d="m13 21 9-6 9 6M14 28l8-5 8 5" fill="none" stroke="#ffdd89" stroke-width="3.4"/>',
  mg:chassis+'<g transform="translate(25 24) rotate(-33)"><path d="M2 0h32" stroke="#142b40" stroke-width="6"/><path d="M2-1h29" stroke="#ccdae0" stroke-width="2"/><path d="M2-5h17v10H2z" fill="#466079" stroke="#132638" stroke-width="2"/><path d="M4-2h13" stroke="#96c6dd" stroke-width="2"/><path d="M6 2h11l1 11H6z" fill="#c4762e" stroke="#132638" stroke-width="2"/><path d="M8 4h7m-7 4h7" stroke="#ffdb79" stroke-width="2"/><path d="M29-4h6v8h-6z" fill="#7892a1" stroke="#142b40" stroke-width="2"/></g>',
  cannon:chassis+'<g transform="translate(27 21) rotate(-32)"><rect width="29" height="9" y="-5" fill="#92a7b5" stroke="#132638" stroke-width="2.5"/><path d="M2-3h23" stroke="#ecf3e9" stroke-width="2"/><rect x="21" y="-7" width="10" height="13" rx="1" fill="#587488" stroke="#16273a" stroke-width="2.4"/><path d="M23-4h6" stroke="#bacbd2" stroke-width="2.5"/></g>',
  flame:chassis+'<path d="m27 21 13-9 5 8-15 7Z" fill="#ba5632" stroke="#2b2b36" stroke-width="2.5"/><rect x="4" y="14" width="11" height="19" rx="4" fill="#b8452c" stroke="#15283a" stroke-width="2"/><path d="M6 19h7m-7 8h7" stroke="#f6994b" stroke-width="3"/><path d="M41 16Q34 8 47 5l-1 5Q53 8 55 1q6 13-9 18z" fill="#ff773c" stroke="#743526" stroke-width="1.5"/><path d="m43 16 10-7-6 8Z" fill="#ffdf6a"/>',
  tesla:chassis+'<g transform="translate(24 24) rotate(-31)"><path d="M1 0h21" stroke="#192637" stroke-width="9"/><path d="M4-6V6m6-13V7m6-13V6" stroke="#69d4f4" stroke-width="3.5"/><circle cx="22" cy="0" r="6" fill="#60dafb" stroke="#17364d" stroke-width="2"/><circle cx="21" cy="-2" r="2.5" fill="#f0fefa"/></g><path d="m47 1-2 6 9-1-5 8" stroke="#9aeafa" stroke-width="2.6" fill="none"/>',
  spider:'<g fill="none" stroke-width="5"><path d="M15 20 7 13l-4 3m12 8L3 26m12 3L6 36l-3-1m26-15 8-7 4 3m-12 8 12 2m-12 3 9 7 3-1" stroke="#162639" stroke-width="8"/><path d="M15 20 7 13l-4 3m12 8L3 26m12 3L6 36l-3-1m26-15 8-7 4 3m-12 8 12 2m-12 3 9 7 3-1" stroke="#8ca9b9" stroke-width="3"/></g><path d="M13 13h18l3 10-4 12H14l-4-12z" fill="#416e9c" stroke="#102337" stroke-width="3"/><path d="M14 27V3h5v24zm11 0V3h5v24z" fill="#afcdda" stroke="#102337" stroke-width="2"/><path d="M12 18h9v10h-9zm11 0h9v10h-9z" fill="#7cbcdc" stroke="#233e50" stroke-width="2"/><path d="M16 32h12" stroke="#ffdc78" stroke-width="3"/>',
  hover:'<path d="M6 20Q7 5 22 5t16 15v11q0 10-16 10T6 31z" fill="#354558" stroke="#111f31" stroke-width="3"/><path d="M9 20Q10 9 22 9t13 11v10q0 7-13 7T9 30z" fill="#5ebacc" stroke="#9acfcf" stroke-width="2"/><path d="M10 27h24v9H10z" fill="#40769f"/><path d="M19 4h6v17h-6z" fill="#a5c9d6" stroke="#142b40" stroke-width="2"/><circle cx="22" cy="20" r="7" fill="#6394b7" stroke="#12334b" stroke-width="2"/><circle cx="15" cy="33" r="5" fill="#415775" stroke="#102337" stroke-width="2"/><circle cx="29" cy="33" r="5" fill="#415775" stroke="#102337" stroke-width="2"/><path d="m12 33h6m-3-3v6m11-3h6m-3-3v6" stroke="#93e7ef" stroke-width="2"/>',
  tracks:'<path d="M6 12h9v27H6zM29 12h9v27h-9z" fill="#495563" stroke="#102432" stroke-width="3"/><path d="M7 17h6m-6 6h6m-6 6h6m-6 6h6m18-18h6m-6 6h6m-6 6h6m-6 6h6" stroke="#a1acaa" stroke-width="3"/>'+turret,
  wheels:'<path d="M5 12h9v11H5zm0 16h9v11H5zm25-16h9v11h-9zm0 16h9v11h-9z" fill="#35424b" stroke="#101f2e" stroke-width="3"/><path d="M7 15h5m20 0h5M7 31h5m20 0h5" stroke="#c7d3c8" stroke-width="3"/>'+turret,
  mine:'<path d="M7 27a15 14 0 0 1 30 0" fill="#a44f37" stroke="#1a2836" stroke-width="3"/><path d="M4 26h36v10H4z" fill="#687689" stroke="#132739" stroke-width="3"/><path d="M22 6v10M6 11l7 8m25-8-7 8" stroke="#fdd683" stroke-width="4"/><path d="M11 31h22" stroke="#f49a56" stroke-width="3"/>',
  barricade:'<path d="M9 6v34M35 6v34" stroke="#334956" stroke-width="7"/><path d="M3 11h38v21H3z" fill="#e69843" stroke="#152837" stroke-width="3"/><path d="M5 15h34" stroke="#ffd481" stroke-width="3"/><path d="M7 30l9-16m2 16 9-16m2 16 9-16" stroke="#473d3f" stroke-width="5"/>',
  point:chassis+'<path d="M20 19L43 5" stroke="#1a2d43" stroke-width="10"/><path d="M20 18 43 4" stroke="#a7c1cd" stroke-width="5"/>',
  reserve:'<path d="M4 10h36v29H4z" fill="#8f623c" stroke="#102739" stroke-width="3"/><path d="M2 7h40v10H2zM7 19l29 18m0-18L7 37" fill="#c98a4b" stroke="#ffc674" stroke-width="4"/><path d="M16 14h12v8H16z" fill="#a2bec6" stroke="#1e3546" stroke-width="2"/>'
};
function badge(id){
  const shape=art[id==='repair'?'tool':id];
  if(!shape)return icon(id);
  const wide=['tesla','cannon','mg','flame','point'].includes(id);
  return `<svg class="badge-art" width="42" height="36" viewBox="0 0 ${wide?'60 46':'44 44'}" aria-hidden="true" stroke-linejoin="round">${shape}</svg>`;
}
module.exports={icon,badge,landscape};
