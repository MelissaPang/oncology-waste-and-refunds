"""Run build_tables.sql statement-by-statement on the SQL warehouse (fully qualifies raw_/gold_ names)."""
import re, subprocess, sys, os
FQ = "solution_builder.demo_oncology_waste_refunds_1376bb."
sql = open(sys.argv[1]).read()
stmts = [s.strip() for s in re.split(r";\s*\n", sql) if s.strip() and not all(l.strip().startswith("--") for l in s.strip().splitlines())]
only = sys.argv[2:]  # optional table-name filters
for s in stmts:
    s = "\n".join(l for l in s.splitlines() if not l.strip().startswith("--")).strip()
    s = re.sub(r"(?<![/\w.'])((?:raw|gold)_\w+)", lambda m: FQ + m.group(1) if m.group(1) != "raw_data" else m.group(1), s)
    name = re.search(r"TABLE\s+(\S+)", s).group(1)
    extra = []
    m = re.match(r"(CREATE OR REPLACE TABLE \S+) \((.*?)\n\) (COMMENT '.*?') AS\n(.*)", s, flags=re.S)
    if m:  # column list with comments -> subquery column aliases + ALTER COLUMN COMMENT
        cols = re.findall(r"(\w+)(?:\s+COMMENT\s+'((?:[^']|'')*)')?\s*(?:,|$)", m.group(2).strip())
        s = f"{m.group(1)} {m.group(3)} AS\nSELECT * FROM (\n{m.group(4)}\n) AS t({', '.join(c for c, _ in cols)})"
        extra = [f"ALTER TABLE {name} ALTER COLUMN {c} COMMENT '{cm}'" for c, cm in cols if cm]
    if only and not any(o in name for o in only):
        continue
    r = subprocess.run(["databricks", "experimental", "aitools", "tools", "query", s], capture_output=True, text=True,
                       env={**os.environ, "DATABRICKS_WAREHOUSE_ID": "ee8c72aae9b962a8"})
    out = (r.stdout + r.stderr).strip().splitlines()
    for e in extra:
        subprocess.run(["databricks", "experimental", "aitools", "tools", "query", e], capture_output=True, text=True,
                       env={**os.environ, "DATABRICKS_WAREHOUSE_ID": "ee8c72aae9b962a8"})
    print(name, "OK" if r.returncode == 0 else "FAIL\n" + "\n".join(l for l in out if "^^^" not in l)[:1500])
