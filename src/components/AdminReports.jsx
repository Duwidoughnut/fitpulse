import { toast } from '../utils/toast'
import LoadingButton from './LoadingButton'
import { useContext, useMemo, useRef, useState } from 'react'
import { DashboardDataContext } from './DashboardDataContext'
import DataTable from './DataTable'
import Dialog from './Dialog'
import ProfileAvatar from './ProfileAvatar'
import { Icon } from './DashboardShell'
import { useAuth } from '../auth/AuthContext'
import { apiRequest } from '../utils/api'
import { REPORT_TYPES, buildReport } from '../utils/reports'
import { downloadCsvRows } from '../utils/paymentExport'
import RecordDeleteDialog, { RecordDeleteButton } from './RecordDeleteControls'
import {
  getMembershipPaymentMaximum,
  MIN_MEMBERSHIP_PAYMENT_AMOUNT
} from '../../shared/membershipPaymentLimits.js'

const REPORT_ICONS = {
  active: 'users',
  expired: 'pause',
  attendance: 'qr',
  payments: 'wallet',
  renewals: 'renew',
  maintenance: 'repair'
}

const paymentMoney = (value) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)

function localDateTime(value = new Date()) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function RecordForm({ kind, record, data, busy, onSubmit, onClose }) {
  const maintenance = kind === 'maintenance'
  const payment = kind === 'payments'
  const [selectedMemberId, setSelectedMemberId] = useState(record?.memberId || '')
  const selectedPaymentMemberId = record?.memberId || selectedMemberId
  const selectedPaymentMember = data.members.find((member) => member.id === selectedPaymentMemberId)
  const paymentMaximum = payment
    ? getMembershipPaymentMaximum(selectedPaymentMember, data.membershipPlans, record?.plan)
    : null
  return (
    <form className="mf" onSubmit={onSubmit}>
      <fieldset className="report-form-fields" disabled={busy}>
        {maintenance ? (
          <>
            <label className="field">
              Equipment
              <select
                className="clay-in"
                name="equipmentId"
                defaultValue={record?.equipmentId || ''}
                required
                data-autofocus
              >
                <option value="" disabled>
                  Choose equipment
                </option>
                {data.equipment.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Maintenance note
              <textarea
                className="clay-in"
                name="note"
                defaultValue={record?.note || ''}
                required
                maxLength={500}
                rows={4}
                placeholder="What was inspected, repaired, or replaced?"
              />
            </label>
          </>
        ) : (
          <>
            <label className="field">
              Member
              <select
                className="clay-in"
                name="memberId"
                value={selectedPaymentMemberId}
                onChange={(event) => setSelectedMemberId(event.target.value)}
                disabled={Boolean(record)}
                required
                data-autofocus
              >
                <option value="" disabled>
                  Choose a member
                </option>
                {data.members
                  .filter((member) => ['user', 'member'].includes(member.role))
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name} · {member.memberCode || member.id}
                    </option>
                  ))}
              </select>
            </label>
            {payment && (
              <div className="report-form-row">
                <label className="field">
                  Amount (PHP)
                  <input
                    className="clay-in"
                    type="number"
                    name="amount"
                    min={MIN_MEMBERSHIP_PAYMENT_AMOUNT}
                    max={paymentMaximum ?? undefined}
                    step="0.01"
                    required
                    defaultValue={record?.amount || ''}
                    placeholder="0.00"
                    disabled={!paymentMaximum}
                  />
                  <small className="form-help">
                    {paymentMaximum
                      ? `${selectedPaymentMember.plan} payment range: ${paymentMoney(MIN_MEMBERSHIP_PAYMENT_AMOUNT)} to ${paymentMoney(paymentMaximum)}.`
                      : 'A valid membership price is unavailable for this member.'}
                  </small>
                </label>
                <label className="field">
                  Payment method
                  <select className="clay-in" name="method" defaultValue={record?.method || 'Cash'}>
                    <option>Cash</option>
                    <option>GCash</option>
                  </select>
                </label>
              </div>
            )}
          </>
        )}
        <label className="field">
          Date and time (your local time)
          <input
            className="clay-in"
            type="datetime-local"
            name="date"
            required
            min="2000-01-01T00:00"
            max={localDateTime()}
            defaultValue={localDateTime(record?.date)}
          />
        </label>
        <p className="form-help">
          {payment
            ? 'This records money already received. It does not charge a member or extend their membership.'
            : maintenance
              ? 'This updates the maintenance history. Equipment condition is managed on the Equipment page.'
              : 'You are correcting an existing check-in. Scanner details stay attached to the record.'}
        </p>
        <div className="ma">
          <button className="btn ghost cancel-button" type="button" onClick={onClose}>
            Cancel
          </button>
          <LoadingButton className="btn" type="submit" loading={busy} disabled={payment && !paymentMaximum}>
            {record ? 'Save changes' : 'Create record'}
          </LoadingButton>
        </div>
      </fieldset>
    </form>
  )
}

