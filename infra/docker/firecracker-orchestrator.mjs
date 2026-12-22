import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";

const kvmAvailable = NodeFS.existsSync("/dev/kvm");
if (!kvmAvailable) {
  console.error(
    "Firecracker orchestrator requires /dev/kvm; start requests will fail with kvm_unavailable",
  );
}

const sessions = new Map();

const server = NodeHttp.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, kvm: kvmAvailable, runtime: "firecracker" }));
    return;
  }
  if (req.method === "POST" && req.url === "/v1/vm/start") {
    if (!kvmAvailable) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ failure: "kvm_unavailable" }));
      return;
    }
    const id = `fc-${NodeCrypto.randomUUID()}`;
    const child = NodeChildProcess.spawn(
      "jailer",
      ["--id", id, "--exec-file", "firecracker", "--uid", "1000", "--gid", "1000"],
      {
        stdio: "ignore",
        detached: true,
      },
    );
    sessions.set(id, child.pid);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ sessionId: id, runtime: "firecracker", pid: child.pid }));
    return;
  }
  if (req.method === "POST" && req.url?.startsWith("/v1/vm/stop/")) {
    const id = req.url.slice("/v1/vm/stop/".length);
    const pid = sessions.get(id);
    if (pid) process.kill(pid, "SIGTERM");
    sessions.delete(id);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ stopped: true, runtime: "firecracker" }));
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(9090, "0.0.0.0", () => {
  console.log("firecracker orchestrator listening on 9090");
});
