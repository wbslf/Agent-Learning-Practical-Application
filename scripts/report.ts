#!/usr/bin/env node
/**
 * 生成一份自包含的进度报告：`npm run report` → `data/report.html`
 *
 * 为什么是「静态 HTML」而不是「Web 应用」：
 *   - 这个训练场的核心动作是「写代码 → 跑命令 → 读报错」。界面的自然形态是
 *     编辑器 + 终端，不是浏览器。在浏览器里写代码反而离真实工作环境更远。
 *   - 但终端里的 `npm run dojo` 看完就滚没了，也没法存档或发给别人。
 *     所以这里补的是「快照」，不是「界面」。
 *
 * 三条硬约束：
 *   1. **零外部请求**。CSS / 数据 / 脚本全部内联，双击就能开（file:// 可用），
 *      断网、换机器、发给别人都一样能看。所以没有 CDN、没有 web font、
 *      也没有 fetch。
 *   2. **不引依赖**。手写模板字符串，不装模板引擎。
 *   3. **必须转义**。失败缺口里会出现 `<>`（比如类型错误信息、泛型），
 *      不转义就会把页面结构冲坏 —— 这个文件里所有插值都走 esc()。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadAllChecks, isUnlocked, zoneOf, zoneNumbers, ZONE_META } from "./lib/registry.ts";
import { loadProgress, completedSet, summarize, type Progress } from "./lib/progress.ts";
import { DATA_DIR, ROOT } from "./lib/paths.ts";

const OUTPUT = path.join(DATA_DIR, "report.html");

/** HTML 转义。缺口文本里有 `<`、`>`、`&`，不转义会把结构冲坏。 */
function esc(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Status = "passed" | "reference" | "failed" | "todo" | "locked";

interface Row {
  id: string;
  title: string;
  kind: string;
  xp: number;
  status: Status;
  canRun: boolean;
  attempts: number;
  gaps: string[];
  goals: string[];
  hints: string[];
  files: string[];
}

const STATUS_TEXT: Record<Status, string> = {
  passed: "已通过",
  reference: "看过答案",
  failed: "未通过",
  todo: "待做",
  locked: "未解锁",
};

function rowsOf(all: Awaited<ReturnType<typeof loadAllChecks>>, p: Progress, done: Set<string>): Row[] {
  return all.map((c) => {
    const rec = p.records[c.id];
    const passed = done.has(c.id);
    const seen = p.seen.includes(c.id);
    const tried = (rec?.attempts ?? 0) > 0;
    const canRun = isUnlocked(all, c.id, done);

    // 顺序有讲究：passed 优先；`seen` 是"跑通了但代码和答案一样"，
    // 这时 rec.passed 是 false，必须单独判，否则会显示成"未通过"，误导。
    let status: Status;
    if (passed) status = "passed";
    else if (seen) status = "reference";
    else if (tried) status = "failed";
    else if (canRun) status = "todo";
    else status = "locked";

    return {
      id: c.id,
      title: c.title,
      kind: c.kind,
      xp: c.xp,
      status,
      canRun,
      attempts: rec?.attempts ?? 0,
      gaps: rec?.lastGaps ?? [],
      goals: c.goals.map((g) => g.text),
      hints: c.hints,
      files: c.files,
    };
  });
}

function renderRow(row: Row): string {
  const isBoss = row.kind === "boss";
  const hasDetail = row.gaps.length > 0 || row.goals.length > 0;
  const attempts = row.attempts > 0 && row.status !== "passed" ? `<span class="att">试过 ${row.attempts} 次</span>` : "";

  const gapsHtml =
    row.gaps.length > 0
      ? `<div class="gaps"><div class="gaps-title">${row.gaps.length} 处缺口</div>${row.gaps
          .map((g) => `<pre class="gap">${esc(g)}</pre>`)
          .join("")}</div>`
      : "";

  return `
    <article class="row s-${row.status}">
      <div class="row-head">
        <span class="dot" aria-hidden="true"></span>
        <code class="id">${esc(row.id)}</code>
        <span class="title">${esc(row.title)}</span>
        <span class="meta">
          <span class="kind ${isBoss ? "boss" : ""}">${isBoss ? "BOSS" : "考点"}</span>
          <span class="xp">${row.xp} XP</span>
          <span class="badge b-${row.status}">${STATUS_TEXT[row.status]}</span>
          ${attempts}
        </span>
      </div>
      ${
        hasDetail
          ? `<details class="more">
        <summary>${row.gaps.length > 0 ? "看缺口 / 验收点 / 提示" : "验收点 / 提示"}</summary>
        ${gapsHtml}
        <div class="block">
          <div class="block-title">验收点（${row.goals.length}）</div>
          <ol class="goals">${row.goals.map((g) => `<li>${esc(g)}</li>`).join("")}</ol>
        </div>
        <div class="block">
          <div class="block-title">要改的文件</div>
          <ul class="files">${row.files.map((f) => `<li><code>${esc(f)}</code></li>`).join("")}</ul>
        </div>
        ${
          row.hints.length > 0
            ? `<div class="block">
          <div class="block-title">卡住了看这里</div>
          <ul class="hints">${row.hints.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
        </div>`
            : ""
        }
      </details>`
          : ""
      }
    </article>`;
}

async function main(): Promise<void> {
  const all = await loadAllChecks();
  const p = loadProgress();
  const done = completedSet(p);
  const sum = summarize(p, all);
  const rows = rowsOf(all, p, done);

  const total = all.length;
  const passedCount = rows.filter((r) => r.status === "passed").length;
  const pct = total > 0 ? Math.round((passedCount / total) * 100) : 0;
  const zones = zoneNumbers(all);

  // 等级进度按「本关所需 XP」算，和终端面板保持一致
  const levelRatio = sum.needed > 0 ? Math.min(1, sum.intoLevel / sum.needed) : 0;

  // 「下一步」的优先级：先修已经试过但没过的，再去做没碰过的。
  // 只找"待做"是错的 —— 会让人跳过手里那个卡住的关，去开新的，
  // 结果旧问题越积越多（这个 bug 我自己踩过一次）。
  const failedFirst = rows.find((r) => r.status === "failed");
  const nextTodo = rows.find((r) => r.status === "todo");
  const next = failedFirst ?? nextTodo;
  const nextIsRetry = failedFirst !== undefined;

  const nextHtml = next
    ? `<div class="next">${nextIsRetry ? "先把这关修通：" : "下一步："}<b>${esc(next.id)}</b> ${esc(next.title)}
         <div><span class="cmd mono">npm run check ${esc(next.id)}</span></div>
       </div>`
    : `<div class="next"><b>全部 ${total} 关已通关。</b>你现在能自己写一个能上线的 Agent 服务了。</div>`;

  const zonesHtml = zones
    .map((zone) => {
      const meta = ZONE_META[zone] ?? { name: `Zone ${zone}`, tagline: "" };
      const zRows = rows.filter((r) => all.find((c) => c.id === r.id)?.zone === zone);
      const zPassed = zRows.filter((r) => r.status === "passed").length;
      const zPct = zRows.length > 0 ? Math.round((zPassed / zRows.length) * 100) : 0;
      // 徽标由 ZONE_META.tag 决定，不从 requires 推断 —— Zone 0 也有 requires（空数组），
      // 但它是入口不是支线，用 requires 判断会把它错标成「独立支线」。
      const tag = meta.tag ?? "";

      return `
    <section class="zone">
      <div class="zone-head">
        <div class="zone-title">
          <span class="znum">${zone}</span>
          <h2>${esc(meta.name)}</h2>
          ${tag ? `<span class="tag">${esc(tag)}</span>` : ""}
        </div>
        <div class="zone-stat">${zPassed}/${zRows.length}</div>
      </div>
      <p class="tagline">${esc(meta.tagline)}</p>
      <div class="zbar"><i style="width:${zPct}%"></i></div>
      <div class="rows">${zRows.map(renderRow).join("")}</div>
    </section>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Agent Dojo · 进度报告</title>
<style>
  /* 全部内联：不留任何外部请求，file:// 直接可看 */
  :root{
    --bg:#f6f7f9; --card:#ffffff; --ink:#1a1d21; --dim:#6b7280; --line:#e3e6ea;
    --green:#12855b; --green-bg:#e6f5ee; --red:#c0392b; --red-bg:#fdecea;
    --amber:#9a6a00; --amber-bg:#fdf3da; --gray:#5b6470; --gray-bg:#eef0f3;
    --accent:#3a5bd9; --accent-soft:#e8ecfb;
  }
  @media (prefers-color-scheme: dark){
    :root{
      --bg:#14171a; --card:#1b1f23; --ink:#e6e8eb; --dim:#98a1ac; --line:#2b3138;
      --green:#4ade80; --green-bg:#14301f; --red:#f87171; --red-bg:#3a1a18;
      --amber:#f5c451; --amber-bg:#3a2e10; --gray:#98a1ac; --gray-bg:#232a31;
      --accent:#7c9bff; --accent-soft:#1e2740;
    }
  }
  *{box-sizing:border-box}
  body{
    margin:0; padding:28px 20px 64px; background:var(--bg); color:var(--ink);
    font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
    -webkit-font-smoothing:antialiased;
  }
  .wrap{max-width:1040px;margin:0 auto}
  code,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace}

  header{margin-bottom:28px}
  h1{margin:0 0 4px;font-size:22px;letter-spacing:.2px}
  .sub{color:var(--dim);font-size:13px;margin:0}

  .hero{
    background:var(--card);border:1px solid var(--line);border-radius:14px;
    padding:22px 24px;margin:18px 0 30px;
  }
  .hero-top{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
  .lvl{font-size:28px;font-weight:700;color:var(--accent)}
  .lvl-title{font-size:16px;font-weight:600}
  .xp{margin-left:auto;font-size:13px;color:var(--dim)}
  .xp b{font-size:20px;color:var(--ink);font-variant-numeric:tabular-nums}

  .bar{height:8px;background:var(--gray-bg);border-radius:99px;overflow:hidden;margin:14px 0 8px}
  .bar>i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),#5b8def);border-radius:99px}
  .bar-note{display:flex;justify-content:space-between;font-size:12px;color:var(--dim)}

  .next{
    margin-top:16px;padding:12px 14px;border-radius:10px;
    background:var(--accent-soft);border:1px solid var(--line);
  }
  .next b{color:var(--accent)}
  .next .cmd{display:inline-block;margin-top:6px;background:var(--card);border:1px solid var(--line);
    border-radius:6px;padding:2px 8px;font-size:13px}

  .zone{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px 22px;margin-bottom:18px}
  .zone-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .zone-title{display:flex;align-items:center;gap:10px;min-width:0}
  .znum{
    width:26px;height:26px;flex:0 0 26px;border-radius:8px;background:var(--accent-soft);color:var(--accent);
    display:grid;place-items:center;font-size:13px;font-weight:700
  }
  h2{margin:0;font-size:16px;font-weight:650}
  .tag{font-size:11px;padding:2px 7px;border-radius:99px;background:var(--amber-bg);color:var(--amber);white-space:nowrap}
  .zone-stat{font-size:13px;color:var(--dim);font-variant-numeric:tabular-nums;flex:0 0 auto}
  .tagline{margin:6px 0 12px;font-size:13px;color:var(--dim)}
  .zbar{height:5px;background:var(--gray-bg);border-radius:99px;overflow:hidden;margin-bottom:14px}
  .zbar>i{display:block;height:100%;background:var(--accent);border-radius:99px}

  .rows{display:flex;flex-direction:column;gap:2px}
  .row{border-top:1px solid var(--line);padding:10px 0}
  .row:first-child{border-top:none}
  .row-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .dot{width:8px;height:8px;border-radius:99px;flex:0 0 8px;background:var(--gray)}
  .s-passed .dot{background:var(--green)}
  .s-failed .dot{background:var(--red)}
  .s-reference .dot{background:var(--amber)}
  .s-locked .dot{background:transparent;border:1.5px solid var(--gray);width:9px;height:9px}
  .id{font-size:12.5px;color:var(--dim);background:var(--gray-bg);padding:1px 6px;border-radius:5px}
  .title{font-size:14px;font-weight:550}
  .s-locked .title,.s-locked .id{color:var(--dim);opacity:.7}
  .meta{margin-left:auto;display:flex;align-items:center;gap:8px;flex:0 0 auto}
  .kind{font-size:11px;color:var(--gray);background:var(--gray-bg);padding:1px 6px;border-radius:5px}
  .kind.boss{color:var(--amber);background:var(--amber-bg);font-weight:650}
  .xp{font-size:12px;color:var(--dim);font-variant-numeric:tabular-nums;min-width:52px;text-align:right}
  .badge{font-size:11.5px;padding:2px 8px;border-radius:99px;white-space:nowrap}
  .b-passed{color:var(--green);background:var(--green-bg)}
  .b-failed{color:var(--red);background:var(--red-bg)}
  .b-reference{color:var(--amber);background:var(--amber-bg)}
  .b-todo{color:var(--accent);background:var(--accent-soft)}
  .b-locked{color:var(--gray);background:var(--gray-bg)}
  .att{font-size:11.5px;color:var(--dim)}

  .more{margin:8px 0 2px 18px}
  .more>summary{
    cursor:pointer;font-size:12.5px;color:var(--accent);list-style:none;
    padding:3px 0 3px 14px;user-select:none;width:fit-content;position:relative
  }
  .more>summary::-webkit-details-marker{display:none}
  /* 三角形用 border 画，不用 ▸ 字符 —— 那个字形在中文回退字体里常常缺失，
     缺失时会显示成 · 或方块，看起来像渲染坏了 */
  .more>summary::before{
    content:"";position:absolute;left:0;top:50%;margin-top:-4px;
    width:0;height:0;border-left:5px solid currentColor;
    border-top:4px solid transparent;border-bottom:4px solid transparent;
    transition:transform .15s ease
  }
  .more[open]>summary::before{transform:rotate(90deg)}

  .gaps{margin:8px 0 10px;padding:10px 12px;background:var(--red-bg);border-radius:8px}
  .gaps-title{font-size:12px;font-weight:650;color:var(--red);margin-bottom:6px}
  .gap{
    margin:0 0 8px;font-size:12.5px;line-height:1.6;white-space:pre-wrap;word-break:break-word;
    color:var(--ink);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace
  }
  .gap:last-child{margin-bottom:0}

  .block{margin:0 0 12px}
  .block-title{font-size:12px;font-weight:650;color:var(--dim);margin-bottom:4px}
  .goals,.files,.hints{margin:0;padding-left:20px;font-size:13px;color:var(--dim)}
  .goals li,.files li,.hints li{margin:2px 0}
  .files code{font-size:12.5px;color:var(--ink);background:var(--gray-bg);padding:1px 5px;border-radius:4px}

  footer{margin-top:30px;padding-top:16px;border-top:1px solid var(--line);font-size:12.5px;color:var(--dim)}
  footer code{background:var(--gray-bg);padding:1px 6px;border-radius:4px;color:var(--ink)}

  @media (max-width:640px){
    body{padding:18px 12px 40px}
    .meta{margin-left:0;width:100%;justify-content:flex-start}
    .xp{min-width:auto;text-align:left}
  }
  @media print{
    body{background:#fff;color:#000;padding:0}
    .more{display:none}
    .zone{break-inside:avoid}
  }
</style>
</head>
<body>
<div class="wrap">

  <header>
    <h1>Agent Dojo · 进度报告</h1>
    <p class="sub">生成于 ${esc(new Date().toLocaleString("zh-CN", { hour12: false }))} · 共 ${total} 关 · ${sum.xp} XP</p>
  </header>

  <div class="hero">
    <div class="hero-top">
      <span class="lvl">Lv.${sum.level}</span>
      <span class="lvl-title">${esc(sum.levelTitle)}</span>
      <span class="xp"><b>${sum.xp}</b> XP · 已通关 <b>${passedCount}</b>/${total}</span>
    </div>
    <div class="bar"><i style="width:${Math.round(levelRatio * 100)}%"></i></div>
    <div class="bar-note">
      <span>${levelRatio >= 1 && sum.intoLevel === sum.needed ? "已达最高等级" : `距下一级还差 ${Math.max(0, sum.needed - sum.intoLevel)} XP`}</span>
      <span>${pct}% 关卡已通过</span>
    </div>
    ${
      // 「下一步」的优先级：先修已经试过但没过的，再去做没碰过的。
      // 只找"待做"是错的 —— 会让人跳过手里那个卡住的关去开新的，旧问题越积越多。
      nextHtml
    }
  </div>

  ${zonesHtml}

  <footer>
    这份报告是快照，不会自动更新。重新生成：<code>npm run report</code>　·　终端面板：<code>npm run dojo</code><br>
    卡片折叠里能看每关的验收点、要改的文件和卡住时的提示。缺口信息来自最近一次 <code>npm run check</code>。
  </footer>

</div>
</body>
</html>
`;

  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(OUTPUT, html, "utf8");

  const rel = path.relative(ROOT, OUTPUT);
  console.log(`✓ 报告已生成：${rel}`);
  console.log(`  Lv.${sum.level} ${sum.levelTitle} · ${sum.xp} XP · ${passedCount}/${total} 关已通过`);
  const failedRows = rows.filter((r) => r.status === "failed");
  if (failedRows.length > 0) {
    console.log(`  有 ${failedRows.length} 关未通过，缺口已写进报告：${failedRows.map((r) => r.id).join(", ")}`);
  }
  console.log(`\n打开方式：双击 ${rel}，或把路径粘到浏览器地址栏（不需要起服务）。`);
  console.log(`这个文件在 data/ 下，已被 .gitignore 排除 —— 不会把你的进度提交到仓库。`);
}

main().catch((err) => {
  console.error("生成报告失败：", err);
  process.exit(1);
});
