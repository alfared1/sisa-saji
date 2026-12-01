import type { Metadata } from "next";
import { ProfileScreen } from "@/components/customer/profile/profile-screen";

export const metadata: Metadata = {
  title: "Akun",
  description: "Profil, lokasi, notifikasi, dan pengaturan akun Larisin.",
};

export default function ProfilePage() {
  return <ProfileScreen />;
}
