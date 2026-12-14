import type { NoteItem } from '../types';
import { resolveNoteByTitleOrAlias } from './noteResolver';
import {
  buildKnowledgeCommunities,
  getChildProjects,
  getDirectProjectKnowledge,
  getExplicitKnowledgeNeighbors,
  getKnowledgeGraphStats,
  getKnowledgeProjectContexts,
  getNoteMasteryBand,
  getProjectMetrics,
  getProjectSubtree,
  getRootProjects,
  shortGraphTitle,
  type GraphEdgeProvenance,
  type GraphRelationKind,
} from './knowledgeGraphModel';

export interface GraphQueryHit {
  noteId: string;
  title: string;
  kind: 'knowledge' | 'project';
  reason: string;
  degree: number;
  tags: string[];
  projectTitles: string[];
}

export interface GraphPathNode {
  id: string;
  title: string;
  kind: 'knowledge' | 'project';
}

export interface GraphPathEdge {
  source: string;
  target: string;
  kind: GraphRelationKind;
  relation: string;
  provenance: GraphEdgeProvenance;
  reason: string;
}

export interface GraphPathResult {
  found: boolean;
  from?: GraphPathNode;
  to?: GraphPathNode;
  nodes: GraphPathNode[];
  edges: GraphPathEdge[];
  maxDepth: number;
}

export interface GraphNeighbor {
  noteId: string;
  title: string;
  kind: 'knowledge' | 'project';
  relation: string;
  direction: 'out' | 'in';
  provenance: GraphEdgeProvenance;
  reason: string;
}

export interface GraphNodeExplanation {
  noteId: string;
  title: string;
  kind: 'knowledge' | 'project';
  tags: string[];
  summary: string;
  degree: number;
  masteryBand?: string;
  neighbors: GraphNeighbor[];
  projectTitles: string[];
  childTitles: string[];
}

export interface GraphInsights {
  stats: ReturnType<typeof getKnowledgeGraphStats>;
  hubs: Array<{ noteId: string; title: string; degree: number; masteryBand: string }>;
  communities: Array<{ id: string; title: string; count: number; explicitEdgeCount: number; isLoose: boolean }>;
  bridges: Array<{ noteId: string; title: string; projectCount: number }>;
}

const relationLabels: Record<GraphRelationKind, string> = {
  wiki: '知识关联',
  hierarchy: '项目层级',
  membership: '项目关联',
  co_project: '同项目情境',
  path: '学习路径',
};

const provenanceLabels: Record<GraphEdgeProvenance, string> = {
  extracted: '原文明确',
  derived: '结构推导',
  inferred: '模型推断',
};

export const graphRelationLabel = (kind: GraphRelationKind): string => relationLabels[kind];
export const graphProvenanceLabel = (provenance: GraphEdgeProvenance): string => provenanceLabels[provenance];

const normalized = (value: string) => value.normalize('NFKC').toLocaleLowerCase().trim();

function noteKind(note: NoteItem): 'knowledge' | 'project' {
  return note.noteType === 'project' ? 'project' : 'knowledge';
}

function projectTitlesFor(note: NoteItem, notes: NoteItem[]): string[] {
  if (note.noteType === 'project') return getProjectSubtree(note.id, notes).slice(0, 4).map((project) => project.title);
  return getKnowledgeProjectContexts(note.id, notes).map((project) => project.title);
}

function degreeFor(note: NoteItem, notes: NoteItem[]): number {
  return note.noteType === 'project'
    ? getDirectProjectKnowledge(note.id, notes).length
    : getExplicitKnowledgeNeighbors(note.id, notes).length;
}

export function searchKnowledgeGraph(notes: NoteItem[], query: string, limit = 8): GraphQueryHit[] {
  const needle = normalized(query);
  if (!needle) return [];
  const hits = notes.flatMap((note) => {
    if (note.noteType !== 'knowledge' && note.noteType !== 'project') return [];
    const title = normalized(note.title || '');
    const aliases = (note.aliases || []).map(normalized);
    const tags = (note.tags || []).map(normalized);
    const body = normalized(note.content || '');
    let score = 0;
    let reason = '';
    if (title === needle) { score = 100; reason = '标题完全匹配'; }
    else if (title.startsWith(needle)) { score = 90; reason = '标题前缀匹配'; }
    else if (title.includes(needle)) { score = 80; reason = '标题包含关键词'; }
    else if (aliases.some((alias) => alias === needle)) { score = 75; reason = '别名匹配'; }
    else if (aliases.some((alias) => alias.includes(needle))) { score = 65; reason = '别名包含关键词'; }
    else if (tags.some((tag) => tag.includes(needle))) { score = 55; reason = '标签匹配'; }
    else if (body.includes(needle)) { score = 40; reason = '正文包含关键词'; }
    if (!score) return [];
    return [{
      noteId: note.id,
      title: note.title,
      kind: noteKind(note),
      reason,
      degree: degreeFor(note, notes),
      tags: note.tags.slice(0, 5),
      projectTitles: projectTitlesFor(note, notes).slice(0, 3),
      score,
    }];
  });
  return hits
    .sort((left, right) => right.score - left.score || right.degree - left.degree || left.title.localeCompare(right.title))
    .slice(0, Math.max(1, Math.min(20, limit)))
    .map(({ score: _score, ...hit }) => hit);
}

