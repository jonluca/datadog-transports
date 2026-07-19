import { afterEach, describe, expect, it, vi } from "vitest";

import { DataDogTransport } from "../src/DataDogTransport";
import { IsomorphicFetchHttpLibrary } from "../src/http";

const createTransport = (config: Record<string, unknown>, submitLog: ReturnType<typeof vi.fn>) => {
  const transport = Object.create(DataDogTransport.prototype);
  transport.config = config;
  transport.apiInstance = { submitLog };
  return transport as {
    sendLogs(options: { logsToSend: Array<Record<string, unknown>>; bucketName: string }): Promise<void>;
  };
};

describe("log delivery", () => {
  it("makes the initial attempt when retries is zero", async () => {
    const submitLog = vi.fn().mockResolvedValue(undefined);
    const transport = createTransport({ retries: 0 }, submitLog);

    await transport.sendLogs({ logsToSend: [{ message: "hello" }], bucketName: "test" });

    expect(submitLog).toHaveBeenCalledTimes(1);
  });

  it("reports the last error after the configured retries", async () => {
    const error = new Error("Datadog rejected the request");
    const submitLog = vi.fn().mockRejectedValue(error);
    const onError = vi.fn();
    const logs = [{ message: "hello" }];
    const transport = createTransport({ retries: 2, onError }, submitLog);

    await transport.sendLogs({ logsToSend: logs, bucketName: "test" });

    expect(submitLog).toHaveBeenCalledTimes(3);
    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(error, logs);
  });
});

describe("HTTP transport", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("propagates network failures instead of fabricating success", async () => {
    const error = new Error("connection refused");
    globalThis.fetch = vi.fn().mockRejectedValue(error);
    const library = new IsomorphicFetchHttpLibrary();
    const request = {
      getBody: () => "payload",
      getHeaders: () => ({}),
      getHttpConfig: () => ({ compress: false, signal: undefined }),
      getHttpMethod: () => "POST",
      getUrl: () => "http://127.0.0.1:1/logs",
    };

    await expect(library.send(request as never)).rejects.toBe(error);
  });
});
