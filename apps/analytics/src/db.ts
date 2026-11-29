/** The only database access analytics needs: run one parameterised query. */
export interface Queryable {
  query<Row extends Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: Row[] }>;
}
