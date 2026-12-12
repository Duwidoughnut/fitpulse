import LoadingButton from '../LoadingButton'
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

export function DatePickerField({ label, name, defaultValue = '' }) {
  const id = useId()
  const pickerRef = useRef(null)
  const [text, setText] = useState(() => isoToMdy(defaultValue))
  const iso = mdyToIso(text)

  function openPicker() {
    const picker = pickerRef.current
    if (!picker || picker.matches(':disabled')) return
    picker.focus()
    try {
      if (picker.showPicker) picker.showPicker()
      else picker.click()
    } catch {
      // The editable native field remains available when showPicker is restricted.
      picker.focus()
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`date-picker-field${iso ? ' has-value' : ''}`}>
        <input
          id={id}
          ref={pickerRef}
          className="clay-in"
          type="date"
          name={name}
          value={iso}
          onChange={(event) => setText(isoToMdy(event.target.value))}
        />
        <button className="date-picker-trigger ib" type="button" aria-label={`Select date: ${label}`}
          aria-describedby={`${id}-tooltip`} onClick={openPicker}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
        </button>
        <span id={`${id}-tooltip`} role="tooltip" className="date-picker-tooltip">Select date</span>
      </div>
    </div>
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
              <LoadingButton className="btn" type="submit" loading={pending}>
                Save maintenance
              </LoadingButton>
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
                <LoadingButton className="btn" type="submit" loading={pending}>{editing ? 'Save changes' : 'Add'}</LoadingButton>
              </div>
            </form>
          </Modal>
        )
      })()}
    </>
  )
}
