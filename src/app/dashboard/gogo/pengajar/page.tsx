import type { Metadata } from "next";
import { GogoTeachers } from "@/components/dashboard/gogo/teachers";

export const metadata: Metadata = { title: "Pengajar Gogo" };

export default function Page() { return <GogoTeachers />; }
