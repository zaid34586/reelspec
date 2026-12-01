#!/usr/bin/env node
/**
 * ReelSpec CLI - executable entry point.
 * Maps runCli()'s returned code to the process exit code.
 */
import { runCli } from "./cli.js";

runCli(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    const e = err as Error;
    console.error(`✗ Unexpected internal error: ${e?.message ?? err}`);
    if (e?.stack) console.error(e.stack);
    process.exitCode = 1;
  }
);
