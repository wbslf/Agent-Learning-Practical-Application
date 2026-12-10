# -*- coding: utf-8 -*-
"""
z6-n1 · 类型标注 + dataclass + 运行时校验（Python）

目标：把「工具契约」这件事用 Python 的方式做一遍。
模型不会调用你的函数，它只会吐一段 JSON 说「我想调 run_sql，参数是这些」。
你的活是把函数声明整理成 schema，再把模型给的字符串参数校验、转换回真类型。

验收点（`npm run check z6-n1`）：
  1. coerce 能转数字，且不会被 bool 蒙混（bool 是 int 的子类）
  2. coerce("false", "boolean") 必须是 False
  3. 转不了的时候抛 ValueError，而不是返回 None
  4. build_spec 缺字段时把所有缺失字段都列出来
  5. to_schema 结构正确，required 是工具级数组
  6. validate 一次报全所有问题
  7. ToolSpec 是 frozen，两个实例不共享同一个 dict

三个必须知道的 Python 坑：
  - `bool` 是 `int` 的子类：`isinstance(True, int)` 是 True。转整数前必须先挡 bool。
  - `bool("false")` 是 True（非空字符串都真）。字符串转布尔只能查白名单。
  - dataclass 写 `properties: dict = {}` 会在**类定义时**就抛 ValueError，
    必须用 `field(default_factory=dict)`，否则所有实例共享同一个 dict。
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