export function resolveGraphNote(notes: NoteItem[], value: string): NoteItem | undefined {
  const needle = value.trim();
  if (!needle) return undefined;
  const byId = notes.find((note) => note.id === needle);
  if (byId) return byId;
  return resolveNoteByTitleOrAlias(needle, notes);
}

interface AdjacencyStep {
  to: string;
  kind: GraphRelationKind;
  provenance: GraphEdgeProvenance;
  reason: string;
  direction: 'out' | 'in';
}

function buildGraphAdjacency(notes: NoteItem[]): { notesById: Map<string, NoteItem>; adjacency: Map<string, AdjacencyStep[]> } {
  const notesById = new Map(notes.map((note) => [note.id, note]));
  const adjacency = new Map<string, AdjacencyStep[]>();
  const add = (from: string, step: AdjacencyStep) => {
    if (!notesById.has(from) || !notesById.has(step.to)) return;
    const current = adjacency.get(from) || [];
    if (current.some((item) => item.to === step.to && item.kind === step.kind)) return;
    current.push(step);
    adjacency.set(from, current);
  };
  const link = (from: string, to: string, kind: GraphRelationKind, provenance: GraphEdgeProvenance, reason: string) => {
    add(from, { to, kind, provenance, reason, direction: 'out' });
    add(to, { to: from, kind, provenance, reason, direction: 'in' });
  };
  const knowledge = notes.filter((note) => note.noteType === 'knowledge');
  knowledge.forEach((note) => {
    getExplicitKnowledgeNeighbors(note.id, notes).forEach((neighbor) => {
      link(note.id, neighbor.id, 'wiki', 'extracted', '笔记中已有显式双链');
    });
  });
  notes.filter((note) => note.noteType === 'project').forEach((project) => {
    if (project.parentId && notesById.has(project.parentId)) {
      link(project.parentId, project.id, 'hierarchy', 'derived', '根据项目层级生成');
    }
    getDirectProjectKnowledge(project.id, notes).forEach((note) => {
      link(project.id, note.id, 'membership', 'derived', '根据项目直接关联生成');
    });
  });
  return { notesById, adjacency };
}

function nodeSummary(note: NoteItem): GraphPathNode {
  return { id: note.id, title: note.title, kind: noteKind(note) };
}

export function findKnowledgeGraphPath(notes: NoteItem[], from: string, to: string, requestedDepth = 4): GraphPathResult {
  const maxDepth = Math.max(1, Math.min(6, Number.isFinite(requestedDepth) ? Math.round(requestedDepth) : 4));
  const start = resolveGraphNote(notes, from);
  const end = resolveGraphNote(notes, to);
  if (!start || !end) {
    return { found: false, from: start ? nodeSummary(start) : undefined, to: end ? nodeSummary(end) : undefined, nodes: [], edges: [], maxDepth };
  }
  const { notesById, adjacency } = buildGraphAdjacency(notes);
  const queue = [start.id];
  const depth = new Map([[start.id, 0]]);
  const previous = new Map<string, { from: string; step: AdjacencyStep }>();
  let found = false;
  while (queue.length > 0 && !found) {
    const current = queue.shift()!;
    const currentDepth = depth.get(current) || 0;
    if (currentDepth >= maxDepth) continue;
    for (const step of adjacency.get(current) || []) {
      if (depth.has(step.to)) continue;
      depth.set(step.to, currentDepth + 1);
      previous.set(step.to, { from: current, step });
      if (step.to === end.id) { found = true; break; }
      queue.push(step.to);
    }
  }
  if (!found) {
    return { found: false, from: nodeSummary(start), to: nodeSummary(end), nodes: [], edges: [], maxDepth };
  }
  const nodeIds: string[] = [];
  const edgeSteps: AdjacencyStep[] = [];
  let cursor = end.id;
  nodeIds.unshift(cursor);
  while (cursor !== start.id) {
    const prior = previous.get(cursor);
    if (!prior) break;
    edgeSteps.unshift(prior.step);
    nodeIds.unshift(prior.from);
    cursor = prior.from;
  }
  return {
    found: true,
    from: nodeSummary(start),
    to: nodeSummary(end),
    nodes: nodeIds.map((id) => nodeSummary(notesById.get(id)!)),
    edges: edgeSteps.map((step, index) => ({
      source: nodeIds[index],
      target: nodeIds[index + 1],
      kind: step.kind,
      relation: relationLabels[step.kind],
      provenance: step.provenance,
      reason: step.reason,
    })),
    maxDepth,
  };
}

