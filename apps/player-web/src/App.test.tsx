import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CommandComposer, ConnectionBadge, RecoveryModal } from "./App.js";

describe("player web controls", () => {
  it("requires explicit offline-save confirmation before closing recovery key", () => {
    const done = vi.fn();
    render(<RecoveryModal secret="one-time-secret" onDone={done} />);
    expect(screen.getByText("one-time-secret")).toBeVisible();
    const enter = screen.getByRole("button", { name: /进入游戏/u });
    expect(enter).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(enter).toBeEnabled();
    fireEvent.click(enter);
    expect(done).toHaveBeenCalledOnce();
  });

  it("sends commands on Enter and restores command history", () => {
    const send = vi.fn();
    render(<CommandComposer onSend={send} />);
    const input = screen.getByLabelText("游戏命令");
    fireEvent.change(input, { target: { value: "status" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(send).toHaveBeenCalledWith("status");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveValue("status");
  });

  it("announces connection state", () => {
    render(<ConnectionBadge state="reconnecting" />);
    expect(screen.getByRole("status")).toHaveTextContent("重连中");
  });
});
