import type { Category } from '../shared/types.ts'
import { CATEGORY_TITLES, jumpTo } from './util.ts'

export const sectionId = (category: Category) => `carte-${category}`

/** Shortcuts to the parts of a long menu. Shown on phones, where it takes several screens. */
export function SectionNav({ categories }: { categories: Category[] }) {
  return (
    <nav className="jump" aria-label="Parties de la carte">
      <ul>
        {categories.map((category) => (
          <li key={category}>
            <a href={`#${sectionId(category)}`} onClick={jumpTo(sectionId(category))}>
              {category === 'burgers' ? 'Burgers' : CATEGORY_TITLES[category]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
