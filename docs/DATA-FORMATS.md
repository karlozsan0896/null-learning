# Форматы 0.3

## Учебные задания и объяснения

Assignment в content/types.ts и декларативный массив content/sql/assignments.ts остаются совместимыми с этапом 1: id, version, title, description, language/dialect, topic/difficulty/prerequisites, dataset id/version, kind, starter, validation, hints, solution/explanation/reviewTopics. ID и версии условий не менялись. Краткие theory/example сохранены как метаданные; UI использует расширенные guides.

Guide в content/sql/guides.ts: overview, commands(term/meaning), template, writingOrder, processingOrder, query, result(columns/values), steps, mistakes, recap. Общие exampleTables и exampleSetup задают независимую базу примеров. TypeScript плюс validateContent проверяют структуру. Тесты исполняют каждый пример и эталон/альтернативное решение каждого задания. Метаданные workforce в datasets/catalog.ts содержат русские описания и ключи, а seedSql создаёт настоящую схему и три варианта данных.

## Активное состояние

```ts
interface Draft {
  code: string; hints: number; revealed: boolean; notes: string;
  passed?: boolean; assisted?: boolean;
}
interface Attempt {
  uid: string; id: string; time: string;
  kind: string; message: string; code: string;
}
interface LearningState {
  selectedId: string;
  drafts: Record<string, Draft>;
  history: Attempt[];
}
```

Attempt.id — ID задания, uid — UUID конкретной попытки. time хранится в ISO UTC, отображается локально. История содержит исходный SQL и оригинальное сообщение ошибки/проверки. В интерфейсе показаны последние 100, в состоянии и экспорте сохраняются все. passed сбрасывается при правке кода или неуспешной проверке; assisted фиксирует использование подсказки/ответа на момент успешной проверки. Прогресс — результат тестов, а не обещание полного освоения темы.

## IndexedDB

DB name null-learning, version 3. Версия БД не равна версии приложения или backup.

| Store / ключ | Поля |
|---|---|
| state / key='workspace' | revision:number, value:LearningState |
| meta / id='device' | value:UUID устройства/профиля |
| outbox / id | operationId, deviceId, baseRevision, revision, updatedAt |
| conflicts / id | createdAt, reason, value:LearningState |
| backups / id | createdAt, reason, value:LearningState |
| sync / id='github:repoId:branch' | head, lastSuccess, workspace, config без PAT |

outbox.id: draft:sql-NNN, selected, attempt:UUID или import. Обновления одного черновика заменяют его запись очереди; state/outbox фиксируются одной транзакцией. baseRevision/revision сейчас относятся к snapshot всего workspace. Удалённая передача использует отдельный checkpoint базы и codeHash/Git blob SHA, а не слепую отправку snapshot. Подтверждаются только operationId, вошедшие в принятый пакет.

При изменении с устаревшей revision state не заменяется, а кандидат сохраняется в conflicts. До импорта/выбора версии создаётся backups. Аддитивная миграция v1/v2→v3 делает такой же снимок.

## Backup JSON — реализован

```json
{
  "app": "NULL",
  "schemaVersion": 2,
  "exportedAt": "2026-11-28T20:00:00.000Z",
  "state": {
    "selectedId": "sql-001",
    "drafts": {
      "sql-001": {
        "code": "SELECT id,name FROM employees ORDER BY id;",
        "hints": 0,
        "revealed": false,
        "notes": "",
        "passed": true,
        "assisted": false
      }
    },
    "history": []
  },
  "conflicts": []
}
```

conflicts — SavedCopy[] с id, createdAt, reason и value:LearningState. Ограничение файла 20 МБ, кода 50 КБ UTF-8, заметки 100000 символов, hints 0–4. Проверяются ID заданий, типы, допустимые поля, уникальные ID попыток и версия. Неизвестные поля верхнего уровня и «token» отклоняются. Невалидный импорт не меняет IndexedDB.

