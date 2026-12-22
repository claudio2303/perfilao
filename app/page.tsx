'use client';

import { useEffect, useState } from 'react';

type Player = { id: string; name: string; color: string; position: number; skipNext?: boolean };
type Room = {
  code: string;
  mode: 'tv' | 'phones' | 'shared';
  format: 'ball' | 'tree' | 'pool';
  hostId: string;
  viewerIsHost?: boolean;
  phase: 'lobby' | 'playing' | 'winner';
  players: Player[];
  turnIndex: number;
  readerId?: string;
  cardRevealed: boolean;
  selectedClues: number[];
  revealedClues: number[];
  card: { id: string; category: string; answer?: string; clues: string[]; effect?: { type: 'skip' | 'move'; target: 'chosen'; tipNumber: number; label: string; direction?: 'forward' | 'back'; amount?: number } } | null;
  winnerId?: string;
};

const icons: Record<string, string> = { Coisa: '◆', Pessoa: '♟', Lugar: '⌂', Ano: '1', Animal: '♞', Profissão: '▣', Comida: '◉' };
const colors = ['#ff6b57', '#ffc857', '#38b6ff', '#7bd88f', '#9b79ff', '#ff78a8', '#20c7b8'];
const pawnEmojis = ['🦊', '🐸', '🐱', '🐻', '🐼', '🐵', '🦁'];
const loopSizes = [52, 42, 30, 16, 5];

function usedCardsKey(roomCode: string) {
  return `perfil-used-cards-${roomCode}`;
}

function getUsedCardIds(roomCode: string) {
  const stored = localStorage.getItem(usedCardsKey(roomCode));
  if (!stored) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.warn(`Removing invalid used-card history for room ${roomCode}.`);
    localStorage.removeItem(usedCardsKey(roomCode));
    return [];
  }
}

function storeUsedCardId(roomCode: string, cardId: string) {
  const used = getUsedCardIds(roomCode);
  if (!used.includes(cardId)) localStorage.setItem(usedCardsKey(roomCode), JSON.stringify([...used, cardId]));
}

function trackPosition(number: number, format: Room['format']) {
  const index = number - 1;
  if (format === 'tree') {
    const rowSizes = [3, 5, 8, 11, 14, 16, 16, 16, 16, 14, 11, 8, 7];
    const widths = [8, 20, 36, 52, 72, 88, 96, 98, 92, 82, 66, 48, 30];
    let start = 0;
    let row = 0;
    while (row < rowSizes.length - 1 && index >= start + rowSizes[row]) {
      start += rowSizes[row];
      row += 1;
    }
    const end = start + rowSizes[row];
    const count = end - start;
    const column = index - start;
    const width = widths[row];
    const across = count <= 1 ? 0.5 : column / (count - 1);
    const left = 50 - width / 2 + width * (row % 2 ? 1 - across : across);
    return { left: `${left}%`, top: `${7 + row * 6.2}%` };
  }
  let ringStart = 0;
  let ring = 0;
  while (ring < loopSizes.length - 1 && index >= ringStart + loopSizes[ring]) {
    ringStart += loopSizes[ring];
    ring += 1;
  }
  const ringCount = loopSizes[ring];
  const angle = ((index - ringStart) / ringCount) * Math.PI * 2 - Math.PI / 2;
  const radius = [43, 33, 23, 13, 3.5][ring];
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const x = format === 'pool'
    ? Math.sign(cosine) * Math.sqrt(Math.abs(cosine)) * radius
    : cosine * radius;
  const y = format === 'pool'
    ? Math.sign(sine) * Math.sqrt(Math.abs(sine)) * radius
    : sine * radius;
  return {
    left: `${50 + x}%`,
    top: `${50 + y}%`,
  };
}

