'use strict';
// A single icon set, embedded for offline play.
const paths={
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
// Pixel illustration for the dispatch card and the small tank in the wordmark.
function vehicle(){
  return `<g>
    <path fill="#14233e" d="M1 22h3v-4h5v-4h5V8h3V5h5V3h9v2h5v3h3v7h2v3h4v4h2v7h-3v3h-3v2H8v-2H5v-3H1z"/>
    <path fill="#6589aa" d="M5 24h37v5H5zM8 29h32v3H8z"/>
    ${[6,15,24,33].map(x=>`<path fill="#202f49" d="M${x} 23h7v7h-7z"/><path fill="#4a698d" d="M${x+2} 25h3v3h-3z"/>`).join('')}
    <path fill="#2561bb" d="M3 22v-2h5v-3h30v2h5v3zM16 15V9h3V7h15v3h3v5z"/>
    <path fill="#4297ef" d="M6 21h5v-3h22v3h-9v2H6zM17 13V9h3V7h13v6z"/>
    <path fill="#91d9ff" d="M18 10V8h3V6h12v2H22v2zM9 18h25v2H9z"/>
    <path fill="#122442" d="M34 9h10V7h6V5h5V3h7v7h-7v2h-6v2h-7v2h-8z"/>
    <path fill="#9ad6f1" d="M36 11h9V9h6V7h5V5h4v2h-4v2h-5v2h-6v2h-9z"/>
    <path fill="#fff3bb" d="M25 9h2v2h2v1h-2v2h-2v-2h-2v-1h2zM36 19h4v2h-4z"/>
    <path fill="#143e7d" d="M11 18h5v3h-5zM27 20h6v2h-6z"/>
  </g>`;
}
function logo(){return `<svg class="logo" aria-hidden="true" viewBox="0 0 63 36" shape-rendering="crispEdges">${vehicle()}</svg>`;}
function panorama(){
  const pines=Array.from({length:34},(_,i)=>{
    const x=i*5-3,h=4+(i*29%10)+Math.max(0,20-Math.min(i,33-i)*2);
    return `<path fill="${i%2?'#275558':'#1f4650'}" d="M${x} 57v-${h}l-4 9h2l-5 8h3l-5 9z"/>`;
  }).join('');
  return `<svg class="panorama" viewBox="0 0 160 65" preserveAspectRatio="xMidYMid slice" aria-hidden="true" shape-rendering="crispEdges">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#4184c9"/><stop offset=".65" stop-color="#9adefb"/><stop offset="1" stop-color="#ffe2aa"/></linearGradient></defs>
    <path fill="url(#sky)" d="M0 0H160V65H0z"/>
    <circle cx="117" cy="24" r="13" fill="#fff3bc"/>
    <path fill="#e1faff" d="M0 20h8v-3h7v-4h13v4h6v3h9v3H0zm76-5h6v-3h8v-2h8v4h5v2H76zm51 6h6v-4h6v-4h10v4h11v7h-33z"/>
    <path fill="#649ec2" d="M0 30h18v-3h7v-4h6v-4h5v-4h4v4h5v4h4v4h6v5h6v3h15v-4h6v-3h6v-4h5v-4h4v3h4v4h6v5h12v-3h5v-4h7v4h6v4h23v21H0z"/>
    <path fill="#b3e4ee" d="M28 24h4v-4h4v-5h4v4h5v4h-5v-2h-4v3h-4v3h-4zm57 5h4v-5h4v-4h4v3h4v4h-5v-2h-3v2h-3v2z"/>
    <path fill="#3c7c92" d="M0 27h9v4h8v3h7v-4h8v4h7v3h16v4h40v-4h18v-4h10v3h8v-5h8v-3h12v-4h9v34H0z"/>
    ${pines}
    <path fill="#5b913e" d="M0 49h17v-2h15v3h25v-2h47v2h30v-3h26v18H0z"/>
    <path fill="#a2c74d" d="M0 51h31v2h23v-2h69v2h22v-3h15v15H0z"/>
    <path fill="#d2a55c" d="M22 65v-4h9v-3h12v-4h71v3h19v3h15v3h12v2z"/>
    <path fill="#f3cf86" d="M42 60h22v2H42zm55 1h21v2H97zm21-3h10v2h-10zM78 62h11v1H78z"/>
    <path fill="#424839" d="M41 54h57v2h7v2H47v-2h-6z"/>
    <g transform="translate(43 15) scale(1.24)">${vehicle()}</g>
    <path fill="#232e46" d="M58 39V7h1v32z"/><path fill="#ffb632" d="M58 8H45v2H34v9h11v-2h13z"/><path fill="#ffdd5f" d="M45 8h13v5H45zm-11 2h11v4H34z"/>
    ${[0,7,10,19,23,29,133,138,143,151,156].map((x,i)=>`<path fill="${i%2?'#366746':'#4c873c'}" d="M${x} 65v-${5+i%5}h3v3h3v2h4v6z"/>`).join('')}
  </svg>`;
}
module.exports={icon,panorama,logo};

// Distant layers extend beyond the playable rectangle on wide desktop screens.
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
module.exports.landscape=landscape;
