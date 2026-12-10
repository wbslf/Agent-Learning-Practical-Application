#!/usr/bin/env node
/**
 * 类型检查。刻意不装 typescript —— 用 Node 自带的类型擦除先做语法验证，
 * 装了 tsc 的话会自动用它做严格检查。
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./lib/paths.ts";

function collect(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) collect(full, out);
    else if (e.name.endsWith(".ts") || e.name.endsWith(".py")) out.push(full);
  }
  return out;
}

const allFiles = collect(ROOT).filter((f) => !f.includes(`${path.sep}scripts${path.sep}`));
const files = allFiles.filter((f) => f.endsWith(".ts"));
const pyFiles = allFiles.filter((f) => f.endsWith(".py"));
console.log(`检查 ${files.length} 个 .ts 文件、${pyFiles.length} 个 .py 文件 …\n`);

// 1) 语法/类型剥离能否通过（Node 自带能力）
let syntaxFails = 0;
for (const f of files) {
  const res = spawnSync(process.execPath, ["--experimental-strip-types", "--check", f], {
    encoding: "utf8",
  });
  const err = (res.stderr ?? "").trim();
  if (res.status !== 0 && err) {
    syntaxFails++;
    console.log(`✗ ${path.relative(ROOT, f)}`);
    console.log(`  ${err.split("\n").slice(0, 3).join("\n  ")}`);
  }
}

// 2) Python：只做语法编译检查（不 import，避免触发副作用）。
//    用 compile() 而不是 py_compile，是因为后者会在 __pycache__ 里留一堆 .pyc。
if (pyFiles.length > 0) {
  const { detectPython } = await import("./lib/py.ts");
  const ver = await detectPython();
  if (ver === null) {
    console.log(`\n⚠️  没找到 python，跳过 ${pyFiles.length} 个 .py 文件的语法检查`);
  } else {
    console.log(`\n用 Python ${ver} 做语法检查 …`);
    for (const f of pyFiles) {
      const res = spawnSync(
        process.env.DOJO_PYTHON ?? (process.platform === "win32" ? "python" : "python3"),
        ["-c", "import sys,pathlib; compile(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'), sys.argv[1], 'exec')", f],
        { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" } },
      );
      const err = (res.stderr ?? "").trim();
      if (res.status !== 0 && err) {
        syntaxFails++;
        console.log(`✗ ${path.relative(ROOT, f)}`);
        console.log(`  ${err.split("\n").slice(0, 4).join("\n  ")}`);
      }
    }
  }
}

// 3) 如果有 tsc 就做严格类型检查
const tscBin = path.join(ROOT, "node_modules", ".bin", process.platform === "win32" ? "tsc.cmd" : "tsc");
if (existsSync(tscBin)) {
  console.log("\n检测到本地 tsc，跑严格类型检查 …");
  const res = spawnSync(tscBin, ["--noEmit", "-p", "tsconfig.json"], { cwd: ROOT, encoding: "utf8" });
  if (res.status === 0) console.log("✓ 类型检查通过");
  else {
    console.log(res.stdout || res.stderr);
    process.exit(1);
  }
} else {
  console.log("（没装 typescript，只做了语法检查。想严格检查：npm i -D typescript @types/node）");
}

console.log(syntaxFails === 0 ? "\n✓ 语法检查全部通过" : `\n✗ ${syntaxFails} 个文件有语法问题`);
process.exit(syntaxFails === 0 ? 0 : 1);
