"""Shared CPython/Pyodide runner. Browser security boundary is outside Python.
Native execution is explicit user code with normal local OS permissions.
"""
import base64, contextlib, copy, io, json, math, os, pathlib, sqlite3, sys, tempfile, traceback

class LimitedOutput(io.StringIO):
    def write(self, text):
        if self.tell() + len(text) > 50000:
            raise ValueError("Вывод превышает 50 000 символов. Сократите print внутри цикла.")
        return super().write(text)

def public_value(value):
    text = json.dumps(value, ensure_ascii=True, allow_nan=False)
    if len(text) > 100000:
        raise ValueError("Проверяемое значение слишком большое.")
    return json.loads(text)

def run_request(request):
    code = request.get("code", "")
    if not isinstance(code, str) or len(code.encode("utf-8")) > 50000:
        raise ValueError("Код превышает 50 КБ.")
    cases = request.get("cases", [{}])
    if not isinstance(cases, list) or not 1 <= len(cases) <= 10:
        raise ValueError("Нужно от 1 до 10 наборов проверки.")
    runs = []
    for case in cases:
        result = dict(values={}, types={}, missing=[], stdout="", error="", files={}, python=sys.version.split()[0], sqlite=sqlite3.sqlite_version)
        output = LimitedOutput()
        previous = os.getcwd()
        connections = []
        original_connect = sqlite3.connect
        def tracked_connect(*args, **kwargs):
            connection = original_connect(*args, **kwargs)
            connections.append(connection)
            return connection
        def close_connections():
            for connection in connections:
                try:
                    connection.close()
                except sqlite3.Error:
                    pass
        sqlite3.connect = tracked_connect
        with tempfile.TemporaryDirectory(prefix="null-python-") as directory:
            try:
                os.chdir(directory)
                for name, text in case.get("files", {}).items():
                    p = pathlib.Path(name)
                    if p.is_absolute() or ".." in p.parts or len(text) > 100000:
                        raise ValueError("Некорректный учебный файл.")
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_text(text, encoding="utf-8")
                if request.get("database"):
                    data = base64.b64decode(request["database"], validate=True)
                    if len(data) > 2000000 or not data.startswith(b"SQLite format 3\0"):
                        raise ValueError("Некорректная SQLite-копия.")
                    pathlib.Path("data.sqlite").write_bytes(data)
                if case.get("setupSql"):
                    with sqlite3.connect("data.sqlite") as db:
                        db.executescript(case["setupSql"])
                namespace = {"__name__": "__null_lesson__", **copy.deepcopy(case.get("context", {}))}
                with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                    exec(compile(code, "solution.py", "exec"), namespace)
                    for check in case.get("checks", []):
                        name = check["name"]
                        if name not in namespace:
                            result["missing"].append(name)
                        else:
                            result["values"][name] = public_value(namespace[name])
                            result["types"][name] = type(namespace[name]).__name__
                    call = case.get("call")
                    if call:
                        value = namespace[call["name"]](*copy.deepcopy(call["args"]))
                        result["call"] = public_value(value)
                        result["callType"] = type(value).__name__
                os.chdir(directory)
                close_connections()
                if case.get("databaseChecks"):
                    reader = original_connect("file:data.sqlite?mode=ro", uri=True)
                    try:
                        reader.execute("PRAGMA query_only=ON")
                        result["databaseChecks"] = [public_value(reader.execute(check["sql"]).fetchall()) for check in case["databaseChecks"]]
                    finally:
                        reader.close()
                for name in case.get("expectedFiles", {}):
                    p = pathlib.Path(name)
                    if p.is_absolute() or ".." in p.parts or p.is_symlink():
                        raise ValueError("Неподдерживаемый путь результата.")
                    if p.is_file():
                        if p.stat().st_size > 100000:
                            raise ValueError("Файл результата превышает 100 КБ.")
                        result["files"][name] = p.read_text(encoding="utf-8")
                dbfile = pathlib.Path("data.sqlite")
                if dbfile.is_file() and not dbfile.is_symlink():
                    if dbfile.stat().st_size > 2000000:
                        raise ValueError("SQLite-копия превышает 2 МБ.")
                    result["database"] = base64.b64encode(dbfile.read_bytes()).decode("ascii")
            except BaseException:
                result["error"] = traceback.format_exc()[-20000:]
            finally:
                close_connections()
                sqlite3.connect = original_connect
                result["stdout"] = output.getvalue()
                os.chdir(previous)
        runs.append(result)
    return {"ok": True, "runs": runs}

def run_request_json(text):
    return json.dumps(run_request(json.loads(text)), ensure_ascii=True, allow_nan=False)
