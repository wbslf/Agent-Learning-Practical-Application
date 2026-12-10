/**
 * z1-n4 · 配置与密钥边界
 *
 * 目标：从环境变量读配置，做校验 + 默认值；并保证 config 对象里没有明文 key。
 * 验收点（`npm run check z1-n4`）：
 *   1. 默认值：baseUrl=http://127.0.0.1:11434/v1, port=3000
 *   2. 非法 PORT（"abc"/"0"/"99999"/"3100.5"/""）全部静默回落 3000，不抛错
 *   3. PORT=3100 被正确采纳
 *   4. config 序列化后**不能**包含明文 key，只露 hasApiKey 和 maskedKey
 *   5. sanitize(任意对象) 递归把密钥字段替换成 "***"，不误伤普通字段
 */
export interface Config {
  baseUrl: string;
  model: string;
  port: number;
  hasApiKey: boolean;
  /** 脱敏后的展示串，形如 "sk-…7f3a"，没有 key 时是 null */
  maskedKey: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // TODO 1: 读 LLM_BASE_URL / LLM_MODEL，缺省时用本地默认值
  // TODO 2: 读 PORT，用 Number.isInteger 校验（注意 Number("") === 0 这个陷阱），
  //         不合法就回落 3000，绝不能抛错
  // TODO 3: 读 LLM_API_KEY，只输出 hasApiKey 和 maskedKey
  //         maskKey: 太短(<8)就 "***"，否则 `${key.slice(0,3)}…${key.slice(-4)}`
  throw new Error("还没实现 loadConfig");
}

/** 递归脱敏：任何字段名像密钥的，值换成 "***"。 */
export function sanitize(input: unknown): unknown {
  // TODO 4: 递归处理数组和对象；
  //         字段名匹配 /(api[-_]?key|secret|token|password|authorization)/i 且值是字符串时替换成 "***"
  throw new Error("还没实现 sanitize");
}
