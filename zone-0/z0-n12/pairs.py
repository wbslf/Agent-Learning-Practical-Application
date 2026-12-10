# -*- coding: utf-8 -*-
"""
z0-n12 · 一次报全：raise / try-except / 遍历字典

══════════════════════════════════════════════════════════════════
【这一关在做什么，用大白话说】

用户填了一张表，里面有几行是错的。你要做的不是「碰到第一个错就停下」，
而是**把错的全挑出来，一次告诉他**。

为什么：如果一次只报一个错，用户改完重跑，又看到第二个错，再改再跑……
一张有 5 个错的表格要他跑 5 遍。更糟的是，如果这份数据是模型生成的，
每一遍你都在付一次模型调用费。

这就是「一次报全」。z6-n1 那个 Python 工坊第一关的 `validate`，核心要求就是这五个字。
你现在先把小版本的它写出来。

══════════════════════════════════════════════════════════════════
【先认识本文件里出现的每个陌生名字】

  raise ValueError("...")
                     主动报错。对应 JS 的 throw new Error("...")。
                     为什么分种类：ValueError 意思是「值不对」，调用方可以只接这一种，
                     别的错（比如 KeyError）照样往上抛 —— 这样真正的 bug 不会被误吞。

  try / except       对应 JS 的 try / catch。写法：try: 然后 except ValueError as e:
                     注意 except 后面要写异常种类，别写个光秃秃的 except: ——
                     那样连你打错变量名都会被接住，真正的问题永远查不出来。

  enumerate(items)   一边遍历一边拿下标：
                     for i, piece in enumerate(items, start=1)  → i 从 1 开始
                     用它才能说出「第 3 项有问题」。

  piece.split(":")   按冒号切开，返回 list。切成几段取决于有几个冒号：
                     "a:1".split(":") → ["a", "1"]（2 段）
                     "a:1:2".split(":") → ["a", "1", "2"]（3 段，直接解包给 2 个变量会报错）

  str.isdigit()      判断字符串是不是「一串数字字符」。"12".isdigit() 是 True，
                     "-3" 和 "1.5" 都是 False。所以负数要另想办法（本关不涉及负数）。

  ⚠️ ValueError 也会从别处冒出来
                     int("x") 自己就会抛 ValueError。所以 except 的范围要小、
                     报错信息要自己拼 —— 你抛的错和 int() 抛的错混在一起，
                     调用方根本分不清是谁的锅。

  "；".join(列表)     把字符串列表拼成一句。对应 JS 的 arr.join("；")。
                     注意：列表里必须全是字符串，有数字要先 str()。

══════════════════════════════════════════════════════════════════
【现在的状态】四处都不对，但能跑（不会崩）。跑一遍看输出：

    npm run try z0-n12

想自己跑得更细：python zone-0/z0-n12/pairs.py

文件最后有一行被注释掉的「坏数据」，取消注释再跑 ——
那就是四步练法里的第 3 步：故意弄坏它，看报错长什么样。

验收：npm run check z0-n12
══════════════════════════════════════════════════════════════════
"""


def parse_pairs(text):
    """把 "apple:3,banana:2" 变成 {"apple": 3, "banana": 2}。

    每一项必须是「名字:整数」。任何一项不合格，都要抛 ValueError，
    并且说清楚是**第几项**、**原文是什么**。
    """
    result = {}
    for piece in text.split(","):
        if not piece.strip():
            # 空项（比如 "a:1,," 里多出来的那个）直接跳过。
            # 这不是「坏了」，是「本来就没有」—— 别把它跟坏数据混为一谈。
            continue
        # TODO 1：现在对坏数据毫无防备：
        #           - 没有冒号的项，piece.split(":") 只切出 1 段，解包给 2 个变量会报
        #             "not enough values to unpack" —— 用户看不懂这句话
        #           - 值不是数字的项，int() 会抛它自己的 ValueError，也说不清是哪一项
        #         要自己先检查，然后 raise ValueError(f"第 {i} 项 ...：{piece!r}")
        #         提示：用 enumerate(text.split(","), start=1) 拿序号。
        key, value = piece.split(":")
        result[key.strip()] = int(value)
    return result


def parse_all(texts):
    """texts 是一串文本，比如 ["apple:3", "banana:2"]。合并成一个 dict。

    只要有坏的就**一次全报出来**，好的也照收 —— 但最终要抛错。
    """
    merged = {}
    problems = []
    for text in texts:
        # TODO 2：现在 parse_pairs 一抛错，整个函数就中断了，
        #         后面的文本根本没被检查过 —— 用户只能一个一个试。
        #         要用 try/except ValueError as e 接住，把 str(e) append 进 problems，
        #         然后 continue 往下走。
        merged.update(parse_pairs(text))

    if problems:
        # TODO 3：把 problems 拼成一句再抛：raise ValueError("；".join(problems))
        #         用 "；" 而不是换行，是为了在日志里还能是一行，好 grep。
        pass

    return merged


def summarize(counts):
    """{"apple": 3, "banana": 2} → "apple 3 个；banana 2 个"。空字典返回 "（空）"。"""
    # TODO 4：现在三处都不对：分隔符用了中文逗号、每一项少了「 个」、空字典返回空字符串。
    #         要用 counts.items() 同时拿到键和值，别再用 counts[key] 反查。
    parts = []
    for key in counts:
        parts.append(key + " " + str(counts[key]))
    return "，".join(parts)


if __name__ == "__main__":
    print("parse_pairs：", parse_pairs("apple:3,banana:2"))
    print("summarize：", summarize({"apple": 3, "banana": 2}), " ← 应该是 apple 3 个；banana 2 个")
    print("空字典：", summarize({}), " ← 应该是（空）")
    print("parse_all 全对：", parse_all(["apple:3", "banana:2"]))

    # 第 3 步：把它们取消注释，看现在的代码遇到坏数据会发生什么。
    # print("parse_all 有坏数据：", parse_all(["apple:3", "cherry", "banana:x"]))
