import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  MIN_DEVICE_LIMIT,
  MAX_DEVICE_LIMIT,
  DEFAULT_DEVICE_LIMIT,
  MAX_FILE_BYTES,
  MAX_TEXT_LENGTH,
  USER_COLORS,
  type DevicePlatform,
  type Participant,
  type RoomSnapshot,
  type SynqMessage,
  type FileAttachment,
} from './src/types';

interface ServerParticipant extends Participant {
  ws: WebSocket;
}

interface RoomState {
  otp: string;
  name: string;
  hostClientId: string;
  maxParticipants: number;
  createdAt: number;
  expiresAt: number;
  participants: Map<string, ServerParticipant>;
  blockedIds: Set<string>;
  messages: SynqMessage[];
  messageIds: Set<string>;
  clipboardText: string;
  clipboardUpdatedBy: string;
  clipboardUpdatedAt: number;
}

interface SocketMeta {
  clientId: string;
  roomOtp: string | null;
}

const PORT = Number(process.env.PORT || 3000);
const SESSION_DURATION_MS = 60 * 60 * 1000; // 60 minutes
const MAX_MESSAGES_PER_ROOM = 200;

const rooms = new Map<string, RoomState>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function clampLimit(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_DEVICE_LIMIT;
  return Math.max(MIN_DEVICE_LIMIT, Math.min(MAX_DEVICE_LIMIT, Math.round(num)));
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.slice(0, maxLen);
}

function sanitizePlatform(input: unknown): DevicePlatform {
  const allowed: DevicePlatform[] = ['windows', 'macos', 'linux', 'android', 'ios', 'web'];
  return allowed.includes(input as DevicePlatform) ? (input as DevicePlatform) : 'web';
}

function generateUniqueOtp(): string {
  for (let i = 0; i < 200; i++) {
    const otp = String(crypto.randomInt(100000, 1000000));
    if (!rooms.has(otp)) return otp;
  }
  return String(Date.now()).slice(-6);
}

function serializeParticipant(p: ServerParticipant): Participant {
  return {
    clientId: p.clientId,
    name: p.name,
    platform: p.platform,
    colorIndex: p.colorIndex,
    isHost: p.isHost,
    joinedAt: p.joinedAt,
    lastSeen: p.lastSeen,
    online: p.ws.readyState === WebSocket.OPEN,
  };
}

function serializeRoom(room: RoomState, viewerClientId?: string): RoomSnapshot {
  const participants = Array.from(room.participants.values()).map(serializeParticipant);
  const visibleMessages = viewerClientId
    ? room.messages.filter(
        (m) =>
          m.type === 'system' ||
          m.recipientIds.length === 0 ||
          m.senderId === viewerClientId ||
          m.recipientIds.includes(viewerClientId)
      )
    : room.messages;

  return {
    otp: room.otp,
    name: room.name,
    hostClientId: room.hostClientId,
    maxParticipants: room.maxParticipants,
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    participants,
    messages: visibleMessages,
    clipboardText: room.clipboardText,
    clipboardUpdatedBy: room.clipboardUpdatedBy,
    clipboardUpdatedAt: room.clipboardUpdatedAt,
  };
}

function pickAvailableColorIndex(room: RoomState): number {
  const used = new Set<number>();
  for (const p of room.participants.values()) {
    used.add(p.colorIndex);
  }
  for (let i = 0; i < USER_COLORS.length; i++) {
    if (!used.has(i)) return i;
  }
  return room.participants.size % USER_COLORS.length;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: RoomState, payload: Record<string, unknown>, excludeClientId?: string): void {
  for (const p of room.participants.values()) {
    if (excludeClientId && p.clientId === excludeClientId) continue;
    sendJson(p.ws, payload);
  }
}

function pushSystemMessage(room: RoomState, content: string): SynqMessage {
  const msg: SynqMessage = {
    id: crypto.randomUUID(),
    roomOtp: room.otp,
    type: 'system',
    senderId: 'system',
    senderName: 'System',
    senderColorIndex: 0,
    recipientIds: [],
    content,
    timestamp: Date.now(),
  };
  room.messages.push(msg);
  room.messageIds.add(msg.id);
  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    const removed = room.messages.shift();
    if (removed) room.messageIds.delete(removed.id);
  }
  broadcastRoom(room, { type: 'message:created', message: msg });
  return msg;
}

function broadcastParticipants(room: RoomState): void {
  broadcastRoom(room, {
    type: 'participants:updated',
    participants: Array.from(room.participants.values()).map(serializeParticipant),
    maxParticipants: room.maxParticipants,
    hostClientId: room.hostClientId,
  });
}

