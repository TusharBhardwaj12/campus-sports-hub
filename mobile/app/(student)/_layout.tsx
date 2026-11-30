import { RoleTabs } from "@/src/role-tabs";

export default function StudentLayout() {
  return (
    <RoleTabs
      role="STUDENT"
      tabs={[
        { name: "home", title: "Home", icon: "home", sf: "house.fill" },
        { name: "equipment", title: "Equipment", icon: "basketball", sf: "sportscourt.fill" },
        { name: "bookings", title: "Bookings", icon: "calendar", sf: "calendar" },
        { name: "fines", title: "My Fines", icon: "wallet", sf: "indianrupeesign.circle.fill" },
        { name: "profile", title: "Profile", icon: "person-circle", sf: "person.crop.circle.fill" },
      ]}
    />
  );
}
