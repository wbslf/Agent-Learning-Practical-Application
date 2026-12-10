/**
 * z1-n4 · 配置与密钥边界
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 一个服务要从外面拿配置：端口号、模型地址、API key。这些通常放在环境变量里。
 *
 * 环境变量有两个特点，都很要命：
 *   1. **它的值永远是字符串。** PORT=3000 拿到的是 "3000" 而不是 3000。
 *      而且环境变量可能压根不存在、可能是空串、可能是别人乱填的。
 *      所以读取配置这件事，本质上是一份「数据校验」工作，不是「赋值」。
 *   2. **它可能含密钥。** 而配置对象经常被 console.log、被返回给前端、被塞进错误信息。
 *      一次不小心的 log，key 就进了日志系统，然后被全公司看到。
 *
 * 这一关练的就是这两件事：把脏字符串洗成能用的配置，以及让密钥永远不出现。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   环境变量 / env     操作系统给进程传的小纸条，形如 NAME=value。
 *                     代码里通过 process.env.NAME 读。没有这个变量时读到的是 undefined。
 *                     为什么用它而不是写在代码里：同一个程序在不同机器上要连不同的数据库。
 *
 *   NodeJS.ProcessEnv  process.env 的类型名，本质是 Record<string, string | undefined>。
 *                     注意那个 undefined —— 它就是在提醒你「可能没有」。
 *
 *   校验 / validate    检查一个值合不合法。区别在于：合法就用，不合法怎么办？
 *                     本关要求「**静默回落到默认值，绝不抛错**」。理由是：
 *                     配置错了导致整个服务起不来，比用默认端口起来难查得多。
 *                     （反例：数据库连接串写错就应该直接崩，因为用默认值连上去更糟。
 *                       所以「错了该崩还是该兜」要看这个配置的关键程度。）
 *
 *   Number("") === 0   ⚠️ 本关最大的坑。环境变量 PORT= 时读到空串，
 *                     Number("") 给你 0，而 0 端口意味着「随便挑一个」——
 *                     服务能起来，但绑在随机端口上，你的健康检查永远连不上。
 *
 *   Number.isInteger   判断是不是整数。Number.isInteger("3000") 是 false（它是字符串），
 *                     所以要先 Number() 转再判断。
 *
 *   脱敏 / mask        把密钥换成看不出原文的形式，比如 "sk-…7f3a"。
 *                     保留头尾几位是为了「能确认这确实是那一把 key」，但不足以还原它。
 *
 *   递归 / recursive   一个函数调用自己。这里用在 sanitize 上：对象里可能嵌对象、嵌数组，
 *                     要一层层走下去才能确保每个角落的密钥都被替换掉。
 *
 *   正则 / RegExp      字符串的匹配规则。/(api[-_]?key|secret|token|password|authorization)/i
 *                     的意思是「字段名里含这些词之一」，结尾的 i 表示不区分大小写。
 *                     （GLOSSARY 里搜「正则」）
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z1-n4`）
 *   1. 默认值：baseUrl=http://127.0.0.1:11434/v1, port=3000
 *   2. 非法 PORT（"abc"/"0"/"99999"/"3100.5"/""）全部静默回落 3000，不抛错
 *   3. PORT=3100 被正确采纳
 *   4. config 序列化后**不能**包含明文 key，只露 hasApiKey 和 maskedKey
 *   5. sanitize(任意对象) 递归把密钥字段替换成 "***"，不误伤普通字段
 *
 * 【做完这一关你应该能回答】
 *   · 为什么验证 4 特别强调「序列化后」？（因为 JSON.stringify(config) 是最常见的泄漏路径）
 *   · 为什么 maskKey 遇到短于 8 位的 key 直接给 "***"？（
 *       "ab".slice(0,3) + "…" + "ab".slice(-4) 会把整把 key 原样露出来）
 * ══════════════════════════════════════════════════════════════════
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
  //         「缺省」包括两种情况：undefined，和空字符串 ""。
  //         用 env.LLM_BASE_URL || "默认值" 就能一次覆盖两种（空串是假值）。
  // TODO 2: 读 PORT，用 Number.isInteger 校验（注意 Number("") === 0 这个陷阱），
  //         不合法就回落 3000，绝不能抛错
  //         合法的范围是 1..65535；"3100.5" 不是整数也要挡掉。
  // TODO 3: 读 LLM_API_KEY，只输出 hasApiKey 和 maskedKey
  //         maskKey: 太短(<8)就 "***"，否则 `${key.slice(0,3)}…${key.slice(-4)}`
  throw new Error("还没实现 loadConfig");
}

/** 递归脱敏：任何字段名像密钥的，值换成 "***"。 */
export function sanitize(input: unknown): unknown {
  // TODO 4: 递归处理数组和对象；
  //         字段名匹配 /(api[-_]?key|secret|token|password|authorization)/i 且值是字符串时替换成 "***"
  //
  //         骨架：
  //           if (Array.isArray(input)) return input.map(sanitize)
  //           if (input 是普通对象) 逐 key 判断 → 命中就 "***"，否则递归
  //           其他情况（字符串、数字、null）原样返回
  //
  //         ⚠️ 别忘了 null 的判断：typeof null === "object"，不挡住会崩。
  throw new Error("还没实现 sanitize");
}
