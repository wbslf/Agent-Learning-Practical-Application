# -*- coding: utf-8 -*-
# z0-n12 · 一次报全：raise / try-except / 遍历字典
#
# 核心只有一句话：**别在第一个错误上停下。**
# 收齐所有问题，拼成一句一起抛 —— 用户改一次就够了，
# 如果是模型生成的数据，你也少付 N 次调用费。
#
# 三个新东西：
#   raise ValueError("...")   = JS 的 throw
#   try / except ValueError    = JS 的 try / catch（种类要写清楚，别写光秃秃的 except:）
#   d.items()                  同时拿键和值；enumerate(..., start=1) 拿下标
#
# 验收：npm run check z0-n12


def parse_pairs(text):
    """把 "apple:3,banana:2" 变成 {"apple": 3, "banana": 2}。

    每一项必须是「名字:整数」。出错时抛 ValueError，说清**第几项**、**原文是什么**。
    为什么信息要这么具体：人看到「第 2 项没有冒号：'cherry'」能立刻去改那一项；
    看到「not enough values to unpack (expected 2, got 1)」只能去读源码。
    """
    result = {}
    if not text.strip():
        # 空文本 = 没有项，不是「有坏项」。返回空 dict 而不是报错。
        return {}
    for i, piece in enumerate(text.split(","), start=1):
        # 先把空格去掉再判断，否则 "a: 3 " 这种「长得对」的输入会被判成错。
        trimmed = piece.strip()
        if not trimmed:
            continue  # "a:1,,b:2" 里多出来的空项，跳过就好
        if ":" not in trimmed:
            raise ValueError(f"第 {i} 项没有冒号：{piece!r}")

        key, value = trimmed.split(":", 1)  # 只切第一刀，值里再有冒号也不炸
        key = key.strip()
        value = value.strip()

        if not key:
            raise ValueError(f"第 {i} 项冒号前面是空的：{piece!r}")
        # int("x") 自己也会抛 ValueError，但那句话里没有「第几项」。
        # 所以这里先自己判断 —— 报错信息必须是你能对自己负责的那一句。
        if not value.isdigit():
            raise ValueError(f"第 {i} 项不是整数：{piece!r}")

        result[key] = int(value)
    return result


def parse_all(texts):
    """texts 是一串文本。能解析的照收，坏的攒起来，最后一次性报全。"""
    merged = {}
    problems = []
    for text in texts:
        try:
            merged.update(parse_pairs(text))
        except ValueError as e:
            # 接住、记事、继续。这里 continue 是多余的（循环体就到这），
            # 写出来是为了让「不中断」这件事在代码里看得见。
            problems.append(str(e))
            continue

    if problems:
        raise ValueError("；".join(problems))

    return merged


def summarize(counts):
    """{"apple": 3, "banana": 2} → "apple 3 个；banana 2 个"。空字典返回 "（空）"。"""
    if not counts:
        return "（空）"
    parts = [f"{name} {qty} 个" for name, qty in counts.items()]
    return "；".join(parts)


if __name__ == "__main__":
    print("parse_pairs：", parse_pairs("apple:3,banana:2"))
    print("summarize：", summarize({"apple": 3, "banana": 2}))
    print("空字典：", summarize({}))
    print("parse_all 全对：", parse_all(["apple:3", "banana:2"]))

    # 现在遇到坏数据不会中断了，会一次报全所有问题。
    try:
        parse_all(["apple:3", "cherry", "banana:x"])
    except ValueError as e:
        print("一次报全：", e)
