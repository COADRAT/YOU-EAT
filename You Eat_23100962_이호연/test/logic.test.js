// Headless harness: stubs canvas/DOM, then drives the real game.js logic.
const fs = require('fs');
const vm = require('vm');
const NL = '\n';

let upgradeDrawn=false;
let upgradeCaption;
const repeatedLines=[];
let endingText=false,blackoutOpen=false;
let endingGradient=false;
let outgoing, incoming;
let banner;
let lifePopup, clearLabel;
let mapLogLines=[];
const debrisColors=new Set();
let burstDigits=0;
let pixelated=false;
let fragmentsDrawn=0,peakFragments=0,shakePeak=0;
let ringFill=false;
let orbCount=0, shardHeads=0;
function stubCtx() {
  const noop = () => {};
  let rect;
  return new Proxy({}, {
    get(t, k) {
      if (k === 'canvas') return {};
      if (k === 'arc') return (x,y,r)=>{if (r===5.8) orbCount++;};
      if (k === 'fill') return rule=>{ if (rule==='evenodd') ringFill=true; };
      if (k === 'rect') return (x,y,w,h)=>{rect={x,y,w,h};};
      if (k === 'strokeText') return glyph=>{if (/^[0-9]$/.test(glyph)) burstDigits++;};
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return ()=>({addColorStop:noop});
      if (k === 'drawImage') return (image,x,y,...crop)=>{
        if (crop.length && image.width<crop[4]) pixelated=true;
        if (!crop.length) {outgoing=x; incoming=undefined;}
      };
      if (k === 'translate') return (x,y)=>{
        incoming ??= x;
        if (Math.abs(x)<=10 && Math.abs(y)<=10) shakePeak=Math.max(shakePeak,Math.abs(x),Math.abs(y));
      };
      if (k === 'fillRect') return (x,y,w,h)=>{
        if (w===5 && h===5 && t.fillStyle==='#ff26b7') shardHeads++;
        if (w===h && w<=5 && ['#4444ff','#838aff','#2525c4','#ff9ec4','#ffe0ec','#e85891',
          '#baff36','#efffb0','#67d611','#9599a3','#d1d3dc','#616672'].includes(t.fillStyle)) {
          debrisColors.add(t.fillStyle);
          peakFragments=Math.max(peakFragments,++fragmentsDrawn);
        }
      };
      if (k === 'measureText') return ()=>({width:500,actualBoundingBoxAscent:70,actualBoundingBoxDescent:2});
      if (k === 'fillText') return text=>{
        if (sandbox.PacConfig?.mapLog.lines.includes(text) ||
            sandbox.PacConfig?.chapters[0].some(stage=>stage.mapLog?.lines.includes(text))) mapLogLines.push(text);
    if (text==='READY!' || /^LEVEL \d+ CLEAR$/.test(text)) banner={...rect,text};
        if (/^LEVEL \d+$/.test(text)) clearLabel=text;
        if (/^\+\d+$/.test(text)) lifePopup=text;
        if (text==='UPGRADE') upgradeDrawn=true;
        if (text.startsWith('EAT') || sandbox.PacConfig.upgradeMessages.includes(text)) upgradeCaption=text;
        if (text.startsWith('EAT EAT') || text.startsWith('MORE MORE')) repeatedLines.push(text);
        if (text===sandbox.PacConfig.ending.message) {
          endingText=true;
          endingGradient=typeof t.fillStyle?.addColorStop==='function';
        }
      };
      if (!(k in t)) t[k] = noop;
      return t[k];
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

const listeners = {};
function noop2() {}
function el(id) {
  return {
    id, textContent: '', hidden: false, dataset: {}, style: {},
    showModal(){this.open=blackoutOpen=true;},
    close(){this.open=blackoutOpen=false;},
    addEventListener: (ev, fn) => { (listeners[id + ':' + ev] ||= []).push(fn); },
    click(){for (const fn of listeners[id+':click'] || []) fn();},
    setAttribute: noop2, removeChild: noop2, appendChild: noop2,
    querySelector: () => el(id + '-title'),
    querySelectorAll: () => [],
    getContext: () => stubCtx(),
    get firstChild() { return null; },
    width: 448, height: 496
  };
}

let rafQueue = [];
const frightBar = el('fright-time');
const playScreen = el('play-screen');
const gameCanvas = el('game');
const introCaption = el('intro-caption');
const endingQuote = el('ending-quote');
const finalClear = el('final-clear');
const finalActions=el('final-actions');
const overlay = el('overlay');
const controlsBar=el('game-controls'), soundButton=el('mute-btn');
const elements = new Map([frightBar,playScreen,gameCanvas,introCaption,endingQuote,finalClear,overlay].map(node=>[node.id,node]));
elements.set(controlsBar.id,controlsBar);
elements.set(finalActions.id,finalActions);
elements.set(soundButton.id,soundButton);
const store = {};
// Reproducible ghost choices and input for the 90-second simulation.
let seed=42;
const testMath=Object.create(Math);
testMath.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const sandbox = {
  console, Math:testMath, Date, JSON, Array, Object, String, Number, parseInt, parseFloat, isNaN,
  setTimeout: () => 0,
  requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  },
  document: {
    getElementById: id => elements.get(id) || el(id),
    addEventListener: noop2,
    hidden: false,
    createElement: () => el('created'),
    createTextNode: () => ({})
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.AudioContext = null;
sandbox.webkitAudioContext = null;
sandbox.window.addEventListener = (ev, fn) => { (listeners['win:' + ev] ||= []).push(fn); };

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('config.js','utf8'), sandbox);
vm.runInContext(fs.readFileSync('game.js', 'utf8'), sandbox, { filename: 'game.js' });

const P = sandbox.PACMAN;
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? '  OK   ' : '  FAIL ') + msg); if (!cond) fail++; };
const head = (s) => console.log(NL + '--- ' + s + ' ---');

let clock = 0;
function tick(frames) {
  for (let i = 0; i < frames; i++) {
    upgradeDrawn=false;
    ringFill=false;
    orbCount=shardHeads=0;
    upgradeCaption=undefined;
    repeatedLines.length=0;
    banner=undefined;
    lifePopup=clearLabel=undefined;
    mapLogLines=[];
    burstDigits=0;
    pixelated=false;
    endingText=false;
    endingGradient=false;
    fragmentsDrawn=0;
    clock += 1000 / 60;
    const q = rafQueue; rafQueue = [];
    q.forEach(fn => fn(clock));
  }
}

head('boot');
tick(2);
ok(playScreen.dataset.uiColor==='false','title starts monochrome');
ok(P.game.state === 'ready', 'boots into ready state behind the title overlay');
listeners['start-btn:click'][0]();
tick(179);
ok(P.game.state==='intro' && !overlay.hidden && !introCaption.textContent &&
   !P.game.stageTime,'START begins with three seconds of black inside the UI');
tick(2);
ok(introCaption.textContent==='먹을 수 있는 모든것을 먹으세요.','intro line is visible after three seconds');
listeners['win:keydown'].forEach(fn=>fn({key:'Enter',preventDefault:noop2}));
tick(178);
ok(P.game.state==='intro' && !P.game.stageTime && !!introCaption.textContent,'intro does not advance gameplay');
tick(2);
ok(P.game.state==='playing' && overlay.hidden && !introCaption.textContent &&
   P.game.stageTime<.04,'play starts at six seconds without a second countdown');
const campaign=sandbox.PacConfig.chapters;
const playfield=sandbox.PacConfig.playfield;
const originalClassic=sandbox.PacConfig.maps.classic;
ok(Object.keys(sandbox.PacConfig.maps).every(name=>campaign.flat().some(stage=>stage.map===name)),
   'production config only contains campaign maps');
ok(P.settings().map==='tiny' && P.game.level===1 && P.settings().ghostSpeed===5,'starts on level one');
ok(!P.game.ghosts.length && !P.game.powerPelletsLeft && !P.spawnItem(),'intro has no hazards or items');
for(const [i,count] of [0,1,4,4,4,8,4,4,4].entries()){
  P.goTo(0,i);
  ok(P.game.stage===i && P.game.level===1 && P.game.ghosts.length===count,'roster for level '+i);
  if(i===5) {
    const profiles=P.game.ghosts.map(g=>g.profile);
    ok(profiles.map(p=>p.key).join(',')==='blinky,pinky,inky,clyde,blinky,pinky,inky,clyde' &&
       new Set(profiles.map(p=>p.colour)).size===4,'two of each ghost profile on junctions');
    const positions=P.game.ghosts.map(g=>g.row+','+g.col);
    ok(new Set(positions).size===8 && P.game.ghosts.every(g=>!['#','X'].includes(P.grid()[g.row][g.col])),
       'eight distinct passable spawn positions on junctions');
  }
  if(i===1) {
    const [g]=P.game.ghosts;
    ok(g.col===P.boardBounds().mazeLeft+10 && g.row===P.mazeOffset()+10 && g.state==='house',
       'solo ghost starts at maze center');
  }
  if(i===2) {
    const x=P.boardBounds().mazeLeft+11, y=P.mazeOffset()+11;
    ok([[0,-3],[0,0],[-2,0],[2,0]].every(([dx,dy],slot)=>{
      const g=P.game.ghosts[slot];
      return g.col===x+dx && g.row===y+dy && g.state===(slot?'house':'roam');
    }),'standard four ghost positions');
  }
  if(i>=3) ok(P.settings().itemDelay===[5,3,2,1,0,0][i-3] && !!P.game.item===(i>=7),
    'stage-specific delay and READY pickup '+i);
  if(i===7) ok(P.game.ghosts.every(g=>g.row<P.itemTile().row) && P.itemTile().col>25,'refuge layout');
}
P.goTo(0,1);
tick(140);
ok(!P.game.powerPelletsLeft && P.spawnItem(),'level one starts without power pellets');
place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
tick(1);
ok(P.game.powerTier===1 && P.game.activeTier===1 && P.game.powerPelletsLeft===4,'pickup enables four pellets and speed');
ok(playScreen.dataset.uiColor==='true','first upgrade unlocks UI color');
ok(!orbCount && !shardHeads,'first rings and shards stay hidden during the cut-in');
tick(Math.round(P.game.hitStop*60)+12);
ok(!orbCount && shardHeads>0,'shards fly after the caption clears');
const targetRow=P.grid().findIndex(row=>row.includes('o'));
place(P.grid()[targetRow].indexOf('o'),targetRow);
tick(2);
ok(P.game.powerPelletsLeft===3 && !orbCount,'hidden ring can be consumed in flight');
tick(43);
ok(orbCount===3 && !shardHeads,'arrival reveals only the remaining rings');
P.restartCurrentMap();
tick(1);
ok(!P.game.activeTier && playScreen.dataset.uiColor==='true','UI keeps color without active power after retry');
P.newGame();
tick(1);
ok(playScreen.dataset.uiColor==='false','new game restores monochrome UI');
sandbox.PacConfig.playfield={cols:28,rows:31}; // Unpadded classic coordinate fixtures.
// Keep the original even-width regression fixture out of the shipped maps.
const frameMaze = [
  '############################',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#o####.#####.##.#####.####o#',
  '#.####.#####.##.#####.####.#',
  '#..........................#',
  '#.####.##.########.##.####.#',
  '#.####.##.########.##.####.#',
  '#......##....##....##......#',
  '######.##### ## #####.######',
  '######.##### ## #####.######',
  '######.##          ##.######',
  '######.## ###--### ##.######',
  '######.## #      # ##.######',
  '      .   #      #   .      ',
  '######.## #      # ##.######',
  '######.## ######## ##.######',
  '######.##          ##.######',
  '######.## ######## ##.######',
  '######.## ######## ##.######',
  '#............##............#',
  '#.####.#####.##.#####.####.#',
  '#.####.#####.##.#####.####.#',
  '#o..##.......  .......##..o#',
  '###.##.##.########.##.##.###',
  '###.##.##.########.##.##.###',
  '#......##....##....##......#',
  '#.##########.##.##########.#',
  '#.##########.##.##########.#',
  '#..........................#',
  '############################'
];
sandbox.PacConfig.maps.frame={layout:frameMaze,fullscreen:true,start:{col:13.5,row:23},
  door:{col:13,row:12},tunnel:14,itemSpawn:{col:14,row:17.5}};
sandbox.PacConfig.maps.classic={...sandbox.PacConfig.maps.frame,fullscreen:false};
// Run the original maze-specific tests on their classic fixture.
sandbox.PacConfig.chapters=[[{map:'classic'}]];
P.goTo(0,0);
const offset=P.mazeOffset();
ok(P.pellets() === 244, `board has 244 pellets (got ${P.pellets()})`);

head('start a game');
P.newGame();
tick(150);
ok(P.game.state === 'playing', `enters playing after READY (state=${P.game.state})`);

head('pac-man moves and eats');
const startX = P.game.pac.x, startY = P.game.pac.y;
tick(10);
ok(P.settings().mode==='hold' && P.game.pac.x===startX,'default waits for held direction');
P.configure({mode:'auto'});
tick(60);
ok(Math.abs(P.game.pac.x - startX) > 4 || Math.abs(P.game.pac.y - startY) > 4,
   `pac-man moves without input (dx=${(P.game.pac.x - startX).toFixed(1)})`);
ok(P.game.score > 0, `eating pellets scores points (score=${P.game.score})`);

head('steering');
P.steer('up'); tick(120);
ok(P.game.pac.y < startY - 4, `steering up moves pac-man up (y ${startY.toFixed(0)} -> ${P.game.pac.y.toFixed(0)})`);
P.steer('down'); tick(90);
P.steer('left'); tick(90);
P.steer('right'); tick(90);
ok(true, 'all four directions accepted without error');

head('pac-man never tunnels into a wall');
let insideWall = 0;
for (let i = 0; i < 3000; i++) {
  tick(1);
  P.game.lives = 9;
  if (P.game.state === 'over') P.newGame();
  const g = P.grid();
  const c = P.game.pac.col, r = P.game.pac.row;
  if (r >= 0 && r < 31+offset && c >= 0 && c < 28) {
    const t = g[r][c];
    if (t === '#' || t === 'X') insideWall++;
  }
  if (i % 37 === 0) P.steer(['up', 'down', 'left', 'right'][i % 4]);
}
ok(insideWall === 0, `pac-man stayed out of walls across 3000 frames (violations=${insideWall})`);

head('ghosts');
P.newGame(); tick(220); // Check after release, away from death resets.
const outside = P.game.ghosts.filter(g => g.state === 'roam' || g.state === 'eaten').length;
ok(outside >= 2, `ghosts leave the house (${outside}/4 out roaming)`);
let ghostInWall = 0;
P.game.ghosts.forEach(g => {
  const t = P.grid()[g.row] && P.grid()[g.row][g.col];
  if (t === '#' || t === 'X') ghostInWall++;
});
ok(ghostInWall === 0, `ghosts sit on walkable tiles (violations=${ghostInWall})`);

head('scatter/chase alternates');
P.newGame(); tick(150);
const modeSeen = new Set();
for (let i = 0; i < 2400; i++) {          // 40s covers scatter(7s) -> chase(20s)
  tick(1);
  P.game.lives = 9;
  if (P.game.state === 'over') P.newGame();
  if (P.game.state === 'playing') modeSeen.add(P.game.mode);
}
ok(modeSeen.has('scatter') && modeSeen.has('chase'),
   `both scatter and chase occur (${[...modeSeen].join(',')})`);

head('tier six frightens the ghosts');
P.newGame(6); tick(150);
P.game.pac.x = 1 * 16 + 8; P.game.pac.y = (4+offset) * 16 + 8;
P.game.pac.col = 1; P.game.pac.row = 4+offset;
P.steer('up'); tick(30);
ok(P.game.powerTimer > 0 && P.game.ghosts.some(g => g.frightened),
   `eating a power pellet frightens ghosts (timer=${P.game.powerTimer.toFixed(2)})`);

head('eaten ghost returns home and revives');
const victim = P.game.ghosts.find(g => g.state === 'roam') || P.game.ghosts[0];
victim.state = 'eaten';
let revived = false;
for (let i = 0; i < 1200; i++) {
  tick(1);
  P.game.lives = 9;
  if (victim.state === 'roam' || victim.state === 'leaving' || victim.state === 'revive') { revived = true; break; }
}
ok(revived, `an eaten ghost finds its way home (state=${victim.state})`);

head('death costs a life');
P.newGame(); tick(150);
const livesBefore = P.game.lives;
const killer = P.game.ghosts.find(g => g.state === 'roam') || P.game.ghosts[0];
killer.state = 'roam'; killer.frightened = false;
killer.x = P.game.pac.x; killer.y = P.game.pac.y;
tick(180);
ok(P.game.lives === livesBefore - 1, `colliding with a ghost costs a life (${livesBefore} -> ${P.game.lives})`);

head('upgrade item is reachable and collectable');
P.newGame(); tick(150);
// Flood-fill the board from pac-man's start and require the item tile to be in it.
const ft = P.itemTile();
const fcol = Math.floor(ft.col), frow = Math.floor(ft.row);
const board = P.grid();
ok(board.slice(offset+12,offset+20).every(row=>row[9]===' ' && row[18]===' ') &&
   board[offset+17].slice(9,19).every(tile=>tile===' '),'open paths around ghost house');
const at = (c, r) => {
  if (r < 0 || r >= 31+offset) return '#';
  if (c < 0 || c >= 28) return r === 14+offset ? ' ' : '#';
  return board[r][c];
};
const walkable = (c, r) => { const t = at(c, r); return t !== '#' && t !== 'X' && t !== '-'; };
const reach = new Set(['13,'+(23+offset)]); const queue = [[13, 23+offset]];
while (queue.length) {
  const [c, r] = queue.shift();
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let nc = c + dc, nr = r + dr;
    if (nc < 0) nc += 28; if (nc >= 28) nc -= 28;
    const k = nc + ',' + nr;
    if (nr < 0 || nr >= 31+offset || reach.has(k) || !walkable(nc, nr)) continue;
    reach.add(k); queue.push([nc, nr]);
  }
}
ok(reach.has(fcol + ',' + frow),
   `item tile (${fcol},${frow}) is reachable from pac-man's start (tile=${JSON.stringify(at(fcol, frow))})`);

