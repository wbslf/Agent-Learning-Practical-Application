# z0-n10 · Python 基础（和 Node 对照着看）
#
# 你已经会写一点点 JS 了，Python 就只需要记住「哪里不一样」：
#
#   缩进就是语法。JS 用 { } 分块，Python 用缩进分块。缩进错了，程序意思就变了，
#   或者直接 SyntaxError。没有分号，换行就是一句结束。
#
#   True / False / None      对应 JS 的 true / false / null（首字母大写，别写错）
#   def 名字(参数):           对应 JS 的 function 名字(参数) {
#   len(items)               对应 JS 的 items.length
#   f"你好 {name}"           对应 JS 的反引号模板字符串
#   print(x)                 对应 JS 的 console.log(x)
#
# 现在的状态：三个函数都能跑，都有小毛病。跑一遍看输出：
#   npm run try z0-n10
#
# 想自己跑更细的：python zone-0/z0-n10/basics.py
#
# 验收：npm run check z0-n10


def total(prices):
    """把所有价格加起来。空列表要返回 0。"""
    s = 0
    i = 0
    # TODO 1：这个 while 少算最后一个元素（len - 1）。改成 for p in prices: 更省事，
    #         也更不容易错 —— Python 的 for 是「挨个拿出来」，不需要自己维护下标。
    while i < len(prices) - 1:
        s += prices[i]
        i += 1
    return s


def label(name, score):
    """生成「阿罗 得分 90.0」这种一行文字。

    注意分数要**固定一位小数**：90 要显示成 90.0，87.5 显示成 87.5。
    """
    # TODO 2：现在用 + 号拼接，90 会显示成 "90"，不是 "90.0"。
    #         改成 f-string：f"{name} 得分 {score:.1f}"
    #         这里的 :.1f 是「格式说明符」：固定一位小数。f-string 里才能用它。
    return name + " 得分 " + str(score)


def first_or_none(items):
    """取第一个元素，列表是空的时候返回 None。"""
    # TODO 3：现在的写法是「空列表给 None，否则取第一个，但 falsy 的一律当没有」。
    #         问题出在最后的 `or None`：Python 里 0、""、[] 都是「假值」，
    #         所以 first_or_none([0]) 会返回 None —— 明明列表里有一个 0。
    #         改成：长度是 0 才返回 None，否则直接 return items[0]，不要加 or。
    if len(items) == 0:
        return None
    return items[0] or None


if __name__ == "__main__":
    # 这一段只在 `python basics.py` 直接运行时执行，
    # 被别的脚本 import 进来时不会跑 —— 和 JS 那边那个 isDirectRun 是一个意思。
    print("total([1, 2, 3]) =", total([1, 2, 3]), "  ← 应该是 6，现在少算一个")
    print("total([]) =", total([]))
    print(label("阿罗", 90), " ← 应该是「阿罗 得分 90.0」")
    print(label("阿罗", 87.5))
    print("first_or_none([]) =", first_or_none([]))
    print("first_or_none([0]) =", first_or_none([0]), " ← 应该是 0，不是 None")
