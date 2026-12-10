/**
 * z4-n1 · 状态机式编排：显式的图，而不是嵌套 if
 *
 * 简单 Agent 用 while 循环就够了。一旦有分支、有重试、有人工确认，
 * 嵌套 if 会在两周内变成没人敢改的东西。显式的状态图是可维护性的分水岭。
 *
 * 交付物：defineGraph(nodes) → { run(initialState) }
 * 节点是纯函数：读 state，返回「下一个节点 + state 补丁」，或者 end。
 *
 * 验收重点（`npm run check z4-n1`）：
 *   - 顺序执行、按 state 分支
 *   - 每个节点的 step 都被记录下来（可观测）
 *   - 死循环要被 maxSteps 拦住
 *   - 节点抛错时能被捕获成 failed 状态，而不是整个崩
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
  nodes: GraphNode<S>[],
  entry: string,
): Graph<S> {
  const map = new Map<string, GraphNode<S>>();
  for (const n of nodes) {
    if (map.has(n.name)) throw new Error(`节点名重复：${n.name}`);
    map.set(n.name, n);
  }
  if (!map.has(entry)) throw new Error(`入口节点不存在：${entry}`);

  const run = async (initial: S, opts: { maxSteps?: number } = {}): Promise<RunResult<S>> => {
    const maxSteps = opts.maxSteps ?? 30;
    let state: S = { ...initial };
    const steps: StepRecord[] = [];
    let cursor = entry;

    for (let i = 0; i < maxSteps; i++) {
      const node = map.get(cursor);
      if (!node) {
        return {
          status: "failed",
          state,
          steps,
          error: `跳到了一个不存在的节点：${cursor}`,
        };
      }

      const started = Date.now();
      try {
        const result = await node.run(state);
        if (result.patch) state = { ...state, ...result.patch };

        steps.push({
          index: i,
          node: node.name,
          ok: true,
          durationMs: Date.now() - started,
        });

        if (result.next === "END") {
          return { status: "completed", state, steps };
        }
        cursor = result.next;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        steps.push({
          index: i,
          node: node.name,
          ok: false,
          durationMs: Date.now() - started,
          error: message,
        });
        // 节点失败不抛出去：编排层的价值就是把失败关在节点里，让人能回看是哪步炸的
        return { status: "failed", state, steps, error: `节点 ${node.name} 失败：${message}` };
      }
    }

    return {
      status: "exhausted",
      state,
      steps,
      error: `跑了 ${maxSteps} 步还没到 END —— 图里可能有环，或者分支条件永远进不去出口`,
    };
  };

  return { run, nodes: map };
}
