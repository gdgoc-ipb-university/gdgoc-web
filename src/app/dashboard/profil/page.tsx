import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { ProfilePage } from "@/components/dashboard/profile";
import { ProfilePhotoPanel } from "@/components/dashboard/profile-photo";
import { DiscordPanel } from "@/components/dashboard/discord-panel";

export const metadata: Metadata = privateMetadata("dashboard", "Profil", "Perbarui profil anggota, ganti foto, dan hubungkan akun Discord.");

export default function Page() { return <ProfilePage photo={<ProfilePhotoPanel />} discord={<DiscordPanel />} />; }
