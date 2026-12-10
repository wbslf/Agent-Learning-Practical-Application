# -*- coding: utf-8 -*-
"""
z6-n1 · 类型标注 + dataclass + 运行时校验（Python）

参考实现。

核心是一个"工具定义"对象：模型要调工具，你得先把函数声明的形状（名字、描述、
参数 schema）整理成契约，再把模型给的一坨 JSON 校验成真正的参数。
TypeScript 那边用 JSON Schema 手写，Python 这边靠 dataclass + 手动 coerce。

Python 特有的三个坑，全都写在断言里：
  1. `bool` 是 `int` 的子类 —— `isinstance(True, int)` 是 True。
     所以转整数时必须先判 bool，否则 `True` 会静悄悄变成 1。
  2. `bool("false")` 是 True（非空字符串都真）。字符串转布尔必须查白名单。
  3. dataclass 的 `properties: dict = {}` 会在类定义时直接抛 ValueError，
     必须用 field(default_factory=dict)，否则所有实例共享同一个 dict。
"""
from dataclasses import dataclass, field

_TRUE_WORDS = {"true", "1", "yes", "on", "y", "t", "是", "真"}
_FALSE_WORDS = {"false", "0", "no", "off", "n", "f", "否", "假"}

_NUMERIC_TYPES = frozenset({"integer", "number"})


def coerce(value, target):
    """把模型给的原始值（多半是字符串）转成 schema 声明的类型。

    转不了必须抛 ValueError —— 不要返回 None，那会让"参数没给"和"参数错了"
    变成同一个现象，线上根本查不出来。
    """
    if target == "string":
        if isinstance(value, str):
            return value
        if isinstance(value, bool):
            # 布尔转字符串要给人能看懂的形态，不是 "True"
            return "true" if value else "false"
        if isinstance(value, (int, float)):
            return str(value)
        raise ValueError("无法把 %s 转成 string" % type(value).__name__)

    if target == "boolean":
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            word = value.strip().lower()
            if word in _TRUE_WORDS:
                return True
            if word in _FALSE_WORDS:
                return False
            raise ValueError("%r 不是合法布尔值（认得的写法：true/false/1/0/yes/no）" % value)
        if isinstance(value, int) and value in (0, 1):
            return bool(value)
        raise ValueError("无法把 %s 转成 boolean" % type(value).__name__)

    if target in _NUMERIC_TYPES:
        # 关键顺序：bool 是 int 的子类，必须挡在数字前面
        if isinstance(value, bool):
            raise ValueError("布尔值 %r 不能当数字用（bool 是 int 的子类，这个坑很常见）" % value)
        if isinstance(value, int):
            return value if target == "integer" else float(value)
        if isinstance(value, float):
            if target == "integer":
                if not value.is_integer():
                    raise ValueError("%r 有小数部分，不能当 integer" % value)
                return int(value)
            return value
        if isinstance(value, str):
            text = value.strip()
            if not text:
                raise ValueError("空字符串不能当数字")
            try:
                return int(text) if target == "integer" else float(text)
            except ValueError:
                raise ValueError("%r 不是合法的 %s" % (value, target))
        raise ValueError("无法把 %s 转成 %s" % (type(value).__name__, target))

    raise ValueError("未知类型 %r（只支持 string / integer / number / boolean）" % target)


@dataclass(frozen=True)
class ToolSpec:
    """一个工具的参数契约。

    frozen=True 不是在摆样子：校验过的规格被下游改掉，是很隐蔽的事故来源。
    """

    name: str
    description: str
    properties: dict = field(default_factory=dict)
    required: tuple = ()

    def to_schema(self):
        """转成 OpenAI function calling 的 schema。

        注意 required 是**工具级**的一个数组，不是每个参数各带一个 required: true。
        这一点在 Python 和 TypeScript 里一模一样，也是最常写错的地方。
        """
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": {
                    "type": "object",
                    "properties": dict(self.properties),
                    "required": list(self.required),
                },
            },
        }

    def validate(self, args):
        """校验并转换模型给的参数。

        必须**一次报全所有问题**。只在第一个错误上抛，用户要改 N 次才能跑通，
        而每次都要付一次模型调用费。
        """
        if not isinstance(args, dict):
            raise ValueError("参数必须是一个 dict，实际拿到 %s" % type(args).__name__)

        problems = []
        converted = {}

        for key in self.required:
            if key not in args:
                problems.append("缺少必填参数 %s" % key)

        for key, raw in args.items():
            rule = self.properties.get(key)
            if rule is None:
                problems.append("未知参数 %s（这个工具只认 %s）" % (key, "、".join(self.properties) or "无参数"))
                continue

            try:
                value = coerce(raw, rule.get("type", "string"))
            except ValueError as exc:
                problems.append("参数 %s: %s" % (key, exc))
                continue

            low = rule.get("minimum")
            high = rule.get("maximum")
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                if low is not None and value < low:
                    problems.append("参数 %s=%s 小于最小值 %s" % (key, value, low))
                    continue
                if high is not None and value > high:
                    problems.append("参数 %s=%s 大于最大值 %s" % (key, value, high))
                    continue

            converted[key] = value

        if problems:
            raise ValueError("；".join(problems))
        return converted


def build_spec(raw):
    """从 dict 构造 ToolSpec，字段不全时抛 ValueError 并把**所有**缺的字段都列出来。"""
    if not isinstance(raw, dict):
        raise ValueError("工具定义必须是 dict，实际拿到 %s" % type(raw).__name__)

    missing = [key for key in ("name", "description", "properties") if not raw.get(key)]
    unknown_top = [key for key in raw if key not in ("name", "description", "properties", "required")]
    if missing:
        message = "工具定义缺少字段：" + "、".join(missing)
        if unknown_top:
            # 拼错的字段名要单独点出来，否则"缺 name"和"写成了 nmae"看起来一样
            message += "（注意这几个字段不认识：" + "、".join(unknown_top) + "，是不是拼错了？）"
        raise ValueError(message)

    properties = raw["properties"]
    if not isinstance(properties, dict):
        raise ValueError("properties 必须是 dict，实际拿到 %s" % type(properties).__name__)

    required = raw.get("required") or ()
    if isinstance(required, str):
        # 最容易犯的错：把 required 写成字符串，于是 "name" 被当成 4 个字符遍历
        raise ValueError("required 必须是列表，不能是字符串（写成字符串会被逐字符拆开）")
    required = tuple(required)

    dangling = [key for key in required if key not in properties]
    if dangling:
        raise ValueError("required 里引用了 properties 中不存在的参数：" + "、".join(dangling))

    return ToolSpec(
        name=str(raw["name"]),
        description=str(raw["description"]),
        properties=dict(properties),
        required=required,
    )
