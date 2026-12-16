"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Banknote,
  Building2,
  Edit3,
  FileText,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  QrCode,
  Search,
  Trash2,
  Wind,
  Wrench,
  X,
} from "lucide-react";
import {
  type Invoice,
  type RentalRoom,
  createFacilityBlock,
  createOwnerRoom,
  deleteRoom,
  forfeitReservationDeposit,
  formatMoney,
  getFloorFromRoomName,
  getRoomArea,
  isContractSoonEnding,
  loadBoardingHouses,
  loadFacilityBlocks,
  loadInvoices,
  loadRentalRooms,
  roomStatusMeta,
} from "@/lib/rentalOps";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import Input, { Label, Select } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import MetricStrip from "@/components/ui/MetricStrip";
import FilterToolbar, { type FilterTabItem } from "@/components/ui/FilterToolbar";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Pagination from "@/components/ui/Pagination";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import { useToast } from "@/components/ui/Toast";
import PageContainer from "@/components/ui/PageContainer";
import ConfirmDialog from "@/components/ops/ConfirmDialog";
import RoomEditModal from "@/components/ops/RoomEditModal";
import RoomInspectorDrawer from "@/components/ops/RoomInspectorDrawer";

const roomFilters = ["Tất cả", "Đang thuê", "Trống", "Đang nợ", "Đã cọc"];
const listPageSize = 20;

