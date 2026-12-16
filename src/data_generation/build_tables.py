# Databricks notebook source
"""
Horizon Oncology — load raw CSVs (written by generate_data.py to the raw_data
volume) into raw_* Delta tables, then build the gold_* tables the dashboard,
Genie Agent and app read. Runs build_tables.sql statement by statement on the
target catalog/schema (no SDP in this demo — a small CTAS chain).
"""
import os
import re

dbutils.widgets.text("catalog", "", "Catalog")
dbutils.widgets.text("schema", "", "Schema")
catalog = dbutils.widgets.get("catalog")
schema = dbutils.widgets.get("schema")
assert catalog and schema, "catalog + schema are required"
TAG = "1376bb3d-7e0f-417a-b36b-02c73282a30f_0.0.0.post680.dev0+8f95cfeb"

# COMMAND ----------

notebook_path = dbutils.notebook.entry_point.getDbutils().notebook().getContext().notebookPath().get()
sql_path = f"/Workspace{os.path.dirname(notebook_path)}/build_tables.sql"
sql = open(sql_path).read()
# The committed SQL reads from the source build's volume path — point it at this target.
sql = sql.replace("/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/",
                  f"/Volumes/{catalog}/{schema}/raw_data/")

spark.sql(f"USE CATALOG `{catalog}`")
spark.sql(f"USE SCHEMA `{schema}`")

# COMMAND ----------

stmts = [s.strip() for s in re.split(r";\s*\n", sql) if s.strip()]
for s in stmts:
    s = "\n".join(l for l in s.splitlines() if not l.strip().startswith("--")).strip()
    if not s:
        continue
    name = re.search(r"TABLE\s+(\S+)", s).group(1)
    comments = []
    m = re.match(r"(CREATE OR REPLACE TABLE \S+) \((.*?)\n\) (COMMENT '.*?') AS\n(.*)", s, flags=re.S)
    if m:  # column list with comments → subquery column aliases + ALTER COLUMN COMMENT
        cols = re.findall(r"(\w+)(?:\s+COMMENT\s+'((?:[^']|'')*)')?\s*(?:,|$)", m.group(2).strip())
        s = f"{m.group(1)} {m.group(3)} AS\nSELECT * FROM (\n{m.group(4)}\n) AS t({', '.join(c for c, _ in cols)})"
        comments = [(c, cm) for c, cm in cols if cm]
    spark.sql(s)
    for c, cm in comments:
        spark.sql(f"ALTER TABLE {name} ALTER COLUMN {c} COMMENT '{cm}'")
    try:
        spark.sql(f"ALTER TABLE {name} SET TAGS ('solution_builder' = '{TAG}')")
    except Exception as e:  # tagging never blocks the build
        print(f"  tag skipped: {e}")
    n = spark.table(name).count()
    print(f"{name}: {n} rows")
    assert n > 0, f"{name} is empty"
