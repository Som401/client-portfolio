export const PAGE_SIZE = 25

/** First, last and the pages around the current one; null is a gap. */
function shownPages(page: number, pages: number): (number | null)[] {
  const near = [...new Set([1, page - 1, page, page + 1, pages])].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b)
  return near.flatMap((p, i) => {
    const gap = i ? p - near[i - 1] : 1
    return gap === 1 ? [p] : gap === 2 ? [p - 1, p] : [null, p]
  })
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (page: number) => void }) {
  if (pages < 2) return null
  const format = (n: number) => n.toLocaleString('fr-FR')
  const first = (page - 1) * PAGE_SIZE + 1
  return (
    <nav className="pager" aria-label="Pages">
      <span className="pager-range">{`${format(first)} à ${format(Math.min(total, page * PAGE_SIZE))} sur ${format(total)}`}</span>
      <div className="pager-buttons">
        <button type="button" className="btn soft" disabled={page === 1} onClick={() => onPage(page - 1)}>Précédent</button>
        {shownPages(page, pages).map((p, i) =>
          p === null ? (
            <span key={`gap${i}`} aria-hidden="true">…</span>
          ) : (
            <button key={p} type="button" className="page-number" aria-label={`Page ${p}`} aria-current={p === page ? 'page' : undefined} onClick={() => onPage(p)}>
              {p}
            </button>
          )
        )}
        <button type="button" className="btn soft" disabled={page === pages} onClick={() => onPage(page + 1)}>Suivant</button>
      </div>
    </nav>
  )
}
