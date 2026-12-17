export const dinnerTable = "CREATE TABLE IF NOT EXISTS wg_dinners (id TEXT PRIMARY KEY, owner TEXT NOT NULL, evening DATE NOT NULL, data TEXT NOT NULL)";
export const analyticsTable = `CREATE TABLE IF NOT EXISTS wg_beta_daily (
  day date NOT NULL, kind text NOT NULL, task text NOT NULL, outcome text NOT NULL,
  samples bigint NOT NULL, seconds bigint NOT NULL, shown bigint NOT NULL, priced bigint NOT NULL,
  ratings bigint NOT NULL, PRIMARY KEY (day,kind,task,outcome))`;
