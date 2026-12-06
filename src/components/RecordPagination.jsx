import { useContext, useState } from 'react'
import { DashboardDataContext } from './DashboardDataContext'

const PAGE_SIZE = 10

export function useRecordPage(records, filterKey) {
  const [selection, setSelection] = useState({ page: 1, filterKey, direction: null })
  const pageCount = Math.max(1, Math.ceil(records.length / PAGE_SIZE))
  const page = selection.filterKey === filterKey ? Math.min(selection.page, pageCount) : 1
  const start = (page - 1) * PAGE_SIZE

  // Keep the corrected page when a filter or refreshed list changes.
  if (page !== selection.page || filterKey !== selection.filterKey) {
    setSelection({ page, filterKey, direction: null })
  }

  return {
    page,
    pageCount,
    items: records.slice(start, start + PAGE_SIZE),
    first: records.length ? start + 1 : 0,
    last: Math.min(start + PAGE_SIZE, records.length),
    total: records.length,
    animate: Boolean(selection.direction),
    direction: selection.direction,
    select: (next) => {
      if (next >= 1 && next <= pageCount && next !== page) {
        setSelection({ page: next, filterKey, direction: next > page ? 'next' : 'previous' })
      }
    }
  }
}

export default function RecordPagination({ label, pagination }) {
  const { ready } = useContext(DashboardDataContext)
  const { page, pageCount, first, last, total, select } = pagination
  if (!ready && total === 0) return null
  return (
    <div className="record-pagination">
      <span role="status">
        {total ? `${first}–${last} of ${total}` : '0 records'}
        {` · Page ${page} of ${pageCount}`}
      </span>
      <nav aria-label={`${label} pagination`} data-pulsy-avoid>
        <button type="button" disabled={page === 1} aria-disabled={page === 1} onClick={() => select(page - 1)}>Previous</button>
        <button type="button" disabled={page === pageCount} aria-disabled={page === pageCount} onClick={() => select(page + 1)}>Next</button>
      </nav>
    </div>
  )
}
