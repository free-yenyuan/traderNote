import { registerTool } from '../toolRegistry';
import {
  explainKnowledgeGraphNode,
  findKnowledgeGraphPath,
  getGraphInsights,
  getGraphNeighbors,
  searchKnowledgeGraph,
} from '../../knowledgeGraphQuery';

const bounded = (value: unknown, fallback: number, min: number, max: number): number => {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, number));
};

export function registerGraphTools(): void {
  registerTool({
    name: 'query_knowledge_graph',
    description: '查询本地知识图谱中的知识点、项目、别名和关联数量。适合回答“有哪些相关概念/项目”“某个主题在知识图谱里有什么”。只返回笔记结构关系，不把图关系当作事实或论证证据。',
    parameters: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string', description: '知识点标题、别名、标签或正文关键词。' },
        limit: { type: 'number', description: '最多返回节点数，1–12。' },
      },
      additionalProperties: false,
    },
    location: 'main',
    permission: 'readonly',
    execute: (args, ctx) => {
      const query = String(args.query || '').trim();
      if (!query) throw new Error('请提供要查询的知识图谱主题');
      const hits = searchKnowledgeGraph(ctx.getNotes(), query, bounded(args.limit, 8, 1, 12));
      return { query, hits, note: '图谱关系来自笔记链接与项目结构；没有证据时不要推断因果或事实。' };
    },
  });

  registerTool({
    name: 'find_graph_path',
    description: '查找两个知识点或项目之间的最短图谱路径，返回逐跳关系、关系来源和置信类型。用于解释“A 和 B 怎么连起来”。这是结构路径，不代表两个概念在语义上等价或存在因果关系。',
    parameters: {
      type: 'object',
      required: ['from', 'to'],
      properties: {
        from: { type: 'string', description: '起点笔记 ID、标题或别名。' },
        to: { type: 'string', description: '终点笔记 ID、标题或别名。' },
        maxDepth: { type: 'number', description: '最大跳数，1–6，默认 4。' },
      },
      additionalProperties: false,
    },
    location: 'main',
    permission: 'readonly',
    execute: (args, ctx) => {
      const result = findKnowledgeGraphPath(ctx.getNotes(), String(args.from || ''), String(args.to || ''), bounded(args.maxDepth, 4, 1, 6));
      return { ...result, note: '路径由知识链接、项目归属和项目层级组成；使用 derived 关系时说明它只是结构推导。' };
    },
  });

  registerTool({
    name: 'explain_graph_node',
    description: '解释一个知识点或项目在图谱中的位置：直接关联、所在项目、下级项目、标签、摘要和节点度数。用于“这个概念和哪些内容有关”“它在哪个项目里”。',
    parameters: {
      type: 'object',
      required: ['node'],
      properties: { node: { type: 'string', description: '笔记 ID、标题或别名。' } },
      additionalProperties: false,
    },
    location: 'main',
    permission: 'readonly',
    execute: (args, ctx) => {
      const explanation = explainKnowledgeGraphNode(ctx.getNotes(), String(args.node || ''));
      if (!explanation) throw new Error('没有找到对应的知识图谱节点');
      return { ...explanation, note: '图谱关系只表示笔记结构和项目情境，不是事实正确性的证明。' };
    },
  });

  registerTool({
    name: 'get_graph_neighbors',
    description: '读取一个知识点或项目的直接图谱邻居，可按数量限制。邻居包含关系类型、方向和来源置信类型。',
    parameters: {
      type: 'object',
      required: ['node'],
      properties: {
        node: { type: 'string', description: '笔记 ID、标题或别名。' },
        limit: { type: 'number', description: '最多返回邻居数，1–20。' },
      },
      additionalProperties: false,
    },
    location: 'main',
    permission: 'readonly',
    execute: (args, ctx) => {
      const node = String(args.node || '').trim();
      if (!node) throw new Error('请提供知识点或项目');
      return { node, neighbors: getGraphNeighbors(ctx.getNotes(), node, bounded(args.limit, 8, 1, 20)) };
    },
  });

  registerTool({
    name: 'get_graph_insights',
    description: '读取知识图谱的总体洞察：节点与关系统计、连接最多的枢纽概念、知识社区和跨项目桥接概念。用于“图谱里最重要的概念/主题是什么”。',
    parameters: {
      type: 'object',
      properties: { limit: { type: 'number', description: '每类最多返回数量，1–10。' } },
      additionalProperties: false,
    },
    location: 'main',
    permission: 'readonly',
    execute: (args, ctx) => {
      const limit = bounded(args.limit, 5, 1, 10);
      return { ...getGraphInsights(ctx.getNotes(), limit), note: '枢纽和社区由图谱结构计算，不代表学习价值或事实优先级。' };
    },
  });
}
