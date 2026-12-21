import type { ChildEnvironment } from '../pi/environment.ts';

export type BridgePort = {
  /**
   * Replace a session's bridge credential.
   * @param sessionId - Session receiving access.
   * @param agentId - Owning agent, or null for an unassigned session.
   * @param generation - Runtime generation authorized by the credential.
   * @returns The new bearer token.
   */
  issue(sessionId: string, agentId: number | null, generation: string): string;

  /**
   * Remove bridge access for a session.
   * @param sessionId - Session whose access must end.
   * @param generation - Restrict removal to this generation when supplied.
   * @returns Nothing.
   */
  revoke(sessionId: string, generation?: string): void;

  /**
   * Move existing credentials to the current runtime generation.
   * @param sessionId - Session whose credential changes.
   * @param generation - New authorized generation.
   * @returns Nothing.
   */
  updateGeneration(sessionId: string, generation: string): void;
};

export type HarnessOptions = {
  executable?: string;
  executableArgs?: Array<string>;
  workingDirectory: string;
  packageRoot?: string;
  memoryDirectory?: string;
  customPackageRoot?: string;
  databasePath?: string;
  /** Read the user's configured IANA timezone when a session starts. */
  timezone?: () => string;
  environment?: ChildEnvironment;
  /**
   * Read bridge readiness.
   * @returns The listening URL, or an empty string before startup.
   */
  baseUrl?: () => string;
  bridge?: BridgePort;
  commandTimeoutMs?: number;
  shutdownGraceMs?: number;
};
