import type { ReactNode } from "react";

export interface RecordColumn<T> {
  heading: string;
  cell: (row: T) => ReactNode;
}

/** The inherited data-table styles stack labelled cells on mobile. */
export function RecordTable<T extends { readonly id: string }>({
  rows,
  columns,
  caption,
}: {
  rows: readonly T[];
  columns: readonly RecordColumn<T>[];
  caption: string;
}) {
  return (
    <div className="console-record-table">
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.heading} scope="col">
                {col.heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((col) => (
                <td key={col.heading} data-label={col.heading}>
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
