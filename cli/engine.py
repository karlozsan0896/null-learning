"""Native SQLite/Python adapters. User Python has normal local OS permissions.
Authorization variables are not passed to this process; the adapter uses no network.
"""
import base64
import json
import math
import re
import sqlite3
import sys
import time

sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")


def statements(code):
    chunk = ""
    for char in code:
        chunk += char
        if char == ";" and sqlite3.complete_statement(chunk):
            if re.sub(r"--[^\n]*|/\*[\s\S]*?\*/", "", chunk).strip(" ;\r\n\t"):
                yield chunk
            chunk = ""
    if re.sub(r"--[^\n]*|/\*[\s\S]*?\*/", "", chunk).strip(" ;\r\n\t"):
        yield chunk


def cell(value):
    if isinstance(value, bytes):
        if len(value) > 2000:
            raise ValueError("Значение в результате превышает 2000 символов/байт.")
        return {"blob": list(value)}
    if isinstance(value, str) and len(value.encode("utf-16-le")) // 2 > 2000:
        raise ValueError("Значение в результате превышает 2000 символов/байт.")
    if isinstance(value, float) and not math.isfinite(value):
        return {"number": str(value)}
    return value


def execute(request):
    if sys.version_info < (3, 11) or sqlite3.sqlite_version_info < (3, 38):
        raise ValueError("Нужны Python 3.11+ и SQLite 3.38+.")
    code = request.get("code", "")
    if len(code.encode("utf-8")) > 50000:
        raise ValueError("Код превышает лимит 50 КБ.")
    con = sqlite3.connect(":memory:", isolation_level=None)
    try:
        if request.get("database"):
            data = base64.b64decode(request["database"], validate=True)
            if len(data) > 16000000 or not data.startswith(b"SQLite format 3\0"):
                raise ValueError("Некорректная или слишком большая SQLite-копия.")
            con.deserialize(data)
        else:
            con.executescript(request["seedSql"])
        con.execute("PRAGMA foreign_keys=ON")
        con.execute("PRAGMA max_page_count=3906")
        con.execute("PRAGMA temp_store=MEMORY")
        before = con.serialize()
        if request.get("readOnly"):
            con.execute("PRAGMA query_only=ON")
        con.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 16000000)
        con.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, 50000)
        deadline = time.monotonic() + 4.5
        con.set_progress_handler(lambda: int(time.monotonic() > deadline), 10000)

        transaction_writes = False
        writing = {sqlite3.SQLITE_INSERT, sqlite3.SQLITE_UPDATE, sqlite3.SQLITE_DELETE,
                   sqlite3.SQLITE_CREATE_TABLE, sqlite3.SQLITE_DROP_TABLE,
                   sqlite3.SQLITE_CREATE_INDEX, sqlite3.SQLITE_DROP_INDEX,
                   sqlite3.SQLITE_ALTER_TABLE, sqlite3.SQLITE_CREATE_TRIGGER,
                   sqlite3.SQLITE_DROP_TRIGGER, sqlite3.SQLITE_CREATE_VIEW, sqlite3.SQLITE_DROP_VIEW}

        def authorize(action, one, two, *_):
            nonlocal transaction_writes
            if action in writing:
                transaction_writes = True
            if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
                return sqlite3.SQLITE_DENY
            if action == sqlite3.SQLITE_FUNCTION and str(two).lower() in ("load_extension", "readfile", "writefile"):
                return sqlite3.SQLITE_DENY
            if action == sqlite3.SQLITE_PRAGMA and str(one).lower() in ("writable_schema", "temp_store_directory", "data_store_directory", "query_only"):
                return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK

        con.set_authorizer(authorize)
        tables, rows, limited = [], 0, False
        for index, statement in enumerate(statements(code)):
            if index >= 100:
                raise ValueError("Не более 100 SQL-команд за запуск.")
            cursor = con.execute(statement)
            if cursor.description:
                table = {"columns": [d[0] for d in cursor.description], "values": []}
                for row in cursor:
                    rows += 1
                    if rows > 500:
                        limited = True
                        if request.get("finishAll"):
                            continue
                        break
                    table["values"].append([cell(v) for v in row])
                tables.append(table)
            cursor.close()
            if not con.in_transaction:
                transaction_writes = False
            if limited and not request.get("finishAll"):
                break
        # SQL.js refuses export with an active write transaction. Never mark it passed.
        con.set_authorizer(None)
        if con.in_transaction:
            if transaction_writes:
                raise ValueError("SQLite is busy or locked: незавершённая транзакция записи. Добавьте COMMIT или ROLLBACK.")
            con.rollback()
        data = con.serialize()
        if len(data) > 16000000:
            raise ValueError("База превышает лимит 16 МБ.")
        state = []
        for query in request.get("stateQueries", []):
            cursor = con.execute(query)
            state.append({"columns": [d[0] for d in cursor.description], "values": [[cell(v) for v in r] for r in cursor]})
        return {"ok": True, "tables": tables, "state": state, "limited": limited,
                "database": base64.b64encode(data).decode("ascii"), "changed": data != before,
                "engineVersion": sqlite3.sqlite_version, "pythonVersion": sys.version.split()[0]}
    finally:
        con.close()


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin)
        if request.get("kind") == "python":
            scope = {}
            exec(request["harness"], scope)
            result = scope["run_request"](request)
        else:
            result = execute(request)
    except Exception as error:
        result = {"ok": False, "error": str(error), "engineVersion": sqlite3.sqlite_version}
    sys.stdout.write(json.dumps(result, ensure_ascii=True, allow_nan=False))
