export const MIN_DEVICE_LIMIT = 5;
export const MAX_DEVICE_LIMIT = 10;
export const DEFAULT_DEVICE_LIMIT = 10;

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file over relay
export const MAX_TEXT_LENGTH = 50000;

/** Expanded from 5 colors (v2.0.0) to 10 distinct high-contrast colors */
export const USER_COLORS: readonly string[] = [
  '#0EA5E9', // Sky (Host default)
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#A855F7', // Purple
  '#F43F5E', // Rose
  '#06B6D4', // Cyan
  '#84CC16', // Lime
  '#F97316', // Orange
  '#6366F1', // Indigo
  '#EC4899', // Pink
];

export type MsgType = 'text' | 'code' | 'file' | 'system';

export type DevicePlatform = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'web';

export interface Participant {
  clientId: string;
  name: string;
  platform: DevicePlatform;
  colorIndex: number;
  isHost: boolean;
  joinedAt: number;
  lastSeen: number;
  online: boolean;
}

export interface FileAttachment {
  name: string;
  size: number;
  mimeType: string;
  dataUrl: string;
}

export interface SynqMessage {
  id: string;
  roomOtp: string;
  type: MsgType;
  senderId: string;
  senderName: string;
  senderColorIndex: number;
  recipientIds: string[]; // empty = broadcast to everyone
  content: string;
  file?: FileAttachment;
  timestamp: number;
}

export interface RoomSnapshot {
  otp: string;
  name: string;
  hostClientId: string;
  maxParticipants: number;
  createdAt: number;
  expiresAt: number;
  participants: Participant[];
  messages: SynqMessage[];
  clipboardText: string;
  clipboardUpdatedBy: string;
  clipboardUpdatedAt: number;
}

export interface RoomStatusInfo {
  exists: boolean;
  otp: string;
  name?: string;
  currentCount?: number;
  maxParticipants?: number;
  isFull?: boolean;
  expiresAt?: number;
}

export type AppView = 'entry' | 'hostSetup' | 'joinSetup' | 'workspace' | 'patches';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
