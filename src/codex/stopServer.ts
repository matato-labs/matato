import { execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

import { signalProcessGroup, type ProcessOwnership } from '../pi/processOwnership.ts';

/** Allow a graceful stdio shutdown, then terminate any remaining owned processes. */
export async function stopServer(
  child: ChildProcessWithoutNullStreams,
  exited: Promise<void>,
  ownership: ProcessOwnership,
  graceMs = 500,
): Promise<void> {
  const pid = child.pid;
  if (!pid) return exited;

  const running = () => child.exitCode === null && child.signalCode === null;
  if (process.platform === 'win32') {
    if (running()) await promisify(execFile)('taskkill', ['/PID', String(pid), '/T', '/F']);
  } else {
    child.stdin.end();
    await Promise.race([exited, delay(graceMs, undefined, { ref: false })]);
    if (running()) {
      await signalProcessGroup(pid, 'SIGTERM');
      await Promise.race([exited, delay(graceMs, undefined, { ref: false })]);
    }
    await signalProcessGroup(pid, 'SIGKILL');
    await ownership.kill();
    await ownership.cleanArtifacts();
  }

  await Promise.race([exited, delay(2_000, undefined, { ref: false })]);
  if (running()) throw new Error('Could not confirm Codex termination');
}
