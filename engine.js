// Chess engine: board state, legal move generation, game-end detection.
// Board is an 8x8 array, row 0 = rank 8 (top, black's back rank as stored),
// row 7 = rank 1 (white's back rank). Files a-h map to columns 0-7.
// Internal squares are {r,c}. Algebraic helpers convert for display.

const FILES = ['a','b','c','d','e','f','g','h'];

function sqName(r,c){ return FILES[c] + (8 - r); }
function inBounds(r,c){ return r>=0 && r<8 && c>=0 && c<8; }

function initialBoard(){
  const b = Array.from({length:8}, () => Array(8).fill(null));
  const back = ['R','N','B','Q','K','B','N','R'];
  for (let c=0;c<8;c++){
    b[0][c] = {type: back[c], color:'b'};
    b[1][c] = {type:'P', color:'b'};
    b[6][c] = {type:'P', color:'w'};
    b[7][c] = {type: back[c], color:'w'};
  }
  return b;
}

class ChessGame {
  constructor(){
    this.board = initialBoard();
    this.turn = 'w';
    this.history = [];          // list of move objects (for display + undo)
    this.stateStack = [];       // snapshots for undo
    this.castling = { wK:true, wQ:true, bK:true, bQ:true };
    this.epTarget = null;       // {r,c} square a pawn can capture en-passant onto
    this.halfmoveClock = 0;     // for 50-move rule
    this.positionCounts = new Map();
    this.kingPos = { w:{r:7,c:4}, b:{r:0,c:4} };
    this.result = null;         // null | {type:'checkmate'|'stalemate'|'draw50'|'repetition'|'insufficient'|'resign', winner}
    this._recordPosition();
  }

  clone(){
    const g = new ChessGame.__bare();
    g.board = this.board.map(row => row.map(cell => cell ? {...cell} : null));
    g.turn = this.turn;
    g.castling = {...this.castling};
    g.epTarget = this.epTarget ? {...this.epTarget} : null;
    g.kingPos = { w:{...this.kingPos.w}, b:{...this.kingPos.b} };
    g.halfmoveClock = this.halfmoveClock;
    return g;
  }

  _recordPosition(){
    const key = this._positionKey();
    this.positionCounts.set(key, (this.positionCounts.get(key)||0)+1);
  }

  _positionKey(){
    let s = '';
    for (let r=0;r<8;r++) for (let c=0;c<8;c++){
      const p = this.board[r][c];
      s += p ? p.color+p.type : '.';
    }
    s += '|'+this.turn+'|'+JSON.stringify(this.castling)+'|'+(this.epTarget?sqName(this.epTarget.r,this.epTarget.c):'-');
    return s;
  }

  pieceAt(r,c){ return this.board[r][c]; }

  // ---------- Attack detection ----------
  isSquareAttacked(r, c, byColor, board = this.board){
    // Pawn attacks
    const dir = byColor === 'w' ? -1 : 1; // white pawns attack upward (toward row-1), since white moves from row7->row0... wait set below
    // white pawns move from high row (7) to low row (0) visually? We stored white back rank at row7, so white advances toward row0.
    const pawnDir = byColor === 'w' ? -1 : 1;
    for (const dc of [-1,1]){
      const pr = r - pawnDir, pc = c - dc;
      if (inBounds(pr,pc)){
        const p = board[pr][pc];
        if (p && p.color===byColor && p.type==='P') return true;
      }
    }
    // Knight attacks
    const knightDeltas = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
    for (const [dr,dc] of knightDeltas){
      const nr=r+dr, nc=c+dc;
      if (inBounds(nr,nc)){
        const p = board[nr][nc];
        if (p && p.color===byColor && p.type==='N') return true;
      }
    }
    // King attacks
    for (let dr=-1; dr<=1; dr++) for (let dc=-1; dc<=1; dc++){
      if (dr===0 && dc===0) continue;
      const nr=r+dr, nc=c+dc;
      if (inBounds(nr,nc)){
        const p = board[nr][nc];
        if (p && p.color===byColor && p.type==='K') return true;
      }
    }
    // Sliding pieces: rook/queen (straight), bishop/queen (diagonal)
    const rookDirs = [[1,0],[-1,0],[0,1],[0,-1]];
    for (const [dr,dc] of rookDirs){
      let nr=r+dr, nc=c+dc;
      while (inBounds(nr,nc)){
        const p = board[nr][nc];
        if (p){
          if (p.color===byColor && (p.type==='R'||p.type==='Q')) return true;
          break;
        }
        nr+=dr; nc+=dc;
      }
    }
    const bishopDirs = [[1,1],[1,-1],[-1,1],[-1,-1]];
    for (const [dr,dc] of bishopDirs){
      let nr=r+dr, nc=c+dc;
      while (inBounds(nr,nc)){
        const p = board[nr][nc];
        if (p){
          if (p.color===byColor && (p.type==='B'||p.type==='Q')) return true;
          break;
        }
        nr+=dr; nc+=dc;
      }
    }
    return false;
  }