function RenewMembershipForm({ members, onRenew }) {
  const [memberId, setMemberId] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submit = (event) => {
    event.preventDefault()
    if (submitting) return
    const id = memberId.trim()
    const member = members.find((item) => item.id === id)
    if (!member) {
      setFieldError('Select a member to continue.')
      return
    }
    setFieldError('')
    setSubmitting(true)
    onRenew(member)
  }
  return (
    <form className="mf" onSubmit={submit} noValidate>
      <label className="field">
        Member
        <select
          className="clay-in"
          name="memberId"
          required
          value={memberId}
          onChange={(event) => {
            setMemberId(event.target.value)
            if (fieldError) setFieldError('')
          }}
          aria-invalid={fieldError ? 'true' : undefined}
        >
          <option value="" disabled>
            Choose a member
          </option>
          {members
            .filter((member) => ['user', 'member'].includes(member.role))
            .map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
        </select>
      </label>
      {fieldError && <p className="form-error" role="alert">{fieldError}</p>}
      <div className="ma">
        <LoadingButton className="btn" type="submit" disabled={!memberId.trim() || submitting} loading={submitting}>
          Continue to renewal
        </LoadingButton>
      </div>
    </form>
  )
}

export default function AdminReports({ data, onChanged, onMemberAction }) {
  const { ready } = useContext(DashboardDataContext)
  const { token, role } = useAuth()
  const [kind, setKind] = useState('active')
  const [dialog, setDialog] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const actionLock = useRef(false)
  const reports = useMemo(
    () => Object.fromEntries(REPORT_TYPES.map(([value]) => [value, buildReport(value, data)])),
    [data]
  )
  const report = reports[kind]
  const title = REPORT_TYPES.find(([value]) => value === kind)[1]
  const membership = ['active', 'expired'].includes(kind)
  const collection = kind === 'renewals' ? 'payments' : kind
  const total = ['payments', 'renewals'].includes(kind)
    ? report.records.reduce((sum, row) => sum + Number(row.amount || 0), 0)
    : null
  const open = (mode, record, index) => {
    setError('')
    setDialog({ mode, record, index })
  }
  const save = async (event) => {
    event.preventDefault()
    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setError('')
    const notificationId = toast.loading('Saving record…')
    try {
      const input = Object.fromEntries(new FormData(event.currentTarget))
      input.date = new Date(input.date).toISOString()
      await apiRequest(
        `/admin/reports/${collection}${dialog.record ? `/${dialog.record.id}` : ''}`,
        {
          token,
          method: dialog.record ? 'PATCH' : 'POST',
          body: JSON.stringify(input)
        }
      )
      setDialog(null)
      const refreshed = await onChanged()
      toast.success(
        `Record saved. ${
          refreshed === false
            ? 'The refresh failed. Use Retry above to reload the latest records.'
            : 'Reports and dashboard totals have been refreshed.'
        }`, notificationId
      )
    } catch (cause) {
      toast.error(cause.message || 'Unable to save this record. Please try again.', notificationId)
      setError(cause.message || 'Unable to save this record. Please try again.')
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }
  return (
    <article className="card clay reports-card">
      <div className="report-heading">
        <div className="report-tabs" role="group" aria-label="Report type">
          {REPORT_TYPES.map(([value, label]) => (
            <button
              type="button"
              key={value}
              title={label}
              aria-pressed={kind === value}
              onClick={() => {
                setKind(value)
              }}
            >
              <Icon name={REPORT_ICONS[value]} size={17} />
              {
                {
                  active: 'Active',
                  expired: 'Expired',
                  attendance: 'Attendance',
                  payments: 'Payment',
                  renewals: 'Renewal',
                  maintenance: 'Maintenance'
                }[value]
              }
              <span>{ready ? reports[value].rows.length : '—'}</span>
            </button>
          ))}
        </div>
        <div className="report-heading-actions">
          <button
            className="btn ghost"
            type="button"
            disabled={!ready || !report.rows.length}
            onClick={() => downloadCsvRows(`fitpulse-${kind}`, report.headings, report.rows)}
          >
            <Icon name="download" size={18} />
            Export CSV
          </button>
          {!membership && kind !== 'attendance' && (
            <button
              className="btn"
              type="button"
              disabled={busy || !ready}
              onClick={() => (kind === 'renewals' ? open('renew') : open('edit'))}
            >
              <Icon name={kind === 'renewals' ? 'renew' : 'plus'} size={18} />
              {kind === 'renewals' ? 'Renew membership' : 'Add record'}
            </button>
          )}
          {!membership && role === 'admin' && (
            <RecordDeleteButton
              all
              label={`Clear all ${title.toLowerCase()} records`}
              disabled={busy || !report.records.length}
              onClick={() =>
                setDeletion({ all: true, category: kind, count: report.records.length })
              }
            />
          )}
        </div>
      </div>
      <DataTable key={kind} headings={[...report.headings, 'Actions']} caption={title}>
        {report.rows.map((row, index) => (
          <tr key={report.records[index].id}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex} className={/date|check-in/i.test(report.headings[cellIndex]) ? 'table-date' : undefined}
                data-sort-value={report.headings[cellIndex].startsWith('Check-in') ? report.records[index].date : undefined}>
                {cellIndex === 0 && collection !== 'maintenance' ? (
                  <div className="member-table-person">
                    <ProfileAvatar user={{ name: cell }} />
                    <span>{cell}</span>
                  </div>
                ) : (
                  cell
                )}
              </td>
            ))}
            <td className="acts">
              <button
                className="report-icon-button"
                type="button"
                title="View record"
                aria-label={`View ${row[0]} record`}
                onClick={() => open('view', report.records[index], index)}
              >
                <Icon name="eye" size={18} />
              </button>
              <button
                className="report-icon-button"
                type="button"
                title="Edit record"
                aria-label={`Edit ${row[0]} record`}
                onClick={() =>
                  membership
                    ? onMemberAction('edit', report.records[index])
                    : open('edit', report.records[index])
                }
              >
                <Icon name="edit" size={18} />
              </button>
              {!membership && role === 'admin' && (
                <RecordDeleteButton
                  label={`Delete ${row[0]} record`}
                  disabled={busy}
                  onClick={() =>
                    setDeletion({ category: kind, id: report.records[index].id, label: row[0] })
                  }
                />
              )}
              {membership && (
                <button
                  className="btn report-icon-button"
                  type="button"
                  title="Renew membership"
                  aria-label={`Renew membership for ${row[0]}`}
                  onClick={() => onMemberAction('renew', report.records[index])}
                >
                  <Icon name="renew" size={19} />
                </button>
              )}
            </td>
          </tr>
        ))}
      </DataTable>
      <div className="report-total">
        <strong>
          {!ready ? '—' : total === null
            ? `${report.rows.length} ${title.toLowerCase()}`
            : `Total: ${new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(total)}`}
        </strong>
        {!membership && <small>Changes update the source records, including dashboard totals.</small>}
      </div>
      {deletion && (
        <RecordDeleteDialog
          target={deletion}
          onClose={() => setDeletion(null)}
          onChanged={onChanged}
        />
      )}
      {dialog && (
        <Dialog
          title={
            dialog.mode === 'view'
              ? title
              : dialog.mode === 'renew'
                ? 'Renew a membership'
                : dialog.record
                  ? 'Edit record'
                  : 'Add a record'
          }
          busy={busy}
          onClose={() => setDialog(null)}
        >
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {dialog.mode === 'view' ? (
            <>
              <dl className="report-record-details">
                {report.headings.map((heading, index) => (
                  <div key={heading}>
                    <dt>{heading}</dt>
                    <dd>{report.rows[dialog.index]?.[index]}</dd>
                  </div>
                ))}
              </dl>
              <div className="ma">
                <button className="btn" type="button" onClick={() => setDialog(null)}>
                  Close
                </button>
              </div>
            </>
          ) : dialog.mode === 'renew' ? (
            <RenewMembershipForm
              members={data.members}
              onRenew={(member) => {
                setDialog(null)
                onMemberAction('renew', member)
              }}
            />
          ) : (
            <RecordForm
              kind={collection}
              record={dialog.record}
              data={data}
              busy={busy}
              onSubmit={save}
              onClose={() => setDialog(null)}
            />
          )}
        </Dialog>
      )}
    </article>
  )
}
