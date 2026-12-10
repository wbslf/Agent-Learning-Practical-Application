# -*- coding: utf-8 -*-
# z0-n11 · 类与对象：class / self
#
# 这一关只解决一个问题：**数据放在哪、归谁**。
#
#   class 是说明书，ShoppingCart() 是照它造出来的实物。
#   self  是「正在被操作的那一个」—— 写 a.add() 时 Python 自动把 a 塞进去。
#   self.counts 写在 __init__ 里 = 每辆车各有一份；写在 class 里 = 所有车共用一份。
#
# 最后一条是整个 Python 里最经典的坑之一，z6-n1 的 field(default_factory=dict)
# 讲的是同一件事：可变默认值只创建一次，然后所有人共享。
#
# 验收：npm run check z0-n11


class ShoppingCart:
    """一辆购物车。

    注意类体里**没有** counts = {} —— 那会变成类属性，
    所有购物车共用同一个 dict，a 加一件 b 里也有。
    """

    def __init__(self):
        # 每造一辆新车，这里就新造一个空的 dict。
        self.counts = {}

    def add(self, name, qty=1):
        """往车里加 qty 件 name。同一个名字累加，不覆盖。

        qty=1 是「默认参数」：不传就是 1。默认值只能是不可变的
        （数字、字符串、None、元组）—— 写 def add(self, name, cart=[]) 就会
        踩到和类属性一模一样的坑：那个 [] 只在定义时创建一次，所有调用共享。
        """
        self.counts[name] = self.counts.get(name, 0) + qty

    def total_qty(self):
        """一共几件（不是几种）。空车是 0。"""
        return sum(self.counts.values())


if __name__ == "__main__":
    a = ShoppingCart()
    a.add("苹果", 3)
    a.add("香蕉", 2)

    b = ShoppingCart()
    b.add("牛奶")

    print("A 车里：", a.counts)
    print("B 车里：", b.counts, "  ← 各管各的，两辆车没有牵连")
    print("A 一共几件：", a.total_qty())
    print("B 一共几件：", b.total_qty())

    a.add("苹果", 2)
    print("再加 2 个苹果，A 一共：", a.total_qty(), "（3+2+2 = 7）")
