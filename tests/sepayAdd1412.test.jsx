// 14/12: thêm tài khoản SePay ngay trong app (tạo tên/mục đích trước khi giao dịch về) + hướng dẫn thêm tài khoản
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const saveAccount = vi.fn(async () => {});
vi.mock("../src/lib/bank.js", async (orig) => ({ ...(await orig()), saveAccount: (...a) => saveAccount(...a), deleteAccount: vi.fn(), saveBalanceSnapshot: vi.fn() }));

import AccountsManager, { sepayTail } from "../src/components/funds/AccountsManager.jsx";

describe("thêm tài khoản SePay", () => {
  it("đuôi = 4 số cuối; trùng đuôi với ngân hàng khác → thêm mã ngân hàng (cùng luật hàm qws-sepay)", () => {
    expect(sepayTail([], "BIDV", "4158")).toBe("4158");
    expect(sepayTail([{ tail: "8888", bank: "TPB" }], "TPB", "8888")).toBe("8888");
    expect(sepayTail([{ tail: "8888", bank: "TPB" }], "MB", "8888")).toBe("MB8888");
  });
  it("điền ngân hàng + 4 số + tên → lưu tài khoản; thiếu thì chưa lưu; có khung hướng dẫn", async () => {
    const onChanged = vi.fn(), setToast = vi.fn();
    render(<AccountsManager total={null} others={[]} accounts={[]} onChanged={onChanged} setToast={setToast} />);
    fireEvent.click(screen.getByRole("button", { name: /Cách thêm 1 tài khoản ngân hàng mới/ }));
    expect(screen.getByText(/tick thêm tài khoản mới/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Thêm tài khoản SePay/ }));
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(saveAccount).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "MB" }));
    fireEvent.change(screen.getByLabelText(/4 số cuối/), { target: { value: "12ab34" } });
    fireEvent.change(screen.getByLabelText(/Tên \/ mục đích/), { target: { value: "MB · SOYAM" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(saveAccount).toHaveBeenCalledWith("1234", expect.objectContaining({ name: "MB · SOYAM", bank: "MB", kind: "main" })));
    expect(onChanged).toHaveBeenCalled();
  });
});
