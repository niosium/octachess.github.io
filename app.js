(function(){
  let game = new ChessGame();
  let selected = null;        // {r,c} currently selected square
  let legalForSelected = [];  // legal moves for selected piece
  let boardFlipped = false;   // visual flip state (independent toggle from auto-flip)
  let autoFlip = true;
  let showHints = true;
  let lastMove = null;        // {from,to} for highlight
  let dragState = null;       // active drag info

  let clockEnabled = false;
  let clockSeconds = { w: 0, b: 0 };
  let clockInterval = null;
  let clockRunning = false;

  const boardEl = document.getElementById('board');
  const movelistEl = document.getElementById('movelist');
  const statusTextEl = document.getElementById('statusText');
  const statusLineEl = document.getElementById('statusLine');
  const capWhiteEl = document.getElementById('cap-white');
  const capBlackEl = document.getElementById('cap-black');
  const stripWhite = document.getElementById('strip-white');
  const stripBlack = document.getElementById('strip-black');
  const clockWhiteEl = document.getElementById('clock-white');
  const clockBlackEl = document.getElementById('clock-black');
  const boardImageLayer = document.getElementById('boardImageLayer');

  const PIECE_VALUES = {P:1,N:3,B:3,R:5,Q:9,K:0};

  function buildBoardDom(){
    boardEl.innerHTML = '';
    for (let r=0;r<8;r++){
      for (let c=0;c<8;c++){
        const sq = document.createElement('div');
        sq.className = 'sq ' + (((r+c)%2===0) ? 'light' : 'dark');
        sq.dataset.r = r; sq.dataset.c = c;
        // coordinate labels on edges
        if (c===0){
          const rk = document.createElement('span');
          rk.className='coord rank'; rk.textContent = 8-r;
          sq.appendChild(rk);
        }
        if (r===7){
          const fl = document.createElement('span');
          fl.className='coord file'; fl.textContent = FILES[c];
          sq.appendChild(fl);
        }
        boardEl.appendChild(sq);
      }
    }
  }

  function squareEl(r,c){
    return boardEl.children[r*8+c];
  }

  function render(){
    // clear dynamic classes/content (keep coord labels)
    for (let r=0;r<8;r++) for (let c=0;c<8;c++){
      const sq = squareEl(r,c);
      sq.classList.remove('hi-light','hi-dark','check');
      // remove piece + dots but keep coord spans
      Array.from(sq.querySelectorAll('.sq-piece, .move-dot')).forEach(el=>el.remove());
    }

    // last move highlight
    if (lastMove){
      [lastMove.from, lastMove.to].forEach(({r,c})=>{
        const sq = squareEl(r,c);
        sq.classList.add(((r+c)%2===0) ? 'hi-light' : 'hi-dark');
      });
    }

    // pieces
    for (let r=0;r<8;r++) for (let c=0;c<8;c++){
      const p = game.board[r][c];
      if (!p) continue;
      const sq = squareEl(r,c);
      const holder = document.createElement('div');
      holder.className = 'sq-piece' + (p.color !== game.turn ? ' not-turn' : '');
      holder.innerHTML = getPieceMarkup(p.color+p.type);
      holder.dataset.r = r; holder.dataset.c = c;
      sq.appendChild(holder);
    }

    // check highlight on king square
    if (!game.result){
      const turnColor = game.turn;
      if (game.isInCheck(turnColor)){
        const kp = game.kingPos[turnColor];
        squareEl(kp.r, kp.c).classList.add('check');
      }
    } else if (game.result.type==='checkmate'){
      const loser = game.result.winner==='w' ? 'b' : 'w';
      const kp = game.kingPos[loser];
      squareEl(kp.r, kp.c).classList.add('check');
    }

    // legal move dots
    if (selected && showHints){
      for (const m of legalForSelected){
        const sq = squareEl(m.to.r, m.to.c);
        const dot = document.createElement('div');
        dot.className = 'move-dot' + (m.capture ? ' capture' : '');
        sq.appendChild(dot);
      }
    }
    if (selected){
      squareEl(selected.r, selected.c).classList.add(((selected.r+selected.c)%2===0)?'hi-light':'hi-dark');
    }

    renderStatus();
    renderMoveList();
    renderCaptured();
    renderTurnTags();
    renderClocksDisplay();
  }

  function renderTurnTags(){
    stripWhite.classList.toggle('active', game.turn==='w' && !game.result);
    stripBlack.classList.toggle('active', game.turn==='b' && !game.result);
  }

  function renderStatus(){
    statusLineEl.classList.remove('danger');
    if (game.result){
      const r = game.result;
      if (r.type==='checkmate') statusTextEl.textContent = `Checkmate — ${r.winner==='w'?'White':'Black'} wins`;
      else if (r.type==='resign') statusTextEl.textContent = `${r.winner==='w'?'White':'Black'} wins by resignation`;
      else if (r.type==='stalemate') statusTextEl.textContent = 'Draw by stalemate';
      else if (r.type==='draw50') statusTextEl.textContent = 'Draw — 50-move rule';
      else if (r.type==='repetition') statusTextEl.textContent = 'Draw by repetition';
      else if (r.type==='insufficient') statusTextEl.textContent = 'Draw — insufficient material';
      else if (r.type==='timeout') statusTextEl.textContent = `${r.winner==='w'?'White':'Black'} wins on time`;
      statusLineEl.classList.add('danger');
      return;
    }
    const inCheck = game.isInCheck(game.turn);
    const who = game.turn==='w' ? 'White' : 'Black';
    statusTextEl.textContent = inCheck ? `${who} to move — check!` : `${who} to move`;
    if (inCheck) statusLineEl.classList.add('danger');
  }

  function pieceMiniSVG(color, type){
    return getPieceMarkup(color+type);
  }

  function renderCaptured(){
    capWhiteEl.innerHTML = '';
    capBlackEl.innerHTML = '';
    const capturedByWhite = []; // black pieces white has taken
    const capturedByBlack = [];
    for (const m of game.history){
      if (!m.captured) continue;
      if (m.color==='w') capturedByWhite.push(m.captured);
      else capturedByBlack.push(m.captured);
    }
    const order = {Q:0,R:1,B:2,N:3,P:4};
    capturedByWhite.sort((a,b)=>order[a]-order[b]);
    capturedByBlack.sort((a,b)=>order[a]-order[b]);

    const valSum = arr => arr.reduce((s,t)=>s+PIECE_VALUES[t],0);
    const wAdv = valSum(capturedByWhite) - valSum(capturedByBlack);

    capturedByWhite.forEach(t=>{
      const s = document.createElement('span');
      s.className = 'cap-chip';
      s.style.background = 'rgba(255,255,255,0.92)';
      s.innerHTML = pieceMiniSVG('b', t);
      capWhiteEl.appendChild(s);
    });
    capturedByBlack.forEach(t=>{
      const s = document.createElement('span');
      s.className = 'cap-chip';
      s.style.background = 'rgba(255,255,255,0.12)';
      s.innerHTML = pieceMiniSVG('w', t);
      capBlackEl.appendChild(s);
    });
    if (wAdv > 0){
      const tag = document.createElement('span'); tag.className='cap-adv'; tag.textContent = '+'+wAdv;
      capWhiteEl.appendChild(tag);
    } else if (wAdv < 0){
      const tag = document.createElement('span'); tag.className='cap-adv'; tag.textContent = '+'+(-wAdv);
      capBlackEl.appendChild(tag);
    }
  }

  function renderMoveList(){
    movelistEl.innerHTML = '';
    for (let i=0;i<game.history.length;i+=2){
      const num = document.createElement('div');
      num.className='mv-num'; num.textContent = (i/2+1)+'.';
      movelistEl.appendChild(num);
      const wMove = game.history[i];
      const wEl = document.createElement('div');
      wEl.className='mv-w'+(i===game.history.length-1?' current':'');
      wEl.textContent = wMove ? wMove.san : '';
      movelistEl.appendChild(wEl);
      const bMove = game.history[i+1];
      const bEl = document.createElement('div');
      bEl.className='mv-b'+(i+1===game.history.length-1?' current':'');
      bEl.textContent = bMove ? bMove.san : '';
      movelistEl.appendChild(bEl);
    }
    movelistEl.scrollTop = movelistEl.scrollHeight;
  }

  function applyBoardFlipVisual(){
    boardEl.classList.toggle('flipped', boardFlipped);
    boardImageLayer.classList.toggle('flipped', boardFlipped);
    // player strips: white strip stays bottom & upright when flipped=false;
    // when board flipped, swap which strip sits on top conceptually via rotation already handled by CSS
    // We additionally physically swap strip order in DOM when flipped so labels read correctly.
    const col = document.querySelector('.board-col');
    if (boardFlipped){
      col.insertBefore(stripWhite, document.querySelector('.board-wrap'));
      col.insertBefore(stripBlack, null);
      stripWhite.classList.add('flipped');
      stripBlack.classList.remove('flipped');
    } else {
      col.insertBefore(stripBlack, document.querySelector('.board-wrap'));
      col.insertBefore(stripWhite, null);
      stripBlack.classList.add('flipped');
      stripWhite.classList.remove('flipped');
    }
  }

  function setSelected(r,c){
    selected = {r,c};
    legalForSelected = game.legalMovesFor(r,c);
    render();
  }

  function clearSelection(){
    selected = null;
    legalForSelected = [];
    render();
  }

  function tryMoveTo(r,c){
    if (!selected) return false;
    const move = legalForSelected.find(m => m.to.r===r && m.to.c===c);
    if (!move) return false;
    if (move.promotion){
      showPromotionPicker(move);
    } else {
      commitMove(move);
    }
    return true;
  }

  function commitMove(move, promoteTo){
    const record = game.makeMove(move, promoteTo);
    lastMove = {from: move.from, to: move.to};
    clearSelection();
    if (autoFlip) {
      boardFlipped = (game.turn === 'b'); // after move, flip so the new mover's pieces sit at bottom
      applyBoardFlipVisual();
    }
    handleClockSwitch();
    render();
    if (game.result) onGameEnd();
  }

  function showPromotionPicker(move){
    const backdrop = document.getElementById('promoBackdrop');
    const opts = document.getElementById('promoOptions');
    opts.innerHTML = '';
    const color = game.turn;
    ['Q','R','B','N'].forEach(type=>{
      const div = document.createElement('div');
      div.className='promo-opt';
      div.innerHTML = pieceMiniSVG(color, type);
      div.addEventListener('click', ()=>{
        backdrop.classList.remove('show');
        commitMove(move, type);
      });
      opts.appendChild(div);
    });
    backdrop.classList.add('show');
  }

  // ---------- Interaction: click + drag ----------
  function squareFromPoint(x,y){
    const rect = boardEl.getBoundingClientRect();
    let relX = (x - rect.left) / rect.width;
    let relY = (y - rect.top) / rect.height;
    if (boardFlipped){ relX = 1-relX; relY = 1-relY; }
    const c = Math.floor(relX*8);
    const r = Math.floor(relY*8);
    if (c<0||c>7||r<0||r>7) return null;
    return {r,c};
  }

  function onSquareClick(r,c){
    if (game.result) return;
    const piece = game.board[r][c];

    if (selected){
      if (selected.r===r && selected.c===c){ clearSelection(); return; }
      const moved = tryMoveTo(r,c);
      if (moved) return;
      // not a legal destination — select new piece if it's the side to move
      if (piece && piece.color===game.turn){ setSelected(r,c); }
      else clearSelection();
      return;
    }
    if (piece && piece.color===game.turn){ setSelected(r,c); }
  }

  let pointerDownInfo = null;

  function onPointerDown(e){
    if (game.result) return;
    const target = e.target.closest('.sq-piece');
    if (!target) return;
    const r = +target.dataset.r, c = +target.dataset.c;
    const piece = game.board[r][c];
    if (!piece || piece.color !== game.turn) { onSquareClick(r,c); return; }

    e.preventDefault();
    setSelected(r,c);

    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    pointerDownInfo = {r,c, startX:clientX, startY:clientY, moved:false};

    const ghost = document.createElement('div');
    ghost.className = 'sq-piece dragging';
    ghost.innerHTML = getPieceMarkup(piece.color+piece.type);
    ghost.style.left = (clientX-32)+'px';
    ghost.style.top = (clientY-32)+'px';
    document.body.appendChild(ghost);
    dragState = {ghost, r, c};

    function move(ev){
      const cx = ev.touches ? ev.touches[0].clientX : ev.clientX;
      const cy = ev.touches ? ev.touches[0].clientY : ev.clientY;
      if (Math.abs(cx-pointerDownInfo.startX)>3 || Math.abs(cy-pointerDownInfo.startY)>3) pointerDownInfo.moved = true;
      ghost.style.left = (cx-32)+'px';
      ghost.style.top = (cy-32)+'px';
    }
    function up(ev){
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', up);
      ghost.remove();
      dragState = null;

      const cx = ev.changedTouches ? ev.changedTouches[0].clientX : ev.clientX;
      const cy = ev.changedTouches ? ev.changedTouches[0].clientY : ev.clientY;
      const target = squareFromPoint(cx,cy);

      if (!pointerDownInfo.moved){
        // treat as a click (selection already set above); do nothing more
        pointerDownInfo = null;
        return;
      }
      pointerDownInfo = null;
      if (target){
        const wasMove = tryMoveTo(target.r, target.c);
        if (!wasMove){
          // dropped on illegal square -> keep selection (don't clear), just re-render
          render();
        }
      } else {
        render();
      }
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    document.addEventListener('touchmove', move, {passive:false});
    document.addEventListener('touchend', up);
  }

  boardEl.addEventListener('mousedown', onPointerDown);
  boardEl.addEventListener('touchstart', onPointerDown, {passive:false});

  boardEl.addEventListener('click', (e)=>{
    // handle clicks on empty squares or opponent pieces (drag handler returns early for those)
    const sqDiv = e.target.closest('.sq');
    if (!sqDiv) return;
    const target = e.target.closest('.sq-piece');
    if (target) return; // already handled via pointerdown path for same-turn pieces; opponent piece clicks fall through below
    const r = +sqDiv.dataset.r, c = +sqDiv.dataset.c;
    onSquareClick(r,c);
  });
  // also allow clicking opponent piece squares (to capture by click-click)
  boardEl.addEventListener('mouseup', (e)=>{
    const target = e.target.closest('.sq-piece');
    if (!target) return;
    const r = +target.dataset.r, c = +target.dataset.c;
    const piece = game.board[r][c];
    if (piece && piece.color !== game.turn && selected){
      onSquareClick(r,c);
    }
  });

  // ---------- Clocks ----------
  function fmtClock(sec){
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec/60);
    const s = sec%60;
    return m+':'+String(s).padStart(2,'0');
  }
  function renderClocksDisplay(){
    clockWhiteEl.classList.toggle('hidden', !clockEnabled);
    clockBlackEl.classList.toggle('hidden', !clockEnabled);
    if (!clockEnabled) return;
    clockWhiteEl.textContent = fmtClock(clockSeconds.w);
    clockBlackEl.textContent = fmtClock(clockSeconds.b);
    clockWhiteEl.classList.toggle('low', clockSeconds.w<=20);
    clockBlackEl.classList.toggle('low', clockSeconds.b<=20);
    clockWhiteEl.classList.toggle('running', clockEnabled && game.turn==='w' && !game.result);
    clockBlackEl.classList.toggle('running', clockEnabled && game.turn==='b' && !game.result);
  }
  function startClockTick(){
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = setInterval(()=>{
      if (!clockEnabled || game.result) return;
      clockSeconds[game.turn] -= 1;
      if (clockSeconds[game.turn] <= 0){
        clockSeconds[game.turn] = 0;
        game.result = {type:'timeout', winner: game.turn==='w'?'b':'w'};
        render();
        onGameEnd();
        return;
      }
      renderClocksDisplay();
    }, 1000);
  }
  function handleClockSwitch(){ /* tick handles switching by reading game.turn each second */ }

  // ---------- End of game modal ----------
  function onGameEnd(){
    if (clockInterval) clearInterval(clockInterval);
    const backdrop = document.getElementById('endBackdrop');
    const icon = document.getElementById('endIcon');
    const title = document.getElementById('endTitle');
    const sub = document.getElementById('endSubtitle');
    const r = game.result;
    if (r.winner){
      icon.textContent = r.winner==='w' ? '\u265A' : '\u265A';
      title.textContent = `${r.winner==='w'?'White':'Black'} wins`;
    } else {
      icon.textContent = '\u00BD';
      title.textContent = 'Draw';
    }
    const subtitles = {
      checkmate:'by checkmate', resign:'by resignation', stalemate:'by stalemate',
      draw50:'by the 50-move rule', repetition:'by threefold repetition',
      insufficient:'insufficient material', timeout:'on time'
    };
    sub.textContent = subtitles[r.type] || '';
    backdrop.classList.add('show');
  }

  document.getElementById('endCloseBtn').addEventListener('click', ()=>{
    document.getElementById('endBackdrop').classList.remove('show');
  });
  document.getElementById('endRematchBtn').addEventListener('click', ()=>{
    document.getElementById('endBackdrop').classList.remove('show');
    startNewGame();
  });

  // ---------- Controls ----------
  function startNewGame(){
    game = new ChessGame();
    selected = null; legalForSelected = []; lastMove = null;
    boardFlipped = false;
    applyBoardFlipVisual();
    const mins = +document.getElementById('timeSelect').value;
    clockEnabled = mins > 0;
    clockSeconds = { w: mins*60, b: mins*60 };
    if (clockInterval) clearInterval(clockInterval);
    if (clockEnabled) startClockTick();
    render();
    scheduleResize();
  }

  document.getElementById('newGameBtn').addEventListener('click', openSetupModal);

  document.getElementById('flipBtn').addEventListener('click', ()=>{
    boardFlipped = !boardFlipped;
    applyBoardFlipVisual();
  });
  document.getElementById('flipBtn2').addEventListener('click', ()=>{
    boardFlipped = !boardFlipped;
    applyBoardFlipVisual();
  });

  document.getElementById('undoBtn').addEventListener('click', ()=>{
    if (game.history.length===0) return;
    document.getElementById('endBackdrop').classList.remove('show');
    const moves = game.history.slice(0, -1);
    game = ChessGame.fromHistory(moves);
    selected = null; legalForSelected = [];
    lastMove = moves.length ? {from: moves[moves.length-1].from, to: moves[moves.length-1].to} : null;
    if (autoFlip){ boardFlipped = (game.turn==='b'); applyBoardFlipVisual(); }
    if (clockEnabled && !clockInterval) startClockTick();
    render();
  });

  document.getElementById('resignBtn').addEventListener('click', ()=>{
    if (game.result) return;
    game.resign(game.turn);
    render();
    onGameEnd();
  });

  const autoFlipToggle = document.getElementById('autoFlipToggle');
  autoFlipToggle.addEventListener('click', ()=>{
    autoFlip = !autoFlip;
    autoFlipToggle.classList.toggle('on', autoFlip);
    saveSettings({ autoFlip });
  });
  const showHintsToggle = document.getElementById('showHintsToggle');
  showHintsToggle.addEventListener('click', ()=>{
    showHints = !showHints;
    showHintsToggle.classList.toggle('on', showHints);
    saveSettings({ showHints });
    render();
  });
  document.getElementById('timeSelect').addEventListener('change', (e)=>{
    saveSettings({ clockMinutes: +e.target.value });
    // takes effect on next "New game"
  });

  document.getElementById('promoBackdrop').addEventListener('click', (e)=>{
    if (e.target.id==='promoBackdrop'){
      e.target.classList.remove('show');
      clearSelection();
    }
  });

  // ---------- Unified settings: persisted across reopens via localStorage ----------
  const SETTINGS_KEY = 'passPlayChess.settings';
  const DEFAULT_SETTINGS = { whiteName:'Player 1', blackName:'Player 2', autoFlip:true, showHints:true, clockMinutes:0 };

  function loadSettings(){
    try{
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      return { ...DEFAULT_SETTINGS, ...saved };
    } catch(e){ return { ...DEFAULT_SETTINGS }; }
  }
  function saveSettings(partial){
    const current = loadSettings();
    const merged = { ...current, ...partial };
    try{ localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged)); } catch(e){ /* private mode etc. */ }
    return merged;
  }

  const nameWhiteEl = document.getElementById('name-white');
  const nameBlackEl = document.getElementById('name-black');

  function setupEditableName(el, fallback, settingsKey){
    el.addEventListener('keydown', (e)=>{
      if (e.key === 'Enter'){ e.preventDefault(); el.blur(); }
    });
    el.addEventListener('input', ()=>{
      if (el.textContent.length > 24) el.textContent = el.textContent.slice(0,24);
    });
    el.addEventListener('blur', ()=>{
      const cleaned = el.textContent.replace(/\s+/g,' ').trim();
      el.textContent = cleaned || fallback;
      saveSettings({ [settingsKey]: el.textContent });
    });
    el.addEventListener('focus', ()=>{
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
  }
  setupEditableName(nameWhiteEl, 'Player 1', 'whiteName');
  setupEditableName(nameBlackEl, 'Player 2', 'blackName');

  function applySettingsToUI(settings){
    nameWhiteEl.textContent = settings.whiteName || 'Player 1';
    nameBlackEl.textContent = settings.blackName || 'Player 2';
    autoFlip = !!settings.autoFlip;
    showHints = !!settings.showHints;
    autoFlipToggle.classList.toggle('on', autoFlip);
    showHintsToggle.classList.toggle('on', showHints);
    document.getElementById('timeSelect').value = String(settings.clockMinutes || 0);
  }

  // ---------- Responsive sizing: compute board size so everything fits the
  // viewport with no scrolling, in both side-by-side (wide) and stacked
  // (narrow/short) layouts. Row (side-by-side) layout is preferred whenever
  // it can show the full side panel without internal scrolling; we only
  // fall back to a stacked layout on genuinely narrow viewports where
  // row-layout's width becomes the bottleneck. ----------
  const appEl = document.getElementById('app');
  const sidePanelElForMeasure = document.querySelector('.side-panel');

  const HARD_STACK_WIDTH = 520; // below this, always stack regardless of height
  const MIN_BOARD = 160;
  let panelNaturalHeight = null;

  function measurePanelNaturalHeight(){
    // Temporarily release the height cap to measure the panel's natural
    // (unclamped) content height once, so we know how much room row-layout
    // needs to avoid internal scrolling. Cached after first measurement
    // since content structure doesn't change at runtime.
    const prevHeight = sidePanelElForMeasure.style.height;
    const prevMaxHeight = sidePanelElForMeasure.style.maxHeight;
    sidePanelElForMeasure.style.height = 'auto';
    sidePanelElForMeasure.style.maxHeight = 'none';
    const h = sidePanelElForMeasure.scrollHeight;
    sidePanelElForMeasure.style.height = prevHeight;
    sidePanelElForMeasure.style.maxHeight = prevMaxHeight;
    return h;
  }

  function recomputeBoardSize(){
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const stripH = stripWhite.getBoundingClientRect().height || 44;
    const colGap = 8;     // approximate .board-col gap at current clamp scale
    const outerPad = 16;  // approximate #app padding budget on each axis

    if (panelNaturalHeight === null) panelNaturalHeight = measurePanelNaturalHeight();

    // Candidate A: row layout (board beside side panel)
    const sidePanelW = Math.min(240, Math.max(180, vw*0.18));
    const rowAvailH = vh - outerPad - (stripH*2) - (colGap*2);
    const rowAvailW = vw - outerPad - sidePanelW - 18;
    const rowSize = Math.min(rowAvailH, rowAvailW);

    // Candidate B: stacked layout (board above a height-capped side panel)
    const sidePanelMaxH = Math.min(200, vh*0.26);
    const stackAvailW = vw - outerPad;
    const stackAvailH = vh - outerPad - (stripH*2) - (colGap*2) - sidePanelMaxH - 8;
    const stackSize = Math.min(stackAvailW, stackAvailH);

    const mustStack = vw <= HARD_STACK_WIDTH;
    // Row layout is comfortable if its board (== side panel height in row
    // mode) is tall enough to show the panel's full content without
    // internal scrolling.
    const rowIsComfortable = rowSize >= panelNaturalHeight;
    const useStacked = mustStack || (!rowIsComfortable && stackSize > rowSize);

    appEl.classList.toggle('stacked-layout', useStacked);
    const chosen = useStacked ? stackSize : rowSize;
    const size = Math.max(MIN_BOARD, chosen);
    document.documentElement.style.setProperty('--board-size', size+'px');
  }

  let resizeRaf = null;
  function scheduleResize(){
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(()=>{
      recomputeBoardSize();
      // strip height can change after the first measurement (e.g. font load,
      // clock visibility toggle) so do a quick second pass next frame.
      requestAnimationFrame(recomputeBoardSize);
    });
  }
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  if (window.visualViewport){
    window.visualViewport.addEventListener('resize', scheduleResize);
  }

  // ---------- Startup setup modal ----------
  const setupBackdrop = document.getElementById('setupBackdrop');
  const setupWhiteInput = document.getElementById('setupWhiteName');
  const setupBlackInput = document.getElementById('setupBlackName');
  const setupAutoFlipToggle = document.getElementById('setupAutoFlipToggle');
  const setupShowHintsToggle = document.getElementById('setupShowHintsToggle');
  const setupTimeSelect = document.getElementById('setupTimeSelect');
  const setupStartBtn = document.getElementById('setupStartBtn');

  let setupAutoFlip = true;
  let setupShowHints = true;

  function openSetupModal(){
    const s = loadSettings();
    setupWhiteInput.value = s.whiteName || '';
    setupBlackInput.value = s.blackName || '';
    setupAutoFlip = !!s.autoFlip;
    setupShowHints = !!s.showHints;
    setupAutoFlipToggle.classList.toggle('on', setupAutoFlip);
    setupShowHintsToggle.classList.toggle('on', setupShowHints);
    setupTimeSelect.value = String(s.clockMinutes || 0);
    setupBackdrop.classList.add('show');
    setTimeout(()=> setupWhiteInput.focus({preventScroll:true}), 50);
  }

  setupAutoFlipToggle.addEventListener('click', ()=>{
    setupAutoFlip = !setupAutoFlip;
    setupAutoFlipToggle.classList.toggle('on', setupAutoFlip);
  });
  setupShowHintsToggle.addEventListener('click', ()=>{
    setupShowHints = !setupShowHints;
    setupShowHintsToggle.classList.toggle('on', setupShowHints);
  });

  function commitSetupAndStart(){
    const whiteName = setupWhiteInput.value.replace(/\s+/g,' ').trim().slice(0,24) || 'Player 1';
    const blackName = setupBlackInput.value.replace(/\s+/g,' ').trim().slice(0,24) || 'Player 2';
    const clockMinutes = +setupTimeSelect.value;
    const settings = saveSettings({
      whiteName, blackName,
      autoFlip: setupAutoFlip,
      showHints: setupShowHints,
      clockMinutes,
    });
    applySettingsToUI(settings);
    setupBackdrop.classList.remove('show');
    startNewGame();
    scheduleResize();
  }
  setupStartBtn.addEventListener('click', commitSetupAndStart);
  [setupWhiteInput, setupBlackInput].forEach(input=>{
    input.addEventListener('keydown', (e)=>{
      if (e.key === 'Enter'){ e.preventDefault(); commitSetupAndStart(); }
    });
  });

  // ---------- Init ----------
  function applyBoardImage(){
    if (CUSTOM_BOARD_URL){
      boardImageLayer.innerHTML = `<img src="${CUSTOM_BOARD_URL}" alt="board">`;
      boardEl.classList.add('using-board-image');
    }
  }

  buildBoardDom();
  applyBoardFlipVisual();
  applySettingsToUI(loadSettings());
  recomputeBoardSize();
  render(); // render immediately with built-in SVG art so the board is never blank
  openSetupModal();

  ASSET_READY.then(()=>{
    applyBoardImage();
    render(); // re-render once to swap in any custom piece/board images that were found
  });
})();