function formatShortDebt(amount: number): string {
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(amount % 1_000_000 === 0 ? 0 : 2).replace(/0$/, "").replace(/\.$/, "").replace(".", ",")}tr`;
  }
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return `${amount}đ`;
}

export default function AllRoomsPage() {
  const queryClient = useQueryClient();
  const { showToast: globalToast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const facilityIdFilter =
    searchParams.get("facility_id") ||
    searchParams.get("facilityId") ||
    searchParams.get("buildingId") ||
    searchParams.get("house_id") ||
    "";
  const inspectParam = searchParams.get("inspect") || "";

  const [roomFilter, setRoomFilter] = useState("Tất cả");
  const [error, setError] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [reservationToForfeit, setReservationToForfeit] = useState<RentalRoom | null>(null);
  const [roomToDelete, setRoomToDelete] = useState<RentalRoom | null>(null);
  const [roomToEdit, setRoomToEdit] = useState<RentalRoom | null>(null);
  const [inspectedRoomId, setInspectedRoomId] = useState<string | null>(inspectParam || null);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"map" | "list">("map");
  const [search, setSearch] = useState("");
  const [blockFilter, setBlockFilter] = useState("");
  const [extraStatusFilter, setExtraStatusFilter] = useState<"" | "expiring" | "maintenance">("");

  useEffect(() => {
    if (inspectParam) setInspectedRoomId(inspectParam);
  }, [inspectParam]);

  const housesQuery = useQuery({
    queryKey: ["facilities"],
    queryFn: loadBoardingHouses,
    staleTime: 60_000,
  });
  const roomsQuery = useQuery({
    queryKey: ["rooms", facilityIdFilter || "all"],
    queryFn: () => loadRentalRooms(facilityIdFilter || undefined),
    staleTime: 30_000,
  });
  const invoicesQuery = useQuery({
    queryKey: ["invoices", "rooms-debt-overlay"],
    queryFn: () => loadInvoices(),
    staleTime: 30_000,
  });

  const rooms = useMemo(() => roomsQuery.data || [], [roomsQuery.data]);
  const houses = useMemo(() => housesQuery.data || [], [housesQuery.data]);
  const currentFacility = facilityIdFilter
    ? houses.find((h) => String(h.id) === String(facilityIdFilter))
    : null;

  const unpaidByRoom = useMemo(() => {
    const map = new Map<string, { invoices: Invoice[]; totalDebt: number }>();
    (invoicesQuery.data || []).forEach((inv) => {
      const total = Number(inv.total_amount || 0);
      const paid = Number(inv.paid_amount || 0);
      const status = String(inv.status || "").toLowerCase();
      if (total > 0 && paid < total && status !== "paid") {
        const rid = String(inv.room_id || "");
        if (!rid) return;
        const entry = map.get(rid) || { invoices: [], totalDebt: 0 };
        entry.invoices.push(inv);
        entry.totalDebt += Math.max(0, total - paid);
        map.set(rid, entry);
      }
    });
    return map;
  }, [invoicesQuery.data]);

  const getRoomDebt = useCallback(
    (room: RentalRoom) => {
      const overlay = unpaidByRoom.get(String(room.id));
      if (overlay) return overlay.totalDebt;
      if (Number(room.outstanding_amount || 0) > 0 && String(room.latest_invoice_status || "").toUpperCase() !== "PAID") {
        return Number(room.outstanding_amount || 0);
      }
      return 0;
    },
    [unpaidByRoom],
  );

  const getFacilityId = useCallback(
    (room: RentalRoom) =>
      String(
        (room as any).building_id ||
          (room as any).facility_id ||
          (room as any).boarding_house_id ||
          (room as any).boardingHouseId ||
          (room as any).house_id ||
          (room as any).houseId ||
          "",
      ),
    [],
  );

  const getFacilityName = useCallback(
    (room: RentalRoom) => {
      const fid = getFacilityId(room);
      return houses.find((h) => String(h.id) === String(fid))?.name || "Cơ sở mặc định";
    },
    [getFacilityId, houses],
  );

  const selectedBlocksQuery = useQuery({
    queryKey: ["facility-blocks", facilityIdFilter],
    queryFn: () => loadFacilityBlocks(facilityIdFilter),
    enabled: Boolean(facilityIdFilter),
    staleTime: 30_000,
  });
  const facilityBlocks = selectedBlocksQuery.data || [];

  const scopedRooms = useMemo(() => {
    if (!facilityIdFilter) return rooms;
    return rooms.filter((r) => {
      const fid = getFacilityId(r);
      return !fid || String(fid) === String(facilityIdFilter);
    });
  }, [rooms, facilityIdFilter, getFacilityId]);

  const matchesRoomTab = useCallback(
    (room: RentalRoom, tab: string) => {
      const status = String(room.status || "").toLowerCase() || "vacant";
      if (tab === "Đang nợ") return getRoomDebt(room) > 0;
      if (tab === "Trống")
        return status !== "occupied" && status !== "occupied_soon" && status !== "maintenance" && status !== "reserved";
      if (tab === "Đang thuê") return status === "occupied" || status === "occupied_soon";
      if (tab === "Bảo trì") return status === "maintenance";
      if (tab === "Sắp hết HĐ") return isContractSoonEnding(room);
      if (tab === "Đã cọc") return status === "reserved";
      return true;
    },
    [getRoomDebt],
  );

  const filteredRooms = useMemo(
    () =>
      scopedRooms.filter((room) => {
        if (!matchesRoomTab(room, roomFilter)) return false;
        if (extraStatusFilter === "expiring" && !isContractSoonEnding(room)) return false;
        if (extraStatusFilter === "maintenance" && String(room.status || "").toLowerCase() !== "maintenance") return false;
        if (blockFilter === "unassigned" && (room as any).block_id) return false;
        if (blockFilter && blockFilter !== "unassigned" && String((room as any).block_id || "") !== blockFilter)
          return false;
        if (search.trim()) {
          const needle = search.trim().toLocaleLowerCase("vi-VN");
          if (
            ![room.name, room.tenant_name, room.reservation_tenant_name, getFacilityName(room)].some((value) =>
              String(value || "").toLocaleLowerCase("vi-VN").includes(needle),
            )
          )
            return false;
        }
        return true;
      }),
    [scopedRooms, roomFilter, extraStatusFilter, blockFilter, search, matchesRoomTab, getFacilityName],
  );

  const visibleListRooms = useMemo(
    () => filteredRooms.slice((page - 1) * listPageSize, page * listPageSize),
    [filteredRooms, page],
  );

  useEffect(() => {
    setPage(1);
    setBlockFilter("");
  }, [roomFilter, facilityIdFilter]);

  const deleteRoomMutation = useMutation({
    mutationFn: (room: RentalRoom) => deleteRoom(room.id),
    onSuccess: async (_data, room) => {
      await invalidateOwnerOpsQueries(queryClient, {
        facilityId: getFacilityId(room),
        roomId: room.id,
      });
      setRoomToDelete(null);
      globalToast(`Đã xóa phòng ${room.name}.`, "success");
    },
    onError: (err: any) => setError(err?.message || "Không xóa được phòng."),
  });

  const forfeitReservationMutation = useMutation({
    mutationFn: (depositId: string) => forfeitReservationDeposit(depositId),
    onSuccess: async () => {
      const room = reservationToForfeit;
      await invalidateOwnerOpsQueries(queryClient, {
        facilityId: room ? getFacilityId(room) : facilityIdFilter || undefined,
        roomId: room?.id,
      });
      setReservationToForfeit(null);
      globalToast("Đã bỏ cọc và mở lại phòng trống.", "success");
    },
    onError: (err: any) => setError(err?.message || "Chưa thể bỏ cọc giữ chỗ."),
  });

  const roomTabItems = useMemo<FilterTabItem<string>[]>(
    () =>
      roomFilters.map((f) => ({
        label: f,
        value: f,
        count: scopedRooms.filter((r) => matchesRoomTab(r, f)).length,
      })),
    [scopedRooms, matchesRoomTab],
  );

  const occupiedCount = scopedRooms.filter((r) => matchesRoomTab(r, "Đang thuê")).length;
  const vacantCount = scopedRooms.filter((r) => matchesRoomTab(r, "Trống")).length;
  const reservedCount = scopedRooms.filter((r) => matchesRoomTab(r, "Đã cọc")).length;
  const maintenanceCount = scopedRooms.filter((r) => matchesRoomTab(r, "Bảo trì")).length;
  const expiringCount = scopedRooms.filter((r) => isContractSoonEnding(r)).length;
  const debtorRooms = scopedRooms.filter((r) => getRoomDebt(r) > 0);
  const totalRoomDebt = debtorRooms.reduce((sum, r) => sum + getRoomDebt(r), 0);
  const occupancyRate = scopedRooms.length > 0 ? Math.round((occupiedCount / scopedRooms.length) * 100) : 0;

  const inspectedRoom = useMemo(
    () => (inspectedRoomId ? rooms.find((r) => String(r.id) === String(inspectedRoomId)) || null : null),
    [inspectedRoomId, rooms],
  );

  const openInspector = (room: RentalRoom) => {
    setInspectedRoomId(String(room.id));
  };

  const closeInspector = () => {
    setInspectedRoomId(null);
    if (inspectParam) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("inspect");
      const qs = next.toString();
      router.replace(`/rooms${qs ? `?${qs}` : ""}`, { scroll: false });
    }
  };

  return (
    <PageContainer width="wide">
      <PageHeader
        title={currentFacility ? `${currentFacility.name} — Sơ đồ phòng` : "Sơ đồ phòng"}
        description="Theo dõi trực quan trạng thái phòng, công nợ chưa thu và mở nhanh chi tiết ngay trên sơ đồ."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {facilityIdFilter && (
              <Link href="/rooms" className="text-xs font-semibold text-slate-600 hover:text-blue-600">
                ← Tất cả cơ sở
              </Link>
            )}
            <SegmentedControl
              size="sm"
              ariaLabel="Chế độ hiển thị"
              value={view}
              onChange={setView}
              options={[
                { value: "map", label: "Sơ đồ", icon: <LayoutGrid size={14} /> },
                { value: "list", label: "Danh sách", icon: <List size={14} /> },
              ]}
            />
            <Button
              variant="primary"
              size="md"
              icon={<Plus size={15} />}
              onClick={() => setIsAddModalOpen(true)}
            >
              Thêm phòng
            </Button>
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
        >
          {error}
        </div>
      )}

      {/* Hidden on small mobile viewports so 3+ room tiles sit immediately above the fold; counts remain visible in FilterToolbar */}
      <div className="hidden lg:block">
        <MetricStrip
          items={[
            {
              label: "Tổng số phòng",
              value: `${scopedRooms.length} phòng`,
              hint: `${occupiedCount} thuê · ${vacantCount} trống · ${reservedCount} cọc · ${maintenanceCount} bảo trì`,
              tone: "primary",
            },
            {
              label: "Tỷ lệ lấp đầy",
              value: `${occupancyRate}%`,
              delta: { label: `${occupiedCount}/${scopedRooms.length} phòng`, tone: occupancyRate >= 80 ? "positive" : "neutral" },
              progress: occupancyRate,
              tone: "success",
            },
            {
              label: "Phòng đang nợ tiền",
              value: `${debtorRooms.length} phòng`,
              hint: totalRoomDebt > 0 ? `Tổng công nợ ${formatMoney(totalRoomDebt)}` : "Không có phòng nợ tiền",
              tone: debtorRooms.length > 0 ? "danger" : "default",
            },
            {
              label: "Trống & Giữ cọc QR",
              value: `${vacantCount + reservedCount} phòng`,
              hint: `${vacantCount} phòng sẵn sàng · ${reservedCount} đã đặt cọc`,
              tone: reservedCount > 0 ? "warning" : "default",
            },
          ]}
        />
      </div>

      <FilterToolbar
        tabs={roomTabItems}
        activeTab={roomFilter}
        onTabChange={setRoomFilter}
        actions={
          <>
            <div className="w-full sm:w-56">
              <Input
                icon={<Search size={14} />}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm số phòng hoặc tên khách..."
              />
            </div>
            <div className="w-full sm:w-44">
              <Select
                aria-label="Lọc tình trạng thêm"
                value={extraStatusFilter}
                onChange={(e) => setExtraStatusFilter(e.target.value as "" | "expiring" | "maintenance")}
              >
                <option value="">Tất cả tình trạng</option>
                <option value="expiring">Sắp hết HĐ ({expiringCount})</option>
                <option value="maintenance">Đang bảo trì ({maintenanceCount})</option>
              </Select>
            </div>
            {facilityIdFilter && facilityBlocks.length > 1 ? (
              <div className="w-full sm:w-40">
                <Select
                  aria-label="Lọc theo dãy"
                  value={blockFilter}
                  onChange={(event) => setBlockFilter(event.target.value)}
                >
                  <option value="">Tất cả dãy</option>
                  <option value="unassigned">Chưa phân dãy</option>
                  {facilityBlocks.map((block) => (
                    <option key={block.id} value={block.id}>
                      {block.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div className="w-full sm:w-48">
              <Select
                aria-label="Lọc theo cơ sở"
                value={facilityIdFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setBlockFilter("");
                  router.push(val ? `/rooms?facility_id=${val}` : "/rooms");
                }}
              >
                <option value="">Tất cả cơ sở</option>
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </Select>
            </div>
          </>
        }
      />

      {roomsQuery.isLoading && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-xl border border-[#E3E5E3] bg-white" />
          ))}
        </div>
      )}

      {/* Map view shows ALL matching rooms grouped by Facility / Block without cutting off at 10 rooms */}
      {!roomsQuery.isLoading && view === "map" && (
        <SpatialRoomFloorplan
          rooms={filteredRooms}
          blocks={facilityBlocks}
          facilityIdFilter={facilityIdFilter}
          getFacilityName={getFacilityName}
          getFacilityId={getFacilityId}
          getRoomDebt={getRoomDebt}
          onInspect={openInspector}
          onForfeit={setReservationToForfeit}
          onEdit={setRoomToEdit}
          onDelete={setRoomToDelete}
        />
      )}

      {!roomsQuery.isLoading && view === "list" && (
        <>
          <RoomList
            rooms={visibleListRooms}
            facilityIdFilter={facilityIdFilter}
            getFacilityId={getFacilityId}
            getFacilityName={getFacilityName}
            getRoomDebt={getRoomDebt}
            onInspect={openInspector}
            onForfeit={setReservationToForfeit}
            onDelete={setRoomToDelete}
            onEdit={setRoomToEdit}
          />
          <Pagination page={page} pageSize={listPageSize} total={filteredRooms.length} onPageChange={setPage} />
        </>
      )}

      {/* Linear-style Slide-Over Room Inspector Drawer */}
      {inspectedRoom && (
        <RoomInspectorDrawer
          room={inspectedRoom}
          facilityName={getFacilityName(inspectedRoom)}
          facilityId={getFacilityId(inspectedRoom)}
          unpaidInvoices={unpaidByRoom.get(String(inspectedRoom.id))?.invoices || []}
          onClose={closeInspector}
          onEdit={setRoomToEdit}
          onForfeit={setReservationToForfeit}
        />
      )}

      {isAddModalOpen && (
        <AddRoomModal
          houses={houses}
          defaultFacilityId={facilityIdFilter}
          onClose={() => setIsAddModalOpen(false)}
          onSaved={() => {
            setIsAddModalOpen(false);
            invalidateOwnerOpsQueries(queryClient, {
              facilityId: facilityIdFilter || undefined,
            });
            globalToast("Đã thêm phòng mới thành công!", "success");
          }}
        />
      )}

      {roomToEdit && (
        <RoomEditModal
          room={roomToEdit}
          facilityId={getFacilityId(roomToEdit)}
          onClose={() => setRoomToEdit(null)}
        />
      )}

      {roomToDelete && (
        <ConfirmDialog
          title={`Xóa phòng ${roomToDelete.name}?`}
          description="Phòng này sẽ bị xóa vĩnh viễn khỏi sơ đồ cơ sở. Hành động không thể hoàn tác."
          isLoading={deleteRoomMutation.isPending}
          onCancel={() => setRoomToDelete(null)}
          onConfirm={() => deleteRoomMutation.mutate(roomToDelete)}
        />
      )}

      {reservationToForfeit &&
        (() => {
          const paidAmt = Number(
            reservationToForfeit.reservation_paid_amount ??
              (reservationToForfeit.reservation_status === "pending"
                ? 0
                : reservationToForfeit.reservation_amount || 0),
          );
          return (
            <ConfirmDialog
              title={
                paidAmt > 0
                  ? `Bỏ cọc phòng ${reservationToForfeit.name}?`
                  : `Hủy phiếu QR cọc phòng ${reservationToForfeit.name}?`
              }
              description={
                paidAmt > 0
                  ? `Khách ${reservationToForfeit.reservation_tenant_name || "đặt cọc"} sẽ không tiếp tục nhận phòng. Phòng chuyển về trạng thái Trống; khoản cọc đã thu ${formatMoney(paidAmt)} được giữ lại (khách mất cọc).`
                  : `Hủy phiếu QR đặt cọc chưa thanh toán của khách ${reservationToForfeit.reservation_tenant_name || "đặt cọc"} và mở lại phòng về trạng thái Trống.`
              }
              isLoading={forfeitReservationMutation.isPending}
              onCancel={() => setReservationToForfeit(null)}
              onConfirm={() => {
                const depositId = reservationToForfeit.reservation_deposit_id;
                if (depositId) forfeitReservationMutation.mutate(depositId);
              }}
            />
          );
        })()}
    </PageContainer>
  );
}

/**
 * Spatial Architectural Room Floorplan grouped by Facility (and Block inside a single Facility).
 */
function SpatialRoomFloorplan({
  rooms,
  blocks,
  facilityIdFilter,
  getFacilityName,
  getFacilityId,
  getRoomDebt,
  onInspect,
  onForfeit,
  onEdit,
  onDelete,
}: {
  rooms: RentalRoom[];
  blocks: any[];
  facilityIdFilter: string;
  getFacilityName: (room: RentalRoom) => string;
  getFacilityId: (room: RentalRoom) => string;
  getRoomDebt: (room: RentalRoom) => number;
  onInspect: (room: RentalRoom) => void;
  onForfeit: (room: RentalRoom) => void;
  onEdit: (room: RentalRoom) => void;
  onDelete: (room: RentalRoom) => void;
}) {
  if (!rooms.length) {
    return (
      <Card className="p-10 text-center text-sm text-slate-600">
        Không có phòng nào phù hợp bộ lọc hiện tại.
      </Card>
    );
  }

  // Group by Facility when showing all facilities, or by Block when scoped to 1 facility
  const groups = new Map<string, { title: string; subtitle?: string; items: RentalRoom[] }>();
  rooms.forEach((room) => {
    if (facilityIdFilter) {
      const blockId = String((room as any).block_id || "unassigned");
      const blockName =
        blockId === "unassigned"
          ? "Tất cả phòng"
          : blocks.find((b) => String(b.id) === blockId)?.name || "Khu khác";
      const existing = groups.get(blockId) || { title: blockName, items: [] as RentalRoom[] };
      existing.items.push(room);
      groups.set(blockId, existing);
    } else {
      const fid = getFacilityId(room) || "default";
      const fName = getFacilityName(room);
      const existing = groups.get(fid) || { title: fName, items: [] as RentalRoom[] };
      existing.items.push(room);
      groups.set(fid, existing);
    }
  });

  return (
    <div className="space-y-5">
      {Array.from(groups.entries()).map(([key, group]) => {
        const occupied = group.items.filter((r) => String(r.status || "").toLowerCase() === "occupied").length;
        const vacant = group.items.filter((r) => {
          const s = String(r.status || "").toLowerCase();
          return s !== "occupied" && s !== "occupied_soon" && s !== "reserved" && s !== "maintenance";
        }).length;
        const debtors = group.items.filter((r) => getRoomDebt(r) > 0).length;

        return (
          <section key={key} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <Building2 size={14} className="text-slate-600" />
                <h2 className="text-sm font-semibold text-[#0B1220]">{group.title}</h2>
                <span className="rounded-full border border-[#DCDEDC] bg-[#ECEEEB] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                  {group.items.length} phòng
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-medium text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {occupied} đang thuê
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  {vacant} trống
                </span>
                {debtors > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                    {debtors} đang nợ
                  </span>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {group.items.map((room) => (
                <ArchitecturalRoomTile
                  key={room.id}
                  room={room}
                  facilityId={getFacilityId(room)}
                  debtAmount={getRoomDebt(room)}
                  onInspect={onInspect}
                  onForfeit={onForfeit}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * Architectural Room Tile — visually unmistakable status header tint, visible debt pill,
 * zero destructive "Trả phòng" clutter on the card face, click anywhere to open RoomInspectorDrawer.
 */
function ArchitecturalRoomTile({
  room,
  facilityId,
  debtAmount,
  onInspect,
  onForfeit,
  onEdit,
  onDelete,
}: {
  room: RentalRoom;
  facilityId: string;
  debtAmount: number;
  onInspect: (room: RentalRoom) => void;
  onForfeit: (room: RentalRoom) => void;
  onEdit: (room: RentalRoom) => void;
  onDelete: (room: RentalRoom) => void;
}) {
  const status = String(room.status || "vacant").toLowerCase();
  const expiring = isContractSoonEnding(room);
  const hasDebt = debtAmount > 0;
  const isPendingQr =
    status === "reserved" &&
    room.reservation_status === "pending" &&
    Number(room.reservation_paid_amount || 0) === 0;

  const area = getRoomArea(room);
  const hasAc = Boolean((room as any).has_ac || (room as any).hasAc);

  // Subtle architectural header surface tint per operational state (never neon, always crisp)
  const headerTone = hasDebt
    ? "bg-rose-50/90 border-b border-rose-200/70"
    : status === "reserved" || expiring
    ? "bg-amber-50/85 border-b border-amber-200/70"
    : status === "occupied"
    ? "bg-emerald-50/75 border-b border-emerald-200/60"
    : status === "maintenance"
    ? "bg-[#ECEEEB] border-b border-[#DCDEDC]"
    : "bg-[#F7F8F7] border-b border-[#ECEEEB]";

  const dotClass = hasDebt
    ? "bg-rose-500"
    : expiring || status === "reserved"
    ? "bg-amber-500"
    : status === "maintenance"
    ? "bg-slate-600"
    : status === "occupied"
    ? "bg-emerald-500"
    : "bg-slate-400";

  const statusText = hasDebt
    ? "Cần thu tiền"
    : expiring
    ? "Sắp hết HĐ"
    : isPendingQr
    ? "Chờ QR cọc"
    : status === "reserved"
    ? "Đã giữ cọc"
    : status === "maintenance"
    ? "Đang bảo trì"
    : status === "occupied"
    ? "Đang thuê"
    : "Phòng trống";

  const tenantName =
    room.tenant_name ||
    (status === "reserved" && room.reservation_tenant_name ? room.reservation_tenant_name : "");

  return (
    <div
      className={`group flex flex-col overflow-hidden rounded-xl border bg-white transition-all duration-150 ${
        hasDebt
          ? "border-rose-200/90 shadow-[0_1px_2px_rgba(225,29,72,0.08)] hover:border-rose-300 hover:shadow-[0_6px_16px_rgba(225,29,72,0.10)]"
          : "border-[#E3E5E3] shadow-[0_1px_2px_rgba(11,18,32,0.04)] hover:border-[#C2C6C2] hover:shadow-[0_6px_16px_rgba(11,18,32,0.07)]"
      }`}
    >
      {/* Tinted Architectural Room Header */}
      <div className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${headerTone}`}>
        <button
          type="button"
          onClick={() => onInspect(room)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none"
        >
          <span className="text-[15px] font-semibold tracking-[-0.015em] text-[#0B1220]">
            {room.name}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
            {statusText}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {hasDebt && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-rose-700">
              <AlertCircle size={11} />
              Nợ {formatShortDebt(debtAmount)}
            </span>
          )}
          <RoomActionMenu
            room={room}
            facilityId={facilityId}
            onInspect={onInspect}
            onForfeit={onForfeit}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        </div>
      </div>

      {/* Clickable Room Body → opens Slide-Over Inspector Drawer */}
      <button
        type="button"
        onClick={() => onInspect(room)}
        className="flex flex-1 flex-col text-left focus-visible:outline-none"
      >
        <div className="flex w-full flex-1 flex-col px-3.5 py-3">
          <div className="flex items-baseline justify-between gap-2">
          <div className="text-[15px] font-semibold tabular-nums text-[#0B1220]">
            {formatMoney(room.price)}
            <span className="ml-0.5 text-xs font-normal text-slate-600">/tháng</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-slate-600">
            <span>{area}m²</span>
            {hasAc && <Wind size={11} className="text-blue-600" aria-label="Có máy lạnh" />}
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          {tenantName ? (
            <>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECEEEB] text-[10px] font-semibold text-[#0B1220]">
                {tenantName.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 truncate text-xs font-semibold text-slate-800">
                {tenantName}
              </span>
            </>
          ) : (
            <span className="text-xs font-medium text-slate-600">
              {status === "maintenance" ? "Tạm ngừng cho thuê (Bảo trì)" : "Chưa có khách thuê"}
            </span>
          )}
        </div>
        </div>
      </button>

      {/* Clean Action Footer (NO destructive Trả phòng exposed on card face) */}
      <div className="flex gap-1.5 border-t border-[#ECEEEB] bg-[#FAFBF9] px-3 py-2">
        {hasDebt ? (
          <>
            <Button
              href={`/invoices?room_id=${room.id}`}
              size="xs"
              variant="primary"
              className="flex-1"
              icon={<Banknote size={13} />}
            >
              Thu tiền
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="flex-1"
              onClick={() => onInspect(room)}
            >
              Chi tiết
            </Button>
          </>
        ) : status === "maintenance" ? (
          <Button
            size="xs"
            variant="outline"
            className="w-full"
            icon={<Wrench size={13} />}
            onClick={() => onInspect(room)}
          >
            Xem chi tiết bảo trì
          </Button>
        ) : status === "occupied" ? (
          <>
            <Button
              href={`/invoices?room_id=${room.id}`}
              size="xs"
              variant="outline"
              className="flex-1"
              icon={<Banknote size={13} />}
            >
              Hóa đơn
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="flex-1"
              onClick={() => onInspect(room)}
            >
              Chi tiết
            </Button>
          </>
        ) : status === "reserved" && room.reservation_deposit_id ? (
          <>
            <Button
              href={`/deposits/${room.reservation_deposit_id}`}
              size="xs"
              variant="outline"
              className="flex-1"
              icon={<QrCode size={13} />}
            >
              Phiếu QR
            </Button>
            <Button
              href={`/contracts/new?room_id=${room.id}&facility_id=${facilityId}`}
              size="xs"
              variant="primary"
              className="flex-1"
              icon={<FileText size={13} />}
            >
              Tạo HĐ
            </Button>
          </>
        ) : (
          <>
            <Button
              href={`/deposits/new?room_id=${room.id}`}
              size="xs"
              variant="outline"
              className="flex-1"
              icon={<QrCode size={12} />}
            >
              Cọc QR
            </Button>
            <Button
              href={`/contracts/new?room_id=${room.id}&facility_id=${facilityId}`}
              size="xs"
              variant="outline"
              className="flex-1 !border-blue-200 !text-blue-700 hover:!bg-blue-50"
              icon={<FileText size={12} />}
            >
              Tạo HĐ
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function RoomList({
  rooms,
  facilityIdFilter,
  getFacilityId,
  getFacilityName,
  getRoomDebt,
  onInspect,
  onForfeit,
  onDelete,
  onEdit,
}: {
  rooms: RentalRoom[];
  facilityIdFilter: string;
  getFacilityId: (room: RentalRoom) => string;
  getFacilityName: (room: RentalRoom) => string;
  getRoomDebt: (room: RentalRoom) => number;
  onInspect: (room: RentalRoom) => void;
  onForfeit: (room: RentalRoom) => void;
  onDelete: (room: RentalRoom) => void;
  onEdit: (room: RentalRoom) => void;
}) {
  if (!rooms.length) {
    return (
      <Card className="p-8 text-center text-sm text-slate-600">
        Không có phòng phù hợp bộ lọc.
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden">
      <div className="hidden grid-cols-[minmax(100px,1fr)_minmax(160px,1.4fr)_minmax(150px,1fr)_minmax(135px,1fr)_42px] gap-4 border-b border-[#ECEEEB] bg-[#F8F9F8] px-5 py-3 text-xs font-semibold text-slate-600 md:grid">
        <span>Phòng</span>
        <span>{facilityIdFilter ? "Khách thuê" : "Cơ sở & Khách thuê"}</span>
        <span>Trạng thái</span>
        <span className="text-right">Giá thuê</span>
        <span />
      </div>
      {rooms.map((room) => {
        const meta = roomStatusMeta(room.status, isContractSoonEnding(room), (room as any).is_expired);
        const facilityId = getFacilityId(room);
        const facilityName = getFacilityName(room);
        const debt = getRoomDebt(room);
        return (
          <div
            key={room.id}
            className="grid gap-2 border-b border-[#ECEEEB] px-4 py-3.5 transition-colors last:border-b-0 hover:bg-[#F8F9F8] md:grid-cols-[minmax(100px,1fr)_minmax(160px,1.4fr)_minmax(150px,1fr)_minmax(135px,1fr)_42px] md:items-center md:gap-4 md:px-5"
          >
            <div>
              <button
                type="button"
                onClick={() => onInspect(room)}
                className="font-semibold text-[#0B1220] hover:text-blue-600"
              >
                {room.name}
              </button>
              <p className="mt-0.5 text-xs text-slate-600">
                {getFloorFromRoomName(room.name)} · {getRoomArea(room)} m²
              </p>
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#0B1220]">
                {room.tenant_name || (String(room.status).toLowerCase() === "maintenance" ? "Đang bảo trì" : "Chưa có khách thuê")}
              </p>
              {!facilityIdFilter && (
                <p className="mt-0.5 truncate text-xs text-slate-600">{facilityName}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant={
                  debt > 0
                    ? "danger"
                    : meta.className.includes("green")
                    ? "success"
                    : meta.className.includes("blue")
                    ? "primary"
                    : meta.className.includes("orange") || meta.className.includes("amber")
                    ? "warning"
                    : meta.className.includes("red")
                    ? "danger"
                    : "neutral"
                }
              >
                {debt > 0 ? `Nợ ${formatShortDebt(debt)}` : meta.label}
              </Badge>
            </div>
            <p className="text-sm font-semibold tabular-nums text-[#0B1220] md:text-right">
              {formatMoney(room.price)}
              <span className="font-normal text-slate-600">/tháng</span>
            </p>
            <div className="justify-self-end">
              <RoomActionMenu
                room={room}
                facilityId={facilityId}
                onInspect={onInspect}
                onForfeit={onForfeit}
                onDelete={onDelete}
                onEdit={onEdit}
              />
            </div>
          </div>
        );
      })}
    </Card>
  );
}

function RoomActionMenu({
  room,
  onInspect,
  onForfeit,
  onDelete,
  onEdit,
}: {
  room: RentalRoom;
  facilityId?: string;
  onInspect: (room: RentalRoom) => void;
  onForfeit: (room: RentalRoom) => void;
  onDelete?: (room: RentalRoom) => void;
  onEdit: (room: RentalRoom) => void;
}) {
  const status = String(room.status || "vacant").toLowerCase();
  const isPendingQr =
    status === "reserved" &&
    room.reservation_status === "pending" &&
    Number(room.reservation_paid_amount || 0) === 0;
  const close = (event: React.MouseEvent<HTMLElement>) =>
    event.currentTarget.closest("details")?.removeAttribute("open");
  return (
    <details className="relative">
      <summary
        aria-label={`Thao tác với phòng ${room.name}`}
        className="list-none cursor-pointer rounded-md p-1 text-slate-600 transition-colors hover:bg-white/80 hover:text-[#0B1220] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal size={16} />
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-xl border border-[#D8DBD8] bg-white py-1 shadow-lg">
        <button
          role="menuitem"
          onClick={(event) => {
            close(event);
            onInspect(room);
          }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-[#0B1220] hover:bg-[#F4F5F4]"
        >
          <LayoutGrid size={13} />
          Xem nhanh phòng
        </button>
        <button
          role="menuitem"
          onClick={(event) => {
            close(event);
            onEdit(room);
          }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-[#F4F5F4]"
        >
          <Edit3 size={13} />
          Chỉnh sửa phòng
        </button>
        {status === "reserved" && room.reservation_deposit_id && (
          <Link
            onClick={close}
            href={`/deposits/${room.reservation_deposit_id}`}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#F4F5F4]"
          >
            <QrCode size={13} />
            Xem phiếu QR cọc
          </Link>
        )}
        {status === "reserved" && room.reservation_deposit_id && (
          <button
            role="menuitem"
            onClick={(event) => {
              close(event);
              onForfeit(room);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-amber-800 hover:bg-amber-50"
          >
            <X size={13} />
            {isPendingQr ? "Hủy phiếu QR cọc" : "Bỏ cọc giữ chỗ"}
          </button>
        )}
        {status === "occupied" && room.contract_id && (
          <Link
            onClick={close}
            href={`/contracts/${room.contract_id}`}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#F4F5F4]"
          >
            <FileText size={13} />
            Xem hợp đồng
          </Link>
        )}
        {status === "occupied" && room.contract_id && (
          <Link
            onClick={close}
            href={`/contracts/${room.contract_id}?action=terminate`}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
          >
            <X size={13} />
            Quyết toán trả phòng
          </Link>
        )}
        {onDelete && (
          <button
            role="menuitem"
            onClick={(event) => {
              close(event);
              onDelete(room);
            }}
            className="flex w-full items-center gap-2 border-t border-[#ECEEEB] px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 size={13} />
            Xóa phòng
          </button>
        )}
      </div>
    </details>
  );
}

function AddRoomModal({
  houses,
  defaultFacilityId,
  onClose,
  onSaved,
}: {
  houses: any[];
  defaultFacilityId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    facilityId: defaultFacilityId || (houses.length > 0 ? houses[0].id : ""),
    name: "",
    price: "",
    area: "20",
    maxPeople: "3",
    blockId: "",
  });
  const [saving, setSaving] = useState(false);
  const [newBlockName, setNewBlockName] = useState("");
  const { showToast } = useToast();
  const blocksQuery = useQuery({
    queryKey: ["facility-blocks", form.facilityId],
    queryFn: () => loadFacilityBlocks(form.facilityId),
    enabled: Boolean(form.facilityId),
  });
  const blocks = blocksQuery.data || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.facilityId) {
      showToast("Vui lòng chọn cơ sở!", "error");
      return;
    }
    setSaving(true);
    try {
      let blockId = form.blockId || null;
      if (newBlockName.trim()) {
        blockId = (await createFacilityBlock(form.facilityId, newBlockName.trim())).id;
      }
      await createOwnerRoom(form.facilityId, {
        name: form.name,
        price: Number(form.price),
        area: Number(form.area),
        maxPeople: Number(form.maxPeople),
        blockId,
        status: "AVAILABLE",
      });
      onSaved();
    } catch (err: any) {
      showToast(err?.message || "Lỗi khi thêm phòng. Vui lòng thử lại!", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/45 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Thêm phòng mới"
        className="w-full max-w-md rounded-xl border border-[#D8DBD8] bg-white p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#ECEEEB] pb-3">
          <h2 className="text-base font-semibold text-[#0B1220]">Thêm phòng mới</h2>
          <Button type="button" variant="ghost" size="xs" onClick={onClose} aria-label="Đóng" className="h-7 w-7 px-0" icon={<X size={16} />} />
        </div>
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <Label>Chọn cơ sở *</Label>
            <Select
              value={form.facilityId}
              onChange={(e) => setForm((p) => ({ ...p, facilityId: e.target.value, blockId: "" }))}
              required
            >
              {houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>
              Dãy <span className="font-normal text-slate-500">(tùy chọn)</span>
            </Label>
            <Select value={form.blockId} onChange={(e) => setForm((p) => ({ ...p, blockId: e.target.value }))}>
              <option value="">Không phân dãy</option>
              {blocks.map((block) => (
                <option key={block.id} value={block.id}>
                  {block.name}
                </option>
              ))}
            </Select>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1">
                <Input
                  value={newBlockName}
                  onChange={(event) => setNewBlockName(event.target.value)}
                  placeholder="Hoặc tạo dãy mới (VD: Dãy A)"
                />
              </div>
              <span className="shrink-0 text-xs text-slate-600">tạo khi lưu</span>
            </div>
          </div>
          <div>
            <Label>Tên / Số phòng *</Label>
            <Input
              autoFocus
              placeholder="Ví dụ: P101, P202..."
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Giá thuê (₫/tháng) *</Label>
              <Input
                type="number"
                inputMode="numeric"
                placeholder="2500000"
                value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                required
              />
            </div>
            <div>
              <Label>Diện tích (m²)</Label>
              <Input
                type="number"
                inputMode="decimal"
                value={form.area}
                onChange={(e) => setForm((p) => ({ ...p, area: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#ECEEEB] pt-3">
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" disabled={saving} loading={saving}>
              {saving ? "Đang lưu..." : "Tạo phòng"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
