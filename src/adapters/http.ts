/** JSON over HTTPS with typed failures. Only reads are retried; writes are reconciled by the caller. */
import { setTimeout as sleep } from "node:timers/promises";
import type { z } from "zod";
import { tail } from "../domain/redact.ts";
import { UpstreamError } from "./ports.ts";

export type Fetch = typeof fetch;

export interface HttpOptions {
  base: string;
  headers: Record<string, string>;
  fetch?: Fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
}

const MAX_READ_ATTEMPTS = 4;

function categorize(status: number, rateRemaining: string | null): UpstreamError["category"] {
  if (status === 429 || (status === 403 && rateRemaining === "0")) return "rate_limited";
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 404) return "not_found";
  if (status === 408) return "timeout";
  if (status >= 500) return "unavailable";
  return "rejected";
}

export class JsonHttp {
  readonly #options: HttpOptions;

  constructor(options: HttpOptions) {
    this.#options = options;
  }

  async #once<T>(method: "GET" | "POST", path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    const request = this.#options.fetch ?? fetch;
    let response: Response;
    try {
      response = await request(new URL(path, this.#options.base), {
        method,
        headers: { ...this.#options.headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(this.#options.timeoutMs ?? 30_000)
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "Error";
      const category = name === "TimeoutError" ? "timeout" : "unavailable";
      throw new UpstreamError(category, `${method} ${path.split("?")[0]}: ${name}`);
    }
    const text = await response.text();
    if (!response.ok) {
      const category = categorize(response.status, response.headers.get("x-ratelimit-remaining"));
      throw new UpstreamError(category, `${method} ${path.split("?")[0]} returned ${response.status}: ${tail(text, 300)}`);
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new UpstreamError("malformed", `${method} ${path.split("?")[0]} did not return JSON`);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new UpstreamError("malformed", `${path.split("?")[0]}: ${issue?.path.join(".")}: ${issue?.message}`);
    }
    return parsed.data;
  }

  async get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#once("GET", path, schema);
      } catch (error) {
        if (!(error instanceof UpstreamError) || !error.retryable || attempt >= MAX_READ_ATTEMPTS) throw error;
        const delay = (this.#options.retryDelayMs ?? 1000) * 2 ** (attempt - 1);
        await sleep(delay + Math.random() * delay);
      }
    }
  }

  post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
    return this.#once("POST", path, schema, body);
  }
}