function trackStartPosition(format: Room['format']) {
  if (format === 'tree') return { left: '50%', top: '3.5%' };
  const angle = -Math.PI / 2 - (2 * Math.PI) / loopSizes[0];
  const radius = 43;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const x = format === 'pool'
    ? Math.sign(cosine) * Math.sqrt(Math.abs(cosine)) * radius
    : cosine * radius;
  const y = format === 'pool'
    ? Math.sign(sine) * Math.sqrt(Math.abs(sine)) * radius
    : sine * radius;
  return { left: `${50 + x}%`, top: `${50 + y}%` };
}

function trackPath(format: Room['format']) {
  const start = trackStartPosition(format);
  const points = [
    start,
    ...Array.from({ length: 145 }, (_, index) => trackPosition(index + 1, format)),
  ];
  return points.map((position, index) => {
    const left = Number.parseFloat(position.left) * 10;
    const top = Number.parseFloat(position.top) * 10;
    return `${index === 0 ? 'M' : 'L'} ${left.toFixed(2)} ${top.toFixed(2)}`;
  }).join(' ');
}

function Board({ room }: { room: Room }) {
  const renderPawns = (position: number) => room.players
    .filter((player) => player.position === position)
    .map((player, pawnIndex, playersOnSpace) => {
      const playerIndex = room.players.findIndex((entry) => entry.id === player.id);
      return <i className="pawn" key={player.id} style={{ '--pawn': player.color, '--pawn-offset': `${(pawnIndex - (playersOnSpace.length - 1) / 2) * 12}px` } as React.CSSProperties} title={player.name}>
        <span>{pawnEmojis[playerIndex % pawnEmojis.length]}</span>
      </i>;
    });

  return <div className={`board board-${room.format || 'ball'}`}>
    <svg className="track-line" viewBox="0 0 1000 1000" aria-hidden="true"><path d={trackPath(room.format)} /></svg>
    <div className="track-start-space" aria-label="Casa 0, início" style={trackStartPosition(room.format)}>
      <b className="start-label">INÍCIO · 0</b>
      {renderPawns(0)}
    </div>
    {Array.from({ length: 145 }, (_, index) => index + 1).map((number) =>
      <div className={`track-space ${number === 145 ? 'finish' : ''}`} key={number} aria-label={`Casa ${number}`} style={trackPosition(number, room.format)}>
        {number === 145 && <b className="finish-label">CHEGADA</b>}
        {renderPawns(number)}
      </div>,
    )}
  </div>;
}

