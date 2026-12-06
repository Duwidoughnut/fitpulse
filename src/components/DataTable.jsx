import { Children, cloneElement, isValidElement, useContext, useId, useMemo, useState } from 'react'
import RecordPagination, { useRecordPage } from './RecordPagination'
import { DashboardDataContext } from './DashboardDataContext'

function textContent(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textContent).join(' ')
  if (isValidElement(node))
    return textContent(node.props.children ?? node.props.status ?? node.props.value)
  return ''
}

export default function DataTable({
  headings,
  children,
  empty,
  caption = 'Records',
  searchable = true,
  searchControl,
  filterKey = ''
}) {
  const searchId = useId()
  const { ready, loading } = useContext(DashboardDataContext)
  const sortFieldId = useId()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState({ index: null, ascending: true })
  const rows = useMemo(() => {
    const result = empty
      ? []
      : Children.toArray(children).filter((row) =>
          textContent(row).toLowerCase().includes(query.trim().toLowerCase())
        )
    if (sort.index !== null)
      result.sort((a, b) => {
        const aCell = Children.toArray(a.props.children)[sort.index]
        const bCell = Children.toArray(b.props.children)[sort.index]
        const aText = aCell?.props?.['data-sort-value'] ?? textContent(aCell)
        const bText = bCell?.props?.['data-sort-value'] ?? textContent(bCell)
        let comparison
        if (/amount/i.test(headings[sort.index]))
          comparison = Number(aText.replace(/[^\d.-]/g, '')) - Number(bText.replace(/[^\d.-]/g, ''))
        else if (
          /date|joined|expires|inspection|check-in/i.test(headings[sort.index]) &&
          Number.isFinite(Date.parse(aText)) &&
          Number.isFinite(Date.parse(bText))
        )
          comparison = Date.parse(aText) - Date.parse(bText)
        else
          comparison = aText.localeCompare(bText, undefined, { numeric: true, sensitivity: 'base' })
        return sort.ascending ? comparison : -comparison
      })
    return result
  }, [children, empty, headings, query, sort])
  const pagination = useRecordPage(rows, JSON.stringify([filterKey, query.trim().toLowerCase(), sort]))
  return (
    <div className="data-table">
      <div className="table-toolbar">
        {searchControl ?? (searchable && (
          <label htmlFor={searchId}>
            <span>Search records <kbd className="search-shortcut" aria-hidden="true">/</kbd></span>
            <input
              id={searchId}
              type="search"
              aria-keyshortcuts="/"
              value={query}
              placeholder="Type to filter..."
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        ))}
        <label className="table-sort table-sort-field" htmlFor={sortFieldId}>
          Sort by
          <select
            id={sortFieldId}
            value={sort.index === null ? 'original' : `${sort.index}:${sort.ascending}`}
            onChange={(event) => {
              const [column, ascending] = event.target.value.split(':')
              setSort({ index: column === 'original' ? null : Number(column), ascending: ascending !== 'false' })
            }}
          >
            <option value="original">Original order</option>
            {headings.map((heading, index) =>
              /^actions?$/i.test(heading) ? null : (
                <optgroup key={heading} label={heading}>
                  <option value={`${index}:true`}>{heading} ↑</option>
                  <option value={`${index}:false`}>{heading} ↓</option>
                </optgroup>
              )
            )}
          </select>
        </label>
      </div>
      <div className="table-wrap">
        <table role="table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr role="row">
              {headings.map((heading, index) => (
                <th
                  className={
                    /amount/i.test(heading)
                      ? 'table-number'
                      : /^actions?$/i.test(heading)
                        ? 'table-actions-heading'
                        : undefined
                  }
                  role="columnheader"
                  scope="col"
                  key={heading}
                  aria-sort={
                    sort.index === index ? (sort.ascending ? 'ascending' : 'descending') : undefined
                  }
                >
                  {/^actions?$/i.test(heading) ? (
                    heading
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSort(sort.index === index && !sort.ascending
                          ? { index: null, ascending: true }
                          : { index, ascending: sort.index !== index })
                      }}
                    >
                      {heading}
                      <span aria-hidden="true">
                        {sort.index === index ? (sort.ascending ? ' ↑' : ' ↓') : ' ↕'}
                      </span>
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody
            key={pagination.page}
            className={pagination.animate ? 'record-page-enter' : undefined}
            data-page-direction={pagination.direction || undefined}
          >
            {rows.length ? (
              pagination.items.map((row) =>
                cloneElement(
                  row,
                  { role: 'row' },
                  Children.toArray(row.props.children).map((cell, index) =>
                    isValidElement(cell)
                      ? cloneElement(
                          cell,
                          {
                            role: 'cell',
                            'data-label': headings[index],
                            className: [
                              cell.props.className,
                              /amount/i.test(headings[index]) ? 'table-number' : ''
                            ]
                              .filter(Boolean)
                              .join(' ')
                          },
                          cell.props.className?.split(' ').includes('acts') ? (
                            <div className="table-cell-actions">{cell.props.children}</div>
                          ) : (
                            cell.props.children
                          )
                        )
                      : cell
                  )
                )
              )
            ) : (
              <tr role="row">
                <td role="cell" colSpan={headings.length} className="table-empty">
                  {!ready
                    ? loading ? <span aria-label="Fetching records">—</span> : 'Records unavailable.'
                    : query ? 'No matching records. Try another search.' : 'No records yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <RecordPagination label={caption} pagination={pagination} />
    </div>
  )
}
