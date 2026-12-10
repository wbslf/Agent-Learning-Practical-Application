#!/usr/bin/env node
/**
 * 把指定考点重置成起始骨架（从 templates/ 覆盖回 zone 目录）。
 * 只动该考点声明的文件，不会碰你其他题的代码。
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { hintUnknownId, loadAllChecks, findCheck } from "./lib/registry.ts";
import { ROOT } from "./lib/paths.ts";

const target = process.argv[2];
if (!target) {
  console.log("用法：npm run reset <考点id>      例如 npm run reset z1-n1");
  console.log("      npm run reset zone-2        重置整个 Zone");
  process.exit(1);
}

const all = await loadAllChecks();
const picks = target.startsWith("zone-")
  ? all.filter((c) => c.zone === Number(target.slice(5)))
  : all.filter((c) => c.id === target);

if (picks.length === 0) {
  console.error(hintUnknownId(all, target));
  process.exit(1);
}

let restored = 0;
for (const def of picks) {
  for (const rel of def.files) {
    const tpl = path.join(ROOT, "templates", rel);
    const dest = path.join(ROOT, rel);
    if (!existsSync(tpl)) {
      console.warn(`  ⚠️  没有骨架模板：templates/${rel}（跳过）`);
      continue;
    }
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(tpl, dest);
    console.log(`  ↺ 已重置 ${rel}`);
    restored++;
  }
}

console.log(`\n完成：${restored} 个文件恢复成起始骨架。现在跑 npm run check ${target} 看看原始难度。`);
