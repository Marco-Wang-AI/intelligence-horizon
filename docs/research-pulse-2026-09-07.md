# September 7 research pulse / 九月科研信号

发布批次：2026-09-07 网站更新。原有人物头像及高清原图不变。

展示调整：不单列“九月科研信号”区块，科研成果统一保留在原雷达记录及分类中。雷达扫描仅选择带现有人物头像的信号，不让机构缩写替代人物，也不把科研成果错误归给无关人物。

## 数学信号

| 收录 | ASI 相对权重 | 为什么值得关注 | 必须保留的边界 |
| --- | --- | --- | --- |
| Claude 的黎曼相关结果，8 月 10 日 | 靠近 90 米 | 从解答已有题目转向提出新的研究结果；公开论文与 Lean 形式化 | 临界线上零点比例下界从 41.6% 到 67.2%，不是完整证明黎曼猜想。官方数学家审读及领域专家检视，不等于本站独立复现或期刊同行评审 |
| Epoch FrontierMath Erdős，9 月 1 日 | 靠近 60 米 | 独立、固定预算评测中有可检验的开放问题成果 | 68 题中解出 2 题；更大预算下的 5 题不能混入正式成绩。仅覆盖部分数学领域 |

一手来源：[Anthropic 论文说明](https://www.anthropic.com/research/riemann-zeta)、[Epoch 评测协议与结果](https://epoch.ai/latest/announcing-frontiermath-erdos)。

纳维–斯托克斯暂不收录为突破、不加权。[陶哲轩 9 月 5 日澄清](https://mathstodon.xyz/@tao/117219101339291693)讨论的是假想场景，他并不知晓该问题有重大进展。[Clay 的问题页面](https://www.claymath.org/millennium/navier-stokes-equation/)也没有宣布问题已解决。社交媒体传闻不是证明。

这两项是本次优先选择，不是声称已经穷尽或客观排定所有数学成果。

## 其他已同意方向

- GPT-6 Astra / ARC Prize：AGI 靠近 120 米，替换旧 GPT-5.6 信号。[独立测试](https://arcprize.org/blog/astra)。
- DeepSeek 八月 Agent 与实验性视觉更新：AGI 靠近 60 米，替换旧愿景记录。[官方更新](https://api-docs.deepseek.com/zh-cn/updates/)。
- OpenAI 研究智能体：ASI 靠近 60 米，明确人工干预仍重要。[官方报告](https://openai.com/index/research-acceleration-view-inside-openai/)。
- Claude 科研及蛋白结合体验证：ASI 靠近 60 米，避免将结合体成功称为药物成功。[官方报告](https://www.anthropic.com/claude-fable-and-mythos-5-1)。
- METR 对七月事件的八月调查：安全观察、不加权。[独立调查](https://metr.org/blog/2026-08-26-openai-hugging-face-incident-investigation/)。

以上米数都是项目内部的编辑判断，不是测量单位、科学概率、天数或可累加分数。同一模型的研究结果可能有关联，不能把多条信号简单相加；参考年份 2028 / 2032 保持不变。

## 数据口径

- `data/pulse.json` 记录来源状态、复核时间、参考年份与投票快照元数据。
- 参考年份不是系统汇总出的专家共识；演示年份样本不再被前端读取。
- 5 份定义投票仍保留，来源是用户提供的问卷星截图，核验于 2026-08-01。不是实时计数，也不具备公众代表性。
- 年份问卷没有已核验的真实汇总，显示空缺，不把缺失记成零。
- 新信号位于 `data/recent-signals.json`；`supersedes` 只替换显示，旧记录保存在原数据文件中。
- 双周是复核目标而非自动更新承诺。本期复核日期 2026-09-07，下次目标 2026-09-21。

## 验收边界

用户确认中英文、手机和桌面预览后，授权发布本次静态网站更新。本站操作统计仍需单独部署后端并配置端点；本次不创建该后端资源，公开配置保持关闭。
