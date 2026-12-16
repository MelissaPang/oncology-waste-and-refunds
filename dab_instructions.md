# Deploy — Horizon Oncology Drug Waste & Refund Recovery

Requires Databricks CLI v0.283.0+. Run from the project root.

```bash
# 1. Lakebase DB for the app (pre-deploy)
./app/scripts/lakebase_setup_db.sh --project-id dbgen-oncology-waste-1376bb --db-name dbgen_oncology_waste_1376bb

# 2. Resource shells (schema, volumes, dashboard, app) + the setup job
databricks bundle deploy --var catalog=solution_builder --var schema=demo_oncology_waste_refunds_1376bb --var warehouse_id=<warehouse-id>

# 3. Setup job: synthetic data → raw + gold tables → policy PDFs → Genie Agent (+ documents index) → app grants → export IDs
databricks bundle run oncology_waste_setup --var catalog=solution_builder --var schema=demo_oncology_waste_refunds_1376bb --var warehouse_id=<warehouse-id>

# 4. Grant the app SP on the Lakebase schemas
./app/scripts/lakebase_grant_app_credential.sh --app-name dbgen-oncology-waste-1376bb --project-id dbgen-oncology-waste-1376bb --db-name dbgen_oncology_waste_1376bb

# 5. Harvest IDs → write app.yaml env → deploy the app
./app/scripts/finalize_app.sh
```

In the default `dev` target the schema becomes `dev_<user>_demo_oncology_waste_refunds_1376bb`; use `-t prod` for the plain name.

After an app-only change, re-run 2 + 5. After a data or resource change, re-run 2 + 3 + 5.

## Teardown
`databricks bundle destroy --auto-approve`
(Does not drop the Lakebase project/DB, the app (`prevent_destroy`), the UC tables, or the Genie Agent.)
