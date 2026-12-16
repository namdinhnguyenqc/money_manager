import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Switch from "@/components/ui/Switch";
import ConfirmDialog from "@/components/ops/ConfirmDialog";
import SegmentedControl from "@/components/ui/SegmentedControl";
import FilterToolbar from "@/components/ui/FilterToolbar";
import MetricStrip from "@/components/ui/MetricStrip";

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

  it("SegmentedControl, FilterToolbar and MetricStrip expose accessible group/pressed semantics", () => {
    const onModeChange = vi.fn();
    const onTabChange = vi.fn();

    render(
      <>
        <MetricStrip
          items={[
            { label: "Cọc đã thu", value: "500.000 ₫", tone: "primary" },
            { label: "Chờ QR", value: "0 ₫", tone: "warning" },
          ]}
        />
        <SegmentedControl
          ariaLabel="Hình thức đặt cọc"
          value="partial"
          onChange={onModeChange}
          options={[
            { value: "partial", label: "Cọc giữ chỗ 1 phần" },
            { value: "full", label: "Cọc đầy đủ 100%" },
          ]}
        />
        <FilterToolbar
          tabs={[
            { value: "holding", label: "Đang giữ cọc", count: 2 },
            { value: "all", label: "Tất cả", count: 5 },
          ]}
          activeTab="holding"
          onTabChange={onTabChange}
        />
      </>
    );

    expect(screen.getByText("Cọc đã thu")).toBeInTheDocument();
    const partialBtn = screen.getByRole("button", { name: "Cọc giữ chỗ 1 phần" });
    const fullBtn = screen.getByRole("button", { name: "Cọc đầy đủ 100%" });
    expect(partialBtn).toHaveAttribute("aria-pressed", "true");
    expect(fullBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(fullBtn);
    expect(onModeChange).toHaveBeenCalledWith("full");

    const allTab = screen.getByRole("button", { name: /Tất cả/i });
    fireEvent.click(allTab);
    expect(onTabChange).toHaveBeenCalledWith("all");
  });
});
