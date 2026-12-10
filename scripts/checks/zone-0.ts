/**
 * Zone 0 · 预备营的验收断言。
 *
 * 这一层刻意「不考语法」，只考三件事：
 *   1. 你写的东西跑出来的结果对不对（不管你怎么写）
 *   2. 边界输入有没有处理（空、零、负数、切在汉字中间）
 *   3. 有没有踩那几个一定会踩的坑（NaN、浅拷贝、边收边 toString、for 里 await）
 *
 * 断言信息尽量写成「人话」：不光说期望什么，还说**为什么**要这样。
 * 因为 Zone 0 的人还没建立直觉，只告诉他"期望 3 实际 2"，他学不到东西。
 */
import { AssertionError, expect, type CheckContext, type CheckDefinition } from "../lib/checker.ts";

const HELLO = "zone-0/z0-n1/hello.ts";
const BAG = "zone-0/z0-n2/bag.ts";
const MATH = "zone-0/z0-n3/math.ts";
const WAIT = "zone-0/z0-n4/wait.ts";
const ERRORS = "zone-0/z0-n5/errors.ts";
const BYTES = "zone-0/z0-n6/bytes.ts";
const STREAM = "zone-0/z0-n7/stream.ts";
const JSONS = "zone-0/z0-n8/json.ts";
const SHAPES = "zone-0/z0-n9/shapes.ts";
const MAIN = "zone-0/z0-n9/main.ts";
const PY = "zone-0/z0-n10/basics.py";
const PY_CART = "zone-0/z0-n11/cart.py";
const PY_PAIRS = "zone-0/z0-n12/pairs.py";

