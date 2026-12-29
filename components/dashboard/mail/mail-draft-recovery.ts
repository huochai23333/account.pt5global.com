"use client";

import type { MailDraftContent, MailDraftRef } from "@/lib/mail/mail-draft-types";

export interface RecoveryDraft {
  composer: MailDraftContent;
  threadId: string | null;
  saved: MailDraftRef;
  recoveryId: string;
  attempted?: MailDraftContent;
}

const MAX_AGE = 24 * 60 * 60 * 1000;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const writes = new Map<string, symbol>();
const leases = new Map<string, { ready: Promise<boolean>; release: () => void }>();

function isId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function prefix(viewerId: string) {
  return "pt5:mail-draft-recovery:v1:" + encodeURIComponent(viewerId) + ":";
}

// 活跃编辑器持有临时锁，关闭标签页后浏览器立即释放，恢复无需等待心跳超时。
async function claim(slot: string) {
  const current = leases.get(slot);
  if (current) return current.ready;
  try {
    const locks = navigator.locks;
    if (!locks) return true;
    let release!: () => void;
    const done = new Promise<void>((resolve) => { release = resolve; });
    const ready = new Promise<boolean>((resolve) => {
      void locks.request(slot, { ifAvailable: true }, (lock) => {
        resolve(Boolean(lock));
        if (lock) return done;
      }).catch(() => resolve(true));
    });
    leases.set(slot, { ready, release });
    const claimed = await ready;
    if (!claimed && leases.get(slot)?.ready === ready) leases.delete(slot);
    return claimed;
  } catch {
    // 不支持 Web Locks 的浏览器仍可按独立 recoveryId 暂存。
    return true;
  }
}

function fromBase64(value: string) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

function toBase64(value: Uint8Array) {
  let binary = "";
  for (let i = 0; i < value.length; i += 0x4000) {
    binary += String.fromCharCode(...value.subarray(i, i + 0x4000));
  }
  return btoa(binary);
}

function importKey(key: string) {
  const bytes = fromBase64(key);
  if (bytes.length !== 32) throw new Error("invalid_recovery_key");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

function params(slot: string, at: number, iv: Uint8Array<ArrayBuffer>) {
  if (iv.length !== 12) throw new Error("invalid_recovery_iv");
  return { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(slot + ":" + at) };
}

function content(input: MailDraftContent, threadId: string | null): MailDraftContent {
  const { mode, to, bcc, subject, body, attachmentIds, attachments } = input;
  if (mode !== (threadId ? "reply" : "new") ||
      ![to, bcc, subject, body].every(field => typeof field === "string") ||
      !Array.isArray(attachmentIds) || !Array.isArray(attachments) ||
      attachmentIds.length !== attachments.length ||
      attachments.some((file, index) => !isId(file.id) || attachmentIds[index] !== file.id ||
        typeof file.name !== "string")) throw new Error("invalid_recovery_content");
  return { mode, to, bcc, subject, body, attachmentIds, attachments: attachments.map(({ id, name }) => ({ id, name })) };
}

function checked(value: RecoveryDraft, slot: string, viewerId: string): RecoveryDraft {
  const { recoveryId, threadId, saved, composer, attempted } = value;
  const { id, revision, sendKey } = saved;
  if (!isId(recoveryId) || slot !== prefix(viewerId) + recoveryId ||
      (threadId !== null && !isId(threadId)) || !isId(id) ||
      !Number.isSafeInteger(revision) || revision < 0 ||
      !(isId(sendKey) || (revision === 0 && sendKey === ""))) throw new Error("invalid_recovery_draft");
  return {
    recoveryId, threadId, saved: { id, revision, sendKey }, composer: content(composer, threadId),
    ...(attempted === undefined ? {} : { attempted: content(attempted, threadId) }),
  };
}

export async function writeRecovery(viewerId: string, key: string | undefined, value: RecoveryDraft): Promise<void> {
  if (!viewerId || !key) return;
  const slot = prefix(viewerId) + value.recoveryId;
  const ticket = Symbol();
  writes.set(slot, ticket);
  try {
    const at = Date.now();
    const bytes = new TextEncoder().encode(JSON.stringify(checked(value, slot, viewerId)));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const secret = await importKey(key);
    if (writes.get(slot) !== ticket || !await claim(slot)) return;
    const encrypted = await crypto.subtle.encrypt(params(slot, at, iv), secret, bytes);
    if (writes.get(slot) !== ticket) return;
    window.localStorage.setItem(slot, JSON.stringify({ at, iv: toBase64(iv), data: toBase64(new Uint8Array(encrypted)) }));
  } catch {
    // 禁用存储、配额不足或 WebCrypto 不可用时，绝不回退为明文写入。
  } finally {
    if (writes.get(slot) === ticket) writes.delete(slot);
  }
}

export function clearRecovery(viewerId: string, recoveryId: string): void {
  const slot = prefix(viewerId) + recoveryId;
  writes.delete(slot);
  leases.get(slot)?.release();
  leases.delete(slot);
  try {
    window.localStorage.removeItem(slot);
  } catch {
    // 存储被禁用也要先让尚未完成的加密任务失效。
  }
}

export async function readRecovery(viewerId: string, key: string | undefined): Promise<RecoveryDraft | null> {
  if (!viewerId || !key) return null;
  try {
    const store = window.localStorage;
    const start = prefix(viewerId);
    const candidates: Array<{ slot: string; raw: string; at: number; iv: string; data: string }> = [];
    for (let i = store.length - 1; i >= 0; --i) {
      const slot = store.key(i);
      if (!slot?.startsWith(start)) continue;
      const raw = store.getItem(slot);
      if (!raw) continue;
      try {
        const { at, iv, data } = JSON.parse(raw);
        if (!Number.isSafeInteger(at) || at > Date.now()) continue;
        if (Date.now() - at >= MAX_AGE) store.removeItem(slot);
        else if (typeof iv === "string" && typeof data === "string") candidates.push({ slot, raw, at, iv, data });
      } catch {
        // 跳过单条损坏记录，继续查找其他可恢复邮件。
      }
    }
    if (!candidates.length) return null;
    const secret = await importKey(key);
    for (const { slot, raw, at, iv, data } of candidates.sort((a, b) => b.at - a.at)) {
      try {
        const bytes = await crypto.subtle.decrypt(params(slot, at, fromBase64(iv)), secret, fromBase64(data));
        const draft = checked(JSON.parse(new TextDecoder().decode(bytes)), slot, viewerId);
        if (store.getItem(slot) === raw && await claim(slot) && store.getItem(slot) === raw) return draft;
      } catch {
        // 密钥已轮换或密文认证失败时继续检查下一条。
      }
    }
  } catch {
    // 浏览器恢复副本不可用时，服务端草稿箱仍可用。
  }
  return null;
}