export default function Page() {
  const [screen, setScreen] = useState<'home' | 'mode' | 'setup' | 'join' | 'game' | 'tv'>('home');
  const [room, setRoom] = useState<Room | null>(null);
  const [me, setMe] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [tvView, setTvView] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'tv' | 'phones' | 'shared'>('phones');
  const [format, setFormat] = useState<'ball' | 'tree' | 'pool'>('ball');
  const [setupPlayers, setSetupPlayers] = useState([{ name: 'Jogador 1', color: colors[0] }, { name: 'Jogador 2', color: colors[1] }]);
  const [winnerId, setWinnerId] = useState('');
  const [effectTargetId, setEffectTargetId] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedTv, setCopiedTv] = useState(false);

  useEffect(() => {
    const playerId = localStorage.getItem('perfil-player') || crypto.randomUUID();
    localStorage.setItem('perfil-player', playerId);
    setMe(playerId);
    const queryCode = new URLSearchParams(window.location.search).get('room')?.toUpperCase();
    const isTvView = new URLSearchParams(window.location.search).get('view') === 'tv';
    setTvView(isTvView);
    const savedCode = queryCode || localStorage.getItem('perfil-room');
    if (isTvView) setScreen('tv');
    if (!savedCode) return;
    setCode(savedCode);
    const token = localStorage.getItem(`perfil-token-${savedCode}`) || '';
    setAccessToken(token);
    void (async () => {
      const response = await fetch(`/api/rooms?code=${savedCode}&token=${encodeURIComponent(token)}`);
      const result = await response.json();
      if (result.room && isTvView) {
        setRoom(result.room);
      } else if (result.room && token) {
        setRoom(result.room);
        setScreen('game');
      } else if (queryCode) {
        setScreen('join');
        if (!result.room) setError(result.error || 'Não foi possível reconectar à sala.');
      } else if (!token) {
        setScreen('join');
      }
    })();
  }, []);

  useEffect(() => {
    if (room?.code) {
      const url = new URL(window.location.href);
      url.searchParams.set('room', room.code);
      window.history.replaceState(null, '', url);
    }
  }, [room?.code]);

  useEffect(() => {
    if (!tvView && room?.phase === 'playing' && room.card?.id) storeUsedCardId(room.code, room.card.id);
  }, [room?.code, room?.phase, room?.card?.id, tvView]);

  useEffect(() => {
    if (!room || !me) return;
    let active = true;
    let refreshing = false;
    let realtimeConnected = false;

    const refreshRoom = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const response = await fetch(`/api/rooms?code=${room.code}&token=${encodeURIComponent(accessToken)}`, {
          cache: 'no-store',
        });
        const result = await response.json();
        if (!active) return;
        if (!result.room && tvView) {
          setRoom(null);
          setError(result.error || 'Não foi possível encontrar a sala.');
        } else if (result.room && !tvView && !result.room.players.some((player: Player) => player.id === me)) {
          localStorage.removeItem(`perfil-token-${room.code}`);
          if (localStorage.getItem('perfil-room') === room.code) localStorage.removeItem('perfil-room');
          setRoom(null);
          setAccessToken('');
          setError('Você foi removido desta sala pelo anfitrião.');
          setScreen('home');
        } else if (result.room) {
          setRoom(result.room);
        }
      } catch (refreshError) {
        if (active) setError(refreshError instanceof Error ? refreshError.message : 'Não foi possível atualizar a sala.');
      } finally {
        refreshing = false;
      }
    };

    let removeRealtimeChannel: (() => void) | undefined;
    void import('../lib/supabase-browser').then(({ getSupabaseBrowserClient }) => {
      if (!active) return;
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      const channel = supabase.channel(`perfilao:room:${room.code}`, {
        config: { broadcast: { self: false } },
      }).on('broadcast', { event: 'room-updated' }, () => {
        void refreshRoom();
      }).subscribe((status) => {
        realtimeConnected = status === 'SUBSCRIBED';
        if (realtimeConnected) void refreshRoom();
      });
      removeRealtimeChannel = () => { void supabase.removeChannel(channel); };
    }).catch((subscriptionError: unknown) => {
      if (active) setError(subscriptionError instanceof Error ? subscriptionError.message : 'Não foi possível conectar à atualização em tempo real.');
    });

    const fallback = setInterval(() => {
      if (!realtimeConnected && document.visibilityState === 'visible') void refreshRoom();
    }, 15000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refreshRoom();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      clearInterval(fallback);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      removeRealtimeChannel?.();
    };
  }, [room?.code, accessToken, me, tvView]);

  useEffect(() => {
    if (winnerId && room && !room.players.some((player) => player.id === winnerId)) setWinnerId('');
    if (effectTargetId && room && !room.players.some((player) => player.id === effectTargetId)) setEffectTargetId('');
  }, [room, winnerId, effectTargetId]);

  async function api(body: Record<string, string | number | string[] | null | undefined>) {
    setError('');
    const response = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, token: accessToken || undefined }),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error || 'Não foi possível atualizar a partida.');
      return null;
    }
    if (result.room) {
      setRoom(result.room);
      localStorage.setItem('perfil-room', result.room.code);
      const url = new URL(window.location.href);
      url.searchParams.set('room', result.room.code);
      window.history.replaceState(null, '', url);
    }
    const token = result.hostToken || (mode !== 'shared' ? result.accessToken : undefined);
    if (token && result.room) {
      setAccessToken(token);
      localStorage.setItem(`perfil-token-${result.room.code}`, token);
    }
    return result.room as Room | null;
  }

  async function createRoom() {
    const created = await api({ action: 'create', hostId: me, mode, format });
    if (!created) return;
    const players = mode === 'shared' ? setupPlayers : [setupPlayers[0]];
    for (let index = 0; index < players.length; index += 1) {
      const id = index === 0 ? me : crypto.randomUUID();
      await api({ action: 'join', code: created.code, playerId: id, name: players[index].name });
    }
    const token = localStorage.getItem(`perfil-token-${created.code}`) || '';
    const response = await fetch(`/api/rooms?code=${created.code}&token=${encodeURIComponent(token)}`);
    const result = await response.json();
    if (result.room) {
      setRoom(result.room);
      setScreen('game');
    }
  }

  async function joinRoom() {
    const joined = await api({ action: 'join', code, playerId: me, name: name || 'Jogador' });
    if (joined) setScreen('game');
  }

  async function revealCard() {
    await api({ action: 'reveal', code: room?.code, playerId: me });
  }

  async function chooseClue(tipNumber: number) {
    await api({ action: 'choose-clue', code: room?.code, playerId: me, tipNumber });
  }

  async function startGame() {
    await api({ action: 'start', code: room?.code, playerId: me, usedCardIds: getUsedCardIds(room?.code || '') });
  }

  async function replaceCard() {
    if (!room?.card) return;
    const updated = await api({
      action: 'replace-card',
      code: room.code,
      playerId: me,
      usedCardIds: [...getUsedCardIds(room.code), room.card.id],
    });
    if (updated) {
      setWinnerId('');
      setEffectTargetId('');
    }
  }

  async function copyRoomLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?room=${room?.code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : 'Não foi possível copiar o link.');
    }
  }

  async function copyTvLink() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', room?.code || '');
      url.searchParams.set('view', 'tv');
      await navigator.clipboard.writeText(url.toString());
      setCopiedTv(true);
      window.setTimeout(() => setCopiedTv(false), 1800);
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : 'Não foi possível copiar o link da TV.');
    }
  }

  async function removeParticipant(player: Player) {
    if (!room || !window.confirm(`Remover ${player.name} da sala?`)) return;
    await api({
      action: 'remove-player',
      code: room.code,
      playerId: me,
      targetPlayerId: player.id,
    });
  }

  async function leaveRoom() {
    if (!room) return;
    const message = room.hostId === me
      ? 'Sair da sala? A função de anfitrião será transferida para outro participante.'
      : 'Sair desta sala?';
    if (!window.confirm(message)) return;

    setError('');
    try {
      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'leave-room', code: room.code, playerId: me, token: accessToken }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || 'Não foi possível sair da sala.');
        return;
      }

      localStorage.removeItem(`perfil-token-${room.code}`);
      if (localStorage.getItem('perfil-room') === room.code) localStorage.removeItem('perfil-room');
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState(null, '', url);
      setRoom(null);
      setAccessToken('');
      setScreen('home');
    } catch (leaveError) {
      setError(leaveError instanceof Error ? leaveError.message : 'Não foi possível sair da sala.');
    }
  }

  async function resolveRound() {
    await api({
      action: 'resolve',
      code: room?.code,
      playerId: me,
      winnerId: winnerId || null,
      effectTargetId: room?.card?.effect && room.selectedClues.includes(room.card.effect.tipNumber) ? effectTargetId : undefined,
      usedCardIds: room ? [...getUsedCardIds(room.code), room.card?.id || ''] : [],
    });
    setWinnerId('');
    setEffectTargetId('');
  }

  const isHost = room ? (room.viewerIsHost ?? room.hostId === me) : false;
  const reader = room?.players.find((player) => player.id === room.readerId);
  const isReader = Boolean(room && (room.mode === 'shared' ? isHost : room.readerId === me));

  if (screen === 'home') {
    return <main className="shell">
      <header className="brand"><div className="logo">P<span>?</span></div><div><strong>PERFILÃO</strong><small>descubra cada personagem</small></div></header>
      <section className="hero"><div className="badge">JOGO DE TABULEIRO</div><h1>Quem é você<br/><em>capaz de descobrir?</em></h1><p>Reúna seus amigos, revele dicas e seja o primeiro a chegar ao fim!</p><button className="primary" onClick={() => setScreen('mode')}>Criar uma partida <b>→</b></button><button className="secondary" onClick={() => setScreen('join')}>Entrar em uma sala</button>{error && <p className="error">{error}</p>}</section>
      <div className="dice deco1">1</div><div className="dice deco2">?</div>
    </main>;
  }

  if (screen === 'mode') {
    return <main className="shell narrow"><button className="back" onClick={() => setScreen('home')}>‹</button><h2>Como vocês vão jogar?</h2>
      <div className="modegrid">
        <button className={mode === 'phones' ? 'modecard active' : 'modecard'} onClick={() => setMode('phones')}><span>📱</span><b>Um celular por pessoa</b><small>O leitor vê a carta no próprio aparelho</small></button>
        <button className={mode === 'tv' ? 'modecard active' : 'modecard'} onClick={() => setMode('tv')}><span>📺</span><b>Celular + TV</b><small>A TV mostra o tabuleiro</small></button>
        <button className={mode === 'shared' ? 'modecard active' : 'modecard'} onClick={() => setMode('shared')}><span>🤳</span><b>Um celular compartilhado</b><small>Passe o celular e revele a carta só para o leitor</small></button>
      </div><button className="primary" onClick={() => setScreen('setup')}>Continuar</button>
    </main>;
  }

  if (screen === 'setup') {
    return <main className="shell narrow"><button className="back" onClick={() => setScreen('mode')}>‹</button><h2>{mode === 'shared' ? 'Quem vai jogar?' : 'Sua sala'}</h2>
      <div className="formatpick"><small>FORMATO DO TABULEIRO</small><div>
        <button className={format === 'ball' ? 'active' : ''} onClick={() => setFormat('ball')}>⚽ Bola</button>
        <button className={format === 'tree' ? 'active' : ''} onClick={() => setFormat('tree')}>🌳 Árvore</button>
        <button className={format === 'pool' ? 'active' : ''} onClick={() => setFormat('pool')}>🏊 Piscina</button>
      </div></div>
      {mode === 'shared' ? <div className="playersetup">{setupPlayers.map((player, index) => <div className="playerrow" key={index}>
        <input value={player.name} onChange={(event) => setSetupPlayers(setupPlayers.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))}/>
        <button className="color" style={{ background: player.color }} onClick={() => setSetupPlayers(setupPlayers.map((item, itemIndex) => itemIndex === index ? { ...item, color: colors[(colors.indexOf(player.color) + 1) % colors.length] } : item))}/>
        {setupPlayers.length > 2 && <button className="remove" onClick={() => setSetupPlayers(setupPlayers.filter((_, itemIndex) => itemIndex !== index))}>×</button>}
      </div>)}</div> : <p className="setup-note">Você entra como anfitrião. Compartilhe o código da sala para os demais jogadores entrarem pelo próprio celular.</p>}
      {mode === 'shared' && setupPlayers.length < 7 && <button className="add" onClick={() => setSetupPlayers([...setupPlayers, { name: `Jogador ${setupPlayers.length + 1}`, color: colors[setupPlayers.length] }])}>+ Adicionar jogador</button>}
      <button className="primary" onClick={createRoom}>Criar sala <b>→</b></button>
    </main>;
  }

  if (screen === 'join') {
    return <main className="shell narrow"><button className="back" onClick={() => setScreen('home')}>‹</button><h2>Entrar na sala</h2><label>Seu nome</label><input className="biginput" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex: Marina"/><label>Código da sala</label><input className="biginput codeinput" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={6} placeholder="ABC123"/><button className="primary" onClick={joinRoom}>Entrar</button>{error && <p className="error">{error}</p>}</main>;
  }

  if (screen === 'tv' && !room) {
    return <main className="tv-screen tv-connecting"><div className="brand mini"><div className="logo">P<span>?</span></div><strong>PERFILÃO · PAINEL DA TV</strong></div><p>{error || 'Conectando à sala...'}</p></main>;
  }
  if (!room) return null;
  const winningPlayer = room.players.find((player) => player.id === room.winnerId);
  if (screen === 'tv') {
    const tvReader = room.players.find((player) => player.id === room.readerId);
    const tvClueNumbers = [...room.revealedClues].sort((first, second) => first - second);
    return <main className={`tv-screen ${room.phase === 'lobby' ? 'tv-lobby' : ''}`}>
      <header className="tv-header">
        <div className="brand mini"><div className="logo">P<span>?</span></div><strong>PERFILÃO</strong></div>
        <div className="tv-room"><small>SALA</small><b>{room.code}</b></div>
        <div className="tv-status">{room.phase === 'lobby' ? 'Aguardando a partida começar' : room.phase === 'winner' ? `${winningPlayer?.name} venceu!` : `Vez de ${tvReader?.name || '...'}`}</div>
      </header>
      {room.phase === 'lobby' ? <section className="tv-waiting">
        <h1>A sala está pronta?</h1>
        <p>O anfitrião inicia a partida pelo celular.</p>
        <div className="tv-player-list">{room.players.map((player) => <div key={player.id}><i style={{ background: player.color }} />{player.name}</div>)}</div>
      </section> : <div className="tv-content">
        <section className="tv-board-panel">
          <div className="tv-section-heading"><b>Tabuleiro</b><span>{room.players.length} jogadores</span></div>
          <Board room={room} />
          <div className="tv-scoreboard">{room.players.map((player) => <div key={player.id} className={player.id === tvReader?.id ? 'active' : ''}>
            <i style={{ background: player.color }} /><b>{player.name}</b><span>Casa {player.position}</span>
          </div>)}</div>
        </section>
        <aside className="tv-card-panel">
          {room.cardRevealed && room.card ? <>
            <div className="tv-category"><small>CATEGORIA</small><strong>{room.card.category}</strong></div>
            <h2>Dicas reveladas</h2>
            {tvClueNumbers.length ? <ol className="tv-clues">{tvClueNumbers.map((tipNumber) =>
              <li key={tipNumber}><b>{tipNumber}</b><span>{room.card?.clues[tipNumber - 1]}</span></li>,
            )}</ol> : <p className="tv-no-clues">Aguardando a primeira dica...</p>}
          </> : <div className="tv-waiting-card"><span>🃏</span><h2>{room.phase === 'winner' ? 'Partida encerrada' : 'Aguardando o leitor revelar a carta'}</h2><p>A resposta é exibida somente no aparelho do leitor.</p></div>}
        </aside>
      </div>}
      <footer className="tv-footer">Painel de visualização · controles e resposta ficam nos celulares</footer>
    </main>;
  }
  if (room.phase === 'lobby') {
    return <main className="shell lobby"><header className="brand mini"><div className="logo">P<span>?</span></div><strong>PERFILÃO</strong></header><section><span className="badge">SALA DE ESPERA</span><h2>Convidados chegando...</h2><div className="codebox"><small>CÓDIGO DA SALA</small><b>{room.code}</b><button className="copy-link" onClick={copyRoomLink}>{copied ? 'Link copiado!' : 'Copiar link da sala'}</button>{isHost && room.mode === 'tv' && <button className="copy-link tv-link" onClick={copyTvLink}>{copiedTv ? 'Link da TV copiado!' : 'Copiar link do painel da TV'}</button>}</div><div className="joined">{room.players.map((player) => <div key={player.id} style={{ borderColor: player.color }}><i style={{ background: player.color }}/><b>{player.name}</b>{player.id === room.hostId ? <small>ANFITRIÃO</small> : isHost ? <button className="remove-participant" onClick={() => removeParticipant(player)} aria-label={`Remover ${player.name}`}>Remover</button> : null}</div>)}</div>{isHost ? <button className="primary" disabled={room.players.length < 2} onClick={startGame}>Começar partida</button> : <p className="waiting">Aguardando o anfitrião começar...</p>}<button className="leave-room lobby-leave" onClick={leaveRoom}>Sair da sala</button></section>{error && <p className="error">{error}</p>}</main>;
  }
  if (room.phase === 'winner') {
    return <main className="shell winner"><button className="leave-room winner-leave" onClick={leaveRoom}>Sair da sala</button><div className="trophy">🏆</div><span className="badge">PARTIDA ENCERRADA</span><h1>{winningPlayer?.name} venceu!</h1><p>Chegou à casa 145 primeiro.</p><button className="primary" onClick={() => setScreen('home')}>Nova partida</button>{error && <p className="error">{error}</p>}</main>;
  }

  const visibleCard = isReader && room.cardRevealed ? room.card : null;
  const effect = visibleCard?.effect;
  const effectTriggered = Boolean(effect && room.selectedClues.includes(effect.tipNumber));
  const cluesShown = Math.min(20, room.revealedClues.length);
  const winnerMove = 20 - cluesShown;
  return <main className={`game mode-${room.mode}`}>
    <aside className="sidebar"><header className="brand mini"><div className="logo">P<span>?</span></div><strong>PERFILÃO</strong></header>
      <div className="turn"><small>LEITOR DA RODADA</small><div><i style={{ background: reader?.color }}/>{reader?.name}</div></div>
      <div className="ranking">{room.players.map((player) => <div key={player.id} className={player.id === reader?.id ? 'reader-player' : ''}><i style={{ background: player.color }}/><span>{player.name}{player.skipNext ? ' · perde vez' : ''}</span><b>{player.position}</b></div>)}</div>
    </aside>
    <section className="boardarea">
      <div className="boardtop"><div><small>RODADA</small><b>{reader?.name} está lendo</b></div><div className="game-actions"><div className="roomcode">SALA <b>{room.code}</b></div>{isHost && room.mode === 'tv' && <button className="copy-link tv-link" onClick={copyTvLink}>{copiedTv ? 'Link copiado!' : 'Link da TV'}</button>}<button className="leave-room" onClick={leaveRoom}>Sair da sala</button></div></div>
      <Board room={room} />
    </section>
    <aside className="cardpanel">
      {isHost && <details className="participant-admin">
        <summary>Gerenciar participantes ({room.players.length})</summary>
        <div>{room.players.filter((player) => player.id !== room.hostId).map((player) =>
          <div className="participant-admin-row" key={player.id}>
            <i style={{ background: player.color }} />
            <span>{player.name}{player.id === reader?.id ? ' · lendo agora' : ''}</span>
            <button className="remove-participant" onClick={() => removeParticipant(player)}>Remover</button>
          </div>,
        )}</div>
        <small>Se o leitor sair, a vez passa automaticamente para o próximo jogador.</small>
      </details>}
      {isReader ? <>
        <div className="reader-private">🔒 Só o leitor deve olhar esta carta</div>
        {!room.cardRevealed ? <div className="card-cover"><span>PERFILÃO</span><b>?</b><small>Vire o celular para o leitor</small><button className="primary" onClick={revealCard}>Revelar carta</button></div> : <>
          <div className="category"><span>{visibleCard ? icons[visibleCard.category] : ''}</span><div><small>CATEGORIA</small><b>{visibleCard?.category}</b></div></div>
          <div className="answerbox"><small>RESPOSTA SECRETA</small><strong>{visibleCard?.answer}</strong></div>
          <button className="secondary swap-card" onClick={replaceCard}>Trocar carta</button>
          <small className="swap-help">Use se a carta já apareceu ou se ninguém conhece.</small>
          <div className="clue-instructions">Toque nas dicas que você escolheu para ler em voz alta. O efeito só vale se escolher a dica especial.</div>
          <div className="card card-all">{visibleCard?.clues.map((clue, index) => {
            const tipNumber = index + 1;
            const selected = room.selectedClues.includes(tipNumber);
            const special = effect?.tipNumber === tipNumber;
            return <button className={`clue-row ${selected ? 'selected' : ''} ${special ? 'special' : ''}`} key={index} onClick={() => chooseClue(tipNumber)}>
              <b>{tipNumber}.</b><span>{clue}</span>{special && <small>{selected ? 'EFEITO ATIVO' : 'EFEITO OPCIONAL'}</small>}
            </button>;
          })}</div>
          {effect && <div className={`effectbox ${effectTriggered ? 'triggered' : ''}`}><small>DICA {effect.tipNumber}</small><b>{effectTriggered ? `Efeito ativo: ${effect.label}` : `Efeito opcional: ${effect.label}`}</b></div>}
          <div className="hostresolve">
            <div className="winner-picker"><b>Quem acertou?</b><div className="winner-options">
              <button className={!winnerId ? 'winner-option active' : 'winner-option'} onClick={() => setWinnerId('')}>Ninguém acertou</button>
              {room.players.filter((player) => player.id !== reader?.id).map((player) => <button className={winnerId === player.id ? 'winner-option active' : 'winner-option'} key={player.id} onClick={() => setWinnerId(player.id)}><i style={{ background: player.color }}/>{player.name}</button>)}
            </div></div>
            <p className="reader-move">{winnerId
              ? `Com ${cluesShown} ${cluesShown === 1 ? 'dica exibida' : 'dicas exibidas'}: ${winnerMove} ${winnerMove === 1 ? 'casa' : 'casas'} para quem acertou e ${cluesShown} ${cluesShown === 1 ? 'casa' : 'casas'} para o leitor.`
              : 'Sem acerto: leitor avança 20 casas.'}</p>
            {effectTriggered && <div className="effect-target-picker"><b>Em quem aplicar o efeito?</b><div className="winner-options">
              {room.players.map((player) => <button className={effectTargetId === player.id ? 'winner-option active' : 'winner-option'} key={player.id} onClick={() => setEffectTargetId(player.id)}><i style={{ background: player.color }}/>{player.name}</button>)}
            </div></div>}
            <button className="primary finish-round" onClick={resolveRound} disabled={Boolean(effectTriggered && !effectTargetId)}>Confirmar resultado</button>
          </div>
        </>}
      </> : room.cardRevealed ? <div className="public-card">
        <div className="category"><span>{icons[room.card?.category || ''] || '◆'}</span><div><small>CATEGORIA</small><b>{room.card?.category}</b></div></div>
        <div className="public-clue-heading">Dicas reveladas <small>Você pode consultar as dicas já escolhidas.</small></div>
        <div className="card public-clues">{room.revealedClues.length > 0 ? [...room.revealedClues].sort((first, second) => first - second).map((tipNumber) =>
          <div className={`clue-row ${room.selectedClues.includes(tipNumber) ? 'selected' : ''}`} key={tipNumber}>
            <b>{tipNumber}.</b><span>{room.card?.clues[tipNumber - 1]}</span>
          </div>,
        ) : <p className="no-clues">O leitor ainda não selecionou nenhuma dica.</p>}</div>
      </div> : <div className="waiting-card"><div className="sealed-icon">🔒</div><h3>Carta reservada</h3><p>Só <b>{reader?.name}</b> vê a resposta e as dicas nesta rodada.</p><small>Aguarde o leitor revelar a carta.</small></div>}
      {error && <p className="error">{error}</p>}
    </aside>
  </main>;
}
