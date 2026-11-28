import type { NoteItem } from '../types';

/** Strict signal used by the existing generation route. Kept byte-compatible
 * with the previous trading policy so P0 does not silently re-route old
 * non-trading courses. */
const TRADING_SIGNAL = /交易|技术分析|K线|蜡烛图|订单流|成交量|持仓量|POC|支撑位|压力位|趋势线|均线|MACD|RSI|布林|回测|止损|仓位|盈亏比|资金管理|入场|出场|做多|做空|期货|外汇|股票|加密货币/iu;
/** Broader presentation signal for labels/templates. This is not a verified
 * market-domain classifier and never changes stored plan/course data. */
const TRADING_UI_SIGNAL = /交易|技术分析|K线|蜡烛图|订单流|成交量|持仓量|POC|支撑位|压力位|支撑压力|趋势线|均线|MACD|RSI|布林|回测|止损|仓位|盈亏比|资金管理|入场|出场|做多|做空|期货|外汇|股票|加密货币|价格行为|市场结构|趋势交易|趋势跟踪|趋势回调|波段|日内交易|交易系统|交易计划|交易策略|盘前|盘后/iu;

export function hasTradingSignal(...values: Array<string | null | undefined>): boolean {
  return values.some(value => typeof value === 'string' && TRADING_SIGNAL.test(value));
}
export function hasTradingUiSignal(...values: Array<string | null | undefined>): boolean {
  return values.some(value => typeof value === 'string' && TRADING_UI_SIGNAL.test(value));
}

/** Guard against mislabeling a generic note that merely mentions "交易" once.
 * Title, tags and resource titles are strong evidence; body text only counts
 * when it carries a concrete technical-analysis term. */
export function isTradingProjectLike(note: NoteItem, notes: NoteItem[] = []): boolean {
  const strong = [note.title, ...(note.tags || []), ...(note.resources || []).map(resource => resource.title),
    ...tradingAncestorTitles(note, notes)];
  if (hasTradingUiSignal(...strong)) return true;
  const body = note.content?.slice(0, 1600) || '';
  if (!body) return false;
  if (/(?:K线|蜡烛图|订单流|成交量分布|POC|MACD|RSI|布林|趋势线|支撑位|压力位|止损|仓位|盈亏比|回测)/iu.test(body)) return true;
  return /交易|技术分析|价格行为|市场结构|趋势交易|波段|盘前|盘后/u.test(body)
    && /市场|价格|图表|走势|入场|出场|风险/u.test(body);
}

/** Ancestor titles are part of the visible training context (e.g. a leaf named
 * "第 3 节" under a trading project), so they participate in the same gate. */
export function tradingAncestorTitles(note: NoteItem, notes: NoteItem[]): string[] {
  const byId = new Map(notes.map(item => [item.id, item])), seen = new Set<string>([note.id]), titles: string[] = [];
  let parentId = note.parentId;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    titles.push(parent.title, ...(parent.tags || []), ...(parent.resources || []).map(resource => resource.title));
    parentId = parent.parentId;
  }
  return titles;
}
