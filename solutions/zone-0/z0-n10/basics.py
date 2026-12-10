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
# 三个函数，都和前面几关讲过的事情对应：
#   total()          求和 = 数组求和（z0-n2）
#   label()          拼字符串 = 模板字符串（z0-n1）
#   first_or_none()  空值处理 = 边界情况（z0-n3），但 Python 的坑长得不一样
#
# 验收：npm run check z0-n10


def total(prices):
    """把所有价格加起来。空列表要返回 0。"""
    s = 0
    for p in prices:
        s += p
    return s


def label(name, score):
    """生成「阿罗 得分 90.0」这种一行文字。

    注意分数要**固定一位小数**：90 要显示成 90.0。
    用 f-string 里的格式说明符 :.1f 就能做到；用 + 号拼接做不到。
    """
    return f"{name} 得分 {score:.1f}"


def first_or_none(items):
    """取第一个元素，列表是空的时候返回 None。

    这里有个经典坑：不要写 `return items[0] or None`。
    Python 里 0、""、[] 都是「假值」，所以 [0] 会被那个写法变成 None ——
    明明列表里有一个 0，它却说没有。「用 or 兜默认值」只适用于
    「所有假值都该被替换掉」的场合，判空不是这种场合。
    """
    if len(items) == 0:
        return None
    return items[0]


if __name__ == "__main__":
    # 这一段只在 `python basics.py` 直接运行时执行，
    # 被别的脚本 import 进来时不会跑 —— 和 JS 那边那个 isDirectRun 是一个意思。
    print("total([1, 2, 3]) =", total([1, 2, 3]))
    print("total([]) =", total([]))
    print(label("阿罗", 90), "|", label("阿罗", 87.5))
    print("first_or_none([]) =", first_or_none([]))
    print("first_or_none([0]) =", first_or_none([0]), "  ← 注意不是 None")
