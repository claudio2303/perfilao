import { NextRequest, NextResponse } from 'next/server';
import { cards, Card, shuffleCardClues } from '../../../data/cards';
import { createRoom as persistNewRoom, deleteRoom, getRoom, saveRoom, withRoomLock } from '../../../lib/room-storage';

export const runtime = 'nodejs';

type Player = { id: string; accessToken: string; name: string; color: string; position: number; skipNext?: boolean };
type Room = {
  code: string;
  mode: 'tv' | 'phones' | 'shared';
  format: 'ball' | 'tree' | 'pool';
  hostId: string;
  hostToken: string;
  phase: 'lobby' | 'playing' | 'winner';
  players: Player[];
  turnIndex: number;
  card: Card | null;
  cardRevealed: boolean;
  selectedClues: number[];
  revealedClues: number[];
  used: string[];
  winnerId?: string;
};

const colors = ['#ff6b57', '#ffc857', '#38b6ff', '#7bd88f', '#9b79ff', '#ff78a8', '#20c7b8'];

function sanitize(room: Room, viewerId?: string) {
  const { hostToken: _hostToken, ...publicRoom } = room;
  const reader = room.players[room.turnIndex];
  const canSeeCard = Boolean(
    room.card &&
    room.cardRevealed &&
    (room.mode === 'shared' ? viewerId === room.hostId : viewerId === reader?.id),
  );
  return {
    ...publicRoom,
    viewerIsHost: viewerId === room.hostId,
    players: room.players.map(({ accessToken: _accessToken, ...player }) => player),
    card: room.card
      ? {
          id: room.card.id,
          category: room.card.category,
          answer: canSeeCard || room.phase === 'winner' ? room.card.answer : undefined,
          clues: canSeeCard || room.phase === 'winner' || room.cardRevealed
            ? room.card.clues.map((clue, index) =>
                canSeeCard || room.phase === 'winner' || room.revealedClues.includes(index + 1) ? clue : '',
              )
            : [],
          effect: canSeeCard || room.phase === 'winner'
            ? { ...room.card.effect, target: 'chosen' as const }
            : undefined,
        }
      : null,
    cardRevealed: room.cardRevealed,
    selectedClues: room.selectedClues,
    revealedClues: [...room.revealedClues].sort((first, second) => first - second),
    readerId: reader?.id,
  };
}

function viewerIdForToken(room: Room, token: string) {
  if (token && token === room.hostToken) return room.hostId;
  return room.players.find((player) => token && player.accessToken === token)?.id;
}

function isReader(room: Room, playerId: string, token: string) {
  if (room.mode === 'shared') {
    const host = room.players.find((player) => player.id === room.hostId);
    return token === room.hostToken || token === host?.accessToken;
  }
  const reader = room.players[room.turnIndex];
  return playerId === reader?.id && token === reader.accessToken;
}

function drawCard(room: Room, excludedIds: string[] = []) {
  const excluded = new Set([...room.used, ...excludedIds]);
  const available = cards.filter((card) => !excluded.has(card.id));
  const pool = available.length ? available : cards;
  room.card = shuffleCardClues(pool[Math.floor(Math.random() * pool.length)]);
  if (!room.used.includes(room.card.id)) room.used.push(room.card.id);
  room.cardRevealed = false;
  room.selectedClues = [];
  room.revealedClues = [];
}

function advance(room: Room, excludedIds: string[] = []) {
  if (room.players.length === 0) return;
  for (let attempts = 0; attempts < room.players.length; attempts += 1) {
    room.turnIndex = (room.turnIndex + 1) % room.players.length;
    const nextPlayer = room.players[room.turnIndex];
    if (!nextPlayer.skipNext) break;
    nextPlayer.skipNext = false;
  }
  drawCard(room, excludedIds);
}