// The pickup test must actually be satisfiable by standing on that tile.
const hitTiles = [];
for (let r = 0; r < 31+offset; r++) for (let c = 0; c < 28; c++) {
  if (Math.abs((c + 0.5) * 16 - ft.col * 16) < 16 * 0.8 &&
      Math.abs((r + 0.5) * 16 - ft.row * 16) < 16 * 0.8) hitTiles.push(c + ',' + r);
}
ok(hitTiles.some(k => reach.has(k)),
   `at least one reachable tile can trigger the pickup (candidates=${hitTiles.join(' ')})`);

P.spawnItem();
P.game.ghosts.forEach(g => { g.state = 'house'; });
const scoreBefore = P.game.score;
P.game.pac.x = fcol * 16 + 8; P.game.pac.y = frow * 16 + 8;
P.game.pac.col = fcol; P.game.pac.row = frow;
tick(2);
ok(P.game.item === null, 'walking onto the item collects it');
ok(P.game.score===scoreBefore+50 && P.game.activeTier===1,'upgrade rewards and activates power');

head('level clears when the board is empty');
P.newGame();
ok(P.pellets() === 244, `fresh level starts with 244 uneaten pellets (got ${P.pellets()})`);
tick(150);
const targets = [];
const gr = P.grid();
for (let r = 0; r < 31+offset; r++) for (let c = 0; c < 28; c++) {
  if (gr[r][c] === '.' || gr[r][c] === 'o') targets.push([c, r]);
}
for (const [c, r] of targets) {
  if (P.game.state === 'levelclear' || P.game.level > 1) break;
  P.game.ghosts.forEach(g => { g.state = 'house'; });   // isolate: no deaths mid-sweep
  P.game.pac.x = c * 16 + 8; P.game.pac.y = r * 16 + 8;
  P.game.pac.col = c; P.game.pac.row = r;
  tick(1);
}
ok(P.pellets() === 0, `every pellet gets eaten through the real eat path (remaining=${P.pellets()})`);
ok(P.game.state === 'levelclear' || P.game.level > 1,
   `clearing the last pellet ends the level (state=${P.game.state})`);
tick(250);
ok(P.game.level === 2, `next level starts (level=${P.game.level})`);
ok(P.pellets() === 244, `board refills for the new level (pellets=${P.pellets()})`);

head('long burn-in: 90s of random play');
// Isolate movement and collection from ghost collisions.
P.configure({invincible:true});
P.newGame(); tick(60);
let fewestPellets = P.pellets();
let err = null;
try {
  for (let i = 0; i < 5400; i++) {
    tick(1);
    fewestPellets=Math.min(fewestPellets,P.pellets());
    // Randomised, not a fixed cycle: a repeating input pattern drives pac-man
    // into a deterministic orbit and he stops meeting new pellets.
    if (i % 13 === 0) P.steer(['up', 'left', 'down', 'right'][(testMath.random() * 4) | 0]);
  }
} catch (e) { err = e; }
ok(!err, 'no exception across 90s of play' + (err ? ' -> ' + err.message : ''));
ok(P.game.score >= 500, `score climbs through sustained play (score=${P.game.score}, level=${P.game.level})`);
ok(fewestPellets < 200, `sustained board progress (minimum=${fewestPellets})`);
let finalWall = 0;
P.game.ghosts.forEach(g => {
  const t = P.grid()[g.row] && P.grid()[g.row][g.col];
  if (t === '#' || t === 'X') finalWall++;
});
ok(finalWall === 0, `no ghost ended up inside a wall (violations=${finalWall})`);

head('configurable board and controls');
P.configure({ghosts:0,mode:'hold',invincible:false});
sandbox.PacConfig.maps.oddClassic=originalClassic;
for (const [map,def] of Object.entries(sandbox.PacConfig.maps)) {
  P.configure({map});
  P.newGame();
  const grid=P.grid(), pac=P.game.pac;
  const queue=[[pac.col,pac.row]], seen=new Set();
  let reachable=0;
  for(const [x,y] of queue) {
    const key=x+','+y;
    if(seen.has(key) || ![' ','.','o','T'].includes(grid[y]?.[x])) continue;
    seen.add(key);
    if(grid[y][x]==='.' || grid[y][x]==='o') reachable++;
    if(grid[y][x]==='T') {
      const {portalLeft,portalRight}=P.boardBounds();
      queue.push([x===portalLeft ? portalRight : portalLeft,y]);
    }
    queue.push([x+1,y],[x-1,y],[x,y+1],[x,y-1]);
  }
  if(P.itemTile()) ok(seen.has(Math.floor(P.itemTile().col)+','+Math.floor(P.itemTile().row))===(map!=='breach'),map+' initial item access');
  const separated=map==='refuge' || map==='breach';
  ok(reachable>0 && (separated ? reachable<P.pellets() : reachable===P.pellets()),map+' reachable '+reachable+'/'+P.pellets());
  if (map==='small') {
    const mid=(def.layout[0].length-1)/2;
    ok(def.tunnel===(def.layout.length-1)/2 && def.start.col===mid &&
       def.itemSpawn.col===mid+.5 && def.door.col===mid,map+' centered landmarks');
    const path=(x,y)=>seen.has(x+','+y);
    let wide=0,dead=0;
    for(const key of seen) {
      const [x,y]=key.split(',').map(Number);
      if(path(x+1,y) && path(x,y+1) && path(x+1,y+1)) wide++;
      if(grid[y][x]!=='T' && [path(x-1,y),path(x+1,y),path(x,y-1),path(x,y+1)].filter(Boolean).length<2) dead++;
    }
    const tunnel=P.mazeOffset()+def.tunnel;
    const {portalLeft,portalRight}=P.boardBounds();
    ok(!wide && !dead && path(portalLeft,tunnel) && path(portalRight,tunnel),
       map+' single-tile paths without dead ends and both tunnels accessible');
  }
  const [axis,dir,key]=map==='refuge' ? ['y','up','ArrowUp'] :
    map==='breach' ? ['x','right','ArrowRight'] : ['x','left','ArrowLeft'];
  const x=pac[axis];
  tick(160);
  ok(x===pac[axis],map+' hold idle');
  P.steer(dir);
  tick(5);
  listeners['win:keyup'].forEach(fn=>fn({key}));
  const stop=pac[axis];
  tick(8);
  ok(stop!==x && stop===pac[axis],map+' key release');
  P.configure({ghosts:6,invincible:true});
  tick(320);
  ok(P.game.ghosts.length===(def.door ? 6 : 0) && P.game.lives===3,map+' ghost count');
  P.configure({ghosts:0});
}
P.configure({map:'classic',mode:'junction'});
tick(200);
const junction=P.game.pac.x;
tick(30);
ok(P.game.pac.dir.name==='none' && P.game.pac.x===junction,'stop at junction');
function place(col,row) {
  Object.assign(P.game.pac,{col,row,x:16*col+8,y:16*row+8});
}
P.configure({mode:'hold',range:1,walls:false,hud:true});
const letter=P.hudTiles().find(c=>c.letter==='S');
place(letter.col,offset+1);
P.steer('up');
tick(14);
ok(P.game.pac.row===offset+1 && !P.hudEaten().length,'closed HUD boundary');
P.configure({walls:true});
tick(12);
ok(P.grid()[offset][letter.col]==='X' && P.game.pac.row===offset+1,'normal wall eating cannot cross HUD divider');
const beforeDivider=P.game.score;
P.configure({breakX:true});
tick(23);
ok(P.game.score===beforeDivider,'X divider and HUD do not award wall points');
listeners['win:keyup'].forEach(fn=>fn({key:'ArrowUp'}));
ok(P.grid()[offset][letter.col]===' ' && P.game.pac.row===1,'walk into HUD through wall');
ok(P.hudTiles().find(c=>c.letter==='S').glyph==='' && P.hudEaten().length===1,
   'only one letter eaten at range 1');
