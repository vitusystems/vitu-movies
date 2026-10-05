/** Shutdown state belongs to the runner as well as the worker it invokes. */
export class Mp4RunnerLifecycle {
  private requested = false;
  private shutdownPromise: Promise<void> | undefined;
  private controller = new AbortController();

  constructor(private readonly stopWorker: () => Promise<void>) {}

  get stopping(): boolean {
    return this.requested;
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  stop(): Promise<void> {
    if (!this.requested) {
      this.requested = true;
      this.controller.abort();
      this.shutdownPromise = (async () => this.stopWorker())();
    }
    return this.shutdownPromise!;
  }

  async drain(runOne: () => Promise<boolean>): Promise<void> {
    while (!this.requested && await runOne()) {}
  }
}
