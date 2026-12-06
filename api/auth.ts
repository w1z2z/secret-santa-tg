import { createHmac, timingSafeEqual } from 'node:crypto';
import { Actor, Problem } from './games';

export function authenticate(raw: string, token: string, now = Date.now()): Actor {
  const denied = new Problem(401, 'Откройте приложение заново из Telegram.');
  const fields = new URLSearchParams(raw);
  const hash = fields.get('hash') || '';
  if (!/^[a-f\d]{64}$/i.test(hash) || new Set(fields.keys()).size !== Array.from(fields).length)
    throw denied;
  fields.delete('hash');
  fields.sort();
  const data = Array.from(fields, ([k, v]) => k + '=' + v).join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  const signed = createHmac('sha256', key).update(data).digest();
  if (!timingSafeEqual(signed, Buffer.from(hash, 'hex'))) throw denied;
  const age = now / 1000 - Number(fields.get('auth_date'));
  if (!Number.isFinite(age) || age < -60 || age > 86400) throw denied;
  let user;
  try {
    user = JSON.parse(fields.get('user') || 'null');
  } catch {
    throw denied;
  }
  if (
    !user ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0 ||
    typeof user.first_name !== 'string'
  )
    throw denied;
  return { id: user.id, name: user.first_name };
}