export function explainKnowledgeGraphNode(notes: NoteItem[], value: string): GraphNodeExplanation | undefined {
  const note = resolveGraphNote(notes, value);
  if (!note) return undefined;
  const { adjacency } = buildGraphAdjacency(notes);
  const neighbors = (adjacency.get(note.id) || [])
    .map((step) => {
      const target = notes.find((item) => item.id === step.to);
      if (!target) return undefined;
      return {
        noteId: target.id,
        title: target.title,
        kind: noteKind(target),
        relation: relationLabels[step.kind],
        direction: step.direction,
        provenance: step.provenance,
        reason: step.reason,
      };
    })
    .filter((item): item is GraphNeighbor => Boolean(item))
    .sort((left, right) => Number(right.provenance === 'extracted') - Number(left.provenance === 'extracted') || left.title.localeCompare(right.title));
  const projects = note.noteType === 'project' ? getProjectSubtree(note.id, notes) : getKnowledgeProjectContexts(note.id, notes);
  const children = note.noteType === 'project' ? getChildProjects(note.id, notes) : [];
  return {
    noteId: note.id,
    title: note.title,
    kind: noteKind(note),
    tags: note.tags.slice(0, 8),
    summary: note.content.replace(/[#*_>`\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260),
    degree: neighbors.length,
    masteryBand: note.noteType === 'knowledge' ? getNoteMasteryBand(note) : undefined,
    neighbors: neighbors.slice(0, 12),
    projectTitles: projects.slice(0, 6).map((project) => project.title),
    childTitles: children.slice(0, 8).map((project) => project.title),
  };
}

export function getGraphNeighbors(notes: NoteItem[], value: string, limit = 8): GraphNeighbor[] {
  return explainKnowledgeGraphNode(notes, value)?.neighbors.slice(0, Math.max(1, Math.min(20, limit))) || [];
}

export function getGraphInsights(notes: NoteItem[], limit = 5): GraphInsights {
  const knowledge = notes.filter((note) => note.noteType === 'knowledge');
  const projects = notes.filter((note) => note.noteType === 'project');
  const hubs = knowledge
    .map((note) => ({ noteId: note.id, title: note.title, degree: getExplicitKnowledgeNeighbors(note.id, notes).length, masteryBand: getNoteMasteryBand(note) }))
    .filter((item) => item.degree > 0)
    .sort((left, right) => right.degree - left.degree || left.title.localeCompare(right.title))
    .slice(0, Math.max(1, Math.min(20, limit)));
  const communities = buildKnowledgeCommunities(knowledge, projects, notes)
    .slice(0, Math.max(1, Math.min(20, limit)))
    .map((community) => ({ id: community.id, title: community.title, count: community.notes.length, explicitEdgeCount: community.explicitEdgeCount, isLoose: community.isLoose }));
  const bridges = knowledge
    .map((note) => ({ noteId: note.id, title: note.title, projectCount: getKnowledgeProjectContexts(note.id, notes).length }))
    .filter((item) => item.projectCount > 1)
    .sort((left, right) => right.projectCount - left.projectCount || left.title.localeCompare(right.title))
    .slice(0, Math.max(1, Math.min(20, limit)));
  return { stats: getKnowledgeGraphStats(notes), hubs, communities, bridges };
}

export function summarizeGraphRoots(notes: NoteItem[], limit = 6): Array<{ id: string; title: string; knowledgeCount: number }> {
  return getRootProjects(notes)
    .slice(0, Math.max(1, Math.min(20, limit)))
    .map((project) => ({ id: project.id, title: shortGraphTitle(project.title, 'project'), knowledgeCount: getProjectMetrics(project.id, notes).knowledgeCount }));
}