Импорт сначала показывает предпросмотр. Текущие отличающиеся черновики остаются активными, импортированный snapshot становится конфликтной копией. История объединяется по uid, разные данные одного uid отменяют импорт. Если локальное состояние пустое, восстанавливается выбранное задание из файла; иначе текущий выбор сохраняется. Старые snapshots не включены в общий JSON, но доступны для отдельного скачивания. Удаления/очистки исходного состояния при импорте нет.

Это личные данные, их нельзя помещать в публичный null-learning. В backup нет токенов и исходных неизменённых баз. Изменённые сохранённые SQLite включаются как base64 с SHA-256; старые backup v1 также принимаются.

## Протокол Worker

Запрос {kind:run|check, code, assignmentId?, database?:Uint8Array}. Ответ {ok:true,value:Execution|Verdict} или {ok:false,error:string}. Execution: tables, schema, elapsed, limited, database?, databaseChanged?. TableResult: columns:string[], values:Cell[][]. Cell: number|string|null|Uint8Array. Один запрос на Worker, без авторизации, storage или сетевого транспорта прогресса.

## VS Code / GitHub

Реализованный формат рабочего пространства v1:

```text
workspace.json
solutions/sql/sql-001.sql
notes/sql-001.md
assignments/sql-001.json
progress/current.json
progress/assignments/sql-001.json
progress/history.json
progress/statistics.json
progress/conflicts/<stable-copy-id>.json
progress/databases/sql-001/<sha256>.json
progress/database-heads.json
databases/sql-001/<sha256>.sqlite
```

workspace.json: app NULL, schemaVersion 1, dialect sqlite, dataset workforce/version 1 и список каталогов. solutions/python зарезервирован в descriptor: Git не хранит пустые каталоги, Python-файлы пока не создаются. Для каждой активной задачи есть читаемый SQL, заметка, снимок Assignment и progress (hints/revealed/passed/assisted, codeHash SHA-256, assignmentVersion/datasetVersion/runnerVersion). Новые SQL-файлы со стороны VS Code должны иметь согласованные metadata/Assignment; уже существующий .sql можно редактировать, его устаревший passed сбросится по codeHash.

progress/history.json содержит все Attempt с UUID и оригинальными ошибками; statistics — производная сводка по темам/попыткам/подсказкам, не самостоятельное доказательство знаний. Конфликты имеют стабильные ID и полные альтернативные Draft. Бинарные SQLite immutable по SHA-256; указатели выбранных версий хранятся отдельно. Неизвестные версии, управляемые файлы или изменённые определения Assignment без версии блокируют запись, чтобы старый клиент не уничтожил новые данные.

LearningState дополнен опциональными databases: Record<assignmentId/sha256, {assignmentId,hash,data:base64,createdAt}> и databaseHeads: Record<assignmentId,key>. При импорте/отправке проверяются размер, заголовок SQLite и SHA-256; база не исполняется автоматически. Store sync: {id: github:repoId:branch, head, lastSuccess, workspace:{state,copies}, config:{owner,repo,branch}}. Meta sync-config хранит только owner/repo/branch; токенов в модели нет.

Схема backup теперь 2; версия 1 читается обратно. IDB версия 3 не равна workspace v1 или backup v2. В будущем CLI должен учитывать эти независимые версии и фактическую версию SQLite, а не просто отправлять произвольный JSON-флаг passed.

null-progress: progress/, solutions/sql/*.sql, solutions/python/, assignments/, databases/, datasets/ для пользовательских импортов, notes/, workspace.json, conflicts/. Метаданные уже содержат codeHash, assignmentVersion, datasetVersion и runnerVersion; фактическую версию внешнего SQLite должен дополнительно записывать будущий CLI. Простой passed из JSON нельзя считать криптографически доверенным доказательством сдачи: это персональный backup, не экзаменационный сертификат. На этапе 3–4 формат результата и повторная проверка runner должны согласоваться между PWA/CLI.


