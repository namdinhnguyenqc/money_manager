import { describe, expect, it } from "vitest";
import {
  encodeNoteWithCoTenants,
  extractCoTenants,
  sanitizeCoTenants,
  stripCoTenantsFromNote,
} from "@/lib/coTenants";

describe("coTenants helpers", () => {
  it("keeps partially filled optional roommates and drops only completely blank rows", () => {
    const cleaned = sanitizeCoTenants([
      { id: "1", name: "Trần Minh Quân" }, // name only — valid!
      { id: "2", name: "", phone: "0912-345-678" }, // phone only — valid!
      { id: "3", name: "   ", phone: "", idCard: "", relationship: "" }, // blank -> dropped
    ]);
    expect(cleaned).toHaveLength(2);
    expect(cleaned[0].name).toBe("Trần Minh Quân");
    expect(cleaned[1].phone).toBe("0912345678");
  });

  it("round-trips co-tenants cleanly inside note without polluting displayed note text", () => {
    const roommates = [
      { id: "ct-1", name: "Lê Minh Khoa", phone: "0908111222", idCard: "079098001122", relationship: "Bạn cùng phòng" },
    ];
    const encoded = encodeNoteWithCoTenants("Khách gửi 2 xe máy", roommates);
    expect(stripCoTenantsFromNote(encoded)).toBe("Khách gửi 2 xe máy");
    expect(extractCoTenants({ note: encoded })).toEqual(roommates);
  });

  it("returns plain note untouched when there are no co-tenants", () => {
    const encoded = encodeNoteWithCoTenants("Ghi chú bình thường", []);
    expect(encoded).toBe("Ghi chú bình thường");
    expect(extractCoTenants({ note: encoded })).toEqual([]);
  });
});