function finishRound(room: Room, winnerId: string | null, effectTargetId?: string, excludedIds: string[] = []) {
  const reader = room.players[room.turnIndex];
  const winner = room.players.find((player) => player.id === winnerId);
  const cluesShown = Math.min(20, room.revealedClues.length);
  const winnerMove = 20 - cluesShown;

  if (winner && winner.id !== reader?.id) winner.position = Math.max(0, Math.min(145, winner.position + winnerMove));
  if (reader) reader.position = Math.max(0, Math.min(145, reader.position + (winner ? cluesShown : 20)));

  const effect = room.selectedClues.includes(room.card?.effect.tipNumber || 0) ? room.card?.effect : undefined;
  const target = room.players.find((player) => player.id === effectTargetId);
  if (effect?.type === 'skip' && target) target.skipNext = true;
  if (effect?.type === 'move' && target) {
    target.position = Math.max(0, Math.min(145, target.position + effect.amount * (effect.direction === 'back' ? -1 : 1)));
  }

  const reachedEnd = winner && winner.position >= 145 ? winner : room.players.find((player) => player.position >= 145);
  if (reachedEnd) {
    room.phase = 'winner';
    room.winnerId = reachedEnd.id;
  } else {
    advance(room, excludedIds);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = body.action as string;

    if (action === 'create') {
      const hostId = String(body.hostId || crypto.randomUUID());
      const hostToken = crypto.randomUUID() + crypto.randomUUID();
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const code = Math.random().toString(36).slice(2, 8).toUpperCase();
        const room: Room = {
          code,
          mode: body.mode === 'shared' || body.mode === 'tv' ? body.mode : 'phones',
          format: body.format === 'tree' || body.format === 'pool' ? body.format : 'ball',
          hostId,
          hostToken,
          phase: 'lobby',
          players: [],
          turnIndex: 0,
          card: null,
          cardRevealed: false,
          selectedClues: [],
          revealedClues: [],
          used: [],
        };
        if (await persistNewRoom(room)) {
          return NextResponse.json({ room: sanitize(room, hostId), hostToken });
        }
      }
      return NextResponse.json({ error: 'Não foi possível gerar um código de sala. Tente novamente.' }, { status: 503 });
    }

    const code = String(body.code || '').toUpperCase();
    if (!code) return NextResponse.json({ error: 'Código da sala obrigatório' }, { status: 400 });
    const playerId = String(body.playerId || '');

    return await withRoomLock(code, async () => {
      const room = await getRoom<Room>(code);
      if (!room) return NextResponse.json({ error: 'Sala não encontrada' }, { status: 404 });

      if (action === 'join') {
        if (room.phase !== 'lobby') return NextResponse.json({ error: 'A partida já começou' }, { status: 400 });
        let player = room.players.find((entry) => entry.id === playerId);
        if (player && body.token !== player.accessToken && body.token !== room.hostToken) {
          return NextResponse.json({ error: 'Este jogador já entrou. Reconecte usando o link salvo neste aparelho.' }, { status: 403 });
        }
        if (!player) {
          if (room.players.length >= 7) return NextResponse.json({ error: 'A sala está cheia' }, { status: 400 });
          player = {
            id: playerId || crypto.randomUUID(),
            accessToken: crypto.randomUUID() + crypto.randomUUID(),
            name: String(body.name || 'Jogador').trim().slice(0, 24),
            color: colors[room.players.length % colors.length],
            position: 0,
          };
          room.players.push(player);
        }
        await saveRoom(room);
        return NextResponse.json({ room: sanitize(room, player.id), accessToken: player.accessToken });
      }

      if (action === 'leave-room' || action === 'remove-player') {
        const hostPlayer = room.players.find((player) => player.id === room.hostId);
        const token = String(body.token || '');
        const isHost = token === room.hostToken || (playerId === room.hostId && token === hostPlayer?.accessToken);
        if (action === 'remove-player' && !isHost) {
          return NextResponse.json({ error: 'Somente o anfitrião pode remover participantes' }, { status: 403 });
        }

        const targetId = action === 'leave-room'
          ? token === room.hostToken ? room.hostId : playerId
          : String(body.targetPlayerId || '');
        const targetIndex = room.players.findIndex((player) => player.id === targetId);
        if (!targetId || targetIndex < 0) {
          return NextResponse.json({ error: 'Participante não encontrado' }, { status: 404 });
        }
        if (action === 'leave-room' && token !== room.hostToken && token !== room.players[targetIndex].accessToken) {
          return NextResponse.json({ error: 'Não foi possível validar sua participação nesta sala' }, { status: 403 });
        }
        if (action === 'remove-player' && targetId === room.hostId) {
          return NextResponse.json({ error: 'O anfitrião não pode remover a si mesmo' }, { status: 400 });
        }

        const wasHost = targetId === room.hostId;
        const wasReader = room.phase === 'playing' && targetIndex === room.turnIndex;
        room.players.splice(targetIndex, 1);
        if (wasHost && room.players.length > 0) {
          const successor = room.players[0];
          room.hostId = successor.id;
          room.hostToken = successor.accessToken;
        }

        if (room.players.length === 0) {
          await deleteRoom(code);
          return NextResponse.json({ left: true });
        }

        if (room.phase === 'playing' && room.players.length < 2) {
          room.phase = 'lobby';
          room.turnIndex = 0;
          room.card = null;
          room.cardRevealed = false;
          room.selectedClues = [];
          room.revealedClues = [];
          room.winnerId = undefined;
        } else if (room.phase === 'playing' && wasReader) {
          room.turnIndex = (targetIndex - 1 + room.players.length) % room.players.length;
          advance(room);
        } else if (targetIndex < room.turnIndex) {
          room.turnIndex -= 1;
        }

        await saveRoom(room);
        if (action === 'leave-room') return NextResponse.json({ left: true });
      } else if (action === 'start') {
        const hostPlayer = room.players.find((player) => player.id === room.hostId);
        if (body.token !== room.hostToken && body.token !== hostPlayer?.accessToken) {
          return NextResponse.json({ error: 'Somente o anfitrião pode iniciar' }, { status: 403 });
        }
        if (room.players.length < 2) return NextResponse.json({ error: 'São necessários ao menos 2 jogadores' }, { status: 400 });
        room.phase = 'playing';
        room.used = [];
        room.players.forEach((player) => { player.position = 0; });
        drawCard(room, Array.isArray(body.usedCardIds) ? body.usedCardIds.filter((id: unknown): id is string => typeof id === 'string') : []);
      } else if (action === 'reveal') {
        if (room.phase !== 'playing' || !isReader(room, playerId, String(body.token || ''))) {
          return NextResponse.json({ error: 'Somente o leitor da rodada pode revelar a carta' }, { status: 403 });
        }
        room.cardRevealed = true;
      } else if (action === 'choose-clue') {
        if (room.phase !== 'playing' || !isReader(room, playerId, String(body.token || ''))) {
          return NextResponse.json({ error: 'Somente o leitor pode marcar dicas' }, { status: 403 });
        }
        if (!room.cardRevealed) {
          return NextResponse.json({ error: 'Revele a carta antes de marcar uma dica' }, { status: 400 });
        }
        const tipNumber = Number(body.tipNumber);
        if (!Number.isInteger(tipNumber) || tipNumber < 1 || tipNumber > 20) {
          return NextResponse.json({ error: 'Número de dica inválido' }, { status: 400 });
        }
        room.selectedClues = room.selectedClues.includes(tipNumber)
          ? room.selectedClues.filter((selected) => selected !== tipNumber)
          : [...room.selectedClues, tipNumber];
        if (!room.revealedClues.includes(tipNumber)) room.revealedClues.push(tipNumber);
      } else if (action === 'replace-card') {
        if (room.phase !== 'playing' || !isReader(room, playerId, String(body.token || ''))) {
          return NextResponse.json({ error: 'Somente o leitor pode trocar a carta' }, { status: 403 });
        }
        if (!room.cardRevealed) {
          return NextResponse.json({ error: 'Revele a carta antes de trocá-la' }, { status: 400 });
        }
        if (room.card && !room.used.includes(room.card.id)) room.used.push(room.card.id);
        const excludedIds = Array.isArray(body.usedCardIds)
          ? body.usedCardIds.filter((id: unknown): id is string => typeof id === 'string')
          : [];
        drawCard(room, excludedIds);
      } else if (action === 'resolve') {
        if (room.phase !== 'playing' || !isReader(room, playerId, String(body.token || ''))) {
          return NextResponse.json({ error: 'Somente o leitor da rodada pode encerrar a carta' }, { status: 403 });
        }
        if (!room.cardRevealed) {
          return NextResponse.json({ error: 'Revele a carta antes de registrar o resultado' }, { status: 400 });
        }
        const winnerId = body.winnerId ? String(body.winnerId) : null;
        if (winnerId && (winnerId === room.players[room.turnIndex]?.id || !room.players.some((player) => player.id === winnerId))) {
          return NextResponse.json({ error: 'O leitor não pode ser escolhido como quem acertou' }, { status: 400 });
        }
        const targetId = body.effectTargetId ? String(body.effectTargetId) : undefined;
        const effect = room.card && room.selectedClues.includes(room.card.effect.tipNumber) ? room.card.effect : undefined;
        if (effect && !room.players.some((player) => player.id === targetId)) {
          return NextResponse.json({ error: 'Escolha um jogador para aplicar o efeito da carta' }, { status: 400 });
        }
        const excludedIds = Array.isArray(body.usedCardIds)
          ? body.usedCardIds.filter((id: unknown): id is string => typeof id === 'string')
          : [];
        finishRound(room, winnerId, targetId, excludedIds);
      }

      await saveRoom(room);
      return NextResponse.json({ room: sanitize(room, viewerIdForToken(room, String(body.token || ''))) });
    });
  } catch (error) {
    console.error('Room API POST failed:', error);
    const message = error instanceof Error ? error.message : '';
    const status = message.includes('not configured') ? 503 : message.includes('busy') ? 409 : 502;
    return NextResponse.json({
      error: status === 503
        ? 'Armazenamento de salas não configurado. Configure o Redis da Vercel e tente novamente.'
        : status === 409
          ? 'A sala está ocupada. Tente novamente.'
          : 'Não foi possível acessar o armazenamento da sala.',
    }, { status });
  }
}

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get('code')?.toUpperCase();
    const token = request.nextUrl.searchParams.get('token') || '';
    const room = code ? await getRoom<Room>(code) : undefined;
    return room
      ? NextResponse.json({ room: sanitize(room, viewerIdForToken(room, token)) })
      : NextResponse.json({ error: 'Sala não encontrada' }, { status: 404 });
  } catch (error) {
    console.error('Room API GET failed:', error);
    const status = error instanceof Error && error.message.includes('not configured') ? 503 : 502;
    return NextResponse.json({
      error: status === 503
        ? 'Armazenamento de salas não configurado. Configure o Redis da Vercel e tente novamente.'
        : 'Não foi possível acessar o armazenamento da sala.',
    }, { status });
  }
}
