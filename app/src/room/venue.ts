import { getCountryTheme } from './themes';

export const venues = {
  2: { floor: '#D9C9AC', wood: '#A45830', top: '#F2AD55', accent: '#D85237', radius: 4, cloth: '#FFF1CC' },
  3: { floor: '#FAEBD2', wood: '#A23534', top: '#FFFADE', accent: '#D64F43', radius: 9, cloth: '#F69A6B' },
  4: { floor: '#A76841', wood: '#703D2C', top: '#EFBC7A', accent: '#267660', radius: 24, cloth: '#D7ECC3' },
  5: { floor: '#E8C898', wood: '#74422D', top: '#FFE6AD', accent: '#AC5129', radius: 7, cloth: '#FFE4B5' },
  6: { floor: '#DAE3DD', wood: '#223849', top: '#FFFCED', accent: '#932C48', radius: 18, cloth: '#E5B658' },
} as const;

export function venueFor(size: number) {
  return venues[size as keyof typeof venues] ?? venues[6];
}

// Static scenery in world space. Batch repeated paving stones and foliage by paint.
export function venuePaths(city: number, size: number) {
  const theme = getCountryTheme(city);
  const v = venueFor(size);
  const layers = new Map<string, string[]>();
  function add(color: string, d: string) {
    if (!layers.has(color)) layers.set(color, []);
    layers.get(color)!.push(d);
  }
  const box = (c: string, x: number, y: number, w: number, h: number) =>
    add(c, `M${x} ${y}h${w}v${h}h-${w}Z`);
  const dot = (c: string, x: number, y: number, r: number) =>
    add(c, `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 -${2*r} 0Z`);
  const diamond = (c: string, x: number, y: number, r: number) =>
    add(c, `M${x} ${y-r}l${r} ${r}l-${r} ${r}l-${r} -${r}Z`);
  if (size !== 5) box(v.floor, 0, 0, 375, 700);
  if (size === 2) {
    // A paved terrace at the edge of a lawn, looking out onto a crossing.
    for (let i=0; i<27; i++) {
      for (let j=0; j<9; j++) {
        box(['#E8DABE','#F1E5CD','#EFE1C5'][(i*7+j*5+i*j)%3], j*50-25*(i%2), 42+i*25, 48, 23);
      }
    }
    box('#636977',0,0,375,36);
    for (let i=0; i<5; i++) box('#F4EFDB',147+i*18,0,11,31);
    for (const x of [0,237]) {
      box('#A28F74',x,29,138,14);
      for (let j=0; j<4; j++) box('#F9EED6',x+j*35,29,33,9);
    }
    for (const x of [0,349]) {
      box('#7FAD56',x,43,26,253);
      box('#A5CA65',x+3,43,20,253);
    }
    box('#AE8054',0,352,375,348);
    for (let i=0; i<18; i++) box(i%2 ? '#EAC18A' : '#E3B47A',0,355+i*20,375,18);
  } else if (size === 3) {
    // Checkerboard diner with vinyl banquettes.
    for (let i=0; i<24; i++) for (let j=i%2; j<13; j+=2) box('#A4CACA',j*30,i*30,30,30);
    for (const x of [0,354]) for (const y of [43,156]) {
      box('#8B3432',x,y,21,105);
      box('#EA6550',x+2,y,17,100);
      for (let i=0; i<5; i++) box('#FF9472',x+4,y+i*20+2,13,3);
    }
    box('#355F63',0,343,375,357);
    for (let i=0; i<12; i++) for (let j=0; j<12; j++) box('#739A99',j*32,347+i*32,31,31);
  } else if (size === 4) {
    // Oak café with a glazed entry and woven mats.
    for (let i=0; i<17; i++) for (let j=-1; j<7; j++)
      box(['#D69359','#DFA669','#E7B676'][(i+j+3)%3],i*23,j*124+(i%3)*41,22,122);
    for (const x of [15,227]) {
      box('#397568',x,47,133,219);
      box('#AED29D',x+4,51,125,211);
      box('#639782',x+6,53,121,207);
      for(let i=0;i<8;i++) diamond('#86B299',x+66,65+i*26,10);
    }
  } else if (size === 6) {
    // Marble hall, brass inlay, carpet and fluted columns.
    for (let i=0; i<17; i++) for(let j=0; j<10; j++) {
      box('#F5F6EA',j*42,i*42,40,40);
      diamond('#738C8C',j*42-1,i*42-1,5);
    }
    box('#69213B',139,0,97,298);
    box('#BC4961',143,0,89,298);
    box('#8A2946',150,0,75,298);
    for (const x of [146,228]) box('#E9B45F',x,0,2,298);
    for (let i=0; i<6; i++) {
      diamond('#AD4059',187,33+i*46,20);
      diamond('#912F4D',187,33+i*46,15);
      diamond('#D8866F',187,33+i*46,4);
    }
    for (const x of [0,350]) for (const y of [39,167]) {
      box('#AE925D',x,y,25,106);
      box('#FFEDBA',x+3,y+5,19,95);
      for(let i=0;i<3;i++) box('#D5B680',x+5+i*5,y+8,2,89);
    }
    box('#283D4C',0,344,375,356);
    for(let i=0;i<9;i++) for(let j=0;j<10;j++) box('#415967',j*42,348+i*42,41,41);
  }
  if (size !== 2) {
    for (const x of [0,234]) {
      box(v.wood,x,0,141,35);
      box(size===6 ? '#E8B865' : theme.borderAccent,x,29,141,4);
      for (let j=0;j<4;j++) {
        const left=x+5+j*34;
        box(size===6 ? '#38576A' : '#96CCD0',left,0,29,24);
        add('#FFFFFF50',`M${left} 20l16 -20h9l-19 24h-6Z`);
      }
    }
  }
  if (size !== 3) {
    const locations = size===2 ? [57,150,274] : size===4 ? [36,150,273] : [32,152];
    for (const y of locations) for (const x of [11,364]) {
      dot('#422A2445',x+2,y+5,16);
      dot('#6F442D',x,y,15);
      dot('#27634C',x,y-4,15);
      dot('#528E49',x-6,y-10,10);
      dot('#75AF4E',x+5,y-8,9);
      dot('#AFCE60',x-4,y-15,6);
      dot('#FFF6C4',x+5,y-10,3);
      dot('#FFA548',x-6,y-5,3);
    }
  }
  return Array.from(layers, ([color, paths]) => ({color, d:paths.join(' ')}));
}
