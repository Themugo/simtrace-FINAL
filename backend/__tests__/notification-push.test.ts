import { afterEach, describe, expect, it, vi } from "vitest";
import { getExpoPushReceipts, sendPushToTokens } from "../src/services/notificationProviders.service.js";

afterEach(()=>vi.unstubAllGlobals());

describe("Expo push provider",()=>{
  it("records ticket IDs and invalid device tokens without putting sensitive data in the push body",async()=>{
    const fetchMock=vi.fn().mockResolvedValue({ok:true,json:async()=>({data:[
      {status:"ok",id:"ticket-1"},{status:"error",message:"Device not registered",details:{error:"DeviceNotRegistered"}},
    ]})});
    vi.stubGlobal("fetch",fetchMock);
    const result=await sendPushToTokens({tokens:["ExpoPushToken[one]","ExpoPushToken[two]"],title:"SIMTRACE alert",notificationId:"n-1",eventType:"device.recovery"});
    expect(result.status).toBe("accepted");
    expect(result.tickets[0].ticketId).toBe("ticket-1");
    expect(result.invalidTokens).toEqual(["ExpoPushToken[two]"]);
    const sent=JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sent[0].body).toBe("Open SIMTRACE to review this notification.");
    expect(JSON.stringify(sent[0].data)).not.toContain("latitude");
  });

  it("retrieves provider receipts for accepted tickets",async()=>{
    const fetchMock=vi.fn().mockResolvedValue({ok:true,json:async()=>({data:{"ticket-1":{status:"ok"}}})});
    vi.stubGlobal("fetch",fetchMock);
    const result=await getExpoPushReceipts(["ticket-1"]);
    expect(result["ticket-1"].status).toBe("ok");
  });
});
