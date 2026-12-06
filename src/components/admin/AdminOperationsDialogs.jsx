import { useId, useRef, useState } from 'react'
import EquipmentCategorySelect from '../EquipmentCategorySelect'
import { Modal } from './AdminDialogParts'

const EQUIPMENT_NAMES = [
  'Treadmill', 'Stationary Bike', 'Elliptical', 'Rowing Machine', 'Stair Climber',
  'Bench Press', 'Squat Rack', 'Power Rack', 'Smith Machine', 'Cable Machine',
  'Leg Press', 'Lat Pulldown', 'Chest Press Machine', 'Leg Curl Machine', 'Leg Extension Machine',
  'Dumbbells', 'Barbell', 'Kettlebells', 'Weight Plates', 'Pull-up Bar',
  'Adjustable Bench', 'Flat Bench', 'Ab Roller', 'Medicine Ball', 'Resistance Bands'
]

function isoToMdy(value) {
  if (!value) return ''
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (match) return `${match[2]}/${match[3]}/${match[1]}`
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  const mm = String(parsed.getMonth() + 1).padStart(2, '0')
  const dd = String(parsed.getDate()).padStart(2, '0')
  return `${mm}/${dd}/${parsed.getFullYear()}`
}

function mdyToIso(value) {
  const match = String(value || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return ''
  const [, mm, dd, yyyy] = match
  const iso = `${yyyy}-${mm}-${dd}`
  const parsed = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return ''
  if (parsed.getFullYear() !== Number(yyyy) || parsed.getMonth() + 1 !== Number(mm) || parsed.getDate() !== Number(dd)) return ''
  return iso
}

function DatePickerField({ label, name, defaultValue = '' }) {
  const id = useId()
  const pickerRef = useRef(null)
  const [text, setText] = useState(() => isoToMdy(defaultValue))
  const iso = mdyToIso(text)

  return (
    <label className="field" htmlFor={id}>
      {label}
      <div className="date-picker-field">
        <input
          id={id}
          className="clay-in"
          type="text"
          inputMode="numeric"
          placeholder="mm/dd/yyyy"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          pattern="\d{2}/\d{2}/\d{4}"
          title="Use mm/dd/yyyy"
        />
        <input
          ref={pickerRef}
          className="date-picker-native"
          type="date"
          aria-label={`Choose ${label.toLowerCase()}`}
          value={iso}
          onChange={(event) => setText(isoToMdy(event.target.value))}
        />
        <span className="date-picker-trigger ib" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
        </span>
      </div>
      <input type="hidden" name={name} value={iso} />
    </label>
  )
}

export default function AdminOperationsDialogs({ modal, setModal, pending, error, act }) {
  return (
    <>
      {modal?.kind === 'maintenance' && (
        <Modal
          key={modal.item?.id || 'maintenance'}
          busy={pending}
          error={error}
          title="Log maintenance or repair"
          onClose={() => setModal(null)}
        >
          <form
            className="mf"
            onSubmit={(event) => {
              event.preventDefault()
              const values = Object.fromEntries(new FormData(event.currentTarget))
              act(
                `/admin/equipment/${modal.item.id}`,
                { method: 'PATCH', body: JSON.stringify(values) },
                'Maintenance recorded.'
              )
            }}
          >
            <p className="form-help">{modal.item.name}</p>
            <label className="field">
              Work completed
              <textarea
                className="clay-in"
                name="maintenanceNote"
                rows="4"
                maxLength="500"
                placeholder="Describe the inspection, maintenance, or repair."
                required
              />
            </label>
            <label className="field">
              Condition after work
              <select className="clay-in" name="condition" defaultValue={modal.item.condition}>
                <option>Good</option>
                <option>Needs Maintenance</option>
                <option>Out of Service</option>
              </select>
            </label>
            <div className="ma">
              <button className="btn" type="submit">
                Save maintenance
              </button>
            </div>
          </form>
        </Modal>
      )}
      {modal?.kind === 'equipment' && (() => {
        const item = modal.item || null
        const editing = Boolean(item?.id)
        const lockedCategory = editing && item.category
        return (
          <Modal key={item?.id || 'new-equipment'} busy={pending} error={error} title={editing ? 'Edit Equipment' : 'Add Equipment'} onClose={() => setModal(null)}>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const values = Object.fromEntries(new FormData(event.currentTarget))
                act(
                  editing ? `/admin/equipment/${item.id}` : '/admin/equipment',
                  { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(values) },
                  editing ? 'Equipment updated.' : 'Equipment added.'
                )
              }}
              className="mf"
            >
              <label className="field">
                Equipment name
                <input
                  className="clay-in"
                  name="name"
                  required
                  defaultValue={item?.name || ''}
                  list="fitpulse-equipment-names"
                  placeholder="Select or type equipment name"
                  autoComplete="off"
                />
                <datalist id="fitpulse-equipment-names">
                  {EQUIPMENT_NAMES.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className="field">
                Category
                <EquipmentCategorySelect defaultValue={item?.category || ''} locked={lockedCategory} />
              </label>
              <DatePickerField label="Purchase date" name="purchaseDate" defaultValue={item?.purchaseDate || item?.purchase_date || ''} />
              <DatePickerField label="Last maintenance date" name="lastMaintenanceDate" defaultValue={item?.lastMaintenanceDate || item?.last_maintenance_date || item?.lastMaintenance || ''} />
              <div className="ma">
                <button className="btn" type="submit">{editing ? 'Save changes' : 'Add'}</button>
              </div>
            </form>
          </Modal>
        )
      })()}
    </>
  )
}
