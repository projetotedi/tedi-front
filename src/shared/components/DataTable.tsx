import type { ReactNode } from "react";

export interface Column<T> {
  /** The title of the column, read in the header; also its key. */
  header: string;
  /** Drawn in the header cell instead of `header` (a "select all" checkbox). `header` stays the key. */
  headerContent?: ReactNode;
  render: (row: T) => ReactNode;
  headerClassName?: string;
  cellClassName?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowClassName?: string;
  /** Descrição da tabela para leitores de tela. */
  caption?: string;
  emptyMessage?: string;
  tableClassName?: string;
}

function joinClasses(...classes: Array<string | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

// As colunas do meio deixam 10px de cada lado (20px entre colunas, como no Figma). Numa tabela sem
// destaque a primeira e a última encostam nas bordas do cartão; na de linhas clicáveis, cujo fundo
// azul vai de uma borda à outra, elas deixam 12px por dentro (cabeçalho junto), para o texto não
// colar na borda do destaque.
const HEADER_CLASS = "px-2.5 pb-3 text-xs font-semibold text-muted";
const CELL_CLASS = "px-2.5 py-2.5 text-base text-foreground";
const EDGE_CLASS = "first:pl-0 last:pr-0";
const CLICKABLE_EDGE_CLASS = "first:pl-3 last:pr-3";

// O destaque da linha clicável é só o fundo, sem barra lateral: no hover do mouse e quando o foco
// do teclado está num link ou botão dela (`:focus-visible`, que um clique não dá). O foco em si é
// desenhado pelo elemento focado.
const CLICKABLE_ROW_CLASS =
  "cursor-pointer transition-colors hover:bg-tedi-info-subtle has-focus-visible:bg-tedi-info-subtle";

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  rowClassName,
  caption,
  emptyMessage,
  tableClassName,
}: DataTableProps<T>) {
  const edgeClass = onRowClick ? CLICKABLE_EDGE_CLASS : EDGE_CLASS;

  return (
    // `relative` makes the scroller the containing block of the `sr-only` texts of the cells and the
    // caption (they are positioned absolutely): without it a table that scrolls sideways on a narrow
    // screen would carry them past the edge and widen the whole page.
    <div className="relative overflow-x-auto">
      <table className={joinClasses("w-full text-left", tableClassName)}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.header}
                scope="col"
                className={joinClasses(HEADER_CLASS, edgeClass, column.headerClassName)}
              >
                {column.headerContent ?? column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && emptyMessage ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-base text-muted">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                className={joinClasses(
                  "border-t border-tedi-divider",
                  onRowClick && CLICKABLE_ROW_CLASS,
                  rowClassName,
                )}
                onClick={
                  onRowClick
                    ? (event) => {
                        const target = event.target;
                        // What a cell renders in a portal (a dialog, a menu) is not inside the row
                        // in the DOM, but React sends its events up the React tree to the row unless
                        // the portal stops them: a click that came from outside the row is not a
                        // click on it.
                        if (!(target instanceof Node) || !event.currentTarget.contains(target)) {
                          return;
                        }
                        if (
                          target instanceof Element &&
                          target.closest("a, button, input, select, textarea, [role='button']")
                        ) {
                          return;
                        }
                        onRowClick(row);
                      }
                    : undefined
                }
              >
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={joinClasses(CELL_CLASS, edgeClass, column.cellClassName)}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
