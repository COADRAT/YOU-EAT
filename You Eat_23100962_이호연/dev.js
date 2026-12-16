// This file is loaded only by index.html?dev=1.
(function (api, config) {
  if (!config.dev) return;
  const css=document.createElement('link');
  css.rel='stylesheet';
  css.href='dev.css';
  document.head.appendChild(css);
  const panel=document.createElement('aside');
  panel.id='lab';
  panel.lang='ko';
  panel.innerHTML=`
    <header><b>개발자 모드</b><a href="index.html">일반 모드 ↗</a></header>
    <output aria-live="polite"></output>
    <fieldset><legend>스테이지</legend>
      <label>챕터 · 스테이지<select id="stagePick"></select></label>
      <div><button id="jump">이동</button><button id="retry">현재 맵 재시작</button></div>
    </fieldset>
    <fieldset><legend>이동과 난이도</legend>
      <label>이동 모드<select data-key="mode">
        <option value="auto">자동 전진</option><option value="junction">갈림길 정지</option>
        <option value="hold">누르는 동안만</option></select></label>
      <label>팩맨 속도 · 칸/초<input type="number" min="0.1" step="0.1" data-key="speed"></label>
      <label>유령 속도 · 칸/초<input type="number" min="0.1" max="40" step="0.1" data-key="ghostSpeed"></label>
      <label>유령 수<input type="number" min="0" max="16" data-key="ghosts"></label>
    </fieldset>
    <fieldset><legend>시간 조절</legend>
      <label>게임 속도 · 배<input data-key="timeScale" type="number" min="0.1" max="4" step="0.1" required></label>
      <label>일반 유령 섭취 정지 · 초<input data-key="ghostHitStop" type="number" min="0" max="5" step="0.05" required></label>
      <small>첫 섭취는 3초간 어두워진 뒤 2초간 목숨을 표시합니다. 이후에는 위 시간을 적용합니다. 0이면 첫 연출도 건너뜁니다.</small>
    </fieldset>
    <fieldset><legend>섭취 규칙</legend>
      <label>흡수 범위<select data-key="range"><option hidden disabled value="10">10×10</option>
        <option value="1">1칸 · 현재 위치</option><option value="2">자석 · 마름모 13칸</option>
        <option value="3">3칸 · 5×5</option></select></label>
      <label>벽 파괴 범위<select data-key="wallRange"><option hidden disabled value="12">12×12</option>
        <option value="1">전방 1칸</option><option value="2">주변 3×3</option>
      </select></label>
      <label>내부 벽 먹기<input type="checkbox" data-key="walls"></label>
      <label>X 벽·프레임 먹기<input type="checkbox" data-key="breakX"></label>
      <label>상단 UI 먹기<input type="checkbox" data-key="hud"></label>
      <label>무적 모드<input type="checkbox" data-key="invincible"></label>
      <small>벽 파괴 범위는 점과 글자의 흡수 범위와 별개입니다. 먹은 칸은 사망해도 유지되며 레벨을 새로 시작할 때 복원됩니다.</small>
    </fieldset>
    <fieldset><legend>큰 구슬 강화</legend>
      <label>첫 등장 · 초<input data-key="itemDelay" type="number" min="0" max="3600" step="0.1" required></label>
      <label>큰 구슬 재생성 · 초<input data-key="respawnDelay" type="number" min="0" max="3600" step="0.1" required></label>
      <label>큰 구슬 단계<select id="powerTier">
        <option value="0">0 · 기본</option><option value="1">1 · 속도 13</option>
        <option value="2">2 · 보호막 1회</option><option value="3">3 · 유령 감속</option>
        <option value="4">4 · 자석 흡수</option><option value="5">5 · 큰 구슬 변환</option>
        <option value="6">6 · 공포·회복</option><option value="7">7 · 거대화 + 벽 파괴</option>
        <option value="8">8 · 텔레포트 벽 돌파</option>
      </select></label>
      <label>3단계 감속 · 칸/초<input data-key="ghostSlow" type="number" min="0" max="40" step="0.1" required></label>
      <small>아이템은 강화와 동시에 큰 구슬 효과를 발동합니다. 보호막은 한 번만 충돌을 막으며 중첩되지 않습니다. 6단계부터 공포 중 유령을 먹으면 목숨이 1 늘고 해당 레벨에서 유령이 사라집니다.</small>
      <small id="musicState"></small>
      <small id="powerState"></small>
      <div><button id="spawn">강화 아이템 즉시 생성</button></div>
    </fieldset>
    <button id="reset">기본 설정으로 새 게임</button>`;
  document.body.appendChild(panel);
  const fold=document.createElement('button');
  fold.className='chip';
  fold.id='labToggle';
  fold.textContent='패널 숨기기';
  fold.onclick=()=>{
    const hidden=document.body.classList.toggle('lab-folded');
    fold.textContent=hidden ? '개발자 설정' : '패널 숨기기';
    fold.blur();
  };
  document.body.appendChild(fold);
  const find=s=>panel.querySelector(s);
  const fields=Array.from(panel.querySelectorAll('[data-key]'));
  const picker=find('#stagePick');
  config.chapters.forEach((list,c)=>list.forEach((stage,i)=>
    picker.add(new Option((c+1)+'-'+(i+1)+' · '+stage.map,c+','+i))));
  picker.add(new Option('연속 이동 · 새 게임','run'));
  picker.add(new Option('에필로그 · 새 게임','epilogue'));

  let previous='';
  function sync() {
    const settings=api.settings(), g=api.game;
    const positionInRun=api.runPosition(), ending=positionInRun?.ending;
    const radius=settings.magnet ? settings.pullRadius : 2;
    const magnetArea=ending?.phase==='inside' ? '반경 '+radius+'칸' : '마름모 '+(1+2*radius*(radius+1))+'칸';
    find('[data-key="range"] option[value="2"]').textContent='자석 · '+magnetArea;
    const position=g.state==='epilogue' ? 'epilogue' : g.chapter+','+g.stage;
    if (previous!==position) picker.value=previous=position;
    for (const field of fields) {
      if (field===document.activeElement) continue;
      const key=field.dataset.key;
      const locked=g.state==='epilogue' || (key==='mode' && ending?.phase==='chaos') ||
        (key==='speed' && g.activeTier>=1) || (key==='ghostSpeed' && g.activeTier>=3) || (key==='range' && g.activeTier>=4) ||
        (['walls','wallRange'].includes(key) && g.activeTier>=7) ||
        (['breakX','hud'].includes(key) && g.activeTier>=config.power.maxTier);
      field.disabled=locked || (key==='ghosts' && !config.maps[settings.map].door);
      if (field.type==='checkbox') field.checked=settings[key];
      else if (settings.footprint && ['range','wallRange'].includes(key)) {
        const size=key==='range' ? settings.footprint : settings.wallFootprint;
        field.options[0].value=String(size);
        field.options[0].textContent=size+'×'+size;
        field.value=String(size);
      }
      else field.value=String(locked || key==='ghosts' ? settings[key] : settings.base[key]);
    }
    find('#powerTier').disabled=g.state==='epilogue';
    if (document.activeElement!==find('#powerTier')) find('#powerTier').value=String(g.powerTier);
    const wait=api.nextItemIn();
    const status=settings.breakPortals ? (g.item ? '연속 맵 · 등장 중' : '연속 이동') : !api.itemTile() ? '없음' : g.item ? '등장 중' : wait!==null ?
      wait.toFixed(1)+(g.itemSpawned ? '초 후 큰 구슬 생성' : '초 후 등장') :
      g.powerPelletsLeft ? '대기 · 큰 구슬 '+g.powerPelletsLeft+'개' : '강화 종료 대기';
    find('#spawn').disabled=!api.itemTile() || !!settings.footprint || g.itemSpawned || !document.getElementById('overlay').hidden;
    find('#musicState').textContent=ending || g.silentUntilClear ? '배경음악 · 정지' : g.ateGhost ?
      '배경음악 · 기본곡 변조 (0~5단계로 내리면 복귀)' : '배경음악 · 기본곡 (첫 유령 섭취 후 변조)';
    find('#powerState').textContent='아이템 '+status+' · 남은 유령 '+g.ghosts.length+'마리 · 목숨 '+g.lives+' · '+
      (g.shield ? '보호막 보유 · ' : g.shieldGrace>0 ? '충돌 보호 중 · ' : '')+
      (settings.footprint ? '8단계 상시' : g.powerTimer>0 ? (settings.frightenGhosts ? '공포 ' : '강화 ')+g.activeTier+'단계 '+g.powerTimer.toFixed(1)+'초' : '강화 대기');
    if (g.state==='epilogue') {
      find('#powerState').textContent=ending.phase==='epilogue' ? '중앙 아이템 대기' : '자석으로 내부 구슬 섭취 중';
    }
    const progress=g.state==='epilogue' ? '에필로그 · 남은 구슬 '+api.pellets() :
      ending?.total ? '폭주 섭취 '+ending.eaten+' / '+ending.target :
      positionInRun ? '연속 맵 '+positionInRun.index : '남은 점 '+api.pellets();
    find('output').textContent='LV '+g.level+'   /   '+progress+
      '   /   속도 '+Number(settings.speed.toFixed(2))+'   /   흡수 '+(settings.footprint ? settings.footprint+'×'+settings.footprint : ['','1칸',magnetArea,'5×5'][settings.range]);
  }

  function run(fn) {
    try { fn(); }
    catch (error) { alert(error.message); }
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    sync();
  }
  for (const field of fields) field.addEventListener('change',()=>{
    if (!field.reportValidity()) return;
    const key=field.dataset.key;
    const value=field.type==='checkbox' ? field.checked :
      typeof config.defaults[key]==='number' ? Number(field.value) : field.value;
    run(()=>api.configure({[key]:value}));
  });
  find('#jump').onclick=()=>run(()=>{
    if (picker.value==='epilogue') {
      api.previewEpilogue();
      if (!document.body.classList.contains('lab-folded')) fold.click();
    } else if (picker.value==='run') {
      api.newGame(config.power.maxTier);
      api.goTo(0,config.chapters[0].length-1);
    } else api.goTo(...picker.value.split(',').map(Number));
    previous='';
  });
  find('#retry').onclick=()=>run(api.restartCurrentMap);
  find('#powerTier').onchange=e=>run(()=>api.setPowerTier(Number(e.target.value)));
  find('#spawn').onclick=()=>run(api.spawnItem);
  find('#reset').onclick=()=>run(api.resetSettings);
  panel.addEventListener('keydown',e=>{if(e.key==='Enter' && e.target.type==='number') e.target.blur();});
  sync();
  setInterval(sync,350);
})(window.PACMAN,window.PacConfig);
