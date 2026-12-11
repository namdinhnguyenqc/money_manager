import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Switch from "@/components/ui/Switch";
import ConfirmDialog from "@/components/ops/ConfirmDialog";

describe("UI accessibility primitives", () => {
  it("Switch exposes role='switch', aria-checked, aria-label and triggers onChange", () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onChange={onChange} ariaLabel="Bật thông báo đẩy" />);

    const toggle = screen.getByRole("switch", { name: "Bật thông báo đẩy" });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("Switch respects disabled state and checked=true", () => {
    const onChange = vi.fn();
    render(<Switch checked={true} disabled onChange={onChange} ariaLabel="Tự động đối soát" tone="success" />);

    const toggle = screen.getByRole("switch", { name: "Tự động đối soát" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(toggle).toBeDisabled();

    fireEvent.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ConfirmDialog renders an accessible modal dialog and handles confirm/cancel clicks", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        title="Xoá phòng?"
        description="Hành động này không thể hoàn tác."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("aria-labelledby", "ops-confirm-dialog-title");
    expect(dialog).toHaveAttribute("aria-describedby", "ops-confirm-dialog-desc");

    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ConfirmDialog closes on Escape key only when not loading", () => {
    const onCancelIdle = vi.fn();
    const { unmount } = render(
      <ConfirmDialog
        title="Xoá ví?"
        description="Xác nhận xoá ví."
        onConfirm={vi.fn()}
        onCancel={onCancelIdle}
      />
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancelIdle).toHaveBeenCalledTimes(1);
    unmount();

    const onCancelLoading = vi.fn();
    render(
      <ConfirmDialog
        title="Xoá ví?"
        description="Đang xoá ví."
        onConfirm={vi.fn()}
        onCancel={onCancelLoading}
        isLoading
      />
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancelLoading).not.toHaveBeenCalled();
  });
});
