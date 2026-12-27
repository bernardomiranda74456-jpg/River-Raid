// Servidor: um Durable Object por sala guarda o estado e conversa por WebSocket
// com o tabuleiro (tablet) e com as carteiras (celulares).

import { DurableObject } from 'cloudflare:workers';
import { newGame, act } from './engine.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const IDLE_MS = 48 * 60 * 60 * 1000;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.s = null;
    this.auth = {};
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('state')) || null;
      this.auth = (await ctx.storage.get('auth')) || {};
    });
  }

  async save() {
    await this.ctx.storage.put({ state: this.s, auth: this.auth });
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
  }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) ws.close(1001, 'Sala encerrada');
    await this.ctx.storage.deleteAll();
    this.s = null; this.auth = {};
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.endsWith('/init')) {
      if (this.s) return new Response('exists', { status: 409 });
      this.s = newGame(url.searchParams.get('code'), url.searchParams.get('mapa') || undefined);
      await this.save();
      return Response.json({ ok: true });
    }
    if (!this.s) return new Response('Sala não encontrada', { status: 404 });
    if (url.pathname.endsWith('/info')) return Response.json({ code: this.s.code, map: this.s.map, phase: this.s.phase, players: this.s.players.length });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket esperado', { status: 426 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const pid = url.searchParams.get('pid');
    const ok = pid && this.auth[pid] && this.auth[pid] === url.searchParams.get('token') && this.s.players.some((p) => p.id === pid);
    const att = { role: url.searchParams.get('role') === 'board' ? 'board' : 'player', pid: ok ? pid : null };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);
    if (att.role === 'player') server.send(JSON.stringify({ t: 'you', id: att.pid, token: ok ? this.auth[pid] : null }));
    this.broadcast([]);
    return new Response(null, { status: 101, webSocket: client });
  }

  online(except) {
    const ids = new Set();
    let board = false;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const a = ws.deserializeAttachment() || {};
      if (a.role === 'board') board = true;
      else if (a.pid) ids.add(a.pid);
    }
    return { online: [...ids], board };
  }

  broadcast(fx, except) {
    const msg = JSON.stringify({ t: 'state', s: this.s, fx, ...this.online(except) });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      try { ws.send(msg); } catch { /* conexão já fechada */ }
    }
  }

  async webSocketMessage(ws, raw) {
    if (!this.s || typeof raw !== 'string' || raw.length > 4000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() || {};
    if (att.role !== 'player' || !m || typeof m.a !== 'string') return;
    if (!att.pid && m.a !== 'join') return ws.send(JSON.stringify({ t: 'err', m: 'Entre na sala primeiro.' }));
    if (att.pid && m.a === 'join') return;

    const r = act(this.s, att.pid, m);
    if (!r.ok) return ws.send(JSON.stringify({ t: 'err', m: r.error }));
    if (r.newId) {
      const token = crypto.randomUUID();
      this.auth[r.newId] = token;
      att.pid = r.newId;
      ws.serializeAttachment(att);
      ws.send(JSON.stringify({ t: 'you', id: r.newId, token }));
    }
    if (r.removedId) {
      delete this.auth[r.removedId];
      for (const o of this.ctx.getWebSockets()) {
        const a = o.deserializeAttachment() || {};
        if (a.pid === r.removedId) { o.serializeAttachment({ role: 'player', pid: null }); o.send(JSON.stringify({ t: 'you', id: null, token: null })); }
      }
    }
    await this.save();
    this.broadcast(r.fx);
  }

  webSocketClose(ws) { if (this.s) this.broadcast([], ws); }
  webSocketError(ws) { if (this.s) this.broadcast([], ws); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/rooms' && req.method === 'POST') {
      for (let i = 0; i < 8; i++) {
        const rnd = crypto.getRandomValues(new Uint8Array(4));
        const code = [...rnd].map((b) => ALPHABET[b % ALPHABET.length]).join('');
        const stub = env.ROOM.get(env.ROOM.idFromName(code));
        const r = await stub.fetch(`https://room/init?code=${code}&mapa=${encodeURIComponent(url.searchParams.get('mapa') || '')}`, { method: 'POST' });
        if (r.ok) return Response.json({ code });
      }
      return new Response('Não foi possível criar a sala', { status: 503 });
    }
    const m = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})\/(ws|info)$/);
    if (m) return env.ROOM.get(env.ROOM.idFromName(m[1].toUpperCase())).fetch(req);
    if (url.pathname.startsWith('/api/')) return new Response('Não encontrado', { status: 404 });
    return env.ASSETS.fetch(req);
  },
};
