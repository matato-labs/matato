import type { WebSocket } from 'ws';
import type { HttpContext } from '../httpLifecycle.ts';

export function monitorSocket(socket: WebSocket) {
  let alive = true;
  const heartbeat = setInterval(() => {
    if (!alive) {
      socket.terminate();
      return;
    }
    alive = false;
    socket.ping();
  }, 25_000);

  socket.on('pong', () => {
    alive = true;
  });
  socket.once('close', () => clearInterval(heartbeat));
}

export function openSocket(c: HttpContext, connect: (socket: WebSocket) => void) {
  return c.env.acceptSocket?.(connect) ?? c.body(null, 404);
}
