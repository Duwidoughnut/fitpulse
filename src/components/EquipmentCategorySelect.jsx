import { EQUIPMENT_CATEGORIES } from '../../shared/equipmentCategories.js'

export default function EquipmentCategorySelect({ value, defaultValue = '', locked = false, disabled, className = '', ...props }) {
  const currentCategory = value ?? defaultValue
  const previousCategory = currentCategory && !EQUIPMENT_CATEGORIES.includes(currentCategory)
  const isLocked = Boolean(locked && currentCategory)

  return (
    <>
      <select
        className={`clay-in${isLocked ? ' is-locked' : ''}${className ? ` ${className}` : ''}`}
        name={isLocked ? undefined : 'category'}
        required={!isLocked}
        disabled={disabled || isLocked}
        aria-readonly={isLocked || undefined}
        {...(value === undefined ? { defaultValue } : { value })}
        {...props}
      >
        <option value="" disabled>
          Choose category
        </option>
        {previousCategory && (
          <option value={currentCategory} disabled={!isLocked}>
            {currentCategory} (current category)
          </option>
        )}
        {EQUIPMENT_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {category}
          </option>
        ))}
      </select>
      {/* Locked category still submits with the form. */}
      {isLocked && <input type="hidden" name="category" value={currentCategory} />}
    </>
  )
}
