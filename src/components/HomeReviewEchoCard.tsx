import type { FC } from 'react';
import { ArrowRight, ListChecks } from 'lucide-react';
import type { HomeViewModel } from '../services/homepage/homepageViewModel';

/** Pure homepage reminder: the caller supplies the already computed read model. */
export const HomeReviewEchoCard: FC<{ vm: HomeViewModel; onOpenReview: () => void }> = ({ vm, onOpenReview }) => {
  const echoes = vm.reviewEchoes;
  const preview = echoes.slice(0, 3);
  return (
    <section className="home-review" aria-labelledby="home-review-title">
      <div className="home-card-head">
        <h2 id="home-review-title"><ListChecks aria-hidden="true" />待复习</h2>
        {echoes.length > 0
          ? <span className="home-badge">{echoes.length}</span>
          : <span className="home-review-ok">已清空</span>}
      </div>
      <p className="home-review-title">
        {echoes.length > 0 ? `${echoes.length} 个知识点将在今天等待回响` : '今天没有待复习的知识点'}
      </p>
      {preview.length > 0 ? (
        <div className="home-chips" aria-label="待复习知识点预览">
          {preview.map((item) => <span key={item.noteId}>{item.title}</span>)}
          {echoes.length > preview.length && <span>还有 {echoes.length - preview.length} 个</span>}
        </div>
      ) : (
        <p className="home-review-sub">让知识在时间里，慢慢长成自己的样子。</p>
      )}
      <button type="button" className="home-link" onClick={onOpenReview}>
        {echoes.length > 0 ? '开始复习' : '进入复习'}<ArrowRight aria-hidden="true" />
      </button>
    </section>
  );
};
