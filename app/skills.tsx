import { categories, grouped } from '../shared/skills'

export function Skills({ raw }: { raw: string | null }) {
  const data = grouped(raw)
  return (
    <span className="skill-list">
      {categories.map((k) =>
        k === 'Other' && !data.Other.length ? null : (
          <span className="skill-line" key={k}>
            <b>{k}</b>
            <span aria-hidden>–</span>
            <span>{data[k].join(', ') || <span className="absent">—</span>}</span>
          </span>
        ),
      )}
    </span>
  )
}