P.configure({hud:false,walls:false});
place(letter.col+1,1);
tick(2);
ok(P.hudEaten().length===1 && P.hudTiles().find(c=>c.letter==='C').glyph==='C','toggle preserves bites');
P.game.score=123;
const ones=P.hudTiles().find(c=>c.field===0 && c.place===0);
ok(ones.glyph==='3','live score');
P.configure({hud:true});
place(ones.col,ones.row);
tick(2);
P.game.score=149;
ok(P.hudTiles().find(c=>c.field===0 && c.place===0).glyph==='' &&
   P.hudTiles().find(c=>c.field===0 && c.place===1).glyph==='4','only eaten digit stays blank');
P.restartStage();
tick(150);
ok(!P.hudEaten().length,'new board restores HUD');
P.configure({range:3,wallRange:2,walls:true,hud:true});
place(letter.col,offset-1);
tick(2);
place(1,offset+3);
tick(2);
const scoreBeforeDeath=P.game.score;
const tilesBeforeDeath=JSON.stringify([P.grid(),P.hudEaten(),P.pellets()]);
ok(P.grid()[offset+3][1]===' ','power pellet consumed before death');
ok(P.grid()[offset][letter.col]===' ' && P.pellets()<244 &&
   P.hudEaten().length>=3,'independent ranges consume walls, pellets and multiple letters');
P.configure({walls:false,hud:false,ghosts:1,invincible:false});
tick(1);
ok(P.hudEaten().length>=3 && P.grid()[offset][letter.col]===' ','disabling preserves consumed tiles');
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam',frightened:false});
tick(1);
ok(P.game.state==='dying','ghost collision starts death');
tick(115);
ok(P.game.state==='ready' && P.game.score===scoreBeforeDeath &&
   JSON.stringify([P.grid(),P.hudEaten(),P.pellets()])===tilesBeforeDeath,
   'death preserves pellets, power pellets, walls, HUD and score');
P.configure({ghosts:0});
P.restartStage();
ok(!P.hudEaten().length && P.pellets()===244 && P.grid()[offset][letter.col]==='X' &&
   P.grid()[offset+3][1]==='o','explicit stage restart restores all tiles');
tick(140);
P.configure({walls:true,range:2,hud:false,breakX:false});
ok(!('high' in P.game),'no high score');
const wallRow=10+offset;
P.grid()[wallRow][2]='X';
place(1,wallRow);
tick(2);
ok(P.grid()[wallRow][1]===' ' && P.grid()[wallRow][0]==='T' && P.grid()[wallRow][2]==='X',
   'uncover teleport and preserve manually placed X');
P.game.level=20;
place(1,3+offset);
tick(1);
ok(!P.game.powerTimer && !P.settings().frightenGhosts,'tier zero does not trigger fear');
P.spawnItem();
ok(!!P.game.item,'spawn item');
P.upgrade('range');
P.upgrade('speed',1);
P.restartStage();
ok(P.settings().range===3 && P.settings().speed===9.4,'keep upgrades');
P.newGame();
ok(P.settings().range===2 && P.settings().speed===8.4,'clear upgrades on new game');
head('stage timer and cumulative power tiers');
P.configure({map:'classic',ghosts:0,mode:'hold',range:1,wallRange:1,walls:false,invincible:false});
P.newGame();
tick(150);
ok(P.settings().itemDelay===7 && P.game.stageTime<1 && !P.game.item,'ready time excluded');
P.game.state='paused';
const elapsed=P.game.stageTime;
tick(60);
ok(P.game.stageTime===elapsed,'paused timer');
P.game.state='playing';
tick(370);
ok(!P.game.item,'no early spawn');
tick(30);
ok(!!P.game.item && !P.spawnItem(),'single spawn at 7 seconds');
ok(playScreen.dataset.powered==='false','the uncollected upgrade stays monochrome');
const item=P.itemTile();
place(Math.floor(item.col),Math.floor(item.row));
tick(1);
ok(!P.game.item && !P.spawnItem() && P.game.powerTier===1,'no second pickup');
ok(playScreen.dataset.powered==='true','color starts on pickup before the title appears');
ok(!burstDigits,'early scores keep the normal HUD');
const pickupTime=P.game.stageTime;
const cutIn=sandbox.PacConfig.cutIn;
const cutInFrames=Math.round((cutIn.delay+cutIn.hold)*60);
tick(57);
ok(!upgradeDrawn && !upgradeCaption && P.game.hitStop>2,'no upgrade text during first second');
tick(5);
ok(upgradeDrawn && !upgradeCaption && P.game.stageTime===pickupTime,'title alone after one second');
tick(56);
ok(upgradeDrawn && !upgradeCaption,'caption waits another second');
tick(4);
ok(upgradeDrawn && upgradeCaption==="YOU'RE FASTER NOW!",'first caption joins the title');
tick(cutInFrames-125);
ok(upgradeDrawn && upgradeCaption && P.game.powerTimer===7,'both lines stay visible while power timer is frozen');
tick(5);
ok(!upgradeDrawn && !upgradeCaption && P.game.hitStop===0 && P.game.stageTime>pickupTime,'both lines clear at resume');
tick(870);
ok(!P.game.item && !P.game.powerTimer && P.nextItemIn()===null,'remaining power pellets block respawn');
ok(playScreen.dataset.powered==='false','timer expiry restores monochrome');
P.configure({ghosts:1});
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
tick(120);
ok(P.game.lives===2 && !P.spawnItem() && P.game.powerTier===1,'death keeps tier and item record');
P.configure({ghosts:0});
tick(110);
for (const row of [3,23]) for (const col of [1,26]) { place(col,row+offset); tick(1); }
ok(!P.game.powerPelletsLeft && P.nextItemIn()===null,'last pellet still has active power');
tick(430);
ok(!P.game.item && P.nextItemIn()>6.7,'respawn starts after power ends');
const pauseText=()=>P.screenTiles().cells.filter(c=>c.action==='pause-btn').map(c=>c.glyph).join('').trim();
listeners['pause-btn:click'][0]();
const frozen=P.nextItemIn();
tick(60);
ok(P.game.state==='paused' && P.nextItemIn()===frozen && pauseText()==='RESUME',
   'pause button freezes respawn and offers RESUME');
listeners['pause-btn:click'][0]();
ok(P.game.state==='playing' && pauseText()==='PAUSE','resume button restores gameplay and PAUSE');
tick(390);
ok(!P.game.item && !P.game.powerPelletsLeft,'no early respawn');
const beforeRefill=P.pellets();
tick(30);
ok(!P.game.item && P.grid()[Math.floor(item.row)][Math.floor(item.col)]==='o' &&
   P.game.powerPelletsLeft===1 && P.pellets()===beforeRefill+1,'power pellet replaces repeat item');
place(Math.floor(item.col),Math.floor(item.row));
tick(1);
ok(P.game.powerTier===1 && P.game.activeTier===1 && !P.game.hitStop &&
   !P.game.powerPelletsLeft && P.pellets()===beforeRefill,'refill activates power without upgrading');
