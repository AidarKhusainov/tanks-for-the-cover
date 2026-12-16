'use strict';
// A single icon set, embedded for offline play.
const paths={
  light:'M7 8h9v12H7zM4 10v8M19 10v8M11.5 3v9',
  medium:'M6 6h12v15H6zM3 8v11M21 8v11M12 2v10M9 10h6v6H9z',
  heavy:'M5 6h14v15H5zM2 6v15M22 6v15M11 2h2v10h-2zM8 10h8v8H8z',
  info:'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M11 11h1v6m-2 0h4m-2-10v.4',
  mine:'M3 16h18v4H3zM6 16a6 6 0 0 1 12 0M12 3v4M3 6l3 3m15-3-3 3',
  barricade:'M3 6h18v11H3zM3 11h18M8 6v5m7 0v6M6 17v4m12-4v4',
  swap:'M3 7h17m-5-5 5 5-5 5M21 17H4m5 5-5-5 5-5',
  reserve:'M3 7h18v14H3zM2 3h20v4H2zM9 12h6',
  armor:'M3 5l9-3 9 3v7q-2 7-9 10-7-3-9-10zM7 9l5-2 5 2m-10 5 5-2 5 2',
  salvage:'M3 5h18M9 2h6M5 5l1 16h12l1-16M10 10v6m4-6v6',
  cannon:'M5 11h10l4 4v5H3v-5l2-4zm6 0 7-8 3 3-6 7M7 16h.1m3 0h.1',
  flame:'M13 2q2 7-3 10L8 7Q0 16 9 21q-1-4 3-6 0 4 3 6 11-7-2-19z',
  tesla:'M14 2 4 14h7l-1 8 10-13h-7z',
  hangar:'M3 21V8l9-5 9 5v13M7 21V11h10v10M7 15h10m-10 4h10',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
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
module.exports={icon,landscape};
