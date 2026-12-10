/**
 * z1-n4 · 配置与密钥的边界
 *
 * 这条看着枯燥，但它是真实事故里最常见的成因：key 进了前端 bundle、进了 git 历史。
 *
 * 交付物：导出 loadConfig()，从环境变量读配置，返回带上默认值与校验结果的对象。
 *
 * 要求：
 *   - LLM_BASE_URL 缺省时用 "http://127.0.0.1:11434/v1"
 *   - config 里**不能**出现明文 key 的字段名（apiKey / LLM_API_KEY 之类）：
 *     只允许暴露 hasApiKey: boolean 和 redact() 这样的脱敏形式
 *   - PORT 非法（非数字/超范围）时回落到 3000，且不抛错
 *   - 导出一个 sanitize(obj) 用于把任意对象里的密钥字段替换成 "***"
 */

export interface Config {
  baseUrl: string;
  model: string;
  port: number;
  hasApiKey: boolean;
  /** 脱敏后的展示串，形如 "sk-…7f3a"，没有 key 时是 null */
  maskedKey: string | null;
}

const SECRET_KEY_PATTERN = /(api[-_]?key|secret|token|password|authorization)/i;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const baseUrl = env.LLM_BASE_URL?.trim() || "http://127.0.0.1:11434/v1";
  const model = env.LLM_MODEL?.trim() || "mock-gpt-4o-mini";

  const rawPort = env.PORT?.trim();
  const parsed = rawPort ? Number(rawPort) : NaN;
  const port = Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : 3000;

  const key = env.LLM_API_KEY?.trim() ?? "";
  return {
    baseUrl,
    model,
    port,
    hasApiKey: key.length > 0,
    maskedKey: key.length > 0 ? maskKey(key) : null,
  };
}

function maskKey(key: string): string {
  if (key.length <= 8) return "***";
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}

/** 递归脱敏：任何字段名像密钥的，值换成 "***"。 */
export function sanitize(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(sanitize);
  if (input === null || typeof input !== "object") return input;

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (SECRET_KEY_PATTERN.test(k) && typeof v === "string" && v.length > 0) {
      out[k] = "***";
    } else {
      out[k] = sanitize(v);
    }
  }
  return out;
}
