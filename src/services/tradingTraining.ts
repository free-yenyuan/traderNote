/** P0 writing scaffolds. These are plain text inserted into the existing
 * restatement area; they do not add note fields or change review state. */
export interface TradingTrainingTemplate {
  id: 'premarket' | 'postmarket' | 'rule-card' | 'case';
  label: string;
  text: string;
}

export const TRADING_TRAINING_TEMPLATES: readonly TradingTrainingTemplate[] = [
  {
    id: 'premarket',
    label: '盘前计划',
    text: [
      '市场与周期：',
      '我看到的客观事实：',
      '我的交易假设：',
      '触发条件：',
      '失效条件：',
      '入场 / 止损 / 目标 / 仓位 / 盈亏比：',
      '什么情况下不做：',
    ].join('\n'),
  },
  {
    id: 'postmarket',
    label: '盘后复盘',
    text: [
      '计划是什么：',
      '实际发生了什么：',
      '结果评价：',
      '过程评价：',
      '哪一步是运气，哪一步是错误：',
      '下一次只改哪一条规则：',
    ].join('\n'),
  },
  {
    id: 'rule-card',
    label: '规则卡',
    text: [
      '规则名称：',
      '适用市场 / 周期：',
      '适用状态：趋势 / 震荡 / 高波动 / 事件驱动',
      '前置条件：',
      '触发信号：',
      '失效条件：',
      '止损 / 目标 / 仓位 / 盈亏比：',
      '失败模式与反例：',
      '已有案例与样本：',
    ].join('\n'),
  },
  {
    id: 'case',
    label: '案例判断',
    text: [
      '这条规则当前是否适用：',
      '我看到的客观事实：',
      '支持适用的条件：',
      '可能证伪的信号：',
      '如果不适用，理由是什么：',
    ].join('\n'),
  },
];

export const TRADING_RESTATEMENT_PLACEHOLDER = '先写你看到的客观事实，再写交易假设、触发、失效和风险；没有计划时，也写清楚为什么不做…';

export const TRADING_PAGE_ARTIFACTS = ['规则卡草稿', '盘前交易计划', '盘后复盘', '案例判断'] as const;

/** Knowledge-note body used when a trading project creates a rule card.
 * It is plain Markdown, not a new note type or structured schema. */
export const TRADING_RULE_CARD_TEMPLATE = [
  '## 适用市场 / 周期',
  '- ',
  '',
  '## 适用状态',
  '- 趋势 / 震荡 / 高波动 / 事件驱动：',
  '',
  '## 前置条件',
  '- ',
  '',
  '## 触发信号',
  '- ',
  '',
  '## 失效条件',
  '- ',
  '',
  '## 止损 / 目标 / 仓位 / 盈亏比',
  '- ',
  '',
  '## 失败模式与反例',
  '- ',
  '',
  '## 案例与样本',
  '- ',
].join('\n');

export function insertTradingTemplate(current: string, template: string): string {
  const base = current.trimEnd();
  return base ? `${base}\n\n${template}` : template;
}
