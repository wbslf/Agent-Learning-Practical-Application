# -*- coding: utf-8 -*-
"""
z6-n1 · 类型标注 + dataclass + 运行时校验（Python）

══════════════════════════════════════════════════════════════════
【这一关在做什么，用大白话说】

z2-n1 你在 TypeScript 里做过同一件事：把函数变成模型能调用的工具。
这一关用 Python 再做一遍。为什么要重做：**坑完全不一样。**

TS 的类型会在运行时被擦掉（"3" 传进 number 参数不会报错），
Python 的类型标注更是纯注释 —— 解释器根本不看。所以两边都必须
「自己写一遍运行时校验」。但 Python 有几个独有的陷阱，写在下面。

══════════════════════════════════════════════════════════════════
【先认识本文件里出现的每个陌生名字】

  缩进就是语法          Python 没有 { }。缩进错了，代码的意思就变了，
                        或者直接 SyntaxError。（详见 z0-n10 / GLOSSARY 第 7 类）

  类型标注 / annotation
                        写成 def coerce(value, target): 后面那个 -> object 之类的东西。
                        **解释器不执行它、也不检查它**，只是给人和工具看的。
                        所以别指望它帮你挡住错数据。

  dataclass             Python 自带的「装数据的小盒子」生成器。
                        写 @dataclass 加几个字段，它就自动生成 __init__、__eq__、__repr__。
                        （GLOSSARY 第 7 类 · dataclass）
                        为什么不直接用 dict：dict 的键可以随便拼错、字段可以随便丢，
                        而 dataclass 的属性名写错了立刻 AttributeError。

  frozen=True           @dataclass(frozen=True) 表示「创建后属性不许改」。
                        为什么工具契约要冻结：这是**校验过的合同**。
                        下游偷偷改了 name 或 required，事故极难查 ——
                        因为"合同"本身就是唯一真相，改了它一切都对不上了。

  field(default_factory=dict)
                        ⚠️ 第一个坑。写 properties: dict = {} 会直接 ValueError。
                        为什么：Python 的可变默认值在**函数定义时**只创建一次，
                        所有实例会共享同一个 dict —— 改一个，全变。
                        default_factory 是"每次实例化时现造一个"。

  ⚠️ bool 是 int 的子类
                        isinstance(True, int) 是 True。
                        所以 isinstance(x, int) 这种判断挡不住布尔值，
                        转整数前必须先显式挡掉 bool，否则 True 会静悄悄变成 1。

  ⚠️ bool("false") 是 True
                        非空字符串在 Python 里都是真。所以字符串转布尔
                        **必须查白名单**（"true"/"yes"/"1" 才算真），不能直接 bool()。

  coerce / 强制转换     和 z2-n1 一样：把 "3" 变成 3。

  ValueError            值不合法时抛的异常。（GLOSSARY 第 7 类 · raise）
                        为什么不用返回 None：返回 None 会让「没给这个参数」
                        和「给了但格式错」变成同一个现象 —— 线上你只能看到
                        "工具没被调用"，查不出为什么。

  一次性报全             校验时遇到第一个错误**不要停**，继续往下走，
                        把所有问题收集起来一起报。为什么：用户改一次要跑一次流程，
                        一次只报一个错，他得改 N 次、你付 N 次模型调用费。

  白名单 / frozenset     只允许明确列出的值。用集合比用 list 快，而且能表达"这是允许的集合"。

══════════════════════════════════════════════════════════════════
【验收点】（`npm run check z6-n1`）
  1. coerce 能转数字，且不会被 bool 蒙混（bool 是 int 的子类）
  2. coerce("false", "boolean") 必须是 False
  3. 转不了的时候抛 ValueError，而不是返回 None
  4. build_spec 缺字段时把所有缺失字段都列出来
  5. to_schema 结构正确，required 是工具级数组
  6. validate 一次报全所有问题
  7. ToolSpec 是 frozen，两个实例不共享同一个 dict

══════════════════════════════════════════════════════════════════
【做完这一关你应该能回答】
  · 为什么 Python 的类型标注挡不住错数据？（解释器不执行它）
  · 为什么 properties: dict = {} 会崩，而 field(default_factory=dict) 不会？
  · isinstance(True, int) 是 True 这件事，会造成什么实际事故？
"""
from dataclasses import dataclass, field

_TRUE_WORDS = {"true", "1", "yes", "on", "y", "t", "是", "真"}
_FALSE_WORDS = {"false", "0", "no", "off", "n", "f", "否", "假"}


def coerce(value, target):
    """把模型给的原始值转成 schema 声明的类型。

    target 只可能是 "string" / "integer" / "number" / "boolean"。
    转不了必须抛 ValueError —— 返回 None 会让「参数没给」和「参数给错了」
    变成同一个现象，线上根本查不出来。
    """
    # TODO 1: 分四种 target 处理。
    #   - string: 数字/布尔也要能转，布尔转成 "true"/"false"（不是 "True"）
    #   - boolean: 先判 isinstance(value, bool) 原样返回；字符串查 _TRUE_WORDS / _FALSE_WORDS
    #   - integer / number: 先挡 bool，再处理 int / float / str
    #     字符串要 strip()，空的算非法；integer 遇到 "3.5" 要报错
    #   其它 target 一律 raise ValueError（未知类型）
    raise NotImplementedError("还没实现 coerce")


@dataclass(frozen=True)
class ToolSpec:
    """一个工具的参数契约。

    frozen=True 不是摆样子：校验过的规格被下游改掉，是很难查的事故来源。
    """

    name: str
    description: str
    properties: dict = field(default_factory=dict)
    required: tuple = ()

    def to_schema(self):
        """转成 OpenAI function calling 的 schema。

        注意 required 是**工具级**的一个数组，不是每个参数各带一个 required: true。
        这一点 Python 和 TypeScript 完全一样，也是最常写错的地方。
        """
        # TODO 2: 返回 {"type": "function", "function": {name, description, parameters}}
        #         parameters 里要有 {"type": "object", "properties": {...}, "required": [...]}
        raise NotImplementedError("还没实现 to_schema")

    def validate(self, args):
        """校验并转换模型给的参数，返回转换后的 dict。

        必须**一次报全所有问题**：缺必填、类型转不了、超出 min/max、未知参数，
        全部收集到 problems 里，最后一起 raise ValueError("；".join(problems))。
        只在第一个错误上抛的话，用户要改 N 次、付 N 次模型调用费。
        """
        # TODO 3: 三步
        #   a) 遍历 self.required，不在 args 里的记进 problems
        #   b) 遍历 args.items()，properties 里没有的算「未知参数」；
        #      有的用 coerce 转，转失败记进 problems 并 continue
        #   c) 数量型参数检查 rule 里的 minimum / maximum
        #   最后 problems 非空就 raise ValueError，否则返回转换好的 dict
        raise NotImplementedError("还没实现 validate")


def build_spec(raw):
    """从 dict 构造 ToolSpec。

    字段不全时抛 ValueError，并且要把**所有**缺的字段都列出来 ——
    只说「缺少字段」的话，用户不知道到底缺几个。
    """
    # TODO 4: 校验 raw 是 dict；name / description / properties 缺任何一个都要报错，
    #         且报错信息里要包含所有缺失的字段名。
    #         还要处理两个易错点：
    #           - properties 必须是 dict
    #           - required 只能是列表。写成字符串 "name" 会被逐字符拆成 n,a,m,e
    raise NotImplementedError("还没实现 build_spec")
