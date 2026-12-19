#!/usr/bin/env python3
"""Recalculate StatCoach question variants offline. Requires Python 3.10+.

Run: python tools/verify_calculations.py
Solvers see the Chinese prompt alone. No generator, network, answer explanation,
hint, saved progress, or model is involved. Only compare with the supplied key
after computing the value and checking all four choices for a unique match.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
import re
import sys
from fractions import Fraction
from statistics import mean, median, variance, NormalDist

BANK = Path(__file__).resolve().parents[1] / "src" / "bank"
# ASCII intentional: subscripts and powers are parts of literal formulas.
NUMBER = re.compile(r"[+-]?[0-9]+(?:\.[0-9]+)?")
CLOSEST = "取最接近的选项。"


class Unsupported(Exception):
    """No trusted interpretation for this prompt."""


def require(test, message):
    if not test:
        raise ValueError(message)


def normalize(s):
    return re.sub(r"\s+", "", s.replace("−", "-").replace("－", "-"))


def numbers(s):
    return [float(v) if "." in v else int(v) for v in NUMBER.findall(s)]


def take(s, *terms):
    if not all(normalize(t) in s for t in terms):
        raise Unsupported("unrecognized prompt")
    return numbers(s)


def target(s, answers):
    found = [value for term, value in answers.items() if normalize(term) in s]
    if len(found) != 1:
        raise Unsupported("ambiguous target")
    return found[0]


def base(i, s):
    if i == 1:
        n, mean0, short = take(s, "个观测", "少记了", "修正后均值")
        return (n * mean0 + short) / n
    if i == 2:
        q1, q3, k = take(s, "Q₁", "Q₃", "四分位距", "上界")
        return q3 + k * (q3 - q1)
    if i == 3:
        mu, sd, x = take(s, "均值", "标准差", "标准分")
        return (x - mu) / sd
    if i == 4:
        n, avg, removed = take(s, "剔除", "均值")
        return (avg * n - removed) / (n - 1)
    if i == 5:
        n, a, m, b, days = take(s, "每天", "平均每天")
        require(n + m == days, "day count mismatch")
        return mean([a] * n + [b] * m)
    if i == 6:
        a, b = take(s, "中奖", "独立抽两次", "至少中一次")
        return 1 - (1 - a / b) ** 2
    if i == 7:
        red, white = take(s, "红球", "白球", "不放回", "都是红球")
        return math.comb(red, 2) / math.comb(red + white, 2)
    if i == 8:
        a, b, x, y = take(s, "其余情况", "E(X)")
        return (a * x + (b - a) * y) / b
    if i == 9:
        vx, vy, cov = take(s, "Cov(X,Y)", "Var(X-Y)")
        require(cov**2 <= vx * vy, "impossible covariance")
        return vx + vy - 2 * cov
    if i == 10:
        lo, hi, x = take(s, "连续均匀分布", "P(X≤")
        return (min(max(x, lo), hi) - lo) / (hi - lo)
    if i == 11:
        factor, = take(s, "独立同分布", "扩大到", "均值标准误")
        return 1 / math.sqrt(factor)
    if i == 12:
        n, m = take(s, "正态样本", "S₁²/S₂²", "自由度")
        return n - 1, m - 1
    if i == 13:
        x, y = take(s, "独立组", "标准误", "均值之差的方差")
        return x**2 + y**2
    if i == 14:
        low, high, z = take(s, "对称置信区间", "临界值", "标准误")
        return (high - low) / (2 * z)
    if i == 15:
        sd, half, z = take(s, "总体标准差", "半宽", "最少")
        return math.ceil((sd * z / half) ** 2)
    if i == 16:
        n, ss = take(s, "离均差平方和", "方差的最大似然")
        return ss / n
    if i == 17:
        mu, sd, n, x = take(s, "假设", "总体标准差", "样本均值-假设值")
        return math.sqrt(n) * (x - mu) / sd
    if i == 18:
        n, m = take(s, "独立双样本", "合并方差的自由度")
        return n + m - 2
    if i == 19:
        _, cumulative = take(s, "双侧Z检验", "z>0", "Φ(z)")
        return 2 * (1 - cumulative)
    if i == 20:
        n, _, _, a, b, c = take(s, "2×2列联表", "右下格")
        return n - sum([a, b, c])
    if i == 21:
        observed, expected = take(s, "观测频数", "期望频数", "Pearson", "单格")
        return (observed - expected) ** 2 / expected
    if i == 22:
        total, residual = take(s, "总平方和", "残差平方和", "决定系数")
        return 1 - residual / total
    if i == 23:
        xx, xy = take(s, "Σ(xᵢ-x̄)²", "以x解释y", "斜率")
        return xy / xx
    if i == 24:
        groups, size = take(s, "单因素方差分析", "每组", "组内自由度")
        return groups * (size - 1)
    if i == 25:
        a, b, n = take(s, "按比例分配", "第一层应抽")
        return n * a / (a + b)
    raise Unsupported("unknown base family")


def career(i, s):
    if i == 1:
        app, web, common = take(s, "应用", "网页", "两者都用", "至少使用")
        return app + web - common
    if i == 2:
        signup, pay, amount = take(s, "%注册", "%购买", "多少名访客")
        return amount * 10000 / (signup * pay)
    if i == 3:
        start, more, churn, _new = take(s, "增购", "退订", "仅看期初客户")
        return 100 * (start + more - churn) / start
    if i == 4:
        n, promoters, detractors = take(s, "推荐者", "贬损者", "NPS")
        return (promoters - detractors) * 100 / n
    if i == 5:
        n, done, late, pct, remain = take(s, "准时率至少", "最少")
        require(remain == n - done, "order count mismatch")
        return next(x for x in range(remain + 1) if (done - late + x) * 100 >= pct * n)
    if i == 6:
        rent, price, cost = take(s, "摊位费", "售价", "成本", "不亏损")
        return math.ceil(rent / (price - cost))
    if i == 7:
        minutes, time_a, gain_a, limit, time_b, gain_b = take(s, "任务A", "任务B", "最多获利")
        # Enumerate all feasible integer schedules, including not using every minute.
        return max(a * gain_a + b * gain_b for a in range(limit + 1)
                   for b in range((minutes - a * time_a) // time_b + 1))
    if i == 8:
        made, pct, low, high, excess, missing = take(s, "备餐", "剩余", "缺货", "期望损失")
        def loss(demand):
            return max(made - demand, 0) * excess + max(demand - made, 0) * missing
        return (pct * loss(low) + (100 - pct) * loss(high)) / 100
    if i == 9:
        daily, minutes, days, setup = take(s, "每天录入", "分钟", "净节省")
        return daily * minutes * days / 60 - setup
    if i == 10:
        a, n, b, m, c, k, score = take(s, "RANK()", "ORDER BY score DESC")
        scores = [a] * n + [b] * m + [c] * k
        return sorted(scores, reverse=True).index(score) + 1
    if i == 11:
        *vals, replacement = take(s, "AVG(COALESCE(x,", "NULL")
        return mean(vals + [replacement] * s.count("NULL"))
    if i == 12:
        x, y, n, u, v, m = take(s, "INNER JOIN", "ON L.k=R.k", "NULL")
        left = ["X"] * x + ["Y"] * y + [None] * n
        right = ["X"] * u + ["Y"] * v + [None] * m
        return sum(l is not None and l == r for l in left for r in right)
    if i == 13:
        a, b, c, d, yes, no, value = take(s, "shop='A' OR shop='B' AND m=")
        groups = [("A", yes, a), ("A", no, b), ("B", yes, c), ("B", no, d)]
        return sum(count for shop, m, count in groups if shop == "A" or (shop == "B" and m == value))
    if i == 14:
        *counts, cap = take(s, "ROW_NUMBER()", "PARTITION BY region", "rn<=")
        return sum(min(n, cap) for n in counts)
    if i == 15:
        daily, days, size, mb, divisor = take(s.replace("1,000,000", "1000000"), "字节", "MB等于")
        return daily * days * size * mb / divisor
    if i == 16:
        pending, incoming, done, minutes = take(s, "未处理消息", "每分钟", "处理完成")
        for _ in range(minutes):
            pending += incoming - done
            require(pending >= 0, "negative backlog")
        return pending
    if i == 17:
        start_h, start_m, period, end_h, end_m = take(s, "快照", "故障", "分钟")
        return (60 * (end_h - start_h) + end_m - start_m) % period
    if i == 18:
        rows, cols, holes = take(s, "必填字段", "已填单元格", "百分之几")
        return (rows * cols - holes) * 100 / (rows * cols)
    if i == 19:
        _total, lo, hi, count = take(s, "直方图", "面积表示频数", "高度")
        return count / (hi - lo)
    if i == 20:
        n, numerator, denominator = take(s, "标准误降至", "总样本量")
        return n * (denominator / numerator) ** 2
    if i == 21:
        diff, se, k = take(s, "标准误", "±", "下限")
        return diff - k * se
    if i == 22:
        pos, tp, neg, tn = take(s, "平衡准确率", "百分之几")
        return 100 * mean([tp / pos, tn / neg])
    if i == 23:
        total, buyers, group, converted = take(s, "高分组购买率", "总体购买率")
        return (converted / group) / (buyers / total)
    if i == 24:
        n, *data = take(s, "实际订单量", "预测量", "MAE")
        require(len(data) == 2 * n, "unpaired observations")
        return mean(abs(x-y) for x, y in zip(data[:n], data[n:]))
    if i == 25:
        n, folds, runs = take(s, "均分", "折交叉验证", "排除最终全量重训")
        require(n % folds == 0 and runs == folds, "unequal folds")
        return runs * (n - n // folds)
    raise Unsupported("unknown career family")


def ml(i, s):
    if i == 1:
        x, y, a, b = take(s, "两点", "欧氏距离")
        return math.dist((x, y), (a, b))
    if i == 2:
        a, b, c, d, x, y, k = take(s, "矩阵A", "列向量", "Ax的第")
        row = [(a, b), (c, d)][k - 1]
        return sum(v*w for v, w in zip(row, (x, y)))
    if i == 3:
        a, b, x = take(s, "向量", "正交", ",t)")
        return -a * x / b
    if i == 4:
        total, a, b, value = take(s, "x+y=", "x等于")
        return (value - total * b) / (a - b)
    if i == 5:
        a, b, _constant = take(s, "C(t)=", "t²", "最小值")
        require(a > 0, "no minimum")
        return -b / (2 * a)
    if i == 6:
        a, b, x = take(s, "f(x)=ln(", "f′(x)")
        require(a*x + b > 0, "outside logarithm domain")
        return a / (a*x + b)
    if i == 7:
        x, a, y = take(s, "x²", "一阶近似")
        return a*x*x + 2*a*x*(y-x)
    if i == 8:
        first, p, q, n = take(s, "更新量", "合计")
        return sum(first * (p / q) ** k for k in range(n))
    if i == 9:
        da, _good_a, db, _good_b = take(s, "从次品中", "来自A")
        return da / (da + db)
    if i == 10:
        p, x, q, y, z = take(s, "其余为", "期望得分")
        require(p + q <= 1, "invalid probabilities")
        return p*x + q*y + (1-p-q)*z
    if i == 11:
        ex, ey, exy = take(s, "E(XY)", "Cov(X,Y)")
        return exy - ex*ey
    if i == 12:
        left, right, a, b = take(s, "均匀分布", "≤X≤")
        return max(0, min(right, b) - max(left, a)) / (right-left)
    if i == 13:
        sd, n = take(s, "独立抽取", "样本均值的标准差")
        return sd / math.sqrt(n)
    if i == 14:
        take(s, "无符号二进制数", "十进制")
        bits, = NUMBER.findall(s)
        return int(bits, 2)
    if i == 15:
        initial, start, stop, scale = take(s, "forkinrange(", "s+=", "*k")
        return initial + sum(k*scale for k in range(start, stop))
    if i == 16:
        data = take(s, "从左到右", "左大右小", "交换")
        for j in range(1, len(data)):
            if data[j-1] > data[j]:
                data[j], data[j-1] = data[j-1], data[j]
        return tuple(data)
    if i == 17:
        degrees = take(s, "无向图", "邻接表", "边")
        require(sum(degrees) % 2 == 0, "odd degree sum")
        return sum(degrees) // 2
    if i == 18:
        constant, a, b, x, z = take(s, "预测式", "x=", "z=")
        return constant + a*x + b*z
    if i == 19:
        *data, n = take(s, "预测值", "MSE")
        require(len(data) == 2 * n, "unpaired observations")
        return mean((a-b)**2 for a, b in zip(data[:n], data[n:]))
    if i == 20:
        tp, fp, fn, _ = take(s, "TP=", "FP=", "FN=", "F1")
        return 2*tp / (2*tp + fp + fn)
    if i == 21:
        total, residual = take(s, "总平方和", "残差平方和", "R²")
        return 1 - residual / total
    if i == 22:
        take(s, "1近邻", "欧氏距离")
        query = re.search(r"分类点\((-?[0-9]+),(-?[0-9]+)\)", s)
        train = re.findall(r"([A-Z])\((-?[0-9]+),(-?[0-9]+)\)", s)
        if not query or len(train) != 4:
            raise Unsupported("unrecognized point notation")
        point = tuple(map(int, query.groups()))
        order = sorted((math.dist(point, (int(x), int(y))), label) for label, x, y in train)
        require(order[0][0] < order[1][0], "no unique nearest point")
        return order[0][1]
    if i == 23:
        take(s, "连续", "不加边界符")
        word, = re.findall(r"“([^”]+)”", s)
        length, = re.findall(r"连续([0-9]+)个字符", s)
        return max(0, len(word) - int(length) + 1)
    if i == 24:
        size, kernel, stride = take(s, "步长", "无填充", "完整覆盖")
        return len(range(0, size - kernel + 1, stride))
    if i == 25:
        a, b, fp_a, fp_b = take(s, "实际负例", "假阳性率", "A减B")
        return (fp_a/a - fp_b/b) * 100
    raise Unsupported("unknown ml family")


def research(i, s):
    if i == 1:
        total, bad, n, k = take(s, "不放回", "恰好", "不合格")
        return math.comb(bad, k) * math.comb(total-bad, n-k) / math.comb(total, n)
    if i == 2:
        a, b, scale, c = take(s, "独立", "Gamma", "公共尺度", "(X+Y)")
        mu = c * (a+b) * scale
        var = c*c * (a+b) * scale**2
        return target(s, {"的均值": mu, "的方差": var, "的变异系数": math.sqrt(var)/mu})
    if i == 3:
        a, b, *times = take(s, "独立", "指数分布", "故障率")
        if "天内至少一台故障" in s:
            t, = times
            return 1 - math.exp(-a*t) * math.exp(-b*t)
        return target(s, {"A先故障": a/(a+b), "首次故障前的平均天数": 1/(a+b)})
    if i == 4:
        rate, mu, var = take(s, "月订单数", "泊松", "相互独立")
        total_var = rate * (var + mu**2)
        return target(s, {"S的方差": total_var, "标准差": math.sqrt(total_var),
                          "二阶原点矩": total_var + (rate*mu)**2})
    if i == 5:
        n, x, vx, m, y, vy = take(s, "两批独立样本", "无偏方差", "同时极大似然")
        # Reconstruct raw second moments of both batches.
        ss = (n-1)*vx + n*x*x + (m-1)*vy + m*y*y
        return ss/(n+m) - ((n*x+m*y)/(n+m))**2
    if i == 6:
        take(s, "θx^(θ-1)", "0<x<1", "原点矩")
        k, p, q = numbers(s.split("样本的")[-1])
        return k*p/(q-p)
    if i == 7:
        a, b, x, y, _ = take(s, "独立无偏", "wU+(1-w)V", "方差最小")
        precision = 1/a + 1/b
        return target(s, {"权重w": (1/a)/precision, "求W的方差": 1/precision,
                          "W的观测值": (x/a+y/b)/precision})
    if i == 8:
        n, p, full, r, constrained = take(s, "嵌套", "含截距", "约束的F值")
        return (constrained/full - 1) * (n-p) / r
    if i == 9:
        data = take(s, "Wilcoxon", "秩和")
        require(len(set(map(abs, data))) == len(data) and 0 not in data, "ties or zeros")
        sign = target(s, {"正差": 1, "负差": -1})
        return sum(k for k, x in enumerate(sorted(data, key=abs), 1) if sign*x > 0)
    if i == 10:
        groups, parameters = take(s, "多项分布", "总数固定", "Pearson", "渐近自由度")
        return groups - parameters - 1
    if i == 11:
        *p, rank, raw = take(s, "Holm", "排序第", "调整后")
        require(p == sorted(p) and p[rank-1] == raw, "incorrect Holm ordering")
        return min(1, max(x*(len(p)-j) for j, x in enumerate(p[:rank])))
    if i == 12:
        k, n, r2 = take(s, "含截距", "R²", "调整决定系数")
        return ((n-1)*r2 - k)/(n-1-k)
    if i == 13:
        y, e, h = take(s, "普通残差", "杠杆值", "删去")
        require(0 <= h < 1, "invalid leverage")
        error = e/(1-h)
        return target(s, {"预测残差是多少": error, "预测残差平方": error**2, "预测值是多少": y-error})
    if i == 14:
        _years, base_survival, ratio = take(s, "Cox", "风险比恒为", "生存率")
        return math.exp(math.log(base_survival) * ratio)
    if i == 15:
        a, b, c, d = take(s, "处理组相对对照组", "成功、失败")
        return target(s, {"的赔率比": a*d/(b*c), "的对数赔率比": math.log(a*d/(b*c)),
                          "相对风险": a*(c+d)/(c*(a+b))})
    if i == 16:
        a, b, r, ssi, sse = take(s, "双因素", "含交互项", "独立重复")
        interaction, error = (a-1)*(b-1), a*b*(r-1)
        return target(s, {"交互自由度": interaction, "误差自由度": error,
                          "交互项的F值": (ssi/interaction)/(sse/error)})
    if i == 17:
        w, v, n, m, a, b = take(s, "两层", "有放回抽样", "按总体比例")
        require(math.isclose(w+v, 1), "stratum weights do not sum to 1")
        var = w*w*a/n + v*v*b/m
        return target(s, {"均值的方差": var, "均值的标准误": math.sqrt(var)})
    if i == 18:
        a, p, b, q, c, r = take(s, "Horvitz", "总量", "入样概率")
        return a/p + b/q + c/r
    if i == 19:
        _, rho, x, y = take(s, "方差均为1", "马氏距离平方")
        # Whiten by a triangular transform; avoid explicit inversion.
        return x*x + (y-rho*x)**2 / (1-rho**2)
    if i == 20:
        _, a, b, c, d = take(s, "正交", "标准化", "方差为1", "载荷")
        h = a*a + b*b
        return target(s, {"共同度": h, "X的独特方差": 1-h, "X、Y相关系数": a*c+b*d})
    if i == 21:
        a, b, c, d = take(s, "点间距离为绝对差", "簇间距离")
        dist = [abs(x-y) for x in (a, b) for y in (c, d)]
        return target(s, {"单链接": min(dist), "全链接": max(dist), "平均链接": mean(dist)})
    if i == 22:
        var, a, b, *lags = take(s, "白噪声方差", "εₜ₋₁", "εₜ₋₂")
        coef = [1, a, b]
        def covariance(k):
            return var * sum(x*y for x, y in zip(coef, coef[k:]))
        if not lags and "求Xₜ的方差" in s:
            return covariance(0)
        lag, = lags
        return target(s, {"自协方差": covariance(lag), "自相关系数": covariance(lag)/covariance(0)})
    if i == 23:
        p, q, steps = take(s, "P(A→B)", "P(B→A)", "从A出发", "在B")
        prob = 0
        for _ in range(steps):
            prob = (1-prob)*p + prob*(1-q)
        return prob
    if i == 24:
        shape, rate, days, events = take(s, "Poisson", "Gamma", "速率")
        mu = (shape+events)/(rate+days)
        var = mu/(rate+days)
        return target(s, {"后验均值": mu, "后验方差": var, "后验预测方差": mu+var})
    if i == 25:
        x, y, forward, reverse = take(s, "Metropolis", "q(y｜x)", "q(x｜y)", "接受概率")
        return min(1, (y/x)*(reverse/forward))
    raise Unsupported("unknown research family")


SOLVERS = {"base": base, "research": research, "career": career, "ml": ml}


def standalone(stage, s):
    """Extra solvers for recognizable individual numeric prompts; no question IDs."""
    vals = numbers(s)
    if stage == "base":
        if "样品强度" in s and "中位数" in s:
            return median(vals)
        if "人均分" in s and "全体平均分" in s:
            n, x, m, y = vals
            return (n*x + m*y)/(n+m)
        if "X的方差为" in s and "若Y=" in s:
            var, _, scale = vals
            return var*scale**2
        if "先涨" in s and "次年跌" in s:
            rise, drop, start = vals
            return start*(1+rise/100)*(1-drop/100)
        if "P(A∩B)" in s and "求P(A∪B)" in s:
            a, b, both = vals
            return a+b-both
        if "破裂事件相互独立" in s and "恰有" in s:
            n, p, k = vals
            return math.comb(n, k)*p**k*(1-p)**(n-k)
        if "已触发警报的产品是次品" in s:
            p, tpr, fpr = vals
            return p*tpr/(p*tpr + (100-p)*fpr)
        if "泊松分布" in s and "P(X=" in s:
            rate, k = vals
            return math.exp(-rate)*rate**k/math.factorial(k)
        if "独立抽取" in s and "样本均值的标准误" in s:
            sd, n = vals
            return sd/math.sqrt(n)
        if "独立试验" in s and "样本比例的标准差" in s:
            p, n = vals
            return math.sqrt(p*(1-p)/n)
        if "样本为" in s and "无偏样本方差是多少" in s:
            return variance(vals)
        if "总体均值的双侧" in s and "标准差已知" in s:
            sd, n, center, _pct, _quantile, z = vals
            delta = sd*z/math.sqrt(n)
            return center-delta, center+delta
        if "按最保守的比例" in s:
            _, half, z = vals
            return math.ceil((z/(2*half))**2)
        if "差值（后减前）" in s and "t值" in s:
            n, x, var, mu = vals
            return (x-mu)/math.sqrt(var/n)
        if "Welch" in s and "A减B" in s:
            n, a, x, m, b, y, delta = vals
            return (a-b-delta)/math.sqrt(x/n+y/m)
        if "第二类错误概率" in s and "检验功效" in s:
            beta, = vals
            return 1-beta
        if "A组不合格的期望频数" in s:
            a, b, c, d = vals
            return (a+b)*(b+d)/(a+b+c+d)
        if "独立性卡方检验的自由度" in s:
            a, b, c, d = vals
            require((a,b) == (c,d), "inconsistent counts")
            return (a-1)*(b-1)
        if "颜色出现概率相等" in s:
            k, n, *obs = vals
            require(len(obs) == k and sum(obs) == n, "bad observed counts")
            return sum((o-n/k)**2/(n/k) for o in obs)
        if "样本相关系数" in s and "决定系数" in s:
            r, = vals
            return r**2
        if "用x解释y" in s and "斜率" in s:
            sx, sy, r = vals
            return r*sy/sx
        if "回归方程为" in s and "残差y-ŷ" in s:
            a, b, x, y = vals
            return y-(a+b*x)
        if "单因素方差分析" in s and "F统计量" in s:
            k, b, w, n = vals
            return (b/(k-1))/(w/(n-k))
        if "成功次数的方差" in s:
            n, p = vals
            return n*p*(1-p)
        if "样本均值不低于" in s and "Φ(" in s:
            mu, sd, n, x, z, p = vals
            require(math.isclose((x-mu)/sd*math.sqrt(n), z), "z score mismatch")
            require(abs(NormalDist().cdf(z)-p) <= .00005, "incorrect normal CDF")
            return 1-p
        if "方差未知" in s and "置信区间的半宽" in s:
            n, _, var, df, _, t, _ = vals
            require(n-1 == df, "wrong t degrees of freedom")
            return t*math.sqrt(var/n)
        if "合并比例" in s and "A减B" in s:
            n, a, m, b = vals
            p = (a+b)/(n+m)
            return (a/n-b/m)/math.sqrt(p*(1-p)*(1/n+1/m))
        if "在表示满意的人中" in s:
            _, a, _, b = vals
            return a/(a+b)
        if "带截距" in s and "斜率为" in s and "预测值" in s:
            x, y, slope, x0 = vals
            return y+slope*(x0-x)
        if "不放回" in s and "两球颜色不同" in s:
            r, w, n = vals
            require(n == 2, "expected two balls")
            return r*w/math.comb(r+w, n)
    if stage == "research":
        if "独立随机变量" in s and "X-Y)" in s:
            x, y, k = vals
            return k*k*x+y
        if "等概率选取实验室" in s:
            x, y, var = vals
            return var + (x-y)**2/4
        if "联合正态" in s and "条件方差" in s:
            mu, var, rho, x = vals
            return mu+rho*(x-mu), var*(1-rho*rho)
        if "均匀随机数" in s and "最大值" in s:
            n, a, b, x = vals
            return 1-((x-a)/(b-a))**n
        if "等待时间的密度" in s and "极大似然" in s:
            return 1/mean(numbers(s.split("独立观测值为")[1]))
        if "独立伯努利观测" in s and "罗下界" in s:
            n, p = vals
            return p*(1-p)/n
        if "Delta" in s and "lnX̄" in s:
            mu, var, n = vals
            return var/(n*mu**2)
        if "估计量T的偏差" in s and "均方误差" in s:
            bias, var = vals
            return bias**2+var
        if "Bonferroni" in s and "平均分配" in s:
            k, pct = vals
            return pct/(100*k)
        if "检验互相独立" in s and "至少误拒一次" in s:
            k, _, alpha = vals
            return 1-(1-alpha)**k
        if "两条独立等式约束" in s and "似然比" in s:
            full, reduced = vals
            return 2*(full-reduced), 2
        if "要求功效" in s and "最小样本量" in s:
            sd, d, target_pct, z, pct, power_z = vals
            require(target_pct == pct, "power mismatch")
            return math.ceil(((z+power_z)*sd/d)**2)
        if "系数为ln" in s and "成功的赔率变为" in s:
            ratio, step = vals
            return math.exp(math.log(ratio)*step)
        if "VIF" in s and "R²=" in s:
            r2, = vals
            return 1/(1-r2)
        if "多元回归预测式" in s and "xz" in s:
            _, b, _, interaction, z, step = vals
            return step*(b+interaction*z)
        if "AIC(A)-AIC(B)" in s:
            a, p, b, q = vals
            return 2*((p-a)-(q-b))
        if "随机完全区组" in s and "误差自由度" in s:
            k, r = vals
            return (k-1)*(r-1)
        if "高温效应减低温效应" in s:
            a, b, c, d = vals
            return (d-c)-(b-a)
        if "有限总体" in s and "分母N-1" in s:
            total, n, _, var = vals
            return (1-n/total)*var/n
        if "Neyman分配" in s:
            n, m, x, y, size = vals
            return size*n*x/(n*x+m*y)
        if "前两个主成分" in s:
            return sum(sorted(vals, reverse=True)[:2])/sum(vals)
        if "ROC-AUC" in s and "平局计半胜" in s:
            a, b = s.split("阴性为")
            return mean((x>y)+.5*(x==y) for x in numbers(a) for y in numbers(b))
        if "AR(1)" in s and "无条件均值" in s:
            _, intercept, phi, noise = vals
            return (intercept+noise)/(1-phi)
        if "AR(1)" in s and "自相关系数" in s:
            _, phi, lag = vals
            return phi**lag
        if "平稳分布下处于B" in s:
            p, q = vals
            return p/(p+q)
        if "接下来两次都成功" in s:
            a, b = vals
            return a*(a+1)/((a+b)*(a+b+1))
        if "一次都没被抽到" in s and "n→∞" in s:
            return math.exp(-1)  # lim (1-1/n)^n
    if stage == "ml":
        if "内积" in s and "向量a=" in s:
            return sum(a*b for a,b in zip(vals[:3], vals[3:], strict=True))
        if "XᵀX的维度" in s:
            _, k = vals
            return k, k
        if "矩阵A" in s and "不可逆" in s:
            a,b,c = vals
            return b*c/a
        if "余弦相似度" in s and "文档向量" in s:
            a,b,c,d = vals
            return (a*c+b*d)/(math.hypot(a,b)*math.hypot(c,d))
        if "协方差矩阵" in s and "X-Y" in s:
            a,b,c,d,k = vals
            return k*k*a - k*(b+c) + d
        if "f(x)=(" in s and ")²" in s and "导数" in s:
            a,b,x = vals
            return 2*a*(a*x+b)
        if "L(w)=(w" in s and "梯度下降" in s:
            b,w,rate = vals
            return w-2*rate*(w+b)
        if "x²y+" in s and "对y的偏导" in s:
            a,x,y = vals
            return x*x + 2*a*y
        if "连续随机变量" in s and "≤X≤" in s:
            lo, hi, k, _, a, b = vals
            return k*(min(b,hi)**2-max(a,lo)**2)/2
        if "平方误差和、绝对误差和" in s:
            return mean(vals), median(vals)
        if "次独立试验" in s and "极大似然估计" in s:
            n,k = vals
            return k/n
        if "泊松过程" in s and "分钟一次都没有" in s:
            rate,t = vals
            return math.exp(-rate*t/60)
        if "蓝球" in s and "同时随机取出" in s:
            b,w,n,k = vals
            return math.comb(b,k)*math.comb(w,n-k)/math.comb(b+w,n)
        if "精确二项检验" in s and "p>" in s:
            n,k,p,_ = vals
            return sum(math.comb(n,j)*p**j*(1-p)**(n-j) for j in range(k,n+1))
        if "RGB图像" in s and "无压缩" in s:
            h,w,bits = vals
            return h*w*3*bits/8
        if "sum(vforvinx[" in s:
            *arr,start,stop,mod,rem = vals
            return sum(v for v in arr[start:stop] if v%mod == rem)
        if "二分查找" in s and "最多" in s:
            n, = vals
            return n.bit_length()
        if "d.get(x," in s and "d[" in s:
            *arr,initial,step,k,factor,j = vals
            d = {}
            for x in arr:
                d[x] = d.get(x,initial)+step
            return d[k]*factor+d[j]
        if "简单移动平均" in s:
            n,*data,k = vals
            require(len(data) == n, "time series length")
            return mean(data[-k:])
        if "log(p/(1-p))" in s and "预测概率" in s:
            _,intercept,b,x = vals
            return 1/(1+math.exp(-(intercept+b*x)))
        if "树深" in s and "按验证误差" in s:
            depth = numbers(s.split("时")[0])
            losses = numbers(s.split("验证误差依次为")[1])
            return depth[losses.index(min(losses))]
        if "真阳性率之差" in s:
            a,b,x,y = vals
            return abs(x/a-y/b)*100
    if stage in {"ml", "research"} and "初始中心" in s and "k-means" in s:
        *data,a,b = vals
        require(not any(abs(x-a)==abs(x-b) for x in data), "k-means tie")
        return tuple(mean(x for x in data if abs(x-c)<abs(x-other)) for c,other in [(a,b),(b,a)])
    if stage == "career":
        if "相对原购买率" in s:
            a,b = vals
            return (b-a)/a
        if "合并后每次访问" in s:
            n,x,m,y = vals
            return (x+y)/(n+m)
        if "通知成本" in s and "增量利润" in s:
            n, cost, p, q, gain = numbers(s.replace(",", ""))
            return n*((p-q)*gain/100-cost)
        if "COUNT(DISTINCTamount)" in s:
            n,*data = vals
            require(n == len(data)+s.count("NULL"), "row count")
            return n,len(data),len(set(data))
        if "按订单ID内连接" in s and "总价列求和" in s:
            x,y,n,m = vals
            return x*n+y*m
        if "总体赞成率" in s:
            a,x,b,y,r,t = vals
            return (r*x/a+t*y/b)/100
        if "双重差分" in s:
            a,b,c,d = vals
            return (b-a)-(d-c)
        if "查准率" in s and "预测为故障" in s:
            n,tp,_ = vals
            return tp/n
    raise Unsupported("no independent calculation rule")


def parse_choice(text):
    """Parse literal answers only. Never execute expressions from the bank."""
    text = normalize(str(text)).removesuffix("円")
    if re.fullmatch(r"-?[0-9]{1,3}(?:,[0-9]{3})+", text):
        text = text.replace(",", "")
    if re.fullmatch(r"[0-9]+×[0-9]+", text):
        return tuple(numbers(text))
    if re.fullmatch(r"-?[0-9]+(?:,-?[0-9]+)+", text):
        return tuple(numbers(text))
    exponential = re.fullmatch(r"(1-)?([0-9]*)e⁻([¹²³⁴⁵⁶⁷⁸⁹])", text)
    if exponential:
        k = "⁰¹²³⁴⁵⁶⁷⁸⁹".index(exponential[3])
        value = int(exponential[2] or 1)*math.exp(-k)
        return 1-value if exponential[1] else value
    if "/√" in text:
        a,b = text.split("/√")
        return float(a)/math.sqrt(float(b))
    if text.startswith("√"):
        return math.sqrt(float(text[1:]))
    if text.startswith(("(", "[")) and text.endswith((")", "]")):
        return tuple(float(Fraction(t)) for t in text[1:-1].split(","))
    if text.endswith("%"):
        return float(Fraction(text[:-1])) / 100
    if "/" in text:
        return float(Fraction(text))
    return float(text)


def match(q, expected, s):
    require(len(q["choices"]) == 4, "not four choices")
    if isinstance(expected, str):
        # 1-NN classes are names, not option indices.
        labels = []
        for choice in q["choices"]:
            labels_found = set(re.findall(r"[A-D]", str(choice)))
            require(len(labels_found) == 1, "ambiguous class label")
            labels.append(labels_found.pop())
        require(len(set(labels)) == 4, "duplicated class label")
        matches = [j for j, label in enumerate(labels) if label == expected]
    else:
        values = [parse_choice(c) for c in q["choices"]]
        require(len(set(values)) == 4, "numerically equivalent options")
        if isinstance(expected, tuple):
            matches = [j for j, val in enumerate(values) if len(val) == len(expected)
                       and all(math.isclose(a, b, abs_tol=1e-9) for a, b in zip(val, expected))]
        else:
            # Absolute tolerances refer to the value, not to percentage points.
            tol = 1e-9
            if "保留两位小数" in s:
                tol = .005
            elif "百分数保留一位小数" in s:
                tol = .0005
            elif "最接近" in s and "次品" in s:
                tol = .0005
            elif "最接近" in s and "合并比例" in s:
                tol = .005
            elif "最接近" in s:
                tol = .00005
            require(all(math.isfinite(v) for v in values), "non-finite choice")
            matches = [j for j, v in enumerate(values) if abs(v-expected) <= tol + 1e-11]
    require(len(matches) == 1, f"expected {expected!r}, found {len(matches)} matches")
    key = q["answer"]
    require(type(key) is int and 0 <= key < 4, "invalid answer index")
    require(matches[0] == key, f"computed {expected!r}, keyed {q['choices'][key]!r}")


def verify(q, stage):
    family = q.get("family", "")
    if not family:
        s = normalize(q["zh"])
        return match(q, standalone(stage, s), s)
    group = re.fullmatch(re.escape(stage) + r"-s([0-9]+)", family)
    if not group:
        raise Unsupported("unknown family")
    s = normalize(q["zh"])
    expected = SOLVERS[stage](int(group[1]), s)
    match(q, expected, s)


def counts():
    return dict(verified=0, failed=0, skipped=0)


def main():
    totals, variants, independent = counts(), counts(), counts()
    by_stage, errors, skipped, coverage = {}, {}, {}, {}
    for stage in SOLVERS:
        rows = json.loads((BANK / (stage + ".json")).read_text(encoding="utf-8-sig"))
        by_stage[stage] = counts()
        for q in rows:
            qid = q["id"]
            family = q.get("family")
            try:
                verify(q, stage)
                status = "verified"
            except Unsupported as exc:
                status = "skipped"
                if family or "--details" in sys.argv:
                    skipped[qid] = str(exc)
            except (ArithmeticError, LookupError, TypeError, ValueError, StopIteration) as exc:
                status = "failed"
                errors[qid] = str(exc) or type(exc).__name__
            totals[status] += 1
            by_stage[stage][status] += 1
            (variants if family else independent)[status] += 1
            if family:
                coverage[family] = coverage.get(family, 0) + 1
    # Keep missing or duplicated variants visible even if every surviving key is valid.
    expected_groups = {f"{stage}-s{i}" for stage in SOLVERS for i in range(1, 26)}
    gaps = {name: coverage.get(name, 0) for name in sorted(expected_groups | set(coverage))
            if name not in expected_groups or coverage.get(name, 0) != 9}
    print(json.dumps({
        **totals, "variants": variants, "independent": independent, "by_stage": by_stage,
        "failed_ids": list(errors), "errors": errors, "family_count_anomalies": gaps,
        "skipped_details": skipped
    }, ensure_ascii=True, indent=2))
    return int(bool(totals["failed"] or variants["skipped"] or gaps))


if __name__ == "__main__":
    raise SystemExit(main())
