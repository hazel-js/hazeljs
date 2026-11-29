declare module '@nshiab/simple-data-analysis' {
  class SimpleTable {
    loadData(path: string): Promise<void>;
    filter(expression: string): void;
    summarize(options: { columns: string; by: string; stats: 'sum' | 'count' }): void;
    sort(columns: Record<string, 'asc' | 'desc'>): void;
    selectRows(count: number): void;
    selectColumns(columns: string[]): void;
    getData(): Promise<Record<string, unknown>[]>;
    getRowCount(options: { conditions: string }): Promise<number | bigint>;
  }

  export class SimpleDB {
    newTable(name: string): SimpleTable;
  }
}
