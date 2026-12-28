import { setTimeout as delay } from 'node:timers/promises';
export async function eventually(check: () => unknown, { timeout = 3000, interval = 25 } = {}) {
  const deadline = Date.now() + timeout;
  while (true) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(interval);
    }
  }
}
