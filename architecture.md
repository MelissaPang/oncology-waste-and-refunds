# Architecture — Horizon Oncology Drug Waste & Refund Recovery

```json
[
  {
    "name": "Architecture",
    "story": "Horizon's SharePoint lists and spreadsheets and the pharmacy inventory and dispensing system land in Unity Catalog through Lakeflow Connect (in this demo, synthetic data stands in for those feeds). Raw tables are refined into gold tables with SQL (no SDP pipeline). Supplier return policies and Horizon SOPs (PDFs) sit in a dedicated UC volume. The Horizon Pharmacy Waste & Refunds app (Databricks Apps) replaces SharePoint: pharmacists log waste and request transfers, Maya approves logs and moves claims Draft → Credited; every write lands in Lakebase, seeded from the gold tables. Its assistant asks the Genie agent, which reads the gold tables and cites the policy PDFs. The AI/BI dashboard serves leadership analytics; finance reaches dashboard and agent through Genie One.",
    "aspect": "16:9",
    "theme": "slide",
    "direction": "horizontal",
    "frame": {
      "title": "Horizon Oncology — Drug Waste & Refund Recovery on Databricks",
      "subtitle": "Expiring stock, wastage logs, refund claims and supplier performance in one governed view"
    },
    "options": {
      "trademarkLogos": false
    },
    "layout": "row",
    "gap": 80,
    "nodes": [
      {
        "id": "sources",
        "type": "group",
        "layout": "column",
        "gap": 40,
        "equal": "w",
        "children": [
          {
            "id": "src-pdf",
            "type": "source",
            "label": "Supplier policies & SOPs (PDF)",
            "icon": "pdfLogo",
            "track": "docs"
          },
          {
            "id": "src-sharepoint",
            "type": "source",
            "label": "SharePoint lists & spreadsheets",
            "icon": "file:db/file-document",
            "ai_reasoning": "Today's manual wastage + claim tracking named in the brief"
          },
          {
            "id": "src-pharmacy",
            "type": "source",
            "label": "Pharmacy inventory & dispensing",
            "icon": "file:cloud/azure/database/sql-database",
            "ai_reasoning": "Inventory lots + weekly dispensing (raw_inventory_lots, raw_dispense_usage)"
          }
        ]
      },
      {
        "id": "platform-box",
        "type": "box",
        "layout": "column",
        "gap": 36,
        "pad": 40,
        "align": "stretch",
        "children": [
          {
            "id": "platform-bar",
            "type": "group",
            "layout": "row",
            "justify": "between",
            "children": [
              {
                "id": "db-platform",
                "type": "db-platform"
              },
              {
                "id": "governance-block",
                "type": "governance-block",
                "params": {
                  "ai_gateway": false,
                  "genie_ontology": false
                },
                "ai_reasoning": "Unity Catalog: clinic pharmacists, network ops, read-only finance, admins"
              }
            ]
          },
          {
            "id": "body",
            "type": "group",
            "layout": "row",
            "gap": 90,
            "children": [
              {
                "id": "ingest",
                "type": "group",
                "layout": "column",
                "gap": 60,
                "children": [
                  {
                    "id": "uc-volume",
                    "type": "uc-volume",
                    "label": "Policy PDFs volume",
                    "ai_reasoning": "oncology_documents_1376bb, 9 PDFs, managed volume attached to the Genie agent",
                    "track": "docs"
                  },
                  {
                    "id": "lakeflow-connect",
                    "type": "lakeflow-connect",
                    "track": "ingest"
                  }
                ]
              },
              {
                "id": "data",
                "type": "group",
                "layout": "column",
                "gap": 60,
                "children": [
                  {
                    "id": "lakehouse",
                    "type": "sql-lakehouse",
                    "label": "Lakehouse: raw → gold tables",
                    "ai_reasoning": "No SDP in this build: raw_* tables + gold_* CTAS on the SQL warehouse",
                    "track": "ingest"
                  },
                  {
                    "id": "lakebase",
                    "type": "lakebase",
                    "label": "Lakebase: logs, claims, transfers",
                    "ai_reasoning": "Operational Postgres for the app; seeded from gold at boot"
                  }
                ]
              },
              {
                "id": "serve",
                "type": "group",
                "layout": "column",
                "gap": 60,
                "children": [
                  {
                    "id": "genie",
                    "type": "genie",
                    "label": "Genie agent: data + policy PDFs",
                    "track": "docs"
                  },
                  {
                    "id": "ai-bi-dashboard",
                    "type": "ai-bi-dashboard",
                    "label": "Waste & Refunds dashboard",
                    "track": "ingest"
                  },
                  {
                    "id": "app",
                    "type": "databricks-apps-work",
                    "label": "Waste & Refunds app",
                    "ai_reasoning": "Pharmacists, ops manager, admin use the app"
                  }
                ]
              },
              {
                "id": "genie-one",
                "type": "genie-one",
                "ai_reasoning": "Finance / leadership read-only front door"
              }
            ]
          }
        ]
      }
    ],
    "edges": [
      {
        "id": "e-sp",
        "from": "src-sharepoint@r",
        "to": "lakeflow-connect@l",
        "flow": true
      },
      {
        "id": "e-ph",
        "from": "src-pharmacy@r",
        "to": "lakeflow-connect@l",
        "flow": true
      },
      {
        "id": "e-pdf",
        "from": "src-pdf@r",
        "to": "uc-volume@l",
        "flow": true,
        "label": "Upload PDFs"
      },
      {
        "id": "e-lfc",
        "from": "lakeflow-connect@r",
        "to": "lakehouse@l",
        "flow": true
      },
      {
        "id": "e-dash",
        "from": "lakehouse@r",
        "to": "ai-bi-dashboard@l",
        "flow": true
      },
      {
        "id": "e-genie",
        "from": "lakehouse@r",
        "to": "genie@l",
        "flow": true
      },
      {
        "id": "e-vol",
        "from": "uc-volume@r",
        "to": "genie@l",
        "flow": true,
        "label": "content search"
      },
      {
        "id": "e-one-dash",
        "from": "genie-one@l",
        "to": "ai-bi-dashboard@r"
      },
      {
        "id": "e-one-genie",
        "from": "genie-one@l",
        "to": "genie@r"
      },
      {
        "id": "e-lb",
        "from": "lakehouse@b",
        "to": "lakebase@t",
        "flow": true,
        "label": "seed"
      },
      {
        "id": "e-app-lb",
        "from": "app@l",
        "to": "lakebase@r",
        "flow": true,
        "arrow": "both",
        "label": "read / write"
      },
      {
        "id": "e-app-genie",
        "from": "app@r",
        "to": "genie@r",
        "label": "asks Genie"
      }
    ]
  }
]
```
