import { categories, type SkillGroups } from './data'

export function Skills({ data }: { data: SkillGroups }) {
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
