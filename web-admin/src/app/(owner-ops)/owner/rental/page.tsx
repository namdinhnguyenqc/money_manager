import { redirect } from "next/navigation";

// Giữ URL cũ cho các bookmark, nhưng gom toàn bộ luồng quản lý hợp đồng về /contracts.
export default function OwnerRentalRedirect() {
  redirect("/contracts");
}
