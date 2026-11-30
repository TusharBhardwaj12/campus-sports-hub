import { RoleTabs } from "@/src/role-tabs";

export default function StaffLayout() {
  return (
    <RoleTabs
      role="STAFF"
      tabs={[
        { name: "dashboard", title: "Dashboard", icon: "grid", sf: "square.grid.2x2.fill" },
        { name: "scan", title: "Scan", icon: "qr-code", sf: "qrcode.viewfinder" },
        { name: "loans", title: "Active Loans", icon: "time", sf: "clock.fill" },
        { name: "inventory", title: "Inventory", icon: "cube", sf: "shippingbox.fill" },
        { name: "profile", title: "Profile", icon: "person-circle", sf: "person.crop.circle.fill" },
      ]}
    />
  );
}
