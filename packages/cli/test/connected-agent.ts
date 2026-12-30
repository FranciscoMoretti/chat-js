import { expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { run } from "./run-command";

export const testConnectedAgent = (root: string, cli: string) => {
  it("a connected Chat uses a remote worker without mounting another one", async () => {
    const directory = "connected-chat";
    const app = path.join(root, directory);
    await run(root, [
      "node",
      cli,
      "create",
      directory,
      "--app",
      "chat",
      "--connect-agent",
      "--yes",
    ]);
    expect(await readFile(path.join(app, "HOSTING.md"), "utf-8")).toContain(
      "Connect to the running agent"
    );
    await run(app, ["node", cli, "add", "guest-chat", "--yes"]);
    await run(app, ["bun", "run", "test:types"]);
    const validate = ["bun", "run", "eve:setup", "--validate"];
    const environment = {
      ...process.env,
      EVE_GATEWAY_SECRET: "local-fixture-secret-for-this-test-only",
      APP_URL: "http://localhost:2020",
      EVE_INTERNAL_ORIGIN: "https://worker.example.test",
      WORKFLOW_POSTGRES_URL: "postgres://localhost/test",
    };
    await run(app, validate, undefined, environment);
    expect(
      run(app, validate, undefined, {
        ...environment,
        EVE_INTERNAL_ORIGIN: environment.APP_URL,
      })
    ).rejects.toThrow("separate worker");
    expect(
      run(app, validate, undefined, { ...environment, EVE_INTERNAL_ORIGIN: "" })
    ).rejects.toThrow("separate worker");
    await run(app, [
      "bun",
      "-e",
      `
      import assert from "node:assert/strict";
      import config from "./next.config.ts";
      import { checkWorker } from "./lib/eve/health";
      import { eveRequest } from "./lib/eve/server";
      import { getEveConnectionOptions } from "./lib/eve/connection-options";
      import { connectAgent } from "./lib/eve/worker-host";
      assert.equal(connectAgent,true);
      assert.equal(typeof config, "object");
      const received=[];
      const worker=Bun.serve({
        hostname:"127.0.0.1",port:0,fetch(request){
          const path=new URL(request.url).pathname;
          received.push([path,request.headers.get("authorization"),request.headers.get("x-chatjs-owner")]);
          if(path.endsWith("/health")) return Response.json({ok:true,status:"ready",workflowId:"fixture"});
          if(path.endsWith("/redirect")) return Response.redirect(new URL("/credentials",request.url));
          return new Response("data: fixture\\n\\n",{headers:{"content-type":"text/event-stream"}});
        }
      });
      try {
        const secret="local-fixture-secret-for-this-test-only";
        process.env.EVE_GATEWAY_SECRET=secret;
        process.env.WORKFLOW_POSTGRES_URL="postgres://localhost/test";
        process.env.APP_URL="http://localhost:2020";
        process.env.EVE_INTERNAL_ORIGIN=worker.url.origin;
        await checkWorker(AbortSignal.timeout(4000));
        assert.equal(getEveConnectionOptions("owner",process.env.APP_URL).baseUrl,worker.url.origin);
        const stream=await eveRequest("owner","/eve/v1/session/test/stream");
        assert.equal(await stream.text(),"data: fixture\\n\\n");
        await assert.rejects(eveRequest("owner","/eve/v1/redirect"));
        assert.deepEqual(received,[
          ["/eve/v1/health",null,null],
          ["/eve/v1/session/test/stream","Bearer "+secret,"owner"],
          ["/eve/v1/redirect","Bearer "+secret,"owner"],
        ]);
        process.env.AUTH_SECRET=secret;
        process.env.DATABASE_URL="postgres://localhost/test";
        const {GET,POST}=await import("./app/api/eve-guest/[...path]/route.ts");
        const {issueGuestCredential,newGuestClaims}=await import("./chatjs/plugins/guest-chat/guest-credential.ts");
        const claims={...newGuestClaims("fixture"),sessionId:"guest"};
        const credential="Bearer "+issueGuestCredential(claims);
        const guest=(path,body,token=credential,origin=process.env.APP_URL)=> {
          const request=new Request(process.env.APP_URL+"/api/eve-guest/eve/v1/session/"+path,{
            method:body?"POST":"GET",body,headers:{origin,authorization:token,"x-chatjs-owner":"spoofed"}
          });
          return body?POST(request):GET(request);
        };
        assert.equal((await guest("other/stream")).status,403);
        assert.equal((await guest("guest/stream",undefined,"Bearer "+secret)).status,401);
        assert.equal((await guest("guest/stream",undefined,credential,"https://untrusted.test")).status,403);
        assert.equal((await guest("guest/stream?unknown=1")).status,403);
        assert.equal(received.length,3);
        assert.equal((await guest("guest",JSON.stringify({message:"hi"}))).status,200);
        assert.equal(await (await guest("guest/stream?includeTailIndex=1")).text(),"data: fixture\\n\\n");
        assert.equal((await guest("guest/cancel","{}")).status,200);
        assert.equal((await guest("guest/end","{}")).status,200);
        assert.deepEqual(received.splice(3),["","/stream","/cancel","/end"].map(suffix=>["/eve/v1/session/guest"+suffix,credential,claims.ownerId]));
        delete process.env.EVE_INTERNAL_ORIGIN;
        await assert.rejects(eveRequest("owner","/eve/v1/session"),/separate worker origin/);
        assert.equal(received.length,3);
      } finally {worker.stop(true)}
    `,
    ]);
  }, 240_000);
};
