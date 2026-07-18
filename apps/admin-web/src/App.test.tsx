import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog, ContentPacks } from "./App.js";

describe("admin high-risk confirmation", () => {
  it("requires exact target and a meaningful reason", () => {
    const confirm = vi.fn();
    render(
      <ConfirmDialog
        title="封禁角色"
        target="ABC123"
        onCancel={() => undefined}
        onConfirm={confirm}
      />,
    );
    const button = screen.getByRole("button", { name: "确认执行" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("目标确认"), { target: { value: "ABC123" } });
    fireEvent.change(screen.getByLabelText("操作原因"), { target: { value: "违规刷取资源" } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledWith("违规刷取资源");
  });

  it("reports invalid content-pack JSON before upload", () => {
    const upload = vi.fn();
    render(<ContentPacks items={[]} action={() => undefined} preflight={vi.fn()} upload={upload} />);
    fireEvent.change(screen.getByLabelText("内容包 JSON"), { target: { value: "not-json" } });
    fireEvent.click(screen.getByRole("button", { name: /上传预检/u }));
    expect(screen.getByRole("alert")).toHaveTextContent("有效的内容包 JSON 对象");
    expect(upload).not.toHaveBeenCalled();
  });
});