  isInCheck(color, board = this.board, kingPos = this.kingPos){
    const k = kingPos[color];
    return this.isSquareAttacked(k.r, k.c, color==='w'?'b':'w', board);
  }

  // ---------- Pseudo-legal move generation (per piece) ----------
  _pseudoMovesFor(r, c, board = this.board, castling = this.castling, epTarget = this.epTarget){
    const piece = board[r][c];
    if (!piece) return [];
    const moves = [];
    const color = piece.color;
    const enemy = color==='w' ? 'b' : 'w';

    const push = (nr,nc,flags={}) => {
      if (!inBounds(nr,nc)) return;
      const target = board[nr][nc];
      if (target && target.color===color) return;
      moves.push({from:{r,c}, to:{r:nr,c:nc}, capture: !!target, ...flags});
    };

    if (piece.type === 'P'){
      const dir = color==='w' ? -1 : 1;
      const startRow = color==='w' ? 6 : 1;
      const promoRow = color==='w' ? 0 : 7;
      const oneR = r+dir;
      if (inBounds(oneR,c) && !board[oneR][c]){
        if (oneR===promoRow) moves.push({from:{r,c}, to:{r:oneR,c}, promotion:true});
        else moves.push({from:{r,c}, to:{r:oneR,c}});
        const twoR = r+2*dir;
        if (r===startRow && !board[twoR][c]){
          moves.push({from:{r,c}, to:{r:twoR,c}, doubleStep:true});
        }
      }
      for (const dc of [-1,1]){
        const nr=r+dir, nc=c+dc;
        if (!inBounds(nr,nc)) continue;
        const target = board[nr][nc];
        if (target && target.color===enemy){
          if (nr===promoRow) moves.push({from:{r,c}, to:{r:nr,c:nc}, capture:true, promotion:true});
          else moves.push({from:{r,c}, to:{r:nr,c:nc}, capture:true});
        } else if (epTarget && epTarget.r===nr && epTarget.c===nc){
          moves.push({from:{r,c}, to:{r:nr,c:nc}, capture:true, enPassant:true});
        }
      }
    } else if (piece.type === 'N'){
      const deltas = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
      for (const [dr,dc] of deltas) push(r+dr,c+dc);
    } else if (piece.type === 'B' || piece.type === 'R' || piece.type === 'Q'){
      let dirs = [];
      if (piece.type==='B') dirs=[[1,1],[1,-1],[-1,1],[-1,-1]];
      else if (piece.type==='R') dirs=[[1,0],[-1,0],[0,1],[0,-1]];
      else dirs=[[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
      for (const [dr,dc] of dirs){
        let nr=r+dr, nc=c+dc;
        while (inBounds(nr,nc)){
          const target = board[nr][nc];
          if (!target){ moves.push({from:{r,c}, to:{r:nr,c:nc}}); }
          else { if (target.color===enemy) moves.push({from:{r,c}, to:{r:nr,c:nc}, capture:true}); break; }
          nr+=dr; nc+=dc;
        }
      }
    } else if (piece.type === 'K'){
      for (let dr=-1; dr<=1; dr++) for (let dc=-1; dc<=1; dc++){
        if (dr===0 && dc===0) continue;
        push(r+dr,c+dc);
      }
      // Castling
      const row = color==='w' ? 7 : 0;
      if (r===row && c===4){
        const kFlag = color==='w' ? 'wK' : 'bK';
        const qFlag = color==='w' ? 'wQ' : 'bQ';
        if (castling[kFlag] && !board[row][5] && !board[row][6] && board[row][7] && board[row][7].type==='R' && board[row][7].color===color){
          if (!this.isSquareAttacked(row,4,enemy,board) && !this.isSquareAttacked(row,5,enemy,board) && !this.isSquareAttacked(row,6,enemy,board)){
            moves.push({from:{r,c}, to:{r:row,c:6}, castle:'K'});
          }
        }
        if (castling[qFlag] && !board[row][3] && !board[row][2] && !board[row][1] && board[row][0] && board[row][0].type==='R' && board[row][0].color===color){
          if (!this.isSquareAttacked(row,4,enemy,board) && !this.isSquareAttacked(row,3,enemy,board) && !this.isSquareAttacked(row,2,enemy,board)){
            moves.push({from:{r,c}, to:{r:row,c:2}, castle:'Q'});
          }
        }
      }
    }
    return moves;
  }

  // Apply a move to a (possibly cloned) board/state set, returning nothing — mutates in place.
  // Used both for real moves and for legality-checking simulations.
  _applyMoveRaw(move, board, castling, kingPos, epTargetRef){
    const piece = board[move.from.r][move.from.c];
    const color = piece.color;
    let captured = null;

    if (move.enPassant){
      const capRow = color==='w' ? move.to.r+1 : move.to.r-1;
      captured = board[capRow][move.to.c];
      board[capRow][move.to.c] = null;
    } else if (move.capture){
      captured = board[move.to.r][move.to.c];
    }

    board[move.from.r][move.from.c] = null;
    board[move.to.r][move.to.c] = move.promotion ? {type: move.promoteTo || 'Q', color} : piece;

    if (move.castle){
      const row = move.from.r;
      if (move.castle==='K'){
        board[row][5] = board[row][7];
        board[row][7] = null;
      } else {
        board[row][3] = board[row][0];
        board[row][0] = null;
      }
    }

    if (piece.type==='K'){
      kingPos[color] = {r: move.to.r, c: move.to.c};
    }

    // update castling rights
    if (piece.type==='K'){
      if (color==='w'){ castling.wK=false; castling.wQ=false; } else { castling.bK=false; castling.bQ=false; }
    }
    if (piece.type==='R'){
      if (color==='w' && move.from.r===7 && move.from.c===0) castling.wQ=false;
      if (color==='w' && move.from.r===7 && move.from.c===7) castling.wK=false;
      if (color==='b' && move.from.r===0 && move.from.c===0) castling.bQ=false;
      if (color==='b' && move.from.r===0 && move.from.c===7) castling.bK=false;
    }
    // if a rook gets captured on its home square, lose that right too
    if (captured && captured.type==='R'){
      if (move.to.r===7 && move.to.c===0) castling.wQ=false;
      if (move.to.r===7 && move.to.c===7) castling.wK=false;
      if (move.to.r===0 && move.to.c===0) castling.bQ=false;
      if (move.to.r===0 && move.to.c===7) castling.bK=false;
    }

    // en passant target update
    epTargetRef.value = null;
    if (move.doubleStep){
      const midRow = (move.from.r + move.to.r)/2;
      epTargetRef.value = {r: midRow, c: move.from.c};
    }

    return captured;
  }

  // Generate fully legal moves for the piece at r,c (filters out moves leaving own king in check)
  legalMovesFor(r,c){
    const piece = this.board[r][c];
    if (!piece || piece.color !== this.turn) return [];
    const pseudo = this._pseudoMovesFor(r,c);
    const legal = [];
    for (const m of pseudo){
      const boardCopy = this.board.map(row => row.map(cell => cell ? {...cell} : null));
      const castlingCopy = {...this.castling};
      const kingPosCopy = { w:{...this.kingPos.w}, b:{...this.kingPos.b} };
      const epRef = {value:null};
      this._applyMoveRaw(m, boardCopy, castlingCopy, kingPosCopy, epRef);
      if (!this.isInCheck(piece.color, boardCopy, kingPosCopy)){
        legal.push(m);
      }
    }
    return legal;
  }

  allLegalMoves(color = this.turn){
    const moves = [];
    for (let r=0;r<8;r++) for (let c=0;c<8;c++){
      const p = this.board[r][c];
      if (p && p.color===color){
        moves.push(...this.legalMovesFor(r,c));
      }
    }
    return moves;
  }

  // ---------- Make a real move (mutates game state, records history) ----------
  makeMove(move, promoteTo){
    const piece = this.board[move.from.r][move.from.c];
    const movingColor = piece.color;
    const fullMove = {...move};
    if (move.promotion) fullMove.promoteTo = promoteTo || 'Q';

    const epRef = {value:null};
    const beforeBoardSnapshot = this.board.map(row => row.map(cell => cell ? {...cell} : null));
    const captured = this._applyMoveRaw(fullMove, this.board, this.castling, this.kingPos, epRef);
    this.epTarget = epRef.value;

    // halfmove clock (50-move rule): reset on pawn move or capture
    if (piece.type==='P' || fullMove.capture) this.halfmoveClock = 0;
    else this.halfmoveClock++;

    this.turn = movingColor==='w' ? 'b' : 'w';

    const giverColor = movingColor;
    const opponentColor = this.turn;
    const inCheck = this.isInCheck(opponentColor);
    const oppMoves = this.allLegalMoves(opponentColor);
    const isMate = inCheck && oppMoves.length===0;
    const isStalemate = !inCheck && oppMoves.length===0;

    const record = {
      ...fullMove,
      piece: piece.type,
      color: movingColor,
      captured: captured ? captured.type : null,
      san: this._toSAN(fullMove, piece, captured, inCheck, isMate, beforeBoardSnapshot),
      check: inCheck,
      mate: isMate,
    };
    this.history.push(record);
    this._recordPosition();

    if (isMate){
      this.result = {type:'checkmate', winner: giverColor};
    } else if (isStalemate){
      this.result = {type:'stalemate', winner:null};
    } else if (this.halfmoveClock >= 100){ // 50 full moves = 100 halfmoves
      this.result = {type:'draw50', winner:null};
    } else if (this.positionCounts.get(this._positionKey()) >= 3){
      this.result = {type:'repetition', winner:null};
    } else if (this._insufficientMaterial()){
      this.result = {type:'insufficient', winner:null};
    }

    return record;
  }

  _insufficientMaterial(){
    const pieces = [];
    for (let r=0;r<8;r++) for (let c=0;c<8;c++){
      const p = this.board[r][c];
      if (p) pieces.push(p);
    }
    if (pieces.length > 4) return false;
    const nonKings = pieces.filter(p => p.type !== 'K');
    if (nonKings.length === 0) return true; // K vs K
    if (nonKings.length === 1 && (nonKings[0].type==='B' || nonKings[0].type==='N')) return true; // K+minor vs K
    if (nonKings.length === 2 && nonKings.every(p=>p.type==='B')){
      // K+B vs K+B same color bishops (same square color) => draw
      // find bishop squares
      const bishopSquares = [];
      for (let r=0;r<8;r++) for (let c=0;c<8;c++){
        const p = this.board[r][c];
        if (p && p.type==='B') bishopSquares.push((r+c)%2);
      }
      if (bishopSquares.length===2 && bishopSquares[0]===bishopSquares[1]) return true;
    }
    return false;
  }

  resign(color){
    this.result = {type:'resign', winner: color==='w'?'b':'w'};
  }

  // ---------- SAN (algebraic notation) ----------
  _toSAN(move, piece, captured, inCheck, isMate, boardBefore){
    if (move.castle === 'K') return isMate ? 'O-O#' : (inCheck ? 'O-O+' : 'O-O');
    if (move.castle === 'Q') return isMate ? 'O-O-O#' : (inCheck ? 'O-O-O+' : 'O-O-O');

    const destName = sqName(move.to.r, move.to.c);
    let s = '';
    if (piece.type === 'P'){
      if (move.capture){
        s = FILES[move.from.c] + 'x' + destName;
      } else {
        s = destName;
      }
      if (move.promotion){
        s += '=' + (move.promoteTo || 'Q');
      }
    } else {
      // disambiguation: check if another same-type piece of same color could move to same square
      const letter = piece.type;
      let needFile=false, needRank=false, ambiguous=false;
      for (let r=0;r<8;r++) for (let c=0;c<8;c++){
        if (r===move.from.r && c===move.from.c) continue;
        const p = boardBefore[r][c];
        if (p && p.color===piece.color && p.type===piece.type){
          const otherMoves = this._pseudoMovesFor(r,c,boardBefore);
          if (otherMoves.some(m=>m.to.r===move.to.r && m.to.c===move.to.c)){
            ambiguous = true;
            if (c===move.from.c) needRank = true; else needFile = true;
          }
        }
      }
      let disambig = '';
      if (ambiguous){
        if (needFile && !needRank) disambig = FILES[move.from.c];
        else if (needRank && !needFile) disambig = String(8-move.from.r);
        else disambig = FILES[move.from.c] + String(8-move.from.r);
      }
      s = letter + disambig + (move.capture ? 'x' : '') + destName;
    }
    if (isMate) s += '#';
    else if (inCheck) s += '+';
    return s;
  }

  // ---------- Undo ----------
  // We implement undo by replaying history minus the last move (simplest correct approach
  // given the small search space of a single game).
  static fromHistory(moves){
    const g = new ChessGame();
    for (const m of moves){
      const fresh = g.legalMovesFor(m.from.r, m.from.c).find(mm =>
        mm.to.r===m.to.r && mm.to.c===m.to.c && !!mm.castle===!!m.castle && !!mm.enPassant===!!m.enPassant
      );
      if (fresh) g.makeMove(fresh, m.promoteTo);
    }
    return g;
  }
}
ChessGame.__bare = function(){};
ChessGame.__bare.prototype = ChessGame.prototype;
