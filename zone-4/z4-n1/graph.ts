/**
 * z4-n1 · 状态机式编排：显式的图，而不是嵌套 if
 *
 * 验收点（`npm run check z4-n1`）：
 *   1. 顺序执行 a→b→c 到 END，state 补丁逐层合并
 *   2. 按 state 分支走不同路径
 *   3. 有环时被 maxSteps 拦住，status="exhausted"
 *   4. 节点抛错被捕获，status="failed" 且有错误信息（run 本身不抛）
 *   5. 跳到不存在的节点 → failed，错误里带那个节点名
 *
 * 关键：节点是纯函数（state → { next, patch }），编排层只负责按 next 跳、合并 patch。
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
