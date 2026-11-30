import { CATEGORY_STYLES, DEFAULT_CATEGORY_STYLE } from '../constants/categories';

function CategoryBadge({ category }) {
  const { Icon, color, background } =
    CATEGORY_STYLES[category] ?? DEFAULT_CATEGORY_STYLE;

  return (
    <span
      className="category-badge"
      style={{
        '--badge-background': background,
        '--badge-text': color,
      }}
    >
      <Icon size={13} color={color} aria-hidden="true" />
      <span>{category}</span>
    </span>
  );
}

export default CategoryBadge;