/** 跑一段代码，把它抛出来的错误信息抓回来。没抛错就是不合格。 */
function messageOf(fn: () => unknown, why: string): string {
  try {
    fn();
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
  throw new AssertionError(why);
}

/** 同一个意思的简写。 */
function mustThrow(fn: () => unknown, why: string): string {
  return messageOf(fn, why);
}

// ---------------------------------------------------------------
// z0-n1 打印与字符串
// ---------------------------------------------------------------
type HelloMod = {
  greet: (name: string) => string;
  line: (char: string, times: number) => string;
  greetAll: (names: string[]) => string;
};

const z0n1: CheckDefinition = {
  id: "z0-n1",
  node: "foundation/f1-strings",
  zone: 0,
  kind: "exercise",
  xp: 20,
  title: "打印与字符串：把一句话拼出来",
  brief:
    "最小的一步：把字符串拼对、把一串字符重复出来、把多行用换行符连起来。全是语法，没有陷阱，目的是让你先习惯「改代码 → 跑一遍 → 看输出」这个循环。",
  requires: [],
  files: [HELLO],
  hints: [
    "模板字符串用反引号包起来，里面 ${name} 会被换成变量的值。反引号在键盘左上角，和 ~ 同一个键。",
    "字符串方法 repeat(n) 会让它自己重复 n 次；repeat(0) 得到空字符串。",
    "把数组连成一段文字用 join(\"\\n\")，括号里那个就是「每项之间插什么」。空数组 join 出来是空字符串，不用特判。",
  ],
  goals: [
    {
      text: "greet 拼出来的格式是「你好，名字！」",
      async test(ctx) {
        const m = await ctx.load<HelloMod>(HELLO);
        expect.ok(typeof m.greet === "function", "hello.ts 里没找到导出的 greet（export 关键字别漏）");
        expect.equal(m.greet("阿罗"), "你好，阿罗！", "打招呼的格式必须是「你好，阿罗！」——中文全角逗号和感叹号");
        expect.equal(m.greet(""), "你好，！", "名字是空字符串时也要照格式拼出来，不能特判成别的样子（空名字在真实数据里很常见）");
        expect.equal(m.greet("a-b"), "你好，a-b！", "名字里带符号也要原样拼进去，不要做任何替换");
      },
    },
    {
      text: "line 能重复任意次，包括 0 次",
      async test(ctx) {
        const m = await ctx.load<HelloMod>(HELLO);
        expect.equal(m.line("-", 5), "-----", "line(\"-\", 5) 应该是 5 个横线");
        expect.equal(m.line("-", 1), "-", "line(\"-\", 1) 是 1 个");
        expect.equal(m.line("*", 0), "", "line(\"*\", 0) 必须是空字符串 —— 重复 0 次就是什么都没有，不能返回 1 个");
        expect.equal(m.line("ab", 2), "abab", "重复的单位是整段字符串，不是单个字符");
      },
    },
    {
      text: "greetAll 每人一行，空数组返回空字符串",
      async test(ctx) {
        const m = await ctx.load<HelloMod>(HELLO);
        expect.equal(
          m.greetAll(["阿罗", "小满"]),
          "你好，阿罗！\n你好，小满！",
          "两个人就要两行，中间用换行符 \\n 隔开（不是逗号、不是空格）",
        );
        expect.equal(
          m.greetAll([]),
          "",
          "没人可打招呼时返回空字符串。返回 undefined 或 null 的话，上层一拼接就会出现 \"undefined\" 这种脏数据",
        );
        expect.equal(m.greetAll(["阿罗"]), "你好，阿罗！", "只有一个人时不能多出一个换行");
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n2 对象与数组
// ---------------------------------------------------------------
type Item = { name: string; price: number; qty?: number };
type BagMod = {
  total: (items: Item[]) => number;
  namesOf: (items: Item[]) => string[];
  expensive: (items: Item[], min: number) => Item[];
  withQty: (items: Item[]) => Item[];
};

const z0n2: CheckDefinition = {
  id: "z0-n2",
  node: "foundation/f2-objects",
  zone: 0,
  kind: "exercise",
  xp: 25,
  title: "对象与数组：不改别人的数据",
  brief:
    "数据在现实里长这样：一个数组，里面装一堆对象。本关练四件事——求和要带上件数、取字段、过滤加排序、以及最重要的那条纪律：不要改调用方传进来的对象。",
  requires: [],
  files: [BAG],
  hints: [
    "qty 可能不存在。item.qty ?? 1 的意思是「没有就按 1」。不要用 || ，因为 qty 是 0 的时候 || 会把 0 换成 1。",
    "filter 返回新数组，sort 是**原地排序**。所以要在 filter 出来的数组上 sort，这样原数组的顺序才不受影响。",
    ".sort((a, b) => b.price - a.price) 是从高到低；不写比较函数的话，它会把数字当字符串排，100 会排在 20 前面。",
    "{...item, qty: 1} 是「复制这个对象，然后覆盖 qty」。想返回新对象就用它，别去改 item.qty。",
  ],
  goals: [
    {
      text: "total 会把件数算进去，没写件数按 1 件",
      async test(ctx) {
        const m = await ctx.load<BagMod>(BAG);
        expect.ok(typeof m.total === "function", "bag.ts 里没找到导出的 total");
        expect.equal(
          m.total([
            { name: "红烧肉", price: 38, qty: 2 },
            { name: "米饭", price: 3 },
          ]),
          79,
          "38 × 2 + 3 × 1 = 79。少乘件数的话会得到 41 —— 那种错误不会报警，只会让账目悄悄变少",
        );
        expect.equal(m.total([]), 0, "空购物车总价是 0");
        expect.equal(m.total([{ name: "白饭", price: 2, qty: 0 }]), 0, "件数是 0 就按 0 算，不能用 || 把它变成 1");
      },
    },
    {
      text: "namesOf 返回名字数组，而且是新数组",
      async test(ctx) {
        const m = await ctx.load<BagMod>(BAG);
        const items: Item[] = [
          { name: "红烧肉", price: 38 },
          { name: "米饭", price: 3 },
        ];
        expect.deepEqual(m.namesOf(items), ["红烧肉", "米饭"], "要的是名字数组，不是对象被 String() 之后的那串 \"[object Object]\"");
        const out = m.namesOf(items);
        expect.ok(out !== items, "要把名字挑出来放进新数组，不能把传进来的数组原样交回去（类型都不一样）");
      },
    },
    {
      text: "expensive 会过滤、会从高到低排，且不动原数组",
      async test(ctx) {
        const m = await ctx.load<BagMod>(BAG);
        const items: Item[] = [
          { name: "便宜货", price: 1 },
          { name: "贵的", price: 100 },
          { name: "中等", price: 50 },
        ];
        const picked = m.expensive(items, 10);
        expect.deepEqual(
          picked.map((i) => i.name),
          ["贵的", "中等"],
          "价格不低于 10 的只有「贵的」和「中等」，而且要贵的排前面",
        );
        expect.deepEqual(
          items.map((i) => i.name),
          ["便宜货", "贵的", "中等"],
          "原数组的顺序被你的排序搞乱了。sort 是在原数组上动的，所以要先 filter 出新数组再排",
        );
        expect.deepEqual(m.expensive(items, 1000), [], "没有符合条件的就返回空数组，不要返回 null");
      },
    },
    {
      text: "withQty 返回新数组，原对象一个字节都不动",
      async test(ctx) {
        const m = await ctx.load<BagMod>(BAG);
        const items: Item[] = [
          { name: "米饭", price: 3 },
          { name: "可乐", price: 6, qty: 3 },
        ];
        const out = m.withQty(items);
        expect.deepEqual(
          out,
          [
            { name: "米饭", price: 3, qty: 1 },
            { name: "可乐", price: 6, qty: 3 },
          ],
          "没写件数的补成 1，已经写好 3 的要保持 3",
        );
        expect.equal(
          items[0]?.qty,
          undefined,
          "你把调用方的对象改了。真实项目里同一个对象可能同时被三处代码用着，你悄悄改了 qty，" +
            "别处的逻辑就会莫名其妙出错 —— 而且这个 bug 极难查。用 {...item} 造一个新的。",
        );
        expect.ok(out[0] !== items[0], "要返回新对象，不能原地修改后再把原数组交回去");
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n3 函数与返回值
// ---------------------------------------------------------------
type MathMod = {
  clamp: (n: number, min: number, max: number) => number;
  average: (nums: number[]) => number | null;
  percent: (part: number, whole: number) => string;
};

const z0n3: CheckDefinition = {
  id: "z0-n3",
  node: "foundation/f3-functions",
  zone: 0,
  kind: "exercise",
  xp: 25,
  title: "函数与返回值：边界情况才是难点",
  brief:
    "三个小函数，正常输入都好写。真正要练的是边界：超出范围、空数组、除以零。线上出事几乎全在这三种输入上，而不是「主流程」。",
  requires: [],
  files: [MATH],
  hints: [
    "夹在中间：Math.min(Math.max(n, min), max)。先抬到不低于 min，再压到不超过 max，顺序反了就是错的。",
    "空数组没有平均值。返回 null 表示「没有」，返回 0 会被当成「平均值是 0」，返回 NaN 会一路污染后面的计算。",
    "toFixed(1) 保留一位小数，但它是补零的：50 会变成 \"50.0\"。要判断一下结尾是不是 \".0\"，是就去掉那两个字符。",
  ],
  goals: [
    {
      text: "clamp 上下界都夹住",
      async test(ctx) {
        const m = await ctx.load<MathMod>(MATH);
        expect.ok(typeof m.clamp === "function", "math.ts 里没找到导出的 clamp");
        expect.equal(m.clamp(5, 0, 10), 5, "在范围内就原样返回");
        expect.equal(m.clamp(-1, 0, 10), 0, "小于下界要抬到 0");
        expect.equal(m.clamp(99, 0, 10), 10, "大于上界要压到 10 —— 只夹了一边的话这里会返回 99");
        expect.equal(m.clamp(0, 0, 10), 0, "正好等于下界，保持不变");
        expect.equal(m.clamp(10, 0, 10), 10, "正好等于上界，保持不变");
      },
    },
    {
      text: "average 空数组返回 null，不是 NaN",
      async test(ctx) {
        const m = await ctx.load<MathMod>(MATH);
        expect.equal(m.average([1, 2, 3]), 2, "1+2+3 除以 3 等于 2");
        expect.equal(m.average([5]), 5, "只有一个元素时平均值就是它自己");
        expect.equal(
          m.average([]),
          null,
          "空数组要返回 null。「没有平均值」和「平均值是 0」必须分得开 —— 返回 0 会让报表上凭空多出一堆假的 0；" +
            "返回 NaN 更糟，它不会报错，只会把后面碰过它的计算全部变成 NaN",
        );
      },
    },
    {
      text: "percent 保留一位小数、去掉末尾 .0",
      async test(ctx) {
        const m = await ctx.load<MathMod>(MATH);
        expect.equal(m.percent(1, 2), "50%", "50.0 要把末尾的 .0 去掉，写 \"50%\" 而不是 \"50.0%\"");
        expect.equal(m.percent(1, 3), "33.3%", "1/3 是 33.3333…，只留一位小数");
        expect.equal(m.percent(1, 1), "100%", "100.0 也要去掉 .0");
        expect.equal(m.percent(0, 5), "0%", "0 就是 0%");
        expect.equal(m.percent(2, 3), "66.7%", "保留一位时要四舍五入，不是截断");
      },
    },
    {
      text: "percent 分母是 0 时不能吐出 Infinity",
      async test(ctx) {
        const m = await ctx.load<MathMod>(MATH);
        expect.equal(
          m.percent(1, 0),
          "—",
          "被除数是 0 的时候，JS 会给出 Infinity 而不报错。直接拼到界面上就是 \"Infinity%\" —— " +
            "用户看不懂，你也查不出原因。这里要求返回一个破折号「—」表示「没法算」",
        );
        expect.equal(m.percent(0, 0), "—", "0/0 是 NaN，同样不能漏到界面上");
        expect.equal(m.percent(1, -5), "—", "负的分母也算「没法算」");
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n4 等待与并发
// ---------------------------------------------------------------
type Batch = { values: number[]; ms: number };
type WaitMod = {
  delay: <T>(ms: number, value: T) => Promise<T>;
  sequential: (values: number[]) => Promise<Batch>;
  parallel: (values: number[]) => Promise<Batch>;
};

const z0n4: CheckDefinition = {
  id: "z0-n4",
  node: "foundation/f4-async",
  zone: 0,
  kind: "exercise",
  xp: 35,
  title: "等待与并发：async / await",
  brief:
    "整条路线里最重要的一关。同样是等 4 个 40 毫秒的任务，串行要 160 毫秒，并发只要 40 多毫秒。要修的就是「在 for 循环里 await」这个看着对、其实是串行的写法。",
  requires: [],
  files: [WAIT],
  hints: [
    "await 的意思是「等这个完成再往下走」。所以 for 循环里 await，等于一件一件排着队做。",
    "想并发：先用 map 把每个任务都**启动**起来（这时候 Promise 已经在跑了），拿到一个 Promise 数组，再 Promise.all(数组) 一起等。",
    "Promise.all 返回的数组顺序**永远和输入一致**，不是完成顺序。所以千万别用 push 收集结果——那样顺序会变成「谁先完成谁在前」。",
    "空数组交给 Promise.all 会立刻返回空数组，不会报错。但如果你自己在里面创建信号量/连接池，要记得先处理空的情况。",
  ],
  goals: [
    {
      text: "delay 真的等了那么久，并把值交回来",
      async test(ctx) {
        const m = await ctx.load<WaitMod>(WAIT);
        expect.ok(typeof m.delay === "function", "wait.ts 里没找到导出的 delay");
        const started = Date.now();
        const value = await m.delay(60, "结果");
        const elapsed = Date.now() - started;
        expect.equal(value, "结果", "delay 要把传进去的值原样交回来");
        expect.ok(elapsed >= 55, `delay(60) 只用了 ${elapsed}ms，太短了 —— 定时器没生效`);
        expect.ok(elapsed < 1000, `delay(60) 用了 ${elapsed}ms，太久了 —— 是不是哪里写成了固定长等待`);
      },
    },
    {
      text: "sequential 的结果和输入顺序一致",
      async test(ctx) {
        const m = await ctx.load<WaitMod>(WAIT);
        const out = await m.sequential([10, 20, 30]);
        expect.deepEqual(out.values, [100, 200, 300], "每项要乘 10，顺序和输入一致");
      },
    },
    {
      text: "parallel 的结果顺序也是输入顺序（不是完成顺序）",
      async test(ctx) {
        const m = await ctx.load<WaitMod>(WAIT);
        // 故意让第一项最慢：如果按完成顺序收集，结果会被倒过来。
        const out = await m.parallel([50, 30, 10]);
        expect.deepEqual(
          out.values,
          [500, 300, 100],
          "结果必须和输入一一对应。调用方是按位置取数的 —— 顺序错了，就是把 A 的结果配给了 B，" +
            "全程不报错，只是数据静默错位，这类 bug 能查一整天",
        );
      },
    },
    {
      text: "parallel 真的并发了：总耗时接近最慢的那一项",
      async test(ctx) {
        const m = await ctx.load<WaitMod>(WAIT);
        const values = [40, 40, 40, 40];
        const seq = await m.sequential(values);
        const par = await m.parallel(values);
        expect.ok(
          seq.ms >= 150,
          `sequential 跑 4 个 40ms 只用了 ${seq.ms}ms，说明 delay 没真的等（串行至少要 160ms）`,
        );
        expect.ok(
          par.ms < seq.ms * 0.6,
          `parallel 用了 ${par.ms}ms，串行用了 ${seq.ms}ms —— 相差不到一半，说明根本没并发。` +
            "原因几乎一定是：在 for 循环里 await 了。await 是排队的，一个等完才轮到下一个。",
        );
        expect.ok(par.ms >= 30, `parallel 只用了 ${par.ms}ms，比单项的 40ms 还短，结果不可信`);
        expect.deepEqual(par.values, [400, 400, 400, 400], "并发不该影响计算结果");
      },
    },
    {
      text: "空数组不会把程序搞崩",
      async test(ctx) {
        const m = await ctx.load<WaitMod>(WAIT);
        const seq = await m.sequential([]);
        const par = await m.parallel([]);
        expect.deepEqual(seq.values, [], "空输入要有空结果");
        expect.deepEqual(par.values, [], "空输入要有空结果，不能报错");
        expect.ok(par.ms < 100, `空数组居然等了 ${par.ms}ms`);
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n5 报错与 try/catch
// ---------------------------------------------------------------
type ParseResult = { ok: true; value: number } | { ok: false; error: string };
type ErrorMod = {
  toNumber: (text: string) => number;
  safeToNumber: (text: string) => ParseResult;
  toNumbers: (list: string[]) => number[];
};

const z0n5: CheckDefinition = {
  id: "z0-n5",
  node: "foundation/f5-errors",
  zone: 0,
  kind: "exercise",
  xp: 30,
  title: "报错与 try/catch：别让 NaN 悄悄流下去",
  brief:
    "把「不是数字的文字」转成数字，这一步每天都在发生：读配置、解析模型返回的参数、把表单里的字符串转成数。默认的 Number() 不会报错，它给你 NaN 然后一路污染。本关练的是主动检查、主动报错、把错误信息写成能用的线索。",
  requires: [],
  files: [ERRORS],
  hints: [
    "Number(\"\") 是 0，Number(\" \") 也是 0 —— 所以空白字符串必须自己挡掉，否则「没填」会被当成「填了 0」。",
    "Number(\"abc\") 和 Number(\"12px\") 都是 NaN。Number.isFinite(x) 能同时挡住 NaN 和 Infinity。",
    "抛错要带上下文：new Error(`第 ${i + 1} 个有问题：${原因}`)。只写「格式错误」，用户得自己一条条试。",
    "catch 里不要什么都不做。哪怕只是 console.error 一下，也比把线索扔掉强。",
  ],
  goals: [
    {
      text: "toNumber 能转正常数字，包括两头有空格",
      async test(ctx) {
        const m = await ctx.load<ErrorMod>(ERRORS);
        expect.ok(typeof m.toNumber === "function", "errors.ts 里没找到导出的 toNumber");
        expect.equal(m.toNumber("12"), 12, "\"12\" 要转成数字 12");
        expect.equal(m.toNumber(" 3.5 "), 3.5, "两头的空格要去掉再转 —— 表单和配置文件里的值经常带空格");
        expect.equal(m.toNumber("-0.5"), -0.5, "负数和小数都要支持");
      },
    },
    {
      text: 'toNumber("abc")、空字符串、"12px" 都必须报错',
      async test(ctx) {
        const m = await ctx.load<ErrorMod>(ERRORS);
        const msgAbc = mustThrow(
          () => m.toNumber("abc"),
          "\"abc\" 这种明显不是数字的输入必须抛错。现在它安静地返回了 NaN —— " +
            "NaN 不会中断任何东西，它只是悄悄把后面碰过它的结果全变成 NaN",
        );
        expect.includes(msgAbc, "abc", `错误信息要带上出问题的原文，实际是：「${msgAbc}」。不带原文的错误等于没报`);
        mustThrow(
          () => m.toNumber(""),
          '空字符串必须抛错。Number("") 是 0 —— 这是最阴的一种「静默正确」：用户没填，系统记成了 0',
        );
        mustThrow(
          () => m.toNumber("   "),
          '全是空格也算空。"  " 同样会让 Number 给出 0',
        );
        mustThrow(
          () => m.toNumber("12px"),
          '"12px" 必须报错。Number 只认「整串都是数字」，但它不会告诉你哪里不对，只会给 NaN',
        );
      },
    },
    {
      text: "safeToNumber 不抛错，把失败装在盒子里交回来",
      async test(ctx) {
        const m = await ctx.load<ErrorMod>(ERRORS);
        const good = m.safeToNumber("12");
        expect.ok(good.ok === true, '"12" 应该成功，返回 { ok: true, value: 12 }');
        expect.equal(good.ok === true ? good.value : null, 12, "成功时 value 要是 12");
        const bad = m.safeToNumber("abc");
        expect.ok(bad.ok === false, '失败时不能抛错，要返回 { ok: false, error: "..." }');
        if (bad.ok === false) {
          expect.ok(
            bad.error.length > 0,
            "失败时要给出原因。写一个空字符串等于什么都没说 —— 调用方只能干瞪眼",
          );
          expect.includes(bad.error, "abc", "原因里最好带上原文，这样看日志时一眼能定位");
        }
      },
    },
    {
      text: "toNumbers 遇到坏数据要报错，并说清是第几个",
      async test(ctx) {
        const m = await ctx.load<ErrorMod>(ERRORS);
        expect.deepEqual(m.toNumbers(["1", "2.5", "-3"]), [1, 2.5, -3], "全是好的就正常返回");
        const msg = mustThrow(
          () => m.toNumbers(["1", "x", "3"]),
          "有一项是坏的就必须抛错，不能把它变成 NaN 混在数组里交出去",
        );
        expect.includes(
          msg,
          "2",
          `错误信息里要指明是第 2 个坏了，实际是：「${msg}」。` +
            "只有一句「不是合法数字」，用户得自己一条条试 —— 而真实数据可能有一万行",
        );
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n6 字符 vs 字节
// ---------------------------------------------------------------
type BytesMod = {
  bytesOf: (s: string) => number;
  charsOf: (s: string) => number;
  explain: (s: string) => { chars: number; utf16: number; bytes: number };
  truncateBytes: (s: string, max: number) => string;
};

const z0n6: CheckDefinition = {
  id: "z0-n6",
  node: "foundation/f6-bytes",
  zone: 0,
  kind: "exercise",
  xp: 30,
  title: "字符 vs 字节：长度有四种意思",
  brief:
    "“中”.length 是 1，占 3 个字节；“😀”.length 是 2，占 4 个字节。content-length、上传限制、字段长度都按字节算，而「几个字」要按字符算。混用就会出现「限 10 个字，三个 emoji 就超了」或者截断后出现 “红�”。",
  requires: [],
  files: [BYTES],
  hints: [
    "Buffer.byteLength(s, \"utf8\") 算 UTF-8 字节数。中文 3 字节，emoji 4 字节，英文 1 字节。",
    "s.length 数的是 UTF-16 单元。emoji 占 2 个单元，所以 \"😀\".length === 2。想数真正的字符用 [...s].length。",
    "按字节截断：一个字符一个字符往里加，每加一个就累计它的字节数，超了立刻停。这样永远不会把字符切一半。",
  ],
  goals: [
    {
      text: "bytesOf 算的是 UTF-8 字节数",
      async test(ctx) {
        const m = await ctx.load<BytesMod>(BYTES);
        expect.ok(typeof m.bytesOf === "function", "bytes.ts 里没找到导出的 bytesOf");
        expect.equal(m.bytesOf("abc"), 3, "英文一个字母 1 字节");
        expect.equal(m.bytesOf("中"), 3, "一个汉字在 UTF-8 里是 3 字节 —— 不是 1");
        expect.equal(m.bytesOf("红烧肉"), 9, "三个汉字 9 字节");
        expect.equal(m.bytesOf("😀"), 4, "一个 emoji 是 4 字节");
        expect.equal(m.bytesOf(""), 0, "空字符串 0 字节");
      },
    },
    {
      text: "charsOf 数的是人眼看到的字符",
      async test(ctx) {
        const m = await ctx.load<BytesMod>(BYTES);
        expect.equal(m.charsOf("红烧肉"), 3, "三个字就是 3");
        expect.equal(
          m.charsOf("😀"),
          1,
          "一个 emoji 在人眼里是 1 个字符。但 \"😀\".length 是 2 —— 这就是必须区分「UTF-16 单元」和「字符」的原因",
        );
        expect.equal(m.charsOf("a😀b"), 3, "混排也要数对");
      },
    },
    {
      text: "explain 把三种长度一次说清",
      async test(ctx) {
        const m = await ctx.load<BytesMod>(BYTES);
        expect.deepEqual(
          m.explain("中"),
          { chars: 1, utf16: 1, bytes: 3 },
          "「中」：1 个字符、1 个 UTF-16 单元、3 个字节",
        );
        expect.deepEqual(
          m.explain("😀"),
          { chars: 1, utf16: 2, bytes: 4 },
          "「😀」：1 个字符，但占 2 个 UTF-16 单元、4 个字节 —— 三个数字全不一样，这就是本关的核心",
        );
      },
    },
    {
      text: "truncateBytes 不超字节、不切坏字",
      async test(ctx) {
        const m = await ctx.load<BytesMod>(BYTES);
        expect.equal(m.truncateBytes("红烧肉", 4), "红", "只够放一个汉字（3 字节），第二个放不下就别硬塞");
        expect.equal(m.truncateBytes("红烧肉", 3), "红", "正好 3 字节，放一个");
        expect.equal(m.truncateBytes("红烧肉", 2), "", "连一个汉字都放不下，就返回空字符串 —— 不能硬切出半个字");
        expect.equal(m.truncateBytes("红烧肉", 100), "红烧肉", "足够大就原样返回");
        expect.equal(m.truncateBytes("", 10), "", "空字符串怎么截都是空的");
        expect.equal(
          m.truncateBytes("a😀", 4),
          "a",
          "a 占 1 字节，😀 占 4 字节，加起来 5 超过 4，所以只能留 a，不能把 emoji 切成两半",
        );
      },
    },
    {
      text: "截断结果永远是合法 UTF-8，字节数不超过上限",
      async test(ctx) {
        const m = await ctx.load<BytesMod>(BYTES);
        const samples = ["红烧肉的做法很简单", "a😀b😀c", "Hello 世界 123"];
        for (const s of samples) {
          for (let max = 0; max <= Buffer.byteLength(s, "utf8"); max += 1) {
            const out = m.truncateBytes(s, max);
            const size = Buffer.byteLength(out, "utf8");
            expect.ok(size <= max, `truncateBytes("${s}", ${max}) 返回了 ${size} 字节，超过上限`);
            expect.ok(
              !out.includes("\uFFFD"),
              `truncateBytes("${s}", ${max}) 的结果里有替换字符 � —— 说明把一个字符切成了两半。` +
                "字节切对了、字符切碎了，这种数据写进数据库就永远修不回来了",
            );
            expect.ok(s.startsWith(out), `truncateBytes("${s}", ${max}) 的结果必须是原文的前缀`);
          }
        }
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n7 流
// ---------------------------------------------------------------
type Collected = { text: string; bytes: number; chunks: number };
type StreamMod = { collect: (source: AsyncIterable<Uint8Array>) => Promise<Collected> };

const z0n7: CheckDefinition = {
  id: "z0-n7",
  node: "foundation/f7-stream",
  zone: 0,
  kind: "exercise",
  xp: 30,
  title: "流：边收边转字符串会切坏汉字",
  brief:
    "网络数据是一块一块到的，块边界完全不受你控制——它随时能切在一个汉字的三个字节中间。本关要你把「先攒够字节、最后只转一次」这条纪律变成肌肉记忆。Zone 1 的手写服务器全靠它。",
  requires: [],
  files: [STREAM],
  hints: [
    "Buffer 是「一串字节」，Uint8Array 是它的底层类型。Buffer.isBuffer 判断一下，不是就 Buffer.from 转过去。",
    "for await (const piece of source) 会一块一块拿到数据，拿完自动结束，不用自己判断「还有没有」。",
    "关键是最后一步：Buffer.concat(所有块).toString(\"utf8\")，只转一次。中途任何一次 toString 都可能把汉字切开。",
  ],
  goals: [
    {
      text: "一次到齐的流能正确收完",
      async test(ctx) {
        const m = await ctx.load<StreamMod>(STREAM);
        expect.ok(typeof m.collect === "function", "stream.ts 里没找到导出的 collect");
        const { Readable } = await import("node:stream");
        const one = Readable.from([Buffer.from("abc", "utf8")]);
        const got = await m.collect(one);
        expect.equal(got.text, "abc", "text 应该是 abc");
        expect.equal(got.bytes, 3, "bytes 是 3");
        expect.equal(got.chunks, 1, "只有一块，chunks 是 1");
      },
    },
    {
      text: "切在汉字中间也能正确拼回来",
      async test(ctx) {
        const m = await ctx.load<StreamMod>(STREAM);
        const { Readable } = await import("node:stream");
        const full = Buffer.from("红烧肉的做法", "utf8");
        // 第 4 个字节正好落在「烧」的三个字节中间
        const chopped = Readable.from([full.subarray(0, 4), full.subarray(4)]);
        const got = await m.collect(chopped);
        expect.equal(
          got.text,
          "红烧肉的做法",
          "拿到的文字跟原文不一样。原因几乎一定是边收边 toString：某一块正好切在汉字中间，" +
            "那一刻它不是合法 UTF-8，会被转成替换字符 �，而且再也救不回来。" +
            "正确做法是先把所有块原样存起来，全部收完再 concat 一次、只 toString 一次",
        );
        expect.ok(!got.text.includes("\uFFFD"), "结果里出现了替换字符 �");
      },
    },
    {
      text: "bytes 是真实字节数，不是字符数",
      async test(ctx) {
        const m = await ctx.load<StreamMod>(STREAM);
        const { Readable } = await import("node:stream");
        const full = Buffer.from("红烧肉的做法", "utf8");
        const chopped = Readable.from([full.subarray(0, 4), full.subarray(4)]);
        const got = await m.collect(chopped);
        expect.equal(
          got.bytes,
          full.length,
          `bytes 应该是 ${full.length}（6 个汉字 × 3 字节），实际给了 ${got.bytes}。` +
            "如果你累加的是 text.length，那是「UTF-16 单元数」，不是字节数 —— 服务器算 content-length 时必须用前者",
        );
        expect.equal(got.chunks, 2, `送进来 2 块，chunks 应该是 2，实际 ${got.chunks}`);
      },
    },
    {
      text: "多块乱切也不出错",
      async test(ctx) {
        const m = await ctx.load<StreamMod>(STREAM);
        const { Readable } = await import("node:stream");
        const full = Buffer.from("Hello 世界 · 123 😀 结束", "utf8");
        // 每 5 个字节切一刀，必然切坏好几个字符
        const pieces: Buffer[] = [];
        for (let i = 0; i < full.length; i += 5) pieces.push(full.subarray(i, Math.min(i + 5, full.length)));
        const got = await m.collect(Readable.from(pieces));
        expect.equal(got.text, "Hello 世界 · 123 😀 结束", "切成很多小块之后还要能拼回原文");
        expect.equal(got.bytes, full.length, "字节数要对");
        expect.equal(got.chunks, pieces.length, "块数要对");
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n8 JSON
// ---------------------------------------------------------------
type JsonMod = {
  encode: (value: unknown) => string;
  decode: (text: string) => unknown;
  clone: <T>(value: T) => T;
};

const z0n8: CheckDefinition = {
  id: "z0-n8",
  node: "foundation/f8-json",
  zone: 0,
  kind: "exercise",
  xp: 25,
  title: "JSON：文本和对象是两回事",
  brief:
    "模型给你的参数、你发给模型的消息、写进磁盘的存档，中间那一层全是 JSON 文本。本关要弄清三件事：undefined 会被悄悄删掉、解析失败必须抛出带上下文的错、{...obj} 只是浅拷贝。",
  requires: [],
  files: [JSONS],
  hints: [
    "JSON.stringify 会跳过 undefined 和函数。这不是 bug，是规范：JSON 里根本没有 undefined 这个值。",
    "JSON.parse 抛的错本身信息很少。要把它包一层，把原文片段贴进去，否则日志里只有一句「解析失败」，没法定位是哪条数据。",
    "深拷贝最省事的写法：JSON.parse(JSON.stringify(x))。代价也会丢掉函数和 undefined，Date 会变成字符串。",
    "浅拷贝 {...obj} 只复制第一层。改 obj.inner.x 的时候，两份数据指的还是同一个 inner。",
  ],
  goals: [
    {
      text: "encode 输出标准 JSON 文本",
      async test(ctx) {
        const m = await ctx.load<JsonMod>(JSONS);
        expect.ok(typeof m.encode === "function", "json.ts 里没找到导出的 encode");
        expect.equal(m.encode({ a: 1 }), '{"a":1}', "紧凑格式，不带空格");
        expect.equal(m.encode({ a: 1, b: "文字" }), '{"a":1,"b":"文字"}', "中文字符不用转义成 \\u 形式");
        expect.equal(m.encode([1, 2]), "[1,2]", "数组也要能编码");
      },
    },
    {
      text: "undefined 字段会从结果里消失",
      async test(ctx) {
        const m = await ctx.load<JsonMod>(JSONS);
        expect.equal(
          m.encode({ a: 1, b: undefined }),
          '{"a":1}',
          "b 会整个消失，而不是变成 null。JSON 里没有 undefined 这个值 —— " +
            "所以「字段没给」和「字段是 null」在 JSON 里是两件不同的事，这一点在写工具参数校验时会咬你",
        );
      },
    },
    {
      text: "decode 能解析正常 JSON",
      async test(ctx) {
        const m = await ctx.load<JsonMod>(JSONS);
        expect.deepEqual(m.decode('{"a":1,"b":[true,null]}'), { a: 1, b: [true, null] }, "嵌套结构也要解对");
        expect.equal(m.decode("42"), 42, "JSON 顶层可以是数字");
        expect.equal(m.decode('"文字"'), "文字", "JSON 顶层可以是字符串");
      },
    },
    {
      text: "decode 坏输入必须抛错，且带上原文片段",
      async test(ctx) {
        const m = await ctx.load<JsonMod>(JSONS);
        const bad = '{"name": "阿罗",}';
        const msg = mustThrow(
          () => m.decode(bad),
          "坏 JSON 必须抛错。现在它安静地返回了 null —— 调用方只会看到「字段是空的」，" +
            "永远不知道是 JSON 写错了、被截断了、还是真的没这个字段",
        );
        expect.includes(
          msg,
          "阿罗",
          `错误信息里要带上出问题的那段原文，实际是：「${msg}」。` +
            "没有原文，日志里就只有「解析失败」，几万条数据你根本不知道该去看哪一条",
        );
      },
    },
    {
      text: "clone 是深拷贝：改副本不影响原件",
      async test(ctx) {
        const m = await ctx.load<JsonMod>(JSONS);
        const original = { name: "配置", inner: { retries: 3 } };
        const copy = m.clone(original);
        expect.deepEqual(copy, original, "复制出来的内容要和原件一样");
        copy.inner.retries = 99;
        expect.equal(
          original.inner.retries,
          3,
          "改了副本，原件的 inner 也跟着变了 —— 这是浅拷贝。{...obj} 只复制第一层，" +
            "嵌套的那层两张对象还指着同一份数据",
        );
        const arr = [{ n: 1 }];
        const arrCopy = m.clone(arr);
        arrCopy[0]!.n = 2;
        expect.equal(arr[0]?.n, 1, "数组里的对象同样要真的复制一份");
        expect.ok(copy !== original && arrCopy !== arr, "clone 必须返回新对象，不能原样返回传进来的那个");
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n9 import / export
// ---------------------------------------------------------------
type ShapesMod = {
  area: (shape: { kind: "circle"; r: number } | { kind: "rect"; w: number; h: number }) => number;
  nameOf: (shape: { kind: "circle"; r: number } | { kind: "rect"; w: number; h: number }) => string;
};
type MainMod = {
  describe: (shape: { kind: "circle"; r: number } | { kind: "rect"; w: number; h: number }) => string;
  totalArea: (list: { kind: "circle"; r: number } | { kind: "rect"; w: number; h: number }[]) => number;
};

const z0n9: CheckDefinition = {
  id: "z0-n9",
  node: "foundation/f9-modules",
  zone: 0,
  kind: "exercise",
  xp: 25,
  title: "拆文件：export / import 与重构",
  brief:
    "main.ts 里有一份和 shapes.ts 完全重复的面积计算。把重复的删掉、改成 import，输出一个字都不变——这个动作叫重构。顺便记住本地规矩：import 路径要带 .ts 后缀。",
  requires: [],
  files: [SHAPES, MAIN],
  hints: [
    "import { area, nameOf, type Shape } from \"./shapes.ts\"; —— 一句话把两个函数和一个类型都拿过来。",
    "路径必须写 ./ 开头、.ts 结尾。写 \"./shapes\" 会报 ERR_MODULE_NOT_FOUND，因为 Node 找文件要看真实文件名。",
    "没写 export 的函数是那个文件私有的，别人 import 不到。报错大概长这样：does not provide an export named 'area'。",
    "重构的检验标准只有一个：改完之后输出完全一样。所以改之前先跑一遍，把输出记住。",
  ],
  goals: [
    {
      text: "shapes.ts 正常导出 area 和 nameOf",
      async test(ctx) {
        const m = await ctx.load<ShapesMod>(SHAPES);
        expect.ok(typeof m.area === "function", "shapes.ts 里找不到 area —— 别忘了 export");
        expect.equal(m.area({ kind: "rect", w: 2, h: 3 }), 6, "矩形面积 2×3=6");
        expect.equal(m.area({ kind: "circle", r: 1 }), Math.PI, "圆面积 πr²，r=1 时就是 π");
        expect.equal(m.nameOf({ kind: "circle", r: 1 }), "圆形", "圆形的名字");
      },
    },
    {
      text: "main.ts 能加载，说明 import 路径写对了",
      async test(ctx) {
        const m = await ctx.load<MainMod>(MAIN);
        expect.ok(typeof m.describe === "function", "main.ts 里没找到导出的 describe");
        expect.ok(
          typeof m.totalArea === "function",
          "main.ts 里没找到导出的 totalArea —— 如果整个模块加载失败，通常是 import 路径的问题",
        );
      },
    },
    {
      text: "describe / totalArea 结果正确",
      async test(ctx) {
        const m = await ctx.load<MainMod>(MAIN);
        expect.equal(
          m.describe({ kind: "circle", r: 1 }),
          "圆形 面积 3.14",
          "格式是「形状名 面积 数字」，面积保留两位小数（题目里写死了，别改格式）",
        );
        expect.equal(m.describe({ kind: "rect", w: 2, h: 3 }), "矩形 面积 6", "矩形 2×3=6，整数不要显示成 6.00");
        expect.equal(
          m.totalArea([
            { kind: "rect", w: 2, h: 3 },
            { kind: "circle", r: 2 },
          ]),
          18.57,
          "6 + π×4 ≈ 12.566，合计 18.566，保留两位是 18.57",
        );
      },
    },
    {
      text: "重复的代码真的删掉了，改成从 shapes.ts 拿",
      async test(ctx) {
        const src = ctx.read(MAIN);
        expect.ok(src !== null, "读不到 main.ts —— 文件被删了？");
        const text = src ?? "";
        expect.match(
          text,
          /from\s+["']\.\/shapes\.ts["']/,
          "main.ts 里没有 `from \"./shapes.ts\"`。本关的目的就是让你把重复的实现换成 import —— " +
            "复制粘贴的代码最危险：改了其中一份忘了另一份，两个地方的数字就不一样了，而且不会有任何报错",
        );
        expect.ok(
          !/function\s+(rawArea|kindWord)\b/.test(text),
          "main.ts 里还留着复制粘贴出来的 rawArea / kindWord。既然 import 了 area 和 nameOf，这两个就该整个删掉",
        );
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n10 Python 基础
// ---------------------------------------------------------------
const z0n10: CheckDefinition = {
  id: "z0-n10",
  node: "foundation/f10-python",
  zone: 0,
  kind: "exercise",
  xp: 30,
  title: "Python 基础：和 JS 对照着看",
  brief:
    "同一件事换个语言写。缩进就是语法、True/False/None 首字母大写、for p in prices 不用自己维护下标、f-string 才能做格式化。三处小毛病都在教 Python 特有的边界。",
  requires: [],
  files: [PY],
  hints: [
    "Python 的 for 是「挨个拿出来」：for p in prices: 比 while + 下标安全得多，不会少算最后一个。",
    "分数固定一位小数用 f-string 的格式说明符：f\"{name} 得分 {score:.1f}\"。用 + 拼接做不到，str(90) 就是 \"90\"。",
    "不要写 `return items or None`。Python 里 0、\"\"、[] 都是假值，所以 [0] 会被那个写法变成 None —— 明明有值却说没有。",
    "if __name__ == \"__main__\": 相当于 JS 里那个 isDirectRun：只在直接运行时执行，被 import 时不跑。",
  ],
  goals: [
    {
      text: "total 把每个元素都算进去，空列表返回 0",
      async test(ctx) {
        await ctx.py(
          PY,
          [
            `eq(mod.total([1, 2, 3]), 6, "1+2+3=6。用 while + len-1 的话会漏掉最后一个")`,
            `eq(mod.total([]), 0, "空列表要返回 0。for 循环天然就是这个结果，不用特判")`,
            `eq(mod.total([5]), 5, "只有一个元素也要算")`,
            `eq(mod.total([1.5, 2.5]), 4.0, "浮点数也要能加")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "label 用 f-string 做格式化，90 显示成 90.0",
      async test(ctx) {
        await ctx.py(
          PY,
          [
            `eq(mod.label("阿罗", 90), "阿罗 得分 90.0",`,
            `   '分数要固定一位小数。用 + 号拼接的话 str(90) 是 "90"，显示出来就没有 .0 了')`,
            `eq(mod.label("阿罗", 87.5), "阿罗 得分 87.5", "本来就是一位小数，保持不变")`,
            `eq(mod.label("", 0), " 得分 0.0", "空名字也要照格式来，不要特判")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "源码里真的用了 f-string",
      async test(ctx) {
        // 只看代码行，不看注释 —— 否则开头那段「f"你好 {name}" 对应模板字符串」的
        // 说明文字会自己把自己判过，等于没考。
        const code = (ctx.read(PY) ?? "")
          .split("\n")
          .filter((line) => !line.trim().startsWith("#"))
          .join("\n");
        expect.match(
          code,
          /\bf["'][^"']*\{[^}]*\}/,
          "basics.py 里没看到 f-string。这一关要求你用 f\"{name} 得分 {score:.1f}\" 这种写法 —— " +
            "它是 Python 里拼字符串的标准做法，% 格式化和 + 拼接在老代码里到处都是，看得懂就行，新代码别这么写",
        );
      },
    },
    {
      text: "first_or_none 空列表给 None，有 0 就给 0",
      async test(ctx) {
        const zeroTrap =
          "必须返回 0。写 `items[0] or None` 会把 [0] 变成 None —— " +
          "Python 里 0、空字符串、空列表都是「假值」，用 or 兜默认值会把这些真实的值当成「没有」。";
        await ctx.py(
          PY,
          [
            `ok(mod.first_or_none([]) is None, "空列表要返回 None")`,
            `eq(mod.first_or_none([1, 2]), 1, "有元素就取第一个")`,
            `eq(mod.first_or_none([0]), 0, ${JSON.stringify(zeroTrap)})`,
            `eq(mod.first_or_none([""]), "", "空字符串也一样：它是元素，不是「没有」")`,
          ].join("\n"),
        );
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n11 类与对象（Python）
// ---------------------------------------------------------------
const z0n11: CheckDefinition = {
  id: "z0-n11",
  node: "foundation/f11-class",
  zone: 0,
  kind: "exercise",
  xp: 30,
  title: "类与对象：class / self 管的是「这份数据归谁」",
  brief:
    "把数据和操作它的函数捆成一个对象。三个坑都是同一个根：写在 class 里、def 外面的东西只创建一次，所有对象共用。self 写进 __init__ 才是每辆车一份。",
  requires: [],
  files: [PY_CART],
  hints: [
    "类体里写 counts = {} 是「类属性」：所有实例共用同一个 dict。必须写进 __init__：self.counts = {}。",
    "self 是「正在被操作的那一个」。写 a.add(\"苹果\") 时 Python 自动把 a 当第一个参数传进去，你只写一个参数。",
    "统计次数用 self.counts.get(name, 0) + qty：.get 在键不存在时给默认值，不会抛 KeyError。",
    "sum(self.counts.values()) 是所有数量之和；len(self.counts) 是「几种」，别混。",
  ],
  goals: [
    {
      text: "两辆购物车互不影响（这是类属性那个坑）",
      async test(ctx) {
        await ctx.py(
          PY_CART,
          [
            `a = mod.ShoppingCart()`,
            `a.add("苹果", 3)`,
            `b = mod.ShoppingCart()`,
            `eq(b.total_qty(), 0,`,
            `   "新建的购物车必须是空的。现在它里面有东西，说明 counts 写在了 class 里 —— "`,
            `   "那是「类属性」，只在定义时创建一次，所有购物车共用同一份。要写进 __init__：self.counts = {}")`,
            `eq(a.total_qty(), 3, "A 加了 3 件，A 自己要记得住")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "同一个名字加两次是累加，不是覆盖",
      async test(ctx) {
        await ctx.py(
          PY_CART,
          [
            `c = mod.ShoppingCart()`,
            `c.add("苹果", 2)`,
            `c.add("苹果", 3)`,
            `eq(c.total_qty(), 5,`,
            `   "加了 2 个再 3 个，一共 5 个。现在是 3，说明 self.counts[name] = qty 把前一次覆盖掉了 —— "`,
            `   "要在原来的基础上加：self.counts.get(name, 0) + qty")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "默认加 1 件（qty=1 真的生效）",
      async test(ctx) {
        await ctx.py(
          PY_CART,
          [
            `d = mod.ShoppingCart()`,
            `d.add("牛奶")`,
            `eq(d.total_qty(), 1, "不写数量就是 1 件")`,
            `d.add("牛奶")`,
            `eq(d.total_qty(), 2, "再来一次就是 2 件 —— 默认参数 + 累加，两件事都得对")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "total_qty 数的是「几件」，不是「几种」",
      async test(ctx) {
        await ctx.py(
          PY_CART,
          [
            `e = mod.ShoppingCart()`,
            `e.add("苹果", 3)`,
            `e.add("香蕉", 2)`,
            `e.add("梨", 4)`,
            `eq(e.total_qty(), 9,`,
            `   "3+2+4 = 9 件。现在返回 3，说明用的是 len(self.counts) —— 那数的是「三种东西」，不是件数")`,
            `eq(mod.ShoppingCart().total_qty(), 0, "空车是 0")`,
          ].join("\n"),
        );
      },
    },
  ],
};

// ---------------------------------------------------------------
// z0-n12 一次报全（Python）
// ---------------------------------------------------------------
const z0n12: CheckDefinition = {
  id: "z0-n12",
  node: "foundation/f12-errors",
  zone: 0,
  kind: "exercise",
  xp: 35,
  title: "一次报全：raise / try-except / 遍历字典",
  brief:
    "用户给的表格里有几行是错的。不要在第一个错上停下 —— 全挑出来一起报。这是 z6-n1 的 validate 要求的核心能力，这里先写个小的。",
  requires: [],
  files: [PY_PAIRS],
  hints: [
    "报错信息要能直接照着改：说清「第几项」和「原文是什么」。enumerate(items, start=1) 能给你序号。",
    "except 后面要写种类（except ValueError as e），别写光秃秃的 except: —— 那样连自己打错变量名都会被吞掉。",
    "收集错误用一个 list，最后 \"；\".join(problems) 拼成一句再 raise。",
    "int(\"x\") 自己就会抛 ValueError，但它的信息里没有「第几项」。所以先自己判断 value.isdigit()，再转。",
  ],
  goals: [
    {
      text: "正常输入能解析成 dict",
      async test(ctx) {
        await ctx.py(
          PY_PAIRS,
          [
            `eq(mod.parse_pairs("apple:3,banana:2"), {"apple": 3, "banana": 2}, "基本功能")`,
            `eq(mod.parse_pairs("apple:3"), {"apple": 3}, "只有一项")`,
            `eq(mod.parse_pairs(" a : 3 "), {"a": 3},`,
            `   "两侧有空格也要能处理 —— 用户从表格里复制出来的数据经常带空格，用 strip() 去掉")`,
            `eq(mod.parse_pairs(""), {}, "空字符串给空 dict，不要报错")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "坏数据抛 ValueError，且信息里说得清是第几项",
      async test(ctx) {
        const why =
          "用户看到「第 2 项没有冒号：'cherry'」能立刻去改那一项；" +
          "看到「not enough values to unpack (expected 2, got 1)」只能去读源码。" +
          "报错信息是给用户看的，不是给解释器看的。";
        await ctx.py(
          PY_PAIRS,
          [
            `e = raises(lambda: mod.parse_pairs("apple:3,cherry"), ValueError, ${JSON.stringify(why)})`,
            `msg = str(e)`,
            `ok("cherry" in msg, "报错信息里要带上出问题的那一项原文，现在是：" + msg)`,
            `ok("2" in msg, "报错信息里要有序号（这是第 2 项），现在是：" + msg)`,
            `e2 = raises(lambda: mod.parse_pairs("apple:3,banana:x"), ValueError, "值不是整数也要抛 ValueError")`,
            `ok("banana:x" in str(e2), "值不是数字时，同样要说清是哪一项，现在是：" + str(e2))`,
          ].join("\n"),
        );
      },
    },
    {
      text: "parse_all 遇到坏的不会中断，能一次报全",
      async test(ctx) {
        await ctx.py(
          PY_PAIRS,
          [
            `eq(mod.parse_all(["apple:3", "banana:2"]), {"apple": 3, "banana": 2}, "全都对的时候正常合并")`,
            `eq(mod.parse_all([]), {}, "空列表给空 dict")`,
            `e = raises(lambda: mod.parse_all(["apple:3", "cherry", "banana:x"]), ValueError,`,
            `            "两条坏数据、一条好的：必须把所有问题一次性报出来")`,
            `msg = str(e)`,
            `ok("cherry" in msg, "第一个坏项（cherry）没被报出来，现在是：" + msg)`,
            `ok("banana:x" in msg,`,
            `   "第二个坏项（banana:x）没被报出来 —— 说明碰到第一个错就停下了。"`,
            `   "用户得改一次跑一次，两个错就要跑两遍。现在是：" + msg)`,
          ].join("\n"),
        );
      },
    },
    {
      text: "summarize 用 items() 拼成一句，空字典给「（空）」",
      async test(ctx) {
        await ctx.py(
          PY_PAIRS,
          [
            `eq(mod.summarize({"apple": 3, "banana": 2}), "apple 3 个；banana 2 个",`,
            `   "分隔符是中文分号「；」，每一项后面跟「 个」。这两处都在防止下游把它当逗号分隔的 CSV 再切一次")`,
            `eq(mod.summarize({"apple": 3}), "apple 3 个", "只有一项时不要多出分隔符")`,
            `eq(mod.summarize({}), "（空）",`,
            `   "空字典必须返回「（空）」。返回空字符串的话，下游分不清「真的没有数据」和「格式化时漏了」")`,
            `eq(mod.summarize({"梨": 1}), "梨 1 个", "中文键一样处理")`,
          ].join("\n"),
        );
      },
    },
  ],
};

export const defs: CheckDefinition[] = [
  z0n1,
  z0n2,
  z0n3,
  z0n4,
  z0n5,
  z0n6,
  z0n7,
  z0n8,
  z0n9,
  z0n10,
  z0n11,
  z0n12,
];
