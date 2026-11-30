import { RoleTabs } from "@/src/role-tabs";

export default function AdminLayout() {
  return (
    <RoleTabs
      role="ADMIN"
      tabs={[
        { name: "dashboard", title: "Dashboard", icon: "stats-chart", sf: "chart.bar.fill" },
        { name: "inventory", title: "Inventory", icon: "cube", sf: "shippingbox.fill" },
        { name: "people", title: "Users", icon: "people", sf: "person.2.fill" },
        { name: "more", title: "Manage", icon: "settings", sf: "gearshape.fill" },
      ]}
    />
  );
}
