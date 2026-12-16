import { createRequire } from "node:module";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import sharp from "sharp";

// Resolve through the consumers whose pinned dependencies are overridden.
const appkitRequire = createRequire(import.meta.resolve("@databricks/appkit"));
const agentsRequire = createRequire(import.meta.resolve("@openai/agents-core"));
const mcpRequire = createRequire(
  agentsRequire.resolve("@modelcontextprotocol/sdk/server/streamableHttp.js"),
);
const typographyRequire = createRequire(
  import.meta.resolve("@tailwindcss/typography"),
);

describe("security dependency compatibility", () => {
  it.each([
    ["AppKit Express 4", appkitRequire],
    ["MCP Express 5", mcpRequire],
  ] as const)("parses JSON and form bodies through %s", async (_name, require) => {
    const express: typeof import("express") = require("express");
    const app = express();
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    app.post("/echo", (req, res) => res.json(req.body));
    const server = app.listen(0, "127.0.0.1");

    try {
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string") {
        throw new Error("Expected a TCP address");
      }
      const url = `http://127.0.0.1:${address.port}/echo`;
      for (const [contentType, body] of [
        ["application/json", JSON.stringify({ message: "ready" })],
        ["application/x-www-form-urlencoded", "message=ready"],
      ]) {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": contentType },
          body,
        });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ message: "ready" });
      }
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it("preserves typography pseudo-element handling with selector parser 7", () => {
    const { commonTrailingPseudos } = typographyRequire("./utils.js");

    expect(commonTrailingPseudos("h2::before, h3::before")).toEqual([
      "::before",
      "h2, h3",
    ]);
    expect(commonTrailingPseudos("a:hover::after")).toEqual([
      "::after",
      "a:hover",
    ]);
    expect(commonTrailingPseudos("h2::before, h3::after")).toEqual([
      null,
      "h2::before, h3::after",
    ]);
  });

  it("registers patched database instrumentations with the AppKit tracing SDK", async () => {
    const { getNodeAutoInstrumentations } = appkitRequire(
      "@opentelemetry/auto-instrumentations-node",
    );
    const { NodeSDK } = appkitRequire("@opentelemetry/sdk-node");
    const { InMemorySpanExporter, SimpleSpanProcessor } = appkitRequire(
      "@opentelemetry/sdk-trace-base",
    );
    const { trace } = appkitRequire("@opentelemetry/api");
    const exporter = new InMemorySpanExporter();
    const instrumentations = getNodeAutoInstrumentations({
      "@opentelemetry/instrumentation-http": { enabled: false },
      "@opentelemetry/instrumentation-express": { enabled: false },
      "@opentelemetry/instrumentation-fs": { enabled: false },
      "@opentelemetry/instrumentation-dns": { enabled: false },
      "@opentelemetry/instrumentation-net": { enabled: false },
    });
    const sdk = new NodeSDK({
      autoDetectResources: false,
      spanProcessors: [new SimpleSpanProcessor(exporter)],
      metricReaders: [],
      logRecordProcessors: [],
      instrumentations,
    });

    try {
      sdk.start();
      for (const name of [
        "cassandra-driver",
        "knex",
        "mongoose",
        "mysql",
        "mysql2",
        "oracledb",
        "pg",
        "tedious",
      ]) {
        const instrumentation = instrumentations.find(
          (item: { instrumentationName: string }) =>
            item.instrumentationName ===
            `@opentelemetry/instrumentation-${name}`,
        );
        expect(instrumentation?.isEnabled()).toBe(true);
      }
      trace
        .getTracer("offline-compatibility")
        .startActiveSpan("template.operation", (span: { end: () => void }) => {
          span.end();
        });
      expect(
        exporter.getFinishedSpans().map((span: { name: string }) => span.name),
      ).toContain("template.operation");
    } finally {
      await sdk.shutdown();
    }
  });

  it("lists and calls an MCP tool over the SDK in-memory transport", async () => {
    const { Client } = agentsRequire(
      "@modelcontextprotocol/sdk/client/index.js",
    );
    const { McpServer } = agentsRequire(
      "@modelcontextprotocol/sdk/server/mcp.js",
    );
    const { InMemoryTransport } = agentsRequire(
      "@modelcontextprotocol/sdk/inMemory.js",
    );
    const server = new McpServer({
      name: "offline-compatibility",
      version: "1.0.0",
    });
    const client = new Client({ name: "template-client", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    server.registerTool(
      "status",
      { description: "Offline status", inputSchema: {} },
      async () => ({
        content: [{ type: "text", text: "ready" }],
      }),
    );

    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      expect(
        (await client.listTools()).tools.map(
          (tool: { name: string }) => tool.name,
        ),
      ).toEqual(["status"]);
      expect(
        (await client.callTool({ name: "status", arguments: {} })).content,
      ).toEqual([{ type: "text", text: "ready" }]);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("renders an SVG through the patched native image library", async () => {
    const image = await sharp(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="8"><rect width="16" height="8" fill="red"/></svg>',
      ),
    )
      .png()
      .toBuffer();
    const metadata = await sharp(image).metadata();
    expect(metadata).toMatchObject({ format: "png", width: 16, height: 8 });
  });
});
