// Синтетические данные. Варианты специально меняют NULL, дубликаты и пустые связи.
export const DATASET_ID = 'workforce';
export const DATASET_VERSION = 1;
export const SEEDS = [0, 1, 2] as const;
export function seedSql(variant = 0): string {
  const bonus = variant * 37;
  return `PRAGMA foreign_keys=ON;
CREATE TABLE departments (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT NOT NULL, department_id INTEGER REFERENCES departments(id), salary REAL, active INTEGER NOT NULL CHECK(active IN (0,1)));
CREATE TABLE shifts (id INTEGER PRIMARY KEY, employee_id INTEGER REFERENCES employees(id), started_at TEXT NOT NULL, ended_at TEXT NOT NULL, tasks INTEGER NOT NULL);
INSERT INTO departments VALUES (1,'Support'),(2,'Analytics'),(3,'Warehouse'),(4,'Empty department');
INSERT INTO employees VALUES
(1,'Anna',1,${60000+bonus},1),(2,'Boris',1,${45000+bonus},1),
(3,'Vera',2,${90000+bonus},1),(4,'Denis',2,NULL,0),
(5,'Elena',NULL,${45000+bonus},1),(6,'Fedor',3,${30000+bonus},0);
INSERT INTO shifts VALUES
(1,1,'2026-01-12 08:00:00','2026-01-12 16:00:00',40),
(2,1,'2026-01-13 22:00:00','2026-01-14 06:00:00',32),
(3,2,'2026-01-12 09:00:00','2026-01-12 15:00:00',24),
(4,3,'2026-01-12 10:00:00','2026-01-12 10:00:00',0),
(5,6,'2026-01-12 08:00:00','2026-01-12 12:00:00',12);
${variant > 0 ? `INSERT INTO employees VALUES (7,'Gleb',1,${45000+bonus},1),(8,'Inna',NULL,NULL,1); INSERT INTO shifts VALUES (6,7,'2026-01-14 23:00:00','2026-01-15 03:30:00',18);` : ''}
${variant === 2 ? "INSERT INTO employees VALUES (9,'Yana',4,120000,0); INSERT INTO shifts VALUES (7,1,'2026-01-15 08:00:00','2026-01-15 10:00:00',8);" : ''}`;
}
