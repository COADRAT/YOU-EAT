// Loaded before game.js. Add rectangular layouts here. P = start, F = item,
// - or -- = door, T = tunnel ends. Keep a clear pen beneath the door.
// * = pellet upgraded on pickup. Omit F to disable items.
(function () {
  // Stage 1
  const tiny = [
    '#############',
    '#...........#',
    '#.#########.#',
    '#...........#',
    '#.#########.#',
    '#...........#',
    '#.#########.#',
    '#...........#',
    '#.#########.#',
    '#.....P.....#',
    '#############'
  ];

  // Stage 2
  const small = [
    '#####################',
    '#...................#',
    '#.#######.#.#######.#',
    '#.#######.#.#######.#',
    '#....*....#....*....#',
    '#####.#########.#####',
    '#####.#########.#####',
    '#####.         .#####',
    '###### ###-### ######',
    '###### #     # ######',
    'T..... #     # .....T',
    '###### #     # ######',
    '###### ####### ######',
    '#.....    P    .....#',
    '#.###.#########.###.#',
    '#.###.#########.###.#',
    '#.........F.........#',
    '#.#################.#',
    '#.#################.#',
    '#*.................*#',
    '#####################'
  ];

  // Stage 3
  const pincer = [
    '#######################',
    '#..........o..........#',
    '#.###.###########.###.#',
    '#.###.###########.###.#',
    '#.###.###########.###.#',
    '#.###......o......###.#',
    '#.###################.#',
    '#.###################.#',
    '#.....................#',
    '#.#####.###-###.#####.#',
    '#.#####.#     #.#####.#',
    'T.#####.#     #.#####.T',
    '#.#####.#     #.#####.#',
    '#.#####.#######.#####.#',
    '#.......   P   .......#',
    '#.###################.#',
    '#.###################.#',
    '#.###      F      ###.#',
    '#.###.###########.###.#',
    '#.###.###########.###.#',
    '#.###.###########.###.#',
    '#..........o..........#',
    '#######################'
  ];

  // Stage 4
  const middle = [
    '#########################',
    '#o....#############....o#',
    '#.###.#############.###.#',
    '#.###.###.......###.###.#',
    '#.........#####.........#',
    '#########.#####.#########',
    '#########.#####.#########',
    '#.......................#',
    '#.######.#######.######.#',
    '#.######.#######.######.#',
    '#.######.       .######.#',
    '#.######.###-###.######.#',
    '#.######.#     #.######.#',
    'T........#     #........T',
    '#.######.#     #.######.#',
    '#.######.#######.######.#',
    '#.######.   F   .######.#',
    '#.######.#######.######.#',
    '#.######.#######.######.#',
    '#...........P...........#',
    '#####.######.######.#####',
    '#####.######.######.#####',
    '#.........##.##.........#',
    '#.###.###.##.##.###.###.#',
    '#.###.###.##.##.###.###.#',
    '#o....###.......###....o#',
    '#########################'
  ];

  // Stage 5
  const field = [
    '###########################',
    '#.........................#',
    '#.o.....................o.#',
    '#..#########...#########..#',
    '#..#########...#########..#',
    '#..#########...#########..#',
    '#.........................#',
    '#.........................#',
    '#######.####...####.#######',
    '#######.####...####.#######',
    '#######.............#######',
    '#######.#####-#####.#######',
    '#######.###     ###.#######',
    'T.......###     ###.......T',
    '#######.###     ###.#######',
    '#######.###########.#######',
    '#######.###########.#######',
    '#######.####...####.#######',
    '#######......F......#######',
    '#######.####...####.#######',
    '#.......###########.......#',
    '#............P............#',
    '#..##...###########...##..#',
    '#..##...###########...##..#',
    '#.o.....................o.#',
    '#.........................#',
    '###########################'
  ];

  // Stage 6
  const classic = [
    '###########################',
    '#............#............#',
    '#.####.#####.#.#####.####.#',
    '#o####.#####.#.#####.####o#',
    '#.####.#####.#.#####.####.#',
    '#.........................#',
    '#.####.##.#######.##.####.#',
    '#.####.##.#######.##.####.#',
    '#......##....#....##......#',
    '######.##### # #####.######',
    '######.##### # #####.######',
    '######.##         ##.######',
    '######.## ###-### ##.######',
    '######.## #     # ##.######',
    'T     .   #     #   .     T',
    '######.## #     # ##.######',
    '######.## ####### ##.######',
    '######.##    F    ##.######',
    '######.## ####### ##.######',
    '######.## ####### ##.######',
    '#............#............#',
    '#.####.#####.#.#####.####.#',
    '#.####.#####.#.#####.####.#',
    '#o..##.......P.......##..o#',
    '###.##.##.#######.##.##.###',
    '###.##.##.#######.##.##.###',
    '#......##....#....##......#',
    '#.##########.#.##########.#',
    '#.##########.#.##########.#',
    '#.........................#',
    '###########################'
  ];

  // Stage 7
  const junctions = [
    '###########################',
    '#o.......................o#',
    '#.##.#####.##.##.#####.##.#',
    '#.##.#####.##.##.#####.##.#',
    '#..........##.##..........#',
    '#.##.##.##.##.##.##.##.##.#',
    '#.##.##.##.##.##.##.##.##.#',
    '#.........................#',
    '#.#####.##.#####.##.#####.#',
    '#.#####.##.#####.##.#####.#',
    '#....##.............##....#',
    '#.##.##.##.##.##.##.##.##.#',
    '#.........................#',
    '#.##.##.#.###-###.#.##.##.#',
    '#.##.##.#.#     #.#.##.##.#',
    'T.........#     #.........T',
    '#.##.##.#.#     #.#.##.##.#',
    '#.##.##.#.#######.#.##.##.#',
    '#............P............#',
    '#.##.##.##.##.##.##.##.##.#',
    '#..........##.##..........#',
    '#.##.#####.##.##.#####.##.#',
    '#.##.#####.##.##.#####.##.#',
    '#.........................#',
    '#.##.##.##.##.##.##.##.##.#',
    '#.##.##.##.##.##.##.##.##.#',
    '#....##.............##....#',
    '#.#####.##.#####.##.#####.#',
    '#.#####.##.#####.##.#####.#',
    '#o...........F...........o#',
    '###########################'
  ];

  // Stage 8
  const refuge = [
    '###########################',
    '#.........................#',
    '#########.###-###.#########',
    '#########.#     #.#########',
    '#.........#     #.........#',
    '#########.#     #.#########',
    '#########.#######.#########',
    '#.........................#',
    '#########################.#',
    '#########################.#',
    '###########################',
    '#.............#.....#....F#',
    '#.###########.#.###.#.###.#',
    '#.#o......#.#.#.#...#.#.#.#',
    'T.#.#######.#.#.#.###.#.##T',
    '#.#...#...#.#.#.#.......#.#',
    '#.###.#.#.#.#.#.#########.#',
    '#.......#.#.#P#o........#.#',
    '######..#.#.###########.#.#',
    '#.......#...#...........#.#',
    '#.#.######.##.#.#########.#',
    '#.#....#......#.#.#......o#',
    '#.#.##.######.#.#.#.#.#####',
    '#.#.#.......#.#.#...#...#.#',
    '#.#.###.###.#.#.#######.#.#',
    '#.#...#.#o#...#.........#.#',
    '#.###.#.#.###############.#',
    '#.....#...................#',
    '###########################'
  ];

  // Stage 9: no open tunnel until a wall is eaten.
  const breach = [
    '###########################',
    '###########################',
    '###########################',
    '###########################',
    '#################         #',
    '################# ###-### #',
    '################# #     # #',
    '################# #     # #',
    '################# #     # #',
    '################# ####### #',
    '##P..o.#####............. F',
    '################# ####### #',
    '################# ####### #',
    '################# ####### #',
    '################# ####### #',
    '################# ####### #',
    '#################         #',
    '###########################',
    '###########################',
    '###########################',
    '###########################'
  ];

  // Fixed playfield including margins, excluding the HUD.
  const playfield = {cols:33, rows:35};

  // Build four panels once per run. Only the pen and exits are shared.
  function generateRunMaps(width,height,random=Math.random) {
    const cx=Math.floor(width/2), cy=Math.floor(height/2);
    const pick=list=>list[Math.floor(random()*list.length)];
    const panel=()=>Array.from({length:height},()=>Array(width).fill('#'));
    const maze=panel(), diamonds=panel(), blocks=panel(), replay=panel();

    // Depth-first carving leaves long winding passages and dead ends.
    const stack=[[1,1]], dirs=[[1,0],[0,1],[-1,0],[0,-1]];
    maze[1][1]='o';
    while (stack.length) {
      const [x,y]=stack[stack.length-1];
      const choices=dirs.filter(([dx,dy])=>{
        const c=x+2*dx,r=y+2*dy;
        return c>0 && c<width-1 && r>0 && r<height-1 && maze[r][c]==='#';
      });
      if (!choices.length) { stack.pop(); continue; }
      const [dx,dy]=pick(choices);
      maze[y+dy][x+dx]=maze[y+2*dy][x+2*dx]='o';
      stack.push([x+2*dx,y+2*dy]);
    }

    // Concentric diamonds with four spokes, and a rigid grid of solid slabs.
    const spacing=pick([4,5]), pitch=pick([5,7]);
    for (let y=1;y<height-1;y++) for (let x=1;x<width-1;x++) {
      const dx=Math.abs(x-cx),dy=Math.abs(y-cy);
      if (!dx || !dy || (dx+dy)%spacing<2 || dx===cx-1 || dy===cy-1)
        diamonds[y][x]='o';
      if (dx%pitch===0 || dy%5===0) blocks[y][x]='o';
      // Connect every cut branch where the pen replaces the carved paths.
      if ((dx===5 && dy<=3) || (dy===3 && dx<=5)) maze[y][x]='o';
    }

    // Align the original tunnel and house with the continuous run.
    const source=pick([classic,field,junctions]);
    const left=cx-Math.floor(source[0].length/2);
    const top=cy-source.findIndex(line=>line.includes('T'));
    source.forEach((line,y)=>{
      if (top+y<=0 || top+y>=height-1) return;
      for (let x=0;x<line.length;x++) {
        if (left+x>0 && left+x<width-1 && line[x]!=='#') replay[top+y][left+x]='o';
      }
    });
    for (let x=1;x<=left;x++) replay[cy][x]=replay[cy][width-1-x]='o';

    return [maze,diamonds,blocks,replay].map(rows=>{
      rows[cy][0]=rows[cy][width-1]='T';
      rows[cy][1]=rows[cy][width-2]='o';
      for (let dy=-3;dy<=3;dy++) for (let dx=-4;dx<=4;dx++) {
        rows[cy+dy][cx+dx]=Math.abs(dx)===4 || Math.abs(dy)===3 ? 'o' :
          Math.abs(dx)===3 || Math.abs(dy)===2 ? '#' : ' ';
      }
      rows[cy+3][cx]=' ';
      return {layout:rows.map(row=>row.join('')),door:{col:cx,row:cy-2},
        itemSpawn:{col:cx+.5,row:cy+3.5}};
    });
  }

  function parse(lines) {
    const width=lines[0].length;
    if (lines.some(s=>s.length!==width)) throw Error('맵 행 길이가 다릅니다');
    function locate(ch) {
      const row=lines.findIndex(s=>s.includes(ch));
      if(row<0) throw Error('맵 기호 누락: '+ch);
      return {row, col:lines[row].indexOf(ch)};
    }
    const has=ch=>lines.some(line=>line.includes(ch));
    const f=has('F') ? locate('F') : null;
    const powerSites=[];
    lines.forEach((line,row)=>[...line].forEach((ch,col)=>{
      if (ch==='*') powerSites.push({row,col});
    }));
    return {layout:lines.map(s=>s.replace(/[PTF]/g,' ').replace(/\*/g,'.')),
      start:locate('P'),door:has('-') ? locate('-') : null,tunnel:has('T') ? locate('T').row : null,
      itemSpawn:f && {col:f.col+.5,row:f.row+.5}, powerSites};
  }

  // The maze's first row forms the floor of this separate HUD room.
  function hudMap(width) {
    const corridor = 'X' + ' '.repeat(width-2) + 'X';
    const layout = ['X'.repeat(width), corridor, corridor];
    const labels = ['SCORE','LEVEL','LIVES'];
    const cells = [];
    labels.forEach((label,i)=>{
      const left = 1 + Math.floor(i*(width-2)/3);
      const right = Math.floor((i+1)*(width-2)/3);
      const start = Math.max(left,Math.floor((left+right+1-label.length)/2));
      for (let col=left;col<=right;col++) {
        const letter = label[col-start];
        if (letter) cells.push({col,row:1,letter});
        cells.push({col,row:2,field:i,place:right-col});
      }
    });
    return {layout,cells};
  }

  // Persistent outer tile map shared by the campaign and the finale.
  function screenMap(cols,rows) {
    const width=playfield.cols, left=Math.floor((cols-width)/2);
    const top=Math.floor((rows-(playfield.rows-2))/2);
    const header=top-3, meter=top+playfield.rows-1;
    const border='X'.repeat(cols);
    const room='X'.repeat(left)+' '.repeat(width)+'X'.repeat(cols-left-width);
    const layout=Array(rows).fill(border);
    layout[header]=layout[header+1]=room;
    const cells=[], buttons=[];
    for (let r=meter;r<meter+5;r++) layout[r]=room;
    for (let col=left;col<left+width;col++)
      cells.push({row:meter,col,kind:'meter',fraction:(col-left)/width});
    ['mute-btn','restart-btn','pause-btn'].forEach((id,i)=>{
      const mid=left+Math.floor((i+.5)*width/3);
      const button={id,col:mid-4,row:meter+2,width:9,height:3};
      buttons.push(button);
      for (let y=0;y<button.height;y++) for (let x=0;x<button.width;x++)
        cells.push({col:button.col+x,row:button.row+y,kind:'button',action:id,x,y});
    });
    const field={left,top,width,height:playfield.rows-2};
    return {cols,rows,layout,cells,buttons,headerRow:header,field};
  }

  window.PacConfig = {
    hudMap, playfield, generateRunMaps, screenMap, frameMargin:10, frameAspect:16/9,
    dev: typeof location!=='undefined' && new URLSearchParams(location.search).get('dev')==='1',
    glitch:{speedGain:5,duration:0.7,message:'EAT MORE.',emphasizeEat:75,emphasizeMore:95,
      fastAt:55,fastDuration:.55,rushAt:80,rushDuration:.35},
    feedback:{waveSeconds:.52,firstCatchDim:3,firstCatchTail:2,finalPause:.65,clearSeconds:2.3},
    mapLog:{seconds:1.8,lines:['업그레이드 감지.','신규 맵 이동.','.','.','.완료']},
    music:{caughtRate:1.35,wallRate:1.52,runRate:1.65,peakRate:2.2},
    cutIn:{title:'UPGRADE',delay:1,captionDelay:1,hold:2.5,shakeSeconds:.32,slowRate:.4,ratePerLevel:.04,maxRate:1.5},
    ending:{speed:100,chaosSpeed:150,emptyMaps:5,emptySeconds:3.75,freeze:6,message:'EAT EVERYTHING.',
      blackoutRatio:.95,blackoutSeconds:3,quoteDelay:3,quoteSeconds:5,bodySize:45,zoomSeconds:24,
      innerSpeed:18,innerMagnetRadius:3,finalPullRatio:.1,finalPullSeconds:4.5},
    maps:{
      tiny:parse(tiny), small:parse(small), pincer:parse(pincer), middle:parse(middle),
      field:parse(field), classic:parse(classic), junctions:parse(junctions), refuge:parse(refuge),
      breach:parse(breach)
    },
    parse,
    defaults:{map:'classic',speed:8.4,ghostSpeed:5,ghosts:4,mode:'hold',
      timeScale:1, ghostHitStop:0.5,
      itemDelay:7, respawnDelay:7, ghostSlow:3,
      range:1,wallRange:1,walls:false,breakX:false,hud:false,invincible:false},
    // The last stage repeats while the level counter continues.
    chapters:[[
      {map:'tiny', ghosts:0, requiresUpgrade:false},
      {map:'small', ghosts:1},
      {map:'pincer', ghosts:4},
      {map:'middle', ghosts:4, itemDelay:5},
      {map:'field', ghosts:4, itemDelay:3},
      {map:'junctions', ghosts:8, itemDelay:2},
      {map:'classic', ghosts:4, itemDelay:1,
        mapLog:{requiresGhostRemoval:true,seconds:4.5,lines:[
          '업그레이드 감지.',
          '유령 객체의 비정상적인 영구 제거 감지',
          '과도한 기능 강화 감지',
          '격리 맵 이동',
          '.',
          '.',
          '.',
          '.완료'
        ]}},
      {map:'refuge', ghosts:4, itemDelay:0,
        mapLog:{seconds:.5,lines:Array(4).fill('중지 중지 중지')}},
      {map:'breach', ghosts:4, itemDelay:0}
    ]],
    swipeSeconds:0.8,
    wallPoints:10,
    runSnapSeconds:0.16,
    wallEffects:{capacity:384,fragments:4,shakeSeconds:.16,shakeLimit:2,runLimit:5,endingLimit:10},
    // Second line beneath the title, in upgrade order.
    upgradeMessages:[
      "YOU'RE FASTER NOW!",
      'ONE FREE HIT!',
      'GHOSTS ARE SLOWER!',
      'YOU HAVE A MAGNET!',
      'EVERY DOT IS POWER!',
      'EAT THEM.',
      'EAT THE WALLS.',
      'EAT MORE.'
    ],
    power:{speed:13, removeEatenGhosts:true, duration:7, maxTier:8, finalSpeed:30, finalSize:10, finalWallSize:12, giantScale:1.75},
    behaviors:{},
    clear:({remaining})=>remaining===0
  };
})();
