/**
 * z4-n1 · 状态机式编排：显式的图，而不是嵌套 if
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 一个真实任务很少只有一步：「先查用户 → 如果欠费就发提醒，否则查订单 → 汇总 → 结束」。
 * 新手写法是层层嵌套的 if/else，写到第三个分支就开始看不懂了。
 * 更糟的是：**你没法从代码里看出"一共有哪几步"**，也没法在中间暂停。
 *
 * 这一关换个写法：把每一步单独写成一个小函数（叫"节点"），
 * 然后让一个"编排层"按每个节点说的「下一步去哪」往下走。
 *
 * 好处有三个：
 *   1. 一眼能看出全貌（图在代码里，不在你的脑子里）
 *   2. 能加步数上限，防死循环
 *   3. 每个节点是纯函数，能单独测 —— 这是最重要的一条
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   状态机 / state machine
 *                     一个有「状态」和「转移」的机器。听着抽象，
 *                     其实你每天都在用：订单的"待支付→已支付→已发货"就是一个状态机。
 *
 *   state              当前的所有数据（用户是谁、查到了什么、走到了哪）。
 *                     编排层把它一路传下去。
 *
 *   patch              「要改哪些字段」，不是「完整的新 state」。
 *                     用 patch 的好处：节点只关心自己改的值，别的字段不会误伤。
 *                     合并方式是 { ...state, ...patch }（浅合并，z0-n8 见过）。
 *
 *   next               下一个节点的名字。"END" 是一个特殊值，表示走完了。
 *
 *   纯函数 / pure function
 *                     同样输入永远同样输出、不改外部任何东西的函数。
 *                     为什么强调："节点是纯函数"意味着它好测、好重跑、好并行。
 *                     （注意：真实节点里要调模型、查数据库 —— 那就不是纯的了。
 *                       但"尽量把决策逻辑保持纯"仍然是好习惯）
 *
 *   编排层 / orchestrator
 *                     负责"按 next 跳、合并 patch、记日志、管上限"的那层代码。
 *                     它自己不干业务，只调度。
 *
 *   maxSteps           最多走几步。⚠️ 必须有：图里可能有环（A→B→A），
 *                     没有上限就是无限循环。
 *
 *   exhausted          状态名：步数用完了还没走到 END。这个词比 "error" 准确 ——
 *                     它不一定是错，只是没跑完。
 *
 *   failed             状态名：某个节点抛错，或者 next 指向了不存在的节点。
 *
 *   ⚠️ run 本身不抛     注意验收第 4 条：节点抛错时 run 要**捕获**并返回 status:"failed"，
 *                     而不是把错误抛给调用方。为什么：编排器是个"长跑"的东西，
 *                     一次失败应该变成一条可读的记录，而不是让整个进程崩掉。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z4-n1`）
 *   1. 顺序执行 a→b→c 到 END，state 补丁逐层合并
 *   2. 按 state 分支走不同路径
 *   3. 有环时被 maxSteps 拦住，status="exhausted"
 *   4. 节点抛错被捕获，status="failed" 且有错误信息（run 本身不抛）
 *   5. 跳到不存在的节点 → failed，错误里带那个节点名
 *
 * 【关键】节点是纯函数（state → { next, patch }），编排层只负责按 next 跳、合并 patch。
 *
 * 【做完这一关你应该能回答】
 *   · 为什么第 5 条要求「错误里带那个节点名」？（否则你只知道"跳错了"，不知道跳去了哪）
 *   · 嵌套 if 也能跑同样的逻辑，为什么还要费劲写成图？（可观测、可暂停、可单测）
 * ══════════════════════════════════════════════════════════════════
 */
export type NodeResult<S> =
  | { next: string; patch?: Partial<S> }
  | { next: "END"; patch?: Partial<S> };

export interface GraphNode<S> {
  name: string;
  run: (state: S) => NodeResult<S> | Promise<NodeResult<S>>;
}

export interface StepRecord {
  index: number;
  node: string;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface RunResult<S> {
  status: "completed" | "failed" | "exhausted";
  state: S;
  steps: StepRecord[];
  error?: string;
}

export interface Graph<S> {
  run: (initial: S, opts?: { maxSteps?: number }) => Promise<RunResult<S>>;
  nodes: Map<string, GraphNode<S>>;
}

export function defineGraph<S extends Record<string, unknown>>(
  _nodes: GraphNode<S>[],
  _entry: string,
): Graph<S> {
  // TODO 1: 建 name→node 的 Map（重名抛错），校验 entry 存在
  //
  // TODO 2: run(initial, { maxSteps = 30 })：
  //   循环 maxSteps 次：
  //     - node 不存在 → { status:"failed", error:`跳到了不存在的节点：${cursor}` }
  //     - try: await node.run(state)，合并 patch，记 step（含 durationMs）
  //       next === "END" → { status:"completed" }
  //     - catch: 记失败的 step（ok:false + error），return { status:"failed", error }
  //   跑满还没 END → { status:"exhausted", error:"…可能有环" }
  throw new Error("还没实现 defineGraph");
}