P.setPowerTier(8);
place(Math.floor(item.col),Math.floor(item.row));
tick(1);
ok(P.game.activeTier===8 && P.game.powerTier===8 && P.game.powerTimer===0 && !P.game.item,'max tier still activates');
ok(P.game.powerPelletsLeft===P.pellets() && !P.grid().some(row=>row.includes('.')),'all remaining pellets converted');
P.setPowerTier(1);
P.configure({ghosts:0,itemDelay:0});
for(let tier=1;tier<=8;tier++){
  P.restartStage();
  if(tier>=7) ok(P.game.ghosts.length===1,'stage restart restores configured roster');
  tick(140);
  if(tier>1) {
    place(Math.floor(item.col),Math.floor(item.row));
    tick(cutInFrames-5);
    ok(upgradeDrawn && upgradeCaption===sandbox.PacConfig.upgradeMessages[tier-1],'caption for tier '+tier);
    tick(6);
  }
  ok(P.game.powerTier===tier && (tier===1 || P.game.activeTier===tier),'upgrade activates tier '+tier);
  const lives=P.game.lives;
  place(1,offset+3);
  tick(1);
  const duration=tier===8 ? 0 : 7;
  ok(playScreen.dataset.grade===String(tier),'power palette follows active tier '+tier);
  ok(pixelated===(tier===8),'only tier eight enlarges a reduced playfield at tier '+tier);
  ok(frightBar.max===7 && frightBar.value===P.game.powerTimer,'bar uses current pellet duration');
  ok(P.game.activeTier===tier && P.settings().speed===(tier===8 ? 30 : 13) && P.settings().ghostSpeed===(tier>=3 ? 2 : 5) &&
    P.game.lives===lives && P.game.shield===(tier>=2) && Math.abs(P.game.powerTimer-duration)<.05 &&
    P.settings().range===(tier>=7 ? 3 : tier>=4 ? 2 : 1) && P.settings().walls===(tier>=7) && P.settings().frightenGhosts===(tier>=6),
    'power tier '+tier);
  if(tier===2) {
    P.configure({ghosts:1});
    const ghost=P.game.ghosts[0];
    const wave=P.game.waveTimer;
    Object.assign(ghost,{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
    tick(2);
    ok(!ghost.frightened && P.game.waveTimer<wave && !P.game.shield && P.game.shieldGrace>0 &&
       P.game.lives===lives && P.game.state==='playing','one shield absorbs contact without stopping chase');
    P.configure({ghosts:0});
    ok(!P.game.shield,'settings refresh cannot replenish a shield');
  }
  if(tier===6){
    const lifeCount=P.game.lives;
    P.configure({ghosts:4});
    place(26,offset+3);
    for (const g of P.game.ghosts) Object.assign(g,{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
    tick(1);
    ok(P.game.ghosts.length===0 && P.game.shield && P.game.lives===lifeCount+4,'four ghosts removed and four lives gained');
    const frozenState=()=>JSON.stringify([P.game.stageTime,P.game.powerTimer,P.game.pops,P.game.pac.x,P.game.pac.y]);
    const stopped=frozenState();
    tick(178);
    ok(P.game.hitStop>0 && frozenState()===stopped,'simultaneous catches freeze timers, movement and score popup');
    ok(!lifePopup,'life count is withheld throughout the three-second dim');
    tick(3);
    ok(lifePopup==='+4' && P.game.hitStop>0 && frozenState()===stopped,'one life animation reports four catches');
    tick(Math.round(sandbox.PacConfig.feedback.firstCatchTail*60));
    ok(P.game.hitStop===0 && P.game.stageTime>JSON.parse(stopped)[0] &&
       P.game.stageTime-JSON.parse(stopped)[0]<.05,'first catch shares one stop and tail without catch-up');
    P.configure({ghosts:4});
    ok(P.game.ghosts.length===4,'re-entering the same count gives exactly four ghosts');
    P.configure({ghosts:6});
    ok(P.game.ghosts.length===6 && P.game.lives===lifeCount+4,'no count offset or repeated life reward');
    P.configure({ghosts:1});

  }
  if (tier===8) {
    tick(480);
    ok(P.game.activeTier===8 && !P.game.powerTimer && P.settings().footprint===10 &&
       P.settings().speed===30 && !frightBar.value,'tier eight is permanent with no countdown');
    continue;
  }
  if ([4,5,7].includes(tier)) {
    tick(1);
    const grid=P.grid();
    ok(grid[offset+2][1]===' ' && grid[offset+1][1]===' ' &&
       grid[offset+1][2]===(tier>=7 ? ' ' : tier>=5 ? 'o' : '.') &&
       P.game.pulls.length>0,'pellet pull radius and trails at tier '+tier);
    ok([2,3,4].every(r=>grid[offset+r][2]===(tier>=7 ? ' ' : '#') &&
       grid[offset+r][3]==='#' && grid[offset+r][0]===(tier>=7?'T':'#')),'separate wall radius at tier '+tier);
    if (tier===7) ok(P.settings().wallRange===2 && !P.settings().breakX,'merged tier breaks 3x3 walls only');
    ok(P.settings().pacScale===(tier>=7 ? 1.75 : 1),'player size at tier '+tier);
  }
  if (tier===4) {
    const grid=P.grid(), cx=12, cy=offset+8;
    for(let y=-2;y<=2;y++) grid[cy+y].fill('.',cx-2,cx+3);
    const remaining=P.pellets();
    place(cx,cy);
    tick(1);
    const pattern=grid.slice(cy-2,cy+3).map(row=>row.slice(cx-2,cx+3).join(''));
    ok(remaining-P.pellets()===13 && pattern.join('|')==='.. ..|.   .|     |.   .|.. ..',
       'magnet takes exactly 13 tiles including the four tips and single diagonals');
  }
  P.game.powerTimer=1.5;
  tick(1);
  ok(frightBar.dataset.phase==='ending' && frightBar.value<1.5,'bar warns during final seconds');
  P.game.powerTimer=.001;
  tick(1);
  ok(frightBar.value===0,'bar clears when power expires');
  ok(!P.settings().walls && P.settings().speed===8.4 && P.settings().range===1 && P.settings().pacScale===1 && P.settings().wallRange===1,'power expires');
}
P.newGame();
ok(!P.game.powerTier && P.game.ghosts.length===1,'new game restores ghosts and tier');
P.configure({ghosts:1});
P.setPowerTier(5);
sandbox.PacConfig.chapters=[[{map:'small',clear:({game})=>game.ghosts.length===0}],[{map:'classic'}]];
P.goTo(0,0);
P.upgrade('speed',1);
tick(140);
P.spawnItem();
place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
tick(cutInFrames+182);
ok(!P.game.ghosts.length && P.game.hitStop>0 && P.game.upgradeMessage===null,
   'overlapping first catch follows the upgrade and has its own reward pause');
tick(Math.round(sandbox.PacConfig.feedback.firstCatchTail*60));
ok(!P.game.ghosts.length && P.game.state==='levelclear','last ghost eaten before stage transition');
tick(140+Math.round(sandbox.PacConfig.mapLog.seconds*60));
ok(P.game.ghosts.length===1,'next chapter restores full ghost count');
ok(P.game.chapter===1 && P.game.level===2 && P.settings().map==='classic' &&
   P.settings().speed===9.4 && P.game.powerTier===6,'advance across chapters with upgrades');

head('conversion preserves board progress');
sandbox.PacConfig.chapters=[[{map:'classic'}]];
P.configure({ghosts:0,mode:'hold',itemDelay:60});
P.newGame(6);
tick(140);
place(1,offset+1);
tick(1);
const beforeConversion=P.pellets();
const scoreBeforeConversion=P.game.score;
place(1,offset+3);
tick(1);
ok(P.pellets()<beforeConversion && P.pellets()===P.game.powerPelletsLeft &&
   P.grid()[offset+1][1]===' ' && P.game.score===scoreBeforeConversion+50*(beforeConversion-P.pellets()),
   'conversion changes only uneaten dots without adding score or extra targets');

head('pink gate uses wall tiles');
P.newGame();
tick(140);
const gate=offset+12;
debrisColors.clear();
shakePeak=0;
place(13,gate-1);
P.steer('down');
tick(12);
ok(P.game.pac.row===gate-1 && P.grid()[gate].slice(13,15).join('')==='##','closed gate blocks player');
ok(!debrisColors.size && !shakePeak,'intact walls do not emit debris or shake');
P.configure({walls:true,wallRange:1});
place(13,gate-1);
const beforeGate=P.game.score;
tick(2);
ok(P.grid()[gate][13]===' ' && P.grid()[gate][14]==='#','single bite removes only one gate tile');
ok(P.game.score===beforeGate+sandbox.PacConfig.wallPoints,'one gate tile grants wall points once');
ok(debrisColors.has('#ffe0ec') && shakePeak>0 && shakePeak<=2,'gate emits pink fragments and small shake');
listeners['win:keyup'].forEach(fn=>fn({key:'ArrowDown'}));
tick(25);
ok(fragmentsDrawn===0,'debris expires after impact');
P.restartStage();
tick(140);
ok(P.grid()[gate].slice(13,15).join('')==='##','stage reset restores gate');
P.configure({wallRange:2});
place(13,gate-1);
tick(1);
ok(P.grid()[gate].slice(13,15).join('')==='  ','area bite removes both gate tiles');
P.configure({walls:false,wallRange:1});

head('continuous power pellet chain');
P.configure({ghosts:2,mode:'hold',ghostHitStop:0});
P.newGame(6);
const initialHeading=P.game.ghosts[0].dir;
tick(140);
const runner=P.game.ghosts[0];
Object.assign(runner,{x:13*16+4,y:(offset+11)*16+8,col:13,row:offset+11,dir:initialHeading});
const originalDir=runner.dir;
const previousMode=P.game.mode;
P.game.waveTimer=.001;
tick(1);
ok(P.game.mode!==previousMode && runner.dir===originalDir,'wave switch preserves mid-tile direction');
P.game.ghostChain=3;
place(1,offset+3);
tick(1);
ok(runner.frightened && runner.dir===originalDir && P.game.ghostChain===0,
   'first activation preserves direction and resets the chain');
const fleeingDir=runner.dir;
Object.assign(P.game.ghosts[1],{x:P.game.pac.x,y:P.game.pac.y,state:'roam',frightened:true});
tick(1);
P.game.powerTimer=1;
place(1,offset+1);
tick(1);
ok(runner.dir===fleeingDir && P.game.ghostChain===1 && P.game.powerTimer>6.9,
   'converted pellet extends power without reversing or losing the first catch');
const chainScore=P.game.score;
Object.assign(runner,{x:P.game.pac.x,y:P.game.pac.y});
tick(1);
ok(P.game.score===chainScore+400,'second ghost still awards 400');
P.configure({ghostHitStop:.5});

head('frame test');
P.configure({map:'frame',mode:'hold',ghosts:0,itemDelay:60});
P.newGame(7);
tick(130);
const bounds=P.boardBounds(), top=P.mazeOffset();
const edgeCol=bounds.left+1;
ok(bounds.left>0 && bounds.top>0 && P.grid()[0][0]==='X' && P.pellets()===244,'frame surrounds intact maze');
place(bounds.right-1,top+3);
tick(2);
ok(P.grid()[top+3][bounds.right]==='X' && !P.settings().breakX,'tier seven cannot breach frame');
P.setPowerTier(8);
place(edgeCol,top+1);
tick(2);
ok(P.settings().speed===30 && !P.settings().breakX && !P.settings().hud,'tier eight protects frame and HUD');
P.steer('up');
tick(30);
listeners['win:keyup'].forEach(fn=>fn({key:'ArrowUp'}));
ok(P.game.pac.row===top+1 && P.grid()[0][edgeCol]==='X' && P.grid()[top][edgeCol]==='X',
   'player stops below divider');
P.setPowerTier(7);
ok(!P.settings().breakX && P.grid()[0][edgeCol]==='X' && P.settings().speed===8.4,'lowering tier restores speed');
P.restartStage();
ok(P.grid()[0][edgeCol]==='X' && P.grid()[top][edgeCol]==='X','restart restores frame');
P.configure({hud:true,range:1,mode:'hold'});
tick(125);
const controls=P.screenTiles().cells.filter(c=>c.kind==='button');
ok(controls.length===81 && new Set(controls.map(c=>c.row+','+c.col)).size===81,
   'three independent 9 by 3 button surfaces');
const restartCell=controls.find(c=>c.action==='restart-btn' && c.glyph==='R');
place(restartCell.col,restartCell.row);
tick(2);
const fragments=P.screenTiles().cells.filter(c=>c.action==='restart-btn');
ok(fragments.filter(c=>c.glyph==='').length===1 && fragments.some(c=>c.glyph==='E'),
   'one button fragment consumed without removing its neighbors');
P.configure({hud:false});
P.configure({map:'classic'});

head('permanent 12 by 12 area');
P.configure({map:'frame',ghosts:0,mode:'hold'});
P.newGame(8);
tick(121);
ok(P.game.activeTier===8 && P.settings().footprint===10,'tier eight activates on spawn');
const area=P.grid();
for (let r=2;r<16;r++) for (let c=2;c<16;c++) area[r][c]=(c+r)%2 ? 'X' : '#';
place(8,8);
tick(2);
ok(area.slice(2,16).every((row,y)=>row.slice(2,16).every((t,x)=>
  (t===' ')===(x>=1 && x<=12 && y>=1 && y<=12 && (x+y)%2===0))),'12x12 only eats ordinary walls');
P.restartStage();
ok(P.settings().footprint===10 && P.game.activeTier===8,'permanent on stage restart');
P.setPowerTier(0);
P.configure({map:'classic'});

head('shield persistence and second collision');
sandbox.PacConfig.chapters=[[{map:'classic'}]];
P.configure({ghosts:0,itemDelay:60,mode:'hold'});
P.newGame(2);
tick(140);
place(1,offset+3);
tick(440);
ok(P.game.shield && !P.game.powerTimer,'unused shield survives power expiry');
function collide() {
  P.configure({ghosts:1});
  Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
  tick(1);
}
collide();
P.configure({ghosts:0});
tick(65);
collide();
ok(P.game.state==='dying' && !P.game.shield,'second impact after grace is lethal');

head('time scale and legacy ghost hit-stop');
sandbox.PacConfig.power.removeEatenGhosts=false;
P.configure({ghosts:1,timeScale:0.5,mode:'hold',itemDelay:60});
sandbox.PacConfig.chapters=[[{map:'classic'}]];
P.newGame(6);
tick(300);
ok(Math.abs(P.game.stageTime-.5)<.02,'half speed retains fixed simulation steps');
place(1,offset+3);
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
tick(2);
ok(P.game.ghosts[0].state==='eaten' && P.game.hitStop>0,'normal ghost also triggers hit-stop');
const frozenGhost=P.game.ghosts[0].x, frozenTimer=P.game.powerTimer;
P.game.state='paused';
const frozenStop=P.game.hitStop;
tick(20);
ok(P.game.hitStop===frozenStop,'manual pause suspends hit-stop');
P.game.state='playing';
tick(26);
ok(P.game.ghosts[0].x===frozenGhost && P.game.powerTimer===frozenTimer,'eyes and fright timer freeze');
tick(6);
ok(!P.game.hitStop && P.game.powerTimer<frozenTimer,'hit-stop uses real time at half speed');
P.configure({timeScale:1,ghostHitStop:0});
P.newGame(6);
tick(140);
place(1,offset+3);
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
tick(2);
ok(P.game.ghosts[0].state==='eaten' && !P.game.hitStop,'zero disables hit-stop');

sandbox.PacConfig.power.removeEatenGhosts=true;
head('synchronized base and power arrangements');
let track, starts=0;
const musicParts=[];
const victories=[];
const shatterSounds=[];
function audioParam() {
  return {value:0, bends:[],
    setValueAtTime(v){this.value=v;},
    setTargetAtTime(v){this.value=v;},
    cancelScheduledValues(){this.bends=[];},
    linearRampToValueAtTime(v,time){this.bends.push(v);this.rampEnd=time;},
    exponentialRampToValueAtTime:noop2};
}
const cueStarts=[];
const cueFrequencies=[];
sandbox.AudioContext=class {
  constructor(){this.currentTime=0;this.destination={};}
  createBuffer(channels,size){const data=new Float32Array(size);return {getChannelData:()=>data};}
  createBufferSource(){
    return {playbackRate:audioParam(),detune:audioParam(),connect(node){this.volume=node.gain;},
      start(time){
        if (!this.loop) {
          if (this.buffer.getChannelData(0).length>24000) victories.push(this.buffer);
          else shatterSounds.push(this.buffer);
          return;
        }
        track=this;
        musicParts.push(this);
        this.startAt=time;
        starts++;
      },stop(){this.stopped=true;}};
  }
  createGain(){return {gain:audioParam(),connect:noop2};}
  createBiquadFilter(){return {frequency:audioParam(),gain:audioParam(),connect:noop2};}
  createWaveShaper(){return {connect:noop2};}
  createOscillator(){
    const frequency=audioParam();
    return {frequency,connect:noop2,start(t){cueStarts.push(t);cueFrequencies.push(frequency.value);},stop:noop2};
  }
};
function keypress(key) {
  listeners['win:keydown'].forEach(fn=>fn({key,preventDefault:noop2}));
  tick(1);
}
P.configure({ghosts:0,itemDelay:60});
P.newGame();
listeners['restart-btn:click'][0]();
tick(140);
const [lead,backing]=musicParts;
const samples=lead.buffer.getChannelData(0);
ok(lead.startAt===backing.startAt && lead.volume.value===1 && backing.volume.value===0 &&
   lead.loop && backing.loop && backing.buffer.getChannelData(0).length===samples.length,
   'both loops start in phase with only the existing melody audible');
ok(backing.buffer.getChannelData(0).some(v=>v>.02) &&
   samples.every((v,i)=>Math.abs(v+backing.buffer.getChannelData(0)[i])<1),'full mix adds sound without clipping');
ok(track.loop && samples.some(v=>v>.01) && samples.every(v=>Math.abs(v)<1),'audible looping PCM without clipping');
P.game.hitStop=.5;
tick(1);
ok(track.playbackRate.value===1,'ordinary hit-stop keeps music at normal speed');
tick(31);
P.spawnItem();
cueStarts.length=0;
place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
tick(1);
ok(cueStarts.filter(t=>t>0).length>=4,'upgrade schedules a rising multi-note cue');
ok(Math.abs(lead.playbackRate.value-cutIn.slowRate)<.02 &&
   lead.playbackRate.value===backing.playbackRate.value && backing.volume.value===1 &&
   starts===2 && !gameCanvas.style.transform,'both parts slow immediately before the cut-in');
ok(lead.playbackRate.bends[0]===1 && backing.playbackRate.bends[0]===1 &&
   lead.playbackRate.rampEnd===backing.playbackRate.rampEnd &&
   Math.abs(lead.playbackRate.rampEnd-cutIn.delay-cutIn.shakeSeconds)<.02,'one synchronized ramp through impact');
cueStarts.length=0;
tick(62);
ok(upgradeDrawn && gameCanvas.style.transform && cueStarts.length>=3,'impact shakes the whole canvas with a hit cue');
const titleCue=cueStarts.slice();
tick(23);
ok(upgradeDrawn && !gameCanvas.style.transform && lead.playbackRate.value===1 &&
   backing.playbackRate.value===1,'title remains at normal speed after brief shake');
cueStarts.length=0;
tick(37);
ok(upgradeCaption && gameCanvas.style.transform && cueStarts.length>=3 &&
   lead.playbackRate.value===1 && backing.playbackRate.value===1,'caption repeats impact without a second music slowdown');
tick(cutInFrames-121);
ok(backing.volume.value===1 && playScreen.dataset.powered==='true','full arrangement continues after the splash');
P.game.powerTimer=.001;
tick(2);
ok(backing.volume.value===0 && lead.volume.value===1 && starts===2,'power expiry drops backing without restarting');
place(1,offset+3);
tick(1);
ok(backing.volume.value===1 && starts===2 && playScreen.dataset.powered==='true','pellet restores color and accompaniment');
P.game.level=6;
tick(1);
ok(lead.playbackRate.value===1+5*cutIn.ratePerLevel && backing.playbackRate.value===lead.playbackRate.value,
  'higher levels accelerate both synchronized parts while powered');
P.game.level=100;
tick(1);
ok(lead.playbackRate.value===cutIn.maxRate && backing.playbackRate.value===cutIn.maxRate,'tempo is bounded');
P.game.level=1;
for(const key of ['m','p']) {
  keypress(key);
  ok(lead.playbackRate.value===0 && backing.playbackRate.value===0,'music stops on '+key);
  keypress(key);
  ok(lead.playbackRate.value===1 && backing.playbackRate.value===1 && starts===2,'both loops resume on '+key);
}

const original=lead;
P.setPowerTier(5);
P.restartStage();
tick(140);
P.spawnItem();
place(Math.floor(item.col),Math.floor(item.row));
tick(1);
ok(P.game.powerTier===6 && !P.game.ateGhost && track===backing && !original.stopped,
   'unlocking fright alone keeps the original music');
tick(cutInFrames+1);
P.configure({ghosts:1,ghostHitStop:.5});
cueFrequencies.length=0;
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam',frightened:true});
tick(1);
P.configure({ghosts:0});
ok(!lead.volume.value && !backing.volume.value && !cueFrequencies.includes(1976),
   'first ghost stops both parts before awarding the life cue');
tick(178);
ok(!cueFrequencies.includes(1976) && !lifePopup,'no early life announcement');
tick(3);
ok(!lead.volume.value && cueFrequencies.includes(1976) && lifePopup==='+1','life chime sounds alone');
tick(116);
ok(!lead.volume.value && !backing.volume.value,'both tracks stay silent for the two-second life display');
tick(4);
ok(!original.stopped && starts===2 && P.game.ateGhost && track===backing,
   'first catch retains the original synchronized sources');
ok(!lead.volume.value && !backing.volume.value,'both parts stay muted after the life display');
P.configure({ghosts:1});
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam',frightened:true});
tick(1);
ok(P.game.hitStop>.47 && P.game.hitStop<=.5 && !lead.volume.value,
   'the second ghost uses only a half-second stop and keeps the silence');
tick(31);
P.configure({ghosts:0});
P.game.powerTimer=.001;
tick(2);
P.restartStage();
tick(1);
ok(!P.game.activeTier && !backing.volume.value && !lead.volume.value &&
   !backing.playbackRate.value && !lead.playbackRate.value,'both parts pause during READY');
tick(121);
ok(!lead.volume.value && !backing.volume.value,'same board restart keeps the silence');
const savedClear=sandbox.PacConfig.clear;
sandbox.PacConfig.clear=()=>true;
tick(1);
sandbox.PacConfig.clear=savedClear;
tick(330);
ok(P.game.level===2 && lead.detune.value!==0 && backing.detune.value===lead.detune.value,
   'the next level resumes with shared pitch modulation');
P.game.level=1;
ok(lead.volume.value===1 && backing.volume.value===0 &&
   lead.playbackRate.value===sandbox.PacConfig.music.caughtRate &&
   lead.playbackRate.value===backing.playbackRate.value,'monochrome keeps the accelerated theme');
cueStarts.length=0;
P.spawnItem();
ok(!cueStarts.length,'item appears silently after first ghost');
place(Math.floor(item.col),Math.floor(item.row));
tick(63);
ok(upgradeDrawn && !upgradeCaption && !gameCanvas.style.transform &&
   !cueStarts.length && track.playbackRate.value===cutIn.slowRate && !track.playbackRate.bends.length,
   'quiet title holds the slow rate without impact or shake');
tick(60);
ok(upgradeCaption==='EAT THE WALLS.' && !gameCanvas.style.transform && !cueStarts.length &&
   lead.playbackRate.value===cutIn.slowRate,'quiet caption keeps the same slow rate');
tick(cutInFrames-120);
ok(!upgradeDrawn && lead.playbackRate.value>=sandbox.PacConfig.music.wallRate,
   'tier seven accelerates after the quiet cut-in');
P.setPowerTier(5);
tick(1);
ok(!P.game.ateGhost && !lead.detune.value && lead.playbackRate.value===1,
   'lowering tier removes distortion and pitch modulation');
P.setPowerTier(6);
tick(1);
ok(!P.game.ateGhost && !lead.detune.value,'tier switch alone cannot start modulation');
P.newGame();
tick(1);
ok(starts===2 && track===backing,'new game reuses the original loops');

head('magnet and pellet wave');
P.newGame(3);
tick(125);
P.spawnItem();
place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
tick(cutInFrames+2);
cueFrequencies.length=0;
place(3,offset+1);
tick(1);
ok(cueFrequencies.filter(hz=>hz>330 && hz<950 && hz!==880).length>=2,
   'a cluster of dots produces a rising magnet arpeggio');
P.newGame(4);
tick(125);
P.spawnItem();
place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
cueFrequencies.length=0;
tick(1);
ok(P.pellets()===P.game.powerPelletsLeft && !cueFrequencies.includes(2093),
   'tier five converts the board immediately but waits to sound the wave');
tick(cutInFrames+40);
ok(cueFrequencies.filter(hz=>hz===2093).length===1,'one wave chime after the title clears');
ok(ringFill,'tier five draws hollow rings after the wave');
P.setPowerTier(6);
tick(1);
ok(!ringFill,'unlocking fright fills the rings even between power-ups');
P.newGame();

head('campaign and camera');
delete sandbox.PacConfig.maps.oddClassic;
delete sandbox.PacConfig.maps.frame;
sandbox.PacConfig.maps.classic=originalClassic;
sandbox.PacConfig.chapters=campaign;
sandbox.PacConfig.playfield=playfield;
ok(Object.values(sandbox.PacConfig.maps).every(m=>m.layout.length<=31 && m.layout[0].length<=28),
   'classic is the largest authored maze');
P.goTo(0,0);
ok(P.settings().map==='tiny','first level uses tiny board');
P.configure({ghosts:0,walls:true,wallRange:1,hud:true,mode:'hold',speed:8.4,timeScale:1});
P.newGame();
P.goTo(0,1);
tick(140);
const layoutKey=()=>JSON.stringify(P.hudTiles().map(({col,row,letter})=>[col,row,letter]));
const fixedLayout=layoutKey();
const surfaceKey=()=>JSON.stringify(P.screenTiles().cells.map(({col,row})=>[col,row]));
const fixedSurface=surfaceKey();
const frameSize=P.screenTiles();
function checkBanner(label) {
  const rows=sandbox.PacConfig.maps[P.settings().map].layout.length;
  const firstLane=frameSize.top+Math.floor((playfield.rows-rows)/2);
  ok(banner?.text===label && banner.x===frameSize.left*16 && banner.w===playfield.cols*16 &&
     banner.y===frameSize.top*16 && banner.h>0 && banner.y+banner.h<=firstLane*16,
     label+' stays inside the field above the first lane on '+P.settings().map);
}
ok(frameSize.cells.every(({col,row})=>col>=frameSize.left && col<frameSize.left+playfield.cols &&
   ((row>=7 && row<=8) || row===44 || (row>=46 && row<=48))),
   'HUD and controls stay within the inner frame');
ok(frameSize.left===31 && frameSize.top===10 && frameSize.cols===95 && frameSize.rows===53 &&
   2*frameSize.left+playfield.cols===frameSize.cols,
   'symmetric widescreen X margins around the 33x33 playfield');
ok(['mute-btn','restart-btn','pause-btn'].every((id,i)=>{
  const tiles=frameSize.cells.filter(c=>c.action===id);
  return tiles.length===27 && tiles.every(c=>c.col-frameSize.left===1+i*11+c.x && c.row===46+c.y);
}), 'all button fragments retain their original positions relative to the playfield');
const portalRow=P.mazeOffset()+2;
const edge=P.grid()[portalRow];
ok(edge[5]==='#' && edge[27]==='#','paired portals hidden by ordinary walls');
place(6,portalRow);
P.steer('left');
tick(16);
listeners['win:keyup'].forEach(fn=>fn({key:'ArrowLeft'}));
ok(edge[5]==='T' && edge[27]==='T' && P.game.pac.col===27 && edge[4]==='#' && edge[28]==='#',
   'newly exposed portal wraps just outside the small maze');
P.configure({walls:false});
place(27,portalRow);
P.steer('right');
tick(8);
listeners['win:keyup'].forEach(fn=>fn({key:'ArrowRight'}));
ok(P.game.pac.col===5 && edge[5]==='T','reverse warp still works without wall eating');
const firstLetter=P.hudTiles().find(cell=>cell.letter);
place(firstLetter.col,firstLetter.row);
tick(2);
for (const map of ['small','pincer','middle','field','junctions','classic','refuge']) {
  const beforeLevel=P.game.level;
  if (map!=='small') {
    tick(125);
    if (!P.game.item) P.spawnItem();
    place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
    tick(cutInFrames+5);
    ok(P.game.itemSpawned && !P.game.item,'collected upgrade before advancing to '+map);
    if (map==='classic' || map==='refuge') {
      const fear=map==='refuge';
      ok(P.settings().map===(fear?'classic':'junctions') &&
         P.game.powerTier===(fear?6:5) && P.settings().frightenGhosts===fear &&
         !P.grid().some(row=>row.includes('.')), 'conversion and fear unlock on the intended maps');
    }
  } else {
    P.spawnItem();
  }
  P.game.state='levelclear';
  P.game.timer=.05;
  tick(1);
  if (!P.game.chapter && !P.game.stage) checkBanner('LEVEL '+beforeLevel+' CLEAR');
  else ok(clearLabel==='LEVEL '+beforeLevel,'the victory display shows the cleared level');
  tick(19);
  if (map!=='small') {
    const log=sandbox.PacConfig.mapLog;
    ok(P.game.state==='maplog' && mapLogLines.join()===log.lines[0],'first log line follows clear');
    tick(Math.round(log.seconds*60)-30);
    ok(mapLogLines.join()===log.lines.join() && P.game.level===beforeLevel,'complete map log before swipe');
    ok(!mapLogLines.includes('격리 맵 이동'),'no quarantine warning without a ghost removal');
    tick(30);
  }
  ok(layoutKey()===fixedLayout && P.grid().length===38 && P.grid()[0].length===33 &&
     P.hudEaten().length===1,'stationary 33-column HUD retains damage');
  ok(surfaceKey()===fixedSurface,'screen controls stay aligned across swipes');
  const def=sandbox.PacConfig.maps[map], bounds=P.boardBounds();
  ok(P.game.level===beforeLevel+1 && P.game.itemSpawned===(P.settings().itemDelay===0),'clear advances display and initializes pickup');
  const tunnel=P.grid()[P.mazeOffset()+def.tunnel];
  ok(tunnel[bounds.portalLeft]==='T' && tunnel[bounds.portalRight]==='T','portal alignment '+map);
  ok(P.game.state==='swipe' && P.settings().map===map && P.game.stageTime===0,
     'swipe into '+map+' with gameplay frozen');
  const width=playfield.cols*16;
  const center=(width-P.grid()[0].length*16)/2;
  ok(outgoing<0 && outgoing>-width && incoming-center===width+outgoing,
     'both views travel together at native tile size');
  tick(40);
  ok(P.game.state==='ready' && P.game.stageTime===0,'ready after swipe');
  checkBanner('READY!');
}

head('campaign reset and route checks');
P.resetSettings();
P.goTo(0,6);
P.setPowerTier(5);
tick(125);
P.spawnItem();
place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
tick(cutInFrames+5);
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam',frightened:true});
tick(310);
P.game.state='levelclear';
P.game.timer=.01;
tick(240);
ok(P.game.state==='maplog' && mapLogLines.includes('격리 맵 이동'),'ghost removal triggers quarantine log');
tick(40);
ok(P.settings().map==='refuge' && !P.game.removedGhostThisLevel,'ghost removal flag resets on the next board');
P.resetSettings();
P.game.state='levelclear';
P.game.timer=.01;
tick(60);
ok(P.game.level===2 && P.settings().map==='small','intro advances without an upgrade');
P.setPowerTier(2);
P.game.state='levelclear';
P.game.timer=.01;
tick(60);
ok(P.game.level===3 && P.settings().map==='small','previous upgrades do not unlock a skipped stage');
P.configure({map:'classic',ghosts:4,ghostSpeed:10});
P.resetSettings();
ok(P.game.level===1 && P.settings().map==='tiny' && !P.game.ghosts.length &&
   P.settings().ghostSpeed===5 && !P.settings().walls,'reset restores authored stage settings');
for (const [level,stage] of campaign[0].entries()) {
  P.goTo(0,level);
  const def=sandbox.PacConfig.maps[stage.map];
  const {mazeLeft,mazeTop,portalLeft,portalRight}=P.boardBounds();
  const grid=P.grid(), pac=P.game.pac;
  const seen=new Set(), queue=[[pac.col,pac.row]];
  let dots=0,deadEnds=0;
  const open=(x,y)=>[' ','.','o','T'].includes(grid[y]?.[x]);
  for (const [x,y] of queue) {
    const key=y*grid[0].length+x;
    if (seen.has(key)) continue;
    seen.add(key);
    if (grid[y][x]==='.' || grid[y][x]==='o') dots++;
    const exits=[[x-1,y],[x+1,y],[x,y-1],[x,y+1]].filter(([c,r])=>open(c,r));
    if (grid[y][x]==='T') exits.push([x===portalLeft ? portalRight : portalLeft,y]);
    if (exits.length<2) deadEnds++;
    queue.push(...exits);
  }
  const reached=(x,y)=>seen.has(y*grid[0].length+x);
  const pickup=P.itemTile();
  if(stage.map==='refuge') {
    ok(deadEnds>2 && reached(Math.floor(pickup.col),Math.floor(pickup.row)) &&
      !reached(mazeLeft+def.door.col,mazeTop+def.door.row-1),'branching path to upgrade below isolated ghosts');
    P.setPowerTier(6);
    tick(125);
    const x=Math.floor(pickup.col), y=Math.floor(pickup.row);
    place(x,y);
    tick(cutInFrames+5);
    ok(P.game.powerTier===7 && grid[y-1][x]===' ' && open(x,y-2),'refuge pickup opens the upper passage');
    P.game.state='levelclear';
    P.game.timer=.01;
    tick(2);
    ok(P.game.state==='maplog' && mapLogLines.join()==='중지 중지 중지','refuge warning starts immediately');
    tick(21);
    ok(mapLogLines.length===4 && mapLogLines.every(line=>line==='중지 중지 중지'),'four rapid stop warnings');
    tick(10);
    ok(P.game.state==='swipe' && P.settings().map==='breach','warning ends after half a second');
    continue;
  }
  if(stage.map==='breach') {
    ok(!reached(Math.floor(pickup.col),Math.floor(pickup.row)) &&
       P.game.ghosts.every(g=>g.col>mazeLeft+def.start.col && !reached(g.col,g.row)),
      'thick barrier separates player from enemies and upgrade');
    tick(125);
    P.steer('right');
    for(let n=0;n<150 && P.game.state==='playing';n++) tick(1);
    ok(P.game.state==='levelclear' && P.game.item && !P.pellets(),'straight route clears without collecting the upgrade');
    tick(330);
    ok(P.settings().map==='breach' && P.game.state==='playing','skipping the upgrade repeats the barrier map');
    P.steer('right');
    for(let n=0;n<80 && P.game.pac.col<mazeLeft+8;n++) tick(1);
    P.steer('up');
    for(let n=0;n<60 && P.game.pac.row>mazeTop+7;n++) tick(1);
    P.steer('right');
    for(let n=0;n<720 && P.game.pac.col<mazeLeft+25;n++) tick(1);
    P.steer('down');
    for(let n=0;n<360 && P.game.item;n++) tick(1);
    P.steer('right');
    ok(P.game.powerTier===8 && !P.game.item,'pellet breaks through barrier to final upgrade');
    for(let n=0;n<360 && !P.runPosition();n++) tick(1);
    ok(P.runPosition()!==null,'breach opens into the continuous run');
    continue;
  }
  const tunnelsOK=def.tunnel===null ? !grid.some(row=>row.includes('T')) :
    reached(portalLeft,mazeTop+def.tunnel) && reached(portalRight,mazeTop+def.tunnel);
  ok(dots===P.pellets() && dots>0 && !deadEnds && tunnelsOK &&
     (!pickup || reached(Math.floor(pickup.col),Math.floor(pickup.row))) &&
     (!def.door || reached(mazeLeft+def.door.col,mazeTop+def.door.row-1)),
     'level '+level+' reachable dots, exits and landmarks');
  if (level===1 || level===2) {
    tick(200);
    ok(P.game.ghosts[level-1].state==='roam','immediate release through house door on level '+level);
  }
}
head('continue on the same board');
P.resetSettings();
P.goTo(0,1);
P.game.level=9;
P.game.lives=1;
tick(125);
P.spawnItem();
place(Math.floor(P.itemTile().col),Math.floor(P.itemTile().row));
tick(cutInFrames+5);
Object.assign(P.game.ghosts[0],{x:P.game.pac.x,y:P.game.pac.y,state:'roam'});
tick(1);
const continueState=()=>JSON.stringify([P.game.chapter,P.game.stage,P.game.level,P.game.score,
  P.game.powerTier,P.game.activeTier,P.game.powerTimer,P.game.stageTime,P.game.itemSpawned,
  P.game.item,P.grid(),P.hudEaten(),P.pellets()]);
const beforeOver=continueState();
tick(130);
ok(P.game.state==='over' && !P.game.lives && P.game.powerTimer>0 && P.game.powerTier===1,
   'last life stops on the current board during a power effect');
listeners['start-btn:click'][0]();
ok(P.game.state==='ready' && overlay.hidden && P.game.lives===3 && beforeOver===continueState() &&
   P.settings().map==='small' && !P.spawnItem(),'continue preserves the board, score, timers and spent pickup');
tick(100);
ok(P.game.state==='playing' && P.game.activeTier===1,'continued game resumes with the active power');
ok(musicParts.at(-2).volume.value===1 && track.volume.value===1 && track.playbackRate.value>0,
   'continue resumes the powered arrangement after READY');
head('continuous map styles');
const replays=new Set();
for (const roll of [.1,.5,.9]) {
  const layouts=sandbox.PacConfig.generateRunMaps(33,33,()=>roll).map(m=>m.layout);
  const [maze,diamonds,blocks,replay]=layouts;
  replays.add(replay.join(''));
  ok(diamonds.every(row=>row===row.split('').reverse().join('')) &&
    diamonds[2]===diamonds[30],'mirrored diamond corridors');
  ok(blocks[2].includes('####') && blocks[6].slice(1,-1)==='o'.repeat(31),'solid blocks and long avenues');
  ok(new Set(layouts.map(m=>m.join(''))).size===4 && maze[1].includes('o'),'four distinct styles');
  for (const rows of layouts) {
    const queue=[[0,16]], seen=new Set();
    for (const [x,y] of queue) {
      const key=x+','+y;
      if(seen.has(key) || !['o','T',' '].includes(rows[y]?.[x])) continue;
      seen.add(key);
      queue.push([x-1,y],[x+1,y],[x,y-1],[x,y+1]);
    }
    ok(seen.size===rows.join('').replace(/#/g,'').length-15,'connected paths outside the 5x3 pen');
  }
}
ok(replays.size===3,'replay can use each of the three large layouts');
head('tier eight continuous maps');
debrisColors.clear();
shakePeak=0;
P.resetSettings();
P.configure({ghosts:0,breakX:true,hud:true});
P.goTo(0,7);
P.setPowerTier(8);
tick(125);
const headerBefore=JSON.stringify(P.grid().slice(0,4));
P.steer('right');
tick(19);
ok(P.runPosition() && !P.settings().hud && !P.settings().breakX,'break a covered portal without enabling HUD');
ok(debrisColors.has('#838aff') && debrisColors.has('#efffb0') && shakePeak>0 && shakePeak<=5,
   'maze and portal fragments use separate palettes and bounded shake');
const panelWidth=P.runPosition().width;
tick(1);
ok(P.runPosition().camera===panelWidth*16,'camera remains locked within a panel');
ok(surfaceKey()===fixedSurface,'screen coordinates stay fixed in the continuous run');
const preview=()=>P.grid().slice(4,-1).map(row=>row.slice(panelWidth*2).join('')).join('\n');
const variants=[preview()];
for(let n=1;n<=5;n++){
  let limit=140;
  while(P.runPosition().index<n && limit-->0) tick(1);
  ok(P.runPosition().index===n && P.game.state==='playing' && P.game.level===n+1,
     'no ready or clear stop entering panel '+n);
  variants.push(preview());
  ok(P.runPosition().camera<panelWidth*16,'snap starts on crossing');
  ok(burstDigits>=String(P.game.level).length,'the live level bursts on a new panel');
  tick(11);
  ok(P.runPosition().camera===panelWidth*16,'snap settles on exact panel boundary');
}
ok(new Set(variants.slice(0,4)).size===4 && variants[0]===variants[4],'four distinct repeating layouts');
const forwardScore=P.game.score;
ok(P.settings().speed===50 && P.game.powerTier===8,'four run pickups exceed the previous speed limit');
function returnToPanel(index) {
  for(let f=0;f<400 && P.runPosition().index>index;f++) tick(1);
}
P.steer('left');
returnToPanel(4);
ok(!P.game.item && P.settings().speed===50,'immediate reversal keeps the last panel consumed');
returnToPanel(3);
ok(P.game.item && P.game.ghosts.length===P.settings().ghosts,'second panel back has fresh actors');
returnToPanel(1);
ok(P.runPosition().index===1 && P.game.level===6 && P.game.score>forwardScore && P.settings().speed===60,
   'regenerated paths give points and speed without double counting levels');
returnToPanel(0);
ok(P.game.item && P.game.ghosts.length===P.settings().ghosts,'discarded starting map returns as a generated panel');
returnToPanel(-1);
ok(P.runPosition().index<0 && P.game.level>6,'cross the original map and continue left');
P.steer('up');
tick(60);
ok(P.game.pac.row===4 && !P.hudEaten().length &&
   JSON.stringify(P.grid().slice(0,4).map(row=>row.slice(0,panelWidth)))===headerBefore,
   'fixed UI and X divider survive scrolling and upward movement');
P.setPowerTier(7);
ok(!P.runPosition() && P.grid()[0].length===panelWidth && !P.settings().breakPortals,
   'developer downgrade returns to the authored board');
head('generated panel contents');
P.resetSettings();
P.goTo(0,7);
P.setPowerTier(8);
tick(125);
P.steer('right');
tick(36);
ok(P.runPosition().index===1 && P.game.ghosts.length===4 && P.game.item &&
   P.game.ghosts.every(g=>g.frightened),'first generated panel has a powered ghost house and pickup');
const doorCol=panelWidth+16;
ok(P.grid()[18].slice(doorCol-3,doorCol+4).join('')==='#######' &&
   P.grid()[20].slice(doorCol-2,doorCol+3).join('')==='     ','generated pen at panel center');
tick(76);
const survivors=P.game.ghosts.length;
ok(survivors<4 && !P.game.item && P.game.powerTier===8 && !P.game.hitStop &&
   P.game.lives===3+4-survivors,'generated ghosts and item can be consumed at cap');
tick(34);
ok(P.runPosition().index===2 && P.game.item && P.game.ghosts.length===4,'next panel has fresh actors');
P.steer('left');
returnToPanel(1);
ok(P.runPosition().index===1 && !P.game.item && P.game.ghosts.length===survivors,
   'backtracking keeps the pickup and consumed ghosts gone');
ok(P.settings().speed===35,'returning to a consumed item does not grant speed again');
const runLevel=P.game.level;
listeners['restart-btn:click'][0]();
ok(P.runPosition().index===1 && P.game.level===runLevel && P.game.state==='ready' &&
   P.game.item && P.game.ghosts.length===4 && P.settings().speed===30,
   'restart removes the speed bonus from the restored pickup');
P.resetSettings();
P.goTo(0,4);
P.setPowerTier(3);
P.game.score=450;
P.game.level=9;
P.game.lives=2;
P.spawnItem();
listeners['restart-btn:click'][0]();
ok(P.settings().map==='field' && P.game.level===9 && P.game.score===450 &&
   P.game.lives===2 && P.game.powerTier===3 && !P.game.item && P.game.stageTime===0,
   'restart restores the current stage and keeps campaign progress');
P.configure({ghosts:0,itemDelay:60});
tick(125);
P.spawnItem();
const retryTile=P.itemTile();
place(Math.floor(retryTile.col),Math.floor(retryTile.row));
tick(1);
ok(P.game.powerTier===4,'pickup raises the tier before retry');
keypress('r');
ok(P.game.powerTier===3 && !P.game.activeTier && !P.game.itemSpawned,
   'retry rolls back only this stage pickup');
keypress('R');
ok(P.game.powerTier===3,'repeated retries preserve the previous upgrade');
P.resetSettings();
P.configure({speed:55,ghosts:0});
ok(P.settings().speed===55,'developer speed can exceed 40');
P.goTo(0,7);
P.setPowerTier(8);
tick(125);
P.steer('right');
for(let f=0;f<100 && !upgradeCaption;f++) tick(1);
const stoppedX=P.game.pac.x, stoppedTime=P.game.stageTime;
ok(!upgradeDrawn && upgradeCaption==='EAT MORE.' && P.settings().speed===35 && P.game.hitStop>.67 &&
   track.volume.value===1 && track.playbackRate.value===cutIn.slowRate && !track.playbackRate.bends.length &&
   !gameCanvas.style.transform && playScreen.dataset.powered==='true','run cut-in shows only EAT MORE at constant slow speed');
tick(41);
ok(!upgradeDrawn && upgradeCaption==='EAT MORE.' && P.game.pac.x===stoppedX && P.game.stageTime===stoppedTime,
   'glitch freezes movement and the stage clock for 0.7 seconds');
tick(2);
ok(!upgradeDrawn && !upgradeCaption && !track.detune.bends.length && P.settings().speed===35 && P.game.pac.x>stoppedX,
   'pitch and overlay end, speed remains');
P.resetSettings();
ok(P.settings().speed===8.4,'new game clears accumulated run speed');
head('speed 100 ending');
P.goTo(0,7);
P.setPowerTier(8);
tick(125);
P.steer('right');
const grades=new Set();
const accents=[];
let lastSpeed=P.settings().speed;
for(let n=0;n<4000 && P.settings().speed<100;n++) {
  tick(1);
  const speed=P.settings().speed;
  if (speed!==lastSpeed) {
    lastSpeed=speed;
    const duration=[75,95,100].includes(speed) || speed<55 ? .7 : speed<80 ? .55 : .35;
    ok(Math.abs(P.game.hitStop-duration)<.02,'cut-in duration at speed '+speed);
    ok(!upgradeDrawn && !gameCanvas.style.transform && (repeatedLines.length || upgradeCaption==='EAT MORE.'),
      'no title or shake at run speed '+speed);
    if (repeatedLines.length) {
      accents.push(speed);
      const line=speed===75 ? Array(10).fill('EAT').join(' ') : Array(8).fill('MORE').join(' ');
      ok(repeatedLines.length===20 && repeatedLines.every(text=>text===line),
        'one repeated word fills all twenty rows at speed '+speed);
    }
  }
  grades.add(playScreen.dataset.grade);
}
ok(accents.join(',')==='75,95','repeated captions appear once each at 75 and 95');
ok(['8','9','10'].every(g=>grades.has(g)),'continuous acceleration reaches both harsher palettes');
const lastPopulated=P.runPosition().index;
const blankStart=clock;
cueFrequencies.length=0;
ok(P.settings().speed===100 && track.playbackRate.value===0 && !burstDigits,'music and number bursts cut out at 100');
for(let n=1;n<=5;n++){
  const previous=P.runPosition().index;
  if (n===2 || n===3) {
    tick(12);
    P.steer(n===2 ? 'left' : 'right');
  }
  for(let f=0;f<120 && P.runPosition().index===previous;f++) tick(1);
  ok(P.runPosition().index===lastPopulated+[1,0,1,2,3][n-1] && !P.game.ghosts.length &&
    P.grid().slice(4,-1).every(row=>row.slice(panelWidth,2*panelWidth).every(t=>t===' ')) &&
    (n===5 ? P.game.item?.red : !P.game.item),'empty panel or final red pickup '+n);
}
ok(!cueFrequencies.length && clock-blankStart>2800,'blank panels suppress all reward tones and extend the silence');
cueStarts.length=0;
for(let n=0;n<30 && !endingText;n++) tick(1);
const freezeX=P.game.pac.x, freezeTime=P.game.stageTime;
const lockedIndex=P.runPosition().index, lockedLevel=P.game.level;
ok(endingText && endingGradient && upgradeCaption==='EAT EVERYTHING.' && !upgradeDrawn &&
   P.game.hitStop>5.97,'red pickup immediately shows the original gradient on the final command');
ok(JSON.stringify(cueStarts)===JSON.stringify(titleCue),'red pickup uses the original title impact');
tick(358);
ok(endingText && endingGradient && P.game.pac.x===freezeX && P.game.stageTime===freezeTime &&
   track.playbackRate.value===0 && cueStarts.length===titleCue.length,
   'six-second freeze keeps music stopped and does not repeat the impact');
tick(4);
const remainingX=()=>P.grid().flat().filter(tile=>tile==='X').length;
const initialX=remainingX();
const endingProgress=()=>P.runPosition().ending;
const initialEdible=initialX+P.hudTiles().filter(cell=>cell.glyph).length;
ok(endingProgress().total===initialEdible && endingProgress().target===Math.ceil(initialEdible*.95),
   'blackout target counts intact X tiles and visible HUD slots only');
ok(P.settings().speed===150 && P.settings().mode==='auto' && P.settings().breakX && P.settings().hud &&
   !P.settings().breakPortals && P.grid().length===frameSize.rows && P.grid()[0].length===frameSize.cols,
   'ending unlocks the complete screen after the freeze');
const soundLabel=soundButton.textContent;
for (const id of ['mute-btn','restart-btn','pause-btn']) listeners[id+':click'][0]();
ok(controlsBar.inert && soundButton.textContent===soundLabel && P.game.state==='playing' &&
   P.hudTiles().some(c=>c.kind==='button' && c.glyph.trim()),
   'edible controls still render but clicks cannot mute, restart or pause');
ok(P.grid().every(row=>row.slice(0,frameSize.left).every(tile=>tile==='X') &&
   row.slice(-frameSize.left).every(tile=>tile==='X')), 'both wide side panels consist of edible X tiles');
P.steer('up');
listeners['win:keyup'].forEach(fn=>fn({key:'ArrowUp'}));
const endingY=P.game.pac.y;
tick(4);
ok(!endingText && P.game.pac.dir.name==='up' && P.game.pac.y<endingY && track.playbackRate.value===0,
   'released turn keeps moving in auto mode without music');
debrisColors.clear();
shakePeak=0;
tick(20);
const still=endingProgress().eaten, soundCount=shatterSounds.length;
tick(610);
ok(!blackoutOpen && P.game.pac.row===0 && still>0 && still===endingProgress().eaten &&
   shatterSounds.length===soundCount,'time and repeated contact with cleared tiles cannot trigger blackout or sounds');
function drive(dir,atTarget) {
  P.steer(dir);
  for(let frame=0;frame<60 && !blackoutOpen && !atTarget(P.game.pac);frame++) tick(1);
}
drive('left',p=>p.col===0);
for (const row of [4,14,24,34,44,50]) {
  drive('down',p=>p.row>=row);
  const right=P.game.pac.col===0;
  drive(right ? 'right' : 'left',p=>p.col===(right ? frameSize.cols-1 : 0));
}
const shatterVariants=new Set(shatterSounds);
ok(cueFrequencies.filter(f=>f===2300).length===1 && cueFrequencies.filter(f=>f===3200).length===1,
   'frame and sound button each play one distinct break cue');
ok(shatterVariants.size===3 && shatterSounds.every((buffer,i)=>buffer!==shatterSounds[i-1]) &&
   [...shatterVariants].every(buffer=>buffer.getChannelData(0).some(v=>Math.abs(v)>.1) &&
      buffer.getChannelData(0).every(v=>Math.abs(v)<=.22)),'three peak-limited shatter variants never repeat back to back');
ok(debrisColors.has('#d1d3dc') && shakePeak>5 && shakePeak<=10,'ending X debris and full-frame shake');
ok(peakFragments>0 && peakFragments<=sandbox.PacConfig.wallEffects.capacity,'particle rendering stays within the pool');
ok(P.runPosition().index===lockedIndex && P.runPosition().camera===0 &&
   P.game.level===lockedLevel && remainingX()<initialX && P.hudEaten().length>0 &&
   P.hudTiles().some(c=>c.kind==='button' && c.glyph===''),
   'locked screen loses X walls, HUD and button fragments without advancing');
ok(blackoutOpen && P.game.state==='blackout' && track.playbackRate.value===0 &&
   endingProgress().eaten>=endingProgress().target &&
   initialEdible-remainingX()-P.hudTiles().filter(cell=>cell.glyph).length===endingProgress().eaten,
   'blackout follows actual consumption at 95 percent with no music');
P.configure({timeScale:3});
tick(179);
ok(blackoutOpen && endingQuote.hidden && endingProgress().phase==='blackout',
   'blackout stays empty for three real seconds');
tick(2);
ok(blackoutOpen && !endingQuote.hidden && endingProgress().phase==='quote',
   'quote appears after the blackout');
tick(178);
ok(!endingQuote.dataset.second && !endingQuote.hidden,'first sentence stays alone for three seconds');
tick(2);
ok(endingQuote.dataset.second==='true' && !endingQuote.hidden,'second sentence joins the first');
tick(298);
ok(blackoutOpen && !endingQuote.hidden && track.playbackRate.value===0,
   'quote stays visible and silent for five seconds');
cueFrequencies.length=0;
tick(2);
ok(cueFrequencies.join() === '880,1320','central glitch item plays the usual appearance cue');
ok(!blackoutOpen && endingQuote.hidden && P.game.state==='epilogue' && endingProgress().phase==='epilogue' &&
   !P.hudTiles().length && P.grid().every(row=>row.every(tile=>tile===' ')) &&
   playScreen.style.filter==='none' && playScreen.dataset.powered==='true',
   'epilogue clears walls, HUD, and filters');
ok(P.game.pac.col===3 && P.game.pac.row===frameSize.rows-4 && !P.settings().footprint &&
   P.game.item?.col===frameSize.cols/2 && P.game.item.row===frameSize.rows/2 && !P.game.item.red,
   'normal-size player in the lower left and original glitch pickup at center');
head('inside the final player');
function holdDirection(dir,done,timeout=300) {
  P.steer(dir);
  for(let i=0;i<timeout && !done() && !blackoutOpen;i++) tick(1);
  const key='Arrow'+dir[0].toUpperCase()+dir.slice(1);
  listeners['win:keyup'].forEach(fn=>fn({key}));
}
const bodyX=Math.floor(frameSize.cols/2), bodyY=Math.floor(frameSize.rows/2);
holdDirection('up',()=>P.game.pac.row===bodyY);
cueFrequencies.length=0;
P.steer('right');
for (let frame=0;frame<300 && P.game.item;frame++) tick(1);
const bodyPellets=P.pellets();
const zoomEndMs=clock+sandbox.PacConfig.ending.zoomSeconds*1000;
ok(cueFrequencies.join() === '330,494,659,988,1319,180',
   'item acquisition and the first 25 pellets play one pickup chime and one power cue');
ok(endingProgress().phase==='inside' && !P.game.item && bodyPellets===1441-25 &&
   P.grid()[bodyY][bodyX+1]===' ' && P.grid()[bodyY][bodyX-22]==='o' &&
   P.grid()[bodyY][bodyX-23]==='X','pickup immediately activates the magnet in the 45-tile silhouette');
const entryX=P.game.pac.x;
tick(10);
ok(P.settings().speed===18 && P.settings().pullRadius===3 && Math.abs(P.game.pac.x-entryX-3*16)<.01 &&
   P.pellets()<bodyPellets,'held direction carries into the zoom at 18 tiles per second');
tick(2);
const beforeRelease=P.pellets();
listeners['win:keyup'].forEach(fn=>fn({key:'ArrowRight'}));
const stoppedInside=[P.game.pac.x,P.game.pac.y,P.pellets()];
cueFrequencies.length=0;
tick(170);
ok(!cueFrequencies.length,'no pellet sounds while the camera zooms over empty tiles');
ok(P.pellets()===beforeRelease && stoppedInside.join() === [P.game.pac.x,P.game.pac.y,P.pellets()].join(),
   'camera motion alone never moves the player or consumes pellets');
holdDirection('down',()=>P.game.pac.row===bodyY);
ok(cueFrequencies.length>0 && cueFrequencies.every(hz=>hz===180),
   'magnet uses the main power pellet sound during zoom');
ok(P.game.pac.row===bodyY && P.pellets()<stoppedInside[2] && P.pellets()===P.game.powerPelletsLeft,
   'player can turn and eat before the camera settles');
const afterTurn=P.pellets();
tick(Math.ceil((zoomEndMs-clock)*60/1000)+1);
ok(endingProgress().phase==='inside' && P.pellets()===afterTurn && P.settings().magnet && !P.settings().breakX &&
   !P.game.activeTier && track.playbackRate.value===0,'zoom completion preserves position and progress');
const fixedBodyScore=P.game.score;
holdDirection('right',()=>P.game.pac.col===bodyX+22);
ok(P.game.pac.col===bodyX+22 && P.grid()[bodyY][bodyX+23]==='X','mouth is traversable up to the circular boundary');
holdDirection('left',()=>P.game.pac.col===bodyX-22);
holdDirection('left',()=>false,12);
ok(P.game.pac.col===bodyX-22 && P.grid()[bodyY][bodyX-23]==='X','outer silhouette prevents escape');
// Route to each nearest remaining pellet through legal player input only.
function nearestBodyPellet() {
  const {col,row}=P.game.pac, grid=P.grid();
  const queue=[[col,row,null]], seen=new Set([row*frameSize.cols+col]);
  for(const [x,y,first] of queue) {
    if(grid[y][x]==='o') return first;
    for (const [dx,dy,dir] of [[1,0,'right'],[0,1,'down'],[-1,0,'left'],[0,-1,'up']]) {
      const xx=x+dx, yy=y+dy, index=yy*frameSize.cols+xx;
      if (grid[yy][xx]==='X' || seen.has(index)) continue;
      seen.add(index);
      queue.push([xx,yy,first || dir]);
    }
  }
}
const finalThreshold=1441*sandbox.PacConfig.ending.finalPullRatio;
for(let i=0;i<1800 && P.pellets()>finalThreshold;i++) {
  const {col,row}=P.game.pac;
  const dir=nearestBodyPellet();
  if (!dir) break;
  holdDirection(dir,()=>P.game.pac.col!==col || P.game.pac.row!==row,12);
}
const lastPosition=[P.game.pac.x,P.game.pac.y].join();
ok(P.pellets()>0 && P.pellets()<=finalThreshold && P.settings().pullRadius===3,
   'normal magnet stays in effect until the final ten percent');
tick(60);
ok(P.settings().pullRadius>3 && P.pellets()>0,'final magnet grows gradually without input');
for(let i=0;i<Math.ceil(sandbox.PacConfig.ending.finalPullSeconds*60) && P.pellets();i++) tick(1);
ok(!P.pellets() && P.game.pulls.length && !blackoutOpen && lastPosition===[P.game.pac.x,P.game.pac.y].join(),
   'the remaining pellets travel to the stationary player');
for(let i=0;i<45 && P.game.pulls.length;i++) tick(1);
ok(!P.game.pulls.length && !blackoutOpen && finalClear.hidden,'last pellet leaves a short empty screen');
tick(Math.ceil(sandbox.PacConfig.feedback.finalPause*60)+1);
ok(blackoutOpen && !finalClear.hidden && endingQuote.hidden && P.game.state==='finalclear' &&
   !P.pellets() && !P.game.powerPelletsLeft && P.game.score===fixedBodyScore,
   'all pellets are reachable and CLEAR appears only after the last bite');
ok(controlsBar.inert,'eaten controls stay inactive through the epilogue');
ok(finalActions.hidden && victories.length && victories.at(-1).getChannelData(0).every(v=>Math.abs(v)<1),
   'the final celebration starts without buttons and has headroom');
tick(130);
ok(finalActions.hidden,'final controls stay hidden until the fanfare finishes');
tick(10);
ok(!finalActions.hidden,'final controls appear after the celebration');
listeners['ending-reset:click'][0]();
tick(1);
ok(!blackoutOpen && finalClear.hidden && !playScreen.dataset.epilogue && !P.runPosition() && P.game.level===1 && P.game.powerTier===0 &&
   !overlay.hidden && controlsBar.inert && track.playbackRate.value===0,'final restart returns to title');
tick(180);
ok(!overlay.hidden && !lead.volume.value,'title waits for START');
listeners['start-btn:click'][0]();
ok(P.game.state==='intro','START replays the introduction');
tick(361);
tick(125);
ok(!controlsBar.inert && !P.settings().magnet && P.settings().pullRadius===0 &&
   musicParts.at(-2).volume.value===1 && musicParts.at(-2).playbackRate.value===1,
   'final restart restores live controls and the unmuted melody after READY');
const beforeVictory=victories.length, defaultClear=sandbox.PacConfig.clear;
cueFrequencies.length=0;
P.configure({timeScale:4});
sandbox.PacConfig.clear=()=>true;
tick(1);
sandbox.PacConfig.clear=defaultClear;
ok(P.game.state==='levelclear' && victories.length===beforeVictory &&
   cueFrequencies.includes(1047) && !lead.volume.value && !backing.volume.value,
   'first stage plays a short chime without the victory theme');
tick(80);
checkBanner('LEVEL 1 CLEAR');
ok(!clearLabel && P.game.state==='levelclear','first stage uses only the small banner');
tick(56);
ok(P.game.state==='levelclear' && !lead.volume.value,'4x simulation preserves the first clear duration');
tick(4);
ok(P.game.state==='swipe','swipe begins once the 2.3 second celebration ends');
console.log(NL + (fail === 0 ? '=== ALL LOGIC TESTS PASSED ===' : '=== ' + fail + ' TEST(S) FAILED ==='));
process.exit(fail === 0 ? 0 : 1);
