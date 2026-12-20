/**
 * The subset of expo-sqlite's SQLiteDatabase async API the app uses.
 * Declared here so repository code can be unit-tested against another driver.
 */
export type SQLParam = string | number | null;

export interface SQLiteLike {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: SQLParam[]): Promise<{ changes: number }>;
  getAllAsync<T>(source: string, params: SQLParam[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params: SQLParam[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