function detachSocketFromRoom(ws: WebSocket, markLeaving: boolean): void {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomOtp) return;

  const room = rooms.get(meta.roomOtp);
  meta.roomOtp = null;
  if (!room) return;

  const existing = room.participants.get(meta.clientId);
  if (!existing || existing.ws !== ws) return;

  if (markLeaving) {
    const wasHost = existing.isHost;
    room.participants.delete(meta.clientId);
    pushSystemMessage(room, `${existing.name} left the room.`);

    if (room.participants.size === 0) {
      rooms.delete(room.otp);
      return;
    }

    if (wasHost) {
      const nextHost = room.participants.values().next().value as ServerParticipant | undefined;
      if (nextHost) {
        nextHost.isHost = true;
        room.hostClientId = nextHost.clientId;
        pushSystemMessage(room, `${nextHost.name} is now the host.`);
      }
    }
    broadcastParticipants(room);
  } else {
    // Soft disconnect: allow quick reconnect without losing seat
    existing.lastSeen = Date.now();
    broadcastParticipants(room);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/rooms/:otp/status', (req, res) => {
    const otp = sanitizeText(req.params.otp, 6).replace(/\D/g, '');
    const room = rooms.get(otp);
    if (!room) {
      res.status(404).json({ exists: false, otp });
      return;
    }
    res.json({
      exists: true,
      otp: room.otp,
      name: room.name,
      currentCount: room.participants.size,
      maxParticipants: room.maxParticipants,
      isFull: room.participants.size >= room.maxParticipants,
      expiresAt: room.expiresAt,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 * 1024 });

  wss.on('connection', (ws: WebSocket) => {
    const meta: SocketMeta = {
      clientId: crypto.randomUUID(),
      roomOtp: null,
    };
    socketMeta.set(ws, meta);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        sendJson(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid message payload.' });
        return;
      }

      const eventType = typeof msg.type === 'string' ? msg.type : '';

      if (eventType === 'ping') {
        if (meta.roomOtp) {
          const room = rooms.get(meta.roomOtp);
          const p = room?.participants.get(meta.clientId);
          if (p) p.lastSeen = Date.now();
        }
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (eventType === 'room:create') {
        const clientId = sanitizeText(msg.clientId, 80).trim() || meta.clientId;
        const deviceName = sanitizeText(msg.name, 48).trim() || 'Device';
        const roomName = sanitizeText(msg.roomName, 60).trim() || 'Synq Room';
        const platform = sanitizePlatform(msg.platform);
        const maxParticipants = clampLimit(msg.maxParticipants);

        if (meta.roomOtp) {
          detachSocketFromRoom(ws, true);
        }

        meta.clientId = clientId;
        const otp = generateUniqueOtp();
        const now = Date.now();

        const host: ServerParticipant = {
          clientId,
          name: deviceName,
          platform,
          colorIndex: 0,
          isHost: true,
          joinedAt: now,
          lastSeen: now,
          online: true,
          ws,
        };

        const room: RoomState = {
          otp,
          name: roomName,
          hostClientId: clientId,
          maxParticipants,
          createdAt: now,
          expiresAt: now + SESSION_DURATION_MS,
          participants: new Map([[clientId, host]]),
          blockedIds: new Set(),
          messages: [],
          messageIds: new Set(),
          clipboardText: '',
          clipboardUpdatedBy: '',
          clipboardUpdatedAt: 0,
        };

        rooms.set(otp, room);
        meta.roomOtp = otp;

        sendJson(ws, {
          type: 'room:joined',
          clientId,
          room: serializeRoom(room, clientId),
        });
        return;
      }

      if (eventType === 'room:join') {
        const otp = sanitizeText(msg.otp, 6).replace(/\D/g, '');
        const clientId = sanitizeText(msg.clientId, 80).trim() || meta.clientId;
        const deviceName = sanitizeText(msg.name, 48).trim() || 'Device';
        const platform = sanitizePlatform(msg.platform);

        const room = rooms.get(otp);
        if (!room) {
          sendJson(ws, {
            type: 'error',
            code: 'NOT_FOUND',
            message: 'No active room found for that 6-digit OTP.',
          });
          return;
        }

        if (room.expiresAt <= Date.now()) {
          rooms.delete(otp);
          sendJson(ws, {
            type: 'error',
            code: 'EXPIRED',
            message: 'That room has expired.',
          });
          return;
        }

        if (room.blockedIds.has(clientId)) {
          sendJson(ws, {
            type: 'error',
            code: 'BLOCKED',
            message: 'You have been blocked by the host of this room.',
          });
          return;
        }

        const existing = room.participants.get(clientId);
        if (!existing && room.participants.size >= room.maxParticipants) {
          sendJson(ws, {
            type: 'error',
            code: 'FULL',
            message: `Room is full (max ${room.maxParticipants} devices).`,
          });
          return;
        }

        if (meta.roomOtp && meta.roomOtp !== otp) {
          detachSocketFromRoom(ws, true);
        }

        meta.clientId = clientId;
        meta.roomOtp = otp;
        const now = Date.now();

        if (existing) {
          existing.ws = ws;
          existing.name = deviceName;
          existing.platform = platform;
          existing.lastSeen = now;
          existing.online = true;
          sendJson(ws, {
            type: 'room:joined',
            clientId,
            room: serializeRoom(room, clientId),
          });
          broadcastParticipants(room);
        } else {
          const newParticipant: ServerParticipant = {
            clientId,
            name: deviceName,
            platform,
            colorIndex: pickAvailableColorIndex(room),
            isHost: false,
            joinedAt: now,
            lastSeen: now,
            online: true,
            ws,
          };
          room.participants.set(clientId, newParticipant);
          sendJson(ws, {
            type: 'room:joined',
            clientId,
            room: serializeRoom(room, clientId),
          });
          broadcastParticipants(room);
          pushSystemMessage(room, `${deviceName} joined the room.`);
        }
        return;
      }

      if (eventType === 'room:leave') {
        detachSocketFromRoom(ws, true);
        return;
      }

      // All subsequent events require an active room membership
      if (!meta.roomOtp) {
        sendJson(ws, { type: 'error', code: 'NO_ROOM', message: 'Not connected to a room.' });
        return;
      }
      const room = rooms.get(meta.roomOtp);
      if (!room) {
        meta.roomOtp = null;
        sendJson(ws, { type: 'error', code: 'ROOM_CLOSED', message: 'Room is no longer active.' });
        return;
      }
      const sender = room.participants.get(meta.clientId);
      if (!sender) {
        meta.roomOtp = null;
        return;
      }
      sender.lastSeen = Date.now();

      if (eventType === 'room:update_limit') {
        if (!sender.isHost) {
          sendJson(ws, {
            type: 'error',
            code: 'FORBIDDEN',
            message: 'Only the host can adjust the device limit.',
          });
          return;
        }
        const nextLimit = clampLimit(msg.maxParticipants);
        if (nextLimit < room.participants.size) {
          sendJson(ws, {
            type: 'error',
            code: 'LIMIT_BELOW_ACTIVE',
            message: `Cannot lower limit to ${nextLimit} while ${room.participants.size} devices are connected.`,
          });
          return;
        }
        if (room.maxParticipants !== nextLimit) {
          room.maxParticipants = nextLimit;
          broadcastRoom(room, {
            type: 'room:limit_updated',
            maxParticipants: nextLimit,
          });
          pushSystemMessage(room, `Host updated room limit to ${nextLimit} devices.`);
        }
        return;
      }

      if (eventType === 'room:extend') {
        if (!sender.isHost) return;
        room.expiresAt = Math.max(room.expiresAt, Date.now()) + 10 * 60 * 1000;
        broadcastRoom(room, { type: 'room:extended', expiresAt: room.expiresAt });
        pushSystemMessage(room, 'Host extended the room by 10 minutes.');
        return;
      }

      if (eventType === 'room:kick' || eventType === 'room:block') {
        if (!sender.isHost) return;
        const targetId = sanitizeText(msg.targetClientId, 80);
        if (!targetId || targetId === sender.clientId) return;
        const target = room.participants.get(targetId);
        if (!target) return;

        if (eventType === 'room:block') {
          room.blockedIds.add(targetId);
        }
        sendJson(target.ws, {
          type: eventType === 'room:block' ? 'room:blocked' : 'room:kicked',
          message:
            eventType === 'room:block'
              ? 'You have been blocked by the host.'
              : 'You have been removed from the room by the host.',
        });
        const targetMeta = socketMeta.get(target.ws);
        if (targetMeta) targetMeta.roomOtp = null;
        room.participants.delete(targetId);
        broadcastParticipants(room);
        pushSystemMessage(
          room,
          eventType === 'room:block'
            ? `${target.name} was blocked by the host.`
            : `${target.name} was removed by the host.`
        );
        return;
      }

      if (eventType === 'room:end') {
        if (!sender.isHost) return;
        broadcastRoom(room, { type: 'room:ended', message: 'The host ended this session.' });
        for (const p of room.participants.values()) {
          const pMeta = socketMeta.get(p.ws);
          if (pMeta) pMeta.roomOtp = null;
        }
        rooms.delete(room.otp);
        return;
      }

      if (eventType === 'message:send') {
        const msgId = sanitizeText(msg.id, 80).trim() || crypto.randomUUID();
        // Idempotent guard against duplicate delivery on reconnect
        if (room.messageIds.has(msgId)) return;

        const msgType = msg.msgType === 'code' || msg.msgType === 'file' ? msg.msgType : 'text';
        const content = sanitizeText(msg.content, MAX_TEXT_LENGTH);
        const recipientIds = Array.isArray(msg.recipientIds)
          ? msg.recipientIds
              .filter((id): id is string => typeof id === 'string' && room.participants.has(id))
              .slice(0, MAX_DEVICE_LIMIT)
          : [];

        let file: FileAttachment | undefined;
        if (msgType === 'file' && msg.file && typeof msg.file === 'object') {
          const rawFile = msg.file as Record<string, unknown>;
          const fileName = sanitizeText(rawFile.name, 180).replace(/[/\\]/g, '_');
          const mimeType = sanitizeText(rawFile.mimeType, 120) || 'application/octet-stream';
          const dataUrl = typeof rawFile.dataUrl === 'string' ? rawFile.dataUrl : '';
          const size = Number(rawFile.size) || 0;

          if (!fileName || !dataUrl.startsWith('data:') || size > MAX_FILE_BYTES || dataUrl.length > MAX_FILE_BYTES * 1.4) {
            sendJson(ws, {
              type: 'error',
              code: 'FILE_TOO_LARGE',
              message: 'File exceeds the 10 MB relay limit or is invalid.',
            });
            return;
          }
          file = { name: fileName, mimeType, size, dataUrl };
        }

        if (msgType !== 'file' && !content.trim()) return;

        const created: SynqMessage = {
          id: msgId,
          roomOtp: room.otp,
          type: msgType,
          senderId: sender.clientId,
          senderName: sender.name,
          senderColorIndex: sender.colorIndex,
          recipientIds,
          content,
          file,
          timestamp: Date.now(),
        };

        room.messages.push(created);
        room.messageIds.add(created.id);
        if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
          const removed = room.messages.shift();
          if (removed) room.messageIds.delete(removed.id);
        }

        if (recipientIds.length === 0) {
          broadcastRoom(room, { type: 'message:created', message: created });
        } else {
          sendJson(sender.ws, { type: 'message:created', message: created });
          for (const rid of recipientIds) {
            if (rid === sender.clientId) continue;
            const rp = room.participants.get(rid);
            if (rp) sendJson(rp.ws, { type: 'message:created', message: created });
          }
        }
        return;
      }

      if (eventType === 'message:delete') {
        const messageId = sanitizeText(msg.messageId, 80);
        const idx = room.messages.findIndex((m) => m.id === messageId);
        if (idx === -1) return;
        const target = room.messages[idx];
        if (target.senderId !== sender.clientId && !sender.isHost) return;
        room.messages.splice(idx, 1);
        room.messageIds.delete(messageId);
        broadcastRoom(room, { type: 'message:deleted', messageId });
        return;
      }

      if (eventType === 'clipboard:update') {
        const text = sanitizeText(msg.text, MAX_TEXT_LENGTH);
        room.clipboardText = text;
        room.clipboardUpdatedBy = sender.name;
        room.clipboardUpdatedAt = Date.now();
        broadcastRoom(room, {
          type: 'clipboard:updated',
          text: room.clipboardText,
          updatedBy: room.clipboardUpdatedBy,
          updatedAt: room.clipboardUpdatedAt,
        });
      }
    });

    ws.on('close', () => {
      detachSocketFromRoom(ws, false);
    });

    ws.on('error', () => {
      detachSocketFromRoom(ws, false);
    });
  });

  // Periodically prune expired rooms and offline participants (>45s stale)
  setInterval(() => {
    const now = Date.now();
    for (const [otp, room] of rooms.entries()) {
      if (room.expiresAt + 5 * 60 * 1000 < now) {
        broadcastRoom(room, { type: 'room:ended', message: 'This session has expired.' });
        rooms.delete(otp);
        continue;
      }

      let removedAny = false;
      for (const [cid, p] of room.participants.entries()) {
        if (p.ws.readyState !== WebSocket.OPEN && now - p.lastSeen > 45_000) {
          room.participants.delete(cid);
          removedAny = true;
          if (room.hostClientId === cid) {
            const nextHost = room.participants.values().next().value as ServerParticipant | undefined;
            if (nextHost) {
              nextHost.isHost = true;
              room.hostClientId = nextHost.clientId;
            }
          }
        }
      }
      if (room.participants.size === 0) {
        rooms.delete(otp);
      } else if (removedAny) {
        broadcastParticipants(room);
      }
    }
  }, 15_000);

  // Mount Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Synq Workspace server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Synq Workspace server:', err);
  process.exit(1);
});
