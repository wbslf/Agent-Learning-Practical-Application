#!/usr/bin/env node
/**
 * 「先跑一遍看看」。
 *
 *   npm run try z0-n1       跑这个考点的文件，看它现在的输出
 *   npm run try zone-0     跑整个 Zone 的所有文件
 *
 * 它只做一件事：把 def.files 里的文件挨个执行一遍，原样把输出打给你。
 * 不验收、不计分 —— 验收是 npm run check 的事。
 *
 * 为什么单独做这个命令：Zone 0 的练法是「先看它跑出什么，再改一行看变化」。
 * 如果每次都要先想清楚「这个文件在哪个目录、用什么命令跑」，学习就卡在环境上了。
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { findCheck, hintUnknownId, loadAllChecks, zoneOf } from "./lib/registry.ts";
import { ROOT } from "./lib/paths.ts";
import { resolvePython } from "./lib/py.ts";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

const target = process.argv[2];
if (!target) {
  console.log("用法：npm run try <考点id>      例如 npm run try z0-n1");
  console.log("      npm run try zone-0        把这个 Zone 的所有文件都跑一遍");
  console.log("");
  console.log(`${C.dim}它只是把文件跑一遍给你看输出。验收用 npm run check <考点id>。${C.reset}`);
  process.exit(1);
}

const all = await loadAllChecks();
const picks = target.startsWith("zone-")
  ? zoneOf(all, Number(target.slice(5)))
  : [findCheck(all, target)].filter((c) => c !== undefined);

if (picks.length === 0) {
  console.error(hintUnknownId(all, target));
  process.exit(1);
}

const python = await resolvePython();
let ran = 0;
let failed = 0;

for (const def of picks) {
  for (const rel of def.files) {
    const full = path.join(ROOT, rel);
    if (!existsSync(full)) {
      console.log(`${C.red}跳过 ${rel}${C.reset} ${C.gray}（文件不存在，先跑 npm run reset ${def.id}）${C.reset}`);
      continue;
    }

    const isPy = rel.endsWith(".py");
    if (isPy && python === null) {
      console.log(`${C.red}跳过 ${rel}${C.reset} ${C.gray}（没找到 python 命令）${C.reset}`);
      continue;
    }

    const bin = isPy ? (python as string) : process.execPath;
    const args = isPy ? [full] : [full];
    const shown = isPy ? `${python} ${rel}` : `node ${rel}`;

    console.log(`\n${C.bold}${C.cyan}▶ ${rel}${C.reset}  ${C.gray}${def.id} · ${def.title}${C.reset}`);
    console.log(`${C.gray}  ${shown}${C.reset}`);
    console.log(`${C.gray}${"─".repeat(56)}${C.reset}`);

    // 用 pipe 收一份输出，既能原样打印又能判断"是不是什么都没输出"。
    // 有些关卡（Zone 1~6）的骨架只有导出的函数、没有试跑区，直接跑当然没有输出 ——
    // 这种情况要解释清楚，否则新人会以为"我是不是跑错了命令"。
    const res = spawnSync(bin, args, {
      cwd: ROOT,
      encoding: "utf8",
      env: isPy ? { ...process.env, PYTHONIOENCODING: "utf-8" } : process.env,
    });

    const stdout = res.stdout ?? "";
    const stderr = res.stderr ?? "";
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);

    console.log(`${C.gray}${"─".repeat(56)}${C.reset}`);
    ran += 1;
    if (res.status !== 0) {
      failed += 1;
      console.log(
        `${C.red}这个文件跑出错了（退出码 ${res.status}）${C.reset} ${C.gray}—— 这正是「删一行看报错」会看到的东西。` +
          `\n从最后一行往上读：先说哪个文件第几行，再说是什么错。${C.reset}`,
      );
    } else if (!stdout && !stderr) {
      console.log(
        `${C.gray}（没有输出。这一步是正常的：这个文件只导出函数，没有「试跑区」，` +
          `直接跑它什么都不会打印。）\n要验证做得对不对，用：${C.reset}npm run check ${def.id}`,
      );
    }
  }
}

console.log("");
console.log(
  `${C.bold}跑了 ${ran} 个文件${failed > 0 ? `，其中 ${failed} 个报错` : ""}${C.reset}` +
    ` ${C.gray}· 验收：npm run check ${target}${C.reset}`,
);
process.exit(failed > 0 ? 1 : 0);
