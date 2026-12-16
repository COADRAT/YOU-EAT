/*!
 * Pac-Man — vanilla HTML5 canvas arcade game.
 * Copyright (c) 2026 hammadshakeelai. MIT License.
 * No dependencies, no build step. Everything is drawn with canvas primitives.
 */
(function () {
  'use strict';

  const config = window.PacConfig;
  const overrides = {}, bonuses = {};
  let stage, options, held = [], hudEaten = new Set();
  const TILE = 16;
  const STARTING_LIVES = 3;
  let MAZE, COLS, ROWS, W, H, DOOR_ROW, DOOR_COL_A, DOOR_COL_B,
      HOUSE_CX, HOUSE_CY, PAC_START, ITEM_TILE, GHOST_SPEED;

  // Apply tiers to the same settings used by movement, collisions and tileRules.
  // Only pickups grant shields or change the board. Settings refreshes are passive.
  const powerCommands = [
    () => { options.speed=config.power.speed; },
    pickup => { if (pickup) game.shield=true; },
    () => { options.ghostSpeed=Math.max(.1,options.ghostSpeed-options.ghostSlow); },
    () => { options.range=2; },
    pickup => { if (pickup) convertPellets(); },
    () => { options.frightenGhosts=true; },
    () => {
      options.walls=true;
      options.wallRange=2;
      options.range=3;
      options.pacScale=config.power.giantScale;
    },
    () => {
      options.breakPortals=true;
      options.breakX=false;
      options.hud=false;
      options.speed=config.power.finalSpeed+(run?.speedBonus || 0);
      options.footprint=config.power.finalSize;
      options.wallFootprint=config.power.finalWallSize;
    }
  ];

  function refreshOptions(pickup=false) {
    options = {footprint:0,breakPortals:false,pacScale:1,powerDuration:config.power.duration,frightenGhosts:false,
      ...config.defaults, ...stage, ...overrides};
    options.speed += bonuses.speed || 0;
    options.range = Math.min(3,options.range + (bonuses.range || 0));
    for (let i=0;i<game.activeTier;i++) powerCommands[i](pickup);
    if (run?.ending && ['epilogue','inside'].includes(run.ending.phase)) {
      options.mode='hold';
      options.walls=options.breakX=options.hud=false;
      options.range=inner ? 2 : 1;
      options.speed=inner ? config.ending.innerSpeed : config.power.speed;
    }
    options.magnet=options.range===2;
    options.pullRadius=inner ? inner.radius : options.magnet ? 2 : options.range-1;
    if (run?.ending?.phase==='chaos') {
      options.speed=config.ending.chaosSpeed;
      options.mode='auto';
      options.breakPortals=false;
      options.breakX=options.hud=true;
    }
    GHOST_SPEED = options.ghostSpeed;
  }

  let hud, board, powerSites, surface;
  function sizeSurface() {
    const margin=config.frameMargin;
    const rows=config.playfield.rows-2+2*margin;
    // Add whole, symmetric X columns without shifting the HUD relative to the maze.
    const side=Math.max(margin,Math.round((rows*config.frameAspect-config.playfield.cols)/2));
    const cols=config.playfield.cols+2*side;
    surface=config.screenMap(cols,rows);
    display.width=cols*TILE;
    display.height=rows*TILE;
    const style=display.parentElement?.style;
    if (!style) return;
    style.setProperty('--screen-width',display.width+'px');
    style.setProperty('--ratio',cols/rows);
    style.setProperty('--field-x',surface.field.left/cols*100+'%');
    style.setProperty('--field-y',surface.field.top/rows*100+'%');
    for (const b of surface.buttons) {
      const control=document.getElementById(b.id);
      Object.assign(control.style,{left:b.col/cols*100+'%',top:b.row/rows*100+'%',
        width:b.width/cols*100+'%',height:b.height/rows*100+'%'});
    }
  }

  function screenHeader(cells,stride) {
    return cells.map(cell=>{
      const group=cell.field ?? Math.min(2,Math.floor(3*(cell.col-1)/(stride-2)));
      const mid=surface.buttons[group].col+4;
      const first=1+Math.floor(group*(stride-2)/3);
      const last=Math.floor((group+1)*(stride-2)/3);
      const col=mid+cell.col-Math.floor((first+last)/2);
      return {...cell,col,row:surface.headerRow+cell.row-1,mid,group,slot:cell.row*stride+cell.col};
    });
  }

  function bindSurface() {
    const stride=run ? run.width : COLS;
    surface.header=board.frame ? hud.cells.filter(c=>!c.kind) : screenHeader(hud.cells,stride);
    surface.left=board.frame ? 0 : Math.floor((surface.cols-stride)/2);
    surface.top=board.frame ? 0 : Math.floor((surface.rows-(ROWS-5))/2);
  }
  // The HUD and its border occupy the same screen cells throughout a campaign.
  function buildBoard(map) {
    const frame=!!map.fullscreen;
    const cols=map.layout[0].length, rows=map.layout.length;
    const width=frame ? cols : Math.max(cols,config.playfield.cols);
    const mazeHeight=frame ? rows : Math.max(rows,config.playfield.rows);
    hud=config.hudMap(width);
    const height=mazeHeight+hud.layout.length;
    const left=frame ? Math.floor((surface.cols-width)/2) : 0;
    const top=frame ? Math.floor((surface.rows-rows)/2)-hud.layout.length : 0;
    const mazeLeft=left+Math.floor((width-cols)/2);
    const mazeTop=top+hud.layout.length+Math.floor((mazeHeight-rows)/2);
    const portalLeft=Math.max(left,mazeLeft-1);
    const portalRight=Math.min(left+width-1,mazeLeft+cols);
    board={left,top,width,height,frame,mazeLeft,mazeTop,right:left+width-1,bottom:top+height-1,
      portalLeft,portalRight,portalSpan:(portalRight-portalLeft+1)*TILE};
    document.body?.classList.toggle('frame-map',frame);
    if (frame) {
      hud=config.hudMap(config.playfield.cols);
      hud.cells=screenHeader(hud.cells,config.playfield.cols).map(({slot,...cell})=>cell);
      hud.cells.push(...surface.cells);
      const result=surface.layout.slice();
      map.layout.forEach((line,r)=>{
        if (!r || r===rows-1) return;
        const edge=r===map.tunnel ? ' ' : 'X';
        result[mazeTop+r]='X'.repeat(left)+edge+line.slice(1,-1)+edge+
          'X'.repeat(surface.cols-left-cols);
      });
      return result;
    }
    for (const cell of hud.cells) { cell.col+=left; cell.row+=top; }
    const border='X'.repeat(width+2*left);
    const side='X'.repeat(left);
    const result=Array(top).fill(border);
    for (const line of hud.layout) result.push(side+line+side);
    for (let y=0;y<mazeHeight;y++) {
      const r=result.length-mazeTop;
      if (!y || y===mazeHeight-1) { result.push(border); continue; }
      const tunnel=r===map.tunnel;
      const line=map.layout[r] ?? '#'.repeat(cols);
      const cells=('#'.repeat(mazeLeft)+line).padEnd(width,'#').split('');
      if (tunnel) cells[portalLeft]=cells[portalRight]='T';
      result.push(cells.join(''));
    }
    return result.concat(Array(top).fill(border));
  }

  const camera={slide:null};
  // The middle panel contains the player. Only the two neighbors are live.
  // Only the panel we just left keeps its actors and damaged tiles.
  let run=null, breached=false;

  function panelDefinition(index) {
    if (index===0) return run.origin || run.templates.at(-1);
    return run.templates[(Math.abs(index)-1)%run.templates.length];
  }

  function runPanel(index) {
    const {width,height}=run;
    if (run.ending) return Array.from({length:height},()=>Array(width).fill(' '));
    return panelDefinition(index).layout.map(row=>row.split(''));
  }

  function shiftWorld(dx) {
    const pixels=dx*TILE;
    for (const p of echoes) p.x+=pixels;
    if (shieldImpact) shieldImpact.x+=pixels;
    game.pac.col+=dx;
    game.pac.x+=pixels;
    for (const p of game.pulls) p.x+=pixels;
    for (let i=0;i<debrisCount;i++) debris[i].x+=pixels;
    run.camera+=pixels;
  }

  // Actor coordinates always refer to the middle panel. Park them while away.
  function enterPanel(saved) {
    const {index,width,top}=run;
    if (run.ending) {
      const end=run.ending;
      const red=end.phase==='silent' && ++end.crossings>=config.ending.emptyMaps;
      DOOR_ROW=-1;
      DOOR_COL_A=0;
      DOOR_COL_B=-1;
      game.ghosts=[];
      game.item=ITEM_TILE=red ? {col:width*1.5,row:top+run.height/2,red:true} : null;
      game.itemSpawned=red;
      return;
    }
    const {door,itemSpawn}=panelDefinition(index);
    DOOR_ROW=door ? top+door.row : -1;
    DOOR_COL_A=door ? width+door.col : 0;
    DOOR_COL_B=door ? DOOR_COL_A+(door.extra || 0) : -1;
    HOUSE_CX=(DOOR_COL_A+DOOR_COL_B)/2;
    HOUSE_CY=DOOR_ROW+2;
    ITEM_TILE=itemSpawn && {col:width+itemSpawn.col,row:top+itemSpawn.row};
    if (saved) {
      Object.assign(game,saved);
      return;
    }
    game.ghosts=[];
    game.dotsThisLife=game.releaseTimer=0;
    setGhostCount(options.ghosts);
    game.item={...ITEM_TILE};
    game.itemSpawned=true;
  }

  function recountRun() {
    pelletsLeft=game.powerPelletsLeft=0;
    for (let r=run.top;r<ROWS-1;r++) for (const tile of grid[r]) {
      if (tile==='o') game.powerPelletsLeft++;
      if (tile==='o' || tile==='.') pelletsLeft++;
    }
  }

  function startRun() {
    shards=null;
    const top=hud.layout.length+1, height=ROWS-top-1, width=COLS;
    run={top,height,width,index:0,min:0,max:0,camera:0,speedBonus:0,previous:null,
      origin:{
        door:DOOR_ROW<0 ? null : {col:DOOR_COL_A,row:DOOR_ROW-top,extra:DOOR_COL_B-DOOR_COL_A},
        itemSpawn:ITEM_TILE && {col:ITEM_TILE.col,row:ITEM_TILE.row-top}},
      templates:config.generateRunMaps(width,height)};
    const left=runPanel(-1),right=runPanel(1);
    for (let y=0;y<height;y++) grid[y+top]=left[y].concat(grid[y+top],right[y]);
    COLS=width*3;
    for (let r=0;r<ROWS;r++) if (r<top || r===ROWS-1) {
      grid[r]=grid[r].concat(Array(2*width).fill('X'));
    }
    shiftWorld(width);
    for (const ghost of game.ghosts) {
      ghost.col+=width;
      ghost.x+=W;
    }
    HOUSE_CX+=width;
    DOOR_COL_A+=width;
    DOOR_COL_B+=width;
    if (ITEM_TILE) ITEM_TILE={...ITEM_TILE,col:ITEM_TILE.col+width};
    game.item=null;
    breached=false;
    recountRun();
  }

  function scrollRun(dt) {
    const {width,top,height,index}=run;
    const step=game.pac.x<W ? -1 : game.pac.x>=2*W ? 1 : 0;
    if (step) {
      const incoming=runPanel(index+2*step);
      if (index-step===0) run.origin=null;
      const from=step>0 ? 0 : width*2;
      for (let y=0;y<height;y++) {
        const row=grid[top+y];
        grid[top+y]=step>0 ? row.slice(width).concat(incoming[y]) :
          incoming[y].concat(row.slice(0,width*2));
        // Returning to the last populated panel must also lead into empty space.
        if (run.ending?.crossings===0) grid[top+y].fill(' ',from,from+width);
      }
      const saved=run.previous?.index===index+step ? run.previous.actors : null;
      run.previous={index,actors:{ghosts:game.ghosts,item:game.item,itemSpawned:game.itemSpawned,
        dotsThisLife:game.dotsThisLife,releaseTimer:game.releaseTimer}};
      run.index+=step;
      run.entryDirection=step;
      if (run.index<run.min || run.index>run.max) {
        run.min=Math.min(run.min,run.index);
        run.max=Math.max(run.max,run.index);
        game.level++;
        reward(1);
        syncHud();
      }
      shiftWorld(-step*width);
      enterPanel(saved);
      run.snap={from:run.camera,elapsed:0};
      recountRun();
    }
    if (run.snap) {
      run.snap.elapsed+=dt;
      const snapSeconds=Math.min(config.runSnapSeconds,width/(2*options.speed));
      const u=Math.min(1,run.snap.elapsed/snapSeconds);
      run.camera=W+(run.snap.from-W)*(1-u)*(1-u)*(1-u);
      if (u===1) run.snap=null;
    }
  }

  function startSilence() {
    run.ending={phase:'silent',crossings:0};
    sfx.silence(true);
    echoes.length=game.pulls.length=game.pops.length=0;
    clearWallEffects();
    game.ghosts=[];
    // The two neighbors were already prepared before this pickup.
    for (let r=run.top;r<run.top+run.height;r++) {
      grid[r].fill(' ',0,run.width);
      grid[r].fill(' ',2*run.width);
    }
    recountRun();
  }

  function takeRedItem() {
    run.ending.phase='freeze';
    sfx.silence(false);
    game.hitStop=config.ending.freeze;
    sfx.impact();
    held=[];
    game.pac.next=NONE;
    game.pops=[];
    game.pulls=[];
    ITEM_TILE=null;
    run.snap=null;
    run.camera=W;
  }

  function useFixedFrame(tiles,ending) {
    // Keep the tile artwork edible without leaving live controls over the board.
    controls.inert=true;
    sourceBtn.hidden=true;
    grid=tiles;
    COLS=surface.cols;
    ROWS=surface.rows;
    W=COLS*TILE;
    H=ROWS*TILE;
    board={...board,frame:true,mazeLeft:surface.field.left,mazeTop:surface.field.top-hud.layout.length};
    run={index:run?.index ?? 0,ending,width:COLS,camera:0,top:0,height:ROWS};
    positionBoard();
  }

  function lockEndingFrame() {
    clearWallEffects();
    // Flatten the visible panel and the outer UI into one stationary tile grid.
    const {left,top,cols}=surface;
    const fixed=surface.layout.map(line=>line.split(''));
    for (let y=0;y<run.height;y++) {
      const line=grid[run.top+y].slice(run.width,2*run.width);
      fixed[top+y].splice(left,run.width,...line);
    }
    const pac=game.pac;
    pac.x+=left*TILE-run.camera;
    pac.y+=(top-run.top)*TILE;
    pac.col=Math.floor(pac.x/TILE);
    pac.row=Math.floor(pac.y/TILE);
    const eaten=new Set();
    const header=surface.header.map(({slot,...cell})=>{
      if (hudEaten.has(slot)) eaten.add(cell.row*cols+cell.col);
      return cell;
    });
    hudEaten=eaten;
    hud.cells=header.concat(surface.cells);
    hud.byTile=new Map(hud.cells.map(cell=>[cell.row*cols+cell.col,cell]));
    if (pac.dir===NONE) pac.dir=run.entryDirection<0 ? LEFT : RIGHT;
    pac.next=pac.dir;
    run.ending.phase='chaos';
    run.ending.heard=new Set();
    useFixedFrame(fixed,run.ending);
    refreshOptions();
    // Count only edible tiles in the locked frame, once, before the first bite.
    const end=run.ending;
    end.eaten=end.total=0;
    for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) {
      if (edibleRule(c,r)) end.total++;
    }
    end.target=Math.ceil(end.total*config.ending.blackoutRatio);
  }

  let inner=null;
  const restingMouth=.1, pacRadius=.62;

  function startEpilogue() {
    blackout.close();
    endingQuote.hidden=true;
    game.state='epilogue';
    playScreen.dataset.epilogue='true';
    game.timer=0;
    held=[];
    clearWallEffects();
    echoes.length=0;
    shieldImpact=null;
    game.shield=false;
    game.ghosts=[];
    ITEM_TILE=null;
    hud.cells=[];
    hud.byTile.clear();
    hudEaten.clear();
    useFixedFrame(Array.from({length:surface.rows},()=>Array(surface.cols).fill(' ')),{phase:'epilogue'});
    endPower();
    game.pac=makeEntity(3,ROWS-4);
    game.pac.mouth=0;
    game.item={col:COLS/2,row:ROWS/2};
    sfx.appear();
    pelletTotal=pelletsLeft=game.powerPelletsLeft=0;
  }

  // Keep world coordinates fixed. The camera alone scales the pellet field.
  function enterBody() {
    const pac=game.pac, dir=pac.dir===NONE ? RIGHT : pac.dir;
    const size=config.ending.bodySize, half=Math.floor(size/2);
    const cx=Math.floor(COLS/2), cy=Math.floor(ROWS/2);
    const slope=Math.tan(restingMouth*Math.PI);
    inner={cx,cy,half,size,originX:pac.x,originY:pac.y,elapsed:0,
      radius:config.ending.innerMagnetRadius,finalPull:0};
    run.ending.phase='inside';
    game.item=null;
    sfx.acquire();
    refreshOptions();
    for (const row of grid) row.fill('X');
    for (let y=-half;y<=half;y++) for (let x=-half;x<=half;x++) {
      const forward=x*dir.x+y*dir.y, across=y*dir.x-x*dir.y;
      if (x*x+y*y>(size/2)**2) continue;
      // The mouth is empty floor inside the circular collision boundary.
      if (Math.abs(across)<forward*slope) {
        grid[cy+y][cx+x]=' ';
        continue;
      }
      grid[cy+y][cx+x]='o';
      pelletTotal++;
    }
    pelletsLeft=game.powerPelletsLeft=pelletTotal;
    inner.tiles=makeBodyLayer(dir,false);
    inner.dots=makeBodyLayer(dir,true);
    // Start behind the mouth so a held approach direction has room to continue.
    const back=Math.round(half*.45), side=Math.round(half*.23);
    game.pac=makeEntity(cx-back*dir.x+side*dir.y,cy-back*dir.y-side*dir.x);
    game.pac.dir=dir;
    game.pac.next=pac.next;
    game.pac.mouth=0;
    consumeNearby();
  }

  // Grow even when the next pellet is out of reach and the player has stopped.
  function growFinalMagnet(dt) {
    const {innerMagnetRadius,finalPullSeconds,finalPullRatio}=config.ending;
    if (pelletsLeft>pelletTotal*finalPullRatio) return;
    inner.finalPull=Math.min(1,inner.finalPull+dt/finalPullSeconds);
    // Maximum Manhattan distance between two points in the circular body.
    const reach=Math.ceil(inner.size*Math.SQRT2);
    const u=inner.finalPull;
    inner.radius=innerMagnetRadius+Math.round((reach-innerMagnetRadius)*u*u);
    options.pullRadius=inner.radius;
  }

  function updateEpilogue(dt) {
    const end=run.ending;
    if (inner?.finished!=null) {
      inner.finished-=dt;
      if (inner.finished>0) return;
      end.phase='finalclear';
      beginClear(true);
      return;
    }
    if (inner && !pelletsLeft) {
      if (!game.pulls.length) inner.finished=config.feedback.finalPause;
      return;
    }
    updatePac(dt);
    if (!inner) {
      if (game.pac.col===Math.floor(game.item.col) && game.pac.row===Math.floor(game.item.row)) enterBody();
      return;
    }
    inner.elapsed+=dt;
    growFinalMagnet(dt);
    consumeNearby();
    if (!pelletsLeft) held=[];
  }

  function positionBoard() {
    const width=W, height=H;
    camera.slide=null;
    if (canvas.width!==width) canvas.width=width;
    if (canvas.height!==height) canvas.height=height;
    bindSurface();
  }

  let beforeUpgrade=null;
  function loadBoard() {
    game.removedGhostThisLevel=false;
    beforeUpgrade=null;
    sfx.stopVictory();
    sfx.silence(false);
    if (blackout.open) blackout.close();
    endingQuote.hidden=true;
    finalClear.hidden=true;
    finalActions.hidden=true;
    sourceBtn.hidden=false;
    inner=null;
    delete playScreen.dataset.epilogue;
    run=null;
    breached=false;
    game.stageTime=0;
    game.item=null;
    game.itemSpawned=false;
    game.respawnElapsed=0;
    game.activeTier=0;
    stage = config.chapters[game.chapter][game.stage];
    refreshOptions();
    const map = config.maps[options.map];
    MAZE=buildBoard(map);
    const offset = board.mazeTop;
    const shifted = point => ({col:point.col+board.mazeLeft, row:point.row+offset});
    ROWS = MAZE.length;
    COLS = MAZE[0].length;
    W = COLS * TILE;
    H = ROWS * TILE;
    positionBoard();
    DOOR_ROW = map.door ? map.door.row + offset : -1;
    DOOR_COL_A = map.door ? map.door.col+board.mazeLeft : 0;
    DOOR_COL_B = map.door ? DOOR_COL_A + (map.layout[map.door.row][map.door.col+1]==='-' ? 1 : 0) : -1;
    HOUSE_CX = (DOOR_COL_A + DOOR_COL_B)/2;
    HOUSE_CY = DOOR_ROW + 2;
    PAC_START = shifted(map.start);
    ITEM_TILE = map.itemSpawn && shifted(map.itemSpawn);
    powerSites=(map.powerSites || []).map(shifted);
    hud.byTile = new Map(hud.cells.map(cell=>[cell.row*COLS+cell.col,cell]));
    resetConsumableTiles();
    if (options.itemDelay===0) spawnItem();
  }

  function lifeDisplay() {
    const capacity=Math.ceil((board.width-2)/3);
    return game.lives>capacity ? '×'+game.lives : '●'.repeat(Math.max(0,game.lives));
  }

  // Slots are keyed by position so changing a digit never restores a bite.
  function hudGlyph(cell) {
    if (hudEaten.has(cell.slot ?? (cell.row*(run ? run.width : COLS)+cell.col))) return '';
    if (cell.kind==='button') {
      const label=cell.action==='mute-btn' ? (sfx.isMuted() ? 'MUTED' : 'SOUND') :
        cell.action==='restart-btn' ? 'RESTART' : pauseLabel();
      return cell.y===1 ? label[cell.x-Math.floor((9-label.length)/2)] || ' ' : ' ';
    }
    if (cell.kind==='meter') return ' ';
    if (cell.letter) return cell.letter;
    const value = cell.field===0 ? String(game.score) : cell.field===1 ?
      String(game.level) : firstCatch?.previousLives ?? lifeDisplay();
    if (cell.mid!==undefined) return value[cell.col-cell.mid+Math.floor(value.length/2)] || '';
    return value.at(-1-cell.place) || '';
  }

  const rewardAt=[-10,-10,-10];
  const rewardColors=['#ffd54a','#a9ff55','#6dfcff'];
  // Fixed-size visual state. A multi-tile bite starts just one score burst.
  const bursts=[{start:-1},{start:-1}];
  let hudTime=0;
  function intensity(tier) {
    if (tier<4) return 0;
    if (tier<8) return (tier-3)*.14;
    const speed=Math.max(0,options.speed-config.power.finalSpeed);
    return .72+.28*Math.min(1,speed/(config.ending.speed-config.power.finalSpeed));
  }

  function reward(field) {
    if (run?.ending || firstCatch && (field===0 || field===2)) return;
    if (gameTime-rewardAt[field]<(field===0 ? .085 : .06)) return;
    rewardAt[field]=gameTime;
    const burst=bursts[field];
    if (burst && !run?.ending) {
      const force=intensity(field===1 ? game.powerTier : game.activeTier);
      if (force) {
        burst.start=hudTime;
        burst.force=force;
      }
    }
    if (field!==0 || !quietPickup()) sfx.reward(field);
  }

  function paintBurst(pen,cell,glyph,x,y) {
    const field=cell.field, burst=bursts[field];
    if (!burst || !burst.force || run?.ending || board.frame || quietPickup() ||
        (field===0 && game.activeTier<4)) return false;
    const u=(hudTime-burst.start)/(field===1 ? .66 : .12);
    if (u>=1) return false;
    const force=burst.force, quiet=reducedMotion?.matches;
    const kick=Math.min(1,u*10)*(1-u)**2*1.23;
    const jump=kick*force*(quiet ? .52 : 1);
    const digits=String(field===1 ? game.level : game.score).length;
    const offset=cell.col-cell.mid+(digits%2 ? 0 : .5*kick);
    const center=(cell.mid+.5)*TILE;
    const scale=1+jump*(field===1 ? 3.6 : 2.2);
    const spread=Math.min(scale,13/digits);
    const color=field===1 ? '#00ffff' : '#fff000';
    pen.save();
    // Throw copies of the actual digit outwards, leaving the live value readable.
    if (force>=.38) {
      const flight=1-(1-u)**3;
      pen.font='900 24px monospace';
      const count=quiet ? (field===1 ? 4 : 1) : (field===1 ? 8 : 3);
      for (let i=0;i<count;i++) {
        const angle=cell.col*2.4+i*2*Math.PI/count+burst.start*4;
        const d=(38+force*104)*flight*(.72+(i%3)*.15)*(quiet ? .42 : 1);
        pen.save();
        pen.translate(x+8+Math.cos(angle)*d,y+11+Math.sin(angle)*d+42*u*u);
        if (!quiet) pen.rotate(angle+u*4);
        pen.globalAlpha=(1-u)**1.6*force;
        pen.fillStyle=['#ff1374','#00ffff','#ffff00'][i%3];
        pen.fillText(glyph,0,0);
        pen.restore();
      }
    }
    pen.restore();
    pen.save();
    pen.translate(center+offset*TILE*spread,y+11+jump*(field===1 ? 47 : 29));
    pen.rotate(jump*Math.sin(cell.col*5+u*10)*.16);
    pen.scale(spread,scale);
    pen.font='900 24px monospace';
    pen.lineJoin='round';
    pen.lineWidth=3;
    pen.strokeStyle='#10001d';
    pen.strokeText(glyph,0,0,15);
    pen.fillStyle='#ff005d';
    pen.fillText(glyph,1.4*jump,2*jump,15);
    pen.fillStyle=u<.16 ? '#fff' : u<.8 ? color : rewardColors[field];
    pen.fillText(glyph,0,0,15);
    pen.restore();
    return true;
  }

  function paintValue(pen,cell,glyph,x,y) {
    // A displaced echo of the last score lingers for a few frames at high speed.
    if (cell.field===0 && run && !run.ending && options.speed>=70 && !reducedMotion?.matches) {
      if (cell.lastGlyph!==glyph) {
        cell.echoGlyph=cell.lastGlyph;
        cell.lastGlyph=glyph;
        cell.echoAt=gameTime;
      }
      if (cell.echoGlyph && gameTime-cell.echoAt<.12) {
        pen.save();
        pen.font='900 24px monospace';
        pen.fillStyle='rgba(255,20,114,.55)';
        pen.fillText(cell.echoGlyph,x+4,y+14,15);
        pen.restore();
      }
    }
    if (paintBurst(pen,cell,glyph,x,y)) return;
    const field=cell.field, life=glyph==='●';
    const color=life ? '#ffd54a' : rewardColors[field];
    const u=Math.min(1,(gameTime-rewardAt[field])/[.28,.85,.75][field]);
    const flash=1-u, motion=reducedMotion?.matches ? 0 : flash;
    pen.save();
    pen.translate(x+8,y+11);
    pen.shadowColor=color;
    pen.shadowBlur=4+flash*13;
    pen.fillStyle=u<.32 ? '#fff' : color;
    pen.font='900 '+(field===2 ? 19 : 24)+'px monospace';
    pen.save();
    pen.scale(1+motion*.14,1+motion*(field===0 ? .32 : .55));
    if (life) {
      pen.shadowBlur=2+flash*10;
      fillPlayerShape(pen,7,.21);
    } else pen.fillText(glyph,0,0,15);
    pen.restore();
    if (motion>0) {
      pen.fillStyle=color;
      pen.globalAlpha=motion;
      const count=field===0 ? 4 : 8;
      for (let i=0;i<count;i++) {
        const a=i*2*Math.PI/count+.4+cell.col;
        const d=9+u*(field===0 ? 11 : 25);
        pen.fillRect(Math.cos(a)*d-1,Math.sin(a)*d-1,2,2);
      }
    }
    pen.restore();
  }

  function paintCells(pen,cells) {
    pen.save();
    if (!game.uiColor) pen.filter='grayscale(1)';
    pen.textAlign='center';
    pen.textBaseline='middle';
    for (const cell of cells) {
      const glyph=hudGlyph(cell);
      if (!glyph) continue;
      const x=cell.col*TILE,y=cell.row*TILE;
      if (cell.kind==='meter') {
        const active=game.state==='playing' || game.state==='paused';
        const fraction=active ? (options.footprint ? 1 : game.powerTimer/options.powerDuration) : 0;
        const fill=Math.min(1,Math.max(0,(fraction-cell.fraction)*surface.field.width));
        const urgent=game.powerTimer<2 && !options.footprint;
        pen.fillStyle='#41434b';
        pen.fillRect(x+1,y+2,TILE-2,12);
        if (fill>0) {
          const width=(TILE-2)*fill;
          pen.fillStyle=urgent ? '#ff603a' : '#00dfce';
          pen.fillRect(x+1,y+2,width,12);
          pen.fillStyle=urgent ? '#ffdc86' : '#aafff7';
          pen.fillRect(x+1,y+2,width,3);
        }
        continue;
      }
      if (cell.kind==='button') {
        const on=(cell.action==='mute-btn' && !sfx.isMuted()) ||
          (cell.action==='pause-btn' && game.state==='paused');
        pen.fillStyle=on ? '#479297' : '#55565b';
        if (cell.y!==1) pen.fillRect(x,y+(cell.y===0 ? 0 : TILE-1),TILE,1);
        if (cell.x===0 || cell.x===8) pen.fillRect(x+(cell.x===0 ? 0 : TILE-1),y,1,TILE);
        pen.font='bold 13px monospace';
        pen.fillStyle=on ? '#92f6fb' : '#eeeef8';
      } else {
        if (!cell.letter) { paintValue(pen,cell,glyph,x,y); continue; }
        pen.font='bold 11px monospace';
        pen.fillStyle='#aaaad6';
      }
      const slip=run && !run.ending && options.speed>=90 && !reducedMotion?.matches ?
        Math.round(2.5*Math.sin(cell.col*4+Math.floor(gameTime*9))) : 0;
      pen.fillText(glyph,x+TILE/2+slip,y+TILE/2);
    }
    pen.restore();
  }

  function drawHudTiles() {
    if (!board.frame) return;
    drawFieldEdge(ctx);
    paintCells(ctx,hud.cells);
  }

  function drawFieldEdge(pen) {
    const {left,top,width,height}=surface.field;
    const right=left+width, bottom=top+height;
    pen.fillStyle=game.uiColor ? 'rgba(211,220,230,.35)' : 'rgba(220,220,220,.35)';
    if (!board.frame) {
      pen.fillRect(left*TILE,top*TILE-1,width*TILE,1);
      pen.fillRect(left*TILE,bottom*TILE,width*TILE,1);
      pen.fillRect(left*TILE-1,top*TILE,1,height*TILE);
      pen.fillRect(right*TILE,top*TILE,1,height*TILE);
      return;
    }
    // During the escape each section of the line belongs to its outer X tile.
    for (let c=left;c<right;c++) {
      if (grid[top-1][c]==='X') pen.fillRect(c*TILE,top*TILE-1,TILE,1);
      if (grid[bottom][c]==='X') pen.fillRect(c*TILE,bottom*TILE,TILE,1);
    }
    for (let r=top;r<bottom;r++) {
      if (grid[r][left-1]==='X') pen.fillRect(left*TILE-1,r*TILE,1,TILE);
      if (grid[r][right]==='X') pen.fillRect(right*TILE,r*TILE,1,TILE);
    }
  }

  function drawXWalls(pen,layout) {
    pen.fillStyle=xWallColor;
    for (let r=0;r<layout.length;r++) {
      const row=layout[r];
      // HUD slots remain walkable. Only their original backing matches the frame.
      if (board.frame) {
        const slots=surface.layout[r];
        for (let c=slots.indexOf(' ');c!==-1;c=slots.indexOf(' ',c+1)) {
          if (!hudEaten.has(r*COLS+c)) pen.fillRect(c*TILE,r*TILE,TILE,TILE);
        }
      }
      for (let c=row.indexOf('X');c!==-1;c=row.indexOf('X',c)) {
        const start=c;
        while (row[c]==='X') c++;
        pen.fillRect(start*TILE,r*TILE,(c-start)*TILE,TILE);
      }
    }
  }

  function presentSurface() {
    // Shake the composite, including the HUD and cut-in, during the frozen beat.
    let age=upgradeAge();
    if (age!==null && age>=config.cutIn.captionDelay) age-=config.cutIn.captionDelay;
    if (age!==null && !plainCutIn() && age>=0 && age<config.cutIn.shakeSeconds) {
      const decay=(1-age/config.cutIn.shakeSeconds)**2;
      const strength=decay*(reducedMotion?.matches ? .52 : 3.4);
      const x=strength*display.height/display.width*Math.cos(age*166), y=strength*.8*Math.sin(age*127+1);
      display.style.transform='translate('+x+'%,'+y+'%)';
    } else if (display.style.transform) display.style.transform='';
    if (board.frame) {
      output.drawImage(canvas,0,0);
      return;
    }
    const {left,top}=surface;
    const x=left*TILE, y=top*TILE, height=H-5*TILE;
    output.fillStyle=xWallColor;
    output.fillRect(0,0,display.width,display.height);
    if (poster?.pixel>1 && age===null && !run?.ending) {
      // Only reduce the playfield. The HUD and full-width title stay sharp.
      const w=Math.round(W/poster.pixel), h=Math.round(height/poster.pixel);
      if (coarse.width!==w || coarse.height!==h) {
        coarse.width=w;
        coarse.height=h;
      }
      // Blend the preceding map into the snap, using the existing downsampled canvas.
      coarsePen.globalAlpha=run?.snap && !reducedMotion?.matches ? .72 : 1;
      coarsePen.drawImage(canvas,0,4*TILE,W,height,0,0,w,h);
      coarsePen.globalAlpha=1;
      output.save();
      output.imageSmoothingEnabled=false;
      output.drawImage(coarse,0,0,w,h,x,y,W,height);
      if (run && options.speed>=70 && !reducedMotion?.matches) {
        const phase=Math.floor(gameTime*15);
        const slices=options.speed>=90 ? 3 : 1;
        for (let i=0;i<slices;i++) {
          const row=(phase*37+i*71)%(h-3);
          const shift=(phase+i)%2 ? 3 : -3;
          output.drawImage(coarse,4+shift,row,w-8,2,x+4*W/w,y+row*height/h,
            W-8*W/w,2*height/h);
        }
      }
      output.restore();
    } else {
      output.drawImage(canvas,0,4*TILE,W,height,x,y,W,height);
    }
    drawFieldEdge(output);
    paintCells(output,surface.header);
    paintCells(output,surface.cells);
  }

  function configure(patch) {
    for (const [key,value] of Object.entries(patch)) {
      const bounds = {timeScale:[0.1,4], ghostHitStop:[0,5], speed:[.1,Infinity], ghostSpeed:[.1,40], ghosts:[0,16], range:[1,3], wallRange:[1,2], itemDelay:[0,3600], respawnDelay:[0,3600], ghostSlow:[0,40]}[key];
      if (!Object.hasOwn(config.defaults,key) ||
          typeof value !== typeof config.defaults[key] ||
          (bounds && (!Number.isFinite(value) || value<bounds[0] || value>bounds[1])) ||
          (['ghosts','range','wallRange'].includes(key) && !Number.isInteger(value)) ||
          (key==='mode' && !['auto','junction','hold'].includes(value)) ||
          (key==='map' && !Object.hasOwn(config.maps,value))) throw Error('잘못된 설정: '+key);
    }
    const old = options;
    Object.assign(overrides,patch);
    refreshOptions();
    if (old.map !== options.map) return restartStage();
    if (options.mode !== old.mode) {
      held = [];
      game.pac.next = NONE;
      game.pac.queued = false;
    }
    if (Object.hasOwn(patch,'ghosts')) setGhostCount(options.ghosts);
  }

  // The live array is the entire roster. Fill vacant slots without moving survivors.
  function setGhostCount(count) {
    if (DOOR_ROW<0) count=0;
    if (game.ghosts.length>count) game.ghosts.length=count;
    const used=new Set(game.ghosts.map(g=>g.slot));
    for (let slot=0;game.ghosts.length<count;slot++) {
      if (!used.has(slot)) game.ghosts.push(spawnGhost(slot));
    }
  }

  // Repeat the four profiles without repeating seats or release times.
  const ghostProfiles=[
    {key:'blinky',colour:'#ff3c3c',right:true,bottom:false},
    {key:'pinky', colour:'#ffb0dd',right:false,bottom:false},
    {key:'inky',  colour:'#3ce0ff',right:true,bottom:true},
    {key:'clyde', colour:'#ffab4a',right:false,bottom:true}
  ];
  const houseSeats=[[0,0],[-2,0],[2,0],[-1,-1],[1,-1],[-1,1],[1,1]];
  function spawnGhost(slot) {
    const outside=slot===0 && options.ghosts>1;
    const [dx,dy]=outside ? [0,-3] : houseSeats[Math.max(0,slot-1)%houseSeats.length];
    const g=makeEntity(HOUSE_CX+dx,HOUSE_CY+dy);
    g.slot=slot;
    g.profile=ghostProfiles[slot%ghostProfiles.length];
    g.homeY=g.y;
    g.dotLimit=Math.max(0,slot-1)*30;
    g.state=outside ? 'roam' : 'house';
    g.dir=outside ? LEFT : UP;
    g.frightened=options.frightenGhosts && (outside || options.breakPortals);
    g.bob=Math.random()*Math.PI*2;
    return g;
  }

  function restartStage() {
    game.pops = [];
    loadBoard();
    startLevel(false);
    hideOverlay();
  }

  function restartCurrentMap() {
    if (run?.ending) {
      if (run.ending.phase==='silent') restartStage();
      return;
    }
    if (!run || (run.index===0 && run.origin)) {
      if (beforeUpgrade) Object.assign(game,beforeUpgrade);
      return restartStage();
    }
    // Restore only the middle panel. Keep the route and its other panels intact.
    const {index,width,top,entryDirection}=run;
    // This panel's pickup will respawn. Keep bonuses from all other panels.
    if (game.itemSpawned && !game.item) {
      run.speedBonus=Math.max(0,run.speedBonus-config.glitch.speedGain);
      refreshOptions();
    }
    runPanel(index).forEach((row,y)=>grid[top+y].splice(width,width,...row));
    run.camera=W;
    run.snap=null;
    recountRun();
    game.pops=[];
    game.stageTime=0;
    game.item={...ITEM_TILE};
    game.itemSpawned=true;
    const start={col:entryDirection>0 ? width+1 : 2*width-2,row:HOUSE_CY};
    resetActors(false,start,entryDirection>0 ? RIGHT : LEFT);
    game.state='ready';
    game.timer=2;
    syncHud();
    hideOverlay();
  }

  function goTo(chapter,index) {
    if (!config.chapters[chapter]?.[index]) throw Error('등록되지 않은 스테이지');
    delete overrides.map;
    if (game.chapter!==chapter || game.stage!==index) game.silentUntilClear=false;
    game.chapter = chapter;
    game.stage = index;
    restartStage();
  }

  function upgrade(key,amount=1) {
    if (!['speed','range'].includes(key) || !Number.isFinite(amount) || amount<=0 ||
        (key==='range' && !Number.isInteger(amount))) throw Error('잘못된 증가량');
    bonuses[key] = (bonuses[key] || 0) + amount;
    refreshOptions();
  }

  function setPowerTier(tier, defer=false) {
    if (!Number.isInteger(tier) || tier<0 || tier>config.power.maxTier)
      throw Error('큰 구슬 단계는 0~'+config.power.maxTier+' 사이의 정수입니다.');
    game.powerTier=tier;
    if (tier>0) game.uiColor=true;
    if (defer) return;
    beforeUpgrade=null;
    // Lowering the tier in the developer controls lets us replay the first catch.
    if (tier<6) game.ateGhost=game.silentUntilClear=false;
    if (run && tier<config.power.maxTier) return restartStage();
    if (tier===config.power.maxTier) activatePower();
    else if (options.footprint) {
      game.shield=false;
      endPower();
    }
  }

  function spawnItem() {
    if (game.itemSpawned || nextItemIn()===null) return false;
    game.itemSpawned=true;
    game.item={...ITEM_TILE};
    if (game.state==='playing' && game.stageTime>0 && !game.ateGhost) sfx.appear();
    return true;
  }

  function nextItemIn() {
    if (!ITEM_TILE || game.item || options.footprint) return null;
    if (!game.itemSpawned) return Math.max(0,options.itemDelay-game.stageTime);
    if (game.powerPelletsLeft || game.powerTimer>0) return null;
    return Math.max(0,options.respawnDelay-game.respawnElapsed);
  }

  function updateItem(dt) {
    game.stageTime+=dt;
    if (game.itemSpawned && nextItemIn()!==null) game.respawnElapsed+=dt;
    const delay=nextItemIn();
    if (delay===null || delay>1e-9) return;
    if (!game.itemSpawned) return spawnItem();
    addPowerPellet(ITEM_TILE);
    sfx.refill();
    game.respawnElapsed=0;
  }

  function addPowerPellet({col,row}) {
    const c=Math.floor(col), r=Math.floor(row);
    if (grid[r][c]==='o') return;
    if (grid[r][c]===' ') pelletsLeft++;
    grid[r][c]='o';
    game.powerPelletsLeft++;
  }

  function convertPellets() {
    if (game.powerPelletsLeft===pelletsLeft) return;
    const reveal=game.powerTier===5 && !game.ateGhost;
    if (reveal) wave={x:game.pac.x,y:game.pac.y,start:null,tiles:new Map(),radius:1};
    for (const [r,row] of grid.entries()) {
      for (let c=0;c<row.length;c++) {
        if (row[c]!=='.') continue;
        if (reveal) {
          const d=Math.hypot((c+.5)*TILE-wave.x,(r+.5)*TILE-wave.y);
          wave.tiles.set(r*COLS+c,d);
          wave.radius=Math.max(wave.radius,d);
        }
        row[c]='o';
        game.powerPelletsLeft++;
      }
    }
  }

  // A pellet on a custom tier-zero board still cues the artwork and score.
  let colorUntil=0;
  function powered() {
    return game.state==='epilogue' || game.activeTier>0 || game.stageTime<colorUntil;
  }

  function beginPower() {
    addScore(POWER_PTS);
    // A permanent field can collect dozens of pellets in one tick.
    // Keep their points without stacking sounds or repeatedly reversing ghosts.
    if (options.footprint && game.powerTier===game.activeTier) return;
    if (!quietPickup()) sfx.power();
    activatePower();
    if (!game.activeTier) colorUntil=game.stageTime+options.powerDuration;
  }

  function activatePower() {
    const wasFrightMode=options.frightenGhosts;
    const fresh=!game.activeTier;
    const shield=game.shield;
    game.respawnElapsed=0;
    game.activeTier=game.powerTier;
    refreshOptions(true);
    if (!game.ateGhost && game.activeTier && game.activeTier<8) {
      if (fresh) powerFlash=gameTime;
      if (!shield && game.shield) sfx.shieldOn();
    }
    game.powerTimer=game.activeTier && !options.footprint ? options.powerDuration : 0;
    frightBar.max=options.powerDuration;
    if (!wasFrightMode && options.frightenGhosts) game.ghostChain=0;
    for (const g of game.ghosts) {
      g.frightened=options.frightenGhosts && (g.state==='roam' || options.breakPortals);
    }
  }

  function endPower() {
    colorUntil=0;
    game.activeTier=0;
    game.powerTimer=0;
    refreshOptions();
    for (const g of game.ghosts) g.frightened=false;
  }
  var EYES_SPEED = 17;
  var STEP = 1 / 120;         // fixed physics timestep

  // Wave changes affect the next turn decision.
  var WAVES = [7, 20, 7, 20, 5, 20, 5, Infinity];

  var PELLET_PTS = 10, POWER_PTS = 50;
  var GHOST_PTS = [200, 400, 800, 1600];

  var UP = { x: 0, y: -1, name: 'up' };
  var DOWN = { x: 0, y: 1, name: 'down' };
  var LEFT = { x: -1, y: 0, name: 'left' };
  var RIGHT = { x: 1, y: 0, name: 'right' };
  var NONE = { x: 0, y: 0, name: 'none' };
  // Ghost tie-break order is the arcade's: up, left, down, right.
  var TURN_ORDER = [UP, LEFT, DOWN, RIGHT];
  var DIR_BY_NAME = { up: UP, down: DOWN, left: LEFT, right: RIGHT };

  function opposite(d) {
    if (d === UP) return DOWN;
    if (d === DOWN) return UP;
    if (d === LEFT) return RIGHT;
    if (d === RIGHT) return LEFT;
    return NONE;
  }

  // ---------------------------------------------------------------- grid
  var grid = [];        // mutable copy of MAZE, pellets get cleared from it
  var pelletTotal = 0;
  var pelletsLeft = 0;

  function resetConsumableTiles() {
    hudEaten.clear();
    grid = MAZE.map(function (row) { return row.split(''); });
    // '-' marks the door in the source layout. In play it is an ordinary wall.
    for (let c=DOOR_COL_A;c<=DOOR_COL_B;c++) {
      if (grid[DOOR_ROW][c]==='-') grid[DOOR_ROW][c]='#';
    }
    pelletTotal = 0;
    game.powerPelletsLeft=0;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var ch = grid[r][c];
        if (ch === '.' || ch === 'o') pelletTotal++;
        if (ch === 'o') game.powerPelletsLeft++;
      }
    }
    pelletsLeft = pelletTotal;
  }

  function tileAt(col, row) {
    if (row < 0 || row >= ROWS) return '#';
    if (run && !board.frame && (row<run.top || row>=ROWS-1)) return 'X';
    if (col < 0 || col >= COLS) return '#';
    return grid[row][col];
  }

  // Solid for drawing purposes: walls and the void behind them.
  function isSolid(col, row) {
    var t = tileAt(col, row);
    return t === '#' || t === 'X';
  }

  function isDoor(col,row) {
    return row===DOOR_ROW && col>=DOOR_COL_A && col<=DOOR_COL_B;
  }

  function portalOpen(row) {
    return !run && !board.frame && grid[row]?.[board.portalLeft]==='T';
  }

  // Returning and departing ghosts may still cross the intact gate.
  function passable(col, row, allowDoor) {
    if ((col===board.portalLeft-1 || col===board.portalRight+1) && portalOpen(row)) return true;
    var t = tileAt(col, row);
    if (allowDoor && t==='#' && isDoor(col,row)) return true;
    if (t === '#' || t === 'X') return false;
    return true;
  }

  function wrapX(x,row) {
    if (!portalOpen(row)) return x;
    if (x < board.portalLeft*TILE) return x + board.portalSpan;
    if (x >= (board.portalRight+1)*TILE) return x - board.portalSpan;
    return x;
  }

  // ---------------------------------------------------------------- movement
  // Entities keep pixel-precise positions but only ever make decisions when
  // sitting exactly on a tile centre. `advance` walks the entity forward in
  // slices that stop on each centre, so a turn is never missed at high speed
  // and floating-point drift is snapped away every tile.

  function makeEntity(col, row) {
    return {
      x: (col + 0.5) * TILE,
      y: (row + 0.5) * TILE,
      dir: NONE,
      next: NONE,
      col: Math.floor(col),
      row: Math.floor(row)
    };
  }

  function cellCentre(x) { return (Math.floor(x / TILE) + 0.5) * TILE; }

  // Distance along `dir` until the next tile centre. 0 means we are on one.
  function distToCentre(e) {
    if (e.dir === RIGHT) { var cx = cellCentre(e.x); return e.x <= cx ? cx - e.x : cx + TILE - e.x; }
    if (e.dir === LEFT)  { var cl = cellCentre(e.x); return e.x >= cl ? e.x - cl : e.x - (cl - TILE); }
    if (e.dir === DOWN)  { var cy = cellCentre(e.y); return e.y <= cy ? cy - e.y : cy + TILE - e.y; }
    if (e.dir === UP)    { var cu = cellCentre(e.y); return e.y >= cu ? e.y - cu : e.y - (cu - TILE); }
    return 0;
  }

  function snapToCentre(e) {
    e.col = Math.floor(e.x / TILE);
    e.row = Math.floor(e.y / TILE);
    e.x = (e.col + 0.5) * TILE;
    e.y = (e.row + 0.5) * TILE;
  }

  function shift(e, dist) {
    if (e.dir.x) {
      const next=e.x+e.dir.x*dist;
      e.x=wrapX(next,e.row);
      if (e===game.pac && e.x!==next) {
        warpRow=e.row;
        warpAt=gameTime;
        sfx.warp();
      }
    }
    e.y += e.dir.y * dist;
  }

  // `onCentre` decides the next heading; returning nothing leaves dir as-is.
  function advance(e, dist, onCentre) {
    var guard = 0;
    while (dist > 1e-9 && guard++ < 512) {
      var d = e.dir === NONE ? 0 : distToCentre(e);
      if (d <= 1e-9) {
        snapToCentre(e);
        onCentre(e);
        if (e.dir === NONE) return;
        var s1 = Math.min(dist, TILE);
        shift(e, s1);
        dist -= s1;
      } else {
        var s2 = Math.min(dist, d);
        shift(e, s2);
        dist -= s2;
        if (s2 === d) snapToCentre(e);
      }
    }
  }

  // ---------------------------------------------------------------- ghosts
  function ghostTarget(g, game) {
    if (g.state==='eaten') return {col:HOUSE_CX,row:HOUSE_CY};
    if (g.frightened) return null;
    const {key,right,bottom}=g.profile;
    const inset=bottom ? 0 : 2;
    const corner={col:right ? board.right-inset : board.left+inset,
                  row:bottom ? board.bottom : board.top+hud.layout.length};
    if (game.mode==='scatter') return corner;
    const behavior=options.behaviors?.[g.slot] ?? options.behavior ?? key;
    if (Object.hasOwn(config.behaviors,behavior)) return config.behaviors[behavior](g,game);
    const pac=game.pac;
    switch (behavior) {
      case 'pinky':
        return {col:pac.col+4*pac.dir.x,row:pac.row+4*pac.dir.y};
      case 'inky': {
        // Pair each cyan ghost with the red ghost in its own group of four.
        const leader=game.ghosts.find(other=>other.slot===g.slot-g.slot%ghostProfiles.length)
          ?? game.ghosts.find(other=>other.profile.key==='blinky') ?? g;
        return {col:2*(pac.col+2*pac.dir.x)-leader.col,
                row:2*(pac.row+2*pac.dir.y)-leader.row};
      }
      case 'clyde':
        return (pac.col-g.col)**2+(pac.row-g.row)**2<64 ? corner : pac;
      default:
        return pac;
    }
  }

  function ghostSpeed(g) {
    if (g.state === 'eaten') return EYES_SPEED;
    if (g.state === 'house' || g.state === 'leaving') return GHOST_SPEED * 0.6;
    return GHOST_SPEED;
  }

  // Decide a heading at a tile centre: never reverse, pick the legal move that
  // lands nearest the target, tie-broken up > left > down > right.
  function ghostDecide(g, game) {
    var allowDoor = g.state === 'eaten' || g.state === 'leaving' || g.state === 'house';
    var target = ghostTarget(g, game);
    var back = opposite(g.dir);
    var options = [], i, d;

    for (i = 0; i < TURN_ORDER.length; i++) {
      d = TURN_ORDER[i];
      if (d === back) continue;
      if (run && (g.col+d.x<run.width || g.col+d.x>=2*run.width)) continue;
      if (passable(g.col + d.x, g.row + d.y, allowDoor)) options.push(d);
    }
    if (!options.length) { g.dir = back; return; }

    if (!target) {                                   // frightened: pick at random
      g.dir = options[(Math.random() * options.length) | 0];
      return;
    }

    var best = options[0], bestD = Infinity;
    for (i = 0; i < options.length; i++) {
      d = options[i];
      var nx = g.col + d.x - target.col, ny = g.row + d.y - target.row;
      var dist = nx * nx + ny * ny;
      if (dist < bestD) { bestD = dist; best = d; }
    }
    g.dir = best;
  }

  // ---------------------------------------------------------------- state
  var game = {
    hitStop: 0,
    upgradeMessage: null,
    state: 'ready',      // ready | playing | dying | levelclear | over | paused
    pac: null,
    ghosts: [],
    score: 0,
    lives: STARTING_LIVES,
    level: 1,
    mode: 'scatter',
    wave: 0,
    waveTimer: 0,
    powerTimer: 0, shield: false, shieldGrace: 0,
    ghostChain: 0, ateGhost: false, silentUntilClear: false, uiColor:false,
    dotsThisLife: 0,
    releaseTimer: 0,
    timer: 0,            // generic phase timer (ready / dying / levelclear)
    item: null, itemSpawned: false, stageTime: 0,
    powerTier: 0, activeTier: 0,
    pops: []             // floating score popups
  };

  let wave=null, firstCatch=null, powerFlash=-10, pullImpact=-10, compression=-10;
  let biteWalls=0, biteDots=0, bitePortal=false;
  function resetActors(respawning=false,start=PAC_START,direction=LEFT) {
    wave=firstCatch=shards=null;
    powerFlash=pullImpact=compression=-10;
    biteWalls=biteDots=0;
    bitePortal=false;
    const continuing=respawning && game.state==='over';
    clearWallEffects();
    game.shield=false;
    game.shieldGrace=0;
    game.pulls=[];
    game.hitStop=0;
    game.upgradeMessage=null;
    game.pac = makeEntity(start.col,start.row);
    echoes.length=0;
    shieldImpact=null;
    warpRow=-1;
    game.pac.dir = direction;
    game.pac.next = options.mode==='auto' ? direction : NONE;
    game.pac.mouth = 0;
    game.pac.dead = 0;
    held = [];
    // Continue keeps the live countdown without granting pickup effects again.
    if (!continuing) {
      if (game.powerTier===config.power.maxTier) activatePower();
      else endPower();
    }
    if (respawning) game.ghosts=game.ghosts.map(g=>spawnGhost(g.slot));
    else {
      game.ghosts=[];
      setGhostCount(options.ghosts);
    }
    game.mode = 'scatter';
    game.wave = 0;
    game.waveTimer = WAVES[0];
    game.ghostChain = 0;
    game.dotsThisLife = 0;
    game.releaseTimer = 0;
  }

  function respawn() {
    resetActors(true);
    game.state='ready';
    game.timer=1.6;
  }

  function collectedUpgrade() {
    return game.itemSpawned && !game.item;
  }

  function startLevel(nextLevel) {
    if (nextLevel) {
      const fixedRows=hud.layout.length+1;
      const header=grid.slice(0,fixedRows);
      const footer=grid[ROWS-1];
      const bites=new Set(hudEaten);
      const keepHeader=!board.frame;
      game.level++;
      game.silentUntilClear=false;
      reward(1);
      // Only collecting the once-per-board item clears it after it has spawned.
      if (stage.requiresUpgrade===false || collectedUpgrade()) {
        if (game.stage+1 < config.chapters[game.chapter].length) game.stage++;
        else if (game.chapter+1 < config.chapters.length) { game.chapter++; game.stage=0; }
      }
      if (stage !== config.chapters[game.chapter][game.stage]) delete overrides.map;
      loadBoard();
      if (keepHeader && !board.frame && header[0].length===COLS) {
        grid.splice(0,fixedRows,...header);
        grid[ROWS-1]=footer;
        hudEaten=bites;
      }
    }
    resetActors();
    game.state = 'ready';
    game.timer = 2;
    syncHud();
  }

  function resetSettings() {
    for (const key of Object.keys(overrides)) delete overrides[key];
    newGame();
  }

  function newGame(initialTier=0) {
    rewardAt.fill(-10);
    for (const burst of bursts) burst.start=-1;
    game.score = 0;
    game.ateGhost=game.silentUntilClear=false;
    game.lives = STARTING_LIVES;
    game.uiColor=false;
    setPowerTier(initialTier,true);
    game.level = 1;
    game.pops = [];
    game.chapter = game.stage = 0;
    for (const key of Object.keys(bonuses)) delete bonuses[key];
    loadBoard();
    resetActors();
    game.state = 'ready';
    game.timer = 2;
    syncHud();
    hideOverlay();
  }

  let scoreDirty=false;
  function addScore(n) {
    game.score += n;
    reward(0);
    scoreDirty=true;
  }

  function popup(x, y, text, colour) {
    game.pops.push({ x: x, y: y, text: text, colour: colour || '#fff', life: 1 });
  }

  // ---------------------------------------------------------------- pac-man
  // One rule per tile type. HUD slots overlay otherwise empty floor tiles.
  const pelletRule = {
    canEat: () => true,
    onEat: (index, tile) => {
      const col=index%COLS, row=Math.floor(index/COLS);
      if (inner) {
        const x=(col-inner.cx+inner.half)*TILE, y=(row-inner.cy+inner.half)*TILE;
        inner.tiles?.clearRect(x,y,TILE,TILE);
        inner.dots.clearRect(x,y,TILE,TILE);
      }
      if (options.range>1 && (col!==game.pac.col || row!==game.pac.row)) {
        const travel=inner?.finalPull ? Math.min(.42,inner.radius*.012) : 0;
        game.pulls.push({x:(col+.5)*TILE, y:(row+.5)*TILE, power:tile==='o', age:0,
          duration:PULL_TIME+travel});
      }
      onPelletEaten(tile);
    }
  };
  const tileRules = {
    '.': pelletRule,
    o: pelletRule,
    '#': {
      canEat: (c,r) => options.walls && r>0 && r<ROWS-1 &&
        (run || board.frame ? c>=0 && c<COLS : c>=board.portalLeft && c<=board.portalRight),
      onEat: index => {
        const c=index%COLS, r=Math.floor(index/COLS);
        if (!run && !board.frame && (c===board.portalLeft || c===board.portalRight)) {
          // Uncover both ends together so a warp never lands inside a wall.
          grid[r][board.portalLeft]=grid[r][board.portalRight]='T';
        }
      }
    },
    X: {canEat: (c,r) => options.breakX && c>=0 && r>=0 && c<COLS && r<ROWS},
    T: {canEat:()=>options.breakPortals,onEat:()=>{ if (!run) breached=true; }},
    hud: {
      canEat: (c,r,index) => options.hud && !!hudGlyph(hud.byTile.get(index)),
      onEat: index => {
        hudEaten.add(index);
        if (!run) return sfx.upgrade();
        if (run.ending?.phase!=='chaos') return;
        const cell=hud.byTile.get(index);
        const key=cell.action ?? cell.group;
        const heard=run.ending.heard;
        if (key==null || heard.has(key)) return;
        heard.add(key);
        sfx.consumeUI(key);
      }
    }
  };

  // Particle and noise synthesis share a sequence independent of ghost choices.
  const fx=config.wallEffects;
  const debris=Array.from({length:fx.capacity},()=>({}));
  const wallColors={
    '#':['#4444ff','#838aff','#2525c4'],
    '-':['#ff9ec4','#ffe0ec','#e85891'],
    T:['#baff36','#efffb0','#67d611'],
    X:['#9599a3','#d1d3dc','#616672']
  };
  let debrisCount=0, nextFragment=0, fxSeed=12345, lastImpact=-1, impact=0;
  const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function fxRandom() {
    fxSeed=(Math.imul(fxSeed,1664525)+1013904223)>>>0;
    return fxSeed/4294967296;
  }

  function clearWallEffects() {
    debrisCount=nextFragment=impact=0;
    lastImpact=-1;
  }

  function shakeAt(t) {
    return impact*Math.max(0,1-(t-lastImpact)/fx.shakeSeconds);
  }

  function breakWall(c,r,material) {
    if (run?.ending?.phase==='chaos') {
      if (material==='X' && !run.ending.breached) {
        run.ending.breached=true;
        sfx.frameBreak();
      }
    } else {
      biteWalls++;
      if (material==='T') bitePortal=true;
    }
    const palette=wallColors[material];
    const limit=run?.ending?.phase==='chaos' ? fx.endingLimit :
      options.breakPortals ? fx.runLimit : fx.shakeLimit;
    impact=Math.min(limit,shakeAt(gameTime)+1.4);
    lastImpact=gameTime;
    const count=reducedMotion?.matches ? 1 : fx.fragments;
    const angle=fxRandom()*Math.PI*2;
    for (let i=0;i<count;i++) {
      const p=debris[nextFragment];
      nextFragment=(nextFragment+1)%debris.length;
      debrisCount=Math.min(debris.length,debrisCount+1);
      const a=angle+Math.PI*2*i/count;
      const speed=50+fxRandom()*110;
      p.x=(c+.15+.7*fxRandom())*TILE;
      p.y=(r+.15+.7*fxRandom())*TILE;
      p.vx=Math.cos(a)*speed-game.pac.dir.x*78;
      p.vy=Math.sin(a)*speed-32-game.pac.dir.y*78;
      p.birth=gameTime;
      p.life=.15+.2*fxRandom();
      p.size=2+Math.floor(fxRandom()*4);
      p.color=palette[i%palette.length];
    }
  }

  function drawDebris(t) {
    if (!debrisCount) return;
    if (t-lastImpact>.35) { clearWallEffects(); return; }
    ctx.save();
    for (let i=0;i<debrisCount;i++) {
      const p=debris[i], age=t-p.birth;
      if (age>=p.life) continue;
      const left=1-age/p.life;
      const size=Math.ceil(p.size*left);
      ctx.globalAlpha=Math.min(1,left*2);
      ctx.fillStyle=p.color;
      ctx.fillRect(Math.round(p.x+p.vx*age),Math.round(p.y+p.vy*age+210*age*age),size,size);
    }
    ctx.restore();
  }

  function edibleRule(c,r) {
    if (c<0 || r<0 || c>=COLS || r>=ROWS) return;
    if (run && !board.frame && (r<run.top || r>=ROWS-1)) return;
    const index=r*COLS+c;
    const tile=grid[r][c];
    const rule=tile===' ' && hud.byTile.has(index) ? tileRules.hud : tileRules[tile];
    if (rule?.canEat(c,r,index)) return rule;
  }

  function consumeTile(c,r) {
    const rule=edibleRule(c,r);
    if (!rule) return;
    const tile=grid[r][c];
    if (tile==='#' || tile==='T' || tile==='X') {
      breakWall(c,r,tile==='#' && isDoor(c,r) ? '-' : tile);
      if (tile!=='X') addScore(config.wallPoints);
    }
    grid[r][c]=' ';
    rule.onEat?.(r*COLS+c,tile);
    if (run?.ending?.phase==='chaos') {
      run.ending.eaten++;
      sfx.shatter();
    }
    if (tile==='#' && grid[r][c]==='T' && options.breakPortals) consumeTile(c,r);
  }

  function canMove(c,r) {
    if (game.item?.red && (c<run.width || c>=2*run.width)) return false;
    return passable(c,r,false) || (isSolid(c,r) && tileRules[tileAt(c,r)].canEat(c,r));
  }

  function updatePac(dt) {
    const pac = game.pac;
    if (options.mode==='hold' && !held.length) return;
    if (pac.next!==NONE && pac.next===opposite(pac.dir) &&
        canMove(pac.col+pac.next.x,pac.row+pac.next.y)) {
      pac.dir=pac.next;
      pac.queued=false;
    }
    advance(pac, options.speed*TILE*dt, e=>{
      const legal = d=>d!==NONE && canMove(e.col+d.x,e.row+d.y);
      if (options.mode==='junction') {
        const ways=TURN_ORDER.filter(legal);
        if (e.queued && legal(e.next) && (ways.length>=3 || e.next!==e.dir || e.resume)) {
          e.dir=e.next;
          e.queued=false;
        } else if (ways.length>=3) e.dir=NONE;
        else if (!legal(e.dir) && e.dir!==NONE) e.dir=ways.find(d=>d!==opposite(e.dir)) || NONE;
        e.resume=false;
      } else if (legal(e.next)) e.dir=e.next;
      if (!legal(e.dir)) { e.dir=NONE; return; }
      const c=e.col+e.dir.x, r=e.row+e.dir.y;
      // Open a blocking wall on contact even at the smallest radius.
      if (isSolid(c,r)) consumeTile(c,r);
    });
    if (pac.dir!==NONE) pac.mouth+=dt*11;
  }

  // Even widths straddle the nearest grid intersection, with exclusive upper edges.
  function footprintAt(x,y,size=options.footprint) {
    const half=size/2;
    const left=Math.round(game.pac.x/TILE)-half;
    const top=Math.round(game.pac.y/TILE)-half;
    return x>=left && x<left+size && y>=top && y<top+size;
  }

  // The magnet uses Manhattan distance at both normal and epilogue radii.
  function pullDistance(dx,dy) {
    return options.magnet ? dx+dy : Math.max(dx,dy);
  }

  function consumeNearby() {
    // Match the epilogue's key-up snap even between two tile centres.
    const pac=game.pac;
    const col=inner ? Math.floor(pac.x/TILE) : pac.col;
    const row=inner ? Math.floor(pac.y/TILE) : pac.row;
    const {pullRadius}=options;
    const wallRadius=options.walls || options.breakX ? options.wallRange-1 : -1;
    const radius=options.footprint ? Math.max(options.footprint,options.wallFootprint)/2 : Math.max(pullRadius,wallRadius);
    const top=inner ? Math.max(row-radius,inner.cy-inner.half) : row-radius;
    const bottom=inner ? Math.min(row+radius,inner.cy+inner.half) : row+radius;
    const left=inner ? Math.max(col-radius,inner.cx-inner.half) : col-radius;
    const right=inner ? Math.min(col+radius,inner.cx+inner.half) : col+radius;
    for (let r=top;r<=bottom;r++) {
      for (let c=left;c<=right;c++) {
        if (inner && grid[r][c]!=='o') continue;
        if (options.footprint) {
          const tile=grid[r]?.[c];
          const size=tile==='#' || tile==='T' || tile==='X' ? options.wallFootprint : options.footprint;
          if (footprintAt(c,r,size)) consumeTile(c,r);
          continue;
        }
        const dx=Math.abs(c-col), dy=Math.abs(r-row);
        if (isSolid(c,r) ? Math.max(dx,dy)<=wallRadius : pullDistance(dx,dy)<=pullRadius) consumeTile(c,r);
      }
    }
    if (biteWalls) {
      if (bitePortal) sfx.warp();
      sfx.crack(biteWalls);
      if (biteWalls>=9 && gameTime-compression>.2) compression=gameTime;
      biteWalls=0;
      bitePortal=false;
    }
    if (biteDots) {
      sfx.magnet(biteDots);
      biteDots=0;
    }
    if (inner) return;
    if (run?.ending?.phase==='chaos') {
      if (run.ending.eaten>=run.ending.target) {
        run.ending.phase='blackout';
        game.state='blackout';
        delete endingQuote.dataset.second;
        game.timer=config.ending.blackoutSeconds+config.ending.quoteDelay+config.ending.quoteSeconds;
        blackout.showModal();
      }
      return;
    }
    collectUpgrade();
    if (breached) startRun();
    if (options.breakPortals && !board.frame) return;
    if ((options.clear || config.clear)({game,grid,remaining:pelletsLeft,hudEaten})) {
      beginClear(false);
    }
  }

  function onPelletEaten(t) {
    pelletsLeft--;
    if (inner) {
      game.powerPelletsLeft--;
      if (pelletsLeft) sfx.power(pelletsLeft/pelletTotal);
      return;
    }
    game.dotsThisLife++;

    if (t === '.') {
      addScore(PELLET_PTS);
      if (options.magnet) biteDots++;
      else sfx.waka();
    } else {
      game.powerPelletsLeft--;
      beginPower();
    }
  }

  // ---------------------------------------------------------------- ghosts
  function updateGhost(g, dt) {
    if (g.state === 'house') {
      // Bob in place until this ghost's dot quota (or the idle timer) frees it.
      g.bob += dt * 3.4;
      g.y = g.homeY + Math.sin(g.bob) * TILE * 0.36;
      const freed = game.releaseTimer > 4 ||
        (game.dotsThisLife >= g.dotLimit && (g.slot<=1 || game.releaseTimer>=0.6));
      if (freed) { g.state = 'leaving'; game.releaseTimer = 0; }
      return;
    }

    if (g.state === 'leaving') {
      // Slide to the door column, then rise out of the house.
      var tx = (DOOR_COL_A + .5) * TILE, ty = (DOOR_ROW - 0.5) * TILE;
      var sp = GHOST_SPEED * 0.72 * TILE * dt;
      if (Math.abs(g.x - tx) > 0.5) {
        g.x += Math.sign(tx - g.x) * Math.min(sp, Math.abs(tx - g.x));
        g.dir = UP;
      } else {
        g.x = tx;
        g.y -= Math.min(sp, g.y - ty);
        g.dir = UP;
        if (g.y <= ty + 0.5) {
          g.y = ty;
          g.x = tx;
          g.state = 'roam';
          g.dir = LEFT;          // set last: the ghost is out and heading off
          g.frightened = options.frightenGhosts;
          snapToCentre(g);
        }
      }
      return;
    }

    if (g.state === 'revive') {
      var rx = (DOOR_COL_A + .5) * TILE, ry = (HOUSE_CY + 0.5) * TILE;
      var rs = EYES_SPEED * 0.55 * TILE * dt;
      g.x += Math.sign(rx - g.x) * Math.min(rs, Math.abs(rx - g.x));
      g.y += Math.sign(ry - g.y) * Math.min(rs, Math.abs(ry - g.y));
      if (Math.abs(g.x - rx) < 0.5 && Math.abs(g.y - ry) < 0.5) {
        g.x = rx; g.y = ry;
        g.state = 'leaving';
        g.frightened = false;
      }
      return;
    }

    advance(g, ghostSpeed(g) * TILE * dt, function (e) { ghostDecide(e, game); });

    // Eyes that have found their way back to the door drop inside and respawn.
    if (g.state === 'eaten' && g.row >= DOOR_ROW && g.col >= DOOR_COL_A-2 && g.col <= DOOR_COL_B+2) {
      g.state = 'revive';
    }
  }

  function updateModes(dt) {
    game.shieldGrace=Math.max(0,game.shieldGrace-dt);
    if (game.powerTimer > 0) {
      game.powerTimer -= dt;
      if (game.powerTimer <= 0) {
        if (!game.ateGhost) sfx.powerDown();
        endPower();
      }
    }
    if (options.frightenGhosts) return;

    game.waveTimer -= dt;
    if (game.waveTimer <= 0 && game.wave < WAVES.length - 1) {
      game.wave++;
      game.mode = game.mode === 'scatter' ? 'chase' : 'scatter';
      game.waveTimer = WAVES[game.wave];
    }
  }

  function collectUpgrade() {
    var pac = game.pac;
    if (game.item) {
      const dx=Math.abs(game.item.col*TILE-pac.x);
      const dy=Math.abs(game.item.row*TILE-pac.y);
      if (options.footprint ? footprintAt(game.item.col,game.item.row) : pullDistance(dx,dy)<TILE*(.8+options.pullRadius)) {
        const pickup=game.item;
        game.item=null;
        if (run) {
          if (run.ending) return takeRedItem();
          const before=options.speed;
          run.speedBonus+=config.glitch.speedGain;
          refreshOptions();
          // Each accent belongs to the pickup crossing its speed, in either direction of travel.
          const crossed=speed=>before<speed && options.speed>=speed;
          run.emphasis=crossed(config.glitch.emphasizeEat) ? 'EAT' :
            crossed(config.glitch.emphasizeMore) ? 'MORE' : null;
          if (options.speed>=config.ending.speed) startSilence();
          const glitch=config.glitch;
          run.cutSeconds=run.emphasis || run.ending ? glitch.duration :
            options.speed>=glitch.rushAt ? glitch.rushDuration :
            options.speed>=glitch.fastAt ? glitch.fastDuration : glitch.duration;
          game.hitStop=run.cutSeconds;
          beginPower();
          return;
        }
        beforeUpgrade={powerTier:game.powerTier,ateGhost:game.ateGhost,
          silentUntilClear:game.silentUntilClear};
        prepareShards(pickup);
        powerSites.forEach(addPowerPellet);
        if (!game.ateGhost) sfx.acquire();
        setPowerTier(Math.min(config.power.maxTier,game.powerTier+1),true);
        game.upgradeMessage=config.upgradeMessages[game.powerTier-1];
        game.hitStop=config.cutIn.delay+config.cutIn.hold;
        beginPower();
      }
    }
  }

  function checkCollisions() {
    const pac=game.pac;
    for (var i = 0; i < game.ghosts.length; i++) {
      var g = game.ghosts[i];
      if (g.state === 'eaten' || g.state === 'revive') continue;

      var dx = Math.abs(g.x - pac.x);
      if (g.row===pac.row && portalOpen(pac.row)) dx=Math.min(dx,Math.abs(board.portalSpan-dx));
      const dy=Math.abs(g.y-pac.y);
      const reach = TILE*(.72+(g.frightened ? options.pullRadius : 0));
      if (g.frightened && options.footprint) {
        if (!footprintAt(g.x/TILE,g.y/TILE)) continue;
      } else if (g.frightened && options.magnet) {
        if (pullDistance(dx,dy)>reach) continue;
      } else if (dx*dx+dy*dy>reach*reach) continue;
  
      if (g.frightened) {
        if (!game.ateGhost && !run && config.power.removeEatenGhosts &&
            game.upgradeMessage===null && options.ghostHitStop>0) {
          firstCatch={previousLives:lifeDisplay(),before:game.lives,tail:config.feedback.firstCatchTail};
        }
        if (!game.ateGhost && !run) game.silentUntilClear=true;
        game.ateGhost=true;
        var pts = GHOST_PTS[Math.min(game.ghostChain, GHOST_PTS.length - 1)];
        game.ghostChain++;
        addScore(pts);
        popup(g.x, g.y, String(pts), '#3ce0ff');
        g.frightened = false;
        if (config.power.removeEatenGhosts) {
          game.ghosts.splice(i--,1);
          game.removedGhostThisLevel=true;
          game.lives++;
          reward(2);
          syncHud();
        } else {
          // Preserve the original eyes, return path and house revival.
          g.state='eaten';
        }
        // Simultaneous catches share one pause.
        if (!run && game.upgradeMessage===null) {
          game.hitStop=firstCatch ? config.feedback.firstCatchDim+firstCatch.tail : options.ghostHitStop;
        }
        sfx.eatGhost();
      } else if (g.state === 'roam' && !options.invincible && !game.shieldGrace) {
        if (game.shield) {
          game.shield=false;
          game.shieldGrace=1;
          shieldImpact={x:pac.x,y:pac.y,t:gameTime,angle:Math.atan2(g.y-pac.y,g.x-pac.x),
            radius:TILE*.62*options.pacScale+5};
          sfx.shieldBreak();
          return;
        }
        game.state = 'dying';
        game.timer = 1.85;
        pac.dead = 0;
        sfx.death();
        return;
      }
    }
  }

  // ---------------------------------------------------------------- loop
  const display=document.getElementById('game');
  const playScreen=document.getElementById('play-screen');
  const blackout=document.getElementById('blackout');
  const endingQuote=document.getElementById('ending-quote');
  const finalClear=document.getElementById('final-clear');
  const finalBanner=document.getElementById('final-banner');
  const finalActions=document.getElementById('final-actions');
  const endingReset=document.getElementById('ending-reset');
  blackout.addEventListener('cancel',e=>e.preventDefault());
  endingReset.addEventListener('click',()=>{
    resetSettings();
    showTitle();
  });
  const output=display.getContext('2d');
  const coarse=document.createElement('canvas');
  const coarsePen=coarse.getContext('2d');
  var canvas = document.createElement('canvas');
  const frightBar = document.getElementById('fright-time');
  var ctx = canvas.getContext('2d');

  function firstStage() {
    return game.chapter===0 && game.stage===0;
  }

  function beginClear(final) {
    shards=null;
    game.state=final ? 'finalclear' : 'levelclear';
    game.timer=config.feedback.clearSeconds;
    game.hitStop=0;
    game.upgradeMessage=null;
    held=[];
    if (final) {
      finalClear.hidden=false;
      finalActions.hidden=true;
      delete finalBanner.dataset.settled;
      blackout.showModal();
    }
    if (!final && firstStage()) sfx.shortClear();
    else sfx.victory();
  }

  function advanceBoard() {
    const previous=document.createElement('canvas');
    previous.width=canvas.width;
    previous.height=canvas.height;
    previous.getContext('2d').drawImage(canvas,0,0);
    startLevel(true);
    if (previous.width===canvas.width && previous.height===canvas.height && config.swipeSeconds>0) {
      camera.slide={previous,duration:config.swipeSeconds};
      game.state='swipe';
      game.timer=config.swipeSeconds;
    }
  }

  function update(dt) {
    var i;
    if (game.stage>=4 && !run?.ending && game.state!=='over') {
      const pace=.75+.32*(game.stage-4)+Math.max(0,options.speed-config.power.finalSpeed)*.035;
      wallPhase=(wallPhase+dt*pace*(reducedMotion?.matches ? .35 : 1))%(Math.PI*2);
    }

    for (i=game.pulls.length-1;i>=0;i--) {
      const pull=game.pulls[i];
      pull.age+=dt;
      if (pull.age>=pull.duration) {
        if (options.magnet && !inner && !reducedMotion?.matches) pullImpact=gameTime;
        game.pulls.splice(i,1);
      }
    }
    for (i = game.pops.length - 1; i >= 0; i--) {
      game.pops[i].life -= dt * 1.1;
      game.pops[i].y -= dt * 14;
      if (game.pops[i].life <= 0) game.pops.splice(i, 1);
    }

    if (game.state==='epilogue') return updateEpilogue(dt);
    if (game.state === 'ready') {
      if (!overlay.hidden && game.timer>.65 && game.timer-dt<=.65) sfx.readyCue();
      game.timer -= dt;
      if (game.timer <= 0) { game.state = 'playing'; sfx.go(); }
      return;
    }

    if (game.state === 'dying') {
      game.timer -= dt;
      game.pac.dead = Math.min(1, 1 - game.timer / 1.85);
      if (game.timer <= 0) {
        game.lives--;
        syncHud();
        if (game.lives <= 0) {
          game.state = 'over';
          showOverlay();
        } else {
          respawn();
        }
      }
      return;
    }

    if (game.state === 'swipe') {
      game.timer-=dt;
      if (game.timer<=0) {
        camera.slide=null;
        game.state='ready';
        game.timer=2;
      }
      return;
    }

    if (game.state !== 'playing') return;

    if (shards) {
      shards.start ??= gameTime;
      if (gameTime-shards.start>=flightTime+shardBurstTime) shards=null;
    }
    if (wave && wave.start===null) {
      wave.start=gameTime;
      sfx.wave();
    }
    if (wave && gameTime-wave.start>config.feedback.waveSeconds+.18) wave=null;
    const chaos=run?.ending?.phase==='chaos';
    if (!chaos) {
      updateItem(dt);
      game.releaseTimer += dt;
      updateModes(dt);
    }
    // Sample each crossed tile even after repeated speed pickups.
    const steps=Math.max(1,Math.ceil(options.speed*dt));
    for (let n=0;n<steps;n++) {
      updatePac(dt/steps);
      if (run && !chaos) scrollRun(dt/steps);
      consumeNearby();
      if (game.state!=='playing') return;
      if (chaos) continue;
      // An overlapping ghost must not steal the upgrade cut-in or its first-catch beat.
      if (game.upgradeMessage!==null && options.frightenGhosts && !game.ateGhost) break;
      for (i = 0; i < game.ghosts.length; i++) updateGhost(game.ghosts[i], dt/steps);
      checkCollisions();
      if (game.hitStop || game.state!=='playing') break;
    }

  }

  // Spend real seconds on hit-stop first. Only simulated ticks advance the
  // animation clock, so the pause never becomes a burst of catch-up updates.
  let acc=0, last=null, gameTime=0;
  function frame(now) {
    const elapsed=last===null ? 0 : Math.max(0,(now-last)/1000);
    last=now;
    if (game.state==='intro') {
      // The intro uses real seconds, independent of simulation speed and hit-stop.
      acc=0;
      game.timer-=elapsed;
      if (game.timer<=0) {
        newGame(game.powerTier);
        game.state='playing';
        sfx.go();
      } else if (game.timer<=3 && !introCaption.textContent) {
        introCaption.textContent='먹을 수 있는 모든것을 먹으세요.';
      }
    } else if (game.state==='blackout') {
      acc=0;
      game.timer-=elapsed;
      if (game.timer<=0) startEpilogue();
      else if (game.timer<=config.ending.quoteSeconds) {
        if (!endingQuote.dataset.second) endingQuote.dataset.second='true';
      } else if (game.timer<=config.ending.quoteDelay+config.ending.quoteSeconds && endingQuote.hidden) {
        run.ending.phase='quote';
        endingQuote.hidden=false;
      }
    } else if (game.state==='levelclear' || game.state==='finalclear' || game.state==='maplog') {
      // The fanfare and animation use wall time even at developer speeds.
      acc=0;
      game.timer=Math.max(0,game.timer-elapsed);
      if (!game.timer) {
        if (game.state==='levelclear' && collectedUpgrade() &&
            (config.chapters[game.chapter][game.stage+1] || config.chapters[game.chapter+1]?.length)) {
          game.state='maplog';
          game.timer=currentMapLog().seconds;
        } else if (game.state!=='finalclear') advanceBoard();
        else if (finalActions.hidden) {
          finalActions.hidden=false;
          endingReset.focus?.({preventScroll:true});
        }
      }
    } else if (game.state==='paused') {
      acc=0;
    } else {
      hudTime+=elapsed;
      acc+=Math.min(elapsed,Math.max(0.25,game.hitStop));
      while (acc>0) {
        if (game.hitStop>0) {
          const frozen=Math.min(acc,game.hitStop);
          if (game.upgradeMessage!==null && !game.ateGhost) {
            const age=upgradeAge();
            const second=config.cutIn.captionDelay;
            if ((age<0 && age+frozen>=0) || (age<second && age+frozen>=second)) sfx.impact();
          }
          game.hitStop-=frozen;
          if (firstCatch?.previousLives!=null && game.hitStop<=firstCatch.tail) {
            firstCatch.previousLives=null;
            if (config.power.removeEatenGhosts) {
              rewardAt[2]=gameTime;
              sfx.reward(2);
            }
          }
          if (game.hitStop===0) {
            firstCatch=null;
            game.upgradeMessage=null;
            if (run?.ending?.phase==='freeze') lockEndingFrame();
          }
          acc-=frozen;
          continue;
        }
        // Stretch traversal during silence without changing the speed milestone.
        const phase=run?.ending?.phase;
        const realStep=phase==='silent' ? STEP*config.ending.emptySeconds*options.speed/
          (Math.max(1,config.ending.emptyMaps)*run.width) :
          phase==='chaos' || game.state==='epilogue' ? STEP : STEP/options.timeScale;
        if (acc<realStep) break;
        acc-=realStep;
        gameTime+=STEP;
        update(STEP);
        if (game.state==='levelclear' || game.state==='finalclear') { acc=0; break; }
        sampleEcho();
      }
    }
    if (scoreDirty) syncHud();
    const pauseDisabled=controls.inert || (game.state!=='playing' && game.state!=='paused');
    if (pauseBtn.disabled!==pauseDisabled) pauseBtn.disabled=pauseDisabled;
    const label=pauseLabel();
    if (pauseBtn.textContent!==label) pauseBtn.textContent=label;
    updatePalette();
    syncMusic();
    if (game.state==='finalclear') {
      if (finalActions.hidden || !finalBanner.dataset.settled) {
        const pen=finalBanner.getContext('2d');
        pen.clearRect(0,0,finalBanner.width,finalBanner.height);
        drawVictory(pen,0,0,finalBanner.width,finalBanner.height,true);
        if (!finalActions.hidden) finalBanner.dataset.settled='true';
      }
    } else if (game.state!=='blackout') {
      render(gameTime);
      presentSurface();
      if (game.state==='maplog') drawMapLog();
      else drawStageBanner();
      if (firstCatch && firstCatch.previousLives==null) drawLifeGain();
    }
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- render
  // The last three palettes follow the speed gained on the continuous maps.
  const hardPalettes=[
    {wall:'#180882',line:'#00edff',dot:'#ffdf00',ghost:'#ff006f',pixel:1},
    {wall:'#1000e6',line:'#00ffff',dot:'#ffff00',ghost:'#ff0033',pixel:2},
    {wall:'#0000ff',line:'#ff00ff',dot:'#ffff00',ghost:'#ff0000',pixel:3},
    {wall:'#0000ff',line:'#00ff00',dot:'#ffff00',ghost:'#ff0000',pixel:4}
  ];
  let poster=null, wallPhase=0, xWallColor='#171717';
  const filters=[[1,1],[1,1],[1,1],[1.15,1],[1.35,1.05],[1.65,1.1],
    [2,1.18],[1.25,1.15],[1.8,1.32],[2.1,1.5],[2.6,1.8]];
  function updatePalette() {
    const uiColor=String(game.uiColor);
    if (playScreen.dataset.uiColor!==uiColor) playScreen.dataset.uiColor=uiColor;
    const color=String(powered());
    if (playScreen.dataset.powered!==color) playScreen.dataset.powered=color;
    const tier=run?.ending?.phase==='silent' || game.state==='levelclear' || game.state==='maplog' ? 0 : game.activeTier;
    const index=tier<7 ? -1 : tier===7 ? 0 : options.speed>=80 ? 3 : options.speed>=55 ? 2 : 1;
    poster=hardPalettes[index];
    const grade=String(tier<7 ? tier : 7+index);
    if (playScreen.dataset.grade!==grade) {
      playScreen.dataset.grade=grade;
      const [saturation,contrast]=filters[grade];
      playScreen.style.filter=grade<3 ? 'none' : 'saturate('+saturation+') contrast('+contrast+')';
      // Compensate for contrast so that the frame is still visible at the ending.
      const gray=Math.round(127.5+(23-127.5)/contrast);
      xWallColor='rgb('+gray+','+gray+','+gray+')';
    }
  }

  let warpRow=-1, warpAt=-1;
  function drawPortal(x,y,d,row) {
    const t=reducedMotion?.matches ? 0 : gameTime;
    const pulse=row===warpRow ? Math.max(0,1-(gameTime-warpAt)/.38) : 0;
    const proximity=Math.max(0,1-Math.hypot(game.pac.x-x,game.pac.y-y)/(TILE*4));
    const energy=Math.max(proximity,pulse);
    ctx.save();
    if (poster) ctx.fillStyle=energy>.65 ? '#ffff00' : '#00ff00';
    else {
      const glow=ctx.createLinearGradient(x-d*8,y,x+d*8,y);
      glow.addColorStop(0,'#081b10');
      glow.addColorStop(.53+.14*Math.sin(t*5),'#488e0c');
      glow.addColorStop(1,energy>.65 ? '#f6ffba' : '#adff24');
      ctx.fillStyle=glow;
    }
    ctx.fillRect(x-8,y-8,TILE,TILE);
    ctx.strokeStyle=poster ? '#000' : '#d6ff64';
    ctx.shadowColor='#96ff00';
    ctx.shadowBlur=4+energy*11;
    ctx.lineWidth=1.6;
    ctx.beginPath();
    ctx.moveTo(x+d*7,y-8);
    ctx.lineTo(x+d*7,y+8);
    for (let i=0;i<2;i++) {
      const px=x+d*(i*5-6+Math.sin(t*7)*1.5);
      ctx.moveTo(px,y-4);
      ctx.lineTo(px+3*d,y);
      ctx.lineTo(px,y+4);
    }
    ctx.stroke();
    if (pulse && !reducedMotion?.matches) {
      ctx.globalAlpha=pulse;
      ctx.beginPath();
      ctx.arc(x,y,8+20*(1-pulse),0,Math.PI*2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function verticalPalette(top,bottom,colors) {
    const gradient=ctx.createLinearGradient(0,top,0,bottom);
    colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
    return gradient;
  }

  function wallPaint(edge) {
    const moving=game.stage>=4 && !run?.ending;
    if (poster) {
      if (!moving) return edge ? poster.line : poster.wall;
      const hue=edge ? (poster.line==='#ff00ff' ? 300 : poster.line==='#00ff00' ? 120 : 180) : 240;
      return 'hsl('+(hue+Math.sin(wallPhase+(edge ? 1 : 0))*32)+' 100% '+(!edge && game.activeTier===7 ? 27 : 50)+'%)';
    }
    if (!moving) {
      if (!powered()) return edge ? '#2a2ad8' : '#0a1033';
      return verticalPalette(0,H,edge ? ['#21efff','#3464ff','#604aff','#e765ff'] : ['#072a46','#111447','#271149']);
    }
    const gradient=ctx.createLinearGradient(0,0,0,H);
    for (let i=0;i<=6;i++) {
      const wave=Math.sin(wallPhase-i*Math.PI/3);
      const hue=235+wave*65;
      const light=powered() ? (edge ? 65+wave*8 : 16+wave*6) : (edge ? 40+13*wave : 10+5*wave);
      gradient.addColorStop(i/6,'hsl('+hue+' '+(powered() ? 95 : 0)+'% '+light+'%)');
    }
    return gradient;
  }

  function drawWalls(first=0,last=COLS) {
    if (!run || board.frame) drawXWalls(ctx,grid);
    ctx.fillStyle=wallPaint(false);
    for (let r=0;r<ROWS;r++) {
      for (let c=first;c<last;) {
        if (grid[r][c]!=='#' || isDoor(c,r)) { c++; continue; }
        const start=c;
        while (c<last && grid[r][c]==='#' && !isDoor(c,r)) c++;
        ctx.fillRect(start*TILE,r*TILE,(c-start)*TILE,TILE);
      }
    }
    drawWallEdges(first,last);
    if (!board.frame) {
      for (let r=hud.layout.length+1;r<ROWS-1;r++) {
        for (let c=first;c<last;c++) {
          if (grid[r][c]!=='T') continue;
          const x=c*TILE+8, y=r*TILE+8, d=run ?
            (c%run.width<run.width/2 ? -1 : 1) : (c===board.portalLeft ? -1 : 1);
          drawPortal(x,y,d,r);
        }
      }
    }
  }

  function drawWallEdges(first,last) {
    ctx.strokeStyle=wallPaint(true);
    ctx.lineWidth=Math.max(2,poster?.pixel ?? 2);
    ctx.lineCap='round';
    ctx.shadowColor='rgba(60,60,255,.75)';
    ctx.shadowBlur=poster ? 0 : 7;
    ctx.beginPath();
    function exposed(c,r) {
      return isDoor(c,r) || !isSolid(c,r);
    }
    for (let r=0;r<ROWS;r++) {
      for (let c=first;c<last;c++) {
        if (grid[r][c]!=='#' || isDoor(c,r)) continue;
        const x=c*TILE, y=r*TILE;
        if (exposed(c,r-1)) { ctx.moveTo(x,y); ctx.lineTo(x+TILE,y); }
        if (exposed(c,r+1)) { ctx.moveTo(x,y+TILE); ctx.lineTo(x+TILE,y+TILE); }
        if (exposed(c-1,r)) { ctx.moveTo(x,y); ctx.lineTo(x,y+TILE); }
        if (exposed(c+1,r)) { ctx.moveTo(x+TILE,y); ctx.lineTo(x+TILE,y+TILE); }
      }
    }
    if (game.activeTier>=7 && !run?.ending && !reducedMotion?.matches) {
      ctx.save();
      ctx.translate(-2,0);
      ctx.strokeStyle='rgba(255,0,78,.6)';
      ctx.stroke();
      ctx.restore();
    }
    ctx.stroke();
    ctx.shadowBlur=0;
  }

  // The permanent tier determines what eating the next pellet will do.
  function usesRings() {
    return !inner && game.powerTier<6;
  }

  function addCircle(x,y,r) {
    ctx.moveTo(x+r,y);
    ctx.arc(x,y,r,0,Math.PI*2);
  }

  function addRing(x,y,r,pulse) {
    addCircle(x,y,r);
    addCircle(x,y,r*.71);
    const core=r*(.415+.065*pulse);
    addCircle(x,y,core);
    addCircle(x,y,core-r*.16);
  }

  // Snapshot targets before activation can turn every dot into a power pellet.
  // Only rendering is delayed. Collection and the clear count stay immediate.
  let shards=null;
  const shardColors=['#ff26b7','#00fff2','#cfff00'];
  function prepareShards(item) {
    const hidden=new Set(), sites=[];
    for (const site of powerSites) {
      const c=Math.floor(site.col), r=Math.floor(site.row);
      if (grid[r][c]!=='o') hidden.add(r*COLS+c);
    }
    for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) {
      if (grid[r][c]==='o' || hidden.has(r*COLS+c)) sites.push({r,c});
    }
    const count=Math.min(12,sites.length);
    const targets=count ? Array.from({length:count},(_,i)=>sites[Math.floor(i*sites.length/count)]) : [{}];
    shards={x:item.col*TILE,y:item.row*TILE,hidden,targets,start:null};
  }

  const flightTime=.86, shardBurstTime=.32;
  function drawShards(t) {
    if (shards?.start==null) return;
    const {x,y,targets,start}=shards, age=t-start;
    const u=Math.min(1,age/flightTime), quiet=reducedMotion?.matches;
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    targets.forEach((target,i)=>{
      const {r,c}=target;
      const tx=r==null ? game.pac.x : (c+.5)*TILE;
      const ty=r==null ? game.pac.y : (r+.5)*TILE;
      // Blend toward the moving player from the point where the orb vanished.
      if (r==null || grid[r][c]!=='o') target.lost ??= u;
      const returning=target.lost!=null;
      if (u===1) {
        if (returning) return;
        const f=Math.min(1,(age-flightTime)/shardBurstTime);
        ctx.globalAlpha=(1-f)**2;
        ctx.fillStyle='#fdffae';
        ctx.beginPath();
        addCircle(tx,ty,6+5*Math.sin(Math.PI*f));
        ctx.fill();
        ctx.strokeStyle='#fffec2';
        ctx.lineWidth=3*(1-f);
        ctx.beginPath();
        addCircle(tx,ty,6+16*f);
        ctx.stroke();
        if (!quiet) for (let j=0;j<8;j++) {
          const a=j*Math.PI/4+i, d=9+23*f;
          ctx.fillStyle=shardColors[j%3];
          ctx.fillRect(tx+Math.cos(a)*d-2,ty+Math.sin(a)*d-2,4,4);
        }
        return;
      }
      for (let j=0;j<(quiet ? 1 : 3);j++) {
        const a=i*2.4+j*2.094;
        ctx.fillStyle=shardColors[(i+j)%3];
        for (let k=quiet ? 2 : 6;k>=0;k--) {
          const v=Math.max(0,u-k*.014);
          const home=returning ? Math.max(0,(v-target.lost)/(1-target.lost)) : 0;
          const dx=tx+(game.pac.x-tx)*home;
          const dy=ty+(game.pac.y-ty)*home;
          const spread=(quiet ? 48 : 230)*v*(1-v)**2;
          const px=x+(dx-x)*v*v+Math.cos(a+v*2)*spread;
          const py=y+(dy-y)*v*v+Math.sin(a+v*2)*spread;
          const size=5-k*.55;
          ctx.globalAlpha=(1-k/7)**2;
          ctx.fillRect(px-size/2,py-size/2,size,size);
        }
      }
    });
    ctx.restore();
  }

  function drawMaze(t) {
    var c,r;
    const first=run ? Math.max(0,Math.floor(run.camera/TILE)-1) : 0;
    const last=run ? Math.min(COLS,first+run.width+3) : COLS;
    drawWalls(first,last);

    // Ghost-house door.
    ctx.strokeStyle = poster ? '#ff00ff' : '#ff9ec4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const doorY=(DOOR_ROW+.5)*TILE;
    for (c=DOOR_COL_A;c<=DOOR_COL_B;c++) {
      if (grid[DOOR_ROW][c]!=='#') continue;
      ctx.moveTo(c*TILE+(c===DOOR_COL_A ? 1 : 0),doorY);
      ctx.lineTo((c+1)*TILE-(c===DOOR_COL_B ? 1 : 0),doorY);
    }
    ctx.stroke();

    // Desaturate the maze before drawing the gold pellets and glitch pickup.
    if (!powered()) {
      ctx.save();
      ctx.globalCompositeOperation='saturation';
      ctx.fillStyle='#000';
      ctx.fillRect(0,0,W,H);
      ctx.restore();
    }

    // Apply the glow once to all visible power pellets.
    const rings=usesRings();
    const pulse=reducedMotion?.matches ? 0 : Math.sin(t*3);
    const radius=rings ? 5.8 : 4.5+0.9*Math.sin(t*6);
    const waveAge=wave?.start==null ? -1 : (t-wave.start)/config.feedback.waveSeconds;
    const flight=shards?.start==null ? 0 : t-shards.start;
    ctx.beginPath();
    ctx.fillStyle=poster ? poster.dot : powered() ? verticalPalette(0,H,['#fff8cf','#ffd562','#ff9e75']) : '#e9e9e9';
    for (r=0;r<ROWS;r++) {
      for (c=first;c<last;c++) {
        const tile=grid[r][c];
        if (tile!=='.' && tile!=='o') continue;
        if (shards && flight<flightTime && shards.hidden.has(r*COLS+c)) continue;
        const px=(c+.5)*TILE, py=(r+.5)*TILE;
        const distance=wave?.tiles.get(r*COLS+c);
        const passed=distance===undefined ? 1 : waveAge-distance/wave.radius;
        if (tile==='.' || passed<0) ctx.fillRect(px-1.5,py-1.5,3,3);
        else {
          const size=radius*(1+(reducedMotion?.matches ? 0 : .55*Math.max(0,1-passed*3)));
          if (rings) addRing(px,py,Math.min(size,7.9),pulse);
          else addCircle(px,py,size);
        }
      }
    }
    ctx.fillStyle=rings ? verticalPalette(0,H,['#00fff2','#89ffcc','#cfff00']) :
      poster ? poster.dot : powered() ? verticalPalette(0,H,['#fff9a5','#ffd54a','#ff8460']) : '#ffd54a';
    ctx.shadowColor=rings ? 'rgba(0,255,224,.65)' : 'rgba(255,213,74,.9)';
    ctx.shadowBlur=rings ? 4 : poster ? 0 : 10;
    ctx.fill(rings ? 'evenodd' : 'nonzero');
    ctx.shadowBlur=0;
    if (wave && waveAge>0 && waveAge<1 && !reducedMotion?.matches) {
      ctx.save();
      ctx.lineWidth=3;
      ctx.strokeStyle='rgba(255,250,157,'+(.86*(1-waveAge))+')';
      ctx.shadowColor='#ffaf29';
      ctx.shadowBlur=10;
      ctx.beginPath();
      ctx.arc(wave.x,wave.y,waveAge*wave.radius,0,2*Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Collection is immediate. Only the visual trail follows the moving player.
  const PULL_TIME=.17;
  function drawPulls() {
    if (!game.pulls.length) return;
    ctx.save();
    ctx.lineCap='round';
    for (const p of game.pulls) {
      let dx=game.pac.x-p.x;
      const row=Math.floor(p.y/TILE);
      if (portalOpen(row) && Math.abs(dx)>board.portalSpan/2) dx-=Math.sign(dx)*board.portalSpan;
      const dy=game.pac.y-p.y;
      const t=p.age/p.duration, u=t*t;
      const x=wrapX(p.x+dx*u,row), y=p.y+dy*u;
      const surge=options.magnet && !inner && !reducedMotion?.matches ? Math.sin(t*Math.PI) : 0;
      const size=(p.power ? 5 : 2.4)*(1-.6*u+.6*surge);
      const ring=p.power && usesRings();
      ctx.strokeStyle=ring ? 'rgba(0,255,238,.55)' : 'rgba(255,207,91,.55)';
      ctx.lineWidth=size;
      ctx.beginPath();
      ctx.moveTo(x-dx*(.23+.21*surge)*t,y-dy*(.23+.21*surge)*t);
      ctx.lineTo(x,y);
      ctx.stroke();
      ctx.fillStyle=ring ? '#89ffcc' : p.power ? '#ffd54a' : '#fff3b6';
      ctx.beginPath();
      if (ring) addRing(x,y,size,0);
      else addCircle(x,y,size);
      ctx.fill(ring ? 'evenodd' : 'nonzero');
    }
    ctx.restore();
  }

  const echoes=[];
  const echoDuration=.23;
  function sampleEcho() {
    if (!game.activeTier || game.state!=='playing' || run?.ending?.phase==='silent') {
      echoes.length=0;
      return;
    }
    while (echoes.length && gameTime-echoes[0].t>echoDuration) echoes.shift();
    const {x,y,dir}=game.pac, last=echoes[echoes.length-1];
    if (last && (gameTime-last.t<.032 || (last.x===x && last.y===y))) return;
    echoes.push({x,y,t:gameTime,angle:Math.atan2(dir.y,dir.x)});
  }

  function drawPower(r) {
    const t=gameTime*(reducedMotion?.matches ? .35 : 1);
    const tau=2*Math.PI;
    ctx.save();
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    for (const p of echoes) {
      const f=1-(gameTime-p.t)/(reducedMotion?.matches ? .15 : echoDuration);
      const x=p.x-game.pac.x,y=p.y-game.pac.y;
      if (f<=0 || (!x && !y)) continue;
      const size=r*(.72+.28*f);
      const split=1.2+3*(1-f);
      for (const side of [-1,1]) {
        const px=x-side*Math.sin(p.angle)*split,py=y+side*Math.cos(p.angle)*split;
        ctx.fillStyle=ctx.strokeStyle=side<0 ? '#ff168f' : '#00eeff';
        ctx.beginPath();
        ctx.moveTo(px,py);
        ctx.arc(px,py,size,p.angle+.52,p.angle+tau-.52);
        ctx.closePath();
        ctx.globalAlpha=.24*f;
        ctx.fill();
        ctx.globalAlpha=.78*f;
        ctx.lineWidth=1.3;
        ctx.stroke();
      }
    }
    ctx.restore();
    if (game.activeTier>=4 && options.walls) {
        ctx.lineWidth=1.6;
        const size=(options.wallFootprint || options.wallRange*2-1)*TILE/2;
        ctx.strokeStyle='#ff9644';
        ctx.globalAlpha=.7+.2*Math.sin(t*7);
        for (const x of [-1,1]) for (const y of [-1,1]) {
          ctx.beginPath();
          ctx.moveTo(x*(size-6),y*size);
          ctx.lineTo(x*size,y*size);
          ctx.lineTo(x*size,y*(size-6));
          ctx.stroke();
        }
    }
    ctx.restore();
  }

  function drawGravity(r) {
    // Draw over the sprite so even the largest form swallows the rings.
    const reach=(options.footprint || options.pullRadius*2+1)*TILE/2;
    const t=gameTime*(reducedMotion?.matches ? .4 : 1);
    ctx.save();
    ctx.translate(game.pac.x,game.pac.y);
    ctx.strokeStyle='#fffde4';
    ctx.shadowColor='#70ffeb';
    ctx.shadowBlur=4;
    for (let i=0;i<3;i++) {
      const u=(t*1.12+i/3)%1;
      const radius=reach*(1-u*u);
      ctx.globalAlpha=Math.min(1,u*8)*(1-u*u)*.93;
      ctx.lineWidth=radius<r ? 1.9 : 1.2;
      ctx.beginPath();
      if (options.magnet) {
        ctx.moveTo(0,-radius);
        ctx.lineTo(radius,0);
        ctx.lineTo(0,radius);
        ctx.lineTo(-radius,0);
        ctx.closePath();
      } else ctx.arc(0,0,radius,0,2*Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  let shieldImpact=null;
  function drawShield(r) {
    const t=gameTime*(reducedMotion?.matches ? .3 : 1);
    const radius=r+5+Math.sin(t*5)*.9;
    ctx.save();
    ctx.strokeStyle='#73faff';
    ctx.shadowColor='#27cfff';
    ctx.shadowBlur=6;
    ctx.lineWidth=1.5;
    if (poster) ctx.fillStyle='#00ffff38';
    else {
      const glass=ctx.createRadialGradient(0,0,r*.6,0,0,radius);
      glass.addColorStop(0,'#5eefff00');
      glass.addColorStop(.8,'#39dfff32');
      glass.addColorStop(1,'#b2ffffaa');
      ctx.fillStyle=glass;
    }
    ctx.beginPath();
    ctx.arc(0,0,radius,0,2*Math.PI);
    ctx.fill();
    ctx.stroke();
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3-t*1.8;
      ctx.strokeStyle=i%2 ? '#deffff' : '#27bfff';
      ctx.lineWidth=2.2;
      ctx.beginPath();
      ctx.arc(0,0,radius+1.5,a,a+.64);
      ctx.stroke();
      ctx.fillStyle='#ffffff';
      const b=t*3+i*Math.PI/3;
      ctx.fillRect(Math.cos(b)*radius-1,Math.sin(b)*radius-1,2,2);
    }
    ctx.restore();
  }

  function drawShieldImpact() {
    if (!shieldImpact) return;
    const {x,y,t,angle,radius}=shieldImpact;
    const age=gameTime-t;
    if (age>.64) { shieldImpact=null; return; }
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.strokeStyle='#daffff';
    ctx.shadowColor='#12ddff';
    ctx.shadowBlur=5;
    ctx.lineWidth=1.6;
    if (age<.14) {
      ctx.globalAlpha=1-age/.64;
      ctx.beginPath();
      ctx.arc(0,0,radius,0,Math.PI*2);
      ctx.stroke();
      // Jagged fractures spread from the contact point across the glass.
      const progress=Math.min(1,age/.11);
      for (let i=-2;i<=2;i++) {
        ctx.beginPath();
        ctx.moveTo(radius,0);
        for (let j=1;j<=5;j++) {
          const u=j/5*progress;
          ctx.lineTo(radius*(1-u*(1+Math.cos(i*.98))),
            radius*u*Math.sin(i*.98)+(j%2 && j<5 ? 2 : 0));
        }
        ctx.stroke();
      }
    } else {
      const u=(age-.14)/.5;
      ctx.globalAlpha=(1-u)**1.5;
      ctx.shadowBlur=0;
      const quiet=reducedMotion?.matches;
      for (let i=0;i<(quiet ? 10 : 32);i++) {
        const a=i*2.4, d=radius+(1-(1-u)**3)*(16+i*17%40)*(quiet ? .45 : 1);
        ctx.save();
        ctx.translate(Math.cos(a)*d,Math.sin(a)*d+18*u*u);
        ctx.rotate(a+u*(i%2 ? 6 : -5));
        ctx.fillStyle=['#ecffff','#4aeeff','#298bff'][i%3];
        ctx.beginPath();
        ctx.moveTo(-3-i%4,-1);
        ctx.lineTo(3,0);
        ctx.lineTo(0,1+i%3);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function pacGold(r,dx=1,dy=0,pen=ctx) {
    const gold=pen.createRadialGradient(r*(-.28*dx+.36*dy),r*(-.36*dx-.28*dy),0,0,0,r);
    gold.addColorStop(0,'#fffbd1');
    gold.addColorStop(.55,'#ffe445');
    gold.addColorStop(1,'#ff9c1d');
    return gold;
  }

  function drawPac() {
    var pac = game.pac;
    var r = TILE * (options.footprint ? options.footprint/2 : pacRadius*options.pacScale);
    ctx.save();
    ctx.translate(pac.x, pac.y);

    if (game.state === 'dying') {
      // Death: the wedge opens until Pac-Man vanishes.
      var open = pac.dead * Math.PI;
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = powered() ? '#ffd54a' : '#dadada';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * (1 - pac.dead * 0.25), open, Math.PI * 2 - open);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    const showEffects=upgradeAge()===null && run?.ending?.phase!=='silent';
    const snap=showEffects && options.magnet && !inner ? Math.max(0,1-(gameTime-pullImpact)/.115) : 0;
    r*=1+.18*snap;
    if (showEffects && game.activeTier) drawPower(r);
    if (showEffects && game.shield) drawShield(r);

    var ang = pac.dir === LEFT ? Math.PI
            : pac.dir === UP ? -Math.PI / 2
            : pac.dir === DOWN ? Math.PI / 2 : 0;
    ctx.rotate(ang);

    var mouth = ((game.state==='playing' || game.state==='epilogue') && pac.dir !== NONE && (options.mode !== 'hold' || held.length))
      ? Math.abs(Math.sin(pac.mouth)) * 0.32 : restingMouth;

    ctx.fillStyle=snap>.65 ? '#fffad4' : poster ? '#ffff00' : powered() ? pacGold(r) : '#dadada';
    ctx.shadowColor = powered() ? 'rgba(255,213,74,.55)' : 'rgba(220,220,220,.55)';
    ctx.shadowBlur = poster ? 0 : 12;
    fillPlayerShape(ctx,r,mouth);
    ctx.restore();
    if (showEffects && game.activeTier>=4) drawGravity(r);
    if (showEffects) drawShieldImpact();
  }

  function fillPlayerShape(pen,r,mouth) {
    pen.beginPath();
    pen.moveTo(0,0);
    pen.arc(0,0,r,mouth*Math.PI,(2-mouth)*Math.PI);
    pen.closePath();
    pen.fill();
  }

  // Interpolate in log space so the first few seconds barely move. The camera
  // eases to a stop at the exact native tile size, without swapping scenes.
  function bodyScale(u,size) {
    if (u>=1) return 1;
    const initial=2*pacRadius/size;
    const stops=[initial,initial*1.5,initial*4,initial*14,1];
    const i=Math.min(3,Math.floor(u*4)), t=u*4-i;
    const a=Math.log(stops[i]), b=Math.log(stops[i+1]);
    const left=i ? (b-Math.log(stops[i-1]))/2 : 0;
    const right=i<3 ? (Math.log(stops[i+2])-a)/2 : 0;
    return Math.exp(a+(b-a)*t*t*(3-2*t)+t*(1-t)*(left*(1-t)-right*t));
  }

  // Only the gapless version is safe to minify without moiré.
  function makeBodyLayer(dir,round) {
    const {cx,cy,half,size}=inner;
    const layer=document.createElement('canvas');
    layer.width=layer.height=size*TILE;
    const pen=layer.getContext('2d'), radius=layer.width/2, r=TILE*.41;
    pen.save();
    pen.translate(radius,radius);
    pen.fillStyle=pacGold(radius,dir.x,dir.y,pen);
    pen.beginPath();
    for (let y=-half;y<=half;y++) for (let x=-half;x<=half;x++) {
      if (grid[cy+y][cx+x]!=='o') continue;
      if (round) {
        pen.moveTo(x*TILE+r,y*TILE);
        pen.arc(x*TILE,y*TILE,r,0,Math.PI*2);
      } else {
        pen.rect(x*TILE-TILE/2,y*TILE-TILE/2,TILE,TILE);
      }
    }
    pen.fill();
    pen.restore();
    return pen;
  }

  function drawBody(t) {
    if (inner.finished!=null) return;
    const {size,originX,originY,elapsed}=inner;
    const {zoomSeconds}=config.ending;
    const u=Math.min(1,elapsed/zoomSeconds);
    const radius=size*TILE/2, scale=bodyScale(u,size);
    const pan=u*u*(3-2*u);
    ctx.save();
    ctx.translate(originX+(W/2-originX)*pan,originY+(H/2-originY)*pan);
    ctx.scale(scale,scale);
    ctx.translate(-W/2,-H/2);
    // Reveal the gaps only once the camera has stopped on the pixel grid.
    if (u===1) ctx.drawImage(inner.dots.canvas,W/2-radius,H/2-radius);
    if (inner.tiles) {
      const fade=Math.max(0,Math.min(1,(elapsed-zoomSeconds)/.6));
      ctx.imageSmoothingQuality='high';
      ctx.globalAlpha=1-fade*fade*(3-2*fade);
      ctx.drawImage(inner.tiles.canvas,W/2-radius,H/2-radius);
      ctx.globalAlpha=1;
      if (fade===1) inner.tiles=null;
    }
    drawPulls();
    // Keep the ripple and pull trails in the same coordinates as the live grid.
    const pulse=reducedMotion?.matches ? .45 : (t*.95)%1;
    if (!pelletsLeft) { ctx.restore(); return; }
    ctx.strokeStyle='rgba(255,226,125,'+(.32*Math.sin(Math.PI*pulse))+')';
    ctx.lineWidth=1.5;
    ctx.beginPath();
    ctx.arc(game.pac.x,game.pac.y,TILE*(.25+Math.min(options.pullRadius,8)*.675*(1-pulse)),0,Math.PI*2);
    ctx.stroke();
    ctx.restore();
  }

  function drawGhost(g, t) {
    var r = TILE * 0.6;
    var x = g.x, y = g.y;
    var flashing = g.frightened && game.powerTimer>0 && game.powerTimer < 2 && Math.floor(t * 8) % 2 === 0;
    var eyesOnly = (g.state === 'eaten');
    var i, k;
    if (game.activeTier>=3 && !eyesOnly) {
      ctx.save();
      const clock=t*(reducedMotion?.matches ? .45 : 1);
      for (let j=0;j<8;j++) {
        const u=(clock*1.25+j*.618+g.slot*.19)%1;
        const px=x+Math.sin(j*7.3+g.slot+u*.9)*(r+3);
        const py=y-r-9+u*u*34;
        ctx.globalAlpha=Math.min(1,u*7)*(1-u*u);
        ctx.fillStyle=j%2 ? '#94fcff' : '#569dff';
        ctx.fillRect(px-1,py,2,2+u*4);
      }
      ctx.restore();
    }

    if (!eyesOnly) {
      const body=g.frightened ? '#2438d8' : g.profile.colour;
      ctx.fillStyle=flashing ? '#ffffff' : poster ? poster.ghost : powered() ?
        verticalPalette(y-r,y+r,[g.frightened ? '#26bbff' : '#fff7ef',body,body,'#452394']) : body;
      ctx.beginPath();
      ctx.arc(x, y - r * 0.12, r, Math.PI, 0);
      // Wavy skirt.
      var base = y + r * 0.85, legs = 4, span = (r * 2) / legs;
      ctx.lineTo(x + r, base);
      for (i = 0; i < legs; i++) {
        var x0 = x + r - i * span;
        var dip = (i % 2 === 0) ? r * 0.26 : 0;
        ctx.quadraticCurveTo(x0 - span / 2, base - dip - r * 0.18, x0 - span, base - dip);
      }
      ctx.lineTo(x - r, y - r * 0.12);
      ctx.closePath();
      ctx.fill();
    }

    if (g.frightened && !eyesOnly) {
      // Frightened face: dot eyes and a zig-zag mouth.
      ctx.fillStyle = flashing ? '#d81919' : '#ffffff';
      ctx.fillRect(x - r * 0.42, y - r * 0.28, 3, 3);
      ctx.fillRect(x + r * 0.24, y - r * 0.28, 3, 3);
      ctx.strokeStyle = flashing ? '#d81919' : '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (k = 0; k <= 4; k++) {
        var zx = x - r * 0.55 + (k * r * 1.1) / 4;
        var zy = y + r * 0.3 + ((k % 2) ? -3 : 0);
        if (k === 0) { ctx.moveTo(zx, zy); } else { ctx.lineTo(zx, zy); }
      }
      ctx.stroke();
      return;
    }

    // Eyes track the direction of travel.
    var dx = g.dir.x * r * 0.22, dy = g.dir.y * r * 0.22;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.34, y - r * 0.18, r * 0.3, r * 0.36, 0, 0, Math.PI * 2);
    ctx.ellipse(x + r * 0.34, y - r * 0.18, r * 0.3, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a4a';
    ctx.beginPath();
    ctx.arc(x - r * 0.34 + dx, y - r * 0.18 + dy, r * 0.16, 0, Math.PI * 2);
    ctx.arc(x + r * 0.34 + dx, y - r * 0.18 + dy, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawUpgrade(t,item=game.item) {
    if (!item) return;
    const x=item.col*TILE, y=item.row*TILE;
    const frame=Math.floor(t*9);
    ctx.save();
    ctx.translate(x,y+Math.sin(t*3)*1.5);
    // Offset colour channels and broken scan lines, without full-screen flashes.
    ctx.shadowBlur=8;
    const layers=item.red ? [['#660008',-3],['#ff0932',3],['#ff0000',0]] :
      [['#ff00bf',-3],['#00fff2',3],['#cfff00',0]];
    for (const [colour,shift] of layers) {
      ctx.shadowColor=ctx.fillStyle=colour;
      for (let i=-4;i<=4;i++) {
        const width=9-2*Math.abs(i);
        const jitter=(frame+i*3)%7===0 ? 3 : 0;
        ctx.fillRect(shift-width+jitter,2*i-1,width*2,2);
      }
    }
    ctx.shadowBlur=0;
    ctx.fillStyle='#180329';
    ctx.fillRect(-5,-1,10,2);
    ctx.fillRect(-1,-5,2,10);
    ctx.fillStyle=item.red ? '#ff6464' : '#ff19e4';
    ctx.fillRect(-12,4,7,1);
    ctx.fillStyle=item.red ? '#af0000' : '#00fff2';
    ctx.fillRect(4,-6,9,1);
    ctx.restore();
  }

  function centreText(text, y, size, colour) {
    ctx.font = '700 ' + size + 'px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = powered() ? colour : '#ddd';
    ctx.fillText(text, W / 2, y);
  }

  // The final red pickup brings back the original full-color title.
  function plainCutIn() {
    return run?.ending?.phase!=='freeze' && (game.ateGhost || !!run);
  }

  function quietPickup() {
    return game.hitStop>0 && plainCutIn() && upgradeAge()!==null;
  }

  // Negative while waiting for the title, zero at impact, null outside a pickup.
  function upgradeAge() {
    if (game.hitStop<=0) return null;
    if (game.upgradeMessage!==null) return config.cutIn.hold-game.hitStop;
    if (run && run.ending?.phase!=='freeze') return run.cutSeconds-game.hitStop;
    return null;
  }

  function drawUpgradeMessage(age) {
    const width=board.width*TILE;
    const height=board.frame ? config.maps[options.map].layout.length*TILE : H-5*TILE;
    const middle=board.frame ? (board.mazeTop*TILE+height/2) : 4*TILE+height/2;
    const titleHeight=height*.41;
    if (run?.ending?.phase==='freeze') {
      ctx.save();
      ctx.fillStyle='rgba(0,0,0,.72)';
      ctx.fillRect(0,0,W,H);
      ctx.restore();
      return drawUpgradeLine(config.ending.message,width,middle,titleHeight);
    }
    if (game.upgradeMessage===null) {
      if (!run.emphasis) return drawUpgradeLine(config.glitch.message,width,middle,titleHeight);
      const columns=run.emphasis==='EAT' ? 10 : 8;
      const line=Array(columns).fill(run.emphasis).join(' ');
      const rows=20, pitch=height/rows, top=middle-height/2;
      ctx.save();
      ctx.fillStyle='rgba(0,0,0,.55)';
      ctx.fillRect((W-width)/2,top,width,height);
      for (let row=0;row<rows;row++) {
        drawUpgradeLine(line,width,top+(row+.5)*pitch,pitch*.9);
      }
      ctx.restore();
      return;
    }
    drawUpgradeLine(config.cutIn.title,width,middle,titleHeight);
    if (age<config.cutIn.captionDelay) return;
    const caption=game.upgradeMessage;
    const lineHeight=height*Math.min(.17,2.3/caption.length);
    drawUpgradeLine(caption,width,middle+(titleHeight+lineHeight)/2+6,lineHeight,true);
  }

  function drawUpgradeLine(message,width,middle,height,caption=false) {
    if (!message) return;
    ctx.save();
    ctx.translate(W/2,middle);
    ctx.font='1000 100px "Arial Black", "Malgun Gothic", sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='alphabetic';
    const m=ctx.measureText(message);
    const inkWidth=m.actualBoundingBoxLeft+m.actualBoundingBoxRight || m.width;
    const inkHeight=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent || 100;
    const x=((m.actualBoundingBoxLeft || 0)-(m.actualBoundingBoxRight || 0))/2;
    const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
    ctx.lineJoin='round';
    if (plainCutIn()) {
      ctx.scale(width/(inkWidth+5),height/(inkHeight+5));
      ctx.strokeStyle='#000';
      ctx.lineWidth=5;
      ctx.strokeText(message,x,y);
      ctx.fillStyle='#fff';
      ctx.fillText(message,x,y);
      ctx.restore();
      return;
    }
    // Include the outline and extrusion in the fitted bounds for any caption.
    ctx.scale(width/(inkWidth+12),height/(inkHeight+18));
    ctx.lineWidth=12;
    ctx.strokeStyle='#120627';
    ctx.strokeText(message,x,y+3);
    ctx.strokeText(message,x,y-3);
    ctx.lineWidth=6;
    ctx.strokeStyle='#ff137b';
    ctx.strokeText(message,x,y+3);
    ctx.strokeStyle='#390051';
    ctx.strokeText(message,x,y-3);
    ctx.fillStyle=verticalPalette(-inkHeight/2-3,inkHeight/2-3,
      caption ? ['#fff','#fff','#86ffff'] : ['#fffde4','#fff300','#ffb000','#ff4918']);
    ctx.fillText(message,x,y-3);
    ctx.restore();
  }

  function currentMapLog() {
    if (stage.mapLog?.requiresGhostRemoval && !game.removedGhostThisLevel) return config.mapLog;
    return stage.mapLog ?? config.mapLog;
  }

  function drawMapLog() {
    const {lines,seconds}=currentMapLog();
    const count=Math.min(lines.length,1+Math.floor((1-game.timer/seconds)*(lines.length+1)));
    const x=surface.field.left*TILE+12, y=surface.field.top*TILE+12;
    output.save();
    output.fillStyle='rgba(0,0,0,.5)';
    output.fillRect(0,0,display.width,display.height);
    output.font='bold 16px Consolas, "Malgun Gothic", monospace';
    output.textAlign='left';
    output.textBaseline='top';
    output.fillStyle='#baffbc';
    output.shadowColor='#000';
    output.shadowBlur=3;
    for (let i=0;i<count;i++) output.fillText(lines[i],x,y+22*i);
    output.restore();
  }

  function drawStageBanner() {
    const clear=game.state==='levelclear';
    if (!overlay.hidden || (!clear && game.state!=='ready')) return;

    const field=surface.field;
    const top=field.top*TILE, width=field.width*TILE;
    if (clear && !firstStage()) {
      output.save();
      if (!game.uiColor) output.filter='grayscale(1)';
      drawVictory(output,field.left*TILE,top,width,field.height*TILE,false);
      output.restore();
      return;
    }
    const label=clear ? 'LEVEL '+game.level+' CLEAR' : 'READY!';
    // Leave the first playable row clear, even on the tallest maze.
    const firstLane=board.mazeTop+1-(board.frame ? field.top : hud.layout.length+1);
    const height=Math.min(3.75,firstLane)*TILE;
    const color=powered() ? rewardColors[clear ? 1 : 0] : '#dadada';
    const pen=output;
    pen.save();
    pen.beginPath();
    pen.rect(field.left*TILE,top,width,height);
    pen.clip();
    pen.globalAlpha=Math.min(1,game.timer/.14);
    pen.font='900 22px monospace';
    pen.letterSpacing='3px';
    pen.textAlign='center';
    pen.textBaseline='alphabetic';
    pen.fillStyle=color;
    pen.shadowColor=color;
    pen.shadowBlur=3;
    const m=pen.measureText(label);
    const y=top+Math.round((height+m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
    pen.fillText(label,display.width/2,y);
    pen.restore();
  }

  const prizeColors=['#ff4a86','#ffdd32','#41f8fc','#ff933e','#fffbea','#ad89ff'];
  function prizeStar(p,x,y,r,angle) {
    p.save();
    p.translate(x,y);
    p.rotate(angle);
    p.beginPath();
    for (let i=0;i<10;i++) {
      const a=i*Math.PI/5-Math.PI/2, d=i%2 ? r*.49 : r;
      p.lineTo(d*Math.cos(a),d*Math.sin(a));
    }
    p.closePath();
    p.lineJoin='round';
    p.strokeStyle='#571345';
    p.lineWidth=r*.22;
    p.stroke();
    p.fillStyle='#ffbc16';
    p.fill();
    p.scale(.77,.77);
    p.fillStyle='#fff99a';
    p.fill();
    p.restore();
  }

  function drawLifeGain() {
    const p=output, still=reducedMotion?.matches;
    const age=firstCatch.tail-game.hitStop;
    const u=still ? 0 : Math.max(0,Math.min(1,(age-1.25)/.58));
    const fly=u*u*(3-2*u);
    const target=(surface.buttons[2].col+4.5)*TILE;
    const scale=still ? 1 : (1-Math.cos(Math.min(age*8,Math.PI/2))*Math.exp(-age*6))*
      (1+.16*Math.sin(age*15)*Math.exp(-age*3))*(1-.84*fly);
    p.save();
    p.translate(display.width/2+(target-display.width/2)*fly,
      (surface.field.top+6)*TILE*(1-fly)+(surface.headerRow+1.5)*TILE*fly);
    p.scale(scale,scale);
    for (let i=0;i<10;i++) {
      const a=i*Math.PI/5, d=1+(still ? 0 : .09*Math.sin(age*9+i));
      prizeStar(p,112*d*Math.cos(a),59*d*Math.sin(a),i%2 ? 6 : 10,a);
    }
    p.fillStyle='#ffdf37';
    p.shadowColor='#ffb128';
    p.shadowBlur=10;
    p.translate(-48,0);
    fillPlayerShape(p,30,.19);
    p.shadowBlur=0;
    p.font='900 56px "Arial Black",sans-serif';
    p.textBaseline='middle';
    p.textAlign='left';
    p.fillStyle='#fffbc7';
    p.fillText('+'+(game.lives-firstCatch.before),43,3);
    p.restore();
  }

  // One design space for the field and the final, otherwise empty, screen.
  function drawVictory(p,x,y,w,h,final) {
    const still=reducedMotion?.matches, age=config.feedback.clearSeconds-game.timer;
    const t=still ? 2.1 : age, beat=Math.PI*2*t/.36;
    const zoom=Math.min(w/600,h/440);
    const impact=still ? 0 : Math.max(0,1-Math.abs(t-.48)/.08);
    p.save();
    p.beginPath();
    p.rect(x,y,w,h);
    p.clip();
    if (!final) {
      p.fillStyle='rgba(10,3,29,.76)';
      p.fillRect(x,y,w,h);
    }
    p.translate(x+w/2,y+h/2+impact*6*zoom);
    p.scale(zoom,zoom);
    p.lineJoin='round';
    if (age>.4) {
      const rays=p.createRadialGradient(0,0,25,0,0,235);
      rays.addColorStop(0,'rgba(255,161,51,.55)');
      rays.addColorStop(1,'rgba(255,70,151,0)');
      p.fillStyle=rays;
      for (let i=0;i<20;i++) {
        const a=i*Math.PI/10+t*.21;
        p.beginPath();
        p.moveTo(0,0);
        p.lineTo(240*Math.cos(a),240*Math.sin(a));
        p.lineTo(240*Math.cos(a+.14),240*Math.sin(a+.14));
        p.fill();
      }
      // Deterministic trajectories keep the confetti still on a frozen frame.
      for (let i=0;i<86;i++) {
        const u=t-.4-(i%4)*.12;
        if (u<=0) continue;
        const side=i%2 ? -1 : 1;
        const px=side*(244-u*(45+i*79%326));
        const py=34-u*(335+i*67%307)+u*u*305;
        if (Math.abs(px)>292 || Math.abs(py)>215) continue;
        p.save();
        p.translate(px,py);
        p.rotate(i+u*side*5);
        p.fillStyle=prizeColors[i%prizeColors.length];
        p.fillRect(-4,-5,2+6*Math.abs(Math.cos(i+u*7)),12);
        p.restore();
      }
      for (let i=-2;i<=2;i++) {
        const rise=Math.min(1,(t-.4)*5);
        prizeStar(p,i*70,(-133+11*i*i)*rise+4*Math.sin(beat+i),
          (33-8*Math.abs(i))*rise,.2*i+.1*Math.sin(beat));
      }
    }
    p.font='1000 114px "Arial Black","Malgun Gothic",sans-serif';
    p.textBaseline='middle';
    p.textAlign='center';
    const word='CLEAR!';
    // Keep the title on the real clear clock even when the backdrop is frozen.
    const progress=Math.max(0,Math.min(1,(age-.04)/.84));
    const pop=progress<.5 ? 4*progress**3 : 1-4*(1-progress)**3;
    p.save();
    p.scale(pop,pop);
    for (let i=0;i<word.length;i++) {
      p.save();
      p.translate([-196,-111,-31,57,150,222][i],0);
      p.scale((i===5 ? 41 : i===1 ? 71 : 85)/p.measureText(word[i]).width,1);
      const face=p.createLinearGradient(0,-50,0,45);
      face.addColorStop(0,'#fffde0');
      face.addColorStop(.36,'#fff357');
      face.addColorStop(.56,'#ffcc12');
      face.addColorStop(1,'#ff7915');
      for (const [color,width,dy] of [['#230e41',23,10],['#230e41',23,0],
          ['#fe3170',15,8],['#fffce3',15,0],['#8b263d',6,0]]) {
        p.strokeStyle=color;
        p.lineWidth=width;
        p.strokeText(word[i],0,dy);
      }
      p.fillStyle=face;
      p.fillText(word[i],0,0);
      const shine=Math.max(0,1-Math.abs(t-.75-i*.064)*10);
      if (shine) {
        p.fillStyle='rgba(255,255,255,'+shine*.88+')';
        p.fillText(word[i],0,0);
      }
      p.restore();
    }
    p.restore();
    if (age>1.2 && !final) {
      const u=still ? 1 : Math.min(1,(age-1.2)*6);
      p.translate(0,100);
      p.scale(u,u);
      p.font='900 30px monospace';
      p.letterSpacing='3px';
      const label='LEVEL '+game.level;
      p.strokeStyle='#270c47';
      p.lineWidth=9;
      p.strokeText(label,0,0);
      p.fillStyle='#fffde1';
      p.fillText(label,0,0);
      for (const side of [-1,1]) prizeStar(p,side*126,0,15,side*.3);
    }
    p.restore();
  }

  function render(t) {
    ctx.fillStyle='#000';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    if (game.state==='epilogue') {
      if (inner) return drawBody(t);
      drawPac();
      drawUpgrade(t);
      return;
    }
    let offset=0;
    ctx.save();
    if (camera.slide) {
      const split=(hud.layout.length+1)*TILE;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0,0,W,split);
      ctx.rect(0,H-TILE,W,TILE);
      ctx.clip();
      drawWalls();
      drawHudTiles();
      ctx.restore();
      ctx.beginPath();
      ctx.rect(0,split,W,H-split-TILE);
      ctx.clip();
      const {previous,duration}=camera.slide;
      const u=1-game.timer/duration;
      const travel=Math.round(canvas.width*u*u*(3-2*u));
      ctx.drawImage(previous,-travel,0);
      offset=canvas.width-travel;
    }
    ctx.translate(offset,0);
    ctx.beginPath();
    ctx.rect(0,0,W,H);
    ctx.clip();
    drawBoard(t);
    ctx.restore();
  }

  function drawBoard(t) {
    var i;
    const remaining = game.state==='playing' || game.state==='paused' ? game.powerTimer : 0;
    if (frightBar.value!==remaining) {
      frightBar.value=remaining;
      const phase=remaining<2 ? 'ending' : 'active';
      if (frightBar.dataset.phase!==phase) frightBar.dataset.phase=phase;
    }
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    const fixedFrame=options.breakPortals && !board.frame;
    ctx.save();
    const shake=quietPickup() || run?.ending?.phase==='silent' ? 0 : shakeAt(t);
    if (shake && !reducedMotion?.matches && t-compression<.1) {
      const amount=.025*Math.sin((t-compression)*Math.PI*10);
      ctx.transform(1+amount,0,0,1-amount,-W*amount/2,H*amount/2);
    }
    if (shake>0) {
      const x=Math.round(shake*Math.sin(t*148+1));
      const y=Math.round(shake*Math.cos(t*117));
      ctx.translate(x,y);
    }
    if (fixedFrame) {
      const top=(hud.layout.length+1)*TILE;
      ctx.beginPath();
      ctx.rect(0,top,W,H-top-TILE);
      ctx.clip();
      if (run) ctx.translate(-Math.round(run.camera),0);
    }
    drawMaze(t);
    if (!fixedFrame) drawHudTiles();
    if (run?.snap) {
      const previous=run.previous.actors;
      ctx.save();
      ctx.translate((run.previous.index-run.index)*W,0);
      drawUpgrade(t,previous.item);
      for (const ghost of previous.ghosts) drawGhost(ghost,t);
      ctx.restore();
    }
    drawUpgrade(t);
    drawShards(t);

    if (!powered()) ctx.filter='grayscale(1)';
    if (game.state !== 'levelclear' && game.state !== 'maplog') {
      for (i = 0; i < game.ghosts.length; i++) drawGhost(game.ghosts[i], t);
    }
    if (upgradeAge()===null) drawPulls();
    if (game.state !== 'over') drawPac();
    drawDebris(t);
    ctx.restore();
    if (firstCatch) {
      const u=1-Math.max(0,game.hitStop-firstCatch.tail)/config.feedback.firstCatchDim;
      ctx.fillStyle='rgba(0,0,0,'+(.82*u*u*(3-2*u))+')';
      ctx.fillRect(0,0,W,H);
    } else if (game.state==='playing' && !game.hitStop && !run && !reducedMotion?.matches) {
      if (t-powerFlash<.08) {
        ctx.fillStyle='rgba(255,248,185,'+(.19*(1-(t-powerFlash)/.08))+')';
        ctx.fillRect(0,0,W,H);
      } else if (game.powerTimer>0 && game.powerTimer<.8) {
        ctx.save();
        ctx.globalCompositeOperation='saturation';
        ctx.globalAlpha=.65*Math.sin(game.powerTimer*2*Math.PI/.8)**2;
        ctx.fillStyle='#000';
        ctx.fillRect(0,0,W,H);
        ctx.restore();
      }
    }
    if (fixedFrame) drawHudTiles();

    for (i = 0; i < game.pops.length; i++) {
      var pop = game.pops[i];
      ctx.globalAlpha = Math.max(0, pop.life);
      centreText(pop.text, pop.y, 13, pop.colour);
      ctx.globalAlpha = 1;
    }

    const age=upgradeAge();
    if (run?.ending?.phase==='freeze' || (age!==null && age>=0)) drawUpgradeMessage(age);

    if (game.state === 'paused') {
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.fillRect(0, 0, W, H);
      centreText('PAUSED', H / 2, 22, '#ffd54a');
      centreText('RESUME / P', H / 2 + 26, 12, '#9a9ac0');
    }
  }

  // ---------------------------------------------------------------- audio
  // Tiny synthesised bleeps via WebAudio, so the repo ships no sound assets.
  const dbGain=db=>10**(db/20);
  const dotGain=dbGain(5), ghostGain=dbGain(3);
  var sfx = (function () {
    let master;
    var actx = null, muted = false;
    let bus=null, silent=false, magnetAt=-10, chain=0;

    function ac() {
      if (actx) return actx;
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        actx = new Ctor();
        bus=actx.createGain();
        bus.gain.value=silent ? 0 : 1;
        // Linear below 0.75, then smoothly limit the combined signal to 0.90.
        master=actx.createWaveShaper();
        master.curve=Float32Array.from({length:4097},(_,i)=>{
          const x=i/2048-1;
          return Math.abs(x)<=.75 ? x : Math.sign(x)*(.75+.15*Math.tanh((Math.abs(x)-.75)/.15));
        });
        bus.connect(master);
        master.connect(actx.destination);
      } catch (e) { actx = null; }
      return actx;
    }

    function tone(freq, dur, type, gain, slideTo, delay=0) {
      if (muted || silent) return;
      var a = ac();
      if (!a) return;
      if (a.state === 'suspended') a.resume();
      var osc = a.createOscillator();
      var amp = a.createGain();
      osc.type = type || 'square';
      const start=a.currentTime+delay;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
      amp.gain.setValueAtTime(gain || 0.05, start);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(amp);
      amp.connect(bus);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }

    let fanfare=null, victorySource=null;
    var wakaUp = false;
    const lastCue=Object.create(null);
    function ready(id,interval) {
      if (muted || silent || gameTime-lastCue[id]<interval) return false;
      lastCue[id]=gameTime;
      return true;
    }
    function chime(notes,step) {
      notes.forEach((hz,i)=>tone(hz,.28,'triangle',.105,hz*1.01,i*step));
    }
    // Three short, peak-limited noise bursts: tearing, grinding and electrical arcing.
    let shatters, lastShatter=-1;
    function makeShatter(audio,kind) {
      const rate=24000, length=Math.round(rate*[.16,.21,.13][kind]);
      const hold=[2,8,1][kind];
      const buffer=audio.createBuffer(1,length,rate), samples=buffer.getChannelData(0);
      let noise=0, low=0, phase=0, gate=1;
      for (let i=0;i<length;i++) {
        const t=i/rate, u=i/length;
        if (i%hold===0) noise=fxRandom()*2-1;
        if (i%107===0) gate=fxRandom()<.28 ? .08 : 1;
        low+=.14*(noise-low);
        const hz=kind===1 ? 240-190*u : 3400-2300*u;
        phase+=2*Math.PI*hz/rate;
        const raw=kind===0 ? noise-low :
          kind===1 ? low+.35*Math.sin(phase) : (noise-low)*Math.sin(phase);
        const grit=Math.round(7*Math.tanh(raw*5))/7;
        const env=Math.min(1,t*1800)*(1-u)**2*(u<.09 ? 1 : gate);
        samples[i]=.21*env*grit;
      }
      return buffer;
    }
    return {
      unlock: function () { var a = ac(); if (a && a.state === 'suspended') a.resume(); },
      context: function () { return actx; },
      output: () => master,
      isMuted: function () { return muted; },
      toggle() {
        muted=!muted;
        this.silence(silent);
        return muted;
      },
      silence(value) {
        silent=value;
        if (bus) bus.gain.setTargetAtTime(muted || silent ? 0 : 1,actx.currentTime,.006);
      },
      coin() { chime([988,1480],.075); },
      readyCue() { tone(196,.16,'triangle',.08,165); },
      go() { tone(392,.13,'square',.027,784); },
      refill() { chime([1319,1760],.07); },
      shieldOn() {
        tone(988,.38,'sine',.05,1319);
        tone(1976,.48,'sine',.026,1970,.04);
      },
      powerDown() { tone(460,.25,'triangle',.07,110); },
      wave() {
        chime([392,494,587,784,988,1175,1568,1976],config.feedback.waveSeconds/8);
        tone(2093,.55,'sine',.075,2087,config.feedback.waveSeconds);
      },
      magnet(count) {
        if (gameTime-magnetAt>.28) chain=0;
        magnetAt=gameTime;
        chain=Math.min(12,chain+count);
        if (!ready('magnet',.055)) return;
        const hz=330*2**(chain/12);
        for (let i=0;i<Math.min(count,4);i++) {
          const f=hz*(1+.12*i);
          tone(f,.095,'triangle',.067*dotGain,f*1.6,i*.025);
        }
      },
      frameBreak() {
        tone(158,.46,'sine',.21,37);
        tone(2300,.25,'sawtooth',.046,75);
      },
      consumeUI(key) {
        switch (key) {
          case 0: tone(1320,.21,'triangle',.1,100); break;
          case 1: chime([784,659,523,392],.052); break;
          case 2: tone(1568,.33,'sawtooth',.043,165); tone(1589,.3,'triangle',.07,80); break;
          case 'mute-btn': tone(3200,.12,'sawtooth',.028,210); break;
          case 'restart-btn':
            for (let i=0;i<3;i++) tone(988,.068,'square',.04,1480,i*.08);
            break;
          case 'pause-btn': tone(660,.045,'square',.05); tone(330,.045,'square',.04,100,.09); break;
        }
      },
      reward(field) {
        if (field===0) tone(880,.08,'triangle',.026,1320);
        else if (field===1) chime([392,523,659,784],.065);
        else chime([659,988,1319,1568,1976],.05);
      },
      appear() { chime([880,1320],.09); },
      acquire() { chime([330,494,659,988,1319],.09); },
      warp() {
        if (!ready('warp',.12)) return;
        tone(1120,.12,'triangle',.085,170);
        tone(170,.17,'triangle',.095,1440,.08);
      },
      crack(count) {
        if (!ready('crack',.075)) return;
        tone(count>1 ? 136 : 195,.12,'sawtooth',count>1 ? .048 : .035,38);
        tone(680,.04,'square',.014,135);
        if (count>=5) tone(105,.2,'sine',count>=9 ? .16 : .095,36);
      },
      shatter() {
        if (!ready('shatter',.065)) return;
        const a=ac();
        if (!a) return;
        shatters ??= [0,1,2].map(kind=>makeShatter(a,kind));
        lastShatter=lastShatter<0 ? Math.floor(Math.random()*3) :
          (lastShatter+1+Math.floor(Math.random()*2))%3;
        const source=a.createBufferSource();
        source.buffer=shatters[lastShatter];
        source.playbackRate.value=.92+Math.random()*.16;
        source.connect(bus);
        source.start();
      },
      waka() { if (ready('dot',.055)) { wakaUp=!wakaUp; tone(wakaUp ? 420 : 300,.055,'square',.035*dotGain); } },
      power(left=1) {
        if (!ready('power',.11)) return;
        const gain=.05*dotGain*Math.min(1,left/.7);
        tone(180,.32,left<.4 ? 'triangle' : 'sawtooth',gain,180+340*Math.min(1,left/.4));
      },
      eatGhost() {
        if (!ready('ghost',.09)) return;
        const a=ac();
        if (!a) return;
        // A rising arcade chirp with three quick pitch scoops and a glassy tail.
        const osc=a.createOscillator(), env=a.createGain(), now=a.currentTime;
        osc.type='square';
        osc.frequency.setValueAtTime(245,now);
        for (const [time,hz] of [[.045,940],[.085,500],[.13,1460],[.17,740],
          [.225,1880],[.26,1175],[.34,2330]]) {
          osc.frequency.exponentialRampToValueAtTime(hz,now+time);
        }
        env.gain.setValueAtTime(.044*ghostGain,now);
        env.gain.exponentialRampToValueAtTime(.017*ghostGain,now+.24);
        env.gain.exponentialRampToValueAtTime(.0001,now+.39);
        osc.connect(env);
        env.connect(bus);
        osc.start(now);
        osc.stop(now+.4);
        tone(1175,.24,'triangle',.05*ghostGain,1760,.22);
      },
      upgrade: function () { tone(680, 0.16, 'triangle', 0.06, 1180); },
      impact() {
        tone(240,.24,'sine',.28,42);
        tone(155,.13,'sawtooth',.085,50);
        tone(1800,.07,'square',.06,190);
        chime([523,784,1047,1568],.028);
      },
      shieldBreak() { tone(850,.19,'triangle',.07,120); tone(128,.2,'sine',.14,44); },
      death: function () { tone(520, 0.75, 'sawtooth', 0.07, 70); },
      stopVictory() {
        if (victorySource) victorySource.stop();
        victorySource=null;
      },
      shortClear() { chime([523,659,1047],.065); },
      victory() {
        if (muted || silent) return;
        const a=ac();
        if (!a) return;
        this.stopVictory();
        fanfare??=makeVictory(a);
        victorySource=a.createBufferSource();
        victorySource.buffer=fanfare;
        // The SFX bus respects mute but bypasses the music's detune and clipping.
        const gain=a.createGain();
        gain.gain.value=.75;
        victorySource.connect(gain);
        gain.connect(bus);
        victorySource.start(a.currentTime+.1);
      }
    };
  }());

  // Six beats in D major. The second beat lands with the title and stars.
  function makeVictory(a) {
    const rate=24000, step=.09, tau=Math.PI*2;
    const buffer=a.createBuffer(1,Math.round(24*step*rate),rate);
    const pcm=buffer.getChannelData(0);
    function voice(at,key,length,volume,voiceType) {
      const start=Math.round(at*step*rate), n=Math.round(length*step*rate);
      const hz=440*2**((key-69)/12);
      for (let i=0;i<n && start+i<pcm.length;i++) {
        const t=i/rate, phase=t*hz%1;
        const value=voiceType==='bell' ? Math.sin(tau*phase)*Math.exp(-9*t) :
          voiceType==='lead' ? .52*(phase<.32 ? 1 : -1)+.48*Math.sin(tau*phase) :
          1-4*Math.abs(phase-.5);
        pcm[start+i]+=volume*value*Math.min(1,i/84,(n-i)/360)*(1-.37*i/n);
      }
    }
    for (const [at,note,len] of [[0,74,.86],[1,78,.84],[2,81,.84],[3,86,.88],
      [4,90,2.55],[7,88,.75],[8,86,1.5],[10,83,.87],[11,86,.9],
      [12,88,1.5],[14,85,1.32],[16,86,6.8]]) {
      voice(at,note,len,.094,'lead');
      voice(at+.04,note+12,len+.6,.043,'bell');
    }
    for (const [at,bass,chord] of [[0,50,[62,66,69]],[4,54,[66,69,74]],
      [8,43,[67,71,74]],[12,45,[64,67,73]],[16,38,[62,66,69,74]]]) {
      const hold=at===16;
      voice(at,bass,hold ? 6.6 : 1.78,.145);
      if (!hold) voice(at+2,bass+12,1.48,.1);
      for (const key of chord) voice(at,key,hold ? 6.65 : 1.4,.044);
    }
    [81,86,90,93].forEach((key,i)=>voice(16+i*.82,key,4.4,.07,'bell'));
    let seed=97;
    for (const at of [0,1,2,2.5,3,3.5,4,8,10,12,14,15,15.5,16]) {
      const start=Math.round(at*rate*step), crash=at===4 || at===16;
      let prev=0;
      for (let i=0;i<rate*(crash ? .42 : .075);i++) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const t=i/rate, noise=seed/2147483648-1;
        pcm[start+i]+=(noise-prev)*.036*Math.exp(-(crash ? 11 : 49)*t);
        if (at%4===0) pcm[start+i]+=.11*Math.sin(tau*(68*t+1-Math.exp(-82*t)))*Math.exp(-25*t);
        prev=noise;
      }
    }
    return buffer;
  }

  // Two monophonic parts, eight eighth-notes per bar at 120 BPM.
  // Render once so timing and looping are independent of the display frame rate.
  function makeMusicBuffer(audio) {
    const bars = [
      [48, 64,67,72, 0,71,67,64, 0],
      [43, 62,67,71, 0,69,67,62, 0],
      [45, 64,69,72,76, 0,72,69, 0],
      [41, 65,69,72, 0,69,67,65, 0],
      [48, 64,67,72, 0,76,74,72, 0],
      [40, 71,67,64, 0,67,71,74, 0],
      [41, 72,69,65,69, 0,72,74, 0],
      [43, 71, 0,69,67, 0, 0,62,65],
      [45, 69,72,76, 0,74,72,69, 0],
      [40, 67,71,76, 0,71,67,64, 0],
      [41, 65,69,72, 0,76,72,69, 0],
      [48, 67, 0,64,67,72, 0, 0,67],
      [38, 65,69,74, 0,72,69,65, 0],
      [43, 67,71,74, 0,77,74,71, 0],
      [48, 76, 0,72,67,64, 0,67, 0],
      [43, 62,67,71, 0,69, 0,67,62]
    ];
    const rate=24000, beat=rate/2;
    const buffer=audio.createBuffer(1,bars.length*4*beat,rate);
    const samples=buffer.getChannelData(0);
    function note(start,length,key,bass) {
      if (!key) return;
      const step=440*Math.pow(2,(key-69)/12)/rate;
      for (let i=0;i<length;i++) {
        const phase=(i*step)%1;
        const wave=bass ? 1-4*Math.abs(phase-.5) : (phase<.5 ? 1 : -1);
        const env=Math.min(1,i/96,(length-i)/480)*(1-.55*i/length);
        samples[start+i]+=wave*env*(bass ? .043 : .016);
      }
    }
    bars.forEach(([root,...melody],bar)=>{
      const start=bar*4*beat;
      melody.forEach((pitch,i)=>note(start+i*beat/2,beat*.42,pitch,false));
      [root,root+7,root+12,root+7].forEach((pitch,i)=>note(start+i*beat,beat*.82,pitch,true));
    });
    return [buffer,makeBacking(audio,rate,bars.map(bar=>bar[0]))];
  }

  // One bar per root. The extra stem shares the lead's exact 32-second loop.
  function makeBacking(audio,rate,roots) {
    const beat=rate/2, buffer=audio.createBuffer(1,roots.length*4*beat,rate);
    const out=buffer.getChannelData(0), tau=2*Math.PI;
    let noise=19;
    function voice(start,key,length,gain) {
      const step=440*2**((key-69)/12)/rate;
      for (let i=0;i<length;i++) {
        const phase=(i*step)%1;
        const env=Math.min(1,i/90,(length-i)/280)*(1-i/length);
        out[start+i]+=gain*env*(1-4*Math.abs(.5-phase));
      }
    }
    roots.forEach((root,bar)=>{
      const third=root===45 || root===38 ? 3 : 4;
      const chord=[root+12,root+12+third,root+19,root+24];
      for (let n=0;n<8;n++) {
        const start=(bar*8+n)*beat/2;
        if (n%2) for (const key of chord) voice(start,key,beat*.43,.012);
        voice(start,chord[[0,2,1,3,2,1,3,2][n]]+12,beat*.34,.018);
        // Rounded kick, backbeat and closed hats. Independent of gameplay RNG.
        for (let i=0;i<beat*.34;i++) {
          const t=i/rate;
          noise=(Math.imul(noise,1664525)+1013904223)>>>0;
          const hiss=noise/2147483648-1;
          if (n%4===0) out[start+i]+=.073*Math.sin(tau*(52*t+.94*(1-Math.exp(-92*t))))*Math.exp(-26*t);
          else out[start+i]+=hiss*(n%2 ? .016*Math.exp(-145*t) : .033*Math.exp(-43*t));
        }
      }
    });
    return buffer;
  }

  // Both synchronized parts feed one bass shelf and one parallel clipped signal.
  let music=null, mix=null;
  function musicMix(a) {
    const input=a.createBiquadFilter(), grit=a.createWaveShaper();
    const clean=a.createGain(), rough=a.createGain();
    input.type='lowshelf';
    input.frequency.value=175;
    grit.curve=Float32Array.from({length:4097},(_,i)=>
      .09*Math.round(12*Math.tanh((i/2048-1)*46))/12);
    rough.gain.value=0;
    input.connect(clean);
    input.connect(grit);
    grit.connect(rough);
    const level=a.createGain();
    clean.connect(level);
    rough.connect(level);
    level.connect(sfx.output());
    return {input,clean,rough,level,amount:0,step:0};
  }

  // Both stems get exactly the same modulation at the same AudioContext time.
  function shapeMusic(a,amount) {
    const step=amount ? Math.floor(hudTime*60) : 0;
    if (amount===mix.amount && step===mix.step) return;
    const now=a.currentTime, t=step/60;
    const slow=Math.sin(t*4.1), flutter=Math.sin(t*39+1.7*Math.sin(t*8.3));
    const slip=amount>.68 && step%43<4 ? -136 : 0;
    const cents=amount*(slow*55+flutter*67*amount+slip);
    for (const part of music.parts) part.source.detune.setTargetAtTime(cents,now,.012);
    const dropout=amount>.85 && step%67<4 ? .09 : 1;
    mix.input.gain.setTargetAtTime(amount*5,now,.055);
    mix.clean.gain.setTargetAtTime(dropout*(1-amount),now,.009);
    mix.rough.gain.setTargetAtTime(dropout*amount*.68,now,.009);
    mix.amount=amount;
    mix.step=step;
  }

  function syncMusic() {
    const a=sfx.context();
    if (!a) return;
    const playing=!document.hidden && overlay.hidden && !sfx.isMuted() &&
      !run?.ending && !game.silentUntilClear && game.state==='playing';
    if (!music) {
      if (!playing) return;
      mix=musicMix(a);
      const parts=makeMusicBuffer(a).map(buffer=>{
        const source=a.createBufferSource(), volume=a.createGain();
        source.buffer=buffer;
        source.loop=true;
        volume.gain.value=0;
        source.connect(volume);
        volume.connect(mix.input);
        return {source,volume};
      });
      // Both parts keep running, even while the backing is inaudible.
      const start=a.currentTime+.01;
      for (const part of parts) part.source.start(start);
      music={parts,mode:null};
    }
    const full=powered();
    let tempo=full ?
      Math.min(config.cutIn.maxRate,1+(game.level-1)*config.cutIn.ratePerLevel) : 1;
    let amount=0;
    const rates=config.music;
    if (options.breakPortals) {
      const u=Math.min(1,Math.max(0,(options.speed-config.power.finalSpeed)/
        Math.max(1,config.ending.speed-config.glitch.speedGain-config.power.finalSpeed)));
      tempo=rates.runRate+(rates.peakRate-rates.runRate)*u;
      amount=.5+.5*u;
    } else if (game.ateGhost) {
      const walls=game.powerTier>=7;
      tempo=Math.max(tempo,(walls ? rates.wallRate : rates.caughtRate)+(full ? .08 : 0));
      amount=walls ? .37 : .22;
    }
    shapeMusic(a,playing ? amount : 0);
    const age=upgradeAge();
    const slow=age!==null && plainCutIn();
    const recovering=!slow && age!==null && age<config.cutIn.shakeSeconds;
    const gainDb=amount ? 5 : full ? 7 : 6;
    const mode=!playing ? 'silent' : [full,tempo,slow,recovering,gainDb].join('/');
    if (mode===music.mode) return;
    music.mode=mode;
    const now=a.currentTime;
    mix.level.gain.setTargetAtTime(dbGain(gainDb),now,.025);
    // Keep both stems sample-aligned, including pause/resume during the ramp.
    const remaining=recovering ? config.cutIn.shakeSeconds-age : 0;
    const rampTime=config.cutIn.shakeSeconds+(game.upgradeMessage!==null ? config.cutIn.delay : 0);
    const rate=slow ? config.cutIn.slowRate : tempo-(tempo-config.cutIn.slowRate)*remaining/rampTime;
    music.parts.forEach(({source,volume},i)=>{
      const audible=playing && (!i || full);
      volume.gain.setTargetAtTime(audible ? 1 : 0,now,.015);
      source.playbackRate.cancelScheduledValues(now);
      source.playbackRate.setValueAtTime(playing ? rate : 0,now);
      if (playing && recovering) source.playbackRate.linearRampToValueAtTime(tempo,now+remaining);
    });
  }

  // ---------------------------------------------------------------- dom
  var elScore = document.getElementById('score');
  var elLevel = document.getElementById('level');
  var elLives = document.getElementById('lives');
  var overlay = document.getElementById('overlay');
  var overlayText = document.getElementById('overlay-text');
  var startBtn = document.getElementById('start-btn');
  var muteBtn = document.getElementById('mute-btn');
  var restartBtn = document.getElementById('restart-btn');
  const pauseBtn=document.getElementById('pause-btn');
  const sourceBtn=document.getElementById('source-btn');

  function syncHud() {
    scoreDirty=false;
    elScore.textContent = game.score;
    elLevel.textContent = game.level;
    elLives.textContent = lifeDisplay() || '—';
  }

  const controls=document.getElementById('game-controls');
  const introCaption=document.getElementById('intro-caption');
  function showTitle() {
    game.state='ready';
    game.timer=Infinity;
    syncHud();
    showOverlay();
  }

  function showOverlay() {
    const over=game.state==='over';
    overlay.querySelector('.title').textContent=over ? 'GAME OVER' : 'YOU EAT';
    overlayText.textContent=over ?
      'LV '+game.level+'  /  SCORE '+game.score+'  /  POWER '+game.powerTier : '';
    startBtn.querySelector('span').textContent=over ? 'CONTINUE' : 'START';
    controls.inert=true;
    overlay.hidden = false;
    startBtn.focus?.({preventScroll:true});
  }

  function hideOverlay() {
    controls.inert=false;
    overlay.hidden=true;
    delete overlay.dataset.intro;
    introCaption.textContent='';
  }

  // ---------------------------------------------------------------- input
  var KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right',
    W: 'up', S: 'down', A: 'left', D: 'right'
  };

  function steer(name) {
    if (game.state==='intro' || game.state==='finalclear') return;
    if (run?.ending?.phase==='freeze' || game.state==='blackout') return;
    var d = DIR_BY_NAME[name];
    if (!d || !game.pac) return;
    if (options.mode==='hold') held=held.filter(x=>x!==name).concat(name);
    game.pac.resume=game.pac.dir===NONE;
    game.pac.queued=true;
    game.pac.next = d;
    // Standing still against a wall? Turn the instant a legal direction arrives.
    if (game.pac.dir === NONE && canMove(game.pac.col + d.x, game.pac.row + d.y)) {
      game.pac.dir = d;
    }
  }

  function pauseLabel() {
    return game.state==='paused' ? 'RESUME' : 'PAUSE';
  }

  function togglePause() {
    if (game.state === 'playing') { game.state = 'paused'; }
    else if (game.state === 'paused') { game.state = 'playing'; }
  }

  function primaryAction() {
    sfx.unlock();
    if (game.state==='over') {
      game.lives=STARTING_LIVES;
      respawn();
      syncHud();
      hideOverlay();
    } else if (!overlay.hidden && game.state!=='intro') {
      sfx.coin();
      game.state='intro';
      game.timer=6;
      overlay.dataset.intro='true';
      held=[];
    }
  }
  function release(name) {
    held=held.filter(x=>x!==name);
    if (options.mode==='hold') game.pac.next=held.length ? DIR_BY_NAME[held[held.length-1]] : NONE;
    // A turn after stopping in the open field should not skip the intended row.
    if (name && !held.length && game.state==='epilogue') snapToCentre(game.pac);
  }
  window.addEventListener('keyup',e=>release(KEYS[e.key]));
  window.addEventListener('blur',()=>{ held=[]; });
  window.addEventListener('keydown', function (e) {
    if (game.state==='blackout' || game.state==='finalclear') return;
    if (e.target?.closest?.('#lab')) return;
    if (e.repeat && options.mode==='junction' && KEYS[e.key]) {e.preventDefault();return;}
    var dir = KEYS[e.key];
    if (dir) {
      e.preventDefault();
      sfx.unlock();
      steer(dir);
      return;
    }
    if (e.key === 'p' || e.key === 'P') { e.preventDefault(); togglePause(); return; }
    if (e.key==='r' || e.key==='R') {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || controls.inert) return;
      e.preventDefault();
      restartBtn.click();
      return;
    }
    if (e.key === 'm' || e.key === 'M') { e.preventDefault(); applyMute(sfx.toggle()); return; }
    if (e.key === 'Enter' || e.key === ' ') {
      if (e.target?.closest?.('a, #game-controls button')) return;
      e.preventDefault();
      if (!overlay.hidden) primaryAction();
      else if (game.state === 'paused') togglePause();
    }
  }, { passive: false });

  startBtn.addEventListener('click', primaryAction);
  function onControl(button,action) {
    button.addEventListener('click',()=>{ if (!controls.inert) action(); });
  }
  onControl(pauseBtn,togglePause);
  onControl(restartBtn,()=>{ sfx.unlock(); restartCurrentMap(); });

  function applyMute(isMuted) {
    muteBtn.textContent = isMuted ? '🔇 Muted' : '🔊 Sound';
    muteBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
  }
  onControl(muteBtn,()=>applyMute(sfx.toggle()));

  // On-screen d-pad (touch devices).
  var pad = document.getElementById('pad');
  Array.prototype.forEach.call(pad.querySelectorAll('.pad-btn'), function (btn) {
    var go = function (e) { e.preventDefault(); sfx.unlock(); steer(btn.dataset.dir); };
    btn.addEventListener('touchstart', go, { passive: false });
    btn.addEventListener('mousedown', go);
    for (const ev of ['touchend','touchcancel','mouseup','mouseleave'])
      btn.addEventListener(ev,()=>release(btn.dataset.dir));
  });

  // Swipe anywhere on the board.
  var swipe = null;
  display.addEventListener('touchstart', function (e) {
    var t = e.changedTouches[0];
    swipe = { x: t.clientX, y: t.clientY };
    sfx.unlock();
  }, { passive: true });

  display.addEventListener('touchend', function (e) {
    if (!swipe || options.mode==='hold') return;
    var t = e.changedTouches[0];
    var dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 22 && Math.abs(dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? 'right' : 'left');
    else steer(dy > 0 ? 'down' : 'up');
  }, { passive: true });

  // Pause when the tab loses focus mid-game.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && game.state === 'playing') game.state = 'paused';
    syncMusic();
  });

  // ---------------------------------------------------------------- boot
  sizeSurface();
  game.chapter = game.stage = 0;
  loadBoard();
  resetActors();
  showTitle();
  applyMute(false);
  requestAnimationFrame(frame);

  // Expose a tiny handle so the page can be smoke-tested from the console.
  window.PACMAN = {
    game, steer, newGame, resetSettings, configure, goTo, restartStage, restartCurrentMap, spawnItem, nextItemIn, upgrade, setPowerTier,
    settings:()=>({...options,base:{...config.defaults,...stage,...overrides},ghosts:game.ghosts.length,bonuses:{...bonuses}}),
    hudEaten:()=>Array.from(hudEaten),
    hudTiles:()=>hud.cells.map(cell=>({...cell,glyph:hudGlyph(cell)})),
    screenTiles:()=>({
      cols:surface.cols,rows:surface.rows,left:surface.left,top:surface.top,
      cells:surface.header.concat(surface.cells).map(cell=>({...cell,glyph:hudGlyph(cell)}))
    }),
    mazeOffset:()=>board.mazeTop,
    boardBounds:()=>({...board}),
    runPosition:()=>run && ({index:run.index,camera:run.camera,width:run.width,
      ending:run.ending && {...run.ending}}),
    grid: function () { return grid; },
    pellets: function () { return pelletsLeft; },
    itemTile: function () { return ITEM_TILE; }
  };
  if (config.dev) window.PACMAN.previewEpilogue=()=>{
    newGame();
    startEpilogue();
  };
}());
