import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Mp4RunnerLifecycle } from "../src/lib/mp4-runner-lifecycle";

if (process.argv.includes("--shutdown-child")) {
  const runner = new Mp4RunnerLifecycle(async () => {
    await delay(50);
    console.log("CLEANUP");
  });
  let shutdownTask = Promise.resolve();
  const stop = () => { shutdownTask = runner.stop(); };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  await runner.drain(async () => {
    console.log("JOB");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 5000);
      runner.signal.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
    });
    // Deliberately return true: the runner must enforce its own stop flag.
    return true;
  });
  await shutdownTask;
  console.log("CLOSED");
} else {
  test("shutdown prevents another job even when the current job returns true", async () => {
    const runner = new Mp4RunnerLifecycle(async () => {});
    let calls = 0;
    await runner.drain(async () => {
      calls++;
      await runner.stop();
      return true;
    });
    assert.equal(calls, 1);
    assert.equal(runner.stopping, true);
    assert.equal(runner.signal.aborted, true);
  });

  test("shutdown before draining starts no jobs", async () => {
    const runner = new Mp4RunnerLifecycle(async () => {});
    await runner.stop();
    await runner.drain(async () => {
      assert.fail("Must not start a job after shutdown");
    });
  });

  test("shutdown is idempotent and its promise waits for worker cleanup", async () => {
    let calls = 0;
    let cleaned = false;
    const runner = new Mp4RunnerLifecycle(async () => {
      calls++;
      await delay(10);
      cleaned = true;
    });
    const first = runner.stop();
    assert.equal(first, runner.stop());
    assert.equal(cleaned, false);
    await first;
    assert.equal(cleaned, true);
    assert.equal(calls, 1);
  });

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    test(`${signal} stops a real process after cleanup without starting another job`, { timeout: 4000 }, async () => {
      const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--shutdown-child"], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      let errors = "";
      let sent = false;
      child.stdout.on("data", (data: Buffer) => {
        output += data.toString();
        if (!sent && output.includes("JOB\n")) {
          sent = true;
          child.kill(signal);
        }
      });
      child.stderr.on("data", (data: Buffer) => { errors += data.toString(); });
      try {
        const result = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
          child.once("error", reject);
          child.once("exit", (code, signal) => resolve({ code, signal }));
        });
        assert.equal(result.code, 0, errors);
        assert.equal(result.signal, null);
        assert.equal(output.match(/^JOB$/gm)?.length, 1);
        assert.match(output, /CLEANUP\nCLOSED\n/);
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      }
    });
  }
}
