// 02/12: đọc câu báo thật từ lỗi hàm máy chủ (error.context là Response)
import { describe, it, expect } from "vitest";
import { fnErrorMessage } from "../src/lib/fnError.js";

const httpErr = (body, type = "application/json") => ({ message: "Edge Function returned a non-2xx status code", context: new Response(body, { status: 400, headers: { "content-type": type } }) });

describe("fnErrorMessage", () => {
  it("JSON { error } → câu báo của máy chủ", async () => {
    expect(await fnErrorMessage(httpErr(JSON.stringify({ error: "Token hết hạn (mẫu)" })))).toBe("Token hết hạn (mẫu)");
    expect(await fnErrorMessage(httpErr(JSON.stringify({ error: { message: "Thiếu quyền (mẫu)" } })))).toBe("Thiếu quyền (mẫu)");
  });
  it("không phải JSON → chữ thô; rỗng → câu mặc định của thư viện", async () => {
    expect(await fnErrorMessage(httpErr("Lỗi máy chủ mẫu", "text/plain"))).toBe("Lỗi máy chủ mẫu");
    expect(await fnErrorMessage(httpErr(""))).toMatch(/non-2xx/);
    expect(await fnErrorMessage({ message: "Failed to send a request" })).toBe("Failed to send a request");
  });
});
