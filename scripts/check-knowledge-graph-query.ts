import assert from 'node:assert/strict';
import {
  explainKnowledgeGraphNode,
  findKnowledgeGraphPath,
  getGraphInsights,
  getGraphNeighbors,
  resolveGraphNote,
  searchKnowledgeGraph,
} from '../src/services/knowledgeGraphQuery';

const base: any = {
  content: '', tags: [], links: [], backlinks: [], dueDates: [],
  createdAt: '2026-10-07', updatedAt: '2026-10-07',
};
const notes: any[] = [
  { ...base, id: 'root', title: '概率论', noteType: 'project', links: ['贝叶斯定理', '独立概念'] },
  { ...base, id: 'child', parentId: 'root', title: '贝叶斯基础', noteType: 'project', links: ['后验概率'] },
  { ...base, id: 'inference', title: '统计推断', noteType: 'project', links: ['贝叶斯定理', '后验概率'] },
  { ...base, id: 'bayes', title: '贝叶斯定理', noteType: 'knowledge', aliases: ['Bayes rule'], tags: ['概率', '推断'], links: ['后验概率'], content: '用先验更新信念。' },
  { ...base, id: 'posterior', title: '后验概率', noteType: 'knowledge', tags: ['概率'], links: ['似然函数'], content: '给定数据后的信念。' },
  { ...base, id: 'likelihood', title: '似然函数', noteType: 'knowledge', tags: ['统计'], content: '参数下数据的可能性。' },
  { ...base, id: 'independent', title: '独立概念', noteType: 'knowledge', tags: ['其他'], content: '与贝叶斯无关。' },
];

assert.equal(resolveGraphNote(notes, 'Bayes rule')?.id, 'bayes', 'aliases resolve to the same node');
assert.equal(resolveGraphNote(notes, '后验概率')?.id, 'posterior', 'titles resolve to the same node');

const exact = searchKnowledgeGraph(notes, '贝叶斯定理');
assert.equal(exact[0]?.noteId, 'bayes');
assert.equal(exact[0]?.reason, '标题完全匹配');
assert.ok(searchKnowledgeGraph(notes, 'bayes')[0]?.reason.includes('别名'));
assert.equal(searchKnowledgeGraph(notes, '统计').some((hit) => hit.noteId === 'likelihood'), true, 'tags participate in search');
assert.equal(searchKnowledgeGraph(notes, '与贝叶斯无关')[0]?.noteId, 'independent', 'body text participates in search');
assert.deepEqual(searchKnowledgeGraph(notes, '   '), [], 'blank queries return nothing');
assert.equal(searchKnowledgeGraph(notes, '概率', 1).length, 1, 'result limit is honored');
assert.equal(searchKnowledgeGraph(notes, '概率').some((hit) => hit.kind === 'knowledge'), true);

const direct = findKnowledgeGraphPath(notes, '贝叶斯定理', '似然函数');
assert.equal(direct.found, true);
assert.deepEqual(direct.nodes.map((node) => node.id), ['bayes', 'posterior', 'likelihood']);
assert.deepEqual(direct.edges.map((edge) => edge.kind), ['wiki', 'wiki']);
assert.deepEqual(direct.edges.map((edge) => edge.provenance), ['extracted', 'extracted']);
assert.equal(direct.edges[0]?.relation, '知识关联');

const derived = findKnowledgeGraphPath(notes, '贝叶斯定理', '独立概念');
assert.equal(derived.found, true, 'project membership connects notes in different branches');
assert.deepEqual(derived.edges.map((edge) => edge.kind), ['membership', 'membership']);
assert.ok(derived.edges.every((edge) => edge.provenance === 'derived'));
assert.ok(derived.edges.every((edge) => edge.reason.includes('项目')));

assert.equal(findKnowledgeGraphPath(notes, '贝叶斯定理', '独立概念', 1).found, false, 'depth is respected');
assert.equal(findKnowledgeGraphPath(notes, '贝叶斯定理', '不存在').found, false);

const explanation = explainKnowledgeGraphNode(notes, '贝叶斯定理');
assert.ok(explanation);
assert.equal(explanation.kind, 'knowledge');
assert.equal(explanation.degree, 3);
assert.equal(explanation.neighbors[0]?.title, '后验概率');
assert.ok(explanation.neighbors.some((neighbor) => neighbor.title === '概率论' && neighbor.relation === '项目关联' && neighbor.direction === 'in'));
assert.ok(explanation.neighbors.some((neighbor) => neighbor.title === '统计推断'));
assert.equal(explanation.neighbors[0]?.direction, 'out');
assert.equal(explanation.neighbors[0]?.provenance, 'extracted');
assert.deepEqual(explanation.projectTitles, ['概率论', '统计推断'], 'project context is reported');
assert.ok(explanation.tags.includes('概率'));
assert.ok(explanation.summary.length > 0);

const incoming = explainKnowledgeGraphNode(notes, '后验概率');
assert.equal(incoming?.neighbors.some((neighbor) => neighbor.title === '贝叶斯定理' && neighbor.direction === 'in'), true, 'backlinks are reported as incoming');
assert.equal(getGraphNeighbors(notes, '后验概率', 1).length, 1, 'neighbor limit is honored');

const insights = getGraphInsights(notes, 3);
assert.equal(insights.stats.knowledgeCount, 4);
assert.equal(insights.stats.explicitEdgeCount, 2);
assert.equal(insights.hubs[0]?.noteId, 'posterior', 'the highest explicit degree is the top hub');
assert.ok(insights.communities.length > 0);
assert.equal(insights.bridges.some((bridge) => bridge.noteId === 'bayes' && bridge.projectCount > 0), true);
assert.equal(insights.hubs.some((hub) => hub.noteId === 'independent'), false, 'unconnected notes are not hubs');

console.log('PASS knowledge graph query: search, path provenance, explanation and insights');
