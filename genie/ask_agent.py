"""Ask the Genie agent one question in Agent mode (reads documents). Usage: python ask_agent.py SPACE_ID "question" """
import json, sys
from databricks.sdk import WorkspaceClient

space, question = sys.argv[1], sys.argv[2]
w = WorkspaceClient()
resp = w.api_client.do("POST", f"/api/2.0/genie/agents/{space}/responses",
                       body={"model": "genie-agent", "stream": True,
                             "input": [{"type": "message", "role": "user", "content": [{"type": "input_text", "text": question}]}]},
                       headers={"Accept": "text/event-stream"}, raw=True)
raw = resp["contents"].read().decode()
final = None
for line in raw.splitlines():
    if not line.startswith("data:"):
        continue
    try:
        ev = json.loads(line[5:].strip())
    except Exception:
        continue
    t = ev.get("type")
    if t == "response.output_item.done" and ev["item"].get("type") == "function_call":
        print("TOOL:", ev["item"].get("name"), str(ev["item"].get("arguments"))[:200])
    if t in ("response.completed", "response.incomplete", "response.failed"):
        final = ev
if final is None:
    print(raw[:1500]); sys.exit(1)
r = final["response"]
if final["type"] == "response.failed":
    print("FAILED:", r.get("error")); sys.exit(1)
for item in r.get("output", []):
    if item.get("type") == "message":
        print(item["content"][0]["text"])
