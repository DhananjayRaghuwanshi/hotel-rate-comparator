import type { LocalTestWorkflowEnvironmentOptions } from '@temporalio/testing';

type ServerOptions = NonNullable<LocalTestWorkflowEnvironmentOptions['server']>;

/** Set TEMPORAL_CLI_PATH to use an installed Temporal CLI instead of downloading one. */
export function devServerExecutable(): Pick<ServerOptions, 'executable'> {
  const path = process.env.TEMPORAL_CLI_PATH;
  return path ? { executable: { type: 'existing-path', path } } : {};
}